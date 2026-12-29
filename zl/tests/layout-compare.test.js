import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import {
  layoutLevels,
  appendLayoutAction,
  layoutActions,
  layoutLimit,
  replayLayout,
  compareLayouts,
} from '../skill-engine/layout-run.js'

const site = { station: 5, wood: 8, stone: 16 }
const parts = firstTrial(site)
const ticks = Array(3).fill('tick')
const retreat = Array(3).fill('fall')
const planks = Array(4).fill('boards>deck')
const a = [...planks, 'rise', ...ticks, ...retreat, ...ticks]
const b = ['deck>boards', 'rise', ...ticks, ...retreat, 'boards>deck', ...planks, ...ticks]
const compare = (a, b) => compareLayouts(site, parts, false, a, b)
test('相同终态、不同搬板顺序在同一外水下产生不同峰值和通行时长', () => {
  const result = compare(a, b)
  assert.ok(result.matched)
  assert.deepEqual(result.a.run.parts, result.b.run.parts)
  assert.deepEqual(result.a.schedule, result.b.schedule)
  const values = (x) => [x.peak, x.inner, x.walking, x.driving, x.load, x.moves, x.seconds]
  assert.deepEqual(values(result.a), [1360, 1060, 6, 0, 300, 4, 6])
  assert.deepEqual(values(result.b), [1000, 1000, 3, 0, 300, 6, 6])
  assert.equal(compareLayouts(site, parts, true, a, b).b.peak, 1012)
  const wait = compare(a, ['rise', ...ticks, ...retreat, ...planks, ...ticks])
  assert.equal(wait.b.walking, 3)
  assert.equal(wait.b.peak, 1287)
})
test('跟随仅返回下一次外水或计时，不替玩家搬板，错序或延时不出同场结论', () => {
  const current = ['deck>boards']
  const schedule = ['rise', ...ticks, ...retreat, ...ticks]
  for (const event of schedule) {
    const preview = compare(a, current)
    assert.equal(preview.matched, false)
    assert.equal(preview.next, event)
    current.push(preview.next)
  }
  assert.equal(compare(a, current).matched, true)
  for (const route of [
    ['tick', 'rise'],
    [...schedule, 'tick'],
    ['rise', 'fall', 'tick', 'tick', 'tick', 'fall', 'fall', ...ticks],
  ]) {
    const preview = compare(a, route)
    assert.equal(preview.matched, false)
    assert.equal(preview.next, undefined)
    assert.ok(preview.mismatch >= 0)
  }
})
test('超过 60 步仍保留完整输入，回退改线不影响旧记录，重置后另起记录', () => {
  const tail = a.reduce(appendLayoutAction, null)
  const branch = Array(80).fill('tick').reduce(appendLayoutAction, tail)
  assert.deepEqual(layoutActions(tail), a)
  assert.equal(compare(layoutActions(branch), a).a.seconds, 86)
  assert.deepEqual(layoutActions(appendLayoutAction(tail, 'reset')), [])
  assert.deepEqual(layoutActions(appendLayoutAction(tail, 'deck>boards')), [...a, 'deck>boards'])
  const limit = Array(layoutLimit).fill('tick').reduce(appendLayoutAction, null)
  assert.equal(layoutActions(limit).length, layoutLimit)
  assert.throws(() => layoutActions(appendLayoutAction(limit, 'tick')), /4096/)
})
test('重放逐步验证，不接受空洞记录、伪造状态、越界外水、耗材透支或截断后的记录', () => {
  for (const bad of [
    null,
    Array(2),
    [{}],
    ['reset'],
    ['rise', 'rise', 'rise'],
    ['beam'],
    Array(layoutLimit + 1).fill('tick'),
  ])
    assert.throws(() => replayLayout(site, parts, false, bad))
  assert.throws(() => compare(a, ['tick', 'tick', 'deck>deck']), /第 3 步/)
})

test('49 种起点分开统计峰值与最终水量，替换板缝后出现反例，源记录不变', () => {
  const before = structuredClone({ a, b, parts, site })
  for (const leaky of [false, true]) {
    const cases = [...layoutLevels(site, parts, false, a, b, leaky)]
    assert.equal(new Set(cases.map((t) => 7 * t.inner + t.outer)).size, 49)
    const valid = cases.filter((t) => !t.reason)
    assert.equal(valid.length, 25)
    assert.equal(valid.filter((t) => t.b.peak < t.a.peak).length, 14)
    assert.equal(valid.filter((t) => t.b.peak > t.a.peak).length, leaky ? 1 : 0)
    assert.match(cases[0].reason, /试摆第.*边界/)
    const example = cases[40]
    if (leaky) {
      assert.equal(example.a.peak, 2718)
      assert.equal(example.b.peak, 2725)
      assert.equal(example.b.inner - example.a.inner, 7)
    }
    for (const { inner, outer, a: x, b: y } of valid) {
      const expected = compareLayouts(site, { ...parts, inner, outer }, leaky, a, b)
      assert.deepEqual(x, expected.a)
      assert.deepEqual(y, expected.b)
    }
  }
  assert.deepEqual({ a, b, parts, site }, before)
})
test('复验首先核对原始试摆与环境，不会把无效输入或错误操作解释为越界', () => {
  for (const right of [[], ['tick'], ['beam'], [...b, 'unknown']])
    assert.throws(() => [...layoutLevels(site, parts, false, a, right)])
  assert.throws(() => [...layoutLevels(site, parts, false, [], [])], /时长/)
  assert.throws(() => [...layoutLevels(site, parts, false, a, b, 1)], /板缝/)
})
