import test from 'node:test'
import assert from 'node:assert/strict'
import { towns, evaluateTown, metrics } from '../skill-engine/towns.js'

const cell = (id, x, z = 0) => ({ id, x, z })
const zeros = Object.fromEntries(metrics.map((m) => [m, 0]))

test('四个聚落各有四类、二十四种独立建筑。每座单独生效，也有可达的联动', () => {
  const seen = new Set(),
    names = new Set()
  assert.deepEqual(
    towns.map((t) => t.id),
    ['river', 'dune', 'snow', 'sky'],
  )
  for (const town of towns) {
    const { buildings, links } = town
    assert.equal(buildings.length, 24)
    const counts = Object.values(Object.groupBy(buildings, (b) => b.category)).map(
      (group) => group.length,
    )
    assert.deepEqual(counts, [6, 6, 6, 6])
    assert.equal(new Set(buildings.map((b) => b.form)).size, 24)
    for (const b of buildings) {
      assert.equal(b.id, town.id + '-' + b.form)
      assert(!seen.has(b.id) && !names.has(b.name))
      seen.add(b.id)
      names.add(b.name)
      assert(Number.isInteger(b.variant) && b.variant >= 0 && b.variant <= 3)
      assert(b.effect)
      assert(Object.values(b.base).length > 0)
      assert(Object.values(b.base).every((n) => Number.isInteger(n) && n > 0))
      const result = evaluateTown(town, [cell(b.id, 0)])
      assert.deepEqual(result.base, { ...zeros, ...b.base })
      assert.deepEqual(result.total, result.base)
      assert.deepEqual(result.active, [])
      assert(links.some((l) => l.ids.includes(b.id)))
    }
    assert(links.filter((l) => l.ids.length === 3).length >= 3)
    assert(links.some((l) => Object.values(l.bonus).some((n) => n < 0)))
    assert.equal(new Set(links.map((l) => l.ids.slice().sort().join(','))).size, links.length)
  }
})

test('每项联动都可通过斜向或链式布局触发。拆除或移远一端立即失效', () => {
  for (const town of towns)
    for (const link of town.links) {
      const { ids, bonus } = link
      assert(link.name && link.effect)
      assert([2, 3].includes(ids.length))
      assert.equal(new Set(ids).size, ids.length)
      assert(Object.keys(bonus).every((k) => metrics.includes(k) && Number.isInteger(bonus[k])))
      assert(Object.values(bonus).some((n) => n > 0))
      for (let first = 0; first < ids.length; first++) {
        // Rotate the roles through the centre of a chain. Any can be the midpoint.
        const chain = ids.map((id, i) => {
          const n = (first + i) % ids.length
          return cell(id, n, n)
        })
        const result = evaluateTown(town, chain)
        const match = result.active.find((a) => a.link === link)
        assert.deepEqual(match.cells, chain)
        for (const key of metrics) {
          const delta = result.active.reduce((n, a) => n + (a.link.bonus[key] ?? 0), 0)
          assert.equal(result.bonus[key], delta)
          assert.equal(result.total[key], result.base[key] + delta)
        }
        assert(!evaluateTown(town, chain.slice(1)).active.some((a) => a.link === link))
        chain[0].x = 6
        assert(!evaluateTown(town, chain).active.some((a) => a.link === link))
      }
    }
})

test('同类建筑不跨区拼接，同一种联动只计一次。重复建造保留每座的独立贡献', () => {
  const town = towns[0]
  const plan = [
    cell('river-farm', 0),
    cell('river-mill', 1),
    cell('river-mill', 4),
    cell('river-store', 5),
  ]
  const rice = (result) => result.active.filter((a) => a.link.name === '稻米直供')
  assert.equal(rice(evaluateTown(town, plan)).length, 0)
  plan.push(cell('river-farm', 3))
  const one = evaluateTown(town, plan)
  assert.equal(rice(one).length, 1)
  assert.equal(rice(one)[0].cells[1].x, 4)
  plan.push(cell('river-store', 2))
  const two = evaluateTown(town, plan)
  assert.equal(rice(two).length, 1)
  assert.equal(rice(two)[0].cells[1].x, 1)
  assert.deepEqual(one.bonus, two.bonus)
  assert.equal(two.base.给养 - one.base.给养, 3)
  assert.deepEqual(evaluateTown(town, plan.slice().reverse()), two)
})

test('四张初始图都包含三座联动。替换模型不增加用途分，复算不改图', () => {
  for (const town of towns) {
    const saved = structuredClone(town.starter)
    const result = evaluateTown(town, town.starter)
    assert(town.starter.length >= 10 && town.starter.length <= 14)
    assert(town.starter.some((c) => c.x === 3 && c.z === 3))
    assert(result.active.some((a) => a.cells.length === 3))
    assert.deepEqual(
      evaluateTown(
        town,
        saved.map((c) => ({ ...c, variant: 2, turn: 3, base: { 商贸: 9999 } })),
      ),
      result,
    )
    assert.deepEqual(town.starter, saved)
  }
  const dune = towns[1]
  const supply = evaluateTown(dune, [cell('dune-stable', 1), cell('dune-bath', 2)])
  assert.equal(supply.bonus.给养, -2)
  assert.equal(supply.bonus.商贸, 5)
})

test('清空布局归零，拒绝未知场景、重复地块、越界坐标和其他场景的建筑', () => {
  const town = towns[0]
  assert.deepEqual(evaluateTown(town, []), { base: zeros, bonus: zeros, total: zeros, active: [] })
  assert.throws(() => evaluateTown({}, []), /场景/)
  const first = cell('river-farm', 0)
  const full = Array.from({ length: 49 }, (_, i) => cell('river-farm', i % 7, Math.floor(i / 7)))
  assert.equal(evaluateTown(town, full).total.给养, 49 * 4)
  for (const invalid of [
    null,
    [null],
    {},
    [...full, first],
    [first, cell('river-store', 0)],
    [cell('sky-farm', 0)],
    [cell('__proto__', 0)],
  ]) {
    assert.throws(() => evaluateTown(town, invalid))
  }
  for (const n of [-1, 7, '1', null, 0.5, NaN, Infinity]) {
    assert.throws(() => evaluateTown(town, [cell('river-farm', n)]))
    assert.throws(() => evaluateTown(town, [cell('river-farm', 0, n)]))
  }
})
