import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import { replayWater } from '../skill-engine/drafts.js'
import { learnWater } from '../skill-engine/water-skills.js'
import { planWater, applyWaterPlan } from '../skill-engine/water-planner.js'

const site = { station: 5, wood: 8, stone: 16 }
const parts = firstTrial(site)
const idle = { leaky: false, actions: [] }
const goal = { goal: 'store', seconds: 10, tide: 'none', at: 0 }
const sample = learnWater(
  site,
  parts,
  { ...idle, actions: ['remove', 'tick'] },
  'store',
  '引水一秒',
).record
test('固定同一时限，允许效果略低但更省操作的方案，技能与搜索等效时优先复用', () => {
  const { baseline, choices, learned } = planWater(site, parts, idle, goal, [sample])
  assert.equal(baseline.final, 1000)
  assert.deepEqual(
    choices.map((c) => [c.cost, c.gain, c.source?.name]),
    [
      [2, 499, undefined],
      [1, 473, '引水一秒'],
    ],
  )
  assert.deepEqual(learned, [{ name: sample.name, gain: 473 }])
  assert.equal(choices[1].source.delay, 0)
  assert.deepEqual(idle, { leaky: false, actions: [] })
  const plateau = planWater(site, parts, idle, { ...goal, tide: 'fall', at: 4 })
  assert.deepEqual(
    plateau.choices.map((c) => c.cost),
    [1],
  )
})
test('每条候选路线承受相同涨退水，时刻和过程均可从原始水渠重放', () => {
  const live = { leaky: true, actions: ['remove', 'tick', 'fall', 'tick'] }
  const initial = replayWater(site, parts, live).state
  for (const tide of ['none', 'rise', 'fall'])
    for (const target of ['peak', 'store', 'drain']) {
      const options = { ...goal, goal: target, tide, at: 4 }
      const { baseline, choices } = planWater(site, parts, live, options, [sample])
      for (const choice of [baseline, ...choices]) {
        assert.equal(choice.series[0], initial.actual.inner)
        assert.equal(choice.series.length, 11)
        assert.equal(choice.actions.filter((a) => a === tide).length, tide === 'none' ? 0 : 1)
        if (tide !== 'none')
          assert.equal(
            choice.actions.slice(0, choice.actions.indexOf(tide)).filter((a) => a === 'tick').length,
            4,
          )
        const { flow, water } = applyWaterPlan(site, parts, live, options, [sample], choice)
        assert.deepEqual(water.actions.slice(0, live.actions.length), live.actions)
        assert.deepEqual(
          flow.history.slice(-11).map((s) => s.actual.inner),
          choice.series,
        )
        assert.equal(flow.state.actual.inner, choice.final)
        assert.equal(flow.state.seconds, 12)
        const total =
          initial.actual.inner +
          initial.actual.outer +
          (tide === 'fall' ? -500 : tide === 'rise' ? 500 : 0)
        for (const pool of [flow.state.actual, flow.state.reference])
          assert.equal(pool.inner + pool.outer, total)
      }
    }
})
test('技能只提供抽插时刻，不能携带原潮汐、伪造动作或消耗不可用的材料', () => {
  const start = { ...parts, boards: 3 }
  const source = learnWater(
    site,
    start,
    { ...idle, actions: ['insert', 'tick', 'fall', 'tick'] },
    'peak',
    '落板',
  ).record
  const options = { ...goal, goal: 'peak' }
  const { choices } = planWater(site, start, idle, options, [
    { ...source, sequence: ['rise', 'rise'] },
    { version: 3 },
  ])
  assert.equal(choices[0].source.name, '落板')
  assert.equal(choices[0].actions.includes('fall'), false)
  assert.equal(choices[0].actions.includes('rise'), false)
  const blocked = planWater({ ...site, wood: 7 }, start, idle, options, [source])
  assert.equal(blocked.choices.length, 0)
  assert.match(blocked.reasons.join(''), /木板/)
  const duration = learnWater(
    site,
    parts,
    { ...idle, actions: ['remove', ...Array(11).fill('tick')] },
    'store',
    '长试验',
  )
  assert.equal(planWater(site, parts, idle, goal, [duration.record]).learned[0].reason, '超过时限')
})
test('异常参数、外水越界、超长和篡改的计划均不执行', () => {
  for (const overrides of [
    { goal: 'wrong' },
    { seconds: 0 },
    { seconds: 1000 },
    { at: 10 },
    { at: 0.5 },
    { tide: 'remove' },
  ])
    assert.throws(() => planWater(site, parts, idle, { ...goal, ...overrides }))
  assert.throws(() => planWater(site, { ...parts, outer: 6 }, idle, { ...goal, tide: 'rise' }), /边界/)
  assert.throws(
    () => planWater(site, parts, { ...idle, actions: Array(4090).fill('tick') }, goal),
    /上限/,
  )
  const { choices } = planWater(site, parts, idle, goal)
  choices[0].actions[0] = 'rise'
  assert.throws(() => applyWaterPlan(site, parts, idle, goal, [], choices[0]), /预演条件/)
})
