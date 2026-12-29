import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate, passage } from '../skill-engine/engine.js'
import { commission, estimate } from '../skill-engine/blueprints.js'
import { benchAt, firstTrial, trial, loadProbe, replaySites } from '../skill-engine/workbench.js'
import { stations } from '../skill-engine/river.js'

test('试载总重包含车身，临界值可过，多 1 kg 受阻，断面未合龙拒绝通行', () => {
  assert.equal(loadProbe(0, 80).ok, false)
  assert.match(loadProbe(0, 80).message, /未合龙/)
  assert.equal(loadProbe(400, 399).margin, 1)
  assert.match(loadProbe(400, 400).message, /恰好/)
  assert.equal(loadProbe(400, 400).ok, true)
  assert.equal(loadProbe(400, 401).ok, false)
  assert.equal(loadProbe(400, 401).margin, -1)
  assert.match(loadProbe(400, 401).message, /超载 1 kg/)
  for (const n of [79, 2001, 1.2, Infinity, null, '80', NaN, undefined])
    assert.throws(() => loadProbe(300, n))
  for (const limit of [-1, 1601, 0.5, '80', undefined]) assert.throws(() => loadProbe(limit, 1200))
  assert.throws(() => passage(initial(), 'load', 300), /验收/)
})
test('在全部 11 处河段 8 种部件组合上复验现场、试搭和正式试载，库存与默认货车不变', () => {
  const base = { ...initial(), salvage: 16, forest: 16 }
  for (let mask = 0; mask < 8; mask++) {
    const site = benchAt(base)
    const parts = {
      ...firstTrial(site),
      boards: 0,
      deck: 8,
      beam: !!(mask & 1),
      pier: !!(mask & 2),
      raised: !!(mask & 4),
    }
    const rows = replaySites(site, parts)
    assert.equal(rows.length, stations.length)
    for (const row of rows) {
      const local = relocate(base, row.station)
      const testParts = { ...parts, deck: row.width }
      const built = commission(local, testParts, true).world
      const copy = structuredClone(built)
      const result = trial(benchAt(local), testParts)
      assert.equal(result.load, row.load)
      for (const kg of [80, result.load - 1, result.load, result.load + 1, 1200, 2000]) {
        const probe = passage(built, 'load', kg)
        assert.deepEqual(probe, loadProbe(result.load, kg))
        assert.equal(probe.ok, kg <= row.load)
      }
      assert.equal(passage(built, 'cart').ok, passage(built, 'load', 1200).ok)
      assert.deepEqual(built, copy)
    }
  }
})
test('同样的 600 kg 在短跨和加墩后才可通过，缺料地点不记为超载', () => {
  const site = benchAt(initial())
  const flat = { ...firstTrial(site), boards: 0, deck: 8 }
  assert.equal(loadProbe(trial(site, flat).load, 600).ok, false)
  const rows = replaySites(site, { ...flat, pier: true })
  assert.equal(rows.filter((r) => r.missing).length, 4)
  assert.equal(rows.filter((r) => !r.missing && loadProbe(r.load, 600).ok).length, 7)
  assert.equal(rows.filter((r) => !r.missing && loadProbe(r.load, 601).ok).length, 2)
})
test('常规桥梁沿用原设计载荷，较轻的试载车不等于货车通行能力', () => {
  for (const cart of [false, true]) {
    const w = estimate(initial(), {
      version: 1,
      name: '标准',
      kind: 'bridge',
      cart,
      boat: false,
      station: 5,
    }).world
    const limit = cart ? 1500 : 300
    assert.equal(passage(w, 'load', limit).ok, true)
    assert.equal(passage(w, 'load', limit + 1).ok, false)
    assert.equal(passage(w, 'cart').ok, cart)
  }
})
