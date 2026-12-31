import { match, issue, step, snapshot, playback } from './match.js'
import { player } from './player.js'
import { openings, HZ, kinds } from './rules.js'

// Only accepted commands appear in the observer's overlay. Never project
// the opponent's recent instructions into a player's view.
function annotate(g, side) {
  const frame = snapshot(g, side)
  frame.orders = []
  for (let i = g.log.length - 1; i >= 0 && g.log[i].tick >= g.tick - 15; i--) {
    const { s, tick, x, y, action } = g.log[i]
    if (side !== null && s !== side) continue
    const { op, type, ids } = action
    const name = type ? kinds[type].name : ''
    const label = {
      move: '移动',
      push: '攻击移动',
      gather: '采矿',
      attack: '集火',
      rally: '集结',
      train: '训练' + name,
      build: '建造' + name,
      stop: '停止',
    }[op]
    frame.orders.push({
      s,
      tick,
      x,
      y,
      ids: [...ids],
      op,
      label: label + (ids.length > 1 ? ' ×' + ids.length : ''),
    })
  }
  return frame
}
export function review(completed) {
  if (!completed.end) throw Error('仅能回看已结束的比赛')
  const { log, seed, tick: duration } = completed
  let tape = playback(seed, log)
  return {
    duration,
    get world() {
      return tape.world
    },
    view(side) {
      const frame = annotate(tape.world, side)
      frame.intent = [0, 1].map(
        (s) =>
          frame.orders.find((o) => o.s === s)?.label || (side === null || side === s ? '执行中' : null),
      )
      return frame
    },
    advance() {
      tape.advance()
    },
    seek(tick) {
      if (!Number.isInteger(tick) || tick < 0 || tick > duration) throw Error('时间无效')
      if (tick < tape.world.tick) tape = playback(seed, log)
      while (!tape.world.end && tape.world.tick < tick) tape.advance()
    },
    command() {
      return '回放中不能下令'
    },
  }
}
export function createSession(config) {
  const { styles, seed, human } = config
  if (
    !Array.isArray(styles) ||
    styles.length !== 2 ||
    styles.some((x) => !openings.includes(x)) ||
    ![0, 1, null].includes(human)
  )
    throw Error('对局设置无效')
  const world = match(seed)
  const bots = styles.map((style, s) => (s === human ? null : player(s, style, seed)))
  const failed = []
  function advance() {
    if (world.end) return
    if (world.tick % (HZ / 2) === 0) {
      const decisions = bots.map((bot, s) => (bot ? bot.decide(snapshot(world, s)) : []))
      for (let s = 0; s < 2; s++)
        for (const action of decisions[s]) {
          const error = issue(world, s, action)
          if (error) failed.push({ tick: world.tick, action, error, s })
        }
    }
    step(world)
  }
  function view(side) {
    if (human !== null) side = human
    const v = annotate(world, side)
    v.intent = bots.map((bot, s) =>
      side === null || s === side ? (bot ? bot.intent() : '手动指挥') : null,
    )
    return v
  }
  const command = (action) => (human === null ? '观战席不能下令' : issue(world, human, action))
  return { world, advance, view, command, failed }
}
