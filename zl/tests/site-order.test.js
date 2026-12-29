import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate } from '../skill-engine/engine.js'
import { simulate, makePrompt } from '../skill-engine/planner.js'
import { siteIntent, localSitePlan } from '../skill-engine/site-order.js'
import { planTurn } from '../ai/agent.js'

const pick = (station) => ({ id: 'select-bridge-site', kind: 'bridge', options: { station } })
const build = { id: 'build-bridge', kind: 'bridge' }
const plan = (...actions) => ({ summary: '选址', actions })
const local = (goal, protect = false) =>
  simulate(initial(), localSitePlan(initial(), goal, protect), { goal, protect })
test('中文、全角、前导零统一按界面号码，模型不能遗漏或私换桥址', () => {
  for (const [label, index] of [
    ['一', 0],
    ['０２', 1],
    ['3', 2],
    ['十', 9],
    ['十一', 10],
    ['〇二', 1],
    ['零一', 0],
  ]) {
    const goal = '在' + label + '号架桥'
    assert.equal(siteIntent(goal).station, index)
    const preview = local(goal)
    assert.equal(preview.world.station, index)
    assert.equal(preview.world.bridge.verified, true)
    assert.throws(() => simulate(initial(), plan(build), { goal }), /编号/)
    assert.throws(() => simulate(initial(), plan(pick(5), build), { goal }), /编号/)
    assert.equal(simulate(relocate(initial(), index), plan(build), { goal }).world.station, index)
  }
})
test('歧义、超界、问题和否定不允许自动迁址或在默认位置开工', () => {
  for (const goal of [
    '比较1号和2号桥址',
    '在12号修桥',
    '在0号建桥',
    '在-1号建桥',
    '在1.2号建桥',
    '在1或2号建桥',
    '在二号建桥吗？',
    '别去一号修桥',
    '不要选址',
    '先看看二号桥址',
    '不换址建桥',
  ]) {
    assert.throws(() => local(goal), goal)
    assert.throws(() => simulate(initial(), plan(pick(0)), { goal }), goal)
    if (siteIntent(goal).named) assert.throws(() => simulate(initial(), plan(build), { goal }), goal)
  }
  assert.throws(() => simulate(initial(), plan(pick(0), pick(1)), { goal: '选址' }), /一次/)
  assert.throws(() => simulate(initial(), plan(build, pick(0)), { goal: '选址建桥' }), /先选址/)
})
test('本地按绕行和护林选址，制图不备料，指定位置缺料不能偷偷换址', () => {
  const result = local('帮我选址，不砍树建通船桥')
  assert.equal(result.world.station, 1)
  assert.equal(result.world.forest, 24)
  assert.equal(result.world.bridge.plan.boat, true)
  assert.equal(result.steps[0].id, 'select-bridge-site')
  const paper = local('在二号规划通船桥')
  assert.equal(paper.world.bridge.plan.boat, true)
  assert.equal(paper.world.bridge.placed, false)
  assert.equal(paper.world.salvage, 8)
  assert.throws(() => local('在 04 号修通船桥', true), /缺 1 旧木/)
  assert.throws(() => local('选址修通车桥', true), /旧木/)
  assert.equal(local('选 11 号').steps.length, 1)
  assert.equal(local('选合适的位置，不砍树建通船桥').world.station, 1)
  assert.equal(local('帮我找最窄的地方建桥').world.station, 1)
  assert.throws(() => simulate(initial(), plan(build), { goal: '选址建桥需要多少木料？' }), /询问桥址/)
})
test('模型获得约束并可纠正一次错误编号', async () => {
  const goal = '在二号建桥',
    world = initial()
  assert.equal(JSON.parse(makePrompt({ world, goal }).split('\n').at(-1)).siteRequest.station, 1)
  let n = 0
  const result = await planTurn(
    { goal, world, kind: 'bridge' },
    { ask: async () => JSON.stringify(plan(pick(n++), build)) },
  )
  assert.equal(result.attempts, 2)
  assert.deepEqual(result.plan.actions[0], pick(1))
  assert.deepEqual(world, initial())
})
