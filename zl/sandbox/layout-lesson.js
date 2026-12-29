import { layoutGoals, previewLayoutSkill } from './layout-skills.js'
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
  let current
  function compute() {
    return previewLayoutSkill(current, goal.value, site, parts, leaky, weather.value)
  }
  function paint() {
    if (!root.open || root.hidden) return
    pause()
    action.disabled = plan.hidden = true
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
        (reason || '本次复验通过。')
      finding.classList.toggle('drawingWarning', !!reason)
      plan.querySelector('.lessonSteps').textContent = instructions(learned)
      plan.querySelector('p').textContent = effects(target)
      plan.hidden = false
      action.disabled = !!reason
    } catch (e) {
      finding.textContent = e.message
    }
  }
  action.onclick = () => {
    try {
      check()
      const { learned, plan: pair, reason } = compute()
      if (!pair) throw new Error(reason)
      const entries = layoutHistory(site, parts, leaky, pair.right)
      restore(
        pair.left,
        entries,
        '技能来自原试摆 ' + learned.winner.toUpperCase() + ' 组，现放在 B 组。',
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
  goal.onchange = weather.onchange = paint
  return (raw) => {
    current = raw
    root.hidden = !raw
    if (raw) paint()
  }
}
