import * as T from 'three'
import { setEnvironment, surface } from './town-surfaces.js'
import { modelFor } from './town-kit.js'
import { selectableModel } from './town-selection.js'
import { rotorReport } from './town-plan.js'
import { hasMotion, rigModel, poseMotion } from './town-motion.js'
import { streetPortrait } from './town-street-file.js'
import { illuminateBuilding, localLights, prepareLighting, lightTerrain } from './town-lighting.js'

// The showcase uses one GL context, one depth buffer and a shared camera
// orientation for all three specimens. Effects run only when a frame changes.
const V = (...xyz) => new T.Vector3(...xyz)
const tau = Math.PI * 2
const styles = {
  storybook: {
    sky: 0xe1ebd8,
    ground: 0xc1d6c6,
    cap: 0xe6dec8,
    edge: 0x89603e,
    band: 0xf6c368,
    key: 0xffefd7,
    bounce: 0xe7cabb,
  },
  tech: {
    sky: 0x344554,
    ground: 0x101c2a,
    cap: 0x384952,
    edge: 0x19242f,
    band: 0x8af4ff,
    key: 0xd6e9ff,
    bounce: 0x8797bd,
  },
  real: {
    sky: 0xddd7cb,
    ground: 0xb9b0a1,
    cap: 0xb9b6ac,
    edge: 0x5b4a3e,
    band: 0xbe955b,
    key: 0xffe2c4,
    bounce: 0xcfb89f,
  },
}
function disposeTree(root) {
  const drop = new Set()
  root.traverse((o) => {
    if (o.isInstancedMesh) drop.add(o)
    if (o.geometry) drop.add(o.geometry)
    if (o.material) drop.add(o.material)
    o.shadow?.dispose()
  })
  for (const x of drop) x.dispose()
}
function pedestal(style, p) {
  const g = new T.Group()
  const tech = style === 'tech'
  const metal = new T.MeshStandardMaterial({ color: p.edge, roughness: 0.37, metalness: 0.54 })
  const band = new T.MeshStandardMaterial({ color: p.band, roughness: 0.26, metalness: 0.62 })
  if (tech) band.emissive.set(p.band).multiplyScalar(0.88)
  function disc(radius, r2, y, h, m) {
    const obj = new T.Mesh(new T.CylinderGeometry(radius, r2, h, 128), m)
    obj.position.y = y
    obj.receiveShadow = true
    g.add(obj)
  }
  const top = surface(tech ? 'metal' : 'stone', style)
  top.vertexColors = false
  top.color.set(p.cap)
  top.metalness = tech ? 0.37 : 0.08
  top.roughness = tech ? 0.58 : 0.84
  disc(1.72, 1.75, -0.03, 0.06, top)
  disc(1.75, 1.75, -0.093, 0.066, metal)
  disc(1.751, 1.751, -0.097, 0.012, band)
  disc(1.748, 1.69, -0.147, 0.044, metal)
  disc(1.64, 1.64, -0.192, 0.046, metal)
  const line = new T.Mesh(new T.RingGeometry(1.596, 1.607, 128), band)
  line.rotation.x = -Math.PI / 2
  line.position.y = 0.002
  g.add(line)
  const ticks = new T.InstancedMesh(new T.BoxGeometry(), band, 80)
  for (let i = 0; i < 80; i++) {
    const a = (tau * i) / 80
    const m = new T.Matrix4().makeRotationY(a)
    m.scale(V(i % 5 ? 0.007 : 0.015, 0.004, i % 5 ? 0.024 : 0.06))
    m.setPosition(1.658 * Math.sin(a), 0.001, 1.658 * Math.cos(a))
    ticks.setMatrixAt(i, m)
  }
  ticks.receiveShadow = true
  g.add(ticks)
  return g
}

const vertexShader = `
varying vec2 vUv;
void main(){
 vUv=uv;
 gl_Position=vec4(position.xy,0.,1.);
}`
// View-space offsets are linear in the orthographic depth. Reconstruct the
// less discontinuous tangent on each axis to avoid black fringes on outlines.
const fragmentShader = `
 varying vec2 vUv;
 uniform sampler2D lit,depthMap,softLight;
 uniform vec2 worldSize,pixel;
 uniform vec3 sky,ground;
 uniform float intensity,halo;
 uniform vec2 foot,radii;
 float hash(vec2 p){return fract(52.982 * fract(dot(p,vec2(.06711056,.00583715))));}
 float z(vec2 uv){ return -texture2D(depthMap,uv).r * 32.; }
 float occlusion(vec2 uv,float center,float noise){
   float l=center-z(uv-vec2(pixel.x,0)),r=z(uv+vec2(pixel.x,0))-center;
   float d=center-z(uv-vec2(0,pixel.y)),u=z(uv+vec2(0,pixel.y))-center;
   vec2 slope=vec2(abs(l)<abs(r)?l:r,abs(d)<abs(u)?d:u)/(pixel*worldSize);
   vec3 n=normalize(vec3(-slope,1.));
   float a=noise*6.28318;
   vec2 dir=vec2(cos(a),sin(a));
   float total=0.;
   for(int i=0;i<24;++i){
     float f=(float(i)+.5)/24.;
     vec2 xy=dir*(.013+f*f*.32);
     vec3 v=vec3(xy,z(uv+xy/worldSize)-center);
     float radius=length(v);
     total+=max(0.,dot(n,v)/radius-.075-.0015/radius) * (1.-smoothstep(.035,.465,radius));
     dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
   }
   return clamp(1.-total*(intensity/24.),.4,1.);
 }
 void main(){
   vec4 c=texture2D(lit,vUv);
   float sceneZ=z(vUv);
   float noise=hash(gl_FragCoord.xy);
   vec2 p=(vUv-foot)/radii;
   float s=dot(p,p);
   vec3 backdrop=mix(ground,sky,smoothstep(-.08,1.04,vUv.y));
   backdrop*=1.12-.56*dot(vUv-.5,vUv-.5);
   backdrop*=1.-.49*exp(-s*.84)-.34*exp(-s*s*1.1);
   if(sceneZ> -31.99)c.rgb*=occlusion(vUv,sceneZ,noise);
   gl_FragColor=vec4(c.rgb+(1.-c.a)*backdrop+texture2D(softLight,vUv).rgb*halo,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   gl_FragColor.rgb+=(noise-.5)/255.;
 }`

// Extract bright surfaces before filtering. A separable Gaussian at quarter
// resolution avoids the noisy halo of randomly sampling sub-pixel light strips.
const bloomShader = `
 varying vec2 vUv;
 uniform sampler2D source;
 uniform vec2 stepUV;
 uniform bool bright;
 vec3 filterAt(vec2 p){
   vec3 c=texture2D(source,p).rgb;
   return bright?max(vec3(0.),c-.94):c;
 }
 void main(){
   vec3 result;
   if(bright){
     vec2 dx=stepUV;
     vec2 dy=vec2(-dx.x,dx.y);
     result=.25*(filterAt(vUv+dx)+filterAt(vUv-dx)+filterAt(vUv+dy)+filterAt(vUv-dy));
   }else{
     vec2 a=stepUV*1.384615, b=stepUV*3.230769;
     result=filterAt(vUv)*.227027;
     result+=(filterAt(vUv+a)+filterAt(vUv-a))*.316216;
     result+=(filterAt(vUv+b)+filterAt(vUv-b))*.070270;
   }
   gl_FragColor=vec4(result,1.);
 }`

function makePass(renderer) {
  const half = renderer.extensions.has('EXT_color_buffer_float')
  const target = new T.WebGLRenderTarget(1, 1, {
    type: half ? T.HalfFloatType : T.UnsignedByteType,
    samples: Math.min(4, renderer.capabilities.maxSamples),
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const buffers = [0, 1].map(
    () => new T.WebGLRenderTarget(1, 1, { type: target.texture.type, depthBuffer: false }),
  )
  const blur = new T.ShaderMaterial({
    uniforms: {
      source: { value: target.texture },
      bright: { value: true },
      stepUV: { value: new T.Vector2() },
    },
    fragmentShader: bloomShader,
    vertexShader,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  })
  const uniforms = {}
  const params = {
    lit: target.texture,
    depthMap: target.depthTexture,
    softLight: buffers[0].texture,
    worldSize: new T.Vector2(),
    pixel: new T.Vector2(),
    foot: new T.Vector2(),
    radii: new T.Vector2(),
    sky: new T.Color(),
    ground: new T.Color(),
    intensity: 1,
    halo: 0,
  }
  for (const [name, value] of Object.entries(params)) uniforms[name] = { value }
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthWrite: false,
    depthTest: false,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
  quad.frustumCulled = false
  const camera = new T.Camera()
  return {
    draw(scene, cam, style, x, y, w, h, phase) {
      const night = phase === 'night',
        dusk = phase === 'dusk'
      target.setSize(w, h)
      renderer.setRenderTarget(target)
      renderer.setClearColor(0, 0)
      renderer.render(scene, cam)
      const spanX = cam.right - cam.left,
        spanY = cam.top - cam.bottom
      for (const b of buffers) b.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
      quad.material = blur
      const radius = Math.min(0.017 / spanX, 6 / w)
      for (let i = 0; i < 3; i++) {
        blur.uniforms.source.value = i ? buffers[(i + 1) % 2].texture : target.texture
        blur.uniforms.bright.value = i === 0
        blur.uniforms.stepUV.value.set(
          i === 0 ? 1 / w : i === 1 ? radius : 0,
          i === 0 ? 1 / h : i === 2 ? (radius * w) / h : 0,
        )
        renderer.setRenderTarget(buffers[i % 2])
        renderer.render(quad, camera)
      }
      quad.material = mat
      const contact = V(0, -0.22, 0).project(cam)
      params.foot.set(contact.x * 0.5 + 0.5, contact.y * 0.5 + 0.5)
      params.radii.set(1.68 / spanX, (0.2 + 1.64 * Math.abs(cam.matrixWorld.elements[9])) / spanY)
      params.worldSize.set(spanX, spanY)
      params.pixel.set(1 / w, 1 / h)
      params.sky.set(night ? 0x30455d : dusk ? 0x856c83 : styles[style].sky)
      params.ground.set(night ? 0x111825 : dusk ? 0xd6a481 : styles[style].ground)
      uniforms.intensity.value = style === 'storybook' ? 1.32 : 1.82
      uniforms.halo.value = night ? 0.62 : dusk ? 0.37 : style === 'tech' ? 0.27 : 0.09
      renderer.setRenderTarget(null)
      renderer.setViewport(x, y, w, h)
      renderer.setScissor(x, y, w, h)
      renderer.render(quad, camera)
    },
    dispose() {
      quad.geometry.dispose()
      mat.dispose()
      target.dispose()
      blur.dispose()
      for (const b of buffers) b.dispose()
    },
  }
}
function gapGuide(points) {
  const [a, b] = points.map((p) => V(...p).multiplyScalar(0.01))
  const length = a.distanceTo(b)
  const group = new T.Group()
  // Dark rim keeps the endpoints legible against light plaster and snow.
  for (const [layer, color] of [0x211b29, 0xffcc17].entries()) {
    const edge = layer ? 0 : 0.011
    const line = new T.MeshBasicMaterial({
      color,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
    const dot = new T.SphereGeometry(Math.min(0.038, Math.max(0.014, length * 0.105)) + edge, 16, 10)
    const add = (geometry, point) => {
      const o = new T.Mesh(geometry, line)
      o.renderOrder = 20 + layer
      o.position.copy(point)
      group.add(o)
      return o
    }
    add(dot, a)
    add(dot, b)
    if (length > 0.0001) {
      const r = 0.011 + edge
      const bridge = add(new T.CylinderGeometry(r, r, length, 8), a.clone().lerp(b, 0.5))
      bridge.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())
    }
  }
  return group
}
function createSpecimen(renderer, style) {
  const p = styles[style],
    tech = style === 'tech'
  const world = new T.Scene(),
    camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 32.1)
  const release = setEnvironment(renderer, world, style)
  world.environmentIntensity = tech ? 0.82 : style === 'storybook' ? 0.33 : 0.63
  const sun = new T.DirectionalLight(p.key, tech ? 2.4 : 2.1)
  sun.position.set(-3.3, 5.6, 3.7)
  sun.target.position.set(0, 1.1, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, {
    left: -2.8,
    right: 2.8,
    top: 3.05,
    bottom: -2.8,
    near: 0.1,
    far: 14,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.005
  sun.shadow.bias = -0.00013
  sun.shadow.autoUpdate = false
  const hemi = new T.HemisphereLight(0xf6fbff, p.bounce, tech ? 0.72 : 1.04)
  const rim = new T.DirectionalLight(tech ? 0x8ce6ff : 0xffe3bd, tech ? 3.6 : 2.1)
  rim.position.set(1.2, 3, -3.9)
  const fill = new T.DirectionalLight(tech ? 0xffcaaa : 0xc7daff, tech ? 0.78 : 0.47)
  fill.position.set(4, 1.2, 1.5)
  const { lights: lanterns, aim } = localLights()
  let previous, region
  function illuminate(phase) {
    if (previous === phase) return
    previous = phase
    const night = phase === 'night',
      dusk = phase === 'dusk'
    world.environmentIntensity = night
      ? 0.15
      : dusk
        ? 0.34
        : tech
          ? 0.82
          : style === 'storybook'
            ? 0.33
            : 0.63
    sun.color.set(night ? 0xb5cfff : dusk ? 0xffb170 : p.key)
    sun.intensity = night ? 0.66 : dusk ? 2.7 : tech ? 2.4 : 2.1
    if (dusk) sun.position.set(-5, 3.5, 1.2)
    else sun.position.set(-3.3, 5.6, 3.7)
    sun.shadow.needsUpdate = true
    hemi.intensity = night ? 0.25 : dusk ? 0.52 : tech ? 0.72 : 1.04
    rim.intensity = night ? 1.8 : dusk ? 2.65 : tech ? 3.6 : 2.1
    rim.color.set(night ? 0x689bff : dusk ? 0xffaf68 : tech ? 0x8ce6ff : 0xffe3bd)
    fill.intensity = night ? 0.57 : dusk ? 0.78 : tech ? 0.78 : 0.47
    fill.color.set(night ? 0xffb371 : dusk ? 0xa4b8fc : tech ? 0xffcaaa : 0xc7daff)
    if (fixture) lightTerrain(model, phase)
    else aim(illuminateBuilding(model, region, style, phase), tech)
  }
  const base = pedestal(style, p)
  world.add(hemi, sun, sun.target, rim, fill, base, ...lanterns)
  let model,
    fixture,
    selection,
    closeup,
    joints,
    moving,
    bounds,
    triangles = 0
  return {
    world,
    camera,
    style,
    pick(x, y) {
      return selection?.pick(camera, x, y) ?? -1
    },
    select(index, isolate) {
      if (!selection) return
      const box = selection.select(index, isolate)
      closeup = isolate ? box : null
      base.visible = !isolate
      sun.shadow.needsUpdate = true
    },
    load(theme, b, editing) {
      if (model) {
        world.remove(model)
        disposeTree(model)
      }
      closeup = null
      base.visible = true
      selection = editing ? selectableModel(theme, { ...b, style }) : null
      fixture = b.fixture
      model = fixture
        ? streetPortrait(theme, style, fixture)
        : (selection?.model ?? modelFor(theme, { ...b, style }))
      if (b.emphasis)
        model.traverse((mesh) => {
          if (!mesh.isMesh) return
          const m = mesh.material
          mesh.castShadow = false
          mesh.receiveShadow = false
          if (b.gap && !b.replace && mesh.parent?.name !== '自定义构件') {
            m.color.set('#14cde7')
            m.vertexColors = false
            m.transparent = true
            m.opacity = 0.29
            m.depthWrite = false
            return
          }
          if (b.gap && mesh.name === 'glass') {
            m.metalness = 0
            m.roughness = 0.55
            m.emissive.set(0xf10b25)
            m.emissiveIntensity = 0.18
            return
          }
          if (mesh.name === 'paint') return
          m.transparent = true
          m.opacity = mesh.name === 'glass' ? 0.46 : 0.128
          m.depthWrite = false
        })
      joints = null
      moving = fixture ? !!model.userData.pose : !selection && !b.gap && hasMotion(model)
      world.add(model)
      region = theme
      previous = null
      triangles = 0
      model.traverse((o) => {
        if (o.isMesh)
          triangles +=
            ((o.isInstancedMesh ? o.count : 1) *
              (o.geometry.index?.count ?? o.geometry.attributes.position.count)) /
            3
      })
      bounds = new T.Box3().setFromObject(model)
      // A pump at full extension or a lifted hammer rises above its rest box.
      if (fixture?.site.type === 'craft' && fixture.side === 'corner')
        bounds.max.y = model.scale.y * 0.635
      if (fixture?.site.type === 'supply' && fixture.side === 'long')
        bounds.max.y = model.scale.y * 0.633
      if (b.gap) model.add(gapGuide(b.gap))
      // Keep the frame steady even if a long blade is horizontal at rest.
      if (b.rotors)
        for (const { axis, rotor, radiusCm } of rotorReport({ buildings: [b] })) {
          if (axis !== 'y')
            bounds.max.y = Math.max(bounds.max.y, (b.rotors[rotor - 1].pivot[1] + radiusCm) / 100)
        }
      sun.shadow.needsUpdate = true
      return Math.round(triangles)
    },
    movable() {
      return moving
    },
    spin(seconds) {
      if (!moving) return
      if (fixture) {
        model.userData.pose(seconds)
        sun.shadow.needsUpdate = true
        return
      }
      if (!joints) {
        prepareLighting(model)
        joints = rigModel(model)
      }
      poseMotion(joints, seconds)
      sun.shadow.needsUpdate = true
    },
    pose(width, height, yaw, pitch, magnification, phase, pan) {
      illuminate(phase)
      const h = bounds.max.y
      const aspect = width / height
      const eye = closeup?.getCenter(V()) ?? V(0, h * 0.45 - 0.08, 0)
      const dir = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      camera.position.copy(eye).addScaledVector(dir, 11)
      camera.lookAt(eye)
      const rise = 2 * Math.cos(pitch) * Math.max(h - eye.y, eye.y + 0.23) + Math.sin(pitch) * 3.45
      const halfY = closeup
        ? Math.max(0.09, closeup.getSize(V()).length() * 0.57) / Math.min(1, aspect) / magnification
        : (Math.max(3.57 / aspect, rise) * 0.548) / magnification
      const ox = pan.x * 2 * halfY * aspect,
        oy = pan.y * 2 * halfY
      Object.assign(camera, {
        top: halfY + oy,
        bottom: -halfY + oy,
        left: -halfY * aspect + ox,
        right: halfY * aspect + ox,
      })
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
    free() {
      release()
      disposeTree(world)
    },
  }
}

export function portrait(canvas, onPick) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  renderer.setScissorTest(true)
  const pass = makePass(renderer)
  const specimens = new Map()
  let current = []
  let speed = 0,
    elapsed = 0,
    last = 0,
    report
  function seek(seconds) {
    elapsed = seconds
    for (const part of current) part.spin(elapsed)
    report?.(elapsed)
  }
  let yaw = 0.56,
    pitch = 0.43,
    zoom = 1,
    phase = 'day'
  const pan = new T.Vector2()
  let frame = 0,
    closed = false
  const shape = () => {
    const vertical = canvas.clientWidth < 710 && canvas.clientHeight > canvas.clientWidth
    const columns = vertical ? 1 : current.length,
      rows = vertical ? current.length : 1
    return { columns, rows }
  }
  function paint(high = false) {
    if (!current.length || closed || !canvas.clientWidth || !canvas.clientHeight) return
    const { columns, rows } = shape()
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const cap = high ? 6200000 : pointers.size || speed ? 1300000 : 2900000
    const ratio = Math.min(
      high
        ? Math.max(2, 2304 / Math.max(w, h))
        : pointers.size || speed
          ? 1
          : Math.max(1.55, window.devicePixelRatio),
      Math.sqrt(cap / (w * h)),
      4096 / Math.max(w, h),
    )
    const cw = Math.max(1, Math.round((w * ratio) / columns)),
      ch = Math.max(1, Math.round((h * ratio) / rows))
    if (canvas.width !== cw * columns || canvas.height !== ch * rows)
      renderer.setSize(cw * columns, ch * rows, false)
    for (const [i, part] of current.entries()) {
      part.pose(cw, ch, yaw, pitch, zoom, phase, pan)
      pass.draw(
        part.world,
        part.camera,
        part.style,
        (i % columns) * cw,
        (rows - 1 - Math.floor(i / columns)) * ch,
        cw,
        ch,
        phase,
      )
    }
  }
  function schedule() {
    if (frame || closed || document.hidden) return
    frame = requestAnimationFrame((time) => {
      frame = 0
      if (speed) {
        // Limit animation to 30 fps. In a background tab it sleeps entirely.
        if (last && time - last < 31) return schedule()
        if (last) seek((elapsed + (Math.min(250, time - last) * speed) / 1000) % 20)
        last = time
      }
      paint()
      if (speed) schedule()
    })
  }
  function visibility() {
    last = 0
    if (document.hidden) {
      cancelAnimationFrame(frame)
      frame = 0
    } else schedule()
  }
  document.addEventListener('visibilitychange', visibility)
  const observer = new ResizeObserver(schedule)
  observer.observe(canvas)
  const pointers = new Map()
  let tap
  function pinch() {
    const [a, b] = pointers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  function scale(f) {
    const prev = zoom
    zoom = T.MathUtils.clamp(zoom * f, 0.58, 4.2)
    pan.multiplyScalar(zoom / prev)
    schedule()
  }
  function move(dx, dy) {
    const { columns, rows } = shape()
    pan.x = T.MathUtils.clamp(pan.x - (dx * columns) / canvas.clientWidth, -zoom * 0.52, zoom * 0.52)
    pan.y = T.MathUtils.clamp(pan.y + (dy * rows) / canvas.clientHeight, -zoom * 0.52, zoom * 0.52)
    schedule()
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    tap =
      onPick && e.button === 0 && !e.shiftKey && !pointers.size
        ? { x: e.clientX, y: e.clientY, id: e.pointerId }
        : null
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  canvas.onpointermove = (e) => {
    const old = pointers.get(e.pointerId)
    if (!old) return
    if (tap) {
      if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5) return
      tap = null
    }
    const before = pointers.size === 2 ? pinch() : 0
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (before > 1) {
      scale(pinch() / before)
      move((e.clientX - old.x) / 2, (e.clientY - old.y) / 2)
    } else if (e.shiftKey || e.buttons === 2) move(e.clientX - old.x, e.clientY - old.y)
    else if (pointers.size === 1) {
      yaw -= (e.clientX - old.x) * 0.009
      pitch = T.MathUtils.clamp(pitch + (e.clientY - old.y) * 0.008, 0.03, 1.565)
      schedule()
    }
  }
  canvas.onlostpointercapture =
    canvas.onpointercancel =
    canvas.onpointerup =
      (e) => {
        const click =
          e.type === 'pointerup' &&
          tap?.id === e.pointerId &&
          Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5
        tap = null
        if (pointers.delete(e.pointerId)) schedule()
        if (click && !closed && current.length === 1) {
          const rect = canvas.getBoundingClientRect()
          const index = current[0].pick(
            (2 * (e.clientX - rect.left)) / rect.width - 1,
            1 - (2 * (e.clientY - rect.top)) / rect.height,
          )
          if (index >= 0) onPick(index)
        }
      }
  canvas.onwheel = (e) => {
    e.preventDefault()
    scale(Math.exp(-e.deltaY * 0.0011))
  }
  return {
    select(index, isolate = false) {
      for (const part of current) part.select(index, isolate)
      schedule()
    },
    movable(style) {
      return current.some((p) => (!style || p.style === style) && p.movable())
    },
    motion(rate, seconds = elapsed, onTime) {
      report = onTime
      speed = current.some((p) => p.movable()) ? rate : 0
      last = 0
      seek(seconds)
      schedule()
    },
    load(theme, b, styles) {
      speed = elapsed = last = 0
      report = null
      current = styles.map((style) => {
        if (!specimens.has(style)) specimens.set(style, createSpecimen(renderer, style))
        return specimens.get(style)
      })
      const counts = current.map((p) => p.load(theme, b, !!onPick))
      schedule()
      return counts
    },
    camera(a = 0.56, e = 0.43) {
      yaw = a
      pitch = e
      zoom = 1
      pan.set(0, 0)
      schedule()
    },
    lighting(time) {
      phase = time
      schedule()
    },
    scale,
    capture() {
      paint(true)
      const image = canvas.toDataURL('image/png')
      schedule()
      return image
    },
    dispose() {
      closed = true
      document.removeEventListener('visibilitychange', visibility)
      cancelAnimationFrame(frame)
      observer.disconnect()
      for (const p of specimens.values()) p.free()
      pass.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
