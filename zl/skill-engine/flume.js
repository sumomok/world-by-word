// Two 1 m² cells. In this game 1 litre changes the level by 1 mm.
// Integer volumes allow exact accounting even when players reverse the tide.
import { trial } from './workbench.js'

const capacity = 3000
function check(n, max) {
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw new Error('试验渠参数无效')
  return n
}
export function flux(pool, boards, leaky = false) {
  const inner = check(pool.inner, capacity),
    outer = check(pool.outer, capacity)
  const crest = 500 * check(boards, 6)
  if (typeof leaky !== 'boolean') throw new Error('板缝设置无效')
  const high = Math.max(inner, outer),
    low = Math.min(inner, outer)
  const limit = Math.floor((high - low) / 2)
  // Water can cross the crest only while above it. Seams between submerged
  // boards each pass at most one litre per tick, even after overtopping stops.
  const excess = Math.max(0, high - Math.max(crest, low))
  const spill = Math.min(limit, 120, Math.ceil(excess / 4))
  const seams = Math.max(0, Math.min(boards - 1, Math.floor((high - 1) / 500)))
  const leak = leaky ? Math.min(limit - spill, seams) : 0
  const net = spill + leak
  return { spill, leak, outward: net === 0 ? 0 : inner > outer ? net : -net }
}
export function beginFlume(site, parts, leaky = false) {
  trial(site, parts)
  const inner = parts.inner * 500,
    outer = parts.outer * 500
  flux({ inner, outer }, parts.boards, leaky)
  return {
    actual: { inner, outer },
    reference: { inner, outer },
    initial: inner + outer,
    exchange: 0,
    seconds: 0,
    boards: parts.boards,
    original: parts.boards,
    leaky,
  }
}
function step(pool, boards, leaky) {
  const { outward } = flux(pool, boards, leaky)
  return { inner: pool.inner - outward, outer: pool.outer + outward }
}
export function adjustFlume(site, parts, state, action) {
  const { actual, reference, boards, original, leaky } = state
  if (action === 'insert' || action === 'remove') {
    const next = boards + (action === 'insert' ? 1 : -1)
    if (next < 0 || next > 6) throw new Error(next < 0 ? '没有挡板可抽' : '石槽最多容纳 6 块板')
    trial(site, { ...parts, boards: next })
    return { ...state, boards: next }
  }
  if (action === 'rise' || action === 'fall') {
    const delta = action === 'rise' ? 500 : -500
    // Give both experiments exactly the same external water exchange.
    if ([actual, reference].some((p) => p.outer + delta < 0 || p.outer + delta > capacity))
      throw new RangeError('试验或对照的外河水量已到边界，无法同时调节 500 升。')
    return {
      ...state,
      exchange: state.exchange + delta,
      actual: { ...actual, outer: actual.outer + delta },
      reference: { ...reference, outer: reference.outer + delta },
    }
  }
  if (action !== 'tick') throw new Error('未知试验渠操作')
  return {
    ...state,
    seconds: state.seconds + 1,
    actual: step(actual, boards, leaky),
    reference: step(reference, original, leaky),
  }
}

// Counterfactuals start from the live pool. Do not compare with the original
// control here: it can already have a different water level.
export function forecast(site, parts, state) {
  return ['remove', 'hold', 'insert'].map((action) => {
    let next
    try {
      next = action === 'hold' ? state : adjustFlume(site, parts, state, action)
    } catch (error) {
      return { action, reason: error.message }
    }
    for (let i = 0; i < 10; i++) next = adjustFlume(site, parts, next, 'tick')
    return {
      action,
      boards: next.boards,
      inner: next.actual.inner,
      delta: next.actual.inner - state.actual.inner,
    }
  })
}
