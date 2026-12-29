import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import { compareLayouts } from '../skill-engine/layout-run.js'
import { planLayout } from '../skill-engine/layout-planner.js'

const site = { station: 5, wood: 8, stone: 16 },
  parts = firstTrial(site)
const ticks = Array(3).fill('tick'),
  fall = Array(3).fill('fall'),
  move = Array(4).fill('boards>deck')
const raw = {
  version: 1,
  name: '退水铺桥',
  note: '',
  site,
  parts,
  leaky: false,
  a: [...move, 'rise', ...ticks, ...fall, ...ticks],
  b: ['deck>boards', 'rise', ...ticks, ...fall, 'boards>deck', ...move, ...ticks],
}
const search = (limit, options = {}, leaky = false) =>
  planLayout(raw, site, parts, leaky, { goal: 'peak', metric: 'walking', limit, ...options })
test('只移动一个时刻的整批动作，在通行约束内尽量压低峰值，复盘完整可重现', () => {
  const snap = structuredClone(raw)
  for (const leaky of [false, true]) {
    const result = search(3, {}, leaky)
    assert.deepEqual(
      result.options.map((x) => [x.row.peak, x.row.walking]),
      leaky
        ? [
            [1012, 3],
            [1128, 4],
            [1244, 5],
          ]
        : [
            [1000, 3],
            [1120, 4],
            [1240, 5],
          ],
    )
    assert.equal(result.options[0].shift, null)
    assert.equal(result.tried, 9)
    for (const { right, shift, row } of result.options) {
      if (shift) assert.deepEqual(shift, { from: 3, to: 6 - row.walking, count: 5 })
      const replay = compareLayouts(site, parts, leaky, result.left, right)
      assert.ok(replay.matched)
      assert.deepEqual(row, replay.b)
      assert.deepEqual(row.run.parts, result.original.run.parts)
      assert.deepEqual(row.schedule, result.original.schedule)
      assert.deepEqual(
        right.filter((s) => s.includes('>')),
        raw.b.filter((s) => s.includes('>')),
      )
    }
  }
  assert.deepEqual(raw, snap)
})
test('硬条件不被自动放宽，持平不算改善，冲突时能解释边界', () => {
  assert.deepEqual(
    search(4).options.map((x) => x.row.peak),
    [1120, 1240],
  )
  assert.equal(search(5).options[0].improvement, 120)
  const conflict = search(6)
  assert.equal(conflict.options.length, 0)
  assert.match(conflict.reason, /行人最多通行 5 秒/)
  assert.match(search(1, { metric: 'driving' }).reason, /货车最多通行 0 秒/)
  const cap = search(1335, { goal: 'walking', metric: 'peak' })
  assert.ok(cap.options.length)
  for (const x of cap.options) {
    assert.ok(x.row.walking > 3)
    assert.ok(x.row.peak <= 1335)
  }
  assert.match(search(0, { goal: 'walking', metric: 'peak' }).reason, /峰值最低/)
})
test('不额外涨退水时不塞回历史水情，未通过复验的技能不可借调时执行', () => {
  const dry = search(3000, { goal: 'walking', metric: 'peak', weather: 'steady' })
  assert.ok(dry.options.length)
  for (const x of dry.options) assert.deepEqual(x.row.schedule, [...ticks, ...ticks])
  assert.throws(
    () =>
      planLayout(raw, site, { ...parts, inner: 5, outer: 5 }, true, {
        goal: 'peak',
        metric: 'walking',
        limit: 0,
      }),
    /反转/,
  )
})
test('拒绝无效约束、越界值和过长记录，原始记录不改动', () => {
  for (const n of [-1, 7, 1.2, '3', NaN, null]) assert.throws(() => search(n), /整数/)
  for (const metric of ['peak', 'unknown', ['walking']])
    assert.throws(() => search(1, { metric }), /条件/)
  for (const tail of [Array(60).fill('tick'), Array(250).fill('pier')]) {
    assert.throws(
      () =>
        planLayout({ ...raw, a: [...raw.a, ...tail], b: [...raw.b, ...tail] }, site, parts, false, {
          goal: 'peak',
          metric: 'walking',
          limit: 0,
        }),
      /256/,
    )
  }
})
test('提前移板会让后续退水越界时排除该时机，其他候选仍能使用', () => {
  const low = Array(4).fill('fall')
  const pair = {
    ...raw,
    a: ['tick', ...low, 'tick', ...move, 'tick'],
    b: ['tick', ...move, ...low, 'tick', 'tick'],
  }
  const result = planLayout(pair, site, parts, false, { goal: 'walking', metric: 'peak', limit: 3000 })
  assert.equal(result.blocked, 1)
  assert.deepEqual(
    result.options.map((x) => x.row.walking),
    [2],
  )
  assert.deepEqual(result.options[0].right, pair.b)
})
