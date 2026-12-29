import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import {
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
