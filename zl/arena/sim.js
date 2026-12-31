import { createGame, lanes, legalActions, observe, step } from '../duel/engine.js'
import { pilot, presets } from '../duel/policy.js'

export const DEFAULT = Object.freeze({
  reserve: 40,
  brace: 40,
  sortie: 40,
  priority: 1,
  reclaim: true,
})
const keys = Object.keys(DEFAULT)
const opening = Object.freeze({ attack: 0, seed: 2 })

function exact(value, fields) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  )
}

function checked(config) {
  if (!exact(config, keys)) throw Error('战术必须且只能包含五项训练参数')
  const snapshot = { ...config }
  for (const key of keys) {
    const value = snapshot[key]
    if (key === 'reclaim') {
      if (typeof value !== 'boolean') throw Error('反夺开关只能是布尔值')
    } else if (!Number.isInteger(value) || value < 0 || value > (key === 'priority' ? 2 : 100))
      throw Error('战术参数越界 · ' + key)
  }
  return Object.freeze(snapshot)
}

// Only these two arguments originate from the referee. The post-game frames
// below also carry resolved enemy actions, and must never be used as input.
function choose(policy, state, legal) {
  const { front, walls, tide, supply, last } = state
  const wall = walls[front]
  const next = walls[front + 1]
  const pressure = last?.wall === front ? last.impacts : [0, 0, 0]
  const danger = (i) => 100 - wall.hp[i] + 2 * wall.water[i] + pressure[i]
  const lane = [0, 1, 2].sort((a, b) => danger(b) - danger(a))[0]
  const action = (type) => legal.find((a) => a.type === type && (a.lane == null || a.lane === lane))
  const decide = (type, why) => ({ order: action(type), why })

  // Reclaiming a lost priority wall can justify spending the last reserves.
  if (policy.reclaim && action('reclaim') && supply >= (policy.priority < front ? 25 : 60)) {
    return decide('reclaim', '补给尚有 ' + supply + '，趁退守窗口反夺' + walls[front - 1].name + '。')
  }
  const hp = wall.integrity + '%'
  const target = policy.priority === front + 1 ? 3 : 2
  if (
    policy.reserve > 0 &&
    wall.integrity <= policy.reserve &&
    action('reserve') &&
    next.garrison < target
  ) {
    return decide(
      'reserve',
      '行动前剩 ' + hp + '，达到 ' + policy.reserve + '% 增援线，预置兵力到' + next.name + '。',
    )
  }
  if (!action('brace')) return decide('hold', '补给仅剩 ' + supply + '，无法再加固，原地坚守。')
  if (wall.integrity <= policy.brace) {
    return decide(
      'brace',
      '行动前剩 ' + hp + '，触及 ' + policy.brace + '% 加固线，先稳住' + lanes[lane] + '。',
    )
  }

  // A predictable willingness score replaces the legacy pseudo-random sortie
  // roll. Only pressure actually seen at this wall can raise the risk.
  const peak = Math.max(...pressure)
  const priorityCost = peak > 0 && policy.priority === front ? 20 : 0
  const risk = Math.min(100, tide * 10 + peak * 2 + wall.water[lane] * 2 + priorityCost)
  if (policy.sortie > 0 && risk <= policy.sortie && action('sally')) {
    return decide(
      'sally',
      '潮位 ' + tide + '，出击风险 ' + risk + ' 不高于意愿 ' + policy.sortie + '，截击敌方补给。',
    )
  }
  const conserve = policy.priority > front && supply <= (policy.priority - front) * 16
  if (conserve && wall.integrity > 25)
    return decide('hold', '仅余 ' + supply + ' 补给，留给重点防线' + walls[policy.priority].name + '。')

  const prefix = !policy.sortie
    ? '停用出击'
    : !action('sally')
      ? '出击补给不足'
      : '出击风险 ' + risk + ' 偏高'
  return decide('brace', prefix + '，加固' + lanes[lane] + '（行动前 ' + wall.hp[lane] + '%）。')
}

// Exposed for controlled single-state exercises. It returns a proposal only.
// The referee validates both proposals atomically in step().
export function decideDefense(config, state, legal) {
  if (state?.side !== 'defend' || state.result || 'offense' in state || 'enemySupply' in state)
    throw Error('需要结算前的守方局部观测')
  return choose(checked(config), state, legal)
}

export function simulate(config = DEFAULT, scenario = opening) {
  const policy = checked(config)
  if (
    !exact(scenario, ['attack', 'seed']) ||
    !Number.isInteger(scenario.attack) ||
    scenario.attack < 0 ||
    scenario.attack >= presets.attack.length ||
    !Number.isInteger(scenario.seed) ||
    scenario.seed < 0 ||
    scenario.seed > 7
  )
    throw Error('请选择已登记的攻方和潮相 0–7')
  const game = createGame(scenario.seed)
  const rival = pilot('attack', presets.attack[scenario.attack])
  let view = observe(game, 'defend')
  const frames = [
    {
      ...view,
      order: null,
      offense: null,
      why: '开战前，重点守护' + view.walls[policy.priority].name + '。',
      enemySupply: game.stock.attack,
    },
  ]
  let firstReserve = 0,
    breaches = 0,
    sallies = 0
  while (!game.result) {
    // Freeze both decisions on the same turn, then let the duel referee
    // validate and resolve. Re-evaluate the rival even on counterfactual runs.
    const offense = rival.decide(observe(game, 'attack'), legalActions(game, 'attack'))
    const { order, why } = choose(policy, view, legalActions(game, 'defend'))
    step(game, offense, order)
    view = observe(game, 'defend')
    if (!firstReserve && order.type === 'reserve') firstReserve = game.tick
    if (order.type === 'sally') sallies++
    if (view.last.event === 'breach') breaches++
    frames.push({ ...view, order, offense, why, enemySupply: game.stock.attack })
  }
  return { frames, ...game.result, turns: game.tick, firstReserve, breaches, sallies }
}

// Only accepted decisions count, including the target. A changed threshold
// alone may change explanatory text without producing a behavioral difference.
export function firstDifference(matchA, matchB) {
  const a = matchA.frames,
    b = matchB.frames
  const length = Math.min(a.length, b.length)
  for (let i = 1; i < length; i++) {
    const x = a[i].order,
      y = b[i].order
    if (x.type !== y.type || x.wall !== y.wall || x.lane !== y.lane) return i
  }
  return a.length === b.length ? 0 : length
}

const scenarios = presets.attack.flatMap((_, attack) =>
  Array.from({ length: 8 }, (_, seed) => ({ attack, seed })),
)

export function evaluate(before, after) {
  const rows = scenarios.map(({ attack, seed }) => {
    const a = simulate(before, { attack, seed })
    const b = simulate(after, { attack, seed })
    return { attack, seed, a: a.winner, b: b.winner, first: firstDifference(a, b) }
  })
  return {
    rows,
    winsA: rows.filter((r) => r.a === 'defend').length,
    winsB: rows.filter((r) => r.b === 'defend').length,
    gains: rows.filter((r) => r.a === 'attack' && r.b === 'defend').length,
    losses: rows.filter((r) => r.a === 'defend' && r.b === 'attack').length,
    changed: rows.filter((r) => r.first > 0).length,
  }
}

const practice = scenarios.filter((s) => s.seed % 2 === 0)
const heldOut = scenarios.filter((s) => s.seed % 2 === 1)

function score(config, pool) {
  return pool.filter((scenario) => simulate(config, scenario).winner === 'defend').length
}

export function train(config, key) {
  const base = checked(config)
  if (!keys.includes(key)) throw Error('训练范围只能是一个已登记的参数')
  const values =
    key === 'reclaim' ? [!base.reclaim] : key === 'priority' ? [0, 1, 2] : [0, 20, 40, 60, 80, 100]
  const distance = (value) => Math.abs(Number(value) - Number(base[key]))
  const trainA = score(base, practice)
  // Cap the search at five alternatives. Break ties with the smallest edit,
  // then the lower value. Nothing from heldOut enters this ranking.
  const candidates = values
    .filter((value) => value !== base[key])
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, 5)
    .map((value) => ({ value, wins: score({ ...base, [key]: value }, practice) }))
    .sort((a, b) => b.wins - a.wins)
  const best = candidates[0]
  const chosen = checked({ ...base, [key]: best.value })
  const trainB = best.wins
  const testA = score(base, heldOut),
    testB = score(chosen, heldOut)
  const recommend = trainB > trainA && testB > testA
  const summary = recommend
    ? '练习和复测胜场均增加，建议试用。只代表本组对手。'
    : trainB <= trainA
      ? '练习胜场没有提高，建议保留原版。'
      : '练习胜场增加，复测未提升，建议保留原版。'
  return { config: chosen, recommend, candidates, trainA, trainB, testA, testB, summary }
}
