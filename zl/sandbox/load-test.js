import { loadProbe } from './workbench.js'

// Keep test mass separate from material edits. Changing a load must not
// reset a running water experiment, alter a saved plan, or start construction.
export function loadPanel(parent, onTest, initial, onEdit, onGoal) {
  const card = document.createElement('details')
  card.className = 'loadLab drawings'
  card.open = initial !== undefined
  card.innerHTML = `<summary>自选重量试载</summary>
 <div class="loadFields">
 <label>总重 <input type="number" min="80" max="2000" step="1" aria-label="试载总重"> kg</label>
 <button>取上限</button><button>上限 +1</button>
 </div>
 <div class="loadTrack" aria-hidden="true"><div></div><i></i></div>
 <div class="loadReport" role="status"></div>
 <div class="loadDiff"></div>
 <button class="primary">试载过桥</button>`
  parent.append(card)
  const input = card.querySelector('input')
  const [atLimit, over, run] = card.querySelectorAll('button')
  const report = card.querySelector('.loadReport')
  const diff = card.querySelector('.loadDiff')
  const track = card.querySelector('.loadTrack')
  const goal = document.createElement('input')
  if (onGoal) {
    const label = document.createElement('label')
    label.className = 'loadGoal'
    goal.type = 'checkbox'
    label.append(goal, '用于规划和技能学习')
    card.insertBefore(label, run)
    goal.onchange = edit
  }
  let current, base, rows
  input.value = initial ?? 1200
  function draw() {
    const kg = input.valueAsNumber
    card.querySelector('summary').textContent = goal.checked
      ? '自选重量试载 · 规划与学习 ' +
        (input.validity.valid && Number.isFinite(kg) ? kg + ' kg' : '请检查总重')
      : '自选重量试载'
    const capacity = current.load
    atLimit.disabled = over.disabled = !capacity
    run.disabled = true
    run.hidden = !onTest
    track.hidden = true
    diff.textContent = ''
    report.className = 'loadReport drawingWarning'
    let result
    try {
      result = loadProbe(capacity, kg)
    } catch (e) {
      report.textContent = e.message
      return
    }
    if (result.ok) report.className = 'loadReport drawingBudget'
    report.textContent = result.message
    if (capacity) {
      track.hidden = false
      track.firstElementChild.style.width = capacity / 20 + '%'
      track.lastElementChild.style.left = kg / 20 + '%'
      track.classList.toggle('over', !result.ok)
    }
    const extra = []
    if (base) {
      const before = loadProbe(base.load, kg)
      extra.push(
        '对照 ' +
          base.load +
          ' kg · ' +
          (!base.load ? '未合龙' : before.ok ? '可通过' : '超载 ' + -before.margin + ' kg'),
      )
    }
    if (rows?.length) {
      const possible = rows.filter((r) => !r.missing)
      const passed = possible.filter((r) => loadProbe(r.load, kg).ok)
      extra.push(
        '仅测承重 · ' +
          rows.length +
          ' 处复验 · ' +
          passed.length +
          ' 处可过 / ' +
          (possible.length - passed.length) +
          ' 处超载 / ' +
          (rows.length - possible.length) +
          ' 处缺板',
      )
      if (passed.length)
        extra.push(
          '可试载桥址 · ' + passed.map((r) => String(r.station + 1).padStart(2, '0')).join('、') + ' 号',
        )
    }
    diff.textContent = extra.join('\n')
    run.disabled = !result.ok
  }
  function edit() {
    onEdit?.()
    onGoal?.(goal.checked ? input.valueAsNumber : undefined)
    draw()
  }
  input.oninput = edit
  atLimit.onclick = () => {
    input.value = current.load
    edit()
  }
  over.onclick = () => {
    input.value = current.load + 1
    edit()
  }
  run.onclick = () => {
    if (input.validity.valid && loadProbe(current.load, input.valueAsNumber).ok)
      onTest(input.valueAsNumber)
  }
  function update(result, pinned, sites) {
    current = result
    base = pinned
    rows = sites
    draw()
  }
  function restore(sample) {
    input.value = sample?.kg ?? 1200
    goal.checked = !!sample?.enabled
    card.open = !!sample
    edit()
  }
  function snapshot(limits) {
    const kg = input.valueAsNumber
    if (!goal.checked && kg === 1200 && !card.open) return
    return {
      kg,
      enabled: goal.checked,
      boat: !!(goal.checked && limits?.boat),
      noPier: !!(goal.checked && limits?.noPier),
      noBeam: !!(goal.checked && limits?.noBeam),
    }
  }
  const setGoal = (kg) => restore({ kg, enabled: true })
  return { update, setGoal, restore, snapshot }
}
