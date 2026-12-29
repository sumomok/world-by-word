import assert from 'node:assert/strict'
import test from 'node:test'
import { initial, skills } from '../skill-engine/engine.js'
import { applyAction, decodePlan, makePrompt, simulate } from '../skill-engine/planner.js'

const bridge = (id = 'build-bridge', options) => ({ id, kind: 'bridge', options })
const gate = (id = 'build-water-gate') => ({ id, kind: 'gate' })
const plan = (...actions) => ({ summary: '测试方案', actions })
const decoded = (...actions) => decodePlan(JSON.stringify(plan(...actions)))

test('提示包含真实场景、玩家要求、受限技能列表和最近的失败反馈', () => {
  const input = {
    goal: '这次保住树林',
    protect: true,
    kind: 'gate',
    world: simulate(initial(), plan(gate())).world,
    history: ['新', '2', '3', '4', '5', '6', '旧'],
    dialog: [{ user: '旧' }, { user: '建桥' }, { user: '通车' }, { user: '通船' }],
    feedback: '旧木不足',
    credentials: 'omit-me',
  }
  const prompt = makePrompt(input)
  const data = JSON.parse(prompt.split('\n').at(-1))
  assert.deepEqual(data.world, input.world)
  assert.equal(data.goal, input.goal)
  assert.equal(data.kind, 'gate')
  assert.equal(data.protect, true)
  assert.deepEqual(data.history, input.history.slice(0, 6))
  assert.deepEqual(data.dialog, input.dialog.slice(-3))
  assert.equal(data.feedback, input.feedback)
  assert.ok(!prompt.includes(input.credentials))
  for (const { id } of skills) assert.ok(prompt.includes(id))
})

test('允许纯 JSON、JSON 围栏和空动作追问；拒绝混合输出与畸形结构', () => {
  const question = { summary: '能否接受只通行人？', actions: [] }
  const raw = JSON.stringify(question)
  assert.deepEqual(decodePlan(raw), question)
  assert.deepEqual(decodePlan('\x60\x60\x60json\n' + raw + '\n\x60\x60\x60'), question)
  assert.deepEqual(simulate(initial(), question), { world: initial(), steps: [] })
  for (const invalid of [
    '解释' + raw,
    raw + '\n' + raw,
    '',
    null,
    '[]',
    'null',
    '{',
    JSON.stringify({ summary: '', actions: [] }),
    JSON.stringify({ summary: '长'.repeat(601), actions: [] }),
    JSON.stringify({ summary: '没有列表' }),
    JSON.stringify({ ...question, code: 'execute' }),
    JSON.stringify(plan(...Array(33).fill(gate()))),
  ])
    assert.throws(() => decodePlan(invalid))
})

test('模型不得指定任意方法、凭空改变资产、注入执行结果或传递错误选项', () => {
  for (const invalid of [
    null,
    'build-bridge',
    {},
    { id: 'observe-world' },
    bridge('reset'),
    gate('dismantle'),
    bridge('toString'),
    bridge('open-gate'),
    gate('test-boat'),
    gate('build-bridge'),
    bridge('build-water-gate'),
    { ...bridge(), kind: '__proto__' },
    { ...bridge(), result: '伪造的成功' },
    { ...bridge(), options: null },
    { ...bridge(), options: [] },
    { ...bridge(), options: { cart: 'false' } },
    { ...gate(), options: { boat: true } },
    { ...bridge(), options: { wood: 0 } },
    { ...bridge(), options: JSON.parse('{"__proto__":{"cart":true}}') },
  ]) {
    assert.throws(() => decoded(invalid))
    assert.throws(() => simulate(initial(), plan(invalid)))
  }
})

test('多工地组合按最新资源预演，每步重放与预演完全一致', () => {
  const w = initial()
  const p = decoded(
    bridge('build-bridge', { cart: true, boat: true }),
    gate(),
    gate('open-gate'),
    bridge('test-cart'),
    bridge('test-boat'),
    bridge('test-walk'),
  )
  const out = simulate(w, p)
  assert.deepEqual(w, initial())
  assert.equal(out.world.forest, 12)
  assert.equal(out.world.salvage, 0)
  assert.equal(out.world.stone, 2)
  assert.ok(out.world.bridge.verified && out.world.gate.verified && out.world.opened)
  for (const skill of skills) assert.ok(out.steps.some((step) => step.id === skill.id))
  assert.deepEqual(
    out.steps.slice(-4).map((s) => s.id),
    ['open-gate', 'test-cart', 'test-boat', 'test-walk'],
  )
  let live = w
  for (const step of out.steps) {
    const before = structuredClone(live)
    const applied = applyAction(live, { ...step, result: '伪造的成功' })
    assert.deepEqual(live, before)
    assert.equal(applied.result, step.result)
    live = applied.world
  }
  assert.deepEqual(live, out.world)
})

test('护林为硬限制，跨工程材料不足时不提交前一个工程，也不自动降低载重', () => {
  const w = initial()
  const protectedContext = { protect: true }
  const override = bridge('build-bridge', { protect: false })
  const foot = simulate(w, plan(override), protectedContext)
  assert.equal(foot.world.forest, 24)
  assert.equal(foot.world.bridge.plan.protect, true)
  assert.throws(() => simulate(w, plan(gate(), override), protectedContext), /第 2 项.*旧木不足/)
  assert.throws(
    () => simulate(w, plan(bridge('build-bridge', { cart: true })), protectedContext),
    /旧木不足/,
  )
  assert.deepEqual(w, initial())
})

test('运料后按差额改图，保留其他选项，重复建造不重复消耗，落地后拒绝擅改', () => {
  const w = simulate(initial(), plan(bridge('transport-material', { cart: true }))).world
  assert.equal(w.bridge.delivered, 12)
  const high = simulate(w, plan(bridge('build-bridge', { boat: true })))
  assert.throws(() => applyAction(high.world, bridge('gather-material')), /重复采集/)
  assert.equal(high.world.forest, w.forest - 2)
  assert.ok(high.world.bridge.plan.cart && high.world.bridge.plan.boat)
  const repeated = simulate(high.world, plan(bridge(), bridge()), { protect: true })
  assert.equal(repeated.world.forest, high.world.forest)
  assert.equal(repeated.world.stone, high.world.stone)
  assert.ok(!repeated.steps.some((s) => s.id === 'gather-material'))
  assert.throws(() => simulate(high.world, plan(bridge('build-bridge', { boat: false }))), /拆除/)
})

test('试行与开关闸不能偷偷开工，失败后只补上开闸再试', () => {
  const w = initial()
  for (const a of [gate('close-gate'), gate('open-gate'), bridge('test-walk')])
    assert.throws(() => simulate(w, plan(a)), /验收/)
  const ready = simulate(w, plan(gate(), bridge('build-bridge', { boat: true }))).world
  assert.throws(() => simulate(ready, plan(bridge('test-boat'))), /水门关闭/)
  assert.throws(() => simulate(ready, plan(bridge('test-cart'))), /设计载荷/)
  const repaired = simulate(ready, plan(gate('open-gate'), bridge('test-boat')))
  assert.equal(repaired.steps.length, 2)
  assert.equal(repaired.world.stone, ready.stone)
  assert.equal(ready.opened, false)
  assert.equal(applyAction(repaired.world, gate('open-gate')).world.opened, true)
  assert.equal(applyAction(repaired.world, gate('close-gate')).world.opened, false)
})
