import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../skill-engine/engine.js'
import { localInquiry, requestMode, stopRequest } from '../skill-engine/intent.js'
import { simulate, timeline } from '../skill-engine/planner.js'
import { planTurn } from '../ai/agent.js'

const gate = { kind: 'gate', id: 'build-water-gate' }
const bridge = { kind: 'bridge', id: 'build-bridge' }
const local = (goal, world = initial()) => simulate(world, localInquiry(world, goal, 'bridge'), { goal })
const plan = (...actions) => ({ summary: '示例', actions })
test('否定与状态提问只给现场答复，不能由模型改成施工', () => {
  for (const goal of [
    '别开闸',
    '不要关闭水门',
    '别把闸门打开',
    '先不修桥',
    '别动那座桥',
    '禁止建造水门',
    '不要自动执行',
    '别施工',
    '不需要建桥',
    '桥修好了吗',
    '现在桥能过车吗？',
    '为什么开闸',
    '停止',
  ]) {
    assert.equal(requestMode(goal), 'answer', goal)
    assert.deepEqual(local(goal), { world: initial(), steps: [] })
    assert.throws(() => simulate(initial(), plan(bridge), { goal }), /答复/, goal)
  }
})
test('假设建造在副本验证库存、通行和护林，支持完整时间线', () => {
  for (const goal of [
    '能不能建桥',
    '只预演一座通船桥',
    '先别施工，只想看看一座桥',
    '修马车桥需要多少旧木？',
    '可不可以搭一座桥',
    '想了解修桥开销',
    '修桥需要几份木料',
    '如果架一座桥呢',
  ]) {
    assert.equal(requestMode(goal), 'preview', goal)
    const w = initial()
    const { steps, world } = local(goal, w)
    assert.equal(world.bridge.verified, true)
    assert.deepEqual(timeline(w, { steps, revision: w.revision }).at(-1).world, world)
    assert.deepEqual(w, initial())
  }
  assert.throws(() => local('只预演马车桥，别砍树'), /旧木不足/)
  assert.deepEqual(local('二号桥址能建桥吗？').steps, [])
  assert.deepEqual(local('如果水门抽出两块闸板呢').steps, [])
})
test('只规划不进入施工步骤，查库存不改变本地记录，假设开闸不修改原水门', () => {
  const { world } = local('只规划水门，不要动工')
  assert.ok(world.gate.plan)
  assert.equal(world.gate.stock, 0)
  assert.equal(world.gate.built, false)
  assert.equal(local('只调查资源').steps.length, 1)
  const before = simulate(initial(), plan(gate)).world
  assert.equal(local('如果开闸会怎样', before).world.opened, true)
  assert.equal(before.opened, false)
  assert.throws(() => simulate(initial(), plan(gate), { goal: '只规划水门' }), /不得开始/)
})
test('明确施工、选址、跨工地用料及限制采伐仍按原授权执行', () => {
  for (const text of [
    '给我规划一座通船桥',
    '不要砍树，帮我造一座桥',
    '在二号修桥',
    '桥边的树一棵也别砍，建桥',
    '修水门再开闸',
    '抽出两块闸板，不砍树建人行桥',
    '允许砍树，继续建桥',
    '让马车过桥，再派小船试航',
  ])
    assert.equal(requestMode(text), 'act', text)
  assert.equal(stopRequest('请立即停止当前任务！'), true)
  assert.equal(stopRequest('如何停止施工？'), false)
})
test('服务端只读权限从玩家原话计算，忽略伪造的模式，修正一次后仍无效就拒绝', async () => {
  const goal = '别开闸'
  let calls = 0
  await assert.rejects(
    planTurn(
      { goal, mode: 'act', kind: 'bridge', world: initial() },
      {
        ask: async (prompt) => {
          const data = JSON.parse(prompt.split('\n').at(-1))
          assert.equal(data.mode, 'answer')
          calls++
          return JSON.stringify(plan(bridge))
        },
      },
    ),
    { status: 422 },
  )
  assert.equal(calls, 2)
  const dry = await planTurn(
    { goal: '能不能修桥', kind: 'bridge', world: initial() },
    {
      ask: async (prompt) => {
        assert.equal(JSON.parse(prompt.split('\n').at(-1)).mode, 'preview')
        return JSON.stringify(plan(bridge))
      },
    },
  )
  assert.equal(dry.attempts, 1)
})
