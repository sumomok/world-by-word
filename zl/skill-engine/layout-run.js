import { movePlank, trial } from './workbench.js'
import { adjustFlume, beginFlume, flux } from './flume.js'

// The static levels stay in parts for transfer back to the bench. Only the
// independent pair of pools tracks elapsed time and external water exchange.
export function beginLayout(site, parts, leaky = false) {
  return { parts: { ...parts }, water: beginFlume(site, parts, leaky) }
}

export function stepLayout(site, { parts, water }, action) {
  if (water.boards !== parts.boards) throw new Error('石槽与水池的板数不一致')
  if (['tick', 'rise', 'fall'].includes(action))
    return { parts, water: adjustFlume(site, parts, water, action) }
  if (['beam', 'pier', 'raised'].includes(action)) {
    const next = { ...parts, [action]: !parts[action] }
    trial(site, next)
    return { parts: next, water }
  }
  if (typeof action !== 'string' || !/^(boards|deck|pile)>(boards|deck|pile)$/.test(action))
    throw new Error('未知的摆放操作')
  const [from, to] = action.split('>')
  const next = movePlank(site, parts, from, to)
  // Validate the final arrangement as a unit, without charging a second plank.
  return { parts: next, water: { ...water, boards: next.boards } }
}

export function layoutReading(site, { parts, water }) {
  const { actual, reference, boards, leaky } = water
  const { outward, leak } = flux(actual, boards, leaky)
  return {
    ...trial(site, parts),
    flow: outward === 0 ? '静水' : outward > 0 ? '向外排水' : '外水倒灌',
    outward,
    leak,
    delta: actual.inner - reference.inner,
  }
}

// The slider retains 60 undo positions. The evidence must instead start at the
// original state, even after the first visible point has scrolled out of view.
export const layoutLimit = 4096
export function appendLayoutAction(previous, action) {
  if (action === 'reset') return null
  if (previous?.overflow || previous?.length === layoutLimit) return { overflow: true }
  return { previous, action, length: (previous?.length ?? 0) + 1 }
}
export function layoutActions(tail) {
  if (tail?.overflow) throw new Error('超过 4096 步，回到起点后可重新记录。')
  const actions = []
  for (let node = tail; node; node = node.previous) actions.push(node.action)
  return actions.reverse()
}

const external = new Set(['tick', 'rise', 'fall'])
export function replayLayout(site, original, leaky, actions, observe) {
  if (!Array.isArray(actions) || actions.length > layoutLimit)
    throw new Error('摆放记录无效或超过 4096 步')
  let run = beginLayout(site, original, leaky)
  observe?.(run, 0)
  const levels = [run.water.actual.inner],
    schedule = []
  let walking = 0,
    driving = 0
  for (const [index, action] of actions.entries()) {
    try {
      run = stepLayout(site, run, action)
    } catch (error) {
      throw new Error('试摆第 ' + (index + 1) + ' 步 · ' + error.message, { cause: error })
    }
    if (external.has(action)) schedule.push(action)
    if (action === 'tick') {
      const t = trial(site, run.parts)
      if (t.walk) walking++
      if (t.cart) driving++
      levels.push(run.water.actual.inner)
      observe?.(run, index + 1)
    }
  }
  const end = layoutReading(site, run)
  return {
    run,
    schedule,
    levels,
    seconds: run.water.seconds,
    peak: Math.max(...levels),
    inner: levels.at(-1),
    walking,
    driving,
    load: end.load,
    moves: actions.length - schedule.length,
  }
}

// Replay A and B from the same conditions. A net change in external water is
// insufficient: the order and timing of every rise and fall must also agree.
export function compareLayouts(site, original, leaky, left, right) {
  const a = replayLayout(site, original, leaky, left)
  const b = replayLayout(site, original, leaky, right)
  const mismatch = b.schedule.findIndex((action, i) => a.schedule[i] !== action)
  const next = mismatch < 0 ? a.schedule[b.schedule.length] : undefined
  const matched = mismatch < 0 && !next
  return { a, b, matched, next, mismatch }
}

// Validate the recorded experiment before changing any boundary conditions.
// Yield one case at a time so that a long test can be cancelled between cells.
export function* layoutLevels(site, original, leaky, left, right, testLeaky = leaky) {
  const baseline = compareLayouts(site, original, leaky, left, right)
  if (!baseline.matched || !baseline.a.seconds) throw new Error('请先完成两次相同水情和时长的试摆。')
  for (let inner = 0; inner <= 6; inner++) {
    for (let outer = 0; outer <= 6; outer++) {
      const parts = { ...original, inner, outer }
      let branch = 'A'
      try {
        const a = replayLayout(site, parts, testLeaky, left)
        branch = 'B'
        const b = replayLayout(site, parts, testLeaky, right)
        yield { inner, outer, a, b }
      } catch (error) {
        if (!(error.cause instanceof RangeError)) throw error
        yield { inner, outer, reason: branch + ' · ' + error.message }
      }
    }
  }
}
