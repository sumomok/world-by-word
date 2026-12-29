import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, validateStation, passage, toggle, dismantle } from '../skill-engine/engine.js'
import { commission, estimate, draw } from '../skill-engine/blueprints.js'
import { gateState, setBoards, gateBoards } from '../skill-engine/gate.js'
import { simulate, applyAction } from '../skill-engine/planner.js'
import { contextOf } from '../ai/agent.js'

const create = (id, kind = 'gate', options = {}) => ({
  summary: '测试',
  actions: [{ id, kind, options }],
})
const complete = simulate(initial(), create('build-water-gate')).world
function ledger(w) {
  const installed = w.bridge.placed ? w.bridge.plan.wood : 0
  assert.equal(
    w.salvage +
      w.forest +
      installed +
      gateBoards(w.gate) +
      w.bridge.stock +
      w.bridge.delivered +
      w.gate.stock +
      w.gate.delivered,
    32,
  )
  assert.equal(w.stone + (w.gate.placed ? 6 : 0) + (w.bridge.placed ? w.bridge.plan.stone : 0), 16)
  assert.ok(w.salvage >= 0)
}
test('抽插只动旧木，全部 49 种闸板转换前后和拆除后木石守恒', () => {
  for (let i = 0; i <= 6; i++)
    for (let j = 0; j <= 6; j++) {
      const start = setBoards(complete, i)
      const next = setBoards(start, j)
      assert.equal(next.revision, start.revision + Number(i !== j))
      assert.equal(next.forest, 24)
      assert.equal(next.salvage, 8 - j)
      assert.equal(gateState(next).hold, j / 6)
      assert.equal(start.gate.boards, i)
      ledger(start)
      ledger(next)
      const clear = dismantle(next, 'gate')
      assert.equal(clear.salvage, 8)
      assert.deepEqual(clear.gate, initial().gate)
      ledger(clear)
    }
})
test('抽空闸槽后不伐木建通船桥，不能透支补闸，拆桥补板后再开闸', () => {
  const empty = setBoards(complete, 0)
  const out = commission(
    empty,
    { inner: 2, outer: 4, boards: 0, deck: 8, pier: false, raised: true, beam: false },
    true,
  )
  assert.equal(out.world.forest, 24)
  assert.equal(out.world.salvage, 0)
  assert.equal(passage(out.world, 'boat').ok, true)
  assert.throws(() => setBoards(out.world, 1), /还缺 1/)
  const msg = simulate(out.world, create('test-boat', 'bridge'))
  assert.equal(msg.steps.length, 1)
  const after = setBoards(dismantle(out.world, 'bridge'), 2)
  const second = simulate(after, create('build-bridge', 'bridge', { boat: true })).world
  assert.equal(passage(second, 'boat').ok, false)
  assert.equal(passage(toggle(second), 'boat').ok, true)
  for (const world of [empty, out.world, after, second]) ledger(world)
})
test('空槽不能升降、助手不能虚构关闸或抽板，规划可识别现有闸板', () => {
  const cleared = setBoards(toggle(complete), 0)
  assert.equal(cleared.opened, false)
  assert.equal(gateState(cleared).label, '空槽')
  assert.throws(() => toggle(cleared), /空槽/)
  assert.throws(() => simulate(cleared, create('close-gate')), /空槽/)
  assert.equal(simulate(cleared, create('open-gate')).world.revision, cleared.revision)
  assert.throws(() => simulate(cleared, create('insert-board')), /未知/)
  const w = setBoards(complete, 3)
  assert.deepEqual(contextOf({ goal: '上游还有多少闸板', kind: 'gate', world: w }).world, w)
  assert.equal(gateState(toggle(w)).hold, 0)
  assert.equal(gateState(toggle(toggle(w))).count, 3)
})
test('老存档按放置工序补齐数量，不接受非法数量、缺料或未验收操作', () => {
  const build = simulate(initial(), create('build-water-gate'))
  let step = initial()
  for (const action of build.steps) {
    const old = structuredClone(step)
    delete old.gate.boards
    assert.deepEqual(validateStation(old), step)
    ledger(step)
    ledger(dismantle(step, 'gate'))
    assert.throws(() => setBoards(step, 0), /验收/)
    step = applyAction(step, action).world
  }
  const old = structuredClone(step)
  delete old.gate.boards
  assert.deepEqual(validateStation(old), complete)
  for (const invalid of [null, 1.5, 7, -1, '1', NaN]) {
    assert.throws(() => setBoards(complete, invalid))
    assert.throws(() => validateStation({ ...complete, gate: { ...complete.gate, boards: invalid } }))
  }
})
test('图纸重新建造完整水门，重复验收不会返还或自动插回旧木', () => {
  const reduced = setBoards(complete, 1)
  const saved = draw(reduced, 'gate', '水门')
  const recheck = simulate(reduced, create('verify-construction')).world
  assert.equal(recheck.gate.boards, 1)
  const rebuilt = estimate(dismantle(reduced, 'gate'), saved, true).world
  assert.equal(rebuilt.gate.boards, 6)
  ledger(recheck)
  ledger(rebuilt)
})
