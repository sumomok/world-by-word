import { checkSwitches, readLayoutRecord } from './layout-records.js'
import { compareLayouts } from './layout-run.js'

export const layoutGoals = Object.freeze({
  peak: '压低内水峰值',
  walking: '延长行人通行',
  driving: '延长货车通行',
})

function gain({ a, b }, goal) {
  return goal === 'peak' ? a.peak - b.peak : b[goal] - a[goal]
}
function requireSameFinish({ a, b }) {
  for (const key of ['boards', 'deck', 'beam', 'pier', 'raised']) {
    if (a.run.parts[key] !== b.run.parts[key])
      throw new Error('两组最终部件不同。先让两组以相同布置收尾，再比较操作次序。')
  }
}
const withoutTide = (actions) => actions.filter((step) => step !== 'rise' && step !== 'fall')

// The original pair alone determines the preferred route. Changing the
// environment must never silently swap a failed skill with its control.
export function learnLayout(raw, goal) {
  if (typeof goal !== 'string' || !Object.hasOwn(layoutGoals, goal)) throw new Error('请选择试摆目标。')
  const { record, source } = readLayoutRecord(raw)
  requireSameFinish(source)
  const diff = gain(source, goal)
  if (!diff) throw new Error('原试摆在这个目标上持平，无法学出更好的次序。')
  const winner = diff > 0 ? 'b' : 'a'
  const control = winner === 'b' ? 'a' : 'b'
  if (!source[winner].moves) throw new Error('原试摆保持不动更好，无需学习部件操作。')
  // Elapsed time is retained. Exchange events belong only to the test fixture.
  return {
    record,
    goal,
    winner,
    control,
    improvement: Math.abs(diff),
    sequence: withoutTide(record[winner]),
    baseline: withoutTide(record[control]),
  }
}

export function previewLayoutSkill(raw, goal, site, parts, leaky, weather = 'recorded') {
  if (!['recorded', 'steady'].includes(weather)) throw new Error('未知的水情假设。')
  if (typeof leaky !== 'boolean') throw new Error('板缝设置无效。')
  const learned = learnLayout(raw, goal)
  const { record, winner, control, sequence, baseline } = learned
  checkSwitches(record, parts)
  const left = weather === 'recorded' ? record[control] : baseline
  const right = weather === 'recorded' ? record[winner] : sequence
  const target = compareLayouts(site, parts, leaky, left, right)
  requireSameFinish(target)
  const improvement = gain(target, goal)
  const unit = goal === 'peak' ? ' L' : ' 秒'
  const reason =
    improvement < 0
      ? '效果反转，目标恶化 ' + -improvement + unit + '。'
      : improvement === 0
        ? '效果消失，两种次序在当前目标上持平。'
        : ''
  const result = { learned, target, improvement, reason }
  // Only a strictly better strategy has a runnable pair. The raw experiment
  // stays available for manual inspection regardless of the outcome.
  return reason ? result : { ...result, plan: { left, right } }
}
