import test from 'node:test'
import assert from 'node:assert/strict'
import { requestedMass, loadRequirements } from '../skill-engine/load-order.js'
import { loadOptions } from '../skill-engine/load-options.js'
import { experimentTurn } from '../ai/experiment.js'
import { initial } from '../skill-engine/engine.js'
import { commission } from '../skill-engine/blueprints.js'
import { firstTrial } from '../skill-engine/workbench.js'

test('从当轮的明确车辆总重约束规划，公吨换算精确到公斤且保留通船', () => {
  for (const [text, kg] of [
    ['桥承重 600 kg', 600],
    ['６００ＫＧ 的车', 600],
    ['总重 1.001 吨', 1001],
    ['0.0800吨', 80],
    ['2000 千克', 2000],
    ['600.0 公斤', 600],
    ['小车重0.6吨', 600],
  ])
    assert.equal(requestedMass(text), kg)
  assert.equal(requestedMass('给行人建桥'), undefined)
  assert.deepEqual(loadRequirements('帮 600kg 的车过桥，还得通船', ['walk']), [
    'walk',
    'load:600',
    'boat',
  ])
  assert.deepEqual(loadRequirements('给0.6吨车搭桥，无需通船', ['load:600']), ['load:600'])
  assert.throws(() => loadRequirements('桥上试车重600kg', ['load:601']), /不同/)
})
test('总重含糊、单位冲突、盲取数字尾部、非整数和超界均要求确认', () => {
  for (const text of [
    '只写kg',
    '载荷六百公斤',
    '600kg或700kg',
    '200 至 600 kg',
    '600-800千克',
    '0.4001吨',
    '1.6001 吨',
    '79 千克',
    '2.1吨',
    '-300kg',
    '载重600.5kg',
    '1,200kg',
    '1e300kg',
    '600 kg左右',
    '小于 600kg',
    '不是 600kg',
    '300+300kg',
  ])
    assert.throws(() => requestedMass(text), text)
})
test('按库存和河段给出预览，遵守指定位置、禁墩和通船，现桥独立试算且不写状态', () => {
  const w = initial(),
    saved = structuredClone(w)
  const result = loadOptions(w, '造一座能过0.6吨小车的通船桥')
  assert.equal(result.kg, 600)
  assert.equal(result.survey.station, 5)
  const chosen = result.survey.find(5)
  assert.equal(chosen.recipe.load, 600)
  assert.ok(chosen.parts.pier && chosen.parts.raised)
  assert.equal(result.survey.find(10).parts, null)
  const without = loadOptions(w, '不设桥墩，建总重600千克的通船桥')
  assert.ok(without.canPlan)
  assert.equal(without.survey.find(5).parts, null)
  assert.equal(without.survey.find(0).parts.beam, true)
  assert.equal(loadOptions(w, '01号建600kg桥').survey.station, 0)
  assert.equal(loadOptions(w, '帮我造桥'), undefined)
  assert.throws(() => loadOptions(w, '在13号造600kg桥'), /桥址/)
  assert.throws(() => loadOptions(w, '抽两块闸板，然后建600kg桥'), /分开/)
  assert.match(loadOptions(w, '2000公斤的车过桥').summary, /1600/)
  const built = commission(w, chosen.parts, true).world
  assert.match(loadOptions(built, '600公斤能过桥吗，还能通船吗').summary, /恰好.*畅通/)
  assert.match(loadOptions(built, '试载601kg').summary, /超载 1 kg/)
  assert.deepEqual(w, saved)
})
test('DSH 服务独立提取总重与通船，非法条件不请求模型，模型不可擅自删改', async () => {
  const site = { station: 5, wood: 8, stone: 16 }
  const payload = {
    goal: '桥承重0.6吨，还要通船',
    required: [],
    current: firstTrial(site),
    site,
    records: [],
  }
  let calls = 0
  const turn = (change, targets) =>
    experimentTurn(
      { ...payload, ...change },
      {
        ask: async (prompt) => {
          calls++
          assert.match(prompt, /"required":\["load:600","boat"\]/)
          return JSON.stringify({ targets, route: [] })
        },
      },
    )
  for (const change of [{ goal: '1.2吨或600kg' }, { required: ['load:700'] }, { goal: '总重2100kg' }])
    await assert.rejects(turn(change, []), { status: 400 })
  assert.equal(calls, 0)
  for (const targets of [['load:600'], ['boat'], ['load:500', 'boat']])
    await assert.rejects(turn({}, targets), { status: 422 })
  const ok = await turn({}, ['boat', 'load:600'])
  assert.deepEqual(ok.targets, ['boat', 'load:600'])
  assert.deepEqual(payload.required, [])
})
test('试用后再次编辑的部件仍需满足选定总重、船只和支点条件', () => {
  const w = initial()
  const { survey } = loadOptions(w, '帮我造总重 0.6 t 能通船的桥')
  const parts = survey.find(5).parts
  assert.match(commission(w, { ...parts, pier: false }, true, 600, survey.limits).reason, /超载/)
  assert.match(commission(w, { ...parts, raised: false }, true, 600, survey.limits).reason, /通船/)
  assert.match(commission(w, parts, true, 600, { noPier: true }).reason, /不设墩/)
  assert.equal(commission(w, parts, true, 600, survey.limits).world.bridge.verified, true)
  assert.throws(() => loadOptions(w, '不要在01号建600kg桥'), /桥址/)
  assert.deepEqual(loadRequirements('600公斤不设墩', []), ['noPier', 'load:600'])
})
