import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate } from '../skill-engine/engine.js'
import { firstTrial } from '../skill-engine/workbench.js'
import { learn, readLesson } from '../skill-engine/lessons.js'
import { checkTargets, replayRoute, suggest } from '../skill-engine/experiment-planner.js'
import { experimentTurn } from '../ai/experiment.js'
import { fitDrawing } from '../skill-engine/drawing-fit.js'
import { commission } from '../skill-engine/blueprints.js'
import { readDraft, adaptDraft } from '../skill-engine/drafts.js'
import { loadOptions } from '../skill-engine/load-options.js'
import { loadRequirements } from '../skill-engine/load-order.js'

const site = { station: 5, wood: 10, stone: 16 }
const start = firstTrial(site)
const pier = { ...start, boards: 0, deck: 8, pier: true }
const clear = { ...pier, pier: false, beam: true, raised: true }
const records = [learn(site, start, pier, '带墩过河'), learn(site, pier, clear, '拆墩通航')]
test('禁用部件改变本地解和跨度上限，不把未安装部件当成技能效果', () => {
  const plan = (...goals) => suggest(site, start, goals)
  assert.equal(plan('load:600', 'noPier').plans[0].parts.beam, true)
  assert.equal(plan('load:600', 'noBeam').plans[0].parts.pier, true)
  assert.match(plan('load:600', 'noBeam', 'noPier').reason, /300 kg.*差 300 kg/)
  assert.match(plan('cart', 'noBeam').reason, /600 kg/)
  assert.match(plan('load:601', 'noPier', 'boat').reason, /600 kg.*差 1 kg/)
  assert.throws(() => learn(site, pier, { ...pier, pier: false }, '去墩'), /还没有/)
  assert.throws(() => checkTargets(['noBeam', 'noBeam']), /重复/)
  assert.throws(() => checkTargets(['noPost']), /有效/)
  assert.deepEqual(loadRequirements('不用桥墩，不加横梁，车重300公斤，还要通船', []), [
    'noPier',
    'noBeam',
    'load:300',
    'boat',
  ])
})
test('最终结果没有桥墩也要拒绝中间先建墩再拆的路径，保留合法替代方案', () => {
  const required = ['boat', 'noPier', 'load:600']
  const unrestrained = replayRoute(site, start, ['boat', 'load:600'], records, [0, 1])
  assert.equal(unrestrained.parts.pier, false)
  assert.throws(() => replayRoute(site, start, required, records, [0, 1]), /中途/)
  const plans = suggest(site, start, required, records).plans
  assert.equal(plans.length, 1)
  assert.deepEqual(plans[0].parts, clear)
  assert.deepEqual(plans[0].steps, [])
  assert.deepEqual(records.map(readLesson), records)
})
test('服务端独立抽取禁墩要求，拒绝放松限制或自作主张加限制，中途禁用部件触发本地搜索', async () => {
  const payload = { goal: '小车重0.6吨，还要通船，不设墩', required: [], current: start, site, records }
  const targets = ['boat', 'noPier', 'load:600']
  const reply = (list) =>
    experimentTurn(payload, {
      ask: async (prompt) => {
        assert.match(prompt, /"noPier":"不设墩"/)
        return JSON.stringify({ targets: list, route: [0, 1] })
      },
    })
  assert.deepEqual(await reply(targets), { targets, route: [], rejected: true })
  await assert.rejects(reply(['boat', 'load:600']), { status: 422 })
  await assert.rejects(reply([...targets, 'noBeam']), { status: 422 })
})
test('图纸、主指令、试载草稿和施工共同遵循梁墩限制，兼容旧格式', () => {
  const world = relocate({ ...initial(), salvage: 10, forest: 22 }, 5)
  const goal = '造600公斤的通船桥，不加梁'
  const proposal = loadOptions(world, goal)
  assert.ok(proposal.survey.limits.noBeam)
  const source = { version: 1, name: '通航', kind: 'bridge', station: 5, cart: false, boat: true }
  const fitted = fitDrawing(world, source, { load: 600, noBeam: true })
  assert.throws(() => fitDrawing(world, source, { noBeam: 1 }), /确认/)
  const parts = proposal.survey.find(5).parts
  assert.deepEqual(fitted.rows[5].variants[0].parts, parts)
  assert.ok(parts.pier && parts.raised && !parts.beam)
  assert.equal(commission(world, parts, true, 600, proposal.survey.limits).world.bridge.verified, true)
  assert.match(commission(world, clear, true, 600, proposal.survey.limits).reason, /不加梁/)
  const draft = {
    version: 2,
    name: '留样',
    time: 1,
    note: '',
    site,
    parts: clear,
    water: { leaky: false, actions: [] },
    load: { kg: 600, enabled: true, noPier: false, boat: true, noBeam: true },
  }
  assert.match(adaptDraft(draft, site).checks.result.failures.join(), /不加梁/)
  assert.throws(() => readDraft({ ...draft, load: { ...draft.load, noBeam: 1 } }))
  delete draft.load.noBeam
  assert.ok(adaptDraft(draft, site).checks.result.ok)
})
