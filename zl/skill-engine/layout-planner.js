import { replayLayout } from './layout-run.js'
import { previewLayoutSkill } from './layout-skills.js'

const tide = (step) => step === 'rise' || step === 'fall'
const value = (row, key) => (key === 'peak' ? -row.peak : row[key])

// Group changes by the second at which they happen. Moving one group as a
// whole preserves the order of the parts, even when two groups coincide.
function* timings(actions) {
  const slots = [[]]
  for (const step of actions) {
    if (step === 'tick') slots.push([])
    else slots.at(-1).push(step)
  }
  const occupied = slots.flatMap((row, i) => (row.some((x) => !tide(x)) ? [i] : []))
  for (const [i, from] of occupied.entries()) {
    const batch = slots[from].filter((step) => !tide(step))
    const low = occupied[i - 1] ?? 0,
      high = occupied[i + 1] ?? slots.length - 1
    for (let to = low; to <= high; to++) {
      if (to === from) continue
      const right = []
      for (const [second, steps] of slots.entries()) {
        if (second) right.push('tick')
        if (second === to && from < to) right.push(...batch)
        right.push(...(second === from ? steps.filter(tide) : steps))
        if (second === to && from > to) right.push(...batch)
      }
      yield { right, shift: { from, to, count: batch.length } }
    }
  }
}

export function planLayout(raw, site, parts, leaky, { goal, weather, metric, limit }) {
  if (!(goal === 'peak' ? ['walking', 'driving'].includes(metric) : metric === 'peak'))
    throw new Error('请选择不同于主目标的通行或水量条件。')
  const preview = previewLayoutSkill(raw, goal, site, parts, leaky, weather)
  if (!preview.plan) throw new Error(preview.reason)
  const {
    plan: { left, right },
    target: { a, b },
    learned,
  } = preview
  if (b.seconds > 60 || right.length > 256)
    throw new Error('调整时机支持最多 60 秒、256 步。仍可按原时机试用。')
  const max = metric === 'peak' ? 3000 : b.seconds
  if (!Number.isInteger(limit) || limit < 0 || limit > max)
    throw new Error('请填写 0 至 ' + max + ' 之间的整数。')
  const bound = metric === 'peak' ? -limit : limit
  let best = value(b, metric),
    tried = 0,
    blocked = 0
  const eligible = []
  function consider(actions, shift, row) {
    const improvement = value(row, goal) - value(a, goal)
    if (improvement <= 0) return
    best = Math.max(best, value(row, metric))
    if (value(row, metric) < bound) return
    const distance = shift ? Math.abs(shift.to - shift.from) : 0
    eligible.push({ right: actions, shift, row, improvement, distance })
  }
  consider(right, null, b)
  for (const candidate of timings(right)) {
    tried++
    try {
      consider(candidate.right, candidate.shift, replayLayout(site, parts, leaky, candidate.right))
    } catch (e) {
      if (!(e.cause instanceof RangeError)) throw e
      blocked++
    }
  }
  // Keep the frontier and the unmodified example if it still meets the
  // requested bound. Prefer the smallest time shift among equivalent scores.
  eligible.sort(
    (x, y) =>
      y.improvement - x.improvement ||
      value(y.row, metric) - value(x.row, metric) ||
      x.distance - y.distance,
  )
  let previous = -Infinity
  const options = eligible.filter((x) => {
    const score = value(x.row, metric)
    if (score <= previous) return !x.shift
    previous = score
    return true
  })
  const reason = options.length
    ? ''
    : '这批试法无法同时满足两项目标。保持主目标改善时，' +
      (metric === 'peak'
        ? '峰值最低 ' + -best + ' L。'
        : (metric === 'walking' ? '行人' : '货车') + '最多通行 ' + best + ' 秒。')
  return { learned, left, control: a, original: b, options, tried, blocked, reason }
}
