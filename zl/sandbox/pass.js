import * as T from 'three'
import { OrbitControls } from './orbit.js'
import { life } from './pass-life.js'
import { buildCity } from './pass-city.js'
import { coastland, mountains, tideSheet } from './pass-land.js'
import { setEnvironment } from './town-surfaces.js'
import { shots } from './pass-plan.js'

const $ = (id) => document.getElementById(id)
const point = (p) => new T.Vector3(...p)
function run() {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    canvas: $('view'),
    powerPreference: 'high-performance',
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.toneMapping = T.ACESFilmicToneMapping
  const camera = new T.PerspectiveCamera(34, 1, 0.15, 470)
  const controls = new OrbitControls(camera, $('view'))
  controls.maxPolarAngle = Math.PI * 0.49
  controls.minDistance = 2.8
  controls.maxDistance = 214
  controls.maxTargetRadius = 57
  controls.screenSpacePanning = false
  controls.enableDamping = false
  const world = new T.Scene()
  world.fog = new T.Fog(0xc5d3c5, 64, 171)
  world.background = new T.Color(0xc5d3c5)
  setEnvironment(renderer, world, 'real')
  const sun = new T.DirectionalLight()
  sun.castShadow = true
  const maxMap = Math.min(renderer.capabilities.maxTextureSize, 4096)
  sun.shadow.mapSize.set(maxMap, maxMap)
  sun.shadow.bias = -0.00017
  sun.shadow.normalBias = 0.024
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 2, far: 201 })
  sun.shadow.camera.updateProjectionMatrix()
  const fill = new T.HemisphereLight(0xe2f1ff, 0xfcc9a5)
  const rim = new T.DirectionalLight(0xffe5be, 0.44)
  rim.position.set(22, 17, -53)
  world.add(sun, fill, rim)
  const { fleet, contacts } = buildCity(world)
  const animate = life(world)
  const map = coastland(world, contacts)
  mountains(world)
  const { sea, refresh } = tideSheet(world, map)
  const uniforms = sea.material.uniforms
  const paper = new Set()
  world.traverse((m) => {
    if (m.name === 'window') paper.add(m.material)
  })
  const args = new URLSearchParams(location.search)
  let dusk = args.get('time') === 'dusk',
    active = 0,
    tween,
    dirty = true,
    mirrorAt = 0
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches
  function invalidate() {
    dirty = true
    mirrorAt = performance.now() + 95
    uniforms.clarity.value = 0.64
  }
  function lighting() {
    world.environmentIntensity = dusk ? 0.18 : 0.33
    world.fog.color.set(dusk ? 0xe59878 : 0xd0ded6)
    world.background.copy(world.fog.color)
    renderer.toneMappingExposure = dusk ? 0.96 : 1.08
    sun.position.set(...(dusk ? [-79, 29, -32] : [-48, 68, 27]))
    sun.color.set(dusk ? 0xff9b56 : 0xffe2b4)
    sun.intensity = dusk ? 3.31 : 3.1
    fill.color.set(dusk ? 0xb9c6ff : 0xe2eeff)
    fill.intensity = dusk ? 0.56 : 0.94
    rim.intensity = dusk ? 0.83 : 0.37
    rim.color.set(dusk ? 0x9bcaff : 0xffeacf)
    for (const m of paper) {
      m.emissive.set(dusk ? 0xff6d1f : 0x431906)
      m.emissiveIntensity = dusk ? 1.51 : 0.17
    }
    uniforms.dusk.value = Number(dusk)
    renderer.shadowMap.needsUpdate = true
    $('light').setAttribute('aria-pressed', dusk)
    $('light').innerHTML = dusk
      ? '<i data-lucide="sunset"></i><span>暮色</span>'
      : '<i data-lucide="sun-medium"></i><span>日照</span>'
    lucide.createIcons()
    refresh()
    dirty = true
  }
  function frame() {
    const a = innerWidth / innerHeight
    renderer.setPixelRatio(Math.min(2, devicePixelRatio, 2304 / innerWidth, 2200 / innerHeight))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = a
    camera.fov = a < 0.85 ? 51 : 34
    camera.updateProjectionMatrix()
    invalidate()
  }
  function travel(index, immediate = false) {
    const [, caption, target, eye] = shots[index]
    active = index
    for (const [i, b] of Array.from($('scenes').children).entries())
      b.setAttribute('aria-current', index === i)
    $('caption').textContent = caption
    const to = point(target),
      end = point(eye)
    const ratio = (index === 0 ? 1.5 : 1.08) / camera.aspect
    end
      .sub(to)
      .multiplyScalar(Math.min(1.88, Math.max(1, ratio * (camera.fov === 51 ? 0.63 : 1))))
      .add(to)
    tween = null
    if (immediate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      camera.position.copy(end)
      controls.target.copy(to)
      controls.update()
      refresh()
    } else
      tween = {
        from: camera.position.clone(),
        start: controls.target.clone(),
        to,
        end,
        time: performance.now(),
      }
    invalidate()
  }
  function tick(now) {
    if (!tween) return
    const { from, start, end, to, time } = tween
    const t = Math.min(1, (now - time) / 1050),
      u = t * t * (3 - 2 * t)
    controls.target.lerpVectors(start, to, u)
    camera.position.lerpVectors(from, end, u)
    camera.position.y += Math.min(13, end.distanceTo(from) * 0.19) * Math.sin(u * Math.PI)
    controls.update()
    if (t === 1) tween = null
  }
  function water() {
    const level = Number($('level').value) / 100
    $('depth').value = !level ? '平潮' : '+' + level.toFixed(2)
    sea.position.y = level
    fleet.position.y = level
    invalidate()
  }
  function playback() {
    const title = playing ? '暂停' : '运转'
    $('play').innerHTML = '<i data-lucide="' + (playing ? 'pause' : 'play') + '"></i>'
    $('play').title = title + '水波和船只'
    $('play').setAttribute('aria-label', title)
    lucide.createIcons()
  }
  function capture() {
    const size = renderer.getDrawingBufferSize(new T.Vector2())
    const factor = Math.min(3840 / size.x, 3000 / size.y)
    const dpr = renderer.getPixelRatio()
    renderer.setPixelRatio(dpr * factor)
    refresh()
    renderer.render(world, camera)
    $('view').toBlob((blob) => {
      if (!blob) return
      const a = document.createElement('a')
      a.download = '陈塘关-' + shots[active][0] + (dusk ? '-暮色' : '') + '.png'
      a.href = URL.createObjectURL(blob)
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    })
    renderer.setPixelRatio(dpr)
    dirty = true
  }
  function zoom(factor) {
    tween = null
    camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target)
    controls.update()
    invalidate()
  }
  controls.addEventListener('start', () => {
    tween = null
  })
  controls.addEventListener('change', invalidate)
  for (const [i, shot] of shots.entries()) {
    const btn = document.createElement('button')
    btn.textContent = shot[0]
    btn.onclick = () => travel(i)
    $('scenes').append(btn)
  }
  $('light').onclick = () => {
    dusk = !dusk
    lighting()
  }
  $('play').onclick = () => {
    playing = !playing
    playback()
  }
  $('plus').onclick = () => zoom(0.8)
  $('minus').onclick = () => zoom(1.25)
  $('level').oninput = water
  $('reset').onclick = () => {
    $('level').value = 0
    water()
  }
  $('save').onclick = capture
  const toggle = () => document.body.classList.toggle('clean')
  $('clear').onclick = $('restore').onclick = toggle
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key.toLowerCase() === 'h') toggle()
    if (e.key === 'Escape') document.body.classList.remove('clean')
    if (e.key === 'Home' && e.target !== $('level')) travel(0)
  })
  addEventListener('resize', () => {
    frame()
    if (!active) travel(0, true)
  })
  frame()
  const firstView = Number(args.get('view'))
  travel(Number.isInteger(firstView) && shots[firstView] ? firstView : 0, true)
  playback()
  lighting()
  let last = performance.now(),
    lastMirror = 0
  function draw(now) {
    requestAnimationFrame(draw)
    if (document.hidden) return
    tick(now)
    if (mirrorAt && now >= mirrorAt) {
      mirrorAt = 0
      refresh()
      dirty = true
      uniforms.clarity.value = 1
    }
    if (!dirty && (!playing || now - last < 1000 / 25)) return
    if (playing) uniforms.time.value += Math.max(0, Math.min(0.15, (now - last) * 0.001))
    const clock = uniforms.time.value
    animate(clock, sea.position.y)
    fleet.position.y = sea.position.y + 0.036 * Math.sin(clock * 1.8)
    fleet.position.x = 0.056 * Math.sin(clock * 0.87)
    last = now
    if (camera.position.y < sea.position.y + 0.71) {
      camera.position.y = sea.position.y + 0.71
      camera.lookAt(controls.target)
    }
    world.fog.near = Math.max(19, camera.position.distanceTo(controls.target) * 0.86)
    world.fog.far = world.fog.near + 92
    uniforms.hazeStart.value = world.fog.near + 6
    if (playing && !mirrorAt && now - lastMirror >= 700) {
      refresh()
      lastMirror = now
    }
    renderer.render(world, camera)
    dirty = false
    $('loading').hidden = true
  }
  requestAnimationFrame(draw)
}
try {
  run()
} catch (e) {
  $('loading').textContent = '场景加载失败，请检查 WebGL 2 并重新载入。'
  throw e
}
