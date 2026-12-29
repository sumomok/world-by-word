import { measure, trial, bridgeRecipe, fitPier } from './workbench.js'
import {
  compileLesson,
  outcomes,
  reached,
  readLesson,
  targetMass,
  restrictions,
  targetLabel,
} from './lessons.js'

const labels = { boards: '挡板', deck: '桥面', beam: '横梁', pier: '桥墩', raised: '高支座' }
const keys = Object.keys(labels)
const signature = (p) => keys.map((k) => Number(p[k])).join('/')
const lossNames = (before, after, p) =>
  Object.keys(outcomes)
    .filter((k) => reached(before, k, p) && !reached(after, k, p))
    .map((k) => outcomes[k])
const describe = (before, after) =>
  keys
    .filter((k) => before[k] !== after[k])
    .map((k) =>
      typeof after[k] === 'boolean'
        ? (after[k] ? '安装' : '拆下') + labels[k]
        : labels[k] + ' ' + before[k] + ' → ' + after[k] + ' 块',
    )

export function checkTargets(targets) {
  if (
    !Array.isArray(targets) ||
    !targets.length ||
    targets.length > 7 ||
    targets.filter(targetMass).length > 1 ||
    targets.some(
      (k) =>
        typeof k !== 'string' ||
        (!Object.hasOwn(outcomes, k) && !Object.hasOwn(restrictions, k) && !targetMass(k)),
    )
  )
    throw new Error('请选择有效的实验目标')
  if (new Set(targets).size !== targets.length) throw new Error('实验目标重复')
  if (targets.includes('block') && targets.includes('drain'))
    throw new Error('阻止倒灌和向外排水需要相反的水位差，请分开试验。')
  return [...targets]
}

function allowed(targets, parts) {
  return !((targets.includes('noPier') && parts.pier) || (targets.includes('noBeam') && parts.beam))
}
// Known skills execute against the preceding result, never the original snapshot.
// Only consider the most recent valid lessons and a bounded number of states.
function learnedRoutes(records, site, current, targets, accept) {
  const skills = []
  for (const raw of records) {
    try {
      const item = readLesson(raw)
      skills.push({ name: item.name, ...compileLesson(item) })
    } catch {
      continue
    }
    if (skills.length === 16) break
  }
  const queue = [{ p: current, steps: [] }]
  const visited = new Set([signature(current)])
  for (const { p, steps } of queue) {
    if (steps.length >= 3) continue
    for (const skill of skills) {
      const next = skill.apply(site, p)
      if (next.reason || !allowed(targets, next.parts) || visited.has(signature(next.parts))) continue
      visited.add(signature(next.parts))
      const path = [
        ...steps,
        { name: skill.name, parts: next.parts, changes: describe(p, next.parts), losses: next.losses },
      ]
      if (!accept(next.parts, path)) queue.push({ p: next.parts, steps: path })
      if (visited.size >= 128) return
    }
  }
}

export function suggest(site, current, request, records = []) {
  const targets = checkTargets(request)
  const before = trial(site, current)
  const ok = (t, p) => targets.every((k) => reached(t, k, p))
  if (ok(before, current)) return { reason: '现场已满足所选目标，无需调整。', plans: [] }
  if (targets.includes('drain') && current.inner <= current.outer)
    return { reason: '内水必须高于外水才能向外排水。规划不会替你更改水位。', plans: [] }
  if (targets.includes('block') && current.inner >= current.outer)
    return { reason: '当前没有外高内低的水位差，无法验证防倒灌效果。', plans: [] }
  const kg = targetMass(targets.find(targetMass))
  let maximum = 0
  let method, local, shortage
  function consider(parts, steps = []) {
    if (!allowed(targets, parts)) return false
    const after = measure(site, parts)
    if (!targets.includes('boat') || after.boat) maximum = Math.max(maximum, after.load)
    if (!ok(after, parts)) return false
    const wood = Math.max(0, -after.wood),
      stone = Math.max(0, -after.stone)
    if (wood || stone) {
      if (!shortage || wood + stone < shortage.wood + shortage.stone) shortage = { wood, stone }
      return false
    }
    const changes = describe(current, parts)
    const losses = lossNames(before, after, parts)
    // Favour keeping useful effects, then fewer changes, then materials left over.
    const moved = keys.reduce((n, key) => n + Math.abs(Number(parts[key]) - Number(current[key])), 0)
    const score =
      losses.length * 10000 +
      changes.length * 1000 +
      moved * 50 -
      after.wood -
      after.stone +
      steps.length
    const candidate = { parts, after, changes, losses, steps, score }
    if (steps.length) {
      if (!method || score < method.score) method = candidate
    } else if (!local || score < local.score) local = candidate
    return true
  }
  for (let deck = 0; deck <= before.width; deck++)
    for (let boards = 0; boards <= 6; boards++)
      for (let mask = 0; mask < 8; mask++)
        consider({
          deck,
          boards,
          beam: !!(mask & 1),
          pier: !!(mask & 2),
          raised: !!(mask & 4),
          inner: current.inner,
          outer: current.outer,
        })
  // The movable sample cannot operate the flume. Keep it separate from
  // lesson routes and from the editable central-pier bench.
  let pier
  if (targets.includes('boat') && !targets.some((k) => ['noPier', 'block', 'drain'].includes(k))) {
    const minimum = Math.max(kg ?? 80, targets.includes('cart') ? 1200 : 80)
    const width = before.width
    for (const beam of targets.includes('noBeam') ? [false] : [false, true]) {
      const base = { beam, pier: true, raised: true }
      // Closest navigable joint to the centre also maximizes the load.
      const parts = fitPier(width, base, 80, true)
      if (parts.pierAt === undefined) continue
      const recipe = bridgeRecipe(width, parts, true)
      maximum = Math.max(maximum, recipe.load)
      if (recipe.load < minimum) continue
      const wood = Math.max(0, recipe.wood - site.wood)
      const stone = Math.max(0, recipe.stone - site.stone)
      if (wood || stone) {
        if (!shortage || wood + stone < shortage.wood + shortage.stone) shortage = { wood, stone }
        continue
      }
      // Compare bridge timber alone. A plank left in the flume is not bridge cost.
      if (local && local.after.wood + local.parts.boards >= site.wood - recipe.wood) continue
      pier = {
        recipe,
        kg: kg ?? minimum,
        limits: { minimum, boat: true, noBeam: targets.includes('noBeam') },
      }
      break
    }
  }
  if (!local && pier) return { plans: [], pier }
  if (!local) {
    const constraints = targets.filter((k) => Object.hasOwn(restrictions, k)).map(targetLabel)
    if (!shortage && (kg || constraints.length)) {
      const need = Math.max(kg ?? 0, targets.includes('cart') ? 1200 : 0)
      return {
        reason:
          (targets.includes('block') || targets.includes('drain')
            ? '联动试验渠时，固定墩位的方案'
            : '该河段') +
          (constraints.length ? constraints.join('、') + '，' : '') +
          (targets.includes('boat') ? '保留通船条件时' : '') +
          '即使材料充足也最多承载 ' +
          maximum +
          ' kg，距 ' +
          need +
          ' kg 还差 ' +
          (need - maximum) +
          ' kg。',
        plans: [],
      }
    }
    const reason = shortage
      ? '最接近的方案还缺 ' +
        [shortage.wood && shortage.wood + ' 木', shortage.stone && shortage.stone + ' 石']
          .filter(Boolean)
          .join('、') +
        '。'
      : before.width === 6
        ? '固定墩位的方案无法兼顾货车与通船。请把水流目标分开，单独试验移墩。'
        : '这处河段即使加梁、加墩也达不到货车所需的 1200 kg。'
    return { reason, plans: [] }
  }
  learnedRoutes(records, site, current, targets, consider)
  const extra = pier ? { pier } : {}
  if (!method) return { plans: [local], ...extra }
  if (signature(method.parts) === signature(local.parts)) return { plans: [method], ...extra }
  return {
    ...extra,
    plans: method.losses.length <= local.losses.length ? [method, local] : [local, method],
  }
}

// The model may only address the anonymized lesson list by position. Every
// invocation is simulated, including intermediate resource and water checks.
export function replayRoute(site, current, targets, records, route) {
  checkTargets(targets)
  if (
    !Array.isArray(route) ||
    route.length > 3 ||
    new Set(route).size !== route.length ||
    route.some((i) => !Number.isInteger(i) || i < 0 || i >= records.length)
  )
    throw new Error('技能编号或顺序无效')
  const before = trial(site, current)
  if (!route.length) return null
  let parts = current
  const steps = []
  for (const i of route) {
    const lesson = readLesson(records[i])
    const out = compileLesson(lesson).apply(site, parts)
    if (out.reason) throw new Error(out.reason)
    if (!allowed(targets, out.parts)) throw new Error('技能中途使用了本轮禁用的部件。')
    steps.push({
      name: lesson.name,
      parts: out.parts,
      changes: describe(parts, out.parts),
      losses: out.losses,
    })
    parts = out.parts
  }
  const after = trial(site, parts)
  if (!targets.every((k) => reached(after, k, parts))) throw new Error('组合未达到全部实验目标')
  return {
    parts,
    after,
    changes: describe(current, parts),
    losses: lossNames(before, after, parts),
    steps,
  }
}
