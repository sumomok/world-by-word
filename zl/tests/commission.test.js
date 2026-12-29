import assert from 'node:assert/strict'
import test from 'node:test'
import {
  initial,
  passage,
  relocate,
  dismantle,
  validateStation,
  execute,
} from '../skill-engine/engine.js'
import { simulate, applyAction, decodePlan } from '../skill-engine/planner.js'
import { commission, estimate, draw, describe } from '../skill-engine/blueprints.js'
import { trial, benchAt } from '../skill-engine/workbench.js'
import { stations } from '../skill-engine/river.js'
import { contextOf } from '../ai/agent.js'

const start = { ...initial(), salvage: 16, forest: 16 }
const sample = { boards: 3, inner: 3, outer: 4, deck: 8, beam: true, pier: true, raised: true }
const bridge = commission(start, sample, true)
const replay = (w, steps) => steps.reduce((state, action) => applyAction(state, action).world, w)
test('同一部件在 11 个桥址的 8 种组合，施工、通行、用料和拆除与试搭一致', () => {
  for (const row of stations)
    for (let bits = 0; bits < 8; bits++) {
      const world = relocate(start, row.station)
      const parts = {
        ...sample,
        deck: row.width,
        beam: !!(bits & 1),
        pier: !!(bits & 2),
        raised: !!(bits & 4),
      }
      const t = trial(benchAt(world), parts)
      const plan = commission(world, parts, true)
      const built = replay(world, plan.steps)
      assert.deepEqual(built, plan.world)
      assert.equal(built.bridge.verified, true)
      assert.equal(built.salvage, t.wood + parts.boards)
      assert.equal(built.stone, t.stone + 2)
      assert.equal(built.forest, world.forest)
      for (const mode of ['walk', 'boat', 'cart']) assert.equal(passage(built, mode).ok, t[mode])
      assert.equal(built.bridge.plan.load, t.load)
      assert.equal(built.bridge.plan.channel, t.channel)
      const cleared = dismantle(built, 'bridge')
      assert.deepEqual({ ...cleared, revision: 0, observed: false }, { ...world, revision: 0 })
    }
})
test('中断后保留部件桥和护林约定，可由助手继续，但不接受模型发明的部件', () => {
  const complete = { summary: '继续', actions: [{ id: 'build-bridge', kind: 'bridge' }] }
  for (let n = 4; n < bridge.steps.length; n++) {
    const world = replay(start, bridge.steps.slice(0, n))
    const ctx = contextOf({ world, goal: '完成施工', kind: 'bridge' })
    const out = simulate(ctx.world, complete, ctx)
    assert.deepEqual(out.world, bridge.world)
  }
  assert.throws(
    () =>
      decodePlan(
        JSON.stringify({
          summary: 'x',
          actions: [{ kind: 'bridge', id: 'build-bridge', options: { components: sample } }],
        }),
      ),
    /未知字段/,
  )
  assert.throws(
    () =>
      simulate(bridge.world, {
        summary: 'x',
        actions: [{ kind: 'bridge', id: 'build-bridge', options: { boat: false } }],
      }),
    /调整部件/,
  )
})
test('部件图纸按新址重新计算，不可静默丢失通行能力或重复扣款', () => {
  const sheet = draw(bridge.world, 'bridge', '石墩高桥')
  assert.equal(describe(sheet).recipe.wood, 10)
  assert.deepEqual(sheet.components, { beam: true, pier: true, raised: true })
  assert.match(estimate(relocate(start, 0), sheet).reason, /通船/)
  assert.match(estimate(relocate(start, 10), sheet).reason, /承重/)
  assert.equal(estimate(relocate(start, 2), sheet).world.bridge.plan.wood, 9)
  assert.equal(estimate(initial(), sheet, true).shortage, 2)
  assert.match(commission(start, { ...sample, deck: 4, boards: 0 }).reason, /铺满/)
  assert.match(estimate(bridge.world, sheet).reason, /验收/)
})
test('损坏配方在读取、验收和模型上下文拦截，主世界仍须开闸', () => {
  const world = structuredClone(bridge.world)
  world.bridge.plan.channel = 8
  assert.throws(() => validateStation(world), /参数/)
  assert.throws(() => execute(world, { kind: 'bridge', id: 'verify-construction' }), /参数/)
  assert.throws(() => contextOf({ world, kind: 'bridge', goal: '造桥' }), /存档/)
  const closed = simulate(bridge.world, {
    summary: '上游',
    actions: [{ id: 'build-water-gate', kind: 'gate' }],
  }).world
  assert.match(passage(closed, 'boat').message, /水门关闭/)
})
