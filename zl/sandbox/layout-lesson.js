import { layoutAdvisor } from './layout-advisor.js'
import { layoutRequest } from './layout-advice.js'
import { layoutGoals, previewLayoutSkill } from './layout-skills.js'
import { planLayout } from './layout-planner.js'
import { layoutHistory } from './layout-records.js'

const zones = { boards: '石槽', deck: '两岸', pile: '木料堆' }
const components = { beam: '梁', pier: '墩', raised: '垫高' }
function instructions({ sequence, record }) {
  const state = { ...record.parts }
  const lines = []
  let second = 0
  for (const action of sequence) {
    if (action === 'tick') {
      second++
      continue
    }
    let name
    if (Object.hasOwn(components, action)) {
      state[action] = !state[action]
      name = (state[action] ? '安装' : '拆下') + components[action]
    } else
      name = action
        .split('>')
        .map((key) => zones[key])
        .join(' → ')
    const prev = lines.at(-1)
    if (prev?.second === second && prev.name === name) prev.count++
    else lines.push({ second, name, count: 1 })
  }
  const summary = lines
    .slice(0, 8)
    .map(
      ({ second, name, count }) =>
        (second === 0 ? '开始' : second + ' 秒后') + ' · ' + name + (count > 1 ? ' × ' + count : ''),
    )
  if (lines.length > 8) summary.push('另有 ' + (lines.length - 8) + ' 组动作')
  summary.push('共 ' + second + ' 秒')
  return summary.join('\n')
}
function effects({ a, b }) {
  const describe = (name, key, unit, more, less) => {
    const delta = b[key] - a[key]
    return name + (delta === 0 ? '不变' : (delta > 0 ? more : less) + ' ' + Math.abs(delta) + unit)
  }
  return [
    describe('峰值', 'peak', ' L', '升高', '降低'),
    describe('行人通行', 'walking', ' 秒', '延长', '缩短'),
    describe('货车通行', 'driving', ' 秒', '延长', '缩短'),
    describe('部件调整', 'moves', ' 次', '增加', '减少'),
  ].join(' · ')
}

export function layoutLesson(parent, site, parts, leaky, pause, check, restore) {
  const root = document.createElement('details')
  root.className = 'layoutLesson'
  root.innerHTML = `
 <summary>从这组试摆学习操作次序</summary>
 <div class="drawings draftBody">
  <div class="lessonOptions">
   <label>想改善什么<select aria-label="试摆学习目标"></select></label>
   <label>复验时的外水<select aria-label="技能复验水情"><option value="recorded">沿用记录的涨退水</option><option value="steady">不额外涨退水</option></select></label>
  </div>
  <div class="lessonFinding" role="status"></div>
  <div class="lessonTiming" hidden>
    <label>再加一个条件<select aria-label="调时条件"></select></label>
    <label hidden><span></span><input type="number" min="0" step="1" inputmode="numeric"/></label>
    <div class="timingSummary" role="status"></div>
    <label hidden>可以试用的时机<select aria-label="选择操作时机"></select></label>
  </div>
  <div class="lessonPlan" hidden>
    <div class="lessonSteps"></div>
    <div><b>在本次起点与另一种次序相比</b><p></p><small>只学习部件操作和时机。涨退水由试验环境提供。试用会替换当前试摆和撤回历史，技能放在可编辑的 B 组。</small></div>
  </div>
  <button class="primary" data-try-layout>试用这套次序</button>
 </div>`
  parent.append(root)
  const [goal, weather] = root.querySelectorAll('select')
  for (const [key, label] of Object.entries(layoutGoals)) goal.add(new Option(label, key))
  const finding = root.querySelector('.lessonFinding'),
    plan = root.querySelector('.lessonPlan'),
    action = root.querySelector('button')
  const timing = root.querySelector('.lessonTiming')
  const [metric, choice] = timing.querySelectorAll('select')
  const limit = timing.querySelector('input'),
    summary = timing.querySelector('.timingSummary')
  const labels = { walking: '行人通行至少', driving: '货车通行至少', peak: '内水峰值不超过' }
  function resetBound() {
    metric.replaceChildren(new Option('保持原时机', ''))
    const keys = goal.value === 'peak' ? ['walking', 'driving'] : ['peak']
    for (const key of keys) metric.add(new Option(labels[key], key))
  }
  resetBound()
  let current
  function compute() {
    return previewLayoutSkill(current, goal.value, site, parts, leaky, weather.value)
  }
  function settings() {
    return {
      goal: goal.value,
      weather: weather.value,
      metric: metric.value,
      limit: limit.valueAsNumber,
    }
  }
  const advisor = layoutAdvisor(
    root,
    choice,
    action,
    check,
    (preference) => layoutRequest(current, site, parts, leaky, settings(), preference),
    showChoice,
  )
  function search() {
    return planLayout(current, site, parts, leaky, settings())
  }
  function display(learned, target, shift = null) {
    plan.querySelector('.lessonSteps').textContent = instructions(learned)
    plan.querySelector('p').textContent = effects(target)
    action.textContent = shift ? '试用调整后的次序' : '试用这套次序'
    plan.hidden = false
  }
  function selection(index, result = search()) {
    const entry = result.options[index]
    if (!entry) throw new Error('请选择符合条件的时机。')
    const { shift, right, row } = entry
    const sequence = right.filter((step) => step !== 'rise' && step !== 'fall')
    return {
      learned: { ...result.learned, sequence },
      target: { a: result.control, b: row },
      plan: { left: result.left, right },
      shift,
    }
  }
  function describe({ shift, row }) {
    const timing = shift ? shift.from + ' 秒 → ' + shift.to + ' 秒' : '原时机'
    const traffic =
      goal.value === 'driving' || metric.value === 'driving'
        ? '货车 ' + row.driving
        : '行人 ' + row.walking
    return timing + ' · ' + row.peak + ' L · ' + traffic + ' 秒'
  }
  function adjust() {
    advisor.offer(false)
    pause()
    choice.parentElement.hidden = true
    limit.parentElement.hidden = !metric.value
    summary.textContent = ''
    summary.classList.remove('drawingWarning')
    if (!metric.value) return
    action.disabled = plan.hidden = true
    action.textContent = '试用这套次序'
    try {
      const result = search()
      const { options, tried, reason, blocked } = result
      summary.textContent =
        '每次只移动同一秒的一批动作。另试了 ' +
        tried +
        ' 种时机' +
        (blocked ? '，其中 ' + blocked + ' 种越界' : '') +
        '。' +
        reason
      if (reason) {
        summary.classList.add('drawingWarning')
        return
      }
      choice.replaceChildren(...options.map((entry, index) => new Option(describe(entry), index)))
      choice.parentElement.hidden = false
      advisor.offer(options.length >= 2 && current.a.length <= 256 && current.b.length <= 256)
      const { learned, target, shift } = selection(0, result)
      display(learned, target, shift)
      action.disabled = false
    } catch (e) {
      summary.textContent = e.message
      summary.classList.add('drawingWarning')
    }
  }
  function paint() {
    if (!root.open || root.hidden) return
    pause()
    advisor.offer(false)
    action.disabled = plan.hidden = timing.hidden = true
    action.textContent = '试用这套次序'
    finding.classList.add('drawingWarning')
    try {
      const { learned, target, reason } = compute()
      const unit = learned.goal === 'peak' ? ' L' : ' 秒'
      const label = learned.winner.toUpperCase()
      finding.textContent =
        '原试摆 ' +
        label +
        ' 组' +
        (learned.goal === 'peak' ? '峰值低 ' : '通行多 ') +
        learned.improvement +
        unit +
        '。' +
        (reason || '原时机复验通过。')
      finding.classList.toggle('drawingWarning', !!reason)
      display(learned, target)
      if (reason) return
      action.disabled = timing.hidden = false
      adjust()
    } catch (e) {
      finding.textContent = e.message
    }
  }
  metric.onchange = () => {
    if (metric.value) {
      const peak = metric.value === 'peak'
      limit.parentElement.querySelector('span').textContent = peak ? '峰值上限（升）' : '最少通行（秒）'
      const {
        target: { b },
      } = compute()
      limit.max = peak ? 3000 : b.seconds
      limit.value = b[metric.value]
    }
    paint()
  }
  limit.oninput = adjust
  choice.onchange = () => {
    advisor.stop()
    showChoice()
  }
  function showChoice() {
    pause()
    if (choice.selectedIndex < 0) {
      plan.hidden = action.disabled = true
      return
    }
    try {
      const { learned, target, shift } = selection(choice.selectedIndex)
      display(learned, target, shift)
      action.disabled = false
    } catch (e) {
      action.disabled = plan.hidden = true
      summary.textContent = e.message
    }
  }
  action.onclick = () => {
    try {
      check()
      const {
        learned,
        plan: pair,
        reason,
        shift,
      } = metric.value ? selection(choice.selectedIndex) : compute()
      if (!pair) throw new Error(reason)
      const entries = layoutHistory(site, parts, leaky, pair.right)
      restore(
        pair.left,
        entries,
        (shift ? '已调整时机。' : '') +
          '技能来自原试摆 ' +
          learned.winner.toUpperCase() +
          ' 组，现放在 B 组。',
      )
      parent.closest('.layoutBoard').querySelector('.layoutResult').scrollIntoView({ block: 'nearest' })
    } catch (e) {
      finding.textContent = e.message
      finding.classList.add('drawingWarning')
      action.disabled = true
    }
  }
  root.ontoggle = () => {
    paint()
    if (root.open) root.scrollIntoView({ block: 'nearest' })
  }
  goal.onchange = () => {
    resetBound()
    paint()
  }
  weather.onchange = paint
  return (raw) => {
    advisor.offer(false)
    current = raw
    if (raw) resetBound()
    root.hidden = !raw
    if (raw) paint()
  }
}
