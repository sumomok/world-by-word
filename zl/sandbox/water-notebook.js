import {
  waterGoals,
  waterMap,
  learnWater,
  readWaterSkill,
  previewWater,
  describeSequence,
} from './water-skills.js'

const key = 'wbw-water-skills-v1'
export function savedWaterSkills() {
  try {
    const records = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(records) ? records.slice(0, 16) : []
  } catch {
    return []
  }
}
function node(parent, tag, label, cls = '') {
  const item = document.createElement(tag)
  item.textContent = label
  item.className = cls
  parent.append(item)
  return item
}
function evidence(parent, data, title) {
  node(
    parent,
    'div',
    title +
      ' · ' +
      data.seconds +
      ' 秒，' +
      (data.gain > 0
        ? '改善 ' + data.gain + ' L'
        : data.gain < 0
          ? '反转 ' + -data.gain + ' L'
          : '效果持平') +
      '\n内渠峰值 ' +
      data.baselinePeak +
      ' → ' +
      data.peak +
      ' L，期末 ' +
      data.baseline +
      ' → ' +
      data.final +
      ' L\n挡板 ' +
      data.initialBoards +
      ' → ' +
      data.boards +
      ' 块，最多 ' +
      data.maxBoards +
      ' 块，最少余木 ' +
      data.minWood,
    'benchStatus',
  )
}
function mapPanel(root, cells) {
  const good = cells.filter((c) => c.gain > 0).length
  const bad = cells.filter((c) => c.gain < 0).length
  node(
    root,
    'div',
    '内渠看左侧，外河看上方，单位为米。保持当前挡板起点和板缝，不额外涨退水。点击格子查看结果。',
  )
  node(root, 'div', '＋ 改善 ' + good + '　· 持平 ' + (49 - good - bad) + '　− 反转 ' + bad)
  const grid = node(root, 'div', '', 'waterGrid')
  node(grid, 'span', '米')
  for (let i = 0; i <= 6; i++) node(grid, 'span', i / 2)
  const msg = node(root, 'div', '仅复验，水位不会改变。')
  msg.role = 'status'
  for (const cell of cells) {
    const { inner, outer, gain } = cell
    if (!outer) node(grid, 'span', inner)
    const result = gain > 0 ? '改善 ' + gain + ' L' : gain < 0 ? '反转 ' + -gain + ' L' : '持平'
    const name = '内渠 ' + inner + ' 米、外河 ' + outer + ' 米 · ' + result
    const btn = node(
      grid,
      'button',
      gain > 0 ? '＋' : gain < 0 ? '−' : '·',
      gain > 0 ? 'gain' : gain < 0 ? 'loss' : '',
    )
    btn.setAttribute('aria-label', name)
    btn.onclick = () => {
      grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
      btn.setAttribute('aria-pressed', 'true')
      msg.textContent =
        name +
        '。不操作 → 按时抽插，峰值 ' +
        cell.baselinePeak +
        ' → ' +
        cell.peak +
        ' L，最终 ' +
        cell.baseline +
        ' → ' +
        cell.final +
        ' L。'
    }
  }
}
export function waterNotebook(root, site, current, stop, apply) {
  root.innerHTML = `<summary>水渠技能 · 学习抽插时机</summary>
  <div class="drawings waterLearn">
  <div>抽插挡板，走几秒，和完全不动挡板比较。只学到最后一次计时为止的抽插时机，涨退水只作验证条件。</div>
  <select aria-label="水量目标"></select>
  <input aria-label="水渠技能名称" maxlength="32" placeholder="给这次操作起名"/>
  <button class="primary">验证并学习</button>
  <div class="waterFeedback" role="status"></div>
  <div class="drawings waterList"></div>
  <div class="drawings waterDetail"></div>
  </div>`
  const get = (q) => root.querySelector(q)
  const select = get('select'),
    name = get('input'),
    list = get('.waterList'),
    detail = get('.waterDetail'),
    feedback = get('.waterFeedback')
  for (const [key, title] of Object.entries(waterGoals)) node(select, 'option', title).value = key
  function read() {
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(raw)) throw new Error('无法读取水渠技能')
    return raw
  }
  function guard(fn) {
    feedback.textContent = ''
    try {
      fn()
    } catch (e) {
      feedback.textContent =
        e instanceof DOMException || e instanceof SyntaxError
          ? '浏览器存储不可用，原记录保留。'
          : e.message
      feedback.scrollIntoView({ block: 'nearest' })
    }
  }
  function listSkills() {
    list.replaceChildren()
    detail.replaceChildren()
    const records = read()
    for (const [index, raw] of records.entries()) {
      let skill
      try {
        skill = readWaterSkill(raw)
      } catch {
        node(list, 'div', '第 ' + (index + 1) + ' 项未通过复验，已保留原记录。', 'drawingWarning')
        continue
      }
      const item = skill.record
      node(list, 'button', item.name + ' · ' + waterGoals[item.goal], 'waterItem').onclick = () =>
        guard(() => inspect(skill, index, raw))
    }
  }
  function inspect(skill, index, raw) {
    stop()
    detail.replaceChildren()
    const { record, sequence } = skill
    node(detail, 'b', record.name + ' · ' + waterGoals[record.goal])
    node(detail, 'div', describeSequence(sequence))
    const external = record.water.actions.filter((a) => a === 'rise' || a === 'fall').length
    node(
      detail,
      'div',
      '原始水位 ' +
        record.parts.inner / 2 +
        ' / ' +
        record.parts.outer / 2 +
        ' 米，' +
        external +
        ' 次涨退水。以下依次为不操作和按时抽插的结果。',
    )
    evidence(detail, skill.evidence, '原试验')
    const check = () => {
      const { parts, water } = current()
      return previewWater(record, site, parts, water)
    }
    function fresh() {
      const records = read()
      if (JSON.stringify(records[index]) !== JSON.stringify(raw))
        throw new Error('技能列表已变化，请重新打开。')
      return records
    }
    try {
      const preview = check()
      evidence(detail, preview.result, '从当前水位开始')
      if (preview.reason) node(detail, 'div', preview.reason, 'drawingWarning')
      else {
        node(
          detail,
          'div',
          '假设接下来外河没有新的涨退水。应用会推进试验渠，原曲线的虚线仍表示本次试验最初的对照。',
        )
        node(detail, 'button', '在试验渠执行', 'primary').onclick = () =>
          guard(() => {
            stop()
            fresh()
            const next = check()
            if (next.reason) throw new Error(next.reason)
            apply(next.water, next.flow)
            feedback.textContent = '已推进 ' + next.result.seconds + ' 秒。只改变试验渠，可以逐步撤回。'
            feedback.scrollIntoView({ block: 'nearest' })
          })
      }
    } catch (e) {
      node(detail, 'div', '此处不可重演 · ' + e.message, 'drawingWarning')
    }
    const map = node(detail, 'details', '', 'flowMap')
    node(map, 'summary', '换水位复验 · 49 组条件')
    const panel = node(map, 'div', '', 'drawings')
    map.ontoggle = () => {
      if (!map.open || !map.isConnected || panel.childElementCount) return
      try {
        const { parts, water } = current()
        mapPanel(panel, waterMap(record, site, parts, water))
      } catch (e) {
        node(panel, 'div', e.message, 'drawingWarning')
      }
      map.scrollIntoView({ block: 'nearest' })
    }
    const del = node(detail, 'button', '删除水渠技能')
    del.onclick = () => {
      del.hidden = true
      const controls = node(detail, 'div', '', 'drawingButtons')
      node(controls, 'button', '保留').onclick = () => {
        controls.remove()
        del.hidden = false
      }
      node(controls, 'button', '确认删除技能').onclick = () =>
        guard(() => {
          const records = fresh()
          records.splice(index, 1)
          localStorage.setItem(key, JSON.stringify(records))
          listSkills()
          feedback.textContent = '水渠技能已删除。'
        })
      controls.scrollIntoView({ block: 'nearest' })
    }
    detail.scrollIntoView({ block: 'nearest' })
  }
  get('button').onclick = () =>
    guard(() => {
      stop()
      const { parts, water } = current()
      const { record, evidence } = learnWater(site, parts, water, select.value, name.value)
      const records = read()
      if (records.some((x) => x?.name === record.name)) throw new Error('已有同名水渠技能。')
      localStorage.setItem(key, JSON.stringify([record, ...records]))
      name.value = ''
      listSkills()
      feedback.textContent =
        '已学会「' + record.name + '」，比对照改善 ' + evidence.gain + ' L。点击技能复验。'
    })
  root.ontoggle = () => {
    if (root.open) guard(listSkills)
  }
  return () => {
    detail.replaceChildren()
    feedback.textContent = ''
  }
}
