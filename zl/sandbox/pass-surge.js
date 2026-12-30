// A heightfield with a moving wet boundary. All quantities in the render cache
// are derived from the current hydrodynamic state. None feed back as water.
import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { generator, smooth } from './pass-plan.js'

const { abs, min, max, floor, sqrt, exp, sin } = Math
const saturate = (x) => min(1, max(0, x))

function map(pixels, w, h, type = T.UnsignedByteType) {
  const texture = new T.DataTexture(pixels, w, h, T.RGBAFormat, type)
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

// Tileable optical detail. R,G hold the gradient of a capillary wave field,
// B its height and A the membranes between clusters of small air bubbles.
function capillaries() {
  const n = 256,
    rnd = generator(9851),
    heights = new Float32Array(n * n),
    data = new Uint8ClampedArray(n * n * 4)
  for (const [k, gain] of [
    [5, 0.41],
    [11, 0.27],
    [24, 0.16],
    [45, 0.084],
    [97, 0.046],
  ]) {
    const values = Float32Array.from({ length: k * k }, () => rnd() * 2 - 1)
    for (let z = 0; z < n; z++) {
      const v = (z * k) / n,
        j = floor(v),
        b = smooth(0, 1, v - j)
      for (let x = 0; x < n; x++) {
        const u = (x * k) / n,
          i = floor(u),
          a = smooth(0, 1, u - i)
        const m = (i + 1) % k,
          l = j * k,
          h = ((j + 1) % k) * k
        heights[x + n * z] +=
          gain *
          ((1 - b) * ((1 - a) * values[i + l] + a * values[m + l]) +
            b * ((1 - a) * values[i + h] + a * values[m + h]))
      }
    }
  }
  const cells = 19,
    points = Float32Array.from({ length: cells * cells * 2 }, () => rnd())
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = x + z * n,
        h = heights[i]
      const gx = heights[((x + 1) % n) + z * n] - heights[((x + n - 1) % n) + z * n]
      const gz = heights[x + ((z + 1) % n) * n] - heights[x + ((z + n - 1) % n) * n]
      const u = (x * cells) / n + h * 0.59,
        v = (z * cells) / n + gx
      let first = 10,
        second = 10
      for (let b = floor(v) - 1; b <= floor(v) + 1; b++) {
        for (let a = floor(u) - 1; a <= floor(u) + 1; a++) {
          const j = (((a + cells) % cells) + ((b + cells) % cells) * cells) * 2
          const d = (u - a - points[j]) ** 2 + (v - b - points[j + 1]) ** 2
          second = min(second, max(first, d))
          first = min(first, d)
        }
      }
      data[i * 4] = 128 + 528 * gx
      data[i * 4 + 1] = 128 + 528 * gz
      data[i * 4 + 2] = 128 + 243 * h
      data[i * 4 + 3] = 255 * (1 - smooth(0, 0.17, sqrt(second) - sqrt(first)))
    }
  }
  const texture = map(new Uint8Array(data.buffer), n, n)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  return texture
}

// Concentrate resolution around the city. The ocean and the distant hills
// share the same mesh, so there is no visible edge to the simulation tank.
function waterGrid({ nx, nz, x0, z0, dx }) {
  const axis = (start, count, a, b) => {
    const points = [start]
    for (let i = 1; i < count; i++) {
      const next = start + i * dx
      if (next >= a && next <= b) points.push(next - dx * 0.5)
      points.push(next)
    }
    const end = points.at(-1)
    for (let i = 1; i <= 18; i++) {
      const distance = dx * i + 0.041 * i ** 3
      points.unshift(start - distance)
      points.push(end + distance)
    }
    return points
  }
  // A half cell across the two doorways, facing wharves and breaking
  // lip. Elsewhere each vertex maps directly to a simulation sample.
  const x = axis(x0, nx, -14, 14),
    z = axis(z0, nz, 10, 46)
  const grid = new T.PlaneGeometry(1, 1, x.length - 1, z.length - 1)
  grid.deleteAttribute('normal')
  grid.deleteAttribute('uv')
  const { position } = grid.attributes
  for (let i = 0; i < position.count; i++)
    position.setXYZ(i, x[i % x.length], -z[floor(i / x.length)], 0)
  return grid
}

// Short directional components on the breaking edge make an irregular
// lip. The same displacement is used by its spray emitters, and fades out
// before contact with the street grid or any barrier.
function breakerOffset(x, z, t) {
  return (
    smooth(25, 37, z) *
    (0.71 * sin(x * 0.44 + t * 0.91) +
      0.31 * sin(x * 1.36 - t * 1.43) +
      0.21 * sin(x * 0.146 - t * 2.82) +
      0.12 * sin(x * 3.73 + t * 2.1))
  )
}

const vertex = /* glsl */ `
  #include <common>
  #include <shadowmap_pars_vertex>
  uniform sampler2D head, wake, drift;
  uniform float t;
  uniform vec4 grid;
  uniform mat4 textureMatrix;
  varying vec3 p;
  varying vec4 vMirror, vWake, vWash;
  varying vec3 vFlow;
  varying vec2 vSlope;
  varying float vCrest;
  void main() {
    vec2 q=vec2(position.x,-position.y);
    vec2 uvw=(q-grid.xy)*grid.zw;
    float offset=smoothstep(25.,37.,q.y)*(.71*sin(q.x*.44+t*.91)+.31*sin(q.x*1.36-t*1.43)
                        +.21*sin(q.x*.146-t*2.82)+.12*sin(q.x*3.73+t*2.1));
    vec4 h=texture2D(head,uvw);
    vWake=texture2D(wake,uvw);
    vWash=texture2D(drift,uvw);
    vWash.y=2.*vWash.y-1.;
    vFlow=h.gba;
    // Extra wind waves are sub-grid and diminish sharply on wetting fronts.
    float sea=smoothstep(23.,49.,q.y);
    float swash=smoothstep(.06,.86,h.a);
    float churn=vWake.a;
    float rush=smoothstep(.14,3.1,length(vFlow.xy));
    float scale=swash*(.014+.13*sea+.174*churn+.036*rush+.039*vWash.z);
    float lip=smoothstep(.21,.71,3.*(vWake.g-.5))*smoothstep(.66,2.22,-vFlow.y)*
              churn*smoothstep(24.,34.,q.y);
    float ridge=lip*(.83+.22*sin(q.x*2.75+t*3.9)+.19*sin(q.x*.71-t*1.37));
    // A fine component turns with the local vorticity at jet margins.
    float a=q.y*1.36+q.x*.25+t*3.34+sin(q.x*.39)*.74;
    float b=q.y*2.83-q.x*.61+t*4.88+sin(q.x*.51+t*.89)+vWash.y*.48;
    float c=q.y*1.68+q.x*2.49-t*3.58;
    float amp=sin(a)*.68+sin(b)*.29+sin(c)*.16;
    vCrest=amp;
    vSlope=scale*vec2(.17*cos(a)-.18*cos(b)+.39*cos(c),
                        .92*cos(a)+.82*cos(b)+.27*cos(c));
    p=vec3(q.x,h.r+amp*scale+ridge*.97,q.y-offset-ridge*.79);
    vSlope.y-=ridge*.47;
    vec4 worldPosition=vec4(p,1.);
    vec3 transformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);
    #include <shadowmap_vertex>
    vMirror=textureMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*viewMatrix*worldPosition;
  }
`
const fragment = /* glsl */ `
  #include <common>
  #include <packing>
  #include <shadowmap_pars_fragment>
  uniform sampler2D detail, tDiffuse, bed;
  uniform float t, dusk, clarity, plane;
  uniform vec3 mist;
  uniform vec2 haze;
  varying vec3 p;
  varying vec4 vMirror, vWake, vWash;
  varying vec3 vFlow;
  varying vec2 vSlope;
  varying float vCrest;

  // Two overlapping flow phases advect short waves around corners. Fading
  // one before restarting the other avoids permanent texture stretching.
  vec4 advect(vec2 q, vec2 velocity, float clock) {
    float a=fract(clock), b=fract(clock+.5);
    vec4 f=texture2D(detail,q-velocity*(a-.5));
    vec4 g=texture2D(detail,q-velocity*(b-.5)+.433);
    return mix(f,g,abs(2.*a-1.));
  }
  void main() {
    float deep=max(abs(p.x),abs(p.z));
    float d=p.y+1.1-texture2D(bed,(p.xz*512./144.+256.5)/513.).r*255./39.;
    d=mix(d,5.,smoothstep(70.,72.,deep));
    if(d<-.035 || vFlow.z<.022) discard;
    vec2 speed=vFlow.xy;
    float rush=smoothstep(.08,3.5,length(speed));
    vec3 V=normalize(cameraPosition-p);
    float sea=smoothstep(24.,57.,p.z);
    float fade=smoothstep(50.,121.,length(cameraPosition-p));
    float churning=vWake.w;
    float spin=vWash.y, shear=vWash.z, collision=vWash.w;
    vec2 along=speed/max(.12,length(speed)), across=vec2(-along.y,along.x);
    vec4 broad=advect(p.xz*vec2(.067,.12)+vec2(-.013,.062)*t,
                     speed*vec2(.092,.152),t*.73);
    vec2 warp=(broad.rg-.5)*.14+across*spin*.043;
    vec4 small=advect(p.xz*vec2(.25,.44)+warp+vec2(.037,-.074)*t,
                     speed*vec2(.204,.336),t*1.14+.61);
    vec4 lace=advect(p.xz*.96+(small.gb-.5)*.195+warp*.77,speed*.59,t*1.58+.41);
    // An eddy pattern is carried by the same current but curled by the
    // wave gradient. Short-lived streaks then turn with the flow rather
    // than stretching along a single world axis.
    vec2 bend=vec2(broad.b-.5,small.b-.5)*.24+warp*.34;
    vec2 swirl=vec2(vWake.g-.5,.5-vWake.r)+across*spin*.27;
    vec4 eddy=advect(p.xz*.31+bend+(broad.gb-.5)*.108,(speed+swirl*2.3)*.24,t*1.28+.24);
    float whisker=eddy.b*.74+eddy.a*.19+small.b*.17;
    // Short line integral along the measured current. Bend the downstream
    // sample into the lee eddy to stretch fine bubbles and plumes together.
    vec2 tow=p.xz*.57+warp*.82+(eddy.rg-.5)*.095;
    vec2 stepUV=along*.082, turn=across*spin*.064;
    vec2 travel=speed*.51;
    float filament=.42*advect(tow,travel,t*1.11).b+
                   .29*advect(tow-stepUV+turn,travel,t*1.11).b+
                   .29*advect(tow+stepUV+turn,travel,t*1.11).b;
    float streak=smoothstep(.46,.79,filament)*rush;
    vec2 ripple=(broad.rg-.5)+.62*(small.rg-.5)+.32*(lace.rg-.5)+.32*(eddy.rg-.5);
    ripple+=across*(filament-.5)*rush*1.9;
    vec2 slope=(vWake.rg-.5)*3.+vSlope;
    vec3 N=normalize(vec3(-slope.x,1.,-slope.y)+
             vec3(ripple.x,0.,ripple.y)*(.27+.46*rush+.18*sea+.27*shear));
    float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
    float sunlit=1.;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow s=directionalLightShadows[0];
      // Water is already filtering shadows through waves. A short pair
      // of taps avoids the full opaque-surface filter across the sea.
      vec3 coord=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
      if(length(cameraPosition-p)<24.) {
        sunlit=getShadow(directionalShadowMap[0],s.shadowMapSize,s.shadowIntensity,
                         s.shadowBias,s.shadowRadius,vDirectionalShadowCoord[0]);
      } else if(all(lessThan(abs(coord.xy-.5),vec2(.5))) && coord.z<1.) {
        vec2 off=.59/s.shadowMapSize;
        float compare=coord.z+s.shadowBias;
        float a=texture2DCompare(directionalShadowMap[0],coord.xy+off,compare);
        float b=texture2DCompare(directionalShadowMap[0],coord.xy-off,compare);
        sunlit=mix(1.,(a+b)*.5,s.shadowIntensity);
      }
    #endif
    vec3 solar=normalize(mix(vec3(-55.,62.,25.),vec3(-79.,33.,-30.),dusk));
    vec3 tint=mix(vec3(1.,.945,.8),vec3(1.,.56,.31),dusk);
    float thick=clamp(d/(.34+.66*max(0.,V.y)),.02,5.);
    vec3 water=mix(vec3(.012,.158,.139),vec3(.004,.044,.085),
                   clamp(.64*sea+.46*smoothstep(1.,5.1,thick),0.,1.));
    water=mix(water,vec3(.135,.34,.264),.77*(1.-smoothstep(0.,1.45,thick)));
    // Local optical depth follows the transported suspension. Each flush
    // dilutes the sediment, leaving clear ribbons through the street mud.
    float suspended=vWash.x*max(.0,1.+.39*(filament-.5)+.42*(eddy.b-.5));
    float cloud=1.-exp(-suspended*min(6.5,3.4*thick+.86));
    vec3 mud=mix(vec3(.276,.183,.076),vec3(.111,.073,.037),smoothstep(.4,3.8,thick));
    water=mix(water,mud,.92*cloud);
    water+=mix(vec3(.012,.074,.065),vec3(.051,.035,.016),cloud)*
               (.69*(broad.b-.5)+.25*vCrest+.45*churning+.66*(eddy.b-.5)+.47*streak);
    water*=mix(vec3(1.),vec3(.66,.48,.58),dusk)*(.45+.55*sunlit)*
           (.68+.46*max(0.,dot(N,solar)));
    vec2 proj=vMirror.xy/vMirror.w+N.xz*vec2(.034,.074);
    vec3 reflected=texture2D(tDiffuse,clamp(proj,.003,.997)).rgb;
    float aligned=clarity/(1.+.48*abs(p.y-plane));
    vec3 reflection=mix(mist*.48,reflected,aligned);
    vec3 result=mix(water,reflection,(.068+fresnel*.66)*(1.-.56*churning)*(1.-.16*cloud));
    float glint=clamp(dot(N,normalize(solar+V)),0.,1.);
    float sparkle=smoothstep(.654,.917,broad.b*.39+small.b*.61)*
                  smoothstep(.34,.68,lace.b)*(.58+.42*vCrest);
    result+=sunlit*tint*(pow(glint,251.)*.42+pow(glint,41.)*.058+
              sparkle*(.58+.42*sea)*(1.-.76*fade));

    // The foam cache retains aerated trails after a bore passes. Break up
    // its edge with two scales of cellular ridges, keeping quiet water clear.
    float edge=1.-smoothstep(.005,.21,d+.21*(small.b-.5));
    float bank=1.-smoothstep(.045,.86,vFlow.z);
    float tip=smoothstep(.54,.92,vCrest)*(.15*sea+.37*churning);
    float bubbles=(lace.a*.49+small.a*.17)*smoothstep(.18,.65,small.b);
    float white=clamp(vWake.b*.79+churning*.34+tip+.32*edge+
                      .19*bank+.09*rush+.21*shear+.49*collision,0.,1.);
    float density=broad.b*.33+small.b*.39+lace.b*.28;
    float windrow=eddy.b;
    float lines=smoothstep(.5,.84,whisker)*streak*(.37+shear+churning);
    float foam=smoothstep(.78,1.26,white*.78+density*1.18+bubbles*.55-.48+
                          (windrow-.5)*.24+lines*.22+.33*streak);
    foam=max(foam,white*(.066+.71*bubbles)+.19*edge+.29*lines+.22*collision);
    vec3 froth=mix(vec3(.88,1.03,1.04),vec3(.97,.70,.58),dusk);
    froth*= (.43+.57*sunlit)*(.48+density*.72)*mix(vec3(1.),vec3(1.,.85,.63),cloud);
    result=mix(result,froth,min(.96,foam));
    result=mix(result,mist,smoothstep(haze.x,haze.y,length(cameraPosition-p)));
    float alpha=mix(.48,.997,smoothstep(0.,.59,d))*
                smoothstep(.022,.34,vFlow.z);
    gl_FragColor=vec4(result,max(alpha,min(1.,foam*.98)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// One draw call for ballistic droplets and soft plumes. A fixed ring keeps
// memory and draw cost bounded even at the two high-energy jets.
function makeSpray(world) {
  const count = 4096
  const plane = new T.PlaneGeometry(1, 1)
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex(plane.index)
  geometry.setAttribute('position', plane.attributes.position)
  const data = new T.InstancedInterleavedBuffer(new Float32Array(count * 8), 8)
  data.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('birth', new T.InterleavedBufferAttribute(data, 4, 0))
  geometry.setAttribute('velocity', new T.InterleavedBufferAttribute(data, 4, 4))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { t: { value: 0 }, dusk: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float t;
      attribute vec4 birth, velocity;
      varying vec2 st;
      varying float weight;
      void main(){
        float age=t-birth.w;
        float life=age*4.9/max(.01,velocity.y);
        if(life>=1.||age<0.) { gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 p=birth.xyz+velocity.xyz*age-vec3(0.,4.9*age*age,0.);
        vec4 v=viewMatrix*vec4(p,1.);
        vec2 dir=(mat3(viewMatrix)*(velocity.xyz-vec3(0.,9.8*age,0.))).xy;
        vec2 along=normalize(dir+vec2(.0001));
        float plume=step(.18,velocity.w);
        float radius=velocity.w*(1.+life*plume*1.66);
        v.xy+=radius*(along*position.y*(1.+.53*length(dir)*(1.-plume))+
                     vec2(along.y,-along.x)*position.x);
        st=position.xy*2.;
        weight=mix(.9,.16,plume)*smoothstep(0.,.17,life)*(1.-smoothstep(.41,1.,life));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: /* glsl */ `
      uniform float dusk;
      varying vec2 st;
      varying float weight;
      void main() {
        float alpha=max(0.,1.-dot(st,st));
        gl_FragColor=vec4(mix(vec3(1.23,1.36,1.4),vec3(1.04,.68,.48),dusk),alpha*alpha*weight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const spray = new T.Mesh(geometry, material)
  spray.frustumCulled = false
  spray.name = '激浪 · 飞沫'
  spray.renderOrder = 3
  world.add(spray)
  let cursor = 0,
    r,
    changed = false
  function reset() {
    r = generator(73234)
    geometry.instanceCount = cursor = 0
    spray.visible = false
  }
  reset()
  return {
    reset,
    burst(time, dt, x, y, z, vx, vz, force, rate) {
      for (let n = floor(rate * dt + r()); n > 0; n--) {
        changed = true
        const i = cursor * 8
        const height = (0.61 + r() * 3.28) * force
        const radius = r() < 0.23 ? 0.26 + r() * 0.42 : 0.025 + r() * r() * 0.069
        const jitter = r() * 0.66 + 0.28
        const a = data.array
        a[i] = x + r() * 0.92 - 0.46
        a[i + 1] = y + 0.008
        a[i + 2] = z + r() * 0.92 - 0.46
        a[i + 3] = time - r() * dt
        a[i + 4] = vx * jitter + (r() - 0.5) * force * 3.7
        a[i + 5] = height
        a[i + 6] = vz * jitter + (r() - 0.5) * force * 3.7
        a[i + 7] = radius * min(force, 1.38)
        cursor = (cursor + 1) % count
        geometry.instanceCount = min(count, geometry.instanceCount + 1)
      }
    },
    update(time, dusk) {
      if (changed) {
        data.needsUpdate = true
        changed = false
      }
      material.uniforms.t.value = time
      material.uniforms.dusk.value = +dusk
      spray.visible = geometry.instanceCount > 0
    },
    dispose() {
      world.remove(spray)
      geometry.dispose()
      material.dispose()
    },
  }
}

function backtrace(buffer, nx, nz, x, z) {
  x = max(0, min(nx - 1.001, x))
  z = max(0, min(nz - 1.001, z))
  const index = floor(x) + floor(z) * nx
  const a = x - floor(x),
    b = z - floor(z)
  return (
    (buffer[index] * (1 - a) + buffer[index + 1] * a) * (1 - b) +
    (buffer[index + nx] * (1 - a) + buffer[index + nx + 1] * a) * b
  )
}

function makeFields(sim, spray) {
  const { nx, nz, x0, z0, dx, bed, depth, vx, vz } = sim
  const count = nx * nz
  const levels = new Uint16Array(4 * count)
  const ripples = new Uint8ClampedArray(4 * count)
  const transport = new Uint8ClampedArray(4 * count)
  const head = map(levels, nx, nz, T.HalfFloatType)
  const wake = map(new Uint8Array(ripples.buffer), nx, nz)
  const drift = map(new Uint8Array(transport.buffer), nx, nz)
  const half = T.DataUtils.toHalfFloat
  const eta = new Float32Array(count)
  const sample = {}
  const impacts = []
  function splash(x, y, z, vx = 0, vz = 0, power = 1) {
    const p = saturate(power)
    if (!p) return
    const u = max(-5, min(5, vx)),
      v = max(-5, min(5, vz))
    spray.burst(sim.time, 0.029, x, y, z, u, v, 0.59 + 1.02 * p, 220 + 830 * p)
    if (impacts.length === 96) impacts.shift()
    impacts.push({ x, z, u, v, t: sim.time, p })
  }
  // Deposit froth into the same field as breaking water. Backtracing carries
  // it away even when a boat subsequently turns, grounds or overturns.
  let boats = []
  function aerate(x, z, energy) {
    const ix = (x - x0) / dx,
      iz = (z - z0) / dx
    const col = Math.round(ix),
      row = Math.round(iz)
    for (let b = max(0, row - 1); b <= min(nz - 1, row + 1); b++) {
      for (let a = max(0, col - 1); a <= min(nx - 1, col + 1); a++) {
        const i = b * nx + a
        if (depth[i] < 0.06) continue
        const weight = max(0, 1 - ((a - ix) ** 2 + (b - iz) ** 2) * 0.55)
        const bubble = energy * weight * weight
        foam[i] = max(foam[i], bubble)
        ripples[4 * i + 2] = foam[i] * 255
        ripples[4 * i + 3] = max(ripples[4 * i + 3], bubble * 146)
      }
    }
  }
  function hullWakes(dt) {
    for (const { x, z, yaw, s, vx, vz, list } of boats) {
      const water = sim.sample(x, z, sample)
      const u = water.vx - vx,
        v = water.vz - vz,
        speed = sqrt(u * u + v * v)
      const energy = smooth(0.22, 2.14, speed) * smooth(0.06, 0.46, water.depth) * (1 - list * 0.53)
      if (energy < 0.015) continue
      const tx = u / speed,
        tz = v / speed
      const ax = sin(yaw),
        az = Math.cos(yaw)
      const beam = Math.hypot(0.6 * (tx * ax + tz * az), 1.81 * (tx * az - tz * ax)) * s
      const shifted = z + breakerOffset(x, z, sim.time)
      // Only the windward portion of the elliptical waterline throws spray.
      for (let j = 0; j < 18; j++) {
        const angle = (j * Math.PI) / 9
        const a = 1.79 * Math.cos(angle),
          b = 0.64 * sin(angle)
        const lx = a * ax + b * az,
          lz = a * az - b * ax
        const bearing = -(lx * tx + lz * tz) / Math.hypot(a, b)
        if (bearing <= 0) continue
        aerate(x + lx * s, shifted + lz * s, energy * (0.67 + 0.49 * bearing))
        if (bearing > 0.76 && energy > 0.4)
          spray.burst(
            sim.time,
            dt,
            x + lx * s,
            water.surface,
            z + lz * s,
            u * 0.36,
            v * 0.36,
            0.49 * energy,
            6 * energy,
          )
      }
      // Two diverging arms point downstream relative to the moving hull.
      // A moored broadside ship therefore throws a wider wake than a skiff.
      const length = 1.33 * s + 1.27 * min(speed, 3.4)
      for (let d = 0; d < length; d += dx * 0.64) {
        const power = energy * (1 - d / length)
        const width = beam + d * 0.315
        aerate(x + tx * d + tz * width, shifted + tz * d - tx * width, power)
        aerate(x + tx * d - tz * width, shifted + tz * d + tx * width, power)
      }
    }
  }

  function rings() {
    for (let k = impacts.length - 1; k >= 0; k--) {
      const { x, z, u, v, t, p } = impacts[k],
        age = sim.time - t
      if (age >= 1.42) {
        impacts.splice(k, 1)
        continue
      }
      const xCenter = (x - x0 + u * age * 0.42) / dx,
        zCenter = (z - z0 + v * age * 0.42) / dx
      const radius = 0.16 + age * (1.12 + p * 0.94),
        strength = p * (1 - age / 1.42)
      const size = (radius + 0.7) / dx
      for (let row = max(0, floor(zCenter - size)); row <= min(nz - 1, zCenter + size); row++) {
        for (let col = max(0, floor(xCenter - size)); col <= min(nx - 1, xCenter + size); col++) {
          const i = row * nx + col
          if (depth[i] < 0.04) continue
          const gx = (col - xCenter) * dx,
            gz = (row - zCenter) * dx
          const d = sqrt(gx * gx + gz * gz),
            tip = (d - radius) * 3.1
          const mass = strength * exp(-tip * tip)
          const slope = (92 * tip * mass) / max(0.18, d)
          ripples[i * 4] += slope * gx
          ripples[i * 4 + 1] += slope * gz
          ripples[i * 4 + 3] = max(ripples[i * 4 + 3], mass * 176)
          foam[i] = max(foam[i], mass)
          ripples[i * 4 + 2] = foam[i] * 255
        }
      }
    }
  }
  let foam = new Float32Array(count),
    old = new Float32Array(count)
  function update(dt) {
    const diffusion = exp(-dt * 0.69)
    const { silt, air, foundations } = sim
    for (let i = 0; i < count; i++) eta[i] = bed[i] + depth[i]
    for (let i = 0; i < count; i++) {
      const j = 4 * i,
        ix = i % nx,
        iz = floor(i / nx)
      const l = ix ? i - 1 : i,
        r = ix < nx - 1 ? i + 1 : i
      const b = iz ? i - nx : i,
        f = iz < nz - 1 ? i + nx : i
      // Extend wet elevation across one dry sample, never the other way
      // around. Clipping against the actual ground recovers fine shorelines.
      if (depth[i] < 0.003) {
        let sum = 0,
          wet = 0
        if (depth[l] > 0.003) {
          sum += eta[l]
          wet++
        }
        if (depth[r] > 0.003) {
          sum += eta[r]
          wet++
        }
        if (depth[b] > 0.003) {
          sum += eta[b]
          wet++
        }
        if (depth[f] > 0.003) {
          sum += eta[f]
          wet++
        }
        levels[j] = half(wet ? sum / wet : bed[i] - 0.23)
        levels[j + 1] = levels[j + 2] = levels[j + 3] = 0
        ripples[j] = ripples[j + 1] = 128
        transport[j] = transport[j + 2] = transport[j + 3] = 0
        transport[j + 1] = 128
        foam[i] = ripples[j + 2] = ripples[j + 3] = 0
        continue
      }
      const h = eta[i],
        u = vx[i],
        v = vz[i],
        speed = sqrt(u * u + v * v)
      const a0 = depth[l] > 0.003 ? h - eta[l] : max(0, h - bed[l])
      const a1 = depth[r] > 0.003 ? h - eta[r] : max(0, h - bed[r])
      const a2 = depth[b] > 0.003 ? h - eta[b] : max(0, h - bed[b])
      const a3 = depth[f] > 0.003 ? h - eta[f] : max(0, h - bed[f])
      const gx = (a0 - a1) / (2 * dx),
        gz = (a2 - a3) / (2 * dx)
      // Convergence and surface slope supply bubbles. Backtrace in world
      // velocity to give foam a finite lifetime in a downstream eddy.
      const convergence = max(0, vx[l] - vx[r] + vz[b] - vz[f]) / (2 * dx)
      const dv = (vz[r] - vz[l]) / (2 * dx),
        du = (vx[f] - vx[b]) / (2 * dx)
      const curl = dv - du
      // High shear at a jet margin, as distinct from a flat, uniform run.
      const shear = smooth(0.27, 2.34, abs(dv) + abs(du)) * smooth(0.06, 0.62, speed)
      // Project velocity onto the upstream face of intact foundations.
      // Removal of the hydraulic obstacle and of this wake are co-timed.
      const strike =
        smooth(
          0.18,
          1.71,
          u * (foundations[r] - foundations[l]) + v * (foundations[f] - foundations[b]),
        ) * smooth(0.03, 0.23, depth[i])
      transport[j] = silt[i] * 255
      transport[j + 1] = 128 + curl * 54
      transport[j + 2] = shear * 255
      transport[j + 3] = strike * 255
      const jump = max(a0, a1, a2, a3, 0)
      const energy =
        (0.103 * speed +
          0.34 * convergence +
          0.58 * sqrt(gx * gx + gz * gz) +
          0.13 * jump +
          0.43 * shear +
          0.77 * strike) *
        smooth(0.01, 0.26, depth[i]) *
        smooth(0, 2, nz - iz - 1)
      const active = smooth(0.39, 1.17, energy)
      const entrained = backtrace(old, nx, nz, ix - (u * dt) / dx, iz - (v * dt) / dx) * diffusion
      foam[i] = max(entrained, 0.77 * air[i], smooth(0.28, 1.12, energy))
      levels[j] = half(h)
      levels[j + 1] = half(u)
      levels[j + 2] = half(v)
      levels[j + 3] = half(smooth(0.002, 0.086, depth[i]))
      ripples[j] = 128 + gx * 85
      ripples[j + 1] = 128 + gz * 85
      ripples[j + 2] = foam[i] * 255
      ripples[j + 3] = active * 255
      if (active > 0.31 && (speed > 0.56 || convergence > 0.54)) {
        const x = x0 + ix * dx,
          z = z0 + iz * dx
        const lip = active * smooth(0.21, 0.71, gz) * smooth(0.66, 2.22, -v) * smooth(24, 34, z)
        spray.burst(
          sim.time,
          dt,
          x,
          h + lip * 0.85,
          z - breakerOffset(x, z, sim.time) - lip * 0.67,
          u,
          v - lip * 1.88,
          0.42 + 0.53 * active + 0.66 * lip + 0.29 * strike,
          (9 + 21 * lip + 33 * strike) * active * active,
        )
      }
    }
    for (const [index, gate] of sim.gates.entries()) {
      if (!gate.damage) continue
      const { x, z } = gate
      const water = sim.sample(x, z + 1.64, sample)
      const kick = gate.broken ? max(0, 1 - (sim.time - gate.brokenAt) / 1.32) * gate.aperture : 0
      const radius = index ? 2.6 : 1.2
      const jet = smooth(0.51, 3.71, gate.discharge / (2 * radius * max(0.18, water.depth)))
      // The incoming jet separates around both piers. Upon failure the
      // upstream head is released and the sheet of spray follows it inward.
      const force = gate.broken ? 0.72 * jet + 1.48 * kick : 0.86 + 0.61 * gate.damage
      if (force < 0.2) continue
      for (let side = -1; side <= 1; side++) {
        const offset = (gate.broken ? 0.71 * radius * gate.aperture : 0.91) * side
        const height = sim.sample(x + offset, z + (gate.broken ? -0.8 : 1.28), sample).surface
        spray.burst(
          sim.time,
          dt,
          x + offset,
          height,
          z + (gate.broken ? -0.64 : 1.24),
          side * 0.75,
          gate.broken ? -2.5 : 0.7,
          force,
          142 * force,
        )
        if (!side || !gate.broken || !jet) continue
        // Integrate two separated shear layers away from the surviving
        // jambs. Stop on a dry bank or if the current turns upstream.
        let px = x + offset,
          pz = z - 0.64
        for (let j = 0; j < 12; j++) {
          const w = sim.sample(px, pz, sample)
          if (w.depth < 0.06 || w.vz >= -0.12) break
          const strength = jet * (1 - j / 12) * smooth(0.31, 2.44, -w.vz)
          aerate(px, pz, 1.18 * strength)
          px += w.vx * 0.107 + side * 0.036
          pz += w.vz * 0.107
        }
      }
    }
    hullWakes(dt)
    rings()
    ;[old, foam] = [foam, old]
    head.needsUpdate = wake.needsUpdate = drift.needsUpdate = true
  }
  return {
    head,
    wake,
    drift,
    update,
    splash,
    hulls(list) {
      boats = list
    },
    reset() {
      old.fill(0)
      impacts.length = 0
    },
  }
}

export function createSurge(world, sim, bedMap) {
  const { nx, nz, x0, z0, dx } = sim
  const spray = makeSpray(world)
  const fields = makeFields(sim, spray)
  const shader = {
    name: '九湾涌潮',
    uniforms: {
      ...T.UniformsLib.lights,
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      t: { value: 0 },
      dusk: { value: 0 },
      plane: { value: 0 },
      clarity: { value: 1 },
      head: { value: null },
      wake: { value: null },
      drift: { value: null },
      detail: { value: null },
      bed: { value: null },
      haze: { value: new T.Vector2() },
      mist: { value: null },
      grid: { value: new T.Vector4(x0 - dx * 0.5, z0 - dx * 0.5, 1 / (nx * dx), 1 / (nz * dx)) },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
  }
  const sea = new Reflector(waterGrid(sim), {
    shader,
    textureWidth: 672,
    textureHeight: 448,
    multisample: 0,
  })
  sea.rotation.x = -Math.PI / 2
  sea.name = '东海涌潮'
  sea.material.lights = true
  sea.receiveShadow = true
  sea.material.transparent = true
  sea.material.forceSinglePass = true
  sea.material.side = T.DoubleSide
  sea.renderOrder = -1
  const uniform = sea.material.uniforms
  uniform.head.value = fields.head
  uniform.wake.value = fields.wake
  uniform.drift.value = fields.drift
  uniform.detail.value = capillaries()
  uniform.bed.value = bedMap
  uniform.mist.value = world.fog.color
  world.add(sea)
  const drawReflection = sea.onBeforeRender
  const matrix = new T.Matrix4(),
    eye = new T.Vector3(),
    probe = {}
  let mirrorTime = -1,
    fieldTime = -1,
    refresh = true
  sea.onBeforeRender = function (...args) {
    if (refresh) {
      drawReflection.apply(this, args)
      refresh = false
    }
  }
  function reset() {
    fields.reset()
    spray.reset()
    mirrorTime = fieldTime = -1
  }
  function update(dt, dusk, camera) {
    const t = sim.time
    if (t < fieldTime) reset()
    if (t !== fieldTime) {
      const advance = fieldTime < 0 && t > 0 ? 0.36 : min(0.36, max(0, dt))
      fields.update(advance)
      fieldTime = t
    }
    spray.update(t, dusk)
    uniform.haze.value.set(world.fog.near, world.fog.far)
    uniform.t.value = t
    const now = performance.now()
    camera.getWorldDirection(eye)
    eye.multiplyScalar(min(138, camera.position.y / max(0.06, -eye.y))).add(camera.position)
    sim.sample(eye.x, eye.z, probe)
    // Planar reflection is exact for still water. Focus it on the wet patch
    // in view and attenuate its contribution on steep/non-coplanar bores.
    const y = min(camera.position.y - 0.21, probe.depth > 0.02 ? probe.surface : 0)
    const moving = !matrix.equals(camera.matrixWorld)
    const old = matrix.elements,
      current = camera.matrixWorld.elements
    const translation = Math.hypot(
      old[12] - current[12],
      old[13] - current[13],
      old[14] - current[14],
    )
    const rotation = Math.hypot(old[8] - current[8], old[9] - current[9], old[10] - current[10])
    const error = translation / max(2, camera.position.y - y) + 1.7 * rotation
    const stale = moving || abs(y - sea.position.y) > 0.21
    const elapsed = now - mirrorTime
    if (
      mirrorTime < 0 ||
      error > 0.87 ||
      uniform.dusk.value !== +dusk ||
      (stale && elapsed > 260) ||
      (!stale && elapsed > 664)
    ) {
      matrix.copy(camera.matrixWorld)
      sea.position.y = uniform.plane.value = y
      mirrorTime = now
      refresh = true
    }
    uniform.dusk.value = +dusk
    uniform.clarity.value = refresh ? 1 : 1 - 0.68 * smooth(0.04, 0.41, error)
  }
  return {
    update,
    reset,
    splash: fields.splash,
    hulls: fields.hulls,
    dispose() {
      world.remove(sea)
      sea.dispose()
      sea.geometry.dispose()
      fields.head.dispose()
      fields.wake.dispose()
      fields.drift.dispose()
      uniform.detail.value.dispose()
      spray.dispose()
    },
  }
}
