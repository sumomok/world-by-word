import {
  initial,
  passage,
  names,
  skills,
  parse,
  execute,
  sequence,
  dismantle,
  toggle,
  title,
} from './engine.js'
import { createScene } from './scene.js'
const $ = (id) => document.getElementById(id)
const icon = (name) => '<i data-lucide="' + name + '"></i>'
const storageKey = 'wbw-valley-v1'
let state = { w: initial(), kind: 'bridge', history: [] }
try {
  const saved = localStorage.getItem(storageKey)
  if (saved) state = JSON.parse(saved)
} catch {}
function preferences(kind) {
  return state.pending?.[kind] || state.w[kind].plan || {}
}
const dialog = document.querySelector('dialog')
let job = null,
  timer = null,
  scene
const labels = { bridge: $('bridge'), gate: $('gate') }
const icons = [
  'scan-eye',
  'mountain-snow',
  'scan-search',
  'map',
  'axe',
  'package-open',
  'shovel',
  'boxes',
  'link',
  'construction',
  'waves',
  'clipboard-check',
]
const mobile = () => matchMedia('(max-width:810px)').matches
function collapse(hide) {
  $('groups').hidden = hide
  $('collapse').setAttribute('aria-expanded', !hide)
}
$('collapse').onclick = () => collapse(!$('groups').hidden)
collapse(mobile())
matchMedia('(max-width:810px)').addEventListener('change', () => collapse(mobile()))
for (const [i, label] of ['感知与规划', '资源与施工', '建造与验收'].entries()) {
  const h = document.createElement('h3')
  h.textContent = label
  const grid = document.createElement('div')
  grid.className = 'grid'
  for (let n = i * 4; n < i * 4 + 4; n++) {
    const { name, id, hint } = skills[n],
      btn = document.createElement('button')
    btn.id = id
    btn.title = hint
    btn.innerHTML = icon(icons[n]) + name
    btn.onclick = () => {
      if (mobile()) collapse(true)
      const k = n === 9 ? 'bridge' : n === 10 ? 'gate' : state.kind
      start(k, id, preferences(k))
    }
    grid.append(btn)
  }
  $('groups').append(h, grid)
}
function remember(label, msg) {
  state.history.unshift(label + ' · ' + msg)
  state.history.length = Math.min(36, state.history.length)
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
  } catch {
    $('history').title = '存储不可用，仅在本页保存'
  }
}
function modal(label, body, accept, action) {
  $('dialogTitle').textContent = label
  $('content').textContent = body
  $('confirm').replaceChildren()
  if (action) {
    const btn = document.createElement('button')
    btn.textContent = accept
    btn.onclick = () => {
      dialog.close()
      action()
    }
    $('confirm').append(btn)
  }
  dialog.showModal()
}
$('close').onclick = () => dialog.close()
$('history').onclick = () =>
  modal('执行记录', state.history.join('\n\n') || '还没有操作。选择左侧技能或输入指令开始。')
$('help').onclick = () =>
  modal(
    '河谷沙盘 · 单人模式',
    '拖动旋转视角，滚轮缩放，右键拖动平移。触屏可双指缩放和平移。\n\n点击工地切换目标。技能会自动补齐前置步骤。施工时可暂停、逐步执行或停止，已完成的步骤会保留。\n\n指令示例\n「帮我到河对岸，不要砍树」\n「建一座能过马车、能通船的桥」\n「修水门」「开闸」「关闸」\n\n初版采用关键词匹配与固定规则。通行载荷、水位和资源均为游戏参数。进度保存在本机浏览器。',
  )
function cancel() {
  clearTimeout(timer)
  job = null
  document.querySelectorAll('.grid .active').forEach((b) => b.classList.remove('active'))
}
$('reset').onclick = () =>
  modal('重置河谷？', '两处工程、库存和本地执行记录将恢复到初始状态。', '确认重置', () => {
    cancel()
    state = { w: initial(), kind: 'bridge', history: [] }
    try {
      localStorage.removeItem(storageKey)
    } catch {}
    $('report').hidden = true
    scene.home()
    refresh()
  })
function report(label, msg) {
  $('report').hidden = false
  $('headline').textContent = label
  $('message').textContent = msg
  $('step').hidden = $('track').hidden = $('playback').hidden = !job
  $('dismiss').hidden = !!job
  if (job) {
    $('step').textContent = job.done + ' / ' + job.total
    $('track').firstElementChild.style.width = (100 * job.done) / job.total + '%'
    $('pause').textContent = job.paused ? '继续' : '暂停'
  }
}
$('dismiss').onclick = () => ($('report').hidden = true)
function button(sym, label, action) {
  const b = document.createElement('button')
  b.innerHTML = icon(sym) + label
  b.onclick = action
  $('shortcuts').append(b)
}
function shortcuts() {
  $('shortcuts').replaceChildren()
  if (!job) {
    const { w, kind } = state
    if (!w.bridge.verified)
      button('construction', w.bridge.plan ? '继续造桥' : '建一座木桥', () =>
        start('bridge', 'build-bridge', preferences('bridge')),
      )
    else
      button('footprints', '通行试验', () => {
        modal(
          '通行试验',
          '桥梁载荷 ' +
            w.bridge.plan.load +
            ' kg · 净空 ' +
            w.bridge.plan.clearance +
            ' 米\n试着让不同的行人、车辆和船只经过河谷。',
        )
        for (const [mode, label] of [
          ['walk', '行人过桥'],
          ['cart', '货车过桥'],
          ['boat', '小船逆流而上'],
        ]) {
          const btn = document.createElement('button')
          btn.textContent = label
          btn.onclick = () => {
            dialog.close()
            const probe = passage(w, mode)
            remember(label, probe.message)
            report(probe.ok ? label : '无法通行', probe.message)
            if (probe.ok) scene.cross(mode)
          }
          $('confirm').append(btn)
        }
      })
    if (!w.gate.verified)
      button('waves', w.gate.plan ? '继续修闸' : '建造水门', () =>
        start('gate', 'build-water-gate', preferences('gate')),
      )
    else button('waves', w.opened ? '关闭水门' : '开闸放水', () => operate(!w.opened))
    if (w[kind].plan)
      button('hammer', '拆除' + names[kind], () => {
        modal('拆除' + names[kind] + '？', '清空这处工地，木料和石料全部回收。', '确认拆除', () => {
          state.w = dismantle(state.w, kind)
          if (state.pending) delete state.pending[kind]
          remember('拆除' + names[kind], '已回收材料')
          report('回收完成', '已清理工地，可按新要求重新规划。')
          refresh()
        })
      })
    else button('scan-search', '调查资源', () => start(kind, 'survey-resources'))
  }
  lucide.createIcons()
}
function refresh() {
  const { w, kind } = state
  $('wood').textContent = w.forest
  $('old').textContent = w.salvage
  $('stone').textContent = w.stone
  for (const [k, el] of Object.entries(labels)) {
    el.classList.toggle('active', kind === k)
    el.querySelector('span').textContent = w[k].built
      ? k === 'bridge'
        ? title(k, w.bridge.plan)
        : w.opened
          ? '水门 · 放水'
          : '水门 · 蓄水'
      : k === 'bridge'
        ? '桥梁工地'
        : '水门工地'
  }
  scene?.update(w)
  shortcuts()
}
function select(kind) {
  if (job) return
  state.kind = kind
  refresh()
  const s = state.w[kind]
  report(
    names[kind] + '工地',
    s.verified
      ? '已验收。可体验设施，或拆除回收后尝试新方案。'
      : s.plan
        ? '需要 ' +
          s.plan.wood +
          ' 份木料、' +
          s.plan.stone +
          ' 份石料。已运到 ' +
          s.delivered +
          ' 份木料。'
        : kind === 'bridge'
          ? '试试「造一座能过马车的高桥」，或点击技能库逐步施工。'
          : '试试「建造水门」，验收后可以开闸、关闸。',
  )
}
function operate(open) {
  if (job) return
  try {
    if (!state.w.gate.verified) throw new Error('请先建造并验收水门')
    if (state.w.opened !== open) state.w = toggle(state.w)
    state.kind = 'gate'
    const msg = open ? '闸板升起，上游水位回落。' : '闸板落下，上游水位升高。'
    remember('调节水门', msg)
    report('调节水门', msg)
    refresh()
  } catch (e) {
    report('水门', e.message)
  }
}
function advance() {
  clearTimeout(timer)
  if (!job) return
  const { kind, options, steps } = job,
    id = steps.shift()
  const label = skills.find((a) => a.id === id).name
  try {
    const { world, result } = execute(state.w, { kind, id, options })
    state.w = world
    if (id === 'plan-construction' && state.pending) delete state.pending[kind]
    job.done++
    remember(names[kind] + ' / ' + label, result)
    if (!steps.length) cancel()
    else {
      for (const sk of skills) $(sk.id).classList.toggle('active', sk.id === id)
      if (!job.paused) timer = setTimeout(advance, 1050)
    }
    report(label, result)
  } catch (e) {
    cancel()
    remember(label, e.message)
    report('需要调整', e.message)
  }
  refresh()
}
function start(kind, id, options = {}) {
  cancel()
  state.kind = kind
  const steps = sequence(state.w, kind, id, options)
  if (!state.w[kind].placed && steps.includes('plan-construction')) {
    state.pending ??= {}
    state.pending[kind] = options
  }
  if (!steps.length) {
    report('已完成', '这一步已经完成，材料不会重复扣除。')
    refresh()
    return
  }
  job = { kind, options, steps, done: 0, total: steps.length, paused: false }
  advance()
}
$('stop').onclick = () => {
  cancel()
  report('已停止', '施工进度已保留。')
  refresh()
}
$('pause').onclick = () => {
  if (!job) return
  job.paused = !job.paused
  if (job.paused) {
    clearTimeout(timer)
    $('pause').textContent = '继续'
  } else advance()
}
$('next').onclick = () => {
  if (job) {
    job.paused = true
    advance()
  }
}
document.querySelector('form').onsubmit = (e) => {
  e.preventDefault()
  const input = $('command')
  if (!input.value.trim()) return input.focus()
  try {
    const kind = parse(input.value, state.kind).kind
    const q = parse(input.value, kind, preferences(kind))
    if (q.open !== undefined) {
      if (job) cancel()
      operate(q.open)
      shortcuts()
    } else start(q.kind, q.id, q.options)
    input.value = ''
  } catch (e) {
    if (job) {
      clearTimeout(timer)
      job.paused = true
    }
    report('指令提示', e.message)
  }
}
$('home').onclick = () => scene.home()
$('plus').onclick = () => scene.zoom(0.8)
$('minus').onclick = () => scene.zoom(1.25)
try {
  scene = createScene($('valley'), labels, select)
} catch (e) {
  console.error(e)
  modal('三维场景启动失败', '请使用支持 WebGL 2 的浏览器并开启硬件加速，再刷新页面。')
}
refresh()
