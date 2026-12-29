import { readAdvice, waterRequest } from './water-advice.js'
import { waterGoals, describeSequence } from './water-skills.js'
import { planWater, applyWaterPlan } from './water-planner.js'
import { savedWaterSkills } from './water-notebook.js'

function node(parent, tag, text, cls = '') {
  const n = document.createElement(tag)
  n.textContent = text
  n.className = cls
  parent.append(n)
  return n
}
function draw(parent, base, choice, options) {
  const { at, tide, seconds } = options
  const points = (row) =>
    row.series.map((n, i) => [48 + (i * 300) / seconds, 112 - n * 0.034].join(',')).join(' ')
  const x = 48 + ((at + 1) * 300) / seconds
  const graph = node(parent, 'div', '', 'draftGraph')
  graph.innerHTML = `<svg viewBox="0 0 360 138" role="img" aria-label="未来内渠水量，虚线为不操作，实线为所选方案">
  <g font-size="11" fill="#496656"><text x="4" y="14">3000 L</text><text x="4" y="65">1500 L</text><text x="4" y="116">0 L</text><text x="48" y="130">现在</text><text x="348" y="130" text-anchor="end">${seconds} 秒</text></g>
  <path d="M48 10H348 M48 61H348 M48 112H348" stroke="#cbd8d2"/>
  ${tide === 'none' ? '' : '<path d="M' + x + ' 10V112" stroke="#6685bb" stroke-width="2"/>'}
  <polyline points="${points(choice)}" fill="none" stroke="#096c63" stroke-width="3"/>
  <polyline points="${points(base)}" fill="none" stroke="#a8511a" stroke-dasharray="5 4" stroke-width="2"/>
  <circle r="4" fill="#096c63" stroke="white" stroke-width="1.3"/>
  </svg>`
  const track = node(parent, 'div', '', 'waterScrub')
  const slider = node(track, 'input', '')
  slider.type = 'range'
  slider.min = 0
  slider.max = seconds
  slider.value = seconds
  slider.setAttribute('aria-label', '逐秒查看预演')
  const out = node(track, 'div', '')
  const marker = graph.querySelector('circle')
  const counts = [choice.boards]
  for (let i = choice.sequence.length - 1; i >= 0; i--) {
    const action = choice.sequence[i]
    if (action === 'tick') counts.unshift(counts[0])
    else counts[0] += action === 'insert' ? -1 : 1
  }
  slider.oninput = () => {
    const n = slider.valueAsNumber
    marker.setAttribute('cx', 48 + (300 * n) / seconds)
    marker.setAttribute('cy', 112 - choice.series[n] * 0.034)
    const event =
      n === at + 1 && tide !== 'none' ? (tide === 'rise' ? ' · 外河涨 500 L' : ' · 外河退 500 L') : ''
    out.textContent =
      (n ? '第 ' + n + ' 秒末' : '现在') +
      ' · 挡板 ' +
      counts[n] +
      ' 块' +
      event +
      '\n内渠 ' +
      choice.series[n] +
      ' L · 不操作 ' +
      base.series[n] +
      ' L'
  }
  slider.oninput()
  const label = (r) => '峰值 ' + r.peak + ' L，最终 ' + r.final + ' L'
  node(parent, 'div', '虚线 · 不动挡板 · ' + label(base), 'draftSaved')
  node(parent, 'div', '实线 · 所选方案 · ' + label(choice), 'draftFixed')
}
export function waterGuide(root, site, current, stop, apply) {
  root.innerHTML = `
  <summary>水渠规划 · 比较抽插方案</summary>
  <div class="drawings waterForm">
    <label>目标<select aria-label="水渠规划目标"></select></label>
    <label>时长<select aria-label="水渠规划时长"><option value="5">5 秒</option><option value="10" selected>10 秒</option><option value="20">20 秒</option></select></label>
    <label>外河<select aria-label="外河变化"><option value="none">不变</option><option value="rise">涨水 500 L</option><option value="fall">退水 500 L</option></select></label>
    <label hidden>时刻<select aria-label="外河变化时刻"></select></label>
    <div>从当前水位开始，比较不动挡板、最多两次抽插和已学技能。只在试验渠内推演。</div>
    <button class="primary">本地预演水渠</button>
    <details class="waterAI" hidden>
      <summary>请 DSH 帮我选方案</summary>
      <div class="drawings">
        <div>每次推荐请求一次模型，会使用本机额度。只发送偏好、当前水渠数值、条件和匿名候选，不发送笔记和技能名。</div>
        <input aria-label="水渠方案偏好" maxlength="240" placeholder="例如，尽量多蓄水，但最多只抽一块"/>
        <div class="drawingButtons"><button>DSH 推荐</button><button hidden>取消推荐</button></div>
        <div role="status"></div>
      </div>
    </details>
    <div class="drawings waterResults" aria-live="polite"></div>
  </div>`
  const [goal, duration, tide, at] = root.querySelectorAll('select')
  const output = root.querySelector('.waterResults')
  for (const [k, v] of Object.entries(waterGoals)) node(goal, 'option', v).value = k
  const ai = root.querySelector('.waterAI')
  const preference = ai.querySelector('input'),
    response = ai.querySelector('[role=status]')
  const [ask, cancel] = ai.querySelectorAll('button')
  let pending
  function busy(on) {
    ask.disabled = on
    cancel.hidden = !on
    const confirmation = output.querySelector('.waterChoice button')
    if (confirmation) confirmation.disabled = on
  }
  function cancelAdvice() {
    pending?.abort()
    pending = null
    busy(false)
    response.textContent = ''
  }
  cancel.onclick = cancelAdvice
  preference.oninput = cancelAdvice
  root.closest('dialog').addEventListener('close', cancelAdvice, { once: true })
  const channel = root.closest('.flume')
  channel.addEventListener('toggle', () => {
    if (!channel.open) cancelAdvice()
  })
  ai.ontoggle = () => {
    if (!ai.open) cancelAdvice()
  }
  root.ontoggle = () => {
    if (!root.open) cancelAdvice()
  }
  function clear() {
    cancelAdvice()
    ask.onclick = null
    ai.hidden = true
    output.replaceChildren()
  }
  function fields() {
    clear()
    at.parentElement.hidden = tide.value === 'none'
    const t = Number(at.value)
    at.replaceChildren()
    for (let i = 0; i < Number(duration.value); i++)
      node(at, 'option', '第 ' + (i + 1) + ' 秒开始').value = i
    at.value = Math.min(t, Number(duration.value) - 1)
  }
  fields()
  duration.onchange = tide.onchange = fields
  goal.onchange = at.onchange = clear
  function settings() {
    return { goal: goal.value, seconds: Number(duration.value), tide: tide.value, at: Number(at.value) }
  }
  function fail(error) {
    clear()
    node(output, 'div', error.message, 'drawingWarning')
  }
  root.querySelector('button').onclick = () => {
    stop()
    clear()
    try {
      const { parts, water } = current()
      const records = savedWaterSkills(),
        options = settings()
      const { baseline, choices, learned, reasons } = planWater(site, parts, water, options, records)
      const rows = [...choices, baseline]
      const description =
        options.tide === 'none'
          ? '外河无额外涨退水。'
          : '第 ' +
            (options.at + 1) +
            ' 秒开始时' +
            tide.selectedOptions[0].textContent +
            '，蓝线标出该秒。'
      node(
        output,
        'div',
        description +
          (choices.length ? '可切换方案、拖动滑块逐秒对照。' : '没有找到比不动挡板更好的方案。'),
      )
      if (!choices.length && options.goal === 'peak' && baseline.peak === baseline.series[0]) {
        node(output, 'div', '峰值包含此刻的水量。不动挡板时最高点已在起点，可以换成减少内渠最终水量。')
      }
      if (!choices.length && reasons.length)
        node(output, 'div', '部分方案受限 · ' + reasons.join('；'), 'drawingWarning')
      const select = node(output, 'select', '')
      select.setAttribute('aria-label', '水渠候选方案')
      rows.forEach(
        (r, i) =>
          (node(
            select,
            'option',
            r.cost
              ? (r.source ? '已学技能' : '搜索') + ' · ' + r.cost + ' 次 · 改善 ' + r.gain + ' L'
              : '不动挡板 · 只推演水位',
          ).value = i),
      )
      const detail = node(output, 'div', '', 'waterChoice')
      function stillCurrent() {
        const fresh = current()
        return (
          JSON.stringify([fresh.parts, fresh.water, settings(), savedWaterSkills()]) ===
          JSON.stringify([parts, water, options, records])
        )
      }
      function show() {
        detail.replaceChildren()
        if (select.value === '') return
        const choice = rows[Number(select.value)]
        if (choice.source)
          node(
            detail,
            'b',
            choice.source.name +
              (choice.source.delay ? ' · 延迟 ' + choice.source.delay + ' 秒开始' : ' · 立即开始'),
          )
        if (choice.cost) node(detail, 'div', describeSequence(choice.sequence))
        draw(detail, baseline, choice, options)
        node(
          detail,
          'div',
          '结束时 ' +
            choice.boards +
            ' 块挡板，途中最少余木 ' +
            choice.minWood +
            '。确认会推进 ' +
            options.seconds +
            ' 秒，含所选外河变化。',
        )
        node(detail, 'button', '确认推演 ' + options.seconds + ' 秒', 'primary').onclick = () => {
          try {
            stop()
            if (!stillCurrent()) throw new Error('实验条件或技能已变，请重新预演。')
            const next = applyWaterPlan(site, parts, water, options, records, choice)
            apply(next.water, next.flow)
            node(output, 'div', '已推进 ' + options.seconds + ' 秒。可在试验渠逐步撤回，河谷未改变。')
          } catch (e) {
            fail(e)
          }
        }
      }
      select.onchange = () => {
        cancelAdvice()
        show()
      }
      show()
      if (choices.length) {
        ai.hidden = false
        ask.onclick = async () => {
          cancelAdvice()
          const text = preference.value.trim()
          if (!text) {
            response.textContent = '请先写下你的取舍。'
            preference.focus()
            return
          }
          stop()
          const controller = new AbortController()
          pending = controller
          busy(true)
          response.textContent = '正在比较本地方案…'
          try {
            if (!stillCurrent()) return fail(new Error('实验条件或技能已变，请重新预演。'))
            const res = await fetch('/api/water', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-WBW': 'valley' },
              signal: controller.signal,
              body: JSON.stringify(waterRequest(site, parts, water, options, rows, text)),
            })
            const data = await res.json()
            if (pending !== controller) return
            if (!stillCurrent()) return fail(new Error('实验条件或技能已变，请重新预演。'))
            if (!res.ok) throw new Error(data.error || '规划服务暂不可用。')
            const { index, reason } = readAdvice(data, rows.length)
            for (const option of select.querySelectorAll('[value=""]')) option.remove()
            if (index === null) {
              const empty = node(select, 'option', '请手动选择方案')
              empty.value = ''
              empty.disabled = true
              select.value = ''
              response.textContent = '需要确认 · ' + reason
            } else {
              select.value = index
              response.textContent = 'DSH 推荐 · ' + reason + ' 请核对下方方案再确认。'
            }
            show()
          } catch (error) {
            if (pending === controller)
              response.textContent = '推荐未完成。' + error.message + ' 仍可手动选择。'
          } finally {
            if (pending === controller) {
              pending = null
              busy(false)
            }
          }
        }
      }
      if (learned.length) {
        const box = node(output, 'details', '')
        node(box, 'summary', '查看已学技能的表现')
        for (const row of learned)
          node(
            box,
            'div',
            row.name +
              ' · ' +
              (row.reason || (row.gain ? '最多改善 ' + row.gain + ' L' : '受现场限制或没有改善')),
          )
      }
      output.scrollIntoView({ block: 'nearest' })
    } catch (e) {
      fail(e)
    }
  }
  return clear
}
