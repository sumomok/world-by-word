// Small, reversible experiments with a copy of the available loose materials.
// Water levels are in half-metre increments. These are game rules, not engineering formulae.
import { crossing, stations, widths } from './river.js'

export function benchAt(world) {
  return { station: world.station, wood: world.salvage, stone: world.stone }
}
export function firstTrial(site) {
  const boards = site.stone >= 2 ? Math.min(4, site.wood) : 0
  return {
    boards,
    deck:
      site.stone >= (boards ? 6 : 4) ? Math.min(crossing(site.station).width, site.wood - boards) : 0,
    inner: 2,
    outer: 4,
    pier: false,
    beam: false,
    raised: false,
  }
}
function count(n, max) {
  if (!Number.isInteger(n) || n < 0 || n > max) throw new Error('实验参数超出范围')
  return n
}
export function measure(site, parts, pierAt) {
  const { width } = crossing(site.station)
  const { boards, deck, inner, outer, pier, beam, raised } = parts
  count(boards, 6)
  count(deck, width)
  count(inner, 6)
  count(outer, 6)
  if (![pier, beam, raised].every((v) => typeof v === 'boolean')) throw new Error('请检查连接方式')
  const wood = count(site.wood, 32) - boards - deck - (beam ? 2 : 0)
  const stone =
    count(site.stone, 16) -
    (boards ? 2 : 0) -
    (deck || beam || pier || raised ? 4 : 0) -
    (pier ? 4 : 0) -
    (raised ? 2 : 0)
  const flow =
    inner === outer || Math.max(inner, outer) <= boards
      ? '静水'
      : inner > outer
        ? '向外排水'
        : '外水倒灌'
  if (pierAt !== undefined && (!pier || !Number.isInteger(pierAt) || pierAt < 1 || pierAt >= width))
    throw new Error('桥墩必须在两岸之间的整米接缝上。')
  const left = pierAt ?? Math.floor(width / 2)
  const span = pier ? Math.max(left, width - left) : width
  const clearance = raised ? 2 : 1
  const complete = deck === width
  const load = complete ? Math.floor((beam ? 4800 : 2400) / span) : 0
  const channel = pier ? span - 0.5 : width
  return {
    wood,
    stone,
    width,
    flow,
    span,
    ...(pierAt === undefined ? {} : { pierAt }),
    load,
    clearance,
    channel,
    walk: load >= 80,
    cart: load >= 1200,
    boat: complete && clearance >= 1.5 && channel >= 3,
  }
}

// Only trials within budget can be applied. The planner may measure a shortage.
export function trial(site, parts, pierAt) {
  const result = measure(site, parts, pierAt)
  if (result.wood < 0 || result.stone < 0)
    throw new Error(result.wood < 0 ? '没有多余木板，先抽板或拆梁' : '石料不足，先回收支座')
  return result
}

// Try the same connections with a full deck at every crossing. No materials are carried
// from one trial to the next, including when the current build is incomplete.
export function replaySites(site, parts) {
  const base = trial(site, parts)
  if (!base.walk) return []
  return stations.map(({ station, width }) => {
    const missing = width - parts.deck - base.wood
    if (missing > 0) return { station, width, missing }
    return { station, ...trial({ ...site, station }, { ...parts, deck: width }) }
  })
}

// A real bridge consumes only bridge components. The experiment's separate
// sluice, water levels and material balances never become world inventory.
export function bridgeRecipe(width, components, protect = false) {
  const { beam, pier, raised, pierAt } = components
  const station = widths.indexOf(width)
  const t = measure(
    { station, wood: 0, stone: 0 },
    { beam, pier, raised, deck: width, boards: 0, inner: 0, outer: 0 },
    pierAt,
  )
  const { cart, boat, load, clearance, channel } = t
  return {
    cart,
    boat,
    protect: !!protect,
    wood: -t.wood,
    stone: -t.stone,
    load,
    clearance,
    channel,
    components: { beam, pier, raised, ...(pierAt === undefined ? {} : { pierAt }) },
  }
}
// Moving a pier costs no extra material. Keep a working placement, otherwise
// search the nearest feasible joint, breaking symmetric ties toward the left.
// If none works, keep the original so its measured shortfall can be shown.
export function fitPier(width, components, kg, boat) {
  if (!components.pier) return components
  const at = components.pierAt ?? Math.floor(width / 2)
  const works = (parts) => {
    const r = bridgeRecipe(width, parts)
    return r.load >= kg && (!boat || r.boat)
  }
  if (works(components)) return components
  for (let delta = 1; delta < width; delta++) {
    for (const pierAt of [at - delta, at + delta]) {
      if (pierAt <= 0 || pierAt >= width) continue
      const next = { ...components, pierAt }
      if (works(next)) return next
    }
  }
  return components
}

export function verifyRecipe(width, recipe) {
  const expected = bridgeRecipe(width, recipe.components, recipe.protect)
  for (const [k, value] of Object.entries(expected))
    if (k !== 'components' && recipe[k] !== value) throw new Error('部件桥参数与实际跨度或用料不符')
  return expected
}

// Move one physical plank in a single transaction. The end state, not an
// intermediate layout with both sets of supports, must fit the stone budget.
export function movePlank(site, parts, from, to) {
  const base = trial(site, parts)
  const places = ['pile', 'boards', 'deck']
  if (!places.includes(from) || !places.includes(to) || from === to)
    throw new Error('请选择两个不同的位置')
  if (!(from === 'pile' ? base.wood : parts[from])) throw new Error('这里没有木板')
  if (to === 'boards' && parts.boards === 6) throw new Error('石槽已经放满')
  if (to === 'deck' && parts.deck === base.width) throw new Error('两岸之间已经放满')
  const next = { ...parts }
  if (from !== 'pile') next[from]--
  if (to !== 'pile') next[to]++
  trial(site, next)
  return next
}

export function checkMass(kg) {
  if (!Number.isInteger(kg) || kg < 80 || kg > 2000)
    throw new Error('试载总重需为 80 至 2000 kg 的整数。')
  return kg
}

// Total mass includes the cart. A probe only reads the measured capacity;
// failure never removes boards or grants a new ability to the bridge.
export function loadProbe(capacity, kg) {
  checkMass(kg)
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > 1600)
    throw new Error('桥梁承重数据异常。')
  const margin = capacity - kg
  const message = !capacity
    ? '桥面未合龙，不能试载。'
    : '总重 ' +
      kg +
      ' kg，' +
      (margin < 0
        ? '超载 ' + -margin + ' kg，禁止上桥。'
        : margin
          ? '可通过，余量 ' + margin + ' kg。'
          : '恰好达到承重上限，可通过。')
  return { ok: margin >= 0, margin, message }
}

// Recheck the whole target against a measured trial, including its shape.
// A successful load test alone cannot prove a boat fits through the opening.
export function checkCrossing(t, parts, kg, limits) {
  const load = loadProbe(t.load, kg)
  const failures = []
  if (!load.ok) failures.push(load.message)
  if (limits?.boat && t.walk && !t.boat) {
    const gaps = [
      t.channel < 3 && '航道差 ' + (3 - t.channel) + ' 米',
      t.clearance < 1.5 && '净空差 ' + (1.5 - t.clearance) + ' 米',
    ]
    failures.push('当前桥洞不满足通船条件，' + gaps.filter(Boolean).join('、') + '。')
  }
  if (limits?.noPier && parts.pier) failures.push('本次试载要求不设墩。')
  if (limits?.noBeam && parts.beam) failures.push('本次试载要求不加梁。')
  return { ok: !failures.length, margin: load.margin, failures }
}
