import { trial } from './workbench.js'
import { replayWater } from './drafts.js'
import { predictWater, validateWaterOptions } from './water-planner.js'
import { waterGoals } from './water-skills.js'

function check(condition) {
  if (!condition) throw new Error('水渠候选或推荐编号无效')
}
function count(n, max) {
  check(Number.isSafeInteger(n) && n >= 0 && n <= max)
  return n
}

// Only the present pools, free materials, player settings and bounded future
// touches cross the HTTP boundary. No notebook, saved names or previous actions.
export function waterRequest(site, parts, water, options, rows, preference) {
  const { state } = replayWater(site, parts, water)
  const { inner, outer } = state.actual
  const { wood, stone } = trial(site, { ...parts, boards: state.boards })
  const { goal, seconds, tide, at } = options
  const candidates = rows.map((row) => {
    const touches = []
    let second = 1
    for (const a of row.sequence) {
      if (a === 'tick') second++
      else touches.push(a === 'insert' ? second : -second)
    }
    return { touches, learned: !!row.source }
  })
  return {
    preference,
    inner,
    outer,
    wood,
    stone,
    boards: state.boards,
    leaky: state.leaky,
    goal,
    seconds,
    tide,
    at,
    candidates,
  }
}

// Reconstruct each outcome from the small numerical description. Bridge
// components are already paid for, so only channel materials are available.
export function waterContext(request) {
  const { preference, inner, outer, wood, stone, boards, leaky, goal, seconds, tide, at, candidates } =
    request
  validateWaterOptions({ goal, seconds, tide, at })
  check(typeof preference === 'string' && preference.trim() && preference.length <= 240)
  check(Array.isArray(candidates) && candidates.length >= 2 && candidates.length <= 13)
  count(boards, 6)
  count(wood, 32 - boards)
  count(stone, boards ? 14 : 16)
  count(inner, 3000)
  count(outer, 3000)
  check(typeof leaky === 'boolean')
  const site = { station: 0, wood: wood + boards, stone: stone + (boards ? 2 : 0) }
  const parts = { deck: 0, boards, inner: 0, outer: 0, pier: false, beam: false, raised: false }
  const start = {
    actual: { inner, outer },
    reference: { inner, outer },
    boards,
    original: boards,
    leaky,
    exchange: 0,
    initial: inner + outer,
    seconds: 0,
  }
  const plans = candidates.map(({ touches, learned }, index) => {
    check(typeof learned === 'boolean' && Array.isArray(touches) && touches.length <= (learned ? 12 : 2))
    check(index === candidates.length - 1 ? !touches.length && !learned : touches.length > 0)
    const sequence = []
    let time = 1
    for (const t of touches) {
      check(Number.isInteger(t) && Math.abs(t) >= time && Math.abs(t) <= seconds)
      while (time < Math.abs(t)) {
        sequence.push('tick')
        time++
      }
      sequence.push(t > 0 ? 'insert' : 'remove')
    }
    while (time++ <= seconds) sequence.push('tick')
    const row = predictWater(site, parts, start, { actions: [] }, { seconds, tide, at }, sequence)
    return {
      index,
      learned,
      touches,
      cost: row.cost,
      peak: row.peak,
      final: row.final,
      endBoards: row.boards,
      minWood: row.minWood,
    }
  })
  return {
    preference: preference.trim(),
    target: waterGoals[goal],
    inner,
    outer,
    boards,
    wood,
    stone,
    leaky,
    seconds,
    tide,
    tideSecond: tide === 'none' ? null : at + 1,
    plans,
  }
}

export function readAdvice(answer, size) {
  check(
    answer &&
      typeof answer === 'object' &&
      Object.keys(answer).every((k) => k === 'index' || k === 'reason'),
  )
  if (answer.index !== null) count(answer.index, size - 1)
  check(typeof answer.reason === 'string' && answer.reason.trim() && answer.reason.length <= 240)
  return { index: answer.index, reason: answer.reason.trim() }
}
