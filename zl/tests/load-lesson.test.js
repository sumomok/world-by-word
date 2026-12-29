import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import { learn, readLesson, reviewLesson, loadTarget } from '../skill-engine/lessons.js'
import { checkTargets, suggest, replayRoute } from '../skill-engine/experiment-planner.js'
import { experimentTurn } from '../ai/experiment.js'

const site = { station: 5, wood: 8, stone: 16 }
const start = firstTrial(site)
const deck = { ...start, boards: 0, deck: 8 }
const pier = { ...deck, pier: true }
const load = loadTarget(600)
const taught = learn(site, deck, pier, '私密的加墩方法', 600)
const records = [learn(site, start, deck, '抽板搭桥'), taught]
test('仅新增承重也能用同一辆试载车形成证据，否决原来已过、仍然超载和伪造成绩', () => {
  assert.throws(() => learn(site, deck, pier, '改', 300), /对照已经/)
  assert.throws(() => learn(site, deck, pier, '改', 601), /超载 1/)
  assert.throws(() => learn(site, deck, pier, '改'), /还没有/)
  assert.equal(taught.version, 2)
  assert.deepEqual(readLesson({ ...taught, load: 2000, success: true }), taught)
  assert.equal(readLesson({ ...records[0], kg: 600 }).kg, undefined)
  for (const kg of ['600', 601, 300, 0, undefined, NaN, null])
    assert.throws(() => readLesson({ ...taught, kg }))
  const result = reviewLesson(taught, site, deck)
  assert.deepEqual(result.targets, ['试载 600 kg'])
  assert.deepEqual(result.evidence, [{ action: '安装桥墩', lost: ['试载 600 kg'] }])
  assert.equal(result.examples.filter((r) => !r.reason).length, 7)
  assert.match(result.examples[10].reason, /木板/)
  const far = reviewLesson(taught, { ...site, station: 10, wood: 10 }, { ...deck, deck: 10 })
  assert.match(far.reason, /承重只有 480 kg/)
  assert.match(reviewLesson(taught, site, start).reason, /合龙|木板/)
})
test('以试载为硬条件搜索和串联，能解释缺木与通船限制，目标不能重复或越界', () => {
  for (const keys of [
    ['load:0'],
    ['load:80.5'],
    ['load:080'],
    ['load:2001'],
    ['load:80', 'load:1200'],
    ['load:0x50'],
    ['load:600kg'],
  ])
    assert.throws(() => checkTargets(keys))
  const plan = suggest(site, start, [load], records).plans[0]
  assert.deepEqual(plan.parts, pier)
  assert.equal(plan.steps.length, 2)
  assert.match(suggest(site, start, ['load:601']).reason, /缺 2 木/)
  assert.equal(suggest({ ...site, station: 0 }, start, ['load:801', 'boat']).pier.recipe.load, 1200)
  assert.match(suggest({ ...site, station: 0 }, start, ['load:1201', 'boat']).reason, /1200 kg.*差 1 kg/)
  assert.match(suggest({ ...site, station: 10 }, start, ['load:1000']).reason, /960 kg/)
  assert.throws(() => replayRoute(site, start, ['load:601'], records, [0, 1]), /未达到/)
})
test('离线 DSH 允许按编号组合 600 kg 技能，拒绝替换目标和从名字猜测载重', async () => {
  const data = { goal: '按试载重量过桥', site, current: start, records, required: [load] }
  const turn = (targets, route = [0, 1]) =>
    experimentTurn(data, {
      ask: async (prompt) => {
        assert.doesNotMatch(prompt, /私密/)
        assert.match(prompt, /试载 600 kg/)
        return JSON.stringify({ targets, route })
      },
    })
  assert.deepEqual(await turn([load]), { targets: [load], route: [0, 1] })
  assert.equal((await turn([load], [0])).rejected, true)
  await assert.rejects(turn(['load:599']), /目标/)
  await assert.rejects(
    experimentTurn(
      { ...data, required: [] },
      { ask: async () => JSON.stringify({ targets: [load], route: [0, 1] }) },
    ),
    /目标/,
  )
})
