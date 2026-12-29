import { gateState, capacity } from './gate.js'
import { mockup } from './mockup.js'
import { bend, radius, crossing as riverSection, stations } from './river.js'
import * as T from 'three'
import { OrbitControls } from '/orbit.js'
import { loadProbe } from './workbench.js'
import { passage } from './engine.js'

const { sin, cos, PI, abs, max, min } = Math
const V = (...a) => new T.Vector3(...a)
const bank = (z, sign) => bend(z) + sign * radius(z)

const ground = 0.76
const deckHeight = (plan, t) =>
  plan?.components
    ? plan.clearance + (plan.components.beam ? 0.26 : 0) + 0.17
    : 0.99 + (plan?.boat ? 2.41 : 0.46) * (1 - t * t)
const yard = (kind) => (kind === 'bridge' ? -7.2 : -6)
const dock = (z) => bank(z, -1) - 1.2
export function createScene(canvas, markers, select) {
  const sites = { bridge: 3, gate: -6 }
  const scene = new T.Scene()
  let onSurvey = null,
    pickStart
  const ray = new T.Raycaster(),
    waterPlane = new T.Plane(V(0, 1, 0), 0)
  canvas.addEventListener('pointerdown', (e) => {
    pickStart = [e.clientX, e.clientY]
  })
  canvas.addEventListener('click', (e) => {
    if (!onSurvey || !pickStart || Math.hypot(e.clientX - pickStart[0], e.clientY - pickStart[1]) > 7)
      return
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      ),
      camera,
    )
    const point = ray.ray.intersectPlane(waterPlane, V())
    if (
      !point ||
      Math.abs(point.x - bend(point.z)) > radius(point.z) + 0.25 ||
      point.z < -2.5 ||
      point.z >= 8.5
    )
      return onSurvey(null)
    onSurvey(Math.round(point.z + 2))
  })
  const camera = new T.PerspectiveCamera(34, 1, 0.2, 150)
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(1.8, devicePixelRatio))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  scene.background = new T.Color(0xfff2ce)
  scene.fog = new T.FogExp2(0xfff3d9, 0.0085)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.minPolarAngle = 0.36
  controls.maxPolarAngle = 1.37
  controls.minDistance = 10
  controls.maxDistance = 66
  controls.maxTargetRadius = 24
  controls.screenSpacePanning = false
  function home() {
    const far = innerWidth < 690 ? 1.47 : 1
    camera.position.set(16 * far, 23 * far, 31 * far)
    controls.target.set(innerWidth < 690 ? 1 : -1.6, 0, 1.5)
    controls.update()
  }
  home()
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    camera.aspect = canvas.clientWidth / canvas.clientHeight
    camera.updateProjectionMatrix()
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
  }
  resize()
  window.addEventListener('resize', () => {
    resize()
    if (preview) angle(preview.view)
  })
  const sun = new T.DirectionalLight(0xffebc6, 2.12)
  sun.position.set(-19, 31, 13)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -31, right: 31, top: 29, bottom: -29, near: 1, far: 88 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00024
  sun.shadow.normalBias = 0.025
  scene.add(sun, new T.HemisphereLight(0xfff9ea, 0xffdfbf, 1.47))
  const cube = new T.BoxGeometry(),
    ball = new T.DodecahedronGeometry(0.5, 0),
    cone = new T.ConeGeometry(0.5, 1, 7),
    cyl = new T.CylinderGeometry(0.5, 0.5, 1, 9)
  const mat = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.95 })
  const dummy = new T.Object3D()
  let seed = 407
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (a) => a[Math.floor(rnd() * a.length)]
  let group = new T.Group(),
    batches = new Map()
  function put(g, c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(rx, ry, rz)
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    if (!batches.has(g)) batches.set(g, [])
    batches.get(g).push([dummy.matrix.clone(), new T.Color(c)])
  }
  const box = (...a) => put(cube, ...a),
    orb = (...a) => put(ball, ...a),
    post = (...a) => put(cyl, ...a)
  function flush(material = mat) {
    for (const [g, items] of batches) {
      const mesh = new T.InstancedMesh(g, material, items.length)
      items.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, c)
      })
      mesh.castShadow = mesh.receiveShadow = material === mat
      group.add(mesh)
    }
    batches.clear()
    const packed = group
    scene.add(packed)
    group = new T.Group()
    return packed
  }
  // Quad strips follow both banks exactly, including the shallow water shelves.
  function strip(a, b, color, variation = 0) {
    const pts = [],
      cols = []
    for (let i = -144; i < 128; i++) {
      const z = i * 0.5,
        next = z + 0.5
      const v = [a(z), b(z), b(next), a(z), b(next), a(next)]
      for (let k = 0; k < 2; k++) {
        const C = new T.Color(color).multiplyScalar(1 - variation * rnd())
        for (let j = 0; j < 3; j++) {
          pts.push(...v[3 * k + j])
          cols.push(C.r, C.g, C.b)
        }
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
    geo.computeVertexNormals()
    const m = new T.Mesh(
      geo,
      new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true }),
    )
    m.receiveShadow = true
    scene.add(m)
    return m
  }
  strip(
    (z) => [bank(z, -1) - 1, -0.04, z],
    (z) => [bank(z, 1) + 1, -0.04, z],
    0x36acc0,
    0.045,
  )
  const pines = ['#33765a', '#2b6956', '#558744', '#437d49', '#286958']
  const rocks = ['#929692', '#a9a698', '#b9b4a1', '#808b84']
  for (const sign of [-1, 1]) {
    const edge = (off, h) => (z) => [bank(z, sign) + sign * off, h, z]
    strip(edge(-0.96, -0.016), edge(0.2, -0.016), 0x6ed1c9, 0.06)
    strip(edge(-0.15, 0), edge(0.08, 0.51), 0xb0986d, 0.16)
    strip(edge(0.08, 0.51), edge(0.34, 0.76), 0xa8bd55, 0.11)
    strip(edge(0.34, 0.76), edge(1.2, 0.76), 0xa9c961, 0.05)
    strip(edge(1.2, 0.76), edge(72, 0.76), 0x9dc15b)
    for (let i = 0; i < 250; i++) {
      const z = rnd() * 68 - 39,
        x = bank(z, sign)
      if ((z > -3.9 && z < 9.9) || abs(z + 6) < 1.4) continue
      const r = 0.15 + rnd() ** 3 * 1.2
      orb(pick(rocks), x + sign * (rnd() - 0.65), 0.18, z, r * 1.5, r, r * 1.5, rnd() * 3, rnd())
      if (i % 4 === 0) box('#cbf6e4', x - sign * (0.38 + rnd() * 0.5), 0.005, z, 0.07, 0.01, 1.3, 0.12)
    }
  }
  function pine(x, z, h, y = ground) {
    post('#74462b', x, y + h * 0.19, z, h * 0.095, h * 0.39, h * 0.095)
    const C = new T.Color(pick(pines))
    for (let i = 0; i < 3; i++) {
      const w = h * (0.57 - 0.103 * i)
      put(
        cone,
        C.clone().multiplyScalar(1 + 0.17 * i),
        x,
        y + h * (0.44 + i * 0.18),
        z,
        w,
        h * (0.48 - i * 0.037),
        w,
        rnd(),
      )
    }
  }
  function broad(x, z, h, y = ground) {
    post('#77512f', x, y + h * 0.25, z, h * 0.115, h * 0.5, h * 0.115)
    const c = pick(['#9db83a', '#709e37', '#e7a433', '#b6c63d', '#91b449'])
    for (let k = 0; k < 5; k++)
      orb(
        c,
        x + sin(k * 2) * h * 0.17,
        y + h * (k === 4 ? 0.86 : 0.64),
        z + cos(k * 2) * h * 0.17,
        h * 0.53,
        h * 0.55,
        h * 0.51,
        rnd(),
        rnd(),
      )
  }
  // Broken stone terraces with grass caps and distant fir forests.
  for (let i = 0; i < 440; i++) {
    let x = rnd() * 93 - 46,
      z = rnd() * 78 - 56
    const dist = abs(x - bend(z)) - radius(z)
    if (dist < 1.8 || (z > -13 + sin(x) * 2 && abs(x) < 21 && z < 16)) continue
    const h = max(1, min(16, (abs(x) * 0.55 - z - 10) * 0.4)) * (0.4 + rnd() * 0.74)
    const r = min(dist * 1.15, 4 + rnd() * 6)
    const angle = rnd() * 3
    post(pick(['#838979', '#697e72', '#8f9284', '#a3a394']), x, h / 2, z, r, h + 1, r, angle)
    post(pick(['#8fad57', '#82a650', '#779947']), x, h + 0.57, z, r * 1.02, 0.32, r * 1.02, angle)
    for (let n = 0; n < 4; n++)
      pine(x + r * (rnd() - 0.5) * 0.6, z + r * (rnd() - 0.5) * 0.6, 1.6 + rnd() * 4, h + 0.73)
  }
  // A beaten road broken at the river.
  function roadZ(x) {
    return 3 + Math.sin(x * 0.34) * 0.74 * Math.min(1, max(0, abs(x) - 5) / 4)
  }
  for (let i = 0; i < 230; i++) {
    const x = i * 0.2 - 23,
      z = roadZ(x)
    if (abs(x - bend(z)) < radius(z) + 0.29) continue
    post('#dfbf7b', x, 0.766, z, 1.72 + rnd() * 0.4, 0.016, 1.73 + rnd() * 0.34, rnd())
    if (rnd() < 0.6) orb('#eed098', x, 0.783, z + rnd() * 1.7 - 0.85, 0.17, 0.023, 0.11)
  }
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * 49 - 24,
      z = rnd() * 34 - 16
    if (abs(x - bend(z)) < radius(z) + 0.5 || abs(z - roadZ(x)) < 1.2) continue
    post(
      pick(['#a7c95f', '#94b855', '#afca60', '#8eb65e']),
      x,
      0.762,
      z,
      rnd() * 1.4,
      0.007,
      rnd() * 0.96,
      rnd() * 3,
    )
    if (i % 3 === 0) {
      for (let j = 0; j < 3; j++)
        put(
          cone,
          pick(['#699640', '#78a037', '#bfcf43']),
          x + j * 0.073,
          0.88,
          z,
          0.097,
          rnd() * 0.29 + 0.1,
          0.08,
          rnd(),
          0,
          j * 0.4 - 0.4,
        )
      if (i % 4 === 0) orb(pick(['#fff2cc', '#ffca47', '#fffcec']), x, 0.99, z, 0.15, 0.13, 0.15)
    }
  }
  for (let i = 0; i < 255; i++) {
    const x = rnd() * 51 - 25,
      z = rnd() * 34 - 16
    if (abs(x - bend(z)) < radius(z) + 1 || abs(z - roadZ(x)) < 1.65 || abs(z + 6) < 1.5) continue
    if ((x < 0 && x > -17 && z > -12 && z < 11) || (x > 0 && x < 16 && z > -10 && z < 11)) continue
    ;(i % 6 ? pine : broad)(x, z, 1.5 + rnd() * 3.7)
  }
  // Timber village. Individual tiled roof ridges and turned-up eaves.
  function house(x, z, s, roof) {
    const block = (c, a, b, d, w, h, l, ry = 0, rx = 0, rz = 0) =>
      box(c, x + s * a, ground + s * b, z + s * d, w * s, h * s, l * s, ry, rx, rz)
    block('#9d9077', 0, 0.19, 0, 3.6, 0.38, 2.9)
    block('#ffdda4', 0, 1.3, 0, 3.3, 2, 2.54)
    for (const a of [-1.58, -0.55, 0.55, 1.58]) {
      block('#834330', a, 1.34, 1.3, 0.13, 2.17, 0.14)
      if (abs(a) > 1) {
        block('#603a2a', a * 0.66, 1.44, 1.29, 0.68, 0.88, 0.1)
        for (let j = -1; j < 2; j++)
          block('#ffd082', a * 0.66 + j * 0.17, 1.44, 1.36, 0.098, 0.63, 0.035)
      }
    }
    block('#75351f', 0, 1.17, 1.31, 0.91, 1.74, 0.12)
    for (const b of [0.52, 2.13]) block('#8a4c30', 0, b, 1.33, 3.5, 0.15, 0.14)
    for (const dir of [-1, 1]) {
      block(roof, 0, 2.65, dir * 0.9, 4.18, 0.23, 2.18, 0, dir * 0.49)
      for (let j = -10; j <= 10; j++)
        block('#733b2d', j * 0.2, 2.758, dir * 0.91, 0.04, 0.047, 2.14, 0, dir * 0.49)
      block('#ffb345', dir * 1.67, 1.78, 1.69, 0.27, 0.48, 0.27)
      block('#bd3420', dir * 1.67, 1.48, 1.69, 0.08, 0.23, 0.08)
      block(roof, dir * 2, 3.27, 0, 0.67, 0.24, 0.35, 0, 0, dir * 0.32)
    }
    block('#733826', 0, 3.17, 0, 4.25, 0.29, 0.39)
    block('#aa7453', -1.14, 2.91, -0.62, 0.47, 1.3, 0.48)
  }
  house(-8, -3.7, 1.04, '#b64b29')
  house(-12, -8, 0.85, '#b65832')
  house(-6.3, -9, 0.68, '#415966')
  house(13, -7, 1.09, '#a7472d')
  for (const [x, z, h] of [
    [-5, -4, 3],
    [-10, -6, 4],
    [-12, -2, 3],
    [-13, -4, 5],
    [-6, -7, 3.2],
    [10, -8, 4.3],
    [9, -9, 3],
    [-7.1, 7, 3.4],
    [8, 7.5, 3.5],
    [13, 6, 4],
    [-14, 7, 5],
    [11, -3, 3],
  ]) {
    broad(x, z, h)
  }
  const grove = []
  for (let i = 0; i < 24; i++) {
    let x = i < 12 ? 9 + (i % 4) * 1.72 : -13 + (i % 4) * 1.78,
      z = (i < 12 ? 6.7 : 6.5) + Math.floor((i % 12) / 4) * 1.82 + rnd() * 0.68
    grove.push({ x, z, h: 2.35 + rnd() * 2.4 })
  }
  function farm(x, z) {
    box('#a0763b', x, 0.8, z, 4.6, 0.1, 3.6)
    for (let j = 0; j < 8; j++)
      for (let n = 0; n < 12; n++) {
        const h = 0.24 + rnd() * 0.3
        box(
          pick(['#f9c34b', '#f8d454', '#e9ad29', '#ffd757']),
          x - 2 + j * 0.565,
          0.84 + h / 2,
          z - 1.6 + n * 0.28,
          0.43,
          h,
          0.24,
          0.05,
          0,
          0.1,
        )
      }
    for (let i = -2; i <= 2; i++) box('#996038', x + i, 0.99, z + 1.89, 0.12, 0.75, 0.12)
    box('#c38746', x, 1.17, z + 1.89, 4.6, 0.12, 0.08)
  }
  farm(10, -0.92)
  farm(-10, 7.3)
  for (const [x, z] of [
    [-3.9, -6],
    [7, -5],
  ]) {
    box('#673b21', x, 1.92, z, 0.115, 2.34, 0.115)
    box('#eabf74', x, 3.12, z, 0.76, 0.09, 0.1)
    box('#d65824', x, 2.63, z, 0.59, 0.87, 0.08)
    box('#ffe2a4', x, 2.68, z, 0.26, 0.26, 0.098, 0, 0, 0.78)
  }
  flush()
  const ripples = new T.InstancedMesh(
    cube,
    new T.MeshBasicMaterial({ color: 0xe1ffff, transparent: true, opacity: 0.64 }),
    180,
  )
  const seeds = Array.from({ length: ripples.count }, () => [
    rnd() * 52,
    rnd() * 1.8 - 0.9,
    rnd() * 0.62 + 0.23,
  ])
  scene.add(ripples)
  const reservoir = strip(
    (z) => [bank(z, -1), 0.01, z],
    (z) => [bank(z, 1), 0.01, z],
    0x409fb4,
    0.025,
  )
  // Keep only the upstream part (-72 .. -6).
  reservoir.geometry.setDrawRange(0, 132 * 6)
  let preview,
    bridgeBuild,
    build = null,
    gateLeaf = null,
    current,
    previous,
    cargo,
    trial = 0,
    traveler,
    trialMode
  function clear(g) {
    if (!g) return
    scene.remove(g)
    g.traverse((o) => {
      if (o.isInstancedMesh) o.dispose()
    })
  }
  let gateLevel = 0,
    customDeck
  function assemble(s, x, z, ghost = false) {
    const parts = { ...s.plan.components, deck: s.width }
    const pose = mockup(
      parts,
      { ...s.plan, width: s.width },
      (color, a, y, b, ...size) => box(ghost ? mint : color, x + a, y, z + b, ...size),
      false,
    )
    // The fixed valley includes short earthen approaches to the elevated abutments.
    const run = 2.2,
      rise = pose.top - ground
    for (const sign of [-1, 1]) {
      const length = Math.hypot(run, rise),
        angle = -sign * Math.atan2(rise, run)
      const center = x + sign * (pose.half + 1.1 + run / 2)
      box(
        ghost ? mint : '#d3a268',
        center,
        ground + rise / 2 - 0.055,
        z,
        length,
        0.13,
        2.35,
        0,
        0,
        angle,
      )
      for (let i = 0; i < 10; i++) {
        const height = rise * (1 - (i + 0.5) / 10)
        box(
          ghost ? mint : '#b99367',
          x + sign * (pose.half + 1.1 + (run * (i + 0.5)) / 10),
          ground + height / 2 - 0.07,
          z,
          run / 10 + 0.01,
          height,
          2.25,
        )
      }
    }
    return { ...pose, run, rise }
  }
  function update(w, from = current) {
    customDeck = null
    clearCue()
    previous = from
    current = w
    sites.bridge = riverSection(w.station ?? 5).z
    clear(bridgeBuild)
    clear(build)
    clear(gateLeaf)
    clear(cargo)
    cargo = null
    gateLeaf = null
    function logs(x, z, start, end) {
      for (let i = start; i < end; i++) {
        post(
          '#ae652e',
          x + (i % 3) * 0.28,
          0.93 + Math.floor(i / 3) * 0.29,
          z,
          0.29,
          1.9,
          0.29,
          0,
          PI / 2,
        )
      }
    }
    // Separate the reclaimed timber, reserved stock and material already on site.
    for (let i = 0; i < w.salvage; i += 12)
      logs(-8.4 - Math.floor(i / 12) * 1.2, 0.1, 0, min(12, w.salvage - i))
    for (let i = 0; i < w.stone; i++) {
      box(
        i % 2 ? '#989487' : '#b9b4a1',
        -11.9 + (i % 4) * 0.61,
        0.95 + Math.floor(i / 8) * 0.38,
        (Math.floor(i / 4) % 2) - 0.4,
        0.58,
        0.36,
        0.9,
      )
    }
    let shipment
    for (const [kind, z] of Object.entries(sites)) {
      const s = w[kind],
        x = bend(z),
        r = radius(z),
        p = s.plan
      const bridge = kind === 'bridge',
        width = p?.cart ? 3.2 : 2.05
      const otherBatches = batches
      if (bridge) {
        batches = new Map()
        for (const sign of [-1, 1]) {
          const a = x + sign * (r + 1.28),
            b = z + sign * (width / 2 + 0.47)
          box('#673b21', a, 1.92, b, 0.115, 2.34, 0.115)
          box('#eabf74', a, 3.12, b, 0.76, 0.09, 0.1)
          box('#d65824', a, 2.63, b, 0.59, 0.87, 0.08)
          box('#ffe2a4', a, 2.68, b, 0.26, 0.26, 0.098, 0, 0, 0.78)
          if (s.dug && z !== 3) {
            const n = Math.abs(z - 3) * 6
            for (let i = 0; i <= n; i++) {
              const bz = z + ((3 - z) * i) / n
              post('#dfbf7b', bank(bz, sign) + sign * 1.35, 0.777, bz, 1.85, 0.022, 1.69, 0.08 * i)
            }
          }
        }
      }
      for (const d of [-1, 1]) {
        const a = x + d * (r + 0.43)
        if (s.dug) box('#825334', a, 0.78, z, 1.35, 0.043, bridge ? width + 0.54 : 1.85)
        if (s.placed && !(p.components && s.joined)) {
          for (let i = 0; i < 3; i++)
            box(
              i % 2 ? '#8d897d' : '#aca591',
              a - d * 0.38,
              0.18 + i * 0.34,
              z,
              1.31,
              0.325,
              bridge ? width + 0.34 : 1.52,
            )
          if (!s.joined)
            for (let j = 0; j < 4; j++) box('#b26232', a, 1.18 + 0.145 * j, z, 0.83, 0.138, 1.4)
        }
        if (s.joined && !bridge) {
          box('#7a4224', a - d * 0.57, 2.53, z, 0.48, 3.84, 0.66)
          box('#e0aa4f', a - d * 0.57, 3.53, z, 0.56, 0.26, 0.76)
        }
      }
      logs(yard(kind), 0.1, 0, s.stock)
      const old = previous?.[kind]
      const moving = old?.stock && old.delivered + old.stock === s.delivered && !s.stock
      logs(dock(z), z + 2.65, 0, moving ? old.delivered : s.delivered)
      if (moving) shipment = { z, first: old.delivered, last: s.delivered }
      if (s.joined && bridge && p.components) {
        customDeck = assemble(s, x, z)
      } else if (s.joined && bridge) {
        const span = 2 * r + 1.62
        for (let i = 0; i < 30; i++) {
          const t = (i + 0.5) / 15 - 1,
            a = x + t * span * 0.5,
            y = deckHeight(p, t),
            angle = Math.atan((-4 * t * (p.boat ? 2.41 : 0.46)) / span)
          for (const d of [-1, 1]) {
            box(
              '#723d25',
              a,
              y - 0.19,
              z + d * width * 0.38,
              span / (27 * cos(angle)),
              0.3,
              0.2,
              0,
              0,
              angle,
            )
            if (s.built) {
              if (i % 3 === 0 || i === 29) {
                box('#83371f', a, y + 0.42, z + d * width * 0.46, 0.145, 1.2, 0.145)
                box('#ffcc67', a, y + 1.05, z + d * width * 0.46, 0.19, 0.12, 0.19)
              }
              box(
                '#ad4724',
                a,
                y + 0.81,
                z + d * width * 0.46,
                span / (26 * cos(angle)),
                0.126,
                0.144,
                0,
                0,
                angle,
              )
            }
          }
          if (s.built)
            box(
              i % 2 ? '#e19549' : '#d6843c',
              a,
              y,
              z,
              span / (30 * cos(angle)) - 0.012,
              0.16,
              width,
              0,
              0,
              angle,
            )
        }
      } else if (s.joined) {
        box('#70321c', x, 4.05, z, 2 * r + 1, 0.48, 0.76)
        if (s.built) {
          for (let i = -2; i <= 2; i++) post('#69341d', x + i * 1.25, 3.13, z, 0.124, 2.03, 0.124)
          box('#c54d27', x, 4.51, z, 2 * r + 1.5, 0.33, 1.1)
        }
      }
      if (bridge) {
        bridgeBuild = flush()
        batches = otherBatches
      }
    }
    seed = 8432
    grove.forEach(({ x, z, h }, i) => {
      if (i < w.forest) pine(x, z, h)
      else post('#78532e', x, 0.94, z, 0.38, 0.4, 0.38)
    })
    build = flush()
    if (shipment) {
      const { z, first, last } = shipment
      logs(dock(z), z + 2.65, first, last)
      cargo = flush()
    }
    const status = gateState(w)
    gateLevel = status.hold
    if (w.gate.built && status.count) {
      const z = sites.gate,
        x = bend(z)
      for (let i = 0; i < status.count; i++)
        box(i % 2 ? '#a46132' : '#c27a3a', x, 0.17 + i * 0.34, z, 6.4, 0.326, 0.22)
      const high = status.count * 0.34
      for (let i = -1; i <= 1; i++) box('#6d371e', x + i * 2.4, high / 2, z + 0.14, 0.16, high, 0.13)
      gateLeaf = flush()
      gateLeaf.position.y = previous?.opened ? 1.85 : 0
    }
    if (!w.bridge.verified || (trialMode === 'boat' && status.closed)) trial = 0
  }
  box('#1a5a57', 0, 0.38, 0, 0.38, 0.63, 0.33)
  orb('#ffd292', 0, 0.86, 0, 0.38, 0.41, 0.38)
  put(cone, '#e38326', 0, 1.08, 0, 0.76, 0.31, 0.76)
  traveler = flush()
  for (const [key, m] of Object.entries(markers)) m.onclick = () => select(key)
  box('#854721', 0, 0.46, 0, 1.68, 0.2, 1.02)
  for (const d of [-1, 1]) {
    box('#b36a30', 0, 0.72, d * 0.48, 1.7, 0.44, 0.11)
    for (const e of [-1, 1]) {
      post('#4a3426', e * 0.54, 0.31, d * 0.6, 0.62, 0.13, 0.62, 0, PI / 2)
      post('#dc994d', e * 0.54, 0.31, d * 0.67, 0.21, 0.13, 0.21, 0, PI / 2)
    }
  }
  const cart = flush()
  // Fill the same cart to different heights, keeping the wheels on the deck.
  for (let j = 0; j < 3; j++) box('#f1b557', j * 0.49 - 0.51, 0.33, 0, 0.43, 0.66, 0.75)
  const crates = flush()
  cart.add(crates)
  crates.position.y = 0.67
  function fillCart(kg = 1200) {
    crates.scale.y = 0.24 + (0.76 * kg) / 1200
  }
  box('#93592b', 0, 0.14, 0, 1.05, 0.33, 2.2)
  for (const d of [-1, 1]) {
    box('#e7a052', d * 0.49, 0.42, 0, 0.1, 0.26, 2.2)
    box('#69371e', 0, 0.34, d * 1.18, 1.04, 0.3, 0.44, 0, -d * 0.38)
  }
  post('#68442f', 0, 0.91, -0.14, 0.076, 1.2, 0.076)
  box('#fff2c7', 0, 1.05, -0.14, 0.91, 0.77, 0.061, -0.23)
  box('#df5a34', 0, 1.12, -0.14, 0.94, 0.12, 0.087, -0.23)
  const boat = flush()
  // One transient overlay per skill. All pieces share the same geometry, material
  // and instance batching as the scene. Overlays never change the simulation.
  const ghost = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })
  const ring = new T.RingGeometry(0.91, 1, 48).rotateX(-PI / 2)
  const mint = '#a5fff0',
    gold = '#ffda58',
    white = '#ffffed'
  const halo = (x, z, r, color = mint, y = 0.91) => put(ring, color, x, y, z, r, 1, r)
  let overlay
  function clearCue() {
    if (!overlay) return
    clear(overlay.group)
    if (cargo) cargo.position.set(0, 0, 0)
    overlay = null
  }
  function cross(mode, kg) {
    if (mode === 'cart') fillCart(kg)
    trialMode = mode
    trial = performance.now()
  }
  function cue(id, kind, kg) {
    clearCue()
    if (!id) {
      trial = 0
      return
    }
    if (!current || !Object.hasOwn(sites, kind)) return
    const z = sites[kind],
      x = bend(z),
      r = radius(z)
    const plan = current[kind].plan,
      span = 2 * r + 1.62
    const bridge = kind === 'bridge',
      width = plan?.cart ? 3.2 : 2.05
    const anchors = (color, y = 1.04) => {
      for (const d of [-1, 1]) halo(x + d * (r + 0.42), z, 1.04, color, y)
    }
    let duration = 1500
    if (id === 'survey-site') {
      duration = Infinity
      for (const row of stations) {
        const selected = row.z === z
        const half = radius(row.z)
        box(
          selected ? gold : mint,
          bend(row.z),
          selected ? 0.46 : 0.09,
          row.z,
          half * 2,
          0.04,
          selected ? 0.18 : 0.048,
        )
        for (const d of [-1, 1])
          halo(bend(row.z) + half * d, row.z, selected ? 0.98 : 0.42, selected ? gold : mint)
      }
      anchors(gold)
    } else if (id === 'observe-world') {
      for (const site of Object.values(sites)) {
        halo(bend(site), site, 1.7, mint, 0.6)
        halo(bend(site), site, 2.4, white, 0.6)
      }
    } else if (id === 'analyze-terrain' || id === 'select-bridge-site') {
      anchors(mint)
      box(white, x, 1.18, z, r * 2, 0.05, 0.08)
      const ticks = current[kind].width
      for (let i = 0; i <= ticks; i++) {
        const edge = !i || i === ticks
        box(edge ? gold : white, x - r + (2 * r * i) / ticks, 1.18, z, 0.09, 0.09, edge ? 1.35 : 0.46)
      }
    } else if (id === 'survey-resources') {
      if (current.salvage) halo(-8.15, 0.1, 1.29, gold)
      if (current.stone) halo(-11, 0.1, 1.68, white)
      for (const { x, z, h } of grove.slice(0, current.forest)) halo(x, z, 0.45, mint, h + ground)
    } else if (id === 'plan-construction' && plan) {
      duration = 3800
      if (bridge && plan.components) assemble(current.bridge, x, z, true)
      else if (bridge) {
        for (let i = 0; i < 30; i++) {
          const t = (i + 0.5) / 15 - 1
          const a = x + t * span * 0.5,
            y = deckHeight(plan, t)
          const angle = Math.atan((-4 * t * (plan.boat ? 2.41 : 0.46)) / span)
          box(mint, a, y, z, span / (32 * cos(angle)), 0.08, width, 0, 0, angle)
          for (const d of [-1, 1]) {
            const side = z + d * width * 0.46
            box(white, a, y + 0.81, side, span / (27 * cos(angle)), 0.08, 0.08, 0, 0, angle)
            if (i % 3 === 0 || i === 29) box(mint, a, y + 0.42, side, 0.08, 0.85, 0.08)
          }
        }
      } else {
        for (const d of [-1, 1]) box(white, x + d * (r - 0.14), 2.53, z, 0.48, 3.84, 0.66)
        box(white, x, 4.05, z, 2 * r + 1, 0.48, 0.76)
        for (let i = 0; i < capacity; i++) box(mint, x, 0.17 + i * 0.34, z, 6.4, 0.31, 0.22)
      }
    } else if (id === 'gather-material') {
      halo(yard(kind) + 0.28, 0.1, 1.25, gold)
      for (const { x, z } of grove.slice(current.forest, previous?.forest ?? current.forest)) {
        halo(x, z, 0.79, gold)
        box(gold, x, 1.66, z, 0.1, 1.6, 0.1)
      }
    } else if (id === 'transport-material') {
      duration = 950
      const dx = dock(z) - yard(kind),
        dz = z + 2.55
      for (let i = 0; i <= 12; i++) {
        orb(gold, yard(kind) + 0.28 + (dx * i) / 12, 0.98, 0.1 + (dz * i) / 12, 0.16, 0.16, 0.16)
      }
      halo(dock(z) + 0.28, z + 2.65, 1.3, white)
    } else if (id === 'dig-terrain' || id === 'place-material') {
      anchors(gold)
    } else if (
      id === 'connect-parts' ||
      id === 'build-bridge' ||
      id === 'build-water-gate' ||
      id === 'verify-construction'
    ) {
      const color = id === 'verify-construction' ? mint : gold
      anchors(color, 1.18)
      for (let i = 0; i <= 24; i++) {
        const t = i / 12 - 1
        const y = bridge ? deckHeight(plan, t) + 0.18 : 4.77
        orb(i % 2 ? white : color, x + (t * span) / 2, y, z, 0.15, 0.15, 0.15)
      }
    } else if (id === 'adjust-boards') {
      const n = gateState(current).count
      const y = (current.opened ? 1.85 : 0) + n * 0.34
      anchors(mint, 1.2)
      if (n) box(gold, x, y + 0.04, z, 6.4, 0.08, 0.26)
      halo(-8.15, 0.1, 1.29, gold)
    } else if (id === 'open-gate' || id === 'close-gate') {
      for (let i = 1; i <= 3; i++) {
        const at = sites.gate + (current.opened ? i : -i)
        halo(bend(at), at, 0.44 * i, current.opened ? mint : gold, 0.61)
      }
    } else if (['test-cart', 'test-walk', 'test-boat', 'test-load'].includes(id)) {
      const mode = id.slice(5)
      trial = 0
      if (current.bridge.verified && passage(current, mode, kg).ok) {
        cross(mode === 'load' ? 'cart' : mode, kg)
        return
      }
      const blockedAtGate = mode === 'boat' && current.bridge.plan?.boat && gateLevel > 0
      const stop = blockedAtGate ? sites.gate : sites.bridge
      halo(
        bend(stop),
        stop,
        1.2,
        '#ff815c',
        blockedAtGate ? 4.85 : deckHeight(current.bridge.plan, 0) + 0.18,
      )
    } else return
    overlay = { id, group: flush(ghost), start: performance.now(), duration, kind }
  }
  function animateCue(t) {
    if (!overlay) return
    const { id, start, duration, kind } = overlay
    const u = max(0, (t - start) / duration)
    if (u >= 1) return clearCue()
    const fade = min(1, (1 - u) * 3)
    ghost.opacity = fade * (id === 'plan-construction' ? 0.48 + 0.08 * sin(5 * PI * u) : 0.9)
    if (id === 'transport-material' && cargo) {
      const z = sites[kind],
        remaining = 0.5 * (1 + cos(u * PI))
      cargo.position.set((yard(kind) - dock(z)) * remaining, 0.95 * sin(PI * u), -(z + 2.55) * remaining)
    }
    if (id === 'observe-world' || id === 'verify-construction') overlay.group.position.y = 0.58 * u
  }
  function angle(view = 'orbit') {
    const { x, z, half } = preview
    preview.view = view
    // Fit the abutments on narrow displays, including the nearer corner in orbit view.
    const distance = max(12, (half + 2.3) / (Math.tan((camera.fov * PI) / 360) * camera.aspect) + 1.4)
    const offset = view === 'side' ? V(0, 0.23, 1) : view === 'top' ? V(0, 1, 0.39) : V(0.45, 0.77, 1)
    controls.target.set(x, 1.1, z)
    camera.position.copy(controls.target).add(offset.setLength(distance))
    controls.update()
  }
  // The timeline borrows the renderer, but has its own camera and no live simulation.
  function replay() {
    controls.enableDamping = false
    controls.update()
    const eye = camera.position.clone(),
      target = controls.target.clone(),
      original = current
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    function display(world, from, id, kind) {
      cue(null)
      update(world, from)
      reservoir.position.y = gateLevel * 0.46
      if (gateLeaf) gateLeaf.position.y = world.opened ? 1.85 : 0
      if (id) cue(id, kind)
    }
    return {
      display,
      focus(kind) {
        resize()
        const site = Object.hasOwn(sites, kind)
        const z = site ? sites[kind] : 0.7
        const half = site ? radius(z) + 3.4 : 12.4
        const distance = max(
          site ? 17 : 34,
          half / (Math.tan((camera.fov * PI) / 360) * camera.aspect) + 2,
        )
        controls.target.set(site ? bend(z) : -2, 1, z)
        camera.position.copy(controls.target).add(V(0.4, site ? 0.65 : 1.3, 1).setLength(distance))
        controls.update()
      },
      leave() {
        observer.disconnect()
        display(original, original)
        camera.position.copy(eye)
        controls.target.copy(target)
        controls.enableDamping = true
        resize()
        controls.update()
      },
    }
  }
  function stage(parts, result) {
    if (!preview) {
      cue(null)
      controls.enableDamping = false
      controls.update()
      const z = sites.bridge
      preview = { x: bend(z), z, eye: camera.position.clone(), target: controls.target.clone() }
      bridgeBuild.visible = false
      resize()
    }
    clear(preview.model)
    const { x, z } = preview
    const geometry = mockup(parts, result, (color, a, y, b, ...size) =>
      box(color, x + a, y, z + b, ...size),
    )
    Object.assign(preview, geometry, { result, model: flush(), probe: null })
    if (!preview.view) angle()
  }
  function leaveStage() {
    if (!preview) return
    clear(preview.model)
    bridgeBuild.visible = true
    camera.position.copy(preview.eye)
    controls.target.copy(preview.target)
    controls.enableDamping = true
    preview = null
    resize()
    controls.update()
  }
  function probe(mode, kg) {
    if (!preview) return
    preview.probe = null
    if (mode === 'load') {
      if (!loadProbe(preview.result.load, kg).ok) return
      mode = 'cart'
    } else if (!preview.result[mode]) return
    if (mode === 'cart') fillCart(kg)
    preview.probe = mode
    preview.start = performance.now()
  }
  function animateProbe(t) {
    const { x, z, half, top, lane, probe, start } = preview
    const u = (t - start) / 4300
    if (!probe || u > 1) return
    const v = 2 * u - 1
    if (probe === 'boat') {
      const b = z - 3.3 * v
      boat.visible = true
      boat.position.set(
        x + lane + (bend(b) - x) * Math.max(0, (Math.abs(v) - 0.6) / 0.4),
        0.024 + 0.014 * sin(t * 0.004),
        b,
      )
      boat.rotation.y = 0
    } else {
      const vehicle = probe === 'cart' ? cart : traveler
      vehicle.visible = true
      vehicle.rotation.z = 0
      vehicle.position.set(x + v * half, top + (probe === 'walk' ? 0.09 * abs(sin(t * 0.009)) : 0), z)
    }
  }
  function render(t) {
    if (
      preview &&
      (canvas.width !== Math.floor(canvas.clientWidth * renderer.getPixelRatio()) ||
        canvas.height !== Math.floor(canvas.clientHeight * renderer.getPixelRatio()))
    ) {
      resize()
      angle(preview.view)
    }
    controls.update()
    animateCue(t)
    const hold = gateLevel
    if (gateLeaf) gateLeaf.position.y += ((current.opened ? 1.85 : 0) - gateLeaf.position.y) * 0.068
    reservoir.position.y += (hold * 0.46 - reservoir.position.y) * 0.03
    for (const [i, [off, u, l]] of seeds.entries()) {
      const z = ((off + t * 0.001) % 52) - 27
      dummy.position.set(bend(z) + radius(z) * u, 0.036 + (z < -6 ? reservoir.position.y : 0), z)
      dummy.rotation.set(0, -0.11 - 0.31 * sin(z * 0.36), 0)
      dummy.scale.set(
        0.045,
        0.012,
        l * (0.75 + 0.25 * sin(t * 0.003 + i)) * (z < -6 ? 1 - 0.76 * hold : 1),
      )
      dummy.updateMatrix()
      ripples.setMatrixAt(i, dummy.matrix)
    }
    ripples.instanceMatrix.needsUpdate = true
    const crossing = !preview && !!trial && t - trial < 7600
    traveler.visible = crossing && trialMode === 'walk'
    cart.visible = crossing && trialMode === 'cart'
    boat.visible = crossing && trialMode === 'boat'
    if (crossing) {
      const v = (t - trial) / 3800 - 1
      const height = customDeck ? 0 : current.bridge.plan.boat ? 2.41 : 0.46
      const ramp = customDeck
        ? max(
            0,
            (abs(v) * (customDeck.half + 1.1 + customDeck.run) - customDeck.half - 1.1) / customDeck.run,
          )
        : 0
      const y = customDeck ? customDeck.top - ramp * customDeck.rise : 1.1 + height * (1 - v * v)
      const center = sites.bridge,
        half = customDeck ? customDeck.half + 1.1 + customDeck.run : radius(center) + 0.81
      traveler.position.set(bend(center) + half * v, y + abs(sin(t * 0.009)) * 0.11, center)
      cart.position.set(bend(center) + half * v, y, center)
      cart.rotation.z =
        ramp > 0
          ? -Math.sign(v) * Math.atan2(customDeck.rise, customDeck.run)
          : Math.atan((-height * 2 * v) / half)
      const z = 1 - v * 12
      const turn = max(0, min(1, (5 - abs(z - center)) / 3))
      const offset = (customDeck?.lane ?? 0) * turn * turn * (3 - 2 * turn)
      boat.position.set(bend(z) + offset, 0.06 + sin(t * 0.004) * 0.033, z)
      boat.rotation.y = Math.atan(-0.11 - 0.3168 * sin(z * 0.36))
    }
    if (preview) animateProbe(t)
    for (const [key, m] of Object.entries(markers)) {
      const z = sites[key],
        pt = V(
          bend(z),
          current?.[key].built ? (key === 'gate' ? 5.1 : current.bridge.plan.boat ? 4.8 : 2.9) : 0.36,
          z,
        ).project(camera)
      m.hidden = pt.z > 1 || pt.z < 0 || abs(pt.x) > 0.98 || abs(pt.y) > 0.96
      m.style.left = (pt.x + 1) * 50 + '%'
      m.style.top = (1 - pt.y) * 50 + '%'
    }
    renderer.render(scene, camera)
  }
  renderer.setAnimationLoop(render)
  return {
    update,
    replay,
    stage,
    leaveStage,
    angle,
    probe,
    cue,
    survey: (callback) => {
      onSurvey = callback
    },
    home,
    zoom: (f) => {
      camera.position.sub(controls.target).multiplyScalar(f).add(controls.target)
      controls.update()
    },
    cross,
  }
}
