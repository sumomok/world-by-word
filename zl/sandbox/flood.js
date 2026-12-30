import * as T from 'three'
import { OrbitControls } from './orbit.js'
import { setEnvironment } from './town-surfaces.js'
import { buildCity } from './pass-city.js'
import { life } from './pass-life.js'
import { coastland, mountains } from './pass-land.js'
import { historicLots } from './pass-plan.js'
import { createFlood } from './pass-flood.js'
import { createDamage } from './pass-damage.js'
import { createSurge } from './pass-surge.js'
import { createVoyage } from './flood-voyage.js'
import { createRun, chapters, viewpoints, frameAt } from './flood-sequence.js'
import { weather, createSurf } from './flood-weather.js'

const $ = (id) => document.getElementById(id)
const args = new URLSearchParams(location.search)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const clock = (seconds) => {
  const pad = (n) => String(Math.floor(n)).padStart(2, '0')
  return pad(seconds / 60) + ':' + pad(seconds % 60)
}
function icon(id, glyph, label, shortcut = '') {
  const b = $(id)
  b.title = label + shortcut
  b.setAttribute('aria-label', label)
  b.innerHTML = '<i data-lucide="' + glyph + '"></i>'
  lucide.createIcons()
}

function mount() {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    canvas: $('view'),
    powerPreference: 'high-performance',
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  const world = new T.Scene()
  world.fog = new T.Fog(0xbccbc9, 68, 172)
  world.background = world.fog.color
  setEnvironment(renderer, world, 'real')
  const camera = new T.PerspectiveCamera(36, 1, 0.135, 510)
  const controls = new OrbitControls(camera, $('view'))
  controls.maxPolarAngle = Math.PI * 0.487
  controls.minDistance = 2.6
  controls.maxDistance = 218
  controls.maxTargetRadius = 54
  controls.screenSpacePanning = false

  const lots = historicLots()
  const sim = createFlood(lots)
  const damage = createDamage(world, sim, lots)
  const { fleet, contacts } = buildCity(world, damage)
  for (const o of world.children) if (o.name === '街坊' && o.isInstancedMesh) o.visible = false
  const animate = life(world, sim)
  const bed = coastland(world, contacts)
  mountains(world)
  const voyage = createVoyage(fleet, sim)
  const light = weather(world, renderer)
  const surge = createSurge(world, sim, bed)
  const surf = createSurf()
  const run = createRun(sim, damage, voyage)
  damage.onSplash = (...hit) => {
    if (run.target === null) surge.splash(...hit)
  }

  const initial = args.has('view') ? Number(args.get('view')) : NaN
  const speeds = [0.25, 0.5, 1, 1.5, 2]
  let playing = args.has('play') ? args.get('play') !== '0' : !reduced
  let view = Number.isInteger(initial) && viewpoints[initial] ? initial : reduced ? 1 : 0
  let speed = speeds.includes(Number(args.get('speed'))) ? Number(args.get('speed')) : 1
  let dusk = args.get('time') === 'dusk'
  let dirty = true,
    first = true,
    last = 0,
    shadowAt = -1,
    cut = null
  let busyAt = 0,
    scrubbing = false,
    playIcon
  const invalidate = () => {
    dirty = true
  }
  function resize() {
    renderer.setPixelRatio(Math.min(2, devicePixelRatio, 2150 / innerWidth, 1850 / innerHeight))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.fov = camera.aspect < 0.84 ? 52 : 36
    camera.updateProjectionMatrix()
    invalidate()
  }
  function showView() {
    for (const [i, b] of Array.from($('views').children).entries())
      b.setAttribute('aria-current', i === view)
  }
  function selectView(i) {
    view = i
    cut = null
    showView()
    invalidate()
  }
  function positionCamera() {
    if (view !== -1) {
      const next = frameAt(run.time, view, camera.aspect, sim)
      if (next.cut !== cut) {
        cut = next.cut
        renderer.shadowMap.needsUpdate = true
      }
      controls.target.fromArray(next.focus)
      camera.position.fromArray(next.from)
      controls.update()
    }
    const { x, z } = camera.position
    const floor = sim.sample(x, z).surface + 0.98
    if (camera.position.y < floor) {
      camera.position.y = floor
      camera.lookAt(controls.target)
    }
  }
  const gateStatus = (id, g) => {
    const next = g.broken ? '已破' : g.damage > 0 ? '承压' : '坚守'
    if ($(id).textContent === next) return
    $(id).textContent = next
    $(id).className = g.broken ? 'failed' : g.damage > 0 ? 'load' : ''
  }
  function progress(t) {
    $('seek').value = t
    $('seek').style.setProperty('--value', (100 * t) / sim.duration + '%')
    $('elapsed').value = clock(t)
    $('seek').setAttribute('aria-valuetext', clock(t))
  }
  function hud() {
    const t = run.time
    const chapter = chapters.findLastIndex(([at]) => t >= at)
    $('chapter').textContent = chapters[chapter][1]
    $('number').textContent = '壹贰叁肆伍陆'[chapter]
    gateStatus('landGate', sim.gates[0])
    gateStatus('seaGate', sim.gates[1])
    $('wet').textContent = (sim.inundation === 1 ? 100 : Math.floor(sim.inundation * 100)) + '%'
    $('hit').textContent = damage.damaged
    $('lost').textContent = damage.collapsed
    if (!scrubbing) progress(t)
    $('speed').textContent = speed + '×'
    const action = run.finished ? 'rotate-ccw' : playing ? 'pause' : 'play'
    if (playIcon !== action) {
      playIcon = action
      icon('play', action, run.finished ? '重播' : playing ? '暂停' : '播放', '（空格）')
    }
  }
  function render(dt) {
    damage.update()
    voyage.update()
    animate(run.time, 0)
    positionCamera()
    light(run.time, dusk, camera.position.distanceTo(controls.target))
    surge.hulls(voyage.boats)
    surge.update(dt, dusk, camera)
    if (Math.abs(shadowAt - run.time) > (run.time > 7 && run.time < 16 ? 0.23 : 0.53) || !playing) {
      shadowAt = run.time
      renderer.shadowMap.needsUpdate = true
    }
    renderer.render(world, camera)
    dirty = false
  }
  function draw(now) {
    if (document.hidden || scrubbing) return
    const seeking = run.target !== null
    if (!seeking && !dirty && (!playing || now - last < 1000 / 45)) return
    const span = last ? Math.min(0.125, Math.max(0, now - last) / 1000) : 0
    last = now
    const dt = run.advance(playing && !first ? span * speed : 0, 26)
    if (run.target !== null) {
      $('busy').hidden = first || now - busyAt < 130
      return
    }
    if (seeking) {
      $('busy').hidden = true
      surge.reset()
      renderer.shadowMap.needsUpdate = true
      last = 0
    }
    if (run.finished) playing = false
    surf.update(sim, damage, playing)
    if (!dirty && !dt && !seeking) return
    render(seeking ? 0 : dt)
    hud()
    if (first) {
      $('loading').hidden = true
      first = false
      last = 0
    }
  }
  function seek(t) {
    if (!Number.isFinite(t)) return
    progress(Math.max(0, Math.min(t, sim.duration)))
    run.seek(t)
    surf.update(sim, damage, false)
    busyAt = performance.now()
    invalidate()
  }
  function replay() {
    playing = true
    seek(0)
  }
  function toggle() {
    if (run.finished) return replay()
    playing = !playing
    last = 0
    invalidate()
  }
  function capture() {
    if (run.target !== null) return
    const size = renderer.getDrawingBufferSize(new T.Vector2())
    const dpr = renderer.getPixelRatio()
    const t = run.time
    const caption = chapters.findLast(([at]) => t >= at)[1]
    try {
      renderer.setPixelRatio(dpr * Math.min(3840 / size.x, 3000 / size.y))
      renderer.shadowMap.needsUpdate = true
      renderer.render(world, camera)
      $('view').toBlob((blob) => {
        if (!blob) return
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = '水淹陈塘关-' + caption + '-' + t.toFixed(1) + 's.png'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 3000)
      })
    } finally {
      renderer.setPixelRatio(dpr)
      last = 0
      invalidate()
    }
  }
  function lighting() {
    $('light').setAttribute('aria-pressed', dusk)
    icon('light', dusk ? 'sunset' : 'sun-medium', dusk ? '切换日照' : '切换暮色')
    invalidate()
  }
  for (const [i, [label]] of viewpoints.entries()) {
    const button = document.createElement('button')
    button.textContent = label
    if (i === 0) {
      button.insertAdjacentHTML('afterbegin', '<i data-lucide="video"></i>')
      button.title = '跟随潮头自动切换机位'
    }
    button.onclick = () => selectView(i)
    $('views').append(button)
  }
  for (const [t] of chapters.slice(1)) {
    const marker = document.createElement('i')
    marker.style.left = (100 * t) / sim.duration + '%'
    $('marks').append(marker)
  }
  $('duration').textContent = ' / ' + clock(sim.duration)
  $('seek').max = sim.duration
  $('seek').addEventListener('pointerdown', () => {
    scrubbing = true
    surf.update(sim, damage, false)
  })
  // Range controls hold a drag locally. Only integrate at the chosen time,
  // even if the pointer emitted many input events in-between.
  $('seek').oninput = () => {
    const t = Number($('seek').value)
    if (scrubbing) progress(t)
    else seek(t)
  }
  const release = () => {
    if (!scrubbing) return
    scrubbing = false
    seek(Number($('seek').value))
  }
  addEventListener('pointerup', release)
  addEventListener('pointercancel', release)
  addEventListener('blur', release)
  $('speed').onclick = () => {
    speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length]
    invalidate()
  }
  $('play').onclick = toggle
  $('replay').onclick = replay
  $('light').onclick = () => {
    dusk = !dusk
    lighting()
  }
  $('sound').onclick = async () => {
    try {
      const on = await surf.toggle()
      $('sound').setAttribute('aria-pressed', on)
      icon('sound', on ? 'volume-2' : 'volume-x', on ? '关闭环境声' : '开启环境声')
      surf.update(sim, damage, playing && !scrubbing && run.target === null)
    } catch {
      $('sound').disabled = true
      $('sound').title = '此浏览器无法播放环境声'
    }
  }
  $('save').onclick = capture
  $('hide').onclick = $('restore').onclick = () => document.body.classList.toggle('clean')
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key === 'Escape') document.body.classList.remove('clean')
    if (e.key.toLowerCase() === 'h') $('hide').click()
    if (e.key.toLowerCase() === 'r') replay()
    if (e.key === ' ' && !e.repeat && !e.target.closest('button,a')) {
      e.preventDefault()
      toggle()
    }
    if (e.target !== $('seek') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      seek((run.target ?? run.time) + (e.key === 'ArrowLeft' ? -2 : 2))
    }
  })
  document.addEventListener('visibilitychange', () => {
    last = 0
    if (document.hidden) surf.update(sim, damage, false)
    invalidate()
  })
  controls.addEventListener('start', () => selectView(-1))
  controls.addEventListener('change', invalidate)
  addEventListener('resize', resize)
  resize()
  showView()
  lighting()
  const t0 = Number(args.get('t'))
  if (t0 > 0) seek(t0)
  function loop(now) {
    try {
      draw(now)
      requestAnimationFrame(loop)
    } catch (error) {
      surf.update(sim, damage, false)
      fail(error)
    }
  }
  requestAnimationFrame(loop)
}
function fail(error) {
  $('loading').hidden = false
  $('loading').textContent = '场景加载失败，请检查 WebGL 2 并重新载入。'
  throw error
}
try {
  mount()
} catch (error) {
  fail(error)
}
