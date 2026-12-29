import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../skill-engine/engine.js'
import { benchAt, firstTrial, trial } from '../skill-engine/workbench.js'
import { beginLayout, stepLayout, layoutReading } from '../skill-engine/layout-run.js'

const site = benchAt(initial())
const original = firstTrial(site)
const start = beginLayout(site, original)
const run = (state, ...actions) => actions.reduce((s, action) => stepLayout(site, s, action), state)

test('抽板、铺板共享同一水量与时钟，可以同时观察通行和代价', () => {
  const moved = run(start, 'boards>deck')
  assert.equal(layoutReading(site, moved).outward, -120)
  assert.equal(moved.water.seconds, 0)
  const first = run(moved, 'tick')
  assert.deepEqual(first.water.actual, { inner: 1120, outer: 1880 })
  assert.deepEqual(first.water.reference, { inner: 1000, outer: 2000 })
  const filled = run(first, 'boards>deck', 'boards>deck', 'boards>deck', 'raised', 'pier')
  const t = layoutReading(site, filled)
  assert.equal(t.delta, 120)
  assert.equal(t.load, 600)
  assert.equal(t.boat, true)
  assert.equal(t.wood, 0)
  assert.equal(filled.water.seconds, 1)
  assert.equal(filled.parts.inner, 2)
  assert.equal(filled.parts.outer, 4)
  assert.equal(filled.water.boards, 0)
  assert.equal(filled.water.original, 4)
  const back = run(filled, 'deck>boards', 'deck>boards', 'deck>boards', 'deck>boards')
  assert.deepEqual(back.water.actual, first.water.actual)
  assert.equal(layoutReading(site, back).flow, '静水')
  assert.deepEqual(start, beginLayout(site, original))
})

test('同一布置在不同时间挪板会改变水量，水流方向以实测池为准', () => {
  const early = run(start, 'boards>deck', 'tick', 'deck>boards', 'tick')
  const late = run(start, 'tick', 'tick', 'boards>deck', 'deck>boards')
  assert.deepEqual(early.parts, late.parts)
  assert.equal(early.water.seconds, late.water.seconds)
  assert.equal(layoutReading(site, early).delta, 120)
  assert.equal(layoutReading(site, late).delta, 0)
  const reversed = run(
    start,
    'fall',
    'fall',
    'fall',
    'boards>deck',
    'boards>deck',
    'boards>deck',
    'tick',
  )
  assert.equal(layoutReading(site, reversed).flow, '向外排水')
  assert.equal(layoutReading(site, reversed).delta, -120)
  assert.equal(trial(site, reversed.parts).flow, '外水倒灌')
})

test('同一外水和板缝条件下对照不跟随挪板，所有部件和水池逐步守恒', () => {
  const leaky = beginLayout(site, original, true)
  let active = run(leaky, 'tick'),
    fixed = active
  assert.equal(active.water.actual.inner, 1003)
  assert.equal(layoutReading(site, active).delta, 0)
  for (let i = 0; i < 120; i++) {
    for (const action of ['boards>pile', 'pile>deck', 'rise', 'tick', 'fall', 'deck>boards', 'tick']) {
      active = run(active, action)
      if (!action.includes('>')) fixed = run(fixed, action)
      const { water: w, parts: p } = active
      assert.deepEqual(w.reference, fixed.water.actual)
      for (const pool of [w.actual, w.reference])
        assert.equal(pool.inner + pool.outer, w.initial + w.exchange)
      assert.equal(w.boards, p.boards)
      assert.equal(trial(site, p).wood + p.boards + p.deck, site.wood)
    }
  }
})

test('若对照池先到边界，外水调节同时失败。非法动作、超预算部件和错配板数不推进时间', () => {
  const state = run(start, 'boards>deck', 'tick', 'rise', 'rise')
  const before = structuredClone(state)
  assert.ok(state.water.actual.outer < 3000)
  assert.equal(state.water.reference.outer, 3000)
  assert.throws(() => run(state, 'rise'), /边界/)
  for (const action of [
    'outer',
    'insert',
    'remove',
    'boards>other',
    'pile>deck',
    'beam',
    null,
    {},
    '__proto__',
  ])
    assert.throws(() => run(state, action))
  assert.throws(() => run({ ...state, parts: original }, 'tick'), /板数/)
  assert.deepEqual(state, before)
})
