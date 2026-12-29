// DOM-only planner presentation. Model and player strings always use textContent.
import { skills, names } from './engine.js'
const $ = (id) => document.getElementById(id)
const key = 'wbw-planning-v2'
export const prefs = { ai: true, auto: true, protect: false }
try {
  const stored = JSON.parse(localStorage.getItem(key))
  for (const k of Object.keys(prefs)) if (typeof stored?.[k] === 'boolean') prefs[k] = stored[k]
} catch {}
const examples = [
  ['leaf', '不砍树，帮我到对岸', '村民想步行到河对面，河边的树一棵也别砍。帮我把路接上，再走一遍。'],
  [
    'sailboat',
    '让商队过河，渔船也能走',
    '让满载货物的马车能过河，也别挡住河里的小船。施工后试一下通航。',
  ],
  ['waves', '修好水门，再试航', '先在上游修一道水门，再给下游架一座能通船的桥，最后派一艘船试航。'],
]
const labels = Object.fromEntries(skills.map((s) => [s.id, s.name]))
Object.assign(labels, {
  'adjust-boards': '调节闸板',
  'select-bridge-site': '选择桥址',
  'open-gate': '打开水门',
  'close-gate': '关闭水门',
  'test-cart': '货车过桥',
  'test-boat': '小船试航',
  'test-walk': '行人过桥',
})
export const actionName = (id) => labels[id]
export function expand(on) {
  $('agentBody').hidden = !on
  $('showAgent').setAttribute('aria-expanded', on)
}
function element(tag, text, parent) {
  const node = document.createElement(tag)
  node.textContent = text
  parent.append(node)
  return node
}
function fill(goal) {
  $('command').value = goal
  $('command').focus()
}
export function controls(list) {
  $('agentActions').replaceChildren()
  for (const [label, fn] of list) element('button', label, $('agentActions')).onclick = fn
}
export function clearPanel() {
  $('examples').hidden = false
  $('answer').hidden = true
  $('answer').classList.remove('loading')
  $('itinerary').replaceChildren()
  controls([])
}
export function showPlan(goal, phase, message, actions = [], busy = false) {
  $('examples').hidden = true
  $('answer').hidden = false
  $('answer').classList.toggle('loading', busy)
  $('goal').textContent = goal
  $('phase').textContent = phase
  $('summary').textContent = message
  $('summary').scrollTop = 0
  $('cost').textContent = ''
  $('itinerary').replaceChildren()
  $('assistant').scrollTop = 0
  controls(actions)
  expand(true)
}
export function showSteps(steps, before, after) {
  const diff = [
    ['旧木', before.salvage - after.salvage],
    ['采伐', before.forest - after.forest],
    ['石料', before.stone - after.stone],
  ]
  const costs = diff
    .filter(([, n]) => n !== 0)
    .map(([s, n]) => s + (n > 0 ? ' ' : ' 回收 ') + Math.abs(n))
  $('cost').textContent =
    '预演 ' +
    steps.length +
    ' 步 · ' +
    (steps.some((s) => s.id === 'adjust-boards') ? '净用量 ' : '') +
    (costs.join('  /  ') || '无需新增材料')
  for (const [i, st] of steps.entries()) {
    const li = element('li', '', $('itinerary'))
    li.title = st.result
    element('b', i + 1, li)
    li.append(st.id === 'adjust-boards' ? '保留 ' + st.options.boards + ' 块闸板' : actionName(st.id))
    element('span', st.id.startsWith('test-') ? '试验' : names[st.kind], li)
  }
}
export function progress(n, phase) {
  $('phase').textContent = phase
  const list = $('itinerary')
  for (const [i, li] of Array.from(list.children).entries()) {
    li.className = i < n ? 'done' : i === n ? 'live' : ''
    li.firstChild.textContent = i < n ? '✓' : i + 1
  }
  const current = list.children[n]
  if (current) list.scrollTop = current.offsetTop - list.firstChild.offsetTop - list.clientHeight * 0.42
}
export function initPanel({ mobile, settings, change, world }) {
  let transfer = false
  let available = true,
    model = 'dsh'
  function redraw() {
    $('mode').querySelector('span').textContent = prefs.ai ? 'DSH' : '本地'
    $('mode').title = prefs.ai ? '当前使用 dsh，点击切换本地规则' : '当前使用本地规则，点击切换 dsh'
    $('modelName').textContent = !prefs.ai ? '本地规则' : !available ? '未检测到 dsh' : model
    $('modeText').textContent =
      (prefs.protect ? '护林 · ' : '') +
      (prefs.ai ? (prefs.auto ? '自动执行' : '先预览') : prefs.auto ? '离线' : '离线 · 先预览')
    $('statusDot').classList.toggle('on', available && prefs.ai)
    $('command').placeholder = prefs.ai
      ? '告诉助手你的目标，或补充新的要求…'
      : '本地指令，如「帮我建一座桥」'
    $('suggestions').replaceChildren()
    const choices = prefs.ai
      ? examples
      : [
          ['construction', '修一座木桥', '建造人行桥'],
          ['waves', '建造水门', '修水门'],
          ['trees', '只用旧木建桥', '不要砍树，建一座桥'],
        ]
    const transferExample = ['layers-3', '抽闸板，用旧木搭桥', '把水门闸板全部抽出，不砍树搭一座人行桥']
    for (const [icon, title, input] of transfer ? [transferExample, ...choices.slice(0, 2)] : choices) {
      const btn = element('button', '', $('suggestions'))
      btn.innerHTML =
        '<i data-lucide="' + icon + '"></i>' + title + '<i data-lucide="arrow-up-left"></i>'
      btn.onclick = () => {
        fill(input)
        if (mobile()) expand(false)
      }
    }
    lucide.createIcons()
  }
  function set(k, v) {
    change(k, v)
    prefs[k] = v
    try {
      localStorage.setItem(key, JSON.stringify(prefs))
    } catch {}
    redraw()
  }
  $('showAgent').onclick = () => expand($('agentBody').hidden)
  $('mode').onclick = () => set('ai', !prefs.ai)
  $('config').onclick = () => {
    settings('规划设置', '')
    for (const [k, label] of [
      ['ai', '使用 dsh 模型规划'],
      ['auto', '预演通过后自动执行'],
      ['protect', '护林锁 · 禁止采伐'],
    ]) {
      const l = element('label', label, $('content'))
      l.className = 'settings'
      const input = element('input', '', l)
      input.type = 'checkbox'
      input.checked = prefs[k]
      input.onchange = () => set(k, input.checked)
    }
    element(
      'p',
      '取消自动执行后，本地施工指令也会先预览。换址或抽插闸板的方案始终需要手动确认。DSH 模式会发送目标、工地和库存、最近 6 条操作与 3 轮对话给 DeepSeek。每个目标最多请求两次模型，使用本机凭据和额度。点击技能库和场景快捷按钮无需模型。更改设置会停止当前任务。',
      $('content'),
    ).className = 'note'
  }
  expand(!mobile())
  redraw()
  fetch('/api/status')
    .then((r) => r.json())
    .then((data) => {
      available = data.available
      model = 'dsh · ' + (data.model === 'deepseek-v4-pro' ? 'DeepSeek V4 Pro' : 'DeepSeek Flash')
      redraw()
    })
    .catch(() => {
      available = false
      redraw()
    })

  return () => {
    const w = world()
    const show =
      w.gate.verified &&
      w.gate.boards > 0 &&
      !w.bridge.plan &&
      w.salvage + w.gate.boards >= w.bridge.width
    if (transfer !== show) {
      transfer = show
      redraw()
    }
  }
}
