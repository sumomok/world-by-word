import { createGame, observe, step, limit } from './engine.js'

// Recompute every frame; no snapshots, private policies or prompts in the file.
export function replay(tape) {
  if (tape?.version !== 1 || !Array.isArray(tape.rounds) || tape.rounds.length > limit)
    throw Error('无效战报')
  const g = createGame(tape.seed)
  const frames = []
  function frame(actions, late = []) {
    frames.push({ state: observe(g, 'defend'), supply: { ...g.stock }, actions, late })
  }
  frame(null)
  for (const { actions, late } of tape.rounds) {
    if (!Array.isArray(actions) || actions.length !== 2) throw Error('战报缺少指令')
    step(g, ...actions)
    frame(actions, late)
  }
  if (
    !g.result ||
    g.result.winner !== tape.result?.winner ||
    g.result.reason !== tape.result?.reason
  )
    throw Error('战报结局不符')
  return frames
}

export function summarize(tape) {
  const frames = replay(tape)
  return {
    seed: tape.seed,
    ...tape.result,
    turns: tape.rounds.length,
    events: frames
      .filter((f) => f.state.last?.event)
      .map((f) => [f.state.tick, f.state.last.event, f.state.front]),
    attack: frames.map((f) => f.supply.attack),
    defend: frames.map((f) => f.supply.defend),
    late: frames.reduce((n, f) => n + f.late.length, 0),
  }
}
