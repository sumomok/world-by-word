import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGame, legalActions, observe, step } from '../duel/engine.js'
import { pilot, presets } from '../duel/policy.js'
import { DEFAULT, decideDefense, simulate, evaluate, train, firstDifference } from '../arena/sim.js'

function choice(game, changes = {}) {
  return decideDefense({ ...DEFAULT, ...changes }, observe(game, 'defend'), legalActions(game, 'defend'))
}

test('教练 · 增援、加固阈值各自含边界，单改增援不改变加固线', () => {
  const game = createGame(6)
  for (let limit = 1; limit <= 100; limit++) {
    game.walls[0].hp[1] = limit
    const at = choice(game, { reserve: limit })
    assert.deepEqual(at.order, { type: 'reserve', wall: 0 })
    const below = choice(game, { reserve: limit - 1 })
    assert.equal(below.order.type, limit <= DEFAULT.brace ? 'brace' : 'sally')
    assert.deepEqual(choice(game, { reserve: 0, brace: limit }).order, {
      type: 'brace',
      wall: 0,
      lane: limit === 100 ? 0 : 1,
    })
    assert.equal(choice(game, { reserve: 0, brace: limit - 1 }).order.type, 'sally')
  }
  game.walls[0].hp[1] = 33
  game.walls[1].garrison = 3
  assert.equal(choice(game).order.type, 'brace', '不向已满足兵力目标的下一道墙增援')
  game.walls[1].garrison = 2
  assert.equal(choice(game).order.type, 'reserve', '重点防线的预置目标高一队')
  assert.equal(choice(game, { priority: 2 }).order.type, 'brace')
  game.reserve = 0
  assert.equal(choice(game).order.type, 'brace')
})

test('教练 · 出击、收复开关以及可用资源分别生效', () => {
  const game = createGame(6)
  assert.equal(choice(game).order.type, 'sally')
  assert.equal(choice(game, { sortie: 0 }).order.type, 'brace')
  game.front = 1
  game.walls[0].flooded = true
  game.tick = 9
  game.lastFall = 8
  assert.equal(choice(game).order.type, 'reclaim')
  assert.notEqual(choice(game, { reclaim: false }).order.type, 'reclaim')
  game.stock.defend = 30
  assert.notEqual(choice(game).order.type, 'reclaim')
  assert.equal(choice(game, { priority: 0 }).order.type, 'reclaim')
  game.tick = 11
  assert.notEqual(choice(game, { priority: 0 }).order.type, 'reclaim')
  game.stock.defend = 2
  assert.equal(choice(game, { sortie: 100 }).order.type, 'hold')
})

test('教练 · 可见信息相同则开局选择相同，回放和秘密状态不进入决策', () => {
  const game = createGame(2)
  const decision = choice(game)
  game.charge = 2
  game.stock.attack = 4
  assert.deepEqual(choice(game), decision)
  assert.throws(() => decideDefense(DEFAULT, observe(game, 'attack'), []))
  assert.throws(() => decideDefense(DEFAULT, simulate().frames[0], []))
  const a = simulate(DEFAULT, { attack: 0, seed: 2 })
  const b = simulate(DEFAULT, { attack: 2, seed: 2 })
  assert.deepEqual(a.frames[1].order, b.frames[1].order)
  assert.equal(a.frames[1].why, b.frames[1].why)
})

test('教练 · 24 组各自从头复算，每帧按原裁判重放，自主决策不读取对手答案', () => {
  const configs = [DEFAULT, { ...DEFAULT, reserve: 0, sortie: 0, reclaim: false }]
  for (const config of configs) {
    for (let attack = 0; attack < 3; attack++)
      for (let seed = 0; seed < 8; seed++) {
        const m = simulate(config, { attack, seed })
        const game = createGame(seed)
        const rival = pilot('attack', presets.attack[attack])
        assert.equal(m.turns + 1, m.frames.length)
        assert.equal(m.frames[0].tick, 0)
        assert.equal(m.frames[0].order, null)
        assert.equal(m.frames[0].offense, null)
        for (const frame of m.frames.slice(1)) {
          const { offense, order, why, enemySupply, ...view } = frame
          assert.deepEqual(rival.decide(observe(game, 'attack'), legalActions(game, 'attack')), offense)
          assert.deepEqual(choice(game, config), { order, why })
          assert.ok(why.length > 0)
          step(game, offense, order)
          assert.deepEqual(view, observe(game, 'defend'))
          assert.equal(enemySupply, game.stock.attack)
          assert.ok(!Object.hasOwn(view, 'charge'))
        }
        assert.deepEqual(game.result, { winner: m.winner, reason: m.reason })
        assert.equal(m.breaches, m.frames.filter((f) => f.last?.event === 'breach').length)
        assert.equal(m.sallies, m.frames.filter((f) => f.order?.type === 'sally').length)
        if (!config.reserve) {
          assert.equal(m.firstReserve, 0)
          assert.equal(m.sallies, 0)
          assert.equal(game.reserve, 4)
        }
      }
  }
})

test('教练 · 同局第 6 回合分歧，攻方随后也会自主调整', () => {
  const a = simulate(),
    b = simulate({ ...DEFAULT, reserve: 20 })
  assert.deepEqual(a, simulate())
  assert.equal(firstDifference(a, b), 6)
  assert.equal(a.frames[5].walls[0].integrity, 39)
  assert.deepEqual([a.frames[6].order.type, b.frames[6].order.type], ['reserve', 'brace'])
  assert.deepEqual([a.firstReserve, b.firstReserve], [6, 10])
  assert.deepEqual([a.winner, b.winner], ['attack', 'defend'])
  assert.notDeepEqual(
    a.frames.map((f) => f.offense),
    b.frames.map((f) => f.offense),
  )
  const same = structuredClone(a)
  same.frames[2].why = '只改解说'
  assert.equal(firstDifference(a, same), 0)
  same.frames[2].order.lane = 2
  assert.equal(firstDifference(a, same), 2)
  assert.notEqual(a.frames[2].order.lane, 2)
})

test('教练 · 全集评估按同一对手和潮相配对，明确记录退步', () => {
  const same = evaluate(DEFAULT, DEFAULT)
  assert.equal(same.changed, 0)
  assert.equal(same.gains + same.losses, 0)
  const { rows, ...total } = evaluate(DEFAULT, { ...DEFAULT, reserve: 20 })
  assert.equal(rows.length, 24)
  assert.equal(new Set(rows.map((r) => r.attack * 8 + r.seed)).size, 24)
  assert.deepEqual(total, { winsA: 7, winsB: 10, gains: 7, losses: 4, changed: 24 })
  assert.equal(total.winsB - total.winsA, total.gains - total.losses)
})

test('教练 · 分割偶数练习与奇数复测，仅按练习选出一个候选，另记复测退步', () => {
  const config = { ...DEFAULT }
  for (const key of Object.keys(DEFAULT)) {
    const t = train(config, key)
    assert.deepEqual(
      Object.keys(DEFAULT).filter((k) => t.config[k] !== config[k]),
      [key],
    )
    assert.ok(t.candidates.length > 0 && t.candidates.length <= 5)
    assert.equal(t.trainB, Math.max(...t.candidates.map((c) => c.wins)))
    assert.equal(t.config[key], t.candidates[0].value)
    const rows = evaluate(config, t.config).rows
    const wins = (side, parity) => rows.filter((r) => r.seed % 2 === parity && r[side] === 'defend').length
    assert.deepEqual(
      [t.trainA, t.trainB, t.testA, t.testB],
      [wins('a', 0), wins('b', 0), wins('a', 1), wins('b', 1)],
    )
    assert.equal(t.recommend, t.trainA < t.trainB && t.testA < t.testB)
  }
  assert.deepEqual(config, DEFAULT, '手动确认前不覆盖旧版')
  const beneficial = train(config, 'reserve')
  assert.equal(beneficial.recommend, true)
  assert.deepEqual(beneficial, train(config, 'reserve'))
  const regression = train(config, 'sortie')
  assert.ok(regression.trainB > regression.trainA && regression.testB < regression.testA)
  assert.equal(regression.recommend, false)
  const worse = train(beneficial.config, 'reserve')
  assert.ok(worse.trainA >= worse.trainB)
  assert.equal(worse.recommend, false)
})

test('教练 · 非法场景、字段、越权选项及多参数搜索均被拒绝', () => {
  for (const c of [
    null,
    [],
    {},
    { ...DEFAULT, enemy: true },
    { ...DEFAULT, reserve: -1 },
    { ...DEFAULT, brace: '30' },
    { ...DEFAULT, sortie: 101 },
    { ...DEFAULT, priority: 3 },
    { ...DEFAULT, reserve: 0.5 },
    { ...DEFAULT, brace: NaN },
    { ...DEFAULT, reclaim: 1 },
  ])
    assert.throws(() => simulate(c), /战术|反夺/)
  for (const scene of [
    { seed: 0 },
    { attack: 3, seed: 1 },
    { attack: 0, seed: 8 },
    { attack: 1, seed: -1 },
    { attack: 0, seed: 0, winner: 'defend' },
  ])
    assert.throws(() => simulate(DEFAULT, scene), /攻方/)
  for (const key of [['reserve', 'brace'], '__proto__', 'stock', 'constructor'])
    assert.throws(() => train(DEFAULT, key), /训练范围/)
})
