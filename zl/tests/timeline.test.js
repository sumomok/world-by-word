import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../skill-engine/engine.js'
import { timeline, simulate, alignTimelines } from '../skill-engine/planner.js'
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

function render(w, source, goal) {
  return timeline(w, pending(w, simulate(w, source, { goal }).steps))
}

test('异址方案先对齐选址后的施工动作，比较不会修改或跳过任一帧', () => {
  const w = initial()
  const goal = '在二号修通船桥'
  const a = render(w, localSitePlan(w, goal), goal)
  const b = render(w, plan(bridge))
  const old = structuredClone([a, b])
  const rows = alignTimelines(a, b)
  assert.deepEqual(rows[0], [0, 0])
  assert.deepEqual(rows[1], [1, 0])
  assert.deepEqual(
    rows.slice(2),
    b.slice(1).map((_, i) => [i + 2, i + 1]),
  )
  assert.deepEqual(
    alignTimelines(b, a),
    rows.map(([i, j]) => [j, i]),
  )
  assert.deepEqual([a, b], old)
})

test('同名不同工地不能对齐，重复动作和另一侧缺失动作都按先后顺序保留', () => {
  const w = initial()
  const look = (kind) => ({ id: 'observe-world', kind })
  const left = look('bridge'),
    right = look('gate')
  const a = render(w, plan(left, right, right, left, bridge, probe))
  const b = render(w, plan(right, right, left, bridge))
  const rows = alignTimelines(a, b)
  assert.deepEqual(rows.slice(0, 5), [
    [0, 0],
    [1, 0],
    [2, 1],
    [3, 2],
    [4, 3],
  ])
  assert.deepEqual(rows.at(-1), [a.length - 1, b.length - 1])
  assert.deepEqual(rows.at(-2), [a.length - 2, b.length - 1])
  for (let k = 1; k < rows.length; k++) {
    const [i, j] = rows[k],
      [x, y] = rows[k - 1]
    assert.ok(i >= x && i <= x + 1 && j >= y && j <= y + 1 && i + j > x + y)
    if (i > x && j > y) {
      assert.equal(a[i].kind, b[j].kind)
      assert.equal(a[i].id, b[j].id)
    }
  }
})

test('同版本不同现场不能放在一起比较，过长或空的预演不分配对齐矩阵', () => {
  const w = initial()
  const a = render(w, plan(bridge))
  const b = render({ ...w, station: 4 }, plan(bridge))
  assert.throws(() => alignTimelines(a, b), /同一现场/)
  assert.throws(() => alignTimelines(a, []), /有效/)
  assert.throws(() => alignTimelines(a, Array(500).fill(a[0])), /有效/)
})

test('对话中的护林条件独立于模型 flag，在构建预演前验证', () => {
  for (const goal of [
    '别动树，修马车桥',
    '只用旧料修马车桥',
    '禁止采伐，修马车桥',
    '树一棵也别动，修马车桥',
  ]) {
    assert.throws(
      () =>
        simulate(initial(), plan({ ...bridge, options: { cart: true, protect: false } }), {
          goal,
          protect: false,
        }),
      /旧木不足/,
      goal,
    )
  }
})
