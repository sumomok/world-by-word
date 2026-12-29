import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readDraft,
  adaptDraft,
  replayWater,
  compareWater,
  reviewDraftSites,
} from '../skill-engine/drafts.js'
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

const bridge = {
  ...input,
  version: 2,
  pinned: { ...base, deck: 8, boards: 0 },
  parts: { ...base, deck: 8, boards: 0, raised: true, pier: true },
  load: { kg: 600, enabled: true, boat: true, noPier: false },
  water: { actions: [], leaky: false },
}
test('试载草稿只记输入，跨站重新核算重量、通船、对照与支点条件', () => {
  const raw = structuredClone(bridge)
  raw.load.ok = true
  raw.load.margin = 9000
  raw.checks = { result: { ok: true } }
  const draft = readDraft(raw)
  assert.deepEqual(draft.load, bridge.load)
  assert.equal(draft.checks, undefined)
  const home = adaptDraft(draft, site)
  assert.equal(home.checks.result.ok, true)
  assert.equal(home.checks.result.margin, 0)
  assert.equal(home.checks.pinned.margin, -300)
  const canyon = adaptDraft(draft, { ...site, station: 0 })
  assert.equal(canyon.checks.original.ok, true)
  assert.equal(canyon.checks.result.ok, false)
  assert.equal(canyon.checks.result.margin, 200)
  assert.match(canyon.checks.result.failures.join(), /通船.*航道差 0\.5 米/)
  const away = adaptDraft(draft, { ...site, station: 10, wood: 10 })
  assert.equal(away.checks.result.margin, -120)
  assert.equal(away.parts.deck, 10)
  assert.match(away.checks.result.failures.join(), /超载 120 kg/)
  const excluded = adaptDraft({ ...draft, load: { ...draft.load, noPier: true } }, site)
  assert.match(excluded.checks.result.failures.join(), /不设墩/)
  assert.equal(raw.parts.deck, 8)
})
test('旧草稿忽略伪造载重，试载记录允许未合龙，拒绝错误总重、隐藏约束和异常开关', () => {
  const old = readDraft({ ...input, load: bridge.load })
  assert.equal(old.load, undefined)
  assert.equal(adaptDraft(old, site).checks, undefined)
  for (const load of [
    null,
    undefined,
    { ...bridge.load, kg: '600' },
    { ...bridge.load, kg: 79 },
    { ...bridge.load, kg: 2001 },
    { ...bridge.load, enabled: false },
    { ...bridge.load, boat: 0 },
    { ...bridge.load, noPier: 'false' },
  ])
    assert.throws(() => readDraft({ ...bridge, load }))
  const inactive = {
    ...input,
    version: 2,
    load: { kg: 850, enabled: false, boat: false, noPier: false },
  }
  const sample = adaptDraft(inactive, site)
  assert.match(sample.checks.result.failures.join(), /未合龙/)
  assert.deepEqual(sample.load, inactive.load)
})
test('十一处草稿复验分开报告目标不符、原始对照缺料与重放中途透支', () => {
  const rows = reviewDraftSites(bridge, site)
  assert.equal(rows.length, 11)
  assert.deepEqual(
    rows.filter((r) => r.ok).map((r) => r.station),
    [2, 3, 4, 5, 6],
  )
  assert.match(rows[0].failures.join(), /通船/)
  assert.match(rows[10].reason, /试搭.*缺 2 木/)
  const pinned = { ...bridge, site: { ...site, wood: 10 }, pinned: { ...bridge.pinned, beam: true } }
  assert.match(reviewDraftSites(pinned, site)[5].reason, /对照.*缺 2 木/)
  const temporary = {
    ...bridge,
    site: { ...site, wood: 10 },
    water: { leaky: false, actions: ['insert', 'tick', 'remove'] },
  }
  const shifted = reviewDraftSites(temporary, site)
  assert.match(shifted[5].reason, /试验渠第 1 步/)
  assert.equal(shifted[2].ok, true)
  assert.throws(() => reviewDraftSites(input, site), /没有记录/)
})
