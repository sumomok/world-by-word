import * as T from 'three'
import * as source from './town-source.js'
import { designDefaults } from './town-design.js'
import { openDesigner } from './town-designer.js'
import { materialNames, openEditor } from './town-editor.js'
import { towns, metrics, evaluateTown } from './towns.js'
import {
  readDraft,
  readPlan,
  partNotes,
  rotorReport,
  shapes,
  partExample,
  partCatalog,
  partGuides,
  finishes,
  mergePlan,
  examplePlan,
  townPrompt,
  arrangeLink,
  looks,
  exhibitionPlan,
} from './town-plan.js'
import { modelFor, placedModels, exportGLB } from './town-kit.js'
import { setEnvironment } from './town-surfaces.js'
import { openStudio } from './town-studio.js'
import { createTownScene } from './town-scene.js'
import { services, serviceFor, streetLayout, streetExhibits } from './town-routes.js'
import { times } from './town-lighting.js'

const app = document.getElementById('townRoot') ?? document
const $ = (id) => app.querySelector('#' + id)
const el = (tag, text, cls = '') => {
  const node = document.createElement(tag)
  node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}
function button(text, fn, cls = '') {
  const b = el('button', text, cls)
  b.onclick = fn
  return b
}
function icon(name) {
  const node = el('i')
  node.dataset.lucide = name
  return node
}
const icons = () => window.lucide?.createIcons()
const same = (a, b) => a && b && a.x === b.x && a.z === b.z
const address = (b) => 'ABCDEFG'[b.x] + (b.z + 1)
const building = (id) => town.buildings.find((b) => b.id === id)
const nameOf = (id) => building(id).name
const scene = createTownScene($('board'), modelFor, choose)
const key = () => 'wbw-town-1-' + town.id
const histories = new Map()
const cache = new Map()
const query = new URLSearchParams(location.search)
const styleKey = 'wbw-town-look'
function preference() {
  let choice = query.get('style')
  try {
    choice ??= localStorage.getItem(styleKey)
  } catch {}
  return Object.hasOwn(looks, choice) ? choice : 'storybook'
}
let style = preference()
let phase = Object.hasOwn(times, query.get('time')) ? query.get('time') : 'day'
for (const [id, name] of Object.entries(times)) {
  const action = button('', () => {
    if (phase === id) return
    phase = id
    render()
  })
  action.title = name + '光照'
  action.setAttribute('aria-label', action.title)
  action.dataset.phase = id
  action.append(icon({ day: 'sun', dusk: 'sunset', night: 'moon-star' }[id]), el('span', name))
  $('daylight').append(action)
}
function activeLook() {
  return preview?.plan.style ?? style
}
function styled(layout = plan) {
  return { ...layout, style }
}
function rememberStyle(next) {
  style = next
  try {
    localStorage.setItem(styleKey, style)
  } catch {}
}
// Keep links to catalogue entries and complete examples reproducible. Custom
// geometry and the player's actual layout stay in JSON and local storage.
function updateAddress(
  region = town.id,
  options = preview?.exhibition ? { style: activeLook(), all: '1' } : { style },
) {
  if (source.offline) return
  const args = new URLSearchParams({ time: phase, ...options })
  if (preview?.example && town.id === region) args.set('sample', preview.example)
  if (args.get('time') === 'day') args.delete('time')
  const url = '?' + args + '#' + region
  if (location.search + location.hash !== url) history.replaceState(null, '', url)
}
function reflectStyle() {
  const current = activeLook()
  for (const b of $('looks').children) b.setAttribute('aria-pressed', String(b.dataset.look === current))
  document.body.dataset.look = current
  document.body.dataset.phase = phase
  for (const btn of $('daylight').querySelectorAll('[data-phase]'))
    btn.setAttribute('aria-pressed', String(btn.dataset.phase === phase))
  updateAddress()
}
const symbols = { storybook: 'book-open', tech: 'cpu', real: 'aperture' }
for (const [id, name] of Object.entries(looks)) {
  const action = button(name, () => {
    if (activeLook() === id) return
    if (preview) preview.plan.style = id
    else rememberStyle(id)
    render()
  })
  action.dataset.look = id
  action.prepend(icon(symbols[id]))
  $('looks').append(action)
}
function tryPlacement(next, part, destination, lighting) {
  phase = lighting ?? phase
  if (town !== destination) setTown(destination)
  rememberStyle(next)
  focus = preview = null
  pick = part
  category = building(part.id).category
  openTab('catalog')
}
function showcase(id, compare = false, play = false, crossing) {
  if ($('playScene')?.getAttribute('aria-pressed') === 'true') setMotion(false)
  const source = preview?.plan ?? plan
  const item = pick ?? preview?.spot ?? source.buildings.find((b) => same(b, focus))
  const first = building(id ?? item?.id) ?? town.buildings.find((b) => b.category === category)
  const data = item?.id === first.id ? item : null
  openStudio({
    town,
    first,
    data,
    look: activeLook(),
    phase,
    compare,
    play,
    crossing,
    download,
    updateAddress,
    use: tryPlacement,
  })
}
$('showcase').onclick = () => showcase()
let town,
  plan,
  focus,
  pick,
  tab = 'catalog',
  category,
  preview,
  controller,
  trace = false,
  pinned = null,
  service = null
function saved(t) {
  town = t
  if (cache.has(t.id)) return cache.get(t.id)
  const starter = { version: 1, theme: t.id, buildings: t.starter }
  try {
    const raw = localStorage.getItem(key())
    return readPlan(raw ?? starter, t.id)
  } catch {
    $('saveState').textContent = '已用示范布局，原存档未覆盖'
    return readPlan(starter)
  }
}
function setTown(t, fullLook) {
  controller?.abort()
  controller = null
  resetAsk()
  plan = saved(t)
  cache.set(t.id, plan)
  if (!histories.has(t.id)) histories.set(t.id, [])
  pinned = null
  focus = pick = preview = null
  trace = false
  service = null
  category = t.buildings[0].category
  document.body.dataset.theme = t.id
  app.querySelector('h1').textContent = t.name
  $('subtitle').textContent = t.subtitle + ' · ' + t.buildings.length + ' 种建筑'
  for (const b of $('themes').children) b.setAttribute('aria-pressed', String(b.dataset.id === t.id))
  $('oasis').hidden = t.id !== 'dune'
  $('streetExample').textContent = {
    river: '丝商会馆',
    dune: '沙海市厅',
    snow: '雪岭锻坊',
    sky: '飞舟栈台',
  }[t.id]
  $('streetExample').title = '使用新构件的地方建筑与联动街区'
  $('motionExample').title = '预览带自定义转轴的地方建筑与街区'
  $('localExample').textContent = {
    river: '挑台茶铺',
    snow: '雪岭食堂',
    dune: '拱廊客舍',
    sky: '云海书阁',
  }[t.id]
  $('code').value = ''
  $('replace').checked = false
  feedback('')
  $('saveState').textContent = '本机保存'
  openTab('catalog', fullLook)
}
function commit(value, remember = true) {
  const next = readPlan(value, town.id)
  if (remember) {
    const stack = histories.get(town.id)
    stack.push(next.style && next.style !== style ? styled() : plan)
    if (stack.length > 32) stack.shift()
  }
  if (next.style) rememberStyle(next.style)
  plan = { version: 1, theme: next.theme, buildings: next.buildings }
  cache.set(town.id, plan)
  try {
    localStorage.setItem(key(), JSON.stringify(plan))
    $('saveState').textContent = '已保存到本机'
  } catch {
    $('saveState').textContent = '仅本页保留'
  }
  pinned = null
  focus = pick = preview = null
  feedback('')
  render()
}
function showDialog(title, ...nodes) {
  $('dialog').querySelector('h2').textContent = title
  $('body').replaceChildren(...nodes)
  $('dialog').showModal()
}
$('close').onclick = () => $('dialog').close()
function options() {
  const action = (name, list) =>
    button(name, () => {
      $('dialog').close()
      commit({ ...plan, buildings: list })
    })
  showDialog(
    town.name,
    el('p', town.description),
    el('p', '每个场景独立保存。替换后可撤销。'),
    button('预览全部 24 座建筑与 21 项联动', () => {
      $('dialog').close()
      exhibit()
    }),
    ...(source.offline
      ? []
      : [
          button('游览陈塘关 · 九湾入海', () => location.assign('/pass')),
          button('水淹陈塘关 · 东海决口', () => location.assign('/flood')),
          button('赤沙议价厅 · 构件展厅', () => location.assign('/hall')),
        ]),
    action('恢复示范聚落', town.starter),
    action('清空地块，自由建造', []),
  )
}
$('options').onclick = options
$('mobileOptions').onclick = options
$('undo').onclick = () => {
  const prev = histories.get(town.id).pop()
  if (prev) commit(prev, false)
}
function leaveLink() {
  if (pinned) {
    pinned = null
    render()
  }
  scene.home()
}
const mapArea = $('board').parentElement
const motor = button('', () => setMotion(motor.getAttribute('aria-pressed') !== 'true'))
motor.id = 'playScene'
motor.append(icon('play'), icon('pause'), el('span', '运转'))
const quality = button('4K', () => {
  const on = quality.getAttribute('aria-pressed') !== 'true'
  quality.setAttribute('aria-pressed', String(on))
  $('captureScene').title = on ? '保存 3840 像素照片 PNG' : '保存 2560 像素照片 PNG'
  $('captureScene').querySelector('span').textContent = on ? '4K' : 'PNG'
})
quality.id = 'photoSize'
quality.title = '导出 4K 照片，长边从 2560 提升到 3840 像素'
quality.setAttribute('aria-label', quality.title)
quality.setAttribute('aria-pressed', 'false')
$('daylight').setAttribute('aria-label', '沙盘光照、动作和摄影')
$('daylight').append(motor, quality)
function setMotion(on) {
  scene.playback(on)
  motor.setAttribute('aria-pressed', String(!!on))
  motor.querySelector('span').textContent = on ? '暂停' : '运转'
  motor.title = motor.disabled
    ? '当前沙盘没有可动机构或行人'
    : on
      ? '暂停建筑和街景'
      : '运转建筑和街景'
  motor.setAttribute('aria-label', motor.title)
}
function expandMap(on) {
  if (!on) setMotion(null)
  mapArea.parentElement.classList.toggle('expanded', on)
  app.querySelector('header').inert = on
  const button = $('expandMap')
  button.setAttribute('aria-pressed', String(on))
  button.title = on ? '退出大图' : '放大沙盘'
  button.setAttribute('aria-label', button.title)
  button.focus({ preventScroll: true })
}
$('expandMap').onclick = () => expandMap(!mapArea.parentElement.classList.contains('expanded'))
document.addEventListener('keydown', (e) => {
  if (
    e.key !== 'Escape' ||
    !mapArea.parentElement.classList.contains('expanded') ||
    document.querySelector('dialog[open]')
  )
    return
  e.preventDefault()
  expandMap(false)
})
$('captureScene').onclick = async () => {
  const photo = $('captureScene')
  const ultra = quality.getAttribute('aria-pressed') === 'true'
  const name = town.id + '-' + activeLook() + '-' + phase + (ultra ? '-scene-4k.png' : '-scene.png')
  photo.disabled = true
  try {
    download(await scene.photograph(ultra), 'image/png', name)
  } catch (e) {
    showDialog('无法保存场景', el('p', e.message))
  } finally {
    photo.disabled = false
  }
}
$('home').onclick = leaveLink
$('plus').onclick = () => scene.zoom(1.22)
$('minus').onclick = () => scene.zoom(1 / 1.22)
$('locate').onclick = () => {
  const grid = el('div', undefined, 'grid')
  for (let z = 0; z < 7; z++)
    for (let x = 0; x < 7; x++) {
      const p = { x, z }
      const existing = plan.buildings.find((b) => same(b, p))
      const b = button(
        address(p),
        () => {
          $('dialog').close()
          choose(x, z)
        },
        existing ? 'primary' : '',
      )
      b.title = existing ? nameOf(existing.id) : '空地'
      grid.append(b)
    }
  showDialog('按坐标选址', el('p', '深色为已有建筑。列 A 至 G，行 1 至 7。'), grid)
}
const themes = ['waves', 'sun', 'mountain-snow', 'cloud']
towns.forEach((t, i) => {
  const b = button(t.name, () => {
    // Comparing districts keeps the full street plan and its preview finish
    // without writing either into the saved game or the style preference.
    setTown(t, preview?.exhibition && activeLook())
  })
  b.dataset.id = t.id
  b.prepend(icon(themes[i]))
  $('themes').append(b)
})
function openTab(next, fullLook) {
  if (pinned) {
    pinned = null
    scene.home()
  }
  if (next !== 'links') service = null
  tab = next
  for (const b of app.querySelectorAll('[data-tab]')) {
    const on = b.dataset.tab === tab
    b.setAttribute('aria-pressed', String(on))
    $(b.dataset.tab).hidden = !on
  }
  $('panel').scrollTop = 0
  if (fullLook) exhibit(fullLook)
  else render()
}
for (const b of app.querySelectorAll('[data-tab]'))
  b.onclick = () => {
    preview = null
    pick = null
    openTab(b.dataset.tab)
  }
$('effects').onclick = () => {
  if (pinned) {
    pinned = null
    scene.home()
    trace = true
  } else trace = !trace
  render()
}
function choose(x, z) {
  pinned = null
  if (preview) {
    const spot = preview.plan.buildings.find((b) => b.x === x && b.z === z)
    if (spot) {
      preview.spot = spot
      render()
    }
    return
  }
  focus = { x, z }
  const prev = plan.buildings.find((b) => same(b, focus))
  if (prev && !pick && tab !== 'ai') {
    category = building(prev.id).category
    openTab('catalog')
  } else render()
}
function stats(result) {
  $('stats').replaceChildren()
  metrics.forEach((k, i) => {
    const div = el('div')
    div.append(icon(['wheat', 'hammer', 'store', 'trees'][i]), el('small', k), el('b', result.total[k]))
    const n = result.bonus[k]
    if (n) div.append(el('em', (n > 0 ? '+' : '') + n))
    div.title = '独立 ' + result.base[k] + '，联动 ' + n + '，合计 ' + result.total[k]
    $('stats').append(div)
  })
  $('effects').querySelector('span').textContent = result.active.length + ' 联动'
  $('effects').classList.toggle('active', trace || !!pinned)
  $('effects').setAttribute('aria-pressed', String(trace || !!pinned))
  $('effects').title = '切换联动连线'
}
function pills(values) {
  const box = el('div', undefined, 'pill')
  for (const [k, v] of Object.entries(values))
    if (v) box.append(el('span', k + ' ' + (v > 0 ? '+' : '') + v, v < 0 ? 'negative' : ''))
  return box
}
const thumbs = new Map()
let studio
function thumbnail(b, cache = true) {
  const look = activeLook()
  const id = look + '-' + b.id
  if (cache && thumbs.has(id)) return thumbs.get(id)
  if (!studio) {
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
    renderer.setSize(272, 229)
    const world = new T.Scene()
    const key = new T.DirectionalLight(0xffefd5, 2.15)
    key.position.set(-3, 7, 4)
    world.add(key, new T.HemisphereLight(0xfffcf4, 0xedd8c8, 1.85))
    const cam = new T.OrthographicCamera(-1.19, 1.19, 1, -1, 0.1, 100)
    studio = { renderer, world, cam, key }
  }
  const { renderer, world, cam } = studio
  if (studio.look !== look) {
    studio.cleanup?.()
    studio.look = look
    studio.cleanup = look === 'storybook' ? null : setEnvironment(renderer, world, look)
    world.environmentIntensity = look === 'tech' ? 0.82 : 0.49
    renderer.toneMapping = look === 'storybook' ? T.NoToneMapping : T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
  }
  const model = modelFor(town.id, { ...b, style: look })
  world.add(model)
  const bounds = new T.Box3().setFromObject(model)
  const center = bounds.getCenter(new T.Vector3())
  cam.position.copy(center).add(new T.Vector3(4, 3.3, 6))
  cam.lookAt(center)
  cam.updateMatrixWorld()
  const size = bounds.applyMatrix4(cam.matrixWorldInverse).getSize(new T.Vector3())
  cam.zoom = 2.04 / Math.max(size.y, size.x / 1.19)
  cam.updateProjectionMatrix()
  renderer.render(world, cam)
  const data = renderer.domElement.toDataURL()
  world.remove(model)
  model.traverse((node) => {
    node.geometry?.dispose()
    node.material?.dispose()
  })
  if (cache) thumbs.set(id, data)
  return data
}
function linkCard(link, result) {
  const active = result.active.find((a) => a.link === link)
  const card = el('div', undefined, 'link' + (active ? '' : ' inactive'))
  card.dataset.service = serviceFor(link.bonus)
  card.classList.toggle('pinned', pinned === link)
  card.style.setProperty('--service', services[card.dataset.service].color)
  const head = el('div', undefined, 'detail')
  head.append(el('h3', link.name), el('small', active ? '已联动' : '未联动'))
  if (active) {
    const inspect = button(
      '看街景',
      () => {
        const fixtures = streetExhibits(active, streetLayout(result.active).sites)
        if (!fixtures.length) return
        openStudio({
          town,
          first: fixtures[0],
          fixtures,
          look: activeLook(),
          phase,
          play: !matchMedia('(prefers-reduced-motion: reduce)').matches,
          download,
          updateAddress: () => {},
        })
      },
      'streetStudy',
    )
    inspect.title = '近看' + link.name + '的联动设施'
    head.append(inspect)
  }
  const detail = el('div', undefined, 'detail')
  detail.append(
    pills(link.bonus),
    button(active ? (pinned === link ? '全景' : '定位') : '试排', () => {
      if (active) {
        if (pinned === link) return leaveLink()
        pinned = link
        trace = false
        render()
      } else {
        try {
          review(arrangeLink(plan, link.name, focus), link.name)
        } catch (e) {
          showDialog('无法试排', el('p', e.message))
        }
      }
    }),
  )
  card.append(head, el('p', link.ids.map(nameOf).join(' + ')), el('p', link.effect), detail)
  return card
}
function catalog(result) {
  const filters = app.querySelector('.filters')
  filters.replaceChildren()
  for (const k of new Set(town.buildings.map((b) => b.category))) {
    filters.append(
      button(
        k,
        () => {
          category = k
          pick = preview = null
          render()
        },
        category === k ? 'primary' : '',
      ),
    )
  }
  $('tiles').replaceChildren()
  const shown = town.buildings.filter((b) => b.category === category)
  const item = plan.buildings.find((b) => same(b, focus))
  const selected = building(pick?.id ?? item?.id)
  for (const b of shown) {
    const node = button(b.name, () => {
      preview = null
      pick = pick?.id === b.id ? null : { id: b.id }
      render()
    })
    const img = el('img')
    img.alt = ''
    img.src = thumbnail(b)
    node.prepend(img)
    node.setAttribute('aria-pressed', String(selected?.id === b.id))
    $('tiles').append(node)
  }
  const info = $('info')
  info.replaceChildren()
  if (!selected || selected.category !== category) {
    info.append(
      el('h2', town.subtitle),
      el('p', town.description),
      el('p', '挑选建筑后点击地块预览。相邻八格内的建筑可以联动，三座可依次相连。'),
    )
    return
  }
  const title = el('div', undefined, 'detail')
  title.append(el('h2', selected.name), pills(selected.base))
  const study = button('三种风格对照', () => showcase(selected.id, true), 'viewCompare')
  study.prepend(icon('columns-3'))
  info.append(title, el('p', selected.effect), study)
  for (const link of town.links.filter((l) => l.ids.includes(selected.id)))
    info.append(linkCard(link, result))
}
function review(value, label, exhibition = false) {
  if (pinned) {
    pinned = null
    scene.home()
  }
  const checked = readPlan(value, town.id)
  const result = evaluateTown(town, checked.buildings)
  const before = evaluateTown(town, plan.buildings)
  focus = pick = null
  const changed = plan.buildings.filter(
    (b) => !checked.buildings.some((c) => same(b, c) && JSON.stringify(b) === JSON.stringify(c)),
  ).length
  preview = {
    exhibition,
    plan: checked,
    spot: checked.buildings.find(
      (b) => !plan.buildings.some((c) => same(b, c) && JSON.stringify(c) === JSON.stringify(b)),
    ),
    label: label + ' · ' + checked.buildings.length + ' 座',
    note: '替换或移除 ' + changed + ' 座 · 联动 ' + before.active.length + ' → ' + result.active.length,
  }
  render()
}
function place() {
  return { ...pick, ...focus }
}
function render() {
  reflectStyle()
  const here = plan.buildings.find((b) => same(b, focus))
  const target = focus && pick ? place() : null
  const shape = target ? { ...building(pick.id), ...target, style: activeLook() } : null
  const base = preview?.plan ?? plan
  const visible = target ? mergePlan(plan, { ...plan, buildings: [target] }) : base
  const result = evaluateTown(town, visible.buildings)
  const featured = result.active.find((entry) => entry.link === pinned)
  if (!featured) pinned = null
  const streets = streetLayout(result.active)
  const subset = result.active.filter(({ link, cells }) => {
    if (pinned) return link === pinned
    if (service && serviceFor(link.bonus) !== service) return false
    return trace || cells.some((p) => same(p, focus) || same(p, preview?.spot))
  })
  const lines = subset.length === result.active.length ? streets.paths : streetLayout(subset).paths
  actions(here, visible, result)
  scene.update(
    town.id,
    placedModels(town, { ...base, style: activeLook() }),
    focus && { ...focus, preview: shape },
    lines,
    activeLook(),
    phase,
    streets.sites,
    featured?.cells,
  )
  const staticBoard = !scene.movable()
  if (motor.disabled !== staticBoard || !motor.hasAttribute('aria-pressed')) {
    motor.disabled = staticBoard
    setMotion(null)
  }
  stats(result)
  $('expandDesign').hidden = !preview?.brief
  $('editParts').hidden = preview ? !preview.patch : !here || !!pick
  $('fitParts').hidden = !preview?.audit
  $('probe').hidden = !preview?.audit?.buildings.some((b) => b.rotors)
  $('single').disabled = !here || !!preview
  if ($('single').disabled) $('single').checked = false
  updateStreetExport()
  $('undo').disabled = !histories.get(town.id).length || !!preview
  $('locate').disabled = !!preview
  if (tab === 'catalog') catalog(result)
  if (tab === 'links') {
    const root = $('links')
    const legend = el('div', undefined, 'serviceLegend')
    for (const [type, { metric, color }] of Object.entries(services)) {
      const btn = button(metric, () => {
        if (pinned) {
          pinned = null
          scene.home()
        }
        service = service === type ? null : type
        trace = !!service
        render()
      })
      btn.setAttribute('aria-pressed', String(service === type))
      btn.style.setProperty('--service', color)
      const n = result.active.filter((e) => serviceFor(e.link.bonus) === type).length
      btn.append(el('span', String(n)))
      btn.title = metric + '类已激活 ' + n + ' 项，点击筛选'
      legend.append(btn)
    }
    root.replaceChildren(
      el('h2', '联动 ' + result.active.length + ' / ' + town.links.length),
      button('预览全部 24 座建筑与 21 项联动', () => exhibit(), 'primary'),
      el('p', '按主要收益筛选。「看街景」可慢放路边设施。「定位」同屏看参与建筑。'),
      legend,
      el('small', '相邻八格可连通，同一种效果只计一次。试排会保留已有建筑。'),
    )
    for (const link of town.links)
      if (!service || serviceFor(link.bonus) === service) root.append(linkCard(link, result))
  }
  icons()
}
function exhibit(look = activeLook()) {
  const full = exhibitionPlan(town, look)
  trace = false
  review(full, '全景预览', true)
}
function actions(here, visible, result) {
  const bar = $('action')
  bar.replaceChildren()
  const describe = (title, note) => {
    const box = el('div')
    box.append(el('b', title))
    if (note) box.append(el('small', note))
    bar.append(box)
  }
  const clear = button('取消', () => {
    if (pinned) {
      pinned = null
      scene.home()
    }
    pick = focus = preview = null
    feedback('')
    render()
  })
  bar.classList.toggle('idle', !preview && !pick && !focus && !pinned)
  if (pinned) {
    const entry = result.active.find((a) => a.link === pinned)
    const values = Object.entries(pinned.bonus)
      .map(([k, n]) => k + (n >= 0 ? '+' : '') + n)
      .join(' · ')
    describe(
      pinned.name + ' · ' + values,
      entry.cells.map((c) => address(c) + ' ' + nameOf(c.id)).join(' + '),
    )
    bar.append(button('返回全景', leaveLink))
    if (preview)
      bar.append(
        clear,
        button('应用图纸', () => commit(preview.plan), 'primary'),
      )
    return
  }
  if (preview) {
    describe(
      preview.label + ' · ' + (preview.spot ? nameOf(preview.spot.id) : looks[activeLook()]),
      preview.note,
    )
    if (preview.spot) bar.append(button('近看', () => scene.inspect(preview.spot)))
    if (preview.spot?.rotors) bar.append(button('看运转', () => showcase(preview.spot.id, false, true)))
    bar.append(
      clear,
      button('应用图纸', () => commit(preview.plan), 'primary'),
    )
  } else if (pick && focus) {
    const before = evaluateTown(town, plan.buildings)
    const delta = metrics
      .map((k) => [k, result.total[k] - before.total[k]])
      .filter(([, v]) => v)
      .map(([k, v]) => k + (v > 0 ? '+' : '') + v)
    describe(address(focus) + ' · ' + nameOf(pick.id), delta.join(' ') || '效果不变')
    bar.append(
      clear,
      button('旋转', () => {
        pick.turn = ((pick.turn ?? 0) + 1) % 4
        render()
      }),
      button(here ? '确认替换' : '确认建造', () => commit(visible), 'primary'),
    )
  } else if (pick) {
    describe(nameOf(pick.id), '点选地块预览位置与收益')
    bar.append(clear)
  } else if (focus) {
    const effects = result.active.filter((e) => e.cells.some((c) => same(c, focus)))
    describe(
      address(focus) + ' · ' + (here ? nameOf(here.id) : '空地'),
      here ? effects.map((a) => a.link.name).join(' · ') || '未产生联动' : '选择建筑或用 AI 建模',
    )
    bar.append(clear)
    if (here)
      bar.append(
        button('近看', () => scene.inspect(focus)),
        ...(here.rotors ? [button('看运转', () => showcase(here.id, false, true))] : []),
        button('旋转', () => {
          pick = { ...here, turn: ((here.turn ?? 0) + 1) % 4 }
          render()
        }),
        button('拆除', () =>
          commit({ ...plan, buildings: plan.buildings.filter((b) => !same(b, focus)) }),
        ),
      )
  } else {
    describe(town.name + ' · ' + plan.buildings.length + ' 座', '点地块选址 · 拖动旋转 · 缩放查看细节')
  }
}
function feedback(message, error = false) {
  $('feedback').textContent = message
  $('feedback').classList.toggle('error', error)
  if (message) $('feedback').scrollIntoView({ block: 'nearest' })
}
function resetAsk() {
  $('ask').textContent = $('provider').value === 'compatible' ? '接口生成' : 'dsh 生成'
  $('provider').disabled = false
}
$('provider').onchange = resetAsk
source
  .provider()
  .then((config) => {
    if (!config) return
    const option = el('option', config.model + ' · ' + config.host)
    option.value = 'compatible'
    $('provider').append(option)
    $('provider').hidden = false
  })
  .catch(() => {})
function goalPrompt() {
  return townPrompt(styled(), $('goal').value, focus)
}
$('copy').onclick = async () => {
  try {
    const text = goalPrompt()
    try {
      await navigator.clipboard.writeText(text)
      feedback('建模指令已复制。粘贴给其他模型，再把返回图纸填入上方。')
    } catch {
      const area = el('textarea')
      area.rows = 10
      area.value = text
      showDialog('复制建模指令', area)
      area.select()
    }
  } catch (e) {
    feedback(e.message, true)
  }
}
function dropPreview() {
  if (preview) {
    preview = null
    render()
  }
  feedback('')
}
$('code').oninput = $('replace').onchange = dropPreview
let exampleRequest = 0
async function loadExample(asset) {
  const token = ++exampleRequest,
    region = town,
    snapshot = plan,
    draft = $('code').value
  const stale = () =>
    exampleRequest !== token ||
    region !== town ||
    plan !== snapshot ||
    draft !== $('code').value ||
    tab !== 'ai'
  try {
    const data = await source.example(asset)
    if (stale()) return
    $('code').value = JSON.stringify(readDraft(data, town.id).source)
    $('replace').checked = false
    $('preview').click()
    if (preview) {
      preview.example = asset.split('-')[0]
      updateAddress()
      return true
    }
  } catch {
    if (!stale()) feedback('示例读取失败。', true)
  }
}
$('designHouse').onclick = () => {
  const defaults = designDefaults(town.id)
  const draft = preview?.brief?.source
  const designs = draft?.buildings.filter((b) => b.design)
  const previous = designs?.find((b) => same(b, focus)) ?? designs?.[0]
  const vacant = Array.from({ length: 49 }, (_, i) => ({ x: i % 7, z: Math.floor(i / 7) })).filter(
    (p) => !plan.buildings.some((b) => same(p, b)),
  )
  const distance = (p) => Math.abs(3 - p.x) + Math.abs(3 - p.z)
  const { x, z } = previous ??
    focus ??
    vacant.sort((a, b) => distance(a) - distance(b))[0] ?? { x: 3, z: 3 }
  const here = plan.buildings.find((b) => b.x === x && b.z === z)
  const id = previous?.id ?? here?.id ?? town.buildings.find((b) => b.form === 'house').id
  const initial = {
    id,
    turn: previous?.turn ?? here?.turn ?? 0,
    design: { ...defaults, ...previous?.design },
  }
  const proposal = (input) => ({
    version: 1,
    theme: town.id,
    style: activeLook(),
    buildings: [{ ...input, x, z }],
  })
  openDesigner({
    town,
    style: activeLook(),
    x,
    z,
    id,
    initial,
    showDialog,
    renderSample(input) {
      const b = readPlan(proposal(input), town.id).buildings[0]
      return { url: thumbnail({ ...building(b.id), ...b }, false), count: b.parts.length }
    },
    apply(input) {
      const data = proposal(input)
      if (previous) {
        const updated = data.buildings[0]
        data.buildings = draft.buildings.map((b) => (b === previous ? updated : b))
      }
      mergePlan(plan, data, !!previous && $('replace').checked)
      $('dialog').close()
      if (!previous) $('replace').checked = false
      $('code').value = JSON.stringify(data)
      $('preview').click()
    },
  })
}
$('editParts').onclick = () => editDraft()
function editDraft(site, index, trial) {
  const draft = preview
  const saved = plan.buildings.find((b) => same(b, focus))
  if (draft ? !draft.patch : !saved) return
  const patch = draft?.patch ?? { version: 1, theme: town.id, buildings: [saved] }
  const source = draft?.brief?.source ?? patch
  const replacing = !!draft && $('replace').checked
  const before = $('code').value
  const base = plan
  const check = (data) => mergePlan(base, data, replacing)
  const active = site ?? patch.buildings.findIndex((b) => same(b, draft?.spot ?? saved))
  openEditor({
    town,
    style: activeLook(),
    phase,
    plan: patch,
    source,
    site: active,
    trial,
    index: index ?? (same(draft?.editing, draft?.spot) ? draft.editing.index : undefined),
    showDialog,
    check,
    apply(data, spot, part) {
      if (plan !== base || preview !== draft || $('code').value !== before)
        throw Error('图纸已变化，请关闭后重新打开。')
      const updated = JSON.stringify({ ...data, style: activeLook() })
      check(updated)
      $('dialog').close()
      $('replace').checked = replacing
      $('code').value = updated
      $('preview').click()
      if (preview) {
        preview.spot = preview.plan.buildings.find((b) => same(b, spot))
        preview.editing = { x: spot.x, z: spot.z, index: part }
        render()
      }
    },
  })
}
$('expandDesign').onclick = () => {
  const brief = preview?.brief
  if (!brief) return
  brief.full = !brief.full
  $('code').value = brief.full ? JSON.stringify(preview.audit) : brief.text
  $('expandDesign').textContent = brief.full ? '还原简写' : '展开构件'
}
$('streetExample').onclick = () => loadExample('street-' + town.id)
$('localExample').onclick = () => loadExample('facade-' + town.id)
$('motionExample').onclick = () => loadExample('motion-' + town.id)
$('oasis').onclick = () => loadExample('oasis')
$('example').onclick = () => {
  dropPreview()
  const free = Array.from({ length: 49 }, (_, i) => ({ x: i % 7, z: Math.floor(i / 7) })).find(
    (p) => !plan.buildings.some((b) => same(p, b)),
  )
  const p = focus ?? free ?? { x: 3, z: 3 }
  $('code').value = JSON.stringify(examplePlan(town, p.x, p.z))
  $('replace').checked = false
  $('preview').click()
}
$('open').onclick = () => $('file').click()
$('file').onchange = async () => {
  const f = $('file').files[0]
  $('file').value = ''
  if (!f) return
  dropPreview()
  if (f.size > 131072) return feedback('文件太大，请使用街区图纸 JSON。', true)
  try {
    $('code').value = await f.text()
    $('preview').click()
  } catch {
    feedback('读取文件失败。', true)
  }
}
$('preview').onclick = () => {
  dropPreview()
  try {
    const { plan: patch, source: input } = readDraft($('code').value, town.id)
    review(mergePlan(plan, patch, $('replace').checked), '图纸预览')
    preview.patch = patch
    const moving = patch.buildings.find((b) => b.rotors)
    const item = moving ?? patch.buildings.find((b) => b.parts)
    if (item) {
      preview.audit = patch
      if (input !== patch) {
        preview.brief = { text: $('code').value, source: input }
        $('expandDesign').textContent = '展开构件'
      }
      preview.spot = preview.plan.buildings.find((b) => same(b, item))
    }
    render()
    const notes = partNotes(patch)
    const parts = patch.buildings.reduce((n, b) => n + (b.parts?.length ?? 0), 0)
    let msg = '校验通过，预览未保存。' + preview.note + '。确认后再应用。'
    if (parts) msg += '\n自定构件 ' + parts + ' 件。'
    const rotors = rotorReport(patch)
    if (rotors.length) {
      msg += '\n自定义转轴 ' + rotors.length + ' 组。点「看运转」检查间隙。'
      for (const r of rotors.slice(0, 4))
        msg +=
          '\n建筑 ' +
          r.building +
          ' · ' +
          r.axis.toUpperCase() +
          ' 轴 ' +
          r.rpm +
          ' rpm · 半径 ' +
          r.radiusCm +
          ' / ' +
          r.limitCm +
          ' 厘米'
    }
    if (notes.length)
      msg +=
        '\n' +
        notes.slice(0, 4).join('\n') +
        (notes.length > 4 ? '\n另有 ' + (notes.length - 4) + ' 条提示。' : '')
    feedback(msg)
  } catch (e) {
    feedback(e.message, true)
  }
}
// Do not start the geometric audit automatically. Large charts can take
// several frames and closing the dialog should interrupt the work.
function showFittings(report, plan, message, landedBuilding) {
  const missing = report.flatMap((b) => b.groups.map((g) => ({ ...g, building: b.building })))
  const count = report.reduce((n, b) => n + b.count, 0)
  const supported = report.reduce((n, b) => n + b.connected, 0)
  message.textContent =
    '检查了 ' +
    report.length +
    ' 座建筑。' +
    supported +
    ' / ' +
    count +
    ' 个构件可沿接触面连到地面。' +
    (missing.length ? '另有 ' + missing.length + ' 组未接上。' : '')
  const root = $('body')
  if (missing.length)
    root.append(
      el(
        'small',
        '点击记录查看最短间隙。试落会把一组构件竖直下移到首次接触处，复检通过后可编辑、撤销。',
      ),
    )
  for (const issue of missing) {
    const building = plan.buildings[issue.building - 1]
    const to = issue.to === 'ground' ? '地面' : issue.to === 'base' ? '原建筑' : '第 ' + issue.to + ' 件'
    const text = address(building) + ' · 第 ' + issue.from + ' 件 → ' + to + ' · ' + issue.gapCm + ' cm'
    const action = button(
      text,
      () => {
        $('dialog').close()
        preview.spot = preview.plan.buildings.find((b) => same(b, building))
        render()
        showcase(building.id, false, false, {
          ...issue,
          component: issue.parts,
          parts: [issue.from, issue.to],
          targetName: to,
          firstSeconds: 0,
        })
      },
      'pairJump',
    )
    action.title =
      '本组构件序号 ' +
      issue.parts.join('、') +
      '。局部坐标（厘米） ' +
      issue.pointsCm.map((p) => p.join(', ')).join(' → ')
    const row = el('div', undefined, 'fitIssue')
    row.append(action)
    if (issue.drop?.cm) {
      const drop = button(
        '试落 ' + issue.drop.cm + ' cm',
        () => {
          try {
            const site = issue.building - 1
            const building = landedBuilding(plan, site, issue, town)
            editDraft(site, issue.drop.from - 1, { building, issue })
          } catch (e) {
            drop.disabled = true
            row.append(el('small', e.message))
          }
        },
        'trialDrop',
      )
      drop.title = '第 ' + issue.parts.join('、') + ' 件一起下移，复检后在编辑器中预览'
      const target =
        issue.drop.to === 'ground'
          ? '地面'
          : issue.drop.to === 'base'
            ? '原建筑'
            : '第 ' + issue.drop.to + ' 件'
      row.append(el('small', '竖直下方 · 第 ' + issue.drop.from + ' 件 → ' + target), drop)
    } else if (issue.drop?.reason) row.append(el('small', issue.drop.reason))
    row.append(
      button('编辑第 ' + issue.from + ' 件', () => editDraft(issue.building - 1, issue.from - 1)),
    )
    root.append(row)
  }
  root.append(
    el(
      'small',
      '容差 0.01 厘米，按原始姿态检查，每个构件视作整体。完全包住的零件、悬置装饰和轴承需人工复核。接触不能证明承重，转动时的间隙请另做运转检查。',
    ),
  )
}
let auditToken = 0
$('probe').onclick = () => audit(true)
$('fitParts').onclick = () => audit(false)
async function audit(motion) {
  const draft = preview
  if (!draft?.audit) return
  const token = ++auditToken
  const plan = { ...draft.audit, style: activeLook() }
  const message = el('p', motion ? '正在比较转动构件的表面…' : '正在查找构件的接触面…')
  message.setAttribute('role', 'status')
  const progress = el('progress')
  const entries = plan.buildings.filter((b) => (motion ? b.rotors : b.parts))
  showDialog((motion ? '运转检查 · ' : '装配检查 · ') + looks[plan.style], message, progress)
  const current = () =>
    token === auditToken && preview === draft && $('dialog').open && message.isConnected && !app.hidden
  try {
    const { motionSweep, assemblyScan, landedBuilding } = await import('./town-clearance.js')
    const report = []
    const steps = motion ? motionSweep(plan, report) : assemblyScan(plan, report, town, { drops: true })
    const total = motion ? 0 : entries.reduce((sum, b) => sum + 2 * b.parts.length, 0)
    let at = performance.now(),
      n = 0
    for (const step of steps) {
      if (!current()) return
      progress.max = motion ? step.samples * entries.length : total
      progress.value = ++n
      if (performance.now() - at >= 12) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        if (!current()) return
        at = performance.now()
      }
    }
    if (!current()) return
    progress.remove()
    if (!motion) return showFittings(report, plan, message, landedBuilding)
    const solid = report.filter((r) => r.type !== 'water')
    const water = report.filter((r) => r.type === 'water')
    message.textContent =
      '每座采样 127 个时刻。' +
      (solid.length ? '发现 ' + solid.length + ' 对表面相交。' : '未发现实体表面穿插。') +
      (water.length ? '另有 ' + water.length + ' 对构件接触水面。' : '')
    const root = $('body')
    if (report.length)
      root.append(
        el(
          'small',
          '选择记录可定位第一次检测到的时刻。红色与青色标出两个构件。轴承接合或桨板入水可能符合设计。',
        ),
      )
    for (const issue of [...solid, ...water]) {
      const target = plan.buildings[issue.building - 1]
      const txt =
        address(target) +
        ' · ' +
        issue.parts.join(' / ') +
        ' · ' +
        (issue.type === 'water' ? '入水' : issue.type === 'continuous' ? '持续相交' : '间歇相交') +
        ' · ' +
        issue.firstSeconds +
        ' 秒'
      root.append(
        button(
          txt,
          () => {
            $('dialog').close()
            preview.spot = preview.plan.buildings.find((b) => same(b, target))
            render()
            showcase(target.id, false, false, issue)
          },
          'pairJump',
        ),
      )
    }
    root.append(
      el(
        'small',
        '仅比较自定义构件在不同转轴间、转动与固定件间的表面。采样之间、完全包裹、共面和默认建筑未检查。',
      ),
    )
  } catch (e) {
    if (current()) {
      progress.remove()
      message.textContent = e.message
    }
  }
}
$('ask').onclick = async () => {
  if (controller) {
    controller.abort()
    return
  }
  const stop = new AbortController()
  const origin = plan
  const originalStyle = style
  const query = $('goal').value
  const cell = focus
  const code = $('code').value
  try {
    goalPrompt()
    dropPreview()
    controller = stop
    $('ask').textContent = '取消生成'
    $('provider').disabled = true
    feedback('模型正在设计…')
    // Only the occupied sites and their catalogue IDs are needed by the model.
    const layout = { ...styled(), buildings: plan.buildings.map(({ id, x, z }) => ({ id, x, z })) }
    const data = await source.generate(
      { goal: query, plan: layout, focus: cell, provider: $('provider').value },
      stop.signal,
    )
    if (controller !== stop) return
    if (
      plan !== origin ||
      style !== originalStyle ||
      query !== $('goal').value ||
      focus !== cell ||
      code !== $('code').value ||
      tab !== 'ai'
    )
      throw Error('设计条件已变化，已放弃旧方案。')
    $('code').value = JSON.stringify(readDraft(data, town.id).source)
    $('replace').checked = false
    $('preview').click()
  } catch (e) {
    if (!stop.signal.aborted || controller === stop)
      feedback(stop.signal.aborted ? '已取消生成。' : e.message, true)
  } finally {
    if (controller === stop) {
      controller = null
      resetAsk()
    }
  }
}
function download(data, type, name) {
  const a = el('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function updateStreetExport() {
  $('withStreets').disabled = $('single').checked
  if ($('single').checked) $('withStreets').checked = false
}
$('single').onchange = updateStreetExport
function selection() {
  const item = plan.buildings.find((b) => same(b, focus))
  return $('single').checked && item ? { ...styled(), buildings: [item] } : styled()
}
$('json').onclick = () =>
  download(JSON.stringify(selection()), 'application/json', town.id + '-' + style + '.json')
$('glb').onclick = async () => {
  if (!plan.buildings.length) return feedback('请先建造或应用图纸。', true)
  $('glb').disabled = true
  const name = town.id + '-' + style
  try {
    const animated = $('animated').checked
    const layout = selection()
    const addStreets = $('withStreets').checked && !$('single').checked
    const streets = addStreets ? streetLayout(evaluateTown(town, layout.buildings).active).sites : []
    if (addStreets && !streets.length)
      return feedback('已保存的图纸没有联动街景。请应用带联动的图纸，或取消勾选附带街景。', true)
    download(
      await exportGLB(town, layout, { animated, streets }),
      'model/gltf-binary',
      name + (addStreets ? '-streets' : '') + '.glb',
    )
  } catch (e) {
    feedback('导出失败。' + e.message, true)
  } finally {
    $('glb').disabled = false
  }
}
// Isolated component preview. Reuse the existing thumbnail renderer, but
// never cache a player's free-form edits in the catalogue.
$('partsLibrary').onclick = () => {
  const root = el('div', undefined, 'partReference')
  const selection = el('select')
  selection.id = 'partKind'
  selection.setAttribute('aria-label', '构件类型')
  for (const key of shapes) selection.add(new Option(partCatalog[key][0] + ' · ' + key, key))
  const material = el('select')
  material.id = 'partFinish'
  material.setAttribute('aria-label', '构件材质')
  for (const key of finishes) material.add(new Option(materialNames[key] + ' · ' + key, key))
  const paint = el('input')
  paint.type = 'color'
  paint.setAttribute('aria-label', '构件颜色')
  paint.id = 'partPaint'
  const photo = el('img')
  photo.id = 'partDemo'
  const note = el(
    'small',
    '单件居中展示，尺寸以厘米计。X、Z 是中心位置，Y 是底高。转角为正时，正面从 +Z 转向 +X。',
  )
  const controls = el('div', undefined, 'partSettings')
  const fields = {}
  for (const [key, label, min, max] of [
    ['w', '宽', 1, 260],
    ['h', '高', 1, 450],
    ['d', '深', 1, 260],
    ['x', '中心 X', -130, 130],
    ['y', '底高 Y', 0, 449],
    ['z', '中心 Z', -130, 130],
    ['yaw', '转角 °', -360, 360],
  ]) {
    const field = el('label', label)
    const n = el('input')
    n.type = 'number'
    n.id = 'part-' + key
    n.min = min
    n.max = max
    n.step = '1'
    field.append(n)
    fields[key] = n
    controls.append(field)
  }
  const row = el('textarea')
  row.id = 'partRow'
  row.readOnly = true
  row.setAttribute('aria-label', '构件数组')
  row.rows = 2
  const status = el('small')
  status.setAttribute('role', 'status')
  const copy = button(
    '复制构件',
    async () => {
      try {
        await navigator.clipboard.writeText(row.value)
        status.textContent = '已复制。请粘贴到建筑的 parts 数组中。'
      } catch {
        row.focus()
        row.select()
        status.textContent = '已选中构件，请手动复制。'
      }
    },
    'primary',
  )
  const menu = el('div', undefined, 'partMenu')
  menu.append(selection, material, paint)
  controls.append(button('重置', () => reset()))
  root.append(menu, photo, note, controls, row, status, copy)
  function previewPart() {
    const shape = selection.value
    const part = [
      shape,
      paint.value,
      ...['x', 'y', 'z', 'w', 'h', 'd'].map((key) => fields[key].valueAsNumber),
      material.value,
      fields.yaw.valueAsNumber,
    ]
    try {
      readPlan({
        version: 1,
        theme: town.id,
        buildings: [{ id: town.buildings[0].id, x: 3, z: 3, parts: [part] }],
      })
      const centered = [shape, paint.value, 0, 0, 0, ...part.slice(5)]
      const key = JSON.stringify(centered)
      if (photo.dataset.key !== key) {
        photo.src = thumbnail({ id: 'part', name: shape, replace: true, parts: [centered] }, false)
        photo.dataset.key = key
      }
      photo.alt = partCatalog[shape][0] + ' · ' + looks[activeLook()]
      photo.style.opacity = ''
      copy.disabled = false
      status.textContent = partGuides[shape]
      row.value = JSON.stringify(part)
    } catch (e) {
      copy.disabled = true
      photo.style.opacity = '.38'
      row.value = ''
      status.textContent = e.message
    }
  }
  function reset() {
    const [, color, x, y, z, w, h, d, m, yaw] = partExample(selection.value)
    paint.value = color
    material.value = m
    for (const [k, v] of Object.entries({ x, y, z, w, h, d, yaw })) fields[k].value = v
    previewPart()
  }
  selection.onchange = reset
  paint.oninput = material.onchange = controls.oninput = previewPart
  reset()
  showDialog('构件图册 · ' + looks[activeLook()], root)
}

// The offline gallery mounts the same board lazily. Return visits keep its
// camera, undo stack and pending draft while looking through the catalogue.
export function openBoard(region, look, mode, part, lighting) {
  if (part) return tryPlacement(look, part, region, lighting)
  if (town !== region) {
    style = look
    setTown(region)
    scene.home()
  } else if (activeLook() !== look) {
    if (preview) preview.plan.style = look
    else style = look
    render()
  }
  if (mode === 'ai') openTab('ai')
}
export function boardSelection() {
  return { town, style: activeLook() }
}
if (source.offline) {
  $('ask').hidden = $('onlineHelp').hidden = true
  $('modelNotice').textContent = '离线使用。把模型返回的 JSON 粘贴到下方，或从本机打开文件。'
} else {
  setTown(towns.find((t) => t.id === location.hash.slice(1)) ?? towns[0])

  const deepLink = town.buildings.find((b) => b.form === query.get('model'))
  const sample = query.get('sample')
  if (['street', 'motion', 'facade'].includes(sample) || (sample === 'oasis' && town.id === 'dune')) {
    openTab('ai')
    loadExample(sample === 'oasis' ? 'oasis' : sample + '-' + town.id).then((ok) => {
      if (!ok) return
      if (sample === 'motion' && query.get('play') === '1')
        showcase(preview.spot.id, query.has('compare'), true)
      else if (deepLink) showcase(deepLink.id, query.has('compare'))
      else if (preview?.spot) scene.inspect(preview.spot)
    })
  } else if (deepLink) showcase(deepLink.id, query.has('compare'))
  else if (query.get('all') === '1') {
    exhibit()
    if (query.get('animate') === '1') {
      expandMap(true)
      if (!motor.disabled && !matchMedia('(prefers-reduced-motion: reduce)').matches) setMotion(true)
    }
  }
}
