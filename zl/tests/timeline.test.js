import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../skill-engine/engine.js'
import { timeline, simulate } from '../skill-engine/planner.js'
import { localSitePlan } from '../skill-engine/site-order.js'
import { localBoardPlan } from '../skill-engine/board-order.js'
import { readWorld } from '../skill-engine/checkpoints.js'

const gate = { id: 'build-water-gate', kind: 'gate' }
const bridge = { id: 'build-bridge', kind: 'bridge', options: { cart: true, boat: true } }
const probe = { id: 'test-boat', kind: 'bridge' }
const plan = (...actions) => ({ summary: '预演', actions })
const pending = (world, steps) => ({ revision: world.revision, steps })

test('预演每帧都由本地引擎重算，原地试航、开闸及相邻帧互不影响', () => {
  const w = initial()
  const { steps, world } = simulate(w, plan(gate, { id: 'open-gate', kind: 'gate' }, bridge, probe))
  steps[0].result = '模拟一段错误的摘要'
  const before = structuredClone(steps)
  const frames = timeline(w, pending(w, steps))
  assert.equal(frames.length, steps.length + 1)
  assert.deepEqual(frames[0].world, w)
  assert.notEqual(frames[1].result, steps[0].result)
  for (const frame of frames) assert.deepEqual(readWorld(frame.world), frame.world)
  assert.deepEqual(frames.at(-1).world, world)
  frames[0].world.forest = 0
  frames.at(-1).world.bridge.verified = false
  assert.deepEqual(frames.at(-2).world, world)
  assert.deepEqual(steps, before)
  assert.deepEqual(w, initial())
})

test('换址和回收闸板方案可查看第一步和最终状态，库存守恒', () => {
  const site = '在二号修通船桥'
  const boards = '把水门闸板全部抽出，不砍树搭一座人行桥'
  for (const [w, goal, build] of [
    [initial(), site, localSitePlan],
    [simulate(initial(), plan(gate)).world, boards, localBoardPlan],
  ]) {
    const { steps, world } = simulate(w, build(w, goal, true), { goal, protect: true })
    const frames = timeline(w, pending(w, steps), true)
    if (goal === site) assert.equal(frames[1].world.station, 1)
    else {
      assert.equal(frames[1].world.gate.boards, 0)
      assert.equal(frames[1].world.salvage, w.salvage + 6)
    }
    for (const frame of frames) assert.deepEqual(readWorld(frame.world), frame.world)
    assert.deepEqual(frames.at(-1).world, world)
  }
})

test('拒绝过期、越权采伐、缺少前置条件、未知和超长动作，不留下半份预演', () => {
  const w = initial()
  const snapshot = pending(w, simulate(w, plan(bridge)).steps)
  assert.throws(() => timeline(w, { ...snapshot, revision: 1 }), /现场已变化/)
  assert.throws(() => timeline(w, { ...snapshot, protect: true }), /护林/)
  assert.throws(() => timeline(w, snapshot, true), /护林/)
  assert.throws(() => timeline(w, pending(w, [bridge])), /规划/)
  assert.throws(() => timeline(w, pending(w, [...snapshot.steps, { id: 'delete' }])), /未知/)
  assert.throws(() => timeline(w, pending(w, Array(500).fill(bridge))), /步数/)
  assert.throws(() => timeline(w, pending(w, [])), /步数/)
  assert.deepEqual(w, initial())
})
