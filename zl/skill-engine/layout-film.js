import { firstTrial } from './workbench.js'
import { replayLayout } from './layout-run.js'

// Built-in example, kept outside the twelve personal record slots.
export function layoutExample() {
  const site = { station: 5, wood: 8, stone: 16 }
  const ticks = Array(3).fill('tick')
  const tide = ['rise', ...ticks, 'fall', 'fall', 'fall']
  const move = Array(4).fill('boards>deck')
  return {
    version: 1,
    name: '退水再铺桥',
    note: 'A 先铺桥。B 在涨水前加高挡板，退水后再铺桥。看看第 3 秒末，哪边能过人，哪边积水少？',
    site,
    parts: firstTrial(site),
    leaky: false,
    a: [...move, ...tide, ...ticks],
    b: ['deck>boards', ...tide, 'boards>deck', ...move, ...ticks],
  }
}

// A frame is the state at the end of the same simulated second. Actions
// following the last tick never count as another second of usable bridge.
export function layoutFrames(site, parts, leaky, record) {
  function track(actions) {
    const frames = []
    const result = replayLayout(site, parts, leaky, actions, (run, index) => frames.push({ run, index }))
    return { frames, result }
  }
  const a = track(record.a),
    b = track(record.b)
  if (
    !a.result.seconds ||
    a.result.schedule.length !== b.result.schedule.length ||
    a.result.schedule.some((event, index) => event !== b.result.schedule[index])
  )
    throw new Error('两组水情或时长不一致。')
  const frames = a.frames.map(({ run, index }, i) => ({
    a: run,
    b: b.frames[i].run,
    actionsA: record.a.slice(i ? a.frames[i - 1].index : 0, index),
    actionsB: record.b.slice(i ? b.frames[i - 1].index : 0, b.frames[i].index),
  }))
  if (a.frames.at(-1).index !== record.a.length || b.frames.at(-1).index !== record.b.length) {
    frames.push({
      a: a.result.run,
      b: b.result.run,
      after: true,
      actionsA: record.a.slice(a.frames.at(-1).index),
      actionsB: record.b.slice(b.frames.at(-1).index),
    })
  }
  return frames
}
