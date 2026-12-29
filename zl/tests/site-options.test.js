import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate, passage, toggle } from '../skill-engine/engine.js'
import { simulate } from '../skill-engine/planner.js'
import { commission } from '../skill-engine/blueprints.js'
import { compareSites } from '../skill-engine/site-options.js'
import { bridgeRecipe } from '../skill-engine/workbench.js'

test('护林通船方案按两岸绕行距离排序，检查不改变工地', () => {
  const world = initial()
  const standard = compareSites(world, { boat: true, protect: true }).rows
  assert.equal(standard.length, 11)
  assert.deepEqual(
    standard.filter((r) => !r.reason).map((r) => r.station),
    [1, 0],
  )
  assert.equal(standard[0].detour, 8)
  assert.match(standard.find((r) => r.station === 5).reason, /缺 2 旧木/)
  const bench = compareSites(world, { boat: true, bench: true }).rows
  assert.equal(bench.filter((r) => !r.reason).length, 7)
  assert.equal(bench[0].station, 5)
  assert.deepEqual(world, initial())
  assert.throws(() => compareSites({ ...world, bridge: { ...world.bridge, dug: true } }), /回收/)
})

test('两种途径、通行与护林组合的预估逐一复核实际施工和通行', () => {
  for (const stock of [
    initial(),
    { ...initial(), forest: 16, salvage: 16 },
    { ...initial(), forest: 2, stone: 6 },
  ])
    for (let bits = 0; bits < 16; bits++) {
      const filters = {
        cart: !!(bits & 1),
        boat: !!(bits & 2),
        protect: !!(bits & 4),
        bench: !!(bits & 8),
      }
      const { cart, boat, protect, bench } = filters
      for (const row of compareSites(stock, filters).rows) {
        const world = relocate(stock, row.station)
        if (bench) {
          // Check the chosen connections against every possible alternative.
          const fits = Array.from({ length: 8 }, (_, n) => n)
            .flatMap((n) =>
              Array.from({ length: n & 2 ? row.width - 1 : 1 }, (_, i) =>
                bridgeRecipe(row.width, {
                  beam: !!(n & 1),
                  pier: !!(n & 2),
                  raised: !!(n & 4),
                  pierAt: n & 2 ? i + 1 : undefined,
                }),
              ),
            )
            .some(
              (r) =>
                r.wood <= stock.salvage &&
                r.stone <= stock.stone &&
                (!cart || r.cart) &&
                (!boat || r.boat),
            )
          assert.equal(!row.reason, fits)
          if (!fits) {
            assert.equal(row.parts, null)
            continue
          }
        }
        const build = () =>
          bench
            ? commission(world, row.parts, true)
            : simulate(
                world,
                {
                  summary: '测试',
                  actions: [{ id: 'build-bridge', kind: 'bridge', options: { cart, boat, protect } }],
                },
                { protect },
              )
        if (row.reason) {
          assert.throws(build, /不足|不够/)
          continue
        }
        const result = build().world
        assert.deepEqual(result.bridge.plan, row.recipe)
        assert.equal(world.forest - result.forest, row.cut)
        assert.equal(world.stone - result.stone, row.recipe.stone)
        assert.equal(passage(result, 'boat').ok, boat)
        assert.equal(passage(result, 'cart').ok, cart)
      }
    }
})

test('闸板不计入旧木，通船桥和实际航线分别判断', () => {
  const w = simulate(initial(), {
    summary: '测试',
    actions: [{ kind: 'gate', id: 'build-water-gate' }],
  }).world
  const { rows, closed } = compareSites(w, { boat: true })
  assert.equal(closed, true)
  assert.equal(rows[0].cut, 8)
  assert.equal(compareSites(toggle(w), { boat: true }).closed, false)
  assert.ok(compareSites(w, { bench: true }).rows.every((row) => row.reason))
})

test('小跨度移墩兼顾车船，大跨度加梁仍然超载', () => {
  const { rows } = compareSites(
    { ...initial(), salvage: 16, forest: 16 },
    { bench: true, boat: true, cart: true },
  )
  const narrow = rows.find((r) => r.width === 6)
  assert.equal(narrow.parts.pierAt, 2)
  assert.equal(narrow.recipe.load, 1200)
  assert.equal(narrow.recipe.channel, 3.5)
  assert.match(rows.find((r) => r.width === 9).reason, /承重仅 960/)
  assert.deepEqual(
    rows.filter((r) => !r.reason).map((r) => r.width),
    [8, 8, 8, 7, 7, 6, 6],
  )
})
