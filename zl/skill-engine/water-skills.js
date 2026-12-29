import { beginFlume, adjustFlume } from './flume.js'
import { readDraft, replayWater, draftActionLimit } from './drafts.js'
import { trial } from './workbench.js'

export const waterGoals = Object.freeze({
  peak: '压低内渠峰值',
  drain: '减少内渠最终水量',
  store: '增加内渠最终水量',
})
const intervention = (a) => a === 'insert' || a === 'remove'

// In the control, the same pool starts at the same level, receives every
// external exchange at the same instant and keeps its original boards.
function evaluate(site, parts, initial, actions, goal) {
  let state = initial
  let peak = state.actual.inner,
    baselinePeak = peak
  let minWood = trial(site, { ...parts, boards: state.boards }).wood
  let maxBoards = state.boards
  for (const action of actions) {
    try {
      state = adjustFlume(site, parts, state, action)
    } catch (e) {
      throw new Error('第 ' + state.seconds + ' 秒 · ' + e.message)
    }
    if (intervention(action)) {
      minWood = Math.min(minWood, trial(site, { ...parts, boards: state.boards }).wood)
      maxBoards = Math.max(maxBoards, state.boards)
    }
    peak = Math.max(peak, state.actual.inner)
    baselinePeak = Math.max(baselinePeak, state.reference.inner)
  }
  const final = state.actual.inner,
    baseline = state.reference.inner
  const gain =
    goal === 'peak' ? baselinePeak - peak : goal === 'store' ? final - baseline : baseline - final
  return {
    peak,
    baselinePeak,
    final,
    baseline,
    gain,
    seconds: state.seconds,
    initialBoards: initial.boards,
    boards: state.boards,
    maxBoards,
    minWood,
  }
}

export function learnWater(site, parts, water, goal, name) {
  if (typeof goal !== 'string' || !Object.hasOwn(waterGoals, goal)) throw new Error('请选择水量目标')
  const sample = readDraft({ version: 1, time: 0, name, note: '', site, parts, water })
  const actions = sample.water.actions
  const last = actions.lastIndexOf('tick')
  if (last < 0 || !actions.slice(0, last).some(intervention))
    throw new Error('请抽插挡板后至少走一秒，再检查效果。')
  // Inputs after the final observation have no evidence for their effect.
  actions.length = last + 1
  const start = beginFlume(sample.site, sample.parts, sample.water.leaky)
  const evidence = evaluate(sample.site, sample.parts, start, actions, goal)
  if (evidence.gain <= 0)
    throw new Error('与不动挡板相比，未能' + waterGoals[goal] + '。可另存为实验草稿。')
  const record = {
    version: 1,
    name: sample.name,
    goal,
    site: sample.site,
    parts: sample.parts,
    water: sample.water,
  }
  const sequence = actions.filter((a) => a === 'tick' || intervention(a))
  return { record, evidence, sequence }
}

export function readWaterSkill(raw) {
  if (raw?.version !== 1) throw new Error('不支持的水渠技能版本')
  return learnWater(raw.site, raw.parts, raw.water, raw.goal, raw.name)
}

export function previewWater(raw, site, parts, water) {
  const learned = readWaterSkill(raw)
  const { state } = replayWater(site, parts, water)
  if (water.actions.length + learned.sequence.length > draftActionLimit)
    throw new Error('记录过长，请先另存草稿并重置水槽。')
  // Restart only the comparison at the current instant. Keep the actual flow
  // and its original control intact in the appended experiment log.
  const start = {
    ...state,
    original: state.boards,
    reference: state.actual,
    seconds: 0,
    initial: state.actual.inner + state.actual.outer,
    exchange: 0,
  }
  const result = evaluate(site, parts, start, learned.sequence, learned.record.goal)
  const reason =
    result.gain > 0
      ? ''
      : result.gain === 0
        ? '与保持当前挡板相比，效果消失。'
        : '效果反转，目标恶化 ' + -result.gain + ' L。'
  if (reason) return { result, reason }
  const next = { leaky: water.leaky, actions: [...water.actions, ...learned.sequence] }
  return { result, water: next, flow: replayWater(site, parts, next) }
}

export function describeSequence(sequence) {
  const changes = []
  let t = 0
  for (const action of sequence) {
    if (action === 'tick') {
      t++
      continue
    }
    const prev = changes.at(-1)
    if (prev?.time === t && prev.action === action) prev.count++
    else changes.push({ time: t, action, count: 1 })
  }
  return (
    changes
      .map(
        ({ time, action, count }) =>
          time + ' 秒' + (action === 'remove' ? '抽 ' : '插 ') + count + ' 块',
      )
      .join(' → ') +
    ' → ' +
    t +
    ' 秒观察'
  )
}

// Scan starting levels, preserving the live board count and seams. Never write
// the sampled water levels back to the running channel.
export function waterMap(raw, site, parts, water) {
  const { record, sequence } = readWaterSkill(raw)
  const { state } = replayWater(site, parts, water)
  const cells = []
  for (let inner = 6; inner >= 0; inner--)
    for (let outer = 0; outer <= 6; outer++) {
      const setup = { ...parts, boards: state.boards, inner, outer }
      const start = beginFlume(site, setup, state.leaky)
      const result = evaluate(site, setup, start, sequence, record.goal)
      cells.push({ inner: inner / 2, outer: outer / 2, ...result })
    }
  return cells
}
