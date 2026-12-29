import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate, passage } from '../skill-engine/engine.js'
import { fitDrawing } from '../skill-engine/drawing-fit.js'
import { commission, estimate } from '../skill-engine/blueprints.js'
import { bridgeRecipe } from '../skill-engine/workbench.js'
import { stations } from '../skill-engine/river.js'

const ample = { ...initial(), salvage: 16, forest: 16 }
const sheet = { version: 1, name: '旧图', kind: 'bridge', station: 5, cart: false, boat: true }
const pier = { ...sheet, components: { raised: true, pier: true, beam: false } }
test('石峡口双跨图纸失去通船能力，可以保留高支座去墩，新试搭不覆盖原图', () => {
  const world = relocate(initial(), 0)
  const snap = structuredClone({ world, pier })
  assert.match(estimate(world, pier, true).reason, /通船/)
  const { rows } = fitDrawing(world, pier)
  const chosen = rows[0].variants[0]
  assert.deepEqual(chosen.changes, ['pier'])
  assert.equal(chosen.recipe.channel, 6)
  assert.equal(chosen.recipe.load, 400)
  assert.equal(rows[5].variants[0].changes.length, 0)
  assert.equal(chosen.parts.raised, true)
  const built = commission(world, chosen.parts, true).world
  assert.equal(passage(built, 'boat').ok, true)
  assert.equal(built.forest, world.forest)
  assert.deepEqual({ world, pier }, snap)
})
test('载荷与通船都受约束，能在 11 处比较补梁、加墩和缺料', () => {
  const base = fitDrawing(ample, sheet, { load: 600 })
  assert.equal(base.rows[5].variants[0].parts.pier, true)
  const noPier = fitDrawing(ample, sheet, { load: 600, noPier: true })
  assert.equal(noPier.rows[5].variants[0].parts.beam, true)
  assert.equal(noPier.rows[10].count, 0)
  const cart = fitDrawing(ample, { ...sheet, cart: true }, { boat: false })
  assert.equal(cart.needBoat, true)
  assert.deepEqual(
    cart.rows.filter((r) => r.count).map((r) => r.station),
    [2, 3, 4, 5, 6],
  )
  assert.equal(
    fitDrawing(initial(), sheet, { load: 1200 }).rows.some((r) => r.count),
    false,
  )
  assert.match(
    fitDrawing({ ...initial(), stone: 0 }, sheet).rows[5].variants[0].reasons.join(),
    /缺 6 石/,
  )
})
test('部件改搭的所有合法候选都能按相同用料与通行条件通过建造验收', () => {
  for (const station of [0, 5, 10]) {
    const source = stations[station]
    for (let mask = 0; mask < 8; mask++) {
      const { components, boat, cart } = bridgeRecipe(source.width, {
        beam: !!(mask & 1),
        pier: !!(mask & 2),
        raised: !!(mask & 4),
      })
      const result = fitDrawing(ample, { ...sheet, station, components, boat, cart })
      for (const row of result.rows) {
        const world = relocate(ample, row.station)
        assert.equal(row.variants.length, 8)
        for (const entry of row.variants) {
          if (!entry.parts) {
            assert.ok(entry.reasons.length)
            continue
          }
          const info = commission(world, entry.parts, true)
          assert.deepEqual(info.world.bridge.plan, entry.recipe)
          assert.equal(info.world.forest, world.forest)
          assert.ok(!cart || entry.recipe.cart)
          assert.ok(!boat || entry.recipe.boat)
        }
      }
    }
  }
})
test('已动工和已制图的冲突不可绕过，水门关闭单独提示', () => {
  const built = commission(ample, fitDrawing(ample, pier).rows[5].variants[0].parts).world
  assert.ok(fitDrawing(built, pier).rows.every((r) => !r.count))
  const plan = { ...ample, bridge: { ...ample.bridge, plan: built.bridge.plan } }
  assert.equal(fitDrawing(plan, pier).rows[5].count, 1)
  assert.equal(fitDrawing(plan, pier).rows[4].count, 4)
  const closed = {
    ...ample,
    gate: { ...ample.gate, built: true, placed: true, verified: true, boards: 6, plan: { wood: 6 } },
  }
  assert.ok(fitDrawing(closed, pier).closed)
})
test('拒绝水门、损坏图纸、降低原有车行要求与非整数载荷', () => {
  for (const options of [
    { load: 1199 },
    { load: 1601 },
    { load: 1300.2 },
    { boat: 1 },
    { noPier: 'true' },
  ])
    assert.throws(() => fitDrawing(ample, { ...sheet, cart: true }, options))
  assert.throws(() => fitDrawing(ample, { ...pier, cart: true }))
  assert.throws(() => fitDrawing(ample, { ...sheet, kind: 'gate', station: null, boat: false }))
})
