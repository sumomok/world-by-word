import * as T from 'three'
import { smooth } from './pass-plan.js'

// The broken cloud sheet and light drift together. Anchor the skydome on the
// eye, so tracking the flood never translates a far-away cloud like a street prop.
export function weather(world, renderer) {
  const dome = new T.Mesh(
    new T.SphereGeometry(370, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { t: { value: 0 }, dusk: { value: 0 }, horizon: { value: world.fog.color } },
      vertexShader: `
      varying vec3 ray;
      void main() {
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      }`,
      fragmentShader: `
      varying vec3 ray; uniform float t,dusk; uniform vec3 horizon;
      float hash(vec2 p) {
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 st) {
        vec2 u=floor(st),f=fract(st);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(u),hash(u+vec2(1,0)),f.x),
          mix(hash(u+vec2(0,1)),hash(u+1.),f.x),f.y);
      }
      void main() {
        vec3 d=normalize(ray);
        vec2 p=d.xz*2.5/(max(0.,d.y)+.25)+vec2(.012,.029)*t;
        float n=0., amp=.53;
        for(int i=0; i<5; i++){
          n+=amp*noise(p);
          p=mat2(1.66,1.26,-1.26,1.66)*p;
          amp*=.5;
        }
        vec3 sky=mix(vec3(.164,.343,.437),vec3(.173,.175,.256),dusk);
        vec3 veil=mix(vec3(.7,.76,.76),vec3(.76,.39,.24),dusk);
        vec3 cloud=mix(veil,vec3(.089,.146,.194),smoothstep(.44,.74,n));
        float sun=pow(max(0.,dot(d,normalize(vec3(-.84,.35,.39)))),13.);
        vec3 c=mix(sky,cloud,smoothstep(.21,.49,n))+vec3(1.,.7,.44)*sun;
        gl_FragColor=vec4(mix(horizon,c,smoothstep(.0,.25,d.y)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = 200
  world.add(dome)
  const sun = new T.DirectionalLight()
  sun.castShadow = true
  const maxMap = Math.min(renderer.capabilities.maxTextureSize, 3072)
  sun.shadow.mapSize.set(maxMap, maxMap)
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.03
  Object.assign(sun.shadow.camera, {
    left: -53,
    right: 53,
    top: 57,
    bottom: -57,
    near: 1,
    far: 193,
  })
  sun.shadow.camera.updateProjectionMatrix()
  const sky = new T.HemisphereLight(0xdbeaff, 0xf2d5b0)
  const rim = new T.DirectionalLight(0xd6f5ff)
  rim.position.set(27, 20, -49)
  world.add(sun, sky, rim)
  const windows = new Set()
  world.traverse((m) => {
    if (m.name === 'window' && m.material?.emissive) windows.add(m.material)
  })
  const day = new T.Color(0xbccec9),
    storm = new T.Color(0x869fa9)
  const duskLight = new T.Color(0xf39d69),
    duskSky = new T.Color(0xc0857c)
  let lit = null
  function light(t, dusk, distance) {
    const force = smooth(1, 10, t) * 0.49 + smooth(23, 42, t) * 0.51 - smooth(48, 60, t) * 0.65
    world.fog.near = Math.max(18, distance * 0.84)
    world.fog.far = world.fog.near + 90 - force * 20
    world.fog.color.copy(dusk ? duskLight : day).lerp(dusk ? duskSky : storm, force)
    dome.material.uniforms.t.value = t
    dome.material.uniforms.dusk.value = Number(dusk)
    world.environmentIntensity = dusk ? 0.2 : 0.33
    renderer.toneMappingExposure = dusk ? 1 : 1.08
    sun.intensity = (dusk ? 3.8 : 3.18) * (1 - force * 0.3)
    sky.intensity = (dusk ? 0.55 : 1.03) - force * 0.08
    rim.intensity = (dusk ? 0.96 : 0.63) + force * 0.16
    if (lit === dusk) return
    lit = dusk
    sun.position.set(...(dusk ? [-79, 33, -30] : [-55, 62, 25]))
    sky.color.set(dusk ? 0xc1c5ff : 0xe0f0ff)
    sun.color.set(dusk ? 0xff995b : 0xffe0b8)
    for (const m of windows) {
      m.emissive.set(dusk ? 0xff6416 : 0x431906)
      m.emissiveIntensity = dusk ? 1.65 : 0.17
    }
    renderer.shadowMap.needsUpdate = true
  }
  return light
}

// Optional, local sound effects. No soundtrack or network assets. The wind,
// whitewater and short timber impacts use filtered noise, never the microphone.
export function createSurf() {
  let ctx,
    master,
    low,
    wash,
    noise,
    previous = null
  let enabled = false
  function layer(cutoff, q, loop = true) {
    const source = ctx.createBufferSource()
    const band = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    band.type = 'bandpass'
    band.frequency.value = cutoff
    band.Q.value = q
    gain.gain.value = 0
    source.buffer = noise
    source.loop = loop
    source.connect(band).connect(gain).connect(master)
    source.start(0, Math.random() * 1.1)
    return { gain: gain.gain, source, band }
  }
  function burst(f, amp, tail) {
    const { gain, source, band } = layer(f, 0.91, false)
    const t = ctx.currentTime
    band.frequency.exponentialRampToValueAtTime(f * 0.33, t + tail)
    gain.linearRampToValueAtTime(amp, t + 0.012)
    gain.exponentialRampToValueAtTime(0.0001, t + tail)
    source.stop(t + tail)
  }
  async function toggle() {
    if (!ctx) {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.gain.value = 0
      master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
      noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      low = layer(152, 0.48)
      wash = layer(1210, 0.78)
    }
    if (ctx.state === 'suspended') await ctx.resume()
    enabled = !enabled
    if (!enabled) master.gain.setTargetAtTime(0, ctx.currentTime, 0.035)
    previous = null
    return enabled
  }
  function update(sim, damage, active) {
    if (!enabled) return
    const t = ctx.currentTime,
      time = sim.time
    const gates = sim.gates.filter((g) => g.broken).length
    const collapsed = damage.collapsed + (damage.harbourCollapsed || 0)
    const rumble = smooth(0, 7, time) * (0.86 - smooth(43, 60, time) * 0.56)
    low.gain.setTargetAtTime(0.11 + rumble * 0.84, t, 0.28)
    wash.gain.setTargetAtTime(0.023 + rumble * (0.08 + 0.015 * Math.sin(time * 2.7)), t, 0.27)
    master.gain.setTargetAtTime(active ? 0.7 : 0, t, 0.043)
    if (previous && active && time - previous.time < 0.35 && time > previous.time) {
      if (gates > previous.gates) {
        burst(247, 3.2, 1.33)
        burst(1872, 0.75, 0.51)
      } else if (collapsed > previous.collapsed) {
        burst(385, 1.19, 0.66)
        burst(2180, 0.23, 0.16)
      }
    }
    previous = active ? { time, gates, collapsed } : null
  }
  return { toggle, update }
}
