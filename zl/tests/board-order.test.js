import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../skill-engine/engine.js'
import { setBoards } from '../skill-engine/gate.js'
import { localBoardPlan, requestedBoards } from '../skill-engine/board-order.js'
import { applyAction, simulate, decodePlan, makePrompt } from '../skill-engine/planner.js'
import { planTurn } from '../ai/agent.js'

const gate = simulate(initial(), {
  summary: '水门',
  actions: [{ id: 'build-water-gate', kind: 'gate' }],
}).world
const goal = '把水门闸板全部抽出，不砍树搭一座人行桥'
const action = (boards) => ({ id: 'adjust-boards', kind: 'gate', options: { boards } })
const build = { id: 'build-bridge', kind: 'bridge' }
const plan = (...actions) => ({ summary: '示例', actions })
test('中文和数字指令换算成最终保留数，上下文不替代本轮明确的调整要求', () => {
  for (const [input, target] of [
    ['抽出两块闸板', 4],
    ['水门保留3块闸板', 3],
    ['把闸板调到０块', 0],
    [goal, 0],
    ['从水门抽走一块木板', 5],
  ])
    assert.equal(requestedBoards(gate, input), target, input)
  const reduced = setBoards(gate, 1)
  assert.equal(requestedBoards(reduced, '补回二块闸板'), 3)
  assert.equal(requestedBoards(reduced, '补齐闸板'), 6)
  for (const input of [
    '把旧木拿去造桥',
    '别抽两块闸板',
    '抽出闸板',
    '抽出两块闸板可以吗',
    '如果抽出一块闸板',
    '先不抽闸板',
    '抽出12块闸板',
    '抽出两块闸板，再插入一块',
    '抽出２块闸板？',
    '插入一块闸板',
  ]) {
    assert.equal(requestedBoards(gate, input), null, input)
    assert.throws(() => simulate(gate, plan(action(4)), { goal: input }), /闸板/)
  }
})
test('拒绝模型越权调整、乱序、省略部分目标和重复操作，拒绝非法参数', () => {
  for (const item of [
    plan(action(1), build),
    plan(action(0)),
    plan(build),
    plan(build, action(0)),
    plan(action(0), action(0), build),
  ])
    assert.throws(() => simulate(gate, item, { goal }))
  for (const value of [7, -1, 1.3, '2', null, true])
    assert.throws(() => decodePlan(JSON.stringify(plan(action(value)))))
  assert.throws(() => decodePlan(JSON.stringify(plan({ ...action(2), kind: 'bridge' }))))
  assert.throws(() =>
    decodePlan(JSON.stringify(plan({ ...action(2), options: { boards: 2, extra: true } }))),
  )
  assert.equal(
    JSON.parse(makePrompt({ goal, kind: 'gate', world: gate }).split('\n').at(-1)).boardTarget,
    0,
  )
})
test('跨工地完整预演，旧木不足时不抽板，重放按世界版本逐步扣料', () => {
  const before = structuredClone(gate)
  for (const line of [goal, goal.replace('不砍树', '别砍树')]) {
    const out = simulate(gate, localBoardPlan(gate, line), { goal: line })
    assert.deepEqual(
      out.steps.reduce((w, a) => applyAction(w, a).world, gate),
      out.world,
    )
    assert.equal(out.world.forest, 24)
    assert.equal(out.world.gate.boards, 0)
    assert.equal(out.world.bridge.verified, true)
    assert.equal(out.world.salvage, 0)
  }
  const costly = '抽出一块闸板，不砍树搭一座人行桥'
  assert.throws(() => simulate(gate, localBoardPlan(gate, costly), { goal: costly }), /旧木不足/)
  assert.throws(() => localBoardPlan(gate, '先造桥，再抽出两块闸板'))
  assert.deepEqual(gate, before)
})
test('模型首次错误收到反馈，修正后通过，不能从旧对话推断授权', async () => {
  const payload = { kind: 'gate', goal, world: gate }
  let n = 0
  const out = await planTurn(payload, {
    ask: async (prompt) => {
      n++
      if (n === 2) assert.match(prompt, /不得省略/)
      return JSON.stringify(plan(action(n === 1 ? 2 : 0), build))
    },
  })
  assert.equal(out.attempts, 2)
  assert.equal(out.protect, true)
  await assert.rejects(
    planTurn(
      { ...payload, goal: '继续', dialog: [{ user: goal, reply: '可以' }] },
      { ask: async () => JSON.stringify(plan(action(0), build)) },
    ),
    { status: 422 },
  )
})
test('缺少数量时不能绕过闸板步骤直接开工，单独抽板不能附加施工', () => {
  assert.throws(() => simulate(gate, plan(build), { goal: '抽出闸板再搭桥' }), /条件不符/)
  assert.throws(() => simulate(gate, plan(action(2), build), { goal: '抽出四块闸板' }), /顺带建桥/)
  assert.deepEqual(simulate(gate, plan(), { goal: '抽出闸板搭桥' }).steps, [])
})
