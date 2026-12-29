import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutExample, layoutFrames } from '../skill-engine/layout-film.js'
import { revisitLayout } from '../skill-engine/layout-records.js'
import { planLayout } from '../skill-engine/layout-planner.js'

const record = layoutExample()
const { site, parts } = record
test('内置示例保留独立输入，复现 6 秒防倒灌与通行的取舍，可继续调整时机', () => {
  const copy = layoutExample()
  copy.parts.deck = 0
  copy.b.pop()
  assert.deepEqual(layoutExample(), record)
  const frames = layoutFrames(site, parts, false, record)
  assert.equal(frames.length, 7)
  assert.deepEqual(frames[0].a, frames[0].b)
  const { a, b } = frames[3]
  assert.deepEqual(
    [a.parts.deck, a.water.actual.inner, b.parts.deck, b.water.actual.inner],
    [8, 1360, 3, 1000],
  )
  assert.deepEqual(frames[4].actionsB, ['fall', 'fall', 'fall', ...Array(5).fill('boards>deck'), 'tick'])
  assert.deepEqual(
    frames.flatMap((f) => f.actionsA),
    record.a,
  )
  assert.deepEqual(
    frames.flatMap((f) => f.actionsB),
    record.b,
  )
  const plan = planLayout(record, site, parts, false, {
    goal: 'peak',
    weather: 'recorded',
    metric: 'walking',
    limit: 4,
  })
  assert.equal(plan.options[0].row.peak, 1120)
})
test('换水位、板缝后逐秒对应重演结果，材料不足和水量越界不跳过', () => {
  const changed = { ...parts, inner: 5, outer: 5 }
  const frames = layoutFrames(site, changed, true, record)
  const { target } = revisitLayout(record, site, changed, true)
  for (const key of ['a', 'b']) {
    assert.deepEqual(
      frames.map((f) => f[key].water.actual.inner),
      target[key].levels,
    )
    assert.deepEqual(frames.at(-1)[key], target[key].run)
  }
  assert.throws(() => layoutFrames(site, { ...parts, outer: 6 }, false, record), /边界/)
  assert.throws(() => layoutFrames(site, { ...parts, boards: 0 }, false, record), /第 1 步/)
})
test('零耗时收尾单独显示，长记录保留起点，拒绝不同水情', () => {
  const ticks = Array(90).fill('tick')
  const frames = layoutFrames(site, parts, false, { a: ticks, b: [...ticks, 'pier'] })
  assert.equal(frames.length, 92)
  assert.ok(frames.at(-1).after)
  assert.equal(frames.at(-1).b.water.seconds, 90)
  assert.deepEqual(frames.at(-1).actionsA, [])
  assert.equal(frames.at(-2).b.parts.pier, false)
  assert.equal(frames.at(-1).b.parts.pier, true)
  for (const b of [
    ['tick', 'rise'],
    ['rise', 'tick'],
    ['tick', 'tick'],
  ])
    assert.throws(() => layoutFrames(site, parts, false, { a: ['tick'], b }), /水情/)
})
