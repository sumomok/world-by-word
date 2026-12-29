import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate } from '../skill-engine/engine.js'
import { benchAt, firstTrial, trial, replaySites } from '../skill-engine/workbench.js'

const site = benchAt(initial())
const start = firstTrial(site)
test('抽走挡板改变流向，同一批板材铺到对岸，库存和原河谷不变', () => {
  const w = initial()
  const t = benchAt(w)
  const base = trial(t, start)
  assert.equal(base.flow, '静水')
  assert.equal(base.walk, false)
  const opened = { ...start, boards: 3 }
  assert.equal(trial(t, opened).flow, '外水倒灌')
  assert.equal(trial(t, { ...opened, inner: 5 }).flow, '向外排水')
  assert.equal(trial(t, { ...opened, inner: 4 }).flow, '静水')
  assert.equal(trial(t, { ...opened, outer: 3 }).flow, '静水')
  const moved = trial(t, { ...opened, boards: 0, deck: 8 })
  assert.equal(moved.wood, 0)
  assert.equal(moved.stone, 12)
  assert.equal(moved.load, 300)
  assert.equal(moved.walk, true)
  assert.deepEqual(w, initial())
  assert.deepEqual(t, site)
})
test('石峡口加墩缩短跨度，但石墩挤占航道', () => {
  const t = benchAt(relocate(initial(), 0))
  const deck = { ...start, boards: 0, deck: 6, beam: true, raised: true }
  const single = trial(t, deck)
  assert.equal(single.cart, false)
  assert.equal(single.boat, true)
  const double = trial(t, { ...deck, pier: true })
  assert.equal(double.cart, true)
  assert.equal(double.boat, false)
  assert.equal(double.stone, 6)
  assert.equal(double.span, 3)
  assert.equal(double.wood, 0)
})
test('奇数宽度按最长跨和较宽航道计算，缺板不能承重或完成通航试验', () => {
  const t = { ...site, wood: 12, station: 2 }
  const result = trial(t, { ...start, deck: 7, boards: 0, beam: true, pier: true, raised: true })
  assert.equal(result.span, 4)
  assert.equal(result.cart, true)
  assert.equal(result.channel, 3.5)
  assert.equal(result.boat, true)
  const cut = trial(t, { ...start, deck: 6, boards: 0, beam: true, pier: true, raised: true })
  assert.equal(cut.load, 0)
  assert.equal(cut.boat, false)
})
test('不允许透支、虚构部件或超出范围，零库存仍可观察', () => {
  for (const change of [
    { deck: 5 },
    { deck: -1 },
    { boards: 7 },
    { inner: 1.5 },
    { pier: 'yes' },
    { beam: true },
    { outer: NaN },
  ])
    assert.throws(() => trial(site, { ...start, ...change }))
  assert.throws(() => trial({ ...site, stone: 5 }, start), /石料/)
  const empty = { ...site, wood: 0, stone: 0 }
  assert.equal(trial(empty, firstTrial(empty)).stone, 0)
})

test('复验独立核算 11 处河段，不跳过缺料或把未完成结构当成成功样本', () => {
  assert.deepEqual(replaySites(site, start), [])
  const parts = { ...start, deck: 8, boards: 0, pier: true, raised: true }
  const all = replaySites(site, parts)
  assert.equal(all.length, 11)
  assert.equal(all[0].boat, false)
  assert.equal(all[0].wood, 2)
  assert.equal(all[5].boat, true)
  assert.equal(all[5].wood, 0)
  assert.deepEqual(all[10], { station: 10, width: 10, missing: 2 })
  assert.equal(parts.deck, 8)
})
test('所有合法的可用库存都能打开实验台', () => {
  for (let stone = 0; stone <= 16; stone++)
    for (let wood = 0; wood <= 32; wood++) {
      const t = { ...site, wood, stone }
      assert.doesNotThrow(() => trial(t, firstTrial(t)))
    }
})
