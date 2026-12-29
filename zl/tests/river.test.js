import assert from 'node:assert/strict'
import test from 'node:test'
import { initial, dismantle, relocate, validateStation } from '../skill-engine/engine.js'
import { simulate, applyAction, decodePlan } from '../skill-engine/planner.js'
import { contextOf } from '../ai/agent.js'
import { stations, radius } from '../skill-engine/river.js'

const at = (station) => ({ kind: 'bridge', id: 'select-bridge-site', options: { station } })
const bridge = { kind: 'bridge', id: 'build-bridge', options: { boat: true } }
const plan = (...actions) => ({ summary: '比较位置', actions })
test('每处渲染跨度、木料配方、回收总量和预演重放一致', () => {
  for (const spot of stations) {
    const w = relocate(initial(), spot.station)
    assert.equal(w.bridge.width, 2 * radius(spot.z) - 0.5)
    const result = simulate(w, plan(bridge))
    assert.equal(result.world.bridge.plan.wood, spot.width + 2)
    assert.deepEqual(
      result.steps.reduce((w, a) => applyAction(w, a).world, w),
      result.world,
    )
    const clear = dismantle(result.world, 'bridge')
    assert.equal(clear.forest + clear.salvage, 32)
    assert.equal(clear.station, spot.station)
    assert.equal(clear.stone, 16)
  }
})
test('经授权选窄口后可保留森林和通航净空，默认渡口旧木不足', () => {
  const ctx = { goal: '请选址修通船桥，不砍树', protect: true }
  const w = initial()
  assert.throws(() => simulate(w, plan(bridge), ctx), /旧木/)
  const preview = simulate(w, plan(at(1), bridge), ctx)
  assert.equal(preview.world.forest, 24)
  assert.equal(preview.world.bridge.plan.clearance, 3)
  assert.deepEqual(w, initial())
  assert.throws(() => simulate(w, plan(at(1)), { goal: '建一座桥' }), /授权/)
  assert.throws(() => simulate(w, plan(at(1)), { goal: '不要换址' }), /授权/)
  assert.throws(() => simulate(w, plan(at(1)), { goal: '选 01 号位置' }), /编号/)
  assert.throws(() => relocate(preview.world, 3), /回收/)
})
test('旧版存档保留原 8 米桥址，拒绝伪造跨度和非法地点', () => {
  const legacy = initial()
  delete legacy.station
  assert.deepEqual(validateStation(legacy), initial())
  assert.throws(
    () => contextOf({ kind: 'bridge', goal: '建桥', world: { ...initial(), station: 0 } }),
    /桥址/,
  )
  for (const station of [-1, 11, 1.5, '2', null])
    assert.throws(() => decodePlan(JSON.stringify(plan(at(station)))))
})
test('备料前可以放弃旧规划，备料后换址不能清空已有库存', () => {
  const step = (id) => ({ id, kind: 'bridge' })
  const w = simulate(initial(), plan(step('plan-construction'))).world
  const moved = relocate(w, 0)
  assert.equal(moved.bridge.plan, null)
  assert.equal(moved.bridge.terrain, false)
  const stocked = simulate(moved, plan(step('gather-material'))).world
  assert.throws(() => relocate(stocked, 4), /回收/)
  assert.equal(stocked.bridge.stock, 6)
})
