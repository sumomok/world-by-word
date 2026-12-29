import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate, dismantle, toggle } from '../skill-engine/engine.js'
import { setBoards } from '../skill-engine/gate.js'
import { simulate, applyAction } from '../skill-engine/planner.js'
import { commission } from '../skill-engine/blueprints.js'
import { checkpoint, readPoint, readWorld, restore, overview } from '../skill-engine/checkpoints.js'

const state = (w) => ({
  w,
  kind: 'bridge',
  dialog: [{ user: '旧请求' }],
  history: ['旧记录'],
  pending: { bridge: { boat: true } },
})
const plan = (id, kind, options = {}) => ({ summary: '测试', actions: [{ id, kind, options }] })
const gate = simulate(initial(), plan('build-water-gate', 'gate')).world
const bridge = simulate(gate, plan('build-bridge', 'bridge', { boat: true, cart: true })).world
const roundTrip = (w) => readPoint(JSON.parse(JSON.stringify(checkpoint(state(w), '基线')))).w

test('每处桥址和每个施工步骤均可保存，读档后继续执行结果一致', () => {
  for (let i = 0; i < 11; i++) {
    for (const build of [
      plan('build-water-gate', 'gate'),
      plan('build-bridge', 'bridge', { boat: true, cart: true }),
    ]) {
      let w = relocate(initial(), i)
      const { steps, world } = simulate(w, build)
      for (const step of steps) {
        const current = roundTrip(w)
        assert.deepEqual(w, current)
        w = applyAction(current, step).world
      }
      assert.deepEqual(roundTrip(w), world)
      assert.deepEqual(
        roundTrip(dismantle(w, build.actions[0].kind)),
        dismantle(w, build.actions[0].kind),
      )
    }
  }
})
test('闸板和支座按实物入账，航线反映真实闸位，部件桥使用原配方', () => {
  for (let n = 0; n <= 6; n++) {
    const w = setBoards(bridge, n)
    assert.deepEqual(roundTrip(w), w)
    assert.equal(overview(w).通行.includes('小船'), n === 0)
    if (n) assert.equal(overview(roundTrip(toggle(w))).通行, '行人、货车、小船')
  }
  const start = setBoards(gate, 0)
  const info = commission(
    start,
    { boards: 0, deck: 8, inner: 2, outer: 4, raised: true, pier: true, beam: false },
    true,
  )
  assert.deepEqual(roundTrip(info.world), info.world)
  const forged = structuredClone(info.world)
  forged.bridge.plan.load++
  assert.throws(() => readWorld(forged))
})
test('恢复后隔离对话与指令，始终只保留一个回退点，版本递增', () => {
  const saved = checkpoint(state(gate), ' 半程 ')
  assert.equal(saved.name, '半程')
  const next = restore(state(bridge), saved)
  assert.equal(next.dialog, undefined)
  assert.equal(next.pending, undefined)
  assert.equal(next.history.length, 1)
  assert.equal(next.w.revision, bridge.revision + 1)
  assert.equal(next.w.bridge.built, false)
  assert.deepEqual(next.returnPoint.w, bridge)
  const back = restore(next, next.returnPoint)
  assert.equal(back.returnPoint.returnPoint, undefined)
  assert.deepEqual({ ...back.w, revision: bridge.revision }, bridge)
  next.w.gate.boards = 0
  assert.equal(saved.w.gate.boards, 6)
  assert.equal(back.returnPoint.w.gate.boards, 6)
})
test('拒绝越界、库存不守恒、工程顺序冲突和伪造载荷，忽略无关字段', () => {
  for (const change of [
    (w) => w.forest++,
    (w) => w.gate.boards--,
    (w) => w.stone++,
    (w) => w.bridge.plan.wood--,
    (w) => w.bridge.plan.load++,
    (w) => (w.bridge.joined = false),
    (w) => (w.bridge.dug = false),
    (w) => w.gate.width++,
    (w) => w.bridge.width++,
    (w) => (w.gate.terrain = false),
    (w) => (w.gate.placed = false),
    (w) => (w.revision = 1.5),
    (w) => (w.station = 20),
  ]) {
    const saved = checkpoint(state(bridge), '关口')
    change(saved.w)
    assert.throws(() => readPoint(saved))
  }
  const saved = checkpoint(state(bridge), '测试')
  assert.throws(() => readPoint({ ...saved, version: 2 }))
  assert.throws(() => checkpoint(state(bridge), '  '))
  assert.throws(() => checkpoint(state(bridge), '\u0000'))
  assert.deepEqual(readWorld({ ...bridge, anything: 'x', gate: { ...bridge.gate, other: 'x' } }), bridge)
  const old = structuredClone(gate)
  delete old.station
  delete old.gate.boards
  assert.deepEqual(readWorld(old), gate)
})
