import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial, trial } from '../skill-engine/workbench.js'
import { learn } from '../skill-engine/lessons.js'
import { suggest } from '../skill-engine/experiment-planner.js'

const site = { wood: 8, stone: 16, station: 5 }
const a = firstTrial(site)
const b = { ...a, deck: 8, boards: 0 }
const c = { ...b, raised: true }
const lessons = [learn(site, b, c, '垫高'), learn(site, a, b, '抽板搭桥')]
test('先搭桥再垫高，技能逆序存放也可组合，每步单独复验并显示损失', () => {
  const input = structuredClone(a)
  const result = suggest(site, input, ['walk', 'boat'], [{ version: 1 }, ...lessons])
  assert.equal(result.plans.length, 1)
  const plan = result.plans[0]
  assert.deepEqual(
    plan.steps.map((s) => s.name),
    ['抽板搭桥', '垫高'],
  )
  assert.deepEqual(plan.losses, ['阻止倒灌'])
  assert.deepEqual(plan.steps[0].parts, b)
  assert.deepEqual(plan.parts, c)
  assert.deepEqual(plan.after, trial(site, c))
  assert.deepEqual(input, a)
})
test('枚举有限部件，优先保留挡水效果。无可用技能仍能在本地求解', () => {
  const roomy = { ...site, wood: 14 }
  const plan = suggest(roomy, a, ['boat', 'cart'], lessons).plans[0]
  assert.deepEqual(plan.losses, [])
  assert.deepEqual(plan.steps, [])
  assert.equal(plan.parts.boards, 4)
  assert.equal(plan.after.load, 1200)
  assert.equal(plan.after.boat, true)
  assert.equal(plan.after.wood, 0)
})
test('说明水位、缺料和河道限制，不能凭空增发库存', () => {
  assert.match(suggest(site, a, ['boat', 'block']).reason, /4 木/)
  assert.match(suggest(site, a, ['drain']).reason, /内水/)
  assert.match(suggest(site, { ...a, inner: 6 }, ['block']).reason, /水位/)
  assert.equal(suggest({ ...site, station: 0 }, a, ['cart', 'boat']).pier.recipe.channel, 3.5)
  assert.match(suggest({ ...site, station: 10 }, a, ['cart']).reason, /1200/)
  assert.match(suggest({ ...site, stone: 6 }, a, ['boat', 'cart']).reason, /4 石/)
  assert.match(suggest(site, a, ['block']).reason, /无需/)
})
test('拒绝未知、重复或互斥目标，排水只改变挡板', () => {
  for (const goals of [null, [], ['__proto__'], ['walk', 'walk'], ['drain', 'block'], ['fake']])
    assert.throws(() => suggest(site, a, goals), /目标|相反/)
  const wet = { ...a, inner: 4, outer: 2 }
  const plan = suggest(site, wet, ['drain']).plans[0]
  assert.deepEqual(plan.parts, { ...wet, boards: 3 })
  assert.equal(plan.after.flow, '向外排水')
})
test('跨址解法保留有用效果，学习组合存在代价时仍可比较本地方案', () => {
  const all = suggest({ ...site, wood: 12 }, a, ['boat'], lessons)
  assert.equal(all.plans.length, 2)
  assert.deepEqual(all.plans[0].losses, [])
  assert.equal(all.plans[1].steps.length, 2)
  assert.deepEqual(all.plans[1].losses, ['阻止倒灌'])
})
