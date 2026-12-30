import * as T from 'three'
import { OrbitControls } from './orbit.js'
import { setEnvironment, surface } from './town-surfaces.js'
import { buildSharedBuilding, describeBuilding, buildingRoles } from './shared-building.js'

const el = (id) => document.getElementById(id)
const vec = (...xyz) => new T.Vector3(...xyz)
const fmt = (n) => n.toLocaleString('en-US')
const labels = {
  roof: '屋顶',
  beam: '梁',
  column: '柱',
  wall: '墙体',
  door: '门',
  window: '窗',
  base: '台基',
  detail: '陈设',
}
const button = (title, className, run) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = className
  b.title = title
  b.setAttribute('aria-label', title)
  b.onclick = run
  return b
}

// A turned stone plinth, brass rings, enamel scales and eight inlaid stars.
// It belongs to the viewer only and is never part of the shared file.
function displayStand() {
  const group = new T.Group()
  const sand = surface('stone')
  sand.vertexColors = false
  sand.color.set(0xd3ad7c)
  const band = new T.MeshStandardMaterial({ color: 0x145954, roughness: 0.33, metalness: 0.16 })
  const gold = new T.MeshStandardMaterial({ color: 0xdba968, roughness: 0.33, metalness: 0.65 })
  const wood = new T.MeshStandardMaterial({ color: 0x754427, roughness: 0.74 })
  function add(geo, material, y) {
    const m = new T.Mesh(geo, material)
    m.position.y = y
    m.receiveShadow = true
    group.add(m)
    return m
  }
  function disc(r, lower, y, h, material) {
    add(new T.CylinderGeometry(r, lower, h, 160), material, y - h / 2)
  }
  disc(1.84, 1.88, -0.002, 0.052, sand)
  disc(1.88, 1.88, -0.054, 0.02, gold)
  disc(1.876, 1.876, -0.074, 0.087, band)
  disc(1.878, 1.878, -0.145, 0.008, gold)
  disc(1.876, 1.79, -0.161, 0.056, wood)
  disc(1.79, 1.79, -0.217, 0.014, gold)
  disc(1.7, 1.7, -0.231, 0.056, wood)
  for (const [r, thick, mat] of [
    [1.818, 0.009, gold],
    [1.744, 0.006, band],
    [1.669, 0.012, gold],
  ]) {
    add(new T.RingGeometry(r - thick, r, 160), mat, 0.0005).rotation.x = -Math.PI / 2
  }
  const matrix = new T.Matrix4()
  function repeats(count, mat, transform) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), mat, count)
    for (let i = 0; i < count; i++) {
      transform(i)
      mesh.setMatrixAt(i, matrix)
    }
    mesh.receiveShadow = true
    group.add(mesh)
  }
  repeats(128, band, (i) => {
    const a = (i * Math.PI) / 64
    matrix.makeRotationY(a).scale(vec(i % 4 ? 0.006 : 0.014, 0.001, i % 4 ? 0.023 : 0.048))
    matrix.setPosition(1.78 * Math.sin(a), 0.001, 1.78 * Math.cos(a))
  })
  repeats(96, gold, (i) => {
    const a = (i * Math.PI) / 48
    matrix
      .makeRotationY(a)
      .multiply(new T.Matrix4().makeRotationZ(Math.PI / 4))
      .scale(vec(0.025, 0.025, 0.006))
    matrix.setPosition(1.876 * Math.sin(a), -0.107, 1.876 * Math.cos(a))
  })
  repeats(16, band, (i) => {
    const a = (Math.floor(i / 2) * Math.PI) / 4
    matrix.makeRotationY(a + ((i % 2) * Math.PI) / 4).scale(vec(0.041, 0.002, 0.041))
    matrix.setPosition(1.707 * Math.sin(a), 0.001, 1.707 * Math.cos(a))
  })
  const shade = document.createElement('canvas')
  shade.width = shade.height = 192
  const ctx = shade.getContext('2d')
  const grad = ctx.createRadialGradient(96, 96, 0, 96, 96, 96)
  for (const [r, a] of [
    [0, 0.52],
    [0.58, 0.38],
    [0.76, 0.14],
    [1, 0],
  ])
    grad.addColorStop(r, 'rgba(68,34,12,' + a + ')')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 192, 192)
  const map = new T.CanvasTexture(shade)
  map.colorSpace = T.SRGBColorSpace
  add(
    new T.PlaneGeometry(5.9, 5.9),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    -0.285,
  ).rotation.x = -Math.PI / 2
  add(
    new T.PlaneGeometry(30, 30),
    new T.ShadowMaterial({ color: 0x744020, opacity: 0.16 }),
    -0.288,
  ).rotation.x = -Math.PI / 2
  return group
}

// Separate around each part's own centre. Resolve overlaps between adjacent
// boxes along the least-crowded axis while keeping the plinth at floor level.
function separate(parts) {
  const entries = parts.map((p) => ({
    p,
    target: p.center.clone().multiply(vec(1.98, 1.95, 1.98)),
  }))
  for (let step = 0; step < 32; step++) {
    for (let i = 0; i < entries.length; i++)
      for (let j = i + 1; j < entries.length; j++) {
        const left = entries[i],
          right = entries[j]
        const d = right.target.clone().sub(left.target)
        const overlap = left.p.size.clone().add(right.p.size).multiplyScalar(0.5).addScalar(0.072)
        for (const k of ['x', 'y', 'z']) overlap[k] -= Math.abs(d[k])
        const axis =
          overlap.x < overlap.y
            ? overlap.x < overlap.z
              ? 'x'
              : 'z'
            : overlap.y < overlap.z
              ? 'y'
              : 'z'
        if (overlap[axis] <= 0) continue
        const shift = overlap[axis] * (d[axis] < 0 ? -1 : 1)
        left.target[axis] -= shift / 2
        right.target[axis] += shift / 2
      }
  }
  for (const { p, target } of entries) {
    p.shift = target.sub(p.center)
    p.shift.y = Math.max(0, p.shift.y - 0.12)
    if (p.id === 'plinth') p.shift.set(0, 0, 0)
  }
}

function start() {
  const canvas = el('view')
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.09
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-3, 3, 3, -3, 0.1, 70)
  setEnvironment(renderer, scene, 'real')
  scene.environmentIntensity = 0.64
  const sun = new T.DirectionalLight(0xffefd7, 2.45)
  sun.position.set(-5, 8, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 7.5, bottom: -4, near: 0.1, far: 24 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00015
  sun.shadow.normalBias = 0.007
  const rim = new T.DirectionalLight(0xffe3bb, 1.65)
  rim.position.set(4, 4, -6)
  const fill = new T.DirectionalLight(0xc3edfa, 0.65)
  fill.position.set(5, 2, 3)
  scene.add(sun, rim, fill, new T.HemisphereLight(0xfff9e8, 0xf4b67b, 0.81))
  const stand = displayStand()
  const model = buildSharedBuilding()
  const data = describeBuilding(model)
  scene.add(stand, model)
  const parts = data.parts.map((p, i) => {
    const lo = vec(...p.min),
      hi = vec(...p.max)
    const center = lo.clone().add(hi).multiplyScalar(0.5)
    return { ...p, node: model.children[i], center, size: hi.sub(lo) }
  })
  separate(parts)
  const byId = new Map(parts.map((p) => [p.id, p]))
  const byRole = Object.fromEntries(
    buildingRoles.map((role) => [role, parts.filter((p) => p.role === role)]),
  )
  byRole.roof.sort((a, b) => Number(b.id.startsWith('cupola')) - Number(a.id.startsWith('cupola')))
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minZoom = 0.53
  controls.maxZoom = 6
  controls.minPolarAngle = 0.18
  controls.maxPolarAngle = Math.PI * 0.495
  controls.autoRotateSpeed = 1.05
  controls.zoomSpeed = 0.85
  const orientation = vec(5.6, 4.8, 11.7).normalize()
  const hidden = new Set()
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let current = byId.get('cupola-2'),
    mark = false,
    solo = false,
    spread = 0,
    to = 0
  let listedRole,
    pending = 0,
    last = 0,
    transition,
    lit
  const pin = el('pin')
  const w = () => canvas.clientWidth,
    h = () => canvas.clientHeight
  function aim() {
    const target = solo ? current.center : vec(0, 1.29 + spread * 1.3, 0)
    camera.position.sub(controls.target).add(target)
    controls.target.copy(target)
    const compact = window.innerWidth <= 760
    const ratio = w() / h()
    const top = compact && h() < 300 ? 40 : compact || ratio < 1.12 ? 76 : 34
    const bottom = compact ? 56 : h() <= 590 ? 64 : 96
    const angular = solo ? Math.max(0.27, current.size.length() * 1.17) : 4.46 + spread * 4.1
    const span = angular / Math.max(0.32, Math.min(1 - (top + bottom) / h(), (w() - 78) / h()))
    const offset = ((top - bottom) * span) / (2 * h())
    camera.left = (-ratio * span) / 2
    camera.right = (ratio * span) / 2
    camera.top = span / 2 + offset
    camera.bottom = -span / 2 + offset
    camera.updateProjectionMatrix()
    controls.update()
    request()
  }
  function home() {
    camera.position.copy(orientation).multiplyScalar(15).add(controls.target)
    camera.zoom = 1
    aim()
  }
  function request() {
    if (!pending) pending = requestAnimationFrame(frame)
  }
  function frame(now) {
    if (transition) {
      const t = Math.max(0, Math.min(1, (now - transition.start) / 530))
      spread = transition.from + (to - transition.from) * (t * t * (3 - 2 * t))
      if (t === 1) transition = null
      layout()
    }
    controls.update(Math.min(0.07, (now - last) / 1000))
    last = now
    renderer.render(scene, camera)
    pin.hidden = !mark || solo || hidden.has(current.id)
    if (!pin.hidden) {
      const p = current.center.clone().add(current.node.position).project(camera)
      const x = ((p.x + 1) * w()) / 2,
        y = ((1 - p.y) * h()) / 2
      pin.style.left = x + 'px'
      pin.style.top = y + 'px'
      pin.classList.toggle('left', x > w() / 2)
      pin.hidden = x < 7 || x > w() - 7 || y < 18 || y > h() - 18
    }
    pending = 0
    if (transition || controls.autoRotate) request()
  }
  controls.addEventListener('change', request)
  controls.addEventListener('start', () => spin(false))
  function spin(on) {
    controls.autoRotate = on
    el('rotate').setAttribute('aria-pressed', on)
    request()
  }
  // Highlight only a clone of the chosen finish. The shared material must
  // stay unchanged on every neighbouring pane and piece of glazed ceramic.
  const normal = new WeakMap(),
    accent = new Map()
  function highlight() {
    const focus = mark && !solo && !hidden.has(current.id) ? current : null
    if (lit === focus) return
    if (lit) for (const mesh of lit.node.children) mesh.material = normal.get(mesh)
    lit = focus
    if (lit)
      for (const mesh of lit.node.children) {
        const source = mesh.material
        normal.set(mesh, source)
        if (!accent.has(source)) {
          const mat = source.clone()
          mat.emissive.set(0x2de6d1)
          mat.emissiveIntensity = 0.27
          accent.set(source, mat)
        }
        mesh.material = accent.get(source)
      }
  }
  function layout() {
    for (const p of parts) {
      p.node.visible = solo ? p === current : !hidden.has(p.id)
      p.node.position.copy(p.shift).multiplyScalar(solo ? 0 : spread)
    }
    stand.visible = !solo
    controls.maxPolarAngle = solo ? Math.PI - 0.12 : Math.PI * 0.495
    renderer.shadowMap.needsUpdate = true
    highlight()
    aim()
  }
  function updateButtons() {
    el('assembled').setAttribute('aria-pressed', !solo && to === 0)
    el('expanded').setAttribute('aria-pressed', !solo && to > 0)
    el('spread').value = Math.round(to * 100)
    el('spread').setAttribute('aria-valuetext', Math.round(to * 100) + '%')
    el('solo').setAttribute('aria-pressed', solo)
    el('solo').querySelector('span').textContent = solo ? '返回整体' : '单件近看'
    el('solo').disabled = hidden.has(current.id)
    el('hide').querySelector('span').textContent = hidden.has(current.id) ? '显示' : '隐藏'
    el('hide').setAttribute('aria-label', (hidden.has(current.id) ? '显示' : '隐藏') + '所选构件')
    el('hide').classList.toggle('off', hidden.has(current.id))
    el('reveal').disabled = hidden.size === 0 && !solo
    el('visibility').textContent = solo
      ? '单件近看 · 显示全部'
      : hidden.size
        ? '显示全部 · 已隐藏 ' + hidden.size
        : '全部可见 · ' + parts.length
    el('hint').textContent = solo
      ? '拖动检查背面　·　Esc 返回整体'
      : '拖动环视　·　滚轮缩放　·　点击选件'
  }
  // Scroll only within a catalogue. Moving the whole page here can hide the
  // canvas below the fold on small phones and in landscape orientation.
  function revealItem(item) {
    const list = item.parentElement
    const a = item.getBoundingClientRect(),
      b = list.getBoundingClientRect()
    list.scrollTop += Math.min(0, a.top - b.top) + Math.max(0, a.bottom - b.bottom)
    list.scrollLeft += Math.min(0, a.left - b.left) + Math.max(0, a.right - b.right)
  }
  function fillList() {
    const role = current.role
    if (listedRole !== role) {
      listedRole = role
      const list = el('list')
      list.replaceChildren()
      for (const b of el('roles').children) {
        const on = b.dataset.role === role
        b.setAttribute('aria-pressed', on)
        if (on) revealItem(b)
      }
      for (const [index, p] of byRole[role].entries()) {
        const row = document.createElement('div')
        row.className = 'row'
        row.dataset.id = p.id
        const select = button(p.label, 'select', () => pick(p))
        const n = document.createElement('small')
        n.textContent = String(index + 1).padStart(2, '0')
        const name = document.createElement('span')
        name.className = 'name'
        name.textContent = p.label
        select.append(n, name)
        const eye = button('隐藏' + p.label, 'eye', () => toggle(p))
        eye.innerHTML = '<i data-lucide="eye"></i><i data-lucide="eye-off"></i>'
        row.append(select, eye)
        list.append(row)
      }
      lucide.createIcons()
    }
    for (const row of el('list').children) {
      const p = byId.get(row.dataset.id)
      const selected = p === current,
        off = hidden.has(p.id)
      row.classList.toggle('active', selected)
      row.classList.toggle('off', off)
      row.querySelector('.select').setAttribute('aria-current', selected)
      const eye = row.querySelector('.eye')
      eye.title = (off ? '显示' : '隐藏') + p.label
      eye.setAttribute('aria-label', eye.title)
      eye.children[0].style.display = off ? 'none' : ''
      eye.children[1].style.display = off ? '' : 'none'
    }
    el('picked').title = current.id
    pin.firstElementChild.textContent = el('picked').textContent = current.label
    const dimensions = current.size
      .toArray()
      .map((n) => Math.round(n * 100))
      .join(' × ')
    el('numbers').textContent = dimensions + ' cm　·　' + fmt(current.triangles) + ' 面'
    updateButtons()
  }
  function pick(p, focus = solo) {
    if (solo || focus) camera.zoom = 1
    current = p
    solo = focus && !hidden.has(p.id)
    mark = true
    spin(false)
    fillList()
    revealItem(el('list').querySelector('.active'))
    layout()
  }
  function toggle(p) {
    if (hidden.has(p.id)) hidden.delete(p.id)
    else hidden.add(p.id)
    if (solo && p === current) {
      solo = false
      camera.zoom = 1
    }
    fillList()
    layout()
  }
  function disassemble(value, animate = true) {
    solo = false
    to = value
    camera.zoom = 1
    transition = null
    if (animate && !reduceMotion.matches && spread !== value) {
      transition = { start: performance.now(), from: spread }
    } else spread = value
    layout()
    updateButtons()
  }
  function reset() {
    hidden.clear()
    mark = false
    spin(false)
    disassemble(0)
    home()
    fillList()
  }
  const ray = new T.Raycaster()
  function hit(e) {
    const rect = canvas.getBoundingClientRect()
    const pt = new T.Vector2(
      ((e.clientX - rect.x) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.y) / rect.height) * 2,
    )
    ray.setFromCamera(pt, camera)
    const nearest = ray.intersectObjects(
      model.children.filter((n) => n.visible),
      true,
    )[0]
    return nearest && byId.get(nearest.object.parent.userData.id)
  }
  let down
  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(down.x - e.clientX, down.y - e.clientY) > 5) return
    down = null
    const p = hit(e)
    if (p) pick(p)
    else {
      mark = false
      highlight()
      request()
    }
  })
  canvas.addEventListener('dblclick', (e) => {
    const p = hit(e)
    if (p) pick(p, !solo)
  })
  const stats = el('stats')
  stats.textContent = parts.length + ' 个构件'
  for (const metric of [fmt(data.triangles) + ' 三角面', data.textures + ' 张贴图']) {
    const tag = document.createElement('span')
    tag.textContent = metric
    stats.append(tag)
  }
  for (const role of buildingRoles) {
    const b = button(labels[role] + '，共 ' + byRole[role].length + ' 件', '', () =>
      pick(byRole[role][0]),
    )
    b.dataset.role = role
    b.textContent = labels[role]
    const count = document.createElement('small')
    count.textContent = byRole[role].length
    b.append(count)
    el('roles').append(b)
  }
  el('assembled').onclick = () => disassemble(0)
  el('expanded').onclick = () => disassemble(1)
  el('spread').oninput = (e) => disassemble(+e.target.value / 100, false)
  el('restore').onclick = reset
  el('home').onclick = () => {
    spin(false)
    home()
  }
  el('rotate').onclick = () => spin(!controls.autoRotate)
  el('solo').onclick = () => pick(current, !solo)
  el('hide').onclick = () => toggle(current)
  el('reveal').onclick = () => {
    hidden.clear()
    solo = false
    camera.zoom = 1
    layout()
    fillList()
  }
  for (const [id, k] of [
    ['zoomIn', 1.23],
    ['zoomOut', 1 / 1.23],
  ]) {
    el(id).onclick = () => {
      camera.zoom = T.MathUtils.clamp(camera.zoom * k, controls.minZoom, controls.maxZoom)
      camera.updateProjectionMatrix()
      request()
    }
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (el('exports').open) el('exports').open = false
    else if (solo) pick(current, false)
    else {
      mark = false
      highlight()
      request()
    }
  })
  const resize = () => {
    if (!w() || !h()) return
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setSize(w(), h(), false)
    revealItem(el('roles').querySelector('[aria-pressed=true]'))
    revealItem(el('list').querySelector('.active'))
    aim()
  }
  fillList()
  home()
  resize()
  layout()
  new ResizeObserver(resize).observe(el('stage'))
  el('loading').hidden = true
}
document.addEventListener('click', (e) => {
  if (!el('exports').contains(e.target) || e.target.closest('a')) el('exports').open = false
})
try {
  start()
} catch (error) {
  console.error(error)
  el('loading').textContent = '三维展厅未能启动。请启用 WebGL 2 或从右上角下载模型。'
}
