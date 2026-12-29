import { loadRequirements } from './load-order.js'
import { outcomes, readLesson, loadTarget, targetLabel, targetMass, restrictions } from './lessons.js'
import { suggest, replayRoute } from './experiment-planner.js'
import { savedLessons } from './notebook.js'

export function experimentGuide(root, site, current, apply, mass = () => undefined, openPier) {
  const el = (tag, text, cls = '') => {
    const node = document.createElement(tag)
    node.textContent = text
    node.className = cls
    return node
  }
  const title = el('summary', '帮我组合部件 · 本地 / DSH')
  const picker = el('div', '', 'guideGoals')
  const targetInfo = el('div', '', 'guideLoad')
  const output = el('div', '', 'guideOutput')
  output.setAttribute('aria-live', 'polite')
  let pending
  const goal = el('input', '')
  goal.maxLength = 240
  goal.placeholder = '例如，拆几块闸板给村民架桥'
  goal.setAttribute('aria-label', '实验目标')
  goal.oninput = clear
  const ai = el('button', 'DSH 预演')
  const cancel = el('button', '取消请求')
  cancel.onclick = clear
  function clear() {
    pending?.abort()
    pending = null
    ai.disabled = false
    cancel.hidden = true
    output.replaceChildren()
    try {
      const typed = loadRequirements(goal.value, [])
      if (typed.length) {
        const targets = mass() === undefined ? typed : loadRequirements(goal.value, [loadTarget(mass())])
        targetInfo.textContent = '试验条件 · ' + targets.map(targetLabel).join('、')
        return
      }
    } catch (e) {
      targetInfo.textContent = e.message
      return
    }
    const kg = mass()
    targetInfo.textContent =
      kg === undefined
        ? ''
        : Number.isInteger(kg) && kg >= 80 && kg <= 2000
          ? '试载目标 · ' + kg + ' kg（在自选重量试载中调整）'
          : '请检查试载总重。'
  }
  for (const [id, label] of Object.entries({ ...outcomes, ...restrictions })) {
    const check = el('input', '')
    check.type = 'checkbox'
    check.value = id
    check.onchange = clear
    const wrap = el('label', '')
    wrap.append(check, label)
    picker.append(wrap)
  }
  const ask = el('button', '预演方案', 'primary')
  const aiBox = el('details', '', 'guideAI')
  aiBox.append(
    el('summary', '用自然语言补充目标'),
    el(
      'p',
      '可写「总重 600 kg，还要通船」。本地预演读取明确的重量、禁用的梁墩及附带的通船条件。DSH 预演会发送目标、现场及匿名技能摘要，调用一次模型。',
    ),
    goal,
    ai,
    cancel,
  )
  root.append(title, picker, targetInfo, ask, aiBox, output)
  root.closest('dialog').addEventListener('close', clear, { once: true })
  function showPlan(plan, targets, original, route) {
    const card = el('div', '', 'guideCard')
    const { after, steps, changes, losses } = plan
    if (route) card.append(el('b', 'DSH 提议 · 已复验'))
    const names = steps.map((step) => step.name)
    card.append(el('b', steps.length ? '已学技能 · ' + names.join(' → ') : '部件组合'))
    if (steps.length) {
      steps.forEach((step, i) => {
        card.append(el('div', i + 1 + ' · ' + step.changes.join('，')))
        const temporary = step.losses.filter((k) => !losses.includes(k))
        if (temporary.length && i < steps.length - 1)
          card.append(el('div', '这一步将失去 ' + temporary.join('、'), 'lessonWarning'))
      })
    } else card.append(el('div', changes.join('，')))
    card.append(el('div', after.flow + ' · 余 ' + after.wood + ' 木 / ' + after.stone + ' 石'))
    if (after.walk)
      card.append(
        el(
          'div',
          '承重 ' +
            after.load +
            ' kg · 航道宽 ' +
            after.channel +
            ' 米 · 净空 ' +
            after.clearance +
            ' 米',
        ),
      )
    if (losses.length) card.append(el('div', '将失去 ' + losses.join('、'), 'lessonWarning'))
    const button = el('button', '试用并记下当前布置')
    button.onclick = () => {
      if (current() !== original) return clear()
      let fresh
      try {
        const alternatives = route
          ? [replayRoute(site, original, targets, validRecords(), route)]
          : suggest(site, original, targets, savedLessons()).plans
        fresh = alternatives.find((item) => JSON.stringify(item) === JSON.stringify(plan))
      } catch {}
      if (!fresh) {
        output.replaceChildren(el('div', '技能记录已更改，请重新预演。'))
        return
      }
      const kg = targetMass(targets.find(targetMass))
      const limits = {
        boat: targets.includes('boat'),
        noPier: targets.includes('noPier'),
        noBeam: targets.includes('noBeam'),
      }
      if (kg !== undefined)
        for (const input of picker.querySelectorAll('input'))
          if (limits[input.value]) input.checked = true
      apply(fresh.parts, kg, limits)
      output.append(el('p', '已在实验台试用。点「还原对照」可撤回，也可到「我的实验技能」保存。'))
    }
    card.append(button)
    output.append(card)
  }
  function showPier(sample, targets, original) {
    const card = el('div', '', 'guideCard')
    const { recipe: r } = sample
    const at = r.components.pierAt
    card.append(
      el('b', '独立样桥 · 移动桥墩'),
      el('div', '桥墩距左岸 ' + at + ' 米 · ' + (r.components.beam ? '加梁' : '无梁') + ' · 垫高'),
      el(
        'div',
        '承重 ' +
          r.load +
          ' kg · 航道宽 ' +
          r.channel +
          ' 米 · 使用 ' +
          r.wood +
          ' 木 / ' +
          r.stone +
          ' 石',
      ),
      el('div', '独立使用库存副本，替换上一次移墩样桥。普通试搭、对照和试验渠保持原样。'),
    )
    const button = el('button', '试搭移墩方案')
    button.onclick = () => {
      if (current() !== original) return clear()
      const fresh = suggest(site, original, targets, savedLessons()).pier
      if (!fresh || JSON.stringify(fresh) !== JSON.stringify(sample)) return clear()
      openPier(fresh)
    }
    card.append(button)
    output.append(card)
  }
  function selected() {
    const targets = Array.from(picker.querySelectorAll(':checked'), (node) => node.value)
    try {
      if (mass() !== undefined) targets.push(loadTarget(mass()))
      return loadRequirements(goal.value, targets)
    } catch (e) {
      output.append(el('p', e.message, 'lessonWarning'))
      return null
    }
  }
  function validRecords() {
    const records = []
    for (const raw of savedLessons()) {
      try {
        records.push(readLesson(raw))
      } catch {}
      if (records.length === 16) break
    }
    return records
  }
  function show(targets, original, route = []) {
    try {
      const { plans, reason, pier } = suggest(site, original, targets, savedLessons())
      if (reason) output.append(el('p', reason))
      else {
        output.append(
          el(
            'p',
            '已验证 ' +
              targets.map(targetLabel).join('、') +
              (plans.length ? '。普通试搭会替换之前的对照。' : '。'),
          ),
        )
        if (pier) showPier(pier, targets, original)
        const suggested = replayRoute(site, original, targets, validRecords(), route)
        if (suggested) showPlan(suggested, targets, original, route)
        for (const plan of plans)
          if (!suggested || JSON.stringify(plan.steps) !== JSON.stringify(suggested.steps))
            showPlan(plan, targets, original)
        if (pier) output.querySelector('.guideCard').scrollIntoView({ block: 'nearest' })
      }
    } catch (e) {
      output.append(el('p', e.message, 'lessonWarning'))
    }
  }
  ask.onclick = () => {
    clear()
    const targets = selected()
    if (targets) show(targets, current())
  }
  ai.onclick = async () => {
    clear()
    if (!goal.value.trim()) {
      output.append(el('p', '请填写实验目标。'))
      return
    }
    const required = selected(),
      original = current(),
      records = validRecords()
    if (!required) return
    const controller = new AbortController()
    pending = controller
    ai.disabled = true
    cancel.hidden = false
    output.append(el('p', '正在规划实验…'))
    try {
      const response = await fetch('/api/experiment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WBW': 'valley' },
        signal: controller.signal,
        body: JSON.stringify({
          site,
          current: original,
          goal: goal.value,
          required,
          records: records.map((item) => ({ ...item, name: '实验' })),
        }),
      })
      const data = await response.json()
      if (pending !== controller) return
      if (!response.ok) throw new Error(data.error || '本机规划服务不可用')
      if (
        !Array.isArray(data.targets) ||
        required.some((key) => !data.targets.includes(key)) ||
        data.targets.some(
          (key) => (targetMass(key) || Object.hasOwn(restrictions, key)) && !required.includes(key),
        )
      )
        throw new Error('返回方案与所选条件不符。')
      if (JSON.stringify(validRecords()) !== JSON.stringify(records))
        throw new Error('技能记录已更改，请重新预演。')
      clear()
      output.append(
        el(
          'p',
          'DSH 识别目标 · ' +
            data.targets.map(targetLabel).join('、') +
            (data.rejected ? '。技能组合未通过，改用本地搜索。' : ''),
        ),
      )
      show(data.targets, original, data.route)
    } catch (e) {
      if (pending !== controller) return
      clear()
      output.append(el('p', e.message + ' 可勾选目标，在本地预演。', 'lessonWarning'))
    }
  }
  function preview(text) {
    root.open = aiBox.open = true
    goal.value = text
    ask.click()
    root.scrollIntoView({ block: 'start' })
  }
  function reset(limits) {
    goal.value = ''
    for (const check of picker.querySelectorAll('input')) check.checked = !!limits?.[check.value]
    clear()
  }
  return { clear, preview, reset }
}
