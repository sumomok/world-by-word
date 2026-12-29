import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import { learnLayout, previewLayoutSkill } from '../skill-engine/layout-skills.js'
import { layoutActions } from '../skill-engine/layout-run.js'
import { layoutHistory } from '../skill-engine/layout-records.js'

const site = { station: 5, wood: 8, stone: 16 }
const parts = firstTrial(site)
const ticks = Array(3).fill('tick'),
  fall = Array(3).fill('fall'),
  move = Array(4).fill('boards>deck')
const a = [...move, 'rise', ...ticks, ...fall, ...ticks]
const b = ['deck>boards', 'rise', ...ticks, ...fall, 'boards>deck', ...move, ...ticks]
const raw = { version: 1, site, parts, leaky: false, name: '退水再铺桥', note: '', a, b }
const preview = (goal, water = parts, leaky = false, weather) =>
  previewLayoutSkill(raw, goal, site, water, leaky, weather)
test('同一对试摆因目标不同学出两种时机，保留代价，外水不是部件技能', () => {
  const snap = structuredClone(raw)
  const flood = preview('peak')
  assert.equal(flood.learned.winner, 'b')
  assert.equal(flood.improvement, 360)
  assert.deepEqual(flood.learned.sequence, ['deck>boards', ...ticks, 'boards>deck', ...move, ...ticks])
  assert.deepEqual(flood.learned.baseline, [...move, ...ticks, ...ticks])
  assert.equal(flood.target.b.walking - flood.target.a.walking, -3)
  const walk = preview('walking')
  assert.equal(walk.improvement, 3)
  assert.equal(walk.learned.winner, 'a')
  assert.equal(walk.target.b.peak - walk.target.a.peak, 360)
  assert.deepEqual(walk.plan, { left: b, right: a })
  const history = layoutHistory(site, parts, false, walk.plan.right)
  assert.deepEqual(history.at(-1).run, walk.target.b.run)
  assert.deepEqual(layoutActions(history.at(-1).log), a)
  walk.plan.right.pop()
  assert.deepEqual(raw, snap)
})
test('更换水位或板缝后，已学次序反转、持平或越界都不执行，不偷换对照', () => {
  const reversal = preview('peak', { ...parts, inner: 5, outer: 5 }, true)
  assert.equal(reversal.learned.winner, 'b')
  assert.equal(reversal.improvement, -7)
  assert.match(reversal.reason, /反转.*7 L/)
  assert.equal(reversal.plan, undefined)
  const tie = preview('peak', { ...parts, inner: 5, outer: 5 })
  assert.match(tie.reason, /持平/)
  assert.equal(tie.plan, undefined)
  assert.throws(() => preview('peak', { ...parts, outer: 6 }), /边界/)
  assert.throws(() => preview('walking', { ...parts, deck: 0 }), /第 1 步/)
})
test('不附加涨退水时独立复验，原水情越界仍可单独试验操作', () => {
  const current = preview('walking', { ...parts, outer: 6 }, false, 'steady')
  assert.equal(current.improvement, 3)
  assert.deepEqual(current.target.a.schedule, [...ticks, ...ticks])
  assert.deepEqual(current.plan.right, [...move, ...ticks, ...ticks])
  assert.equal(current.target.b.run.water.exchange, 0)
  assert.throws(() => preview('walking', parts, false, 'other'), /水情/)
  assert.throws(() => preview('peak', parts, 1), /板缝/)
})
test('货车通行时长与行人分开验证，不能反向装拆梁墩或透支材料', () => {
  const good = { ...site, wood: 10 }
  const original = { ...parts, deck: 8, boards: 0 }
  const trip = {
    ...raw,
    site: good,
    parts: original,
    a: ['beam', 'tick', 'pier'],
    b: ['beam', 'pier', 'tick'],
  }
  const result = previewLayoutSkill(trip, 'driving', good, original, false)
  assert.equal(result.improvement, 1)
  assert.equal(result.target.a.walking, result.target.b.walking)
  assert.throws(() => learnLayout(trip, 'walking'), /持平/)
  assert.throws(
    () => previewLayoutSkill(trip, 'driving', good, { ...original, pier: true }, false),
    /装拆/,
  )
  assert.throws(() => previewLayoutSkill(trip, 'driving', site, original, false), /木板/)
})
test('拒绝伪造成绩、错序、无操作优势、不同终态和未知目标', () => {
  assert.throws(
    () => learnLayout({ ...raw, peak: 1, improvement: 99, winner: 'a', b: a }, 'peak'),
    /持平/,
  )
  assert.throws(() => learnLayout({ ...raw, b: [...b, 'pier'] }, 'peak'), /最终部件/)
  assert.throws(() => learnLayout({ ...raw, b: [...b, 'tick'] }, 'peak'), /时长/)
  assert.throws(
    () => learnLayout({ ...raw, a: ['tick'], b: ['boards>deck', 'tick', 'deck>boards'] }, 'peak'),
    /保持不动/,
  )
  for (const goal of ['drivingX', '__proto__', ['peak'], null])
    assert.throws(() => learnLayout(raw, goal), /目标/)
})
