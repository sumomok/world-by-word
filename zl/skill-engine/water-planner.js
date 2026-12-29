import { readWaterSkill, waterGoals } from './water-skills.js'
import { adjustFlume } from './flume.js'
import { replayWater, draftActionLimit } from './drafts.js'
import { trial } from './workbench.js'

const move = (a) => a === 'remove' || a === 'insert'
const score = (goal, entry) =>
  goal === 'peak' ? -entry.peak : goal === 'store' ? entry.final : -entry.final

export function validateWaterOptions({ goal, seconds, tide, at }) {
  if (typeof goal !== 'string' || !Object.hasOwn(waterGoals, goal)) throw new Error('请选择水渠目标')
  if (![5, 10, 20].includes(seconds)) throw new Error('试验时长无效')
  if (!['none', 'rise', 'fall'].includes(tide) || !Number.isInteger(at) || at < 0 || at >= seconds)
    throw new Error('请选择有效的涨退水时刻')
}

// Interventions happen immediately before each tick. Every trial receives
// exactly the same tide, including the independent no-action baseline.
export function predictWater(site, parts, start, water, options, sequence) {
  const { tide, at, seconds } = options
  const actions = []
  let state = start
  const series = [start.actual.inner]
  let minWood = trial(site, { ...parts, boards: state.boards }).wood
  let time = 0
  for (const operation of sequence) {
    if (operation === 'tick') {
      if (tide !== 'none' && time === at) {
        state = adjustFlume(site, parts, state, tide)
        actions.push(tide)
      }
      time++
    }
    state = adjustFlume(site, parts, state, operation)
    actions.push(operation)
    if (operation === 'tick') series.push(state.actual.inner)
    else minWood = Math.min(minWood, trial(site, { ...parts, boards: state.boards }).wood)
  }
  if (time !== seconds || actions.length + water.actions.length > draftActionLimit)
    throw new Error('水渠记录超过上限，请先保存草稿并重置水槽。')
  return {
    actions,
    sequence,
    series,
    minWood,
    boards: state.boards,
    peak: Math.max(...series),
    final: state.actual.inner,
    cost: sequence.filter(move).length,
  }
}

export function planWater(site, parts, water, options, records = []) {
  validateWaterOptions(options)
  const { goal, seconds } = options
  const { state } = replayWater(site, parts, water)
  const idle = Array(seconds).fill('tick')
  const baseline = predictWater(site, parts, state, water, options, idle)
  const result = []
  const reasons = new Set()
  const best = new Map()
  const learned = []
  const value = score(goal, baseline)
  function consider(sequence, source) {
    let option
    try {
      option = predictWater(site, parts, state, water, options, sequence)
    } catch (e) {
      reasons.add(e.message)
      return null
    }
    const gain = score(goal, option) - value
    if (gain <= 0) return null
    const entry = { ...option, gain, source }
    const previous = best.get(entry.cost)
    if (!previous || gain > previous.gain || (gain === previous.gain && source && !previous.source))
      best.set(entry.cost, entry)
    return entry
  }
  // All zero, one or two touches, including two touches in the same second.
  for (let i = 0; i < seconds; i++)
    for (const first of ['remove', 'insert']) {
      const one = idle.toSpliced(i, 0, first)
      consider(one, null)
      for (let j = i; j < seconds; j++)
        for (const second of ['remove', 'insert']) {
          if (j === i && second !== first) continue
          consider(one.toSpliced(j + 1, 0, second), null)
        }
    }
  // A recorded sequence can take more touches. Only its intervention times
  // are reusable. Its original tide never becomes a new external input.
  for (const raw of records.slice(0, 16)) {
    let skill
    try {
      skill = readWaterSkill(raw)
    } catch {
      continue
    }
    const { sequence, record, evidence } = skill
    const duration = evidence.seconds
    if (duration > seconds || sequence.length - duration > 12) {
      learned.push({ name: record.name, reason: duration > seconds ? '超过时限' : '超过 12 次抽插' })
      continue
    }
    let gain = 0
    for (let delay = 0; delay + duration <= seconds; delay++) {
      const candidate = idle.toSpliced(delay, duration, ...sequence)
      const entry = consider(candidate, { name: record.name, delay })
      if (entry) gain = Math.max(gain, entry.gain)
    }
    learned.push({ name: record.name, gain })
  }
  let gain = 0
  for (const entry of [...best.values()].sort((a, b) => a.cost - b.cost)) {
    if (entry.gain > gain) {
      result.push(entry)
      gain = entry.gain
    }
  }
  return { baseline, choices: result.reverse(), learned, reasons: [...reasons] }
}

// Accept a selection only if the same result can still be derived. Never take
// a caller-supplied sequence as an executable instruction.
export function applyWaterPlan(site, parts, water, options, records, selection) {
  const plan = planWater(site, parts, water, options, records)
  const choice = [plan.baseline, ...plan.choices].find(
    (row) => JSON.stringify(row) === JSON.stringify(selection),
  )
  if (!choice) throw new Error('预演条件已变化，请重新规划。')
  const next = { leaky: water.leaky, actions: [...water.actions, ...choice.actions] }
  return { water: next, flow: replayWater(site, parts, next) }
}
