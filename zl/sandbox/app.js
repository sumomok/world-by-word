import { requestMode, localInquiry, stopRequest } from './intent.js'
import { showTimeline } from './timeline-view.js'
import { openSaves } from './saves.js'
import { chooseSite, localSitePlan, siteIntent } from './site-order.js'
import { pickSite } from './site-picker.js'
import { boardAction, mentionsBoards, localBoardPlan } from './board-order.js'
import { gateState } from './gate.js'
import { manageBoards } from './sluice.js'
import { loadOptions } from './load-options.js'
import { loadPanel } from './load-test.js'
import { openBench } from './workshop.js'
import { openLibrary } from './library.js'
import { applyAction, simulate, timeline } from './planner.js'
import {
  prefs,
  actionName,
  initPanel,
  expand,
  clearPanel,
  showPlan,
  showSteps,
  progress,
  controls,
} from './assistant.js'
import { crossing, stationTitle } from './river.js'
import {
  validateStation,
  relocate,
  design,
  initial,
  passage,
  names,
  skills,
  parse,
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
  if (saved) {
    const old = JSON.parse(saved)
    state = { ...old, w: validateStation(old.w) }
  }
} catch {}
function preferences(kind) {
  return state.pending?.[kind] || state.w[kind].plan || {}
}
const dialog = document.querySelector('dialog')
let reference = null,
  requesting = null,
  preview = null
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
  save()
}
function save() {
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
function runLocal(goal, info) {
  cancel()
  const w = state.w
  const snapshot = {
    goal,
    steps: info.steps,
    revision: w.revision,
    protect: info.recipe.protect,
    remaining: 0,
    local: true,
  }
  preview = snapshot
  showPlan(goal, '预演通过', '按当前河宽重算材料，按现场进度继续施工。')
  showSteps(info.steps, w, info.world)
  launch(snapshot)
}
$('workshop').onclick = () => {
  if (job || preview || requesting || !$('survey').hidden) return
  openBench(modal, state.w, scene, prefs.protect, (info) => runLocal('按试搭方案建桥', info))
}
$('drawings').onclick = () => {
  if (job || preview || requesting || !$('survey').hidden) return
  const w = state.w
  openLibrary({
    modal,
    world: w,
    protect: prefs.protect,
    adapt: (fit) => beginSurvey({}, fit),
    run: (item, info) => runLocal('按图复建 · ' + item.name, info),
  })
}
function canSave() {
  return (!job || job.paused) && !preview && !requesting && $('survey').hidden
}
$('saves').onclick = () => {
  if (!canSave()) return
  const original = state.w
  let saved
  try {
    saved = localStorage.getItem(storageKey)
  } catch {
    return modal('存档不可用', '无法访问浏览器存储，当前现场未改变。')
  }
  openSaves(modal, state, (next) => {
    if (original !== state.w || !canSave() || localStorage.getItem(storageKey) !== saved)
      throw new Error('当前进度已变化，请重新检查存档。')
    // Persist the return point together with the restored valley before switching the view.
    localStorage.setItem(storageKey, JSON.stringify(next))
    cancel()
    state = next
    $('command').value = ''
    scene?.home()
    refresh()
    report('已恢复河谷', locationNote(state.w) + ' 可从存档中回到上次切换前。')
  })
}
$('history').onclick = () =>
  modal('执行记录', state.history.join('\n\n') || '还没有操作。选择左侧技能或输入指令开始。')
$('help').onclick = () =>
  modal(
    '河谷沙盘 · 单人模式',
    '拖动旋转视角，滚轮缩放，右键拖动平移。触屏可双指缩放和平移。\n\n点击工地切换目标。技能会自动补齐前置步骤。施工时可暂停、逐步执行或停止，已完成的步骤会保留。\n\n指令示例\n「帮我到河对岸，不要砍树」\n「建一座能过马车、能通船的桥」\n「修水门」「开闸」「关闸」\n\nDSH 模式可跨工地规划，右侧设置可选择先预览、自动执行或护林。左侧技能和快捷按钮直接使用本地规则。通行载荷、水位和资源均为游戏参数。进度保存在本机浏览器。',
  )
function stopTimer() {
  clearTimeout(timer)
  job = null
  document.querySelectorAll('.grid .active').forEach((b) => b.classList.remove('active'))
}
function cancel() {
  endSurvey()
  scene?.cue(null)
  requesting?.abort()
  requesting = null
  preview = null
  stopTimer()
  clearPanel()
  $('report').hidden = true
}
$('reset').onclick = () =>
  modal(
    '重置河谷？',
    '两处工程、库存、执行记录和临时回退点将重置。命名存档、图纸和已学技能保留。',
    '确认重置',
    () => {
      cancel()
      state = { w: initial(), kind: 'bridge', history: [] }
      try {
        localStorage.removeItem(storageKey)
      } catch {}
      $('report').hidden = true
      scene.home()
      refresh()
    },
  )
function report(label, msg) {
  $('report').hidden = false
  $('headline').textContent = label
  $('message').textContent = msg
  $('alternatives').hidden = true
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
function endSurvey() {
  if ($('survey').hidden) return
  $('survey').hidden = true
  $('location').oninput = null
  scene?.survey(null)
  refresh()
}
function canSurvey() {
  const bridge = state.w.bridge
  return !bridge.dug && !bridge.stock && !bridge.delivered && !bridge.placed
}
function beginSurvey(options = preferences('bridge'), fit) {
  if (job || requesting || preview || !canSurvey()) return
  cancel()
  const bar = $('location')
  $('survey').hidden = false
  $('report').hidden = true
  if (mobile()) {
    collapse(true)
    expand(false)
  }
  const filters = {
    cart: !!options.cart,
    boat: !!options.boat,
    protect: !!options.protect,
    bench: !!options.components,
  }
  let selected
  $('compareSites').textContent = fit?.command ? '返回试算' : fit ? '调整改搭' : '比较桥址'
  $('compareSites').onclick = fit
    ? () => {
        endSurvey()
        fit.back(bar.valueAsNumber)
      }
    : () => pickSite(modal, state.w, prefs.protect, filters, (row) => measure(row.station, row))
  function measure(i, choice) {
    if (i === null) {
      $('surveyHint').textContent = '请点河道内的青色测线，或拖动滑块。'
      return
    }
    if (fit) choice = fit.find(i)
    selected = choice
    $('useSite').disabled = !!fit && !choice.parts
    $('useSite').textContent =
      fit && !choice.parts
        ? '无法改搭'
        : !selected
          ? '选定桥址'
          : selected.parts
            ? '选址并试搭'
            : '选址并制图'
    const candidate = relocate(state.w, i)
    bar.value = i
    const row = crossing(i)
    $('surveyName').textContent = stationTitle(i)
    $('surveyHint').textContent =
      (fit
        ? choice.parts
          ? '改搭承重 ' + choice.recipe.load + ' kg，换址将重新选配部件。'
          : choice.reasons.join('，') + '。'
        : '点击河面测线或拖动滑块选址。') +
      (i !== state.w.station && state.w.bridge.plan ? '换址将清除原桥图。' : '')
    const cost = design('bridge', candidate.bridge, {})
    $('measure').textContent =
      '跨度 ' +
      row.width +
      ' 米 · 两岸绕行 ' +
      row.detour +
      ' 米\n' +
      (choice
        ? title('bridge', choice.recipe) +
          ' · ' +
          choice.recipe.wood +
          ' 木 · ' +
          choice.recipe.stone +
          ' 石' +
          (choice.recipe.components?.pierAt
            ? ' · 墩距左岸 ' + choice.recipe.components.pierAt + ' 米'
            : '') +
          (choice.cut ? ' · 伐 ' + choice.cut + ' 木' : ' · 免伐')
        : '人行桥需 ' + cost.wood + ' 木，通船高桥需 ' + (cost.wood + 2) + ' 木')
    scene?.update(candidate)
    scene?.cue('survey-site', 'bridge')
  }
  scene?.survey(measure)
  bar.oninput = () => measure(bar.valueAsNumber)
  measure(fit?.station ?? state.w.station)
  $('useSite').onclick = () => {
    const i = bar.valueAsNumber
    const changed = i !== state.w.station
    if (changed && state.pending) delete state.pending.bridge
    state.w = relocate(state.w, i)
    state.kind = 'bridge'
    endSurvey()
    if (selected?.parts) {
      if (changed) remember('选择桥址', stationTitle(i))
      else save()
      openBench(modal, state.w, scene, true, (info) => runLocal('按试搭方案建桥', info), {
        preset: selected.parts,
        testMass: fit?.load ?? (selected.parts.pierAt ? (filters.cart ? 1200 : 80) : undefined),
        limits: fit?.limits ?? (selected.parts.pierAt ? { boat: filters.boat } : undefined),
      })
    } else if (selected) start('bridge', 'plan-construction', selected.recipe)
    else start('bridge', 'analyze-terrain')
  }
}
$('endSurvey').onclick = endSurvey
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !dialog.open) endSurvey()
})
function shortcuts() {
  $('saves').disabled = !canSave()
  $('workshop').disabled = $('drawings').disabled = !!(job || preview || requesting)
  $('shortcuts').replaceChildren()
  if (!job && !requesting && !preview) {
    const { w, kind } = state
    if (canSurvey()) button('map-pin', '勘测桥址', () => beginSurvey())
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
            ' 米' +
            (w.bridge.plan.components ? ' · 航道 ' + w.bridge.plan.channel + ' 米' : '') +
            (w.bridge.plan.components?.pierAt
              ? ' · 墩距左岸 ' + w.bridge.plan.components.pierAt + ' 米'
              : '') +
            '\n试着让不同的行人、车辆和船只经过河谷。',
        )
        function tryRoute(mode, label, kg) {
          const probe = passage(w, mode, kg)
          dialog.close()
          remember(label, probe.message)
          report(probe.ok ? label : '无法通行', probe.message)
          scene?.cue('test-' + mode, 'bridge', kg)
        }
        const updateLoad = loadPanel($('content'), (kg) => tryRoute('load', '试载过桥', kg))
        updateLoad.update(w.bridge.plan)
        for (const [mode, label] of [
          ['walk', '行人过桥'],
          ['cart', '货车过桥'],
          ['boat', '小船逆流而上'],
        ]) {
          const btn = document.createElement('button')
          btn.textContent = label
          btn.onclick = () => tryRoute(mode, label)
          $('confirm').append(btn)
        }
      })
    if (!w.gate.verified)
      button('waves', w.gate.plan ? '继续修闸' : '建造水门', () =>
        start('gate', 'build-water-gate', preferences('gate')),
      )
    else {
      if (gateState(w).count)
        button('waves', w.opened ? '关闭水门' : '开闸放水', () => operate(!w.opened))
      button('layers-3', '调节闸板', () =>
        manageBoards(w, modal, (next, msg) => {
          if (state.w !== w || job || preview || requesting)
            return report('水门', '现场已变化，请重新调节。')
          cancel()
          state.kind = 'gate'
          state.w = next
          remember('调节闸板', msg)
          report('水门 · ' + gateState(next).count + ' 块闸板', msg)
          refresh()
          scene?.cue('adjust-boards', 'gate')
        }),
      )
    }
    if (w[kind].plan)
      button('hammer', '拆除' + names[kind], () => {
        modal('拆除' + names[kind] + '？', '清空这处工地，木料和石料全部回收。', '确认拆除', () => {
          cancel()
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
  if (reference?.world !== w) reference = null
  $('wood').textContent = w.forest
  $('old').textContent = w.salvage
  $('stone').textContent = w.stone
  for (const [k, el] of Object.entries(labels)) {
    el.classList.toggle('active', kind === k)
    el.querySelector('span').textContent = w[k].built
      ? k === 'bridge'
        ? title(k, w.bridge.plan)
        : '水门 · ' + gateState(w).label + ' ' + gateState(w).count + '/6'
      : k === 'bridge'
        ? '桥址 · ' + w.bridge.width + ' 米'
        : '水门工地'
  }
  scene?.update(w)
  updateExamples()
  shortcuts()
}
function select(kind) {
  if (job || preview || requesting) return
  state.kind = kind
  refresh()
  const s = state.w[kind]
  report(
    names[kind] + '工地',
    s.verified
      ? kind === 'gate'
        ? '已验收，现有 ' + gateState(state.w).count + ' 块闸板。可以抽出木料造桥，也能补回旧木。'
        : '已验收。可体验设施，或拆除回收后尝试新方案。'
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
  cancel()
  try {
    if (!state.w.gate.verified) throw new Error('请先建造并验收水门')
    if (!gateState(state.w).count) throw new Error('目前是空槽，河水畅通。请先插入闸板再升降。')
    if (state.w.opened !== open) state.w = toggle(state.w)
    state.kind = 'gate'
    const msg = open ? '闸板升起，上游水位回落。' : '闸板落下，上游水位升高。'
    remember('调节水门', msg)
    report('调节水门', msg)
    refresh()
    scene?.cue(open ? 'open-gate' : 'close-gate', 'gate')
  } catch (e) {
    report('水门', e.message)
  }
}
function finishPanel() {
  clearPanel()
  if (mobile()) expand(false)
}
function stop() {
  cancel()
  finishPanel()
  report('已停止', '已保留完成的步骤，没有继续施工。')
  refresh()
}
function edit(goal) {
  cancel()
  finishPanel()
  refresh()
  $('command').value = goal
  $('command').focus()
}
function handleChange(key) {
  if (key === 'protect') reference = null
  const active = job || preview || requesting
  cancel()
  if (active) report('设置已更改', '当前任务已停止，已完成的步骤保留。')
  refresh()
}
function openAlternatives(options) {
  if (!canSurvey() || job || requesting || preview) return
  beginSurvey(options)
  $('compareSites').click()
}
function siteActions(goal, protect) {
  if (!canSurvey() || !/桥|过河|对岸|马车|通船|行船/.test(goal)) return []
  try {
    const intent = parse(goal, 'bridge', preferences('bridge'))
    if (intent.kind !== 'bridge' || !intent.options) return []
    const options = { ...intent.options, protect: !!(protect || intent.options.protect) }
    return [['比较桥址', () => openAlternatives(options)]]
  } catch {
    return []
  }
}
function planError(goal, msg) {
  showPlan(goal, '没有执行新操作', msg, [
    ['重试', () => ask(goal)],
    ['修改目标', () => edit(goal)],
    ...siteActions(goal, prefs.protect),
    ['关闭', finishPanel],
  ])
  if (mobile()) $('agentActions').scrollIntoView({ block: 'nearest' })
}
function locationNote(world) {
  const row = crossing(world.station)
  return (
    stationTitle(row.station) +
    ' · 跨度 ' +
    row.width +
    ' 米 · 两岸绕行 ' +
    row.detour +
    ' 米。' +
    (state.w.station !== row.station && state.w.bridge.plan ? '换址会清除原桥图。' : '') +
    (world.bridge.plan?.boat && gateState(world).closed ? '上游水门关闭，仍需开闸才能试航。' : '')
  )
}
function previewScene(plan) {
  if (preview !== plan || job || requesting || dialog.open) return
  if (!scene) return modal('三维预演不可用', '请开启 WebGL 2 后重试。')
  let frames
  try {
    frames = timeline(state.w, plan, prefs.protect)
  } catch (error) {
    return modal('无法预演', error.message)
  }
  // A reset can produce the same revision number. Keep the actual starting world
  // as the identity, and never attach the comparison to state or the model prompt.
  const current = { frames, goal: plan.goal, world: state.w, readOnly: !!plan.readOnly }
  const pinned =
    reference?.goal === plan.goal && JSON.stringify(reference.frames) === JSON.stringify(frames)
  showTimeline(modal, scene, current, pinned ? current : reference, (value) => {
    reference = value
  })
}
function offerSitePlan(goal, steps, after, protect, summary, local) {
  const snapshot = { goal, steps, revision: state.w.revision, protect, remaining: 0, local }
  preview = snapshot
  showPlan(goal, '确认桥址与步骤', locationNote(after) + '\n' + summary, [
    ['确认执行', () => launch(snapshot)],
    ['三维预演', () => previewScene(snapshot)],
    ['修改', () => edit(goal)],
    ['取消', stop],
  ])
  showSteps(steps, state.w, after)
  shortcuts()
  if (mobile()) $('agentActions').scrollIntoView({ block: 'nearest' })
}
// Cross-site transfers always stop here, including when automatic building is on.
function offerBoardPlan(goal, steps, after, protect, local) {
  const snapshot = { goal, steps, revision: state.w.revision, protect, remaining: 0, local }
  const before = gateState(state.w),
    next = gateState(after)
  const delta = before.count - next.count
  const flow = next.closed
    ? '闸板落下，水门阻挡航船。'
    : next.count
      ? '闸板升起，水门可通船。'
      : '闸槽清空，不再拦水。'
  const msg =
    (steps.some((s) => s.id === chooseSite) ? locationNote(after) + '\n' : '') +
    '闸板 ' +
    before.count +
    ' → ' +
    next.count +
    ' 块，' +
    (delta >= 0 ? '回收 ' : '补入 ') +
    Math.abs(delta) +
    ' 份旧木。' +
    flow +
    '\n全部步骤完成后，旧木余 ' +
    after.salvage +
    ' 份，林木余 ' +
    after.forest +
    ' 份。停止时已执行的步骤会保留。'
  preview = snapshot
  showPlan(goal, '调节闸板前请确认', msg, [
    ['确认执行', () => launch(snapshot)],
    ['三维预演', () => previewScene(snapshot)],
    ['修改', () => edit(goal)],
    ['取消', stop],
  ])
  showSteps(steps, state.w, after)
  shortcuts()
  if (mobile()) $('agentActions').scrollIntoView({ block: 'nearest' })
}
function showInquiry(goal, summary, steps, world, protect) {
  const actions = []
  if (steps.length) {
    const snapshot = { goal, steps, protect, revision: state.w.revision, readOnly: true }
    preview = snapshot
    actions.push(['三维预演', () => previewScene(snapshot)])
  }
  actions.push(
    ['修改', () => edit(goal)],
    [
      '关闭',
      () => {
        cancel()
        finishPanel()
        refresh()
      },
    ],
  )
  showPlan(goal, steps.length ? '只读试算 · 不会施工' : '现场答复 · 未执行', summary, actions)
  if (steps.length) showSteps(steps, state.w, world)
  shortcuts()
  if (mobile()) $('agentActions').scrollIntoView({ block: 'nearest' })
}
async function ask(goal, feedback = '', limit = 2) {
  cancel()
  const controller = new AbortController()
  requesting = controller
  const context = {
    goal,
    kind: state.kind,
    world: state.w,
    protect: prefs.protect,
    history: state.history.slice(0, 6),
    dialog: (state.dialog || []).slice(-3),
    feedback,
  }
  showPlan(
    goal,
    feedback ? '现场有变化，重新规划中' : '正在规划',
    '读取河谷现状，组合可用技能…',
    [['取消', stop]],
    true,
  )
  shortcuts()
  const waitNote = setTimeout(() => {
    if (requesting === controller)
      $('summary').textContent = '模型还在响应，超时或预演失败最多再试一次。可取消并使用本地技能。'
  }, 8500)
  try {
    const res = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-WBW': 'valley' },
      body: JSON.stringify(context),
      signal: controller.signal,
    })
    const data = await res.json()
    if (requesting !== controller) return
    if (!res.ok) throw new Error(data.error || '服务暂不可用')
    if (state.w.revision !== data.revision) throw new Error('河谷已经改变，请重新规划。')
    const { world, steps } = simulate(state.w, data.plan, { goal, protect: data.protect })
    const summary = data.plan.summary
    state.dialog = [...(state.dialog || []), { user: goal, reply: summary }].slice(-3)
    save()
    requesting = null
    if (requestMode(goal) !== 'act') return showInquiry(goal, summary, steps, world, data.protect)
    if (!steps.length) {
      showPlan(goal, data.plan.actions.length ? '无需重复施工' : '助手答复', summary, [
        [
          '继续提问',
          () => {
            $('command').focus()
          },
        ],
        ...siteActions(goal, data.protect),
        ['完成', finishPanel],
      ])
      shortcuts()
      return
    }
    if (steps.some((s) => s.id === boardAction))
      return offerBoardPlan(goal, steps, world, data.protect, false)
    if (steps.some((s) => s.id === chooseSite))
      return offerSitePlan(goal, steps, world, data.protect, summary, false)
    const snapshot = {
      goal,
      steps,
      summary,
      revision: data.revision,
      protect: data.protect,
      remaining: limit - data.attempts,
    }
    offerPlan(snapshot, world, data.attempts > 1 ? '重新规划通过' : '预演通过')
  } catch (e) {
    if (requesting !== controller) return
    requesting = null
    planError(goal, e instanceof TypeError ? '无法连接本机规划服务，请检查是否已启动。' : e.message)
    shortcuts()
  } finally {
    clearTimeout(waitNote)
  }
}
function offerPlan(snapshot, world, phase) {
  const { goal, steps, summary } = snapshot
  preview = snapshot
  showPlan(goal, phase, summary, [
    ['执行方案', () => launch(snapshot)],
    ['三维预演', () => previewScene(snapshot)],
    ['修改', () => edit(goal)],
    ['取消', stop],
  ])
  showSteps(steps, state.w, world)
  if (prefs.auto) return launch(snapshot)
  shortcuts()
  if (mobile()) $('agentActions').scrollIntoView({ block: 'nearest' })
}
function offerLocal(goal, request) {
  cancel()
  const { kind, id, open, options = {} } = request
  const protect = prefs.protect || !!options.protect
  const action =
    open === undefined
      ? { kind, id, options: { cart: !!options.cart, boat: !!options.boat, protect } }
      : { kind, id: open ? 'open-gate' : 'close-gate' }
  const summary = '本地规则 · ' + names[kind] + ' · ' + actionName(action.id)
  const { steps, world } = simulate(state.w, { summary, actions: [action] }, { goal, protect })
  if (!steps.length) {
    report('已完成', '这一步已经完成，材料不会重复扣除。')
    return refresh()
  }
  offerPlan(
    { goal, steps, summary, revision: state.w.revision, protect, remaining: 0, local: true },
    world,
    '本地预演通过',
  )
}
function launch(plan) {
  if (preview !== plan || plan.readOnly) return
  preview = null
  if (plan.revision !== state.w.revision) {
    planError(plan.goal, '现场已变化，需要重新规划。')
    shortcuts()
    return
  }
  controls([])
  if (mobile()) expand(false)
  job = { ...plan, done: 0, total: plan.steps.length, paused: false }
  advance()
}
function advance() {
  clearTimeout(timer)
  if (!job) return
  const task = job,
    step = task.steps[task.done],
    { kind, id } = step
  const label = actionName(id)
  let outcome
  try {
    if (task.revision !== state.w.revision) throw new Error('当前世界版本已变化')
    outcome = applyAction(state.w, step)
    if ((task.protect || prefs.protect) && outcome.world.forest < state.w.forest)
      throw new Error('护林锁禁止采伐。')
  } catch (e) {
    stopTimer()
    if (task.goal && task.remaining > 0) {
      ask(task.goal, '执行 ' + id + ' 时失败。' + e.message, task.remaining)
      return
    }
    if (task.goal && !task.local) planError(task.goal, e.message)
    else if (task.local) finishPanel()
    report('需要调整', e.message)
    if (kind === 'bridge' && id === 'plan-construction' && canSurvey()) {
      $('alternatives').hidden = false
      $('alternatives').onclick = () => openAlternatives(step.options)
    }
    remember(label, e.message)
    refresh()
    return
  }
  state.kind = kind
  state.w = outcome.world
  task.revision = state.w.revision
  if ((id === 'plan-construction' || id === chooseSite) && state.pending) delete state.pending[kind]
  task.done++
  remember(names[kind] + ' / ' + label, outcome.result)
  const done = task.done === task.total
  if (task.goal) {
    progress(
      task.done,
      done
        ? '已完成 · ' + task.done + ' 步'
        : task.paused
          ? '已暂停'
          : '正在执行 · ' + task.done + ' / ' + task.total,
    )
    if (done)
      controls([['完成', finishPanel], ...(task.local ? [] : [['调整目标', () => edit(task.goal)]])])
  }
  if (done) stopTimer()
  else {
    for (const sk of skills) $(sk.id).classList.toggle('active', sk.id === id)
    const delay = id.startsWith('test-')
      ? 7700
      : id === 'plan-construction'
        ? 1700
        : id === 'transport-material'
          ? 1450
          : 940
    if (!task.paused) timer = setTimeout(advance, delay)
  }
  report(label, outcome.result)
  refresh()
  scene?.cue(id, kind)
}
function start(kind, id, options = {}) {
  cancel()
  state.kind = kind
  const flags = {
    cart: !!options.cart,
    boat: !!options.boat,
    protect: !!options.protect || prefs.protect,
  }
  const plan = state.w[kind].plan
  if (kind === 'bridge' && plan?.components) {
    if ((flags.cart && !plan.cart) || (flags.boat && !plan.boat)) {
      report('需要调整', '现有部件桥不支持该条件。请先手动回收并在实验台调整。')
      return
    }
    flags.components = plan.components
    flags.cart = plan.cart
    flags.boat = plan.boat
    flags.protect = flags.protect || plan.protect
  }
  if (state.w[kind].placed) flags.protect = state.w[kind].plan.protect
  const ids = sequence(state.w, kind, id, flags)
  if (!state.w[kind].placed && ids.includes('plan-construction')) {
    state.pending ??= {}
    state.pending[kind] = options
  }
  if (!ids.length) {
    report('已完成', '这一步已经完成，材料不会重复扣除。')
    refresh()
    return
  }
  job = {
    revision: state.w.revision,
    steps: ids.map((id) => ({ kind, id, options: flags })),
    done: 0,
    total: ids.length,
    paused: false,
  }
  advance()
}
$('stop').onclick = stop
$('pause').onclick = () => {
  if (!job) return
  job.paused = !job.paused
  if (job.paused) {
    clearTimeout(timer)
    $('pause').textContent = '继续'
    $('saves').disabled = !canSave()
    if (job.goal) progress(job.done, '已暂停')
  } else advance()
}
$('next').onclick = () => {
  if (job) {
    job.paused = true
    advance()
  }
}
function offerLoad(goal, result) {
  const w = state.w
  const buttons = []
  if (requestMode(goal) === 'act') {
    const trial = result.survey?.find(w.station).parts
    if (result.canPlan)
      buttons.push([
        trial?.pierAt ? '试搭推荐墩位' : '组合部件',
        () => {
          if (state.w !== w || job || requesting || preview) return
          finishPanel()
          openBench(modal, w, scene, true, (info) => runLocal('按试搭方案建桥', info), {
            testMass: result.kg,
            ...(trial?.pierAt ? { preset: trial, limits: result.survey.limits } : { goalText: goal }),
          })
        },
      ])
    if (result.survey)
      buttons.push([
        '预览桥址与部件',
        () => {
          if (state.w !== w || job || requesting || preview) return
          beginSurvey({}, { ...result.survey, command: true, back: () => offerLoad(goal, result) })
        },
      ])
  }
  buttons.push(['修改目标', () => edit(goal)], ['关闭', finishPanel])
  showPlan(goal, '本地试载 · 未施工', result.summary, buttons)
  if (mobile()) $('agentActions').scrollIntoView({ block: 'nearest' })
}
document.querySelector('form').onsubmit = (e) => {
  e.preventDefault()
  const input = $('command'),
    text = input.value.trim()
  if (!text) return input.focus()
  if (mobile()) collapse(true)
  if (/^(?:请|先)?暂停(?:一下|施工|任务)?[！!。]?$/.test(text)) {
    input.value = ''
    input.blur()
    if (job) {
      if (!job.paused) $('pause').click()
    } else if (requesting || preview) stop()
    else report('未在施工', '当前没有需要暂停的任务。')
    return
  }
  if (stopRequest(text)) {
    input.value = ''
    input.blur()
    return stop()
  }
  try {
    const result = loadOptions(state.w, text)
    if (result) {
      cancel()
      input.value = ''
      input.blur()
      refresh()
      return offerLoad(text, result)
    }
  } catch (e) {
    cancel()
    refresh()
    showPlan(text, '试载条件待确认', e.message, [
      ['修改目标', () => edit(text)],
      ['关闭', finishPanel],
    ])
    return
  }
  if (prefs.ai) {
    input.value = ''
    input.blur()
    ask(text)
    return
  }
  try {
    if (requestMode(text) !== 'act') {
      cancel()
      const plan = localInquiry(state.w, text, state.kind, {
        bridge: preferences('bridge'),
        gate: preferences('gate'),
      })
      const { world, steps } = simulate(state.w, plan, { goal: text, protect: prefs.protect })
      input.value = ''
      input.blur()
      showInquiry(text, plan.summary, steps, world, prefs.protect)
      return
    }
    if (mentionsBoards(text)) {
      cancel()
      const plan = localBoardPlan(state.w, text, prefs.protect)
      const { steps, world } = simulate(state.w, plan, { goal: text, protect: prefs.protect })
      input.value = ''
      input.blur()
      offerBoardPlan(text, steps, world, prefs.protect, true)
      return
    }
    if (siteIntent(text).mentioned) {
      cancel()
      const plan = localSitePlan(state.w, text, prefs.protect)
      const { steps, world } = simulate(state.w, plan, { goal: text, protect: prefs.protect })
      input.value = ''
      input.blur()
      if (!steps.length) {
        report('当前桥址', locationNote(world) + ' 无需重复执行。')
        refresh()
        return
      }
      offerSitePlan(text, steps, world, prefs.protect, plan.summary, true)
      return
    }
    const kind = parse(text, state.kind).kind
    const q = parse(text, kind, preferences(kind))
    if (!prefs.auto && !['observe-world', 'analyze-terrain', 'survey-resources'].includes(q.id))
      offerLocal(text, q)
    else if (q.open !== undefined) {
      cancel()
      operate(q.open)
      shortcuts()
    } else start(q.kind, q.id, q.options)
    input.value = ''
  } catch (e) {
    if (job) {
      clearTimeout(timer)
      job.paused = true
    }
    shortcuts()
    report('指令提示', e.message)
  }
}
const updateExamples = initPanel({ mobile, settings: modal, change: handleChange, world: () => state.w })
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
