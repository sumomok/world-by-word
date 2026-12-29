import test from 'node:test'
import assert from 'node:assert/strict'
import { readDraft, adaptDraft, replayWater, compareWater } from '../skill-engine/drafts.js'
import { firstTrial } from '../skill-engine/workbench.js'
import { beginFlume, adjustFlume } from '../skill-engine/flume.js'

const site = { station: 5, wood: 8, stone: 16 }
const base = firstTrial(site)
const input = {
  version: 1,
  time: 100,
  name: ' 倒灌试验 ',
  note: '观察挡板',
  site,
  parts: { ...base, boards: 3 },
  pinned: base,
  water: { leaky: true, actions: ['rise', 'remove', 'tick', 'tick', 'fall', 'insert', 'tick'] },
}
test('按输入复算实际组、对照组、历史和撤销，屏蔽注入的结果和无关字段', () => {
  const raw = structuredClone(input)
  raw.parts.active = 'invalid'
  raw.water.actual = { inner: 9000, outer: 0 }
  raw.success = true
  const draft = readDraft(raw)
  assert.deepEqual(draft, { ...input, name: '倒灌试验' })
  const { parts, pinned, flow } = adaptDraft(draft, site)
  let state = beginFlume(site, parts, true)
  for (const [i, action] of input.water.actions.entries()) {
    assert.deepEqual(flow.undo[i].at(-1), state)
    state = adjustFlume(site, parts, state, action)
  }
  assert.deepEqual(flow.state, state)
  assert.equal(flow.history.length, 4)
  assert.deepEqual(flow.history.at(-1), state)
  assert.deepEqual(pinned, base)
  assert.notEqual(pinned, base)
})
test('跨址复验允许承载与航道失效，不自动补料或擅自删掉对照', () => {
  const full = {
    ...input,
    parts: { ...base, deck: 8, boards: 0, pier: true, raised: true },
    water: { actions: [], leaky: false },
  }
  const here = adaptDraft(full, { ...site, station: 0 })
  assert.ok(here.original.boat)
  assert.equal(here.result.boat, false)
  assert.equal(here.parts.deck, 6)
  assert.equal(here.pinned.deck, 4)
  assert.throws(() => adaptDraft(full, { ...site, station: 10 }), /缺 2 木/)
  assert.throws(() => adaptDraft(input, { ...site, wood: 7 }), /对照.*缺 1 木/)
  assert.throws(
    () => adaptDraft({ ...full, parts: { ...full.parts, deck: 7 } }, { ...site, station: 0 }),
    /超过新跨度/,
  )
})
test('中途用料峰值受当前库存限制，即使最终归还也不能先透支', () => {
  const one = { ...input, pinned: null, water: { actions: ['insert', 'remove'], leaky: false } }
  assert.throws(() => adaptDraft(one, { ...site, wood: 7 }), /第 1 步.*木板/)
  assert.equal(adaptDraft(one, site).flow.state.boards, 3)
})
test('重放保留最近 60 步，可拒绝异常数据与超长记录', () => {
  const actions = Array(100).fill('tick')
  const flow = replayWater(site, base, { actions, leaky: false })
  assert.equal(flow.history.length, 61)
  assert.equal(flow.undo.length, 60)
  assert.equal(flow.undo[0].at(-1).seconds, 40)
  assert.equal(flow.undo.at(-1).at(-1).seconds, 99)
  for (const water of [
    { actions: Array(4097).fill('tick'), leaky: false },
    { actions: ['run'], leaky: false },
    { actions: [], leaky: 'true' },
    { actions: ['rise', 'rise', 'rise'], leaky: true },
  ]) {
    assert.throws(() => readDraft({ ...input, water }))
  }
  for (const value of [
    { name: '  ' },
    { note: 'x'.repeat(121) },
    { version: 2 },
    { time: -1 },
    { site: { ...site, station: 11 } },
  ])
    assert.throws(() => readDraft({ ...input, ...value }))
})
test('水位对照使用原始边界输入和相同时间，独立替换本次挡板与板缝设置', () => {
  const before = structuredClone(input)
  const { saved, fixed, series } = compareWater(input, site, { ...base, inner: 5, outer: 1 }, false)
  assert.deepEqual(saved, adaptDraft(input, site).flow.state)
  assert.equal(saved.seconds, fixed.seconds)
  assert.equal(fixed.boards, 4)
  assert.equal(fixed.leaky, false)
  assert.equal(fixed.exchange, saved.exchange)
  assert.deepEqual(series[0], { saved: 1000, fixed: 1000 })
  assert.equal(series.length, 4)
  assert.equal(fixed.actual.inner + fixed.actual.outer, 3000)
  assert.deepEqual(input, before)
  const high = {
    ...input,
    parts: { ...base, boards: 0, outer: 6 },
    water: { leaky: false, actions: [...Array(5).fill('tick'), 'rise'] },
  }
  assert.throws(() => compareWater(high, site, { ...base, boards: 6, deck: 0 }, false), /相同涨退水量/)
})
