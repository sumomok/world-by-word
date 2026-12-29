import test from 'node:test'
import assert from 'node:assert/strict'
import { beginFlume, adjustFlume, flux, forecast } from '../skill-engine/flume.js'
import { firstTrial } from '../skill-engine/workbench.js'
const site = { station: 5, wood: 8, stone: 16 }
const parts = firstTrial(site)
const run = (s, ...list) => list.reduce((prev, k) => adjustFlume(site, parts, prev, k), s)
const ticks = (n) => Array(n).fill('tick')

test('未漫顶时挡板拦水，抽板倒灌，补板即停，对照不跟随抽插', () => {
  const base = beginFlume(site, parts)
  const s = run(base, 'remove', 'tick')
  assert.deepEqual(s.actual, { inner: 1120, outer: 1880 })
  assert.deepEqual(s.reference, base.actual)
  assert.equal(s.seconds, 1)
  assert.deepEqual(run(s, 'insert', ...ticks(20)).actual, s.actual)
  assert.deepEqual(base, beginFlume(site, parts))
  assert.throws(() => run(base, 'insert'), /木板/)
  assert.throws(() => run(base, ...Array(5).fill('remove')), /没有挡板/)
})
test('洪峰消退后反向排水，外部交换独立记账，两个水池不被强行改平', () => {
  const s = run(beginFlume(site, parts), 'remove', 'remove', 'tick', 'fall', 'fall')
  assert.equal(s.exchange, -1000)
  assert.equal(flux(s.actual, s.boards).outward > 0, true)
  const end = run(s, ...ticks(50))
  assert.equal(end.actual.inner <= 1001, true)
  assert.equal(end.actual.inner + end.actual.outer, end.initial + end.exchange)
  assert.equal(end.reference.inner + end.reference.outer, end.initial + end.exchange)
  assert.throws(() => run(s, 'rise', 'rise', 'rise', 'rise', 'rise'), /边界/)
})
test('只有浸水板缝渗漏，最多平衡至 1 升差，不会使流向反复翻转', () => {
  assert.deepEqual(flux({ inner: 500, outer: 0 }, 2, true), { spill: 0, leak: 0, outward: 0 })
  assert.deepEqual(flux({ inner: 0, outer: 1500 }, 3, true), { spill: 0, leak: 2, outward: -2 })
  assert.deepEqual(flux({ inner: 1101, outer: 1100 }, 4, true), { spill: 0, leak: 0, outward: 0 })
  assert.deepEqual(flux({ inner: 1700, outer: 1400 }, 3, true), { spill: 50, leak: 2, outward: 52 })
  assert.equal(flux({ inner: 1700, outer: 1400 }, 3).outward, 50)
})
test('全水位组合双向对称、无超调、无负数且水量守恒', () => {
  for (let inner = 0; inner <= 6; inner++)
    for (let outer = 0; outer <= 6; outer++)
      for (let boards = 0; boards <= 6; boards++)
        for (const leaky of [false, true]) {
          const p = { ...parts, inner, outer, boards, deck: 0 }
          let s = beginFlume(site, p, leaky)
          for (let i = 0; i < 25; i++) {
            const prev = s.actual,
              diff = prev.inner - prev.outer
            const n = flux(prev, boards, leaky).outward
            assert.equal(n + flux({ inner: prev.outer, outer: prev.inner }, boards, leaky).outward, 0)
            s = adjustFlume(site, p, s, 'tick')
            assert.ok((s.actual.inner - s.actual.outer) * diff >= 0)
            assert.equal(s.actual.inner + s.actual.outer, s.initial)
            assert.deepEqual(s.actual, s.reference)
          }
        }
})
test('拒绝虚构体积与非法动作，不消耗主世界材料', () => {
  for (const inner of [-1, 1.2, 3001, NaN]) assert.throws(() => flux({ inner, outer: 0 }, 1))
  assert.throws(() => run(beginFlume(site, parts), 'pump'))
  assert.throws(() => beginFlume(site, { ...parts, deck: 8 }), /木板/)
  assert.equal(site.wood, 8)
})

test('十秒对比从当前水量出发，预报与逐秒推演相同，不更改实验', () => {
  const s = run(beginFlume(site, parts), 'remove', 'tick', 'fall')
  const copy = structuredClone(s)
  const rows = forecast(site, parts, s)
  assert.deepEqual(s, copy)
  for (const row of rows) {
    const next = run(s, ...(row.action === 'hold' ? [] : [row.action]), ...ticks(10))
    assert.equal(next.actual.inner, row.inner)
    assert.equal(next.actual.inner - s.actual.inner, row.delta)
  }
  const atStart = forecast(site, parts, beginFlume(site, parts))
  assert.match(atStart[2].reason, /木板/)
  assert.ok(atStart[0].delta > 0)
  assert.equal(atStart[1].delta, 0)
})

test('抽插、反复涨退水和渗漏组合下，外部交换与两组总量始终相符', () => {
  const p = { ...parts, deck: 0 }
  let state = beginFlume(site, p, true)
  let seed = 793
  const operations = ['rise', 'fall', 'insert', 'remove', 'tick', 'tick', 'tick']
  for (let i = 0; i < 2500; i++) {
    seed = (seed * 16807) % 2147483647
    const action = operations[seed % operations.length]
    try {
      state = adjustFlume(site, p, state, action)
    } catch (error) {
      assert.match(error.message, /边界|没有挡板|最多容纳/)
    }
    for (const pool of [state.actual, state.reference]) {
      assert.equal(pool.inner + pool.outer, state.initial + state.exchange)
      assert.ok(pool.inner >= 0 && pool.outer >= 0 && pool.inner <= 3000 && pool.outer <= 3000)
    }
  }
})
