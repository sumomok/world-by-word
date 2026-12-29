import assert from 'node:assert/strict'
import test from 'node:test'
import { firstTrial } from '../skill-engine/workbench.js'
import {
  learnWater,
  readWaterSkill,
  previewWater,
  describeSequence,
  waterMap,
} from '../skill-engine/water-skills.js'
import { replayWater } from '../skill-engine/drafts.js'

const site = { station: 5, wood: 8, stone: 16 }
const parts = firstTrial(site)
const run = (...actions) => ({ leaky: false, actions })
const intake = learnWater(site, parts, run('remove', 'tick'), 'store', '引灌')
test('时序技能从同水位的原始对照验证，不能只靠涨退水或计时之后的操作学习', () => {
  assert.equal(intake.evidence.gain, 120)
  assert.equal(intake.evidence.baseline, 1000)
  assert.equal(intake.evidence.final, 1120)
  for (const water of [
    run(),
    run('remove'),
    run('tick', 'remove'),
    run('rise', 'tick'),
    run('remove', 'insert', 'tick'),
  ]) {
    assert.throws(() => learnWater(site, parts, water, 'store', '无效'))
  }
  assert.throws(() => learnWater(site, parts, run('remove', 'tick'), 'drain', '反向'), /未能/)
  const raw = { ...intake.record, evidence: { gain: 500 }, sequence: ['rise', 'insert'] }
  assert.deepEqual(readWaterSkill(raw), intake)
  for (const extra of [
    { goal: 'toString' },
    { goal: 'peak' },
    { name: ' ' },
    { version: 2 },
    { water: run('run') },
    { water: run('insert', 'tick') },
  ]) {
    assert.throws(() => readWaterSkill({ ...raw, ...extra }))
  }
})
test('原水位与涨退水只作证据，重演不会自动调水或沿用未验证的尾部动作', () => {
  const source = run('tick', 'fall', 'fall', 'fall', 'remove', 'tick', 'insert')
  const learner = learnWater(site, { ...parts, inner: 4 }, source, 'drain', '退水排涝')
  assert.deepEqual(learner.sequence, ['tick', 'remove', 'tick'])
  assert.equal(learner.evidence.gain, 120)
  assert.match(describeSequence(learner.sequence), /1 秒抽 1 块.*2 秒观察/)
  const dry = previewWater(learner.record, site, { ...parts, inner: 4 }, run())
  assert.match(dry.reason, /消失/)
  assert.equal(dry.flow, undefined)
  const drained = previewWater(learner.record, site, { ...parts, inner: 4, outer: 0 }, run())
  assert.equal(drained.flow.state.exchange, 0)
  assert.equal(drained.result.gain, 120)
  assert.deepEqual(drained.water.actions, learner.sequence)
  assert.equal(source.actions.length, 7)
})
test('从正在流动的水池另起对照，不复用旧对照，继续计时并保留撤销链', () => {
  const live = run('remove', 'tick')
  const { water, flow, result } = previewWater(intake.record, site, parts, live)
  assert.equal(result.baseline, 1215)
  assert.equal(result.final, 1240)
  assert.equal(result.gain, 25)
  assert.equal(flow.state.reference.inner, 1000)
  assert.equal(flow.state.actual.inner, result.final)
  assert.equal(flow.state.seconds, 2)
  assert.deepEqual(flow.undo[2].at(-1), replayWater(site, parts, live).state)
  assert.deepEqual(water.actions, ['remove', 'tick', 'remove', 'tick'])
  assert.deepEqual(live, run('remove', 'tick'))
  const leaking = previewWater(intake.record, site, parts, { leaky: true, actions: [] })
  assert.equal(leaking.result.baseline, 1003)
  assert.equal(leaking.result.final, 1122)
})
test('重新核算挡板、临时用料、渗漏和记录上限，无法复现不推进实验', () => {
  const p = { ...parts, boards: 3 }
  const block = learnWater(site, p, run('insert', 'tick'), 'peak', '拦水')
  assert.equal(block.evidence.gain, 120)
  assert.equal(block.evidence.minWood, 0)
  assert.throws(() => previewWater(block.record, { ...site, wood: 7 }, p, run()), /木板/)
  assert.throws(() => previewWater(intake.record, site, { ...p, boards: 0 }, run()), /没有挡板/)
  assert.throws(() => previewWater(intake.record, site, p, run(...Array(4095).fill('tick'))), /记录过长/)
})
test('49 个初始边界组合逐一复验，可看到同一方法改善、失效和反转', () => {
  const cells = waterMap(intake.record, site, parts, run())
  assert.equal(cells.length, 49)
  assert.equal(cells.filter((c) => c.gain > 0).length, 4)
  assert.equal(cells.filter((c) => c.gain < 0).length, 4)
  for (const c of cells) {
    const res = previewWater(
      intake.record,
      site,
      { ...parts, inner: c.inner * 2, outer: c.outer * 2 },
      run(),
    )
    assert.equal(c.gain, res.result.gain)
    assert.equal(!!res.flow, c.gain > 0)
  }
})
