import { test } from 'node:test'
import assert from 'node:assert/strict'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import { exhibitionPlan } from '../skill-engine/town-plan.js'
import { placedModels } from '../sandbox/town-kit.js'
import { districtPlan, lotKey } from '../sandbox/town-district.js'
import { streetLayout } from '../sandbox/town-routes.js'
import { journeys, passage, walks } from '../sandbox/town-journeys.js'
import * as T from 'three'

const lotsFor = (town, plan) => lotKey(placedModels(town, plan))
const full = Array.from({ length: 49 }, (_, i) => [i % 7, Math.floor(i / 7), i % 4])
const outlets = [
  [-4.5, 10.5],
  [-4.5, -10.5],
  [-10.5, 4.5],
  [10.5, 4.5],
]
test('按地块和入口方向确定街景，不依赖图纸顺序、光照或建筑涂装', () => {
  for (const t of towns) {
    const original = exhibitionPlan(t),
      frozen = structuredClone(original)
    const lots = lotsFor(t, original)
    for (const style of ['real', 'tech']) {
      const models = placedModels(t, { ...original, style })
      assert.deepEqual(lotKey(models.toReversed()), lots)
      const { x, z, building } = models[0],
        turn = ((building.turn ?? 0) + 1) % 4
      const preview = lotKey(models, { x, z, preview: { ...building, turn } })
      assert.equal(preview.length, 24)
      assert.deepEqual(
        preview.find(([a, b]) => x === a && z === b),
        [x, z, turn],
      )
      assert.equal(lotKey(models.slice(1), { x, z, preview: building }).length, 24)
    }
    assert.deepEqual(original, frozen)
    const first = districtPlan(t.id, lots)
    const second = districtPlan(t.id, lots)
    for (const k of ['roads', 'hills', 'props', 'buildings']) assert.deepEqual(first[k], second[k])
  }
})

test('原始存档、示范街区、满城和不规则街区均能从每个门口走到主路', () => {
  for (const town of towns)
    for (const lots of [
      lotsFor(town, { buildings: town.starter }),
      lotsFor(town, exhibitionPlan(town)),
      full,
      full.filter((_, i) => i % 2 === 1),
      full.filter((_, i) => i % 3 === 0),
      [
        [0, 0, 3],
        [6, 6, 1],
      ],
    ]) {
      const p = districtPlan(town.id, lots)
      const trunk = p.roads.filter((r) => r.width > 0.8)
      assert.ok(trunk.length)
      const network = trunk.flatMap((r) => r.line)
      const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.33
      for (const r of p.roads.filter((r) => r.width < 0.8)) {
        assert.ok(
          network.some((a) => close(a, r.line.at(-1))),
          town.id + ' 缺少街道连接',
        )
        if (r.line.length > 2) for (const point of r.line) assert.ok(p.clearance(...point) > 0.055)
        network.push(...r.line)
      }
      for (const b of p.buildings) {
        assert.ok(p.road(...b.door) < 0)
        assert.ok(network.some((a) => close(a, b.door)))
        for (const dx of [-1.24, 0, 1.24])
          for (const dz of [-1.24, 0, 1.24]) assert.ok(p.shore(b.x + dx, b.z + dz) > 0)
      }
      if (town.id === 'river') for (const end of outlets) assert.ok(p.shore(...end) < 0)
      for (const { x, z } of [...p.props, ...p.hills])
        assert.ok(p.clearance(x, z) > 0.61 && p.shore(x, z) > 0.61)
    }
})
test('无建筑时保留自然地貌，清除车道、摊位、街坊与运行计时', () => {
  for (const t of towns) {
    const p = districtPlan(t.id, [])
    assert.equal(p.roads.length, 0)
    assert.equal(
      p.props.some((prop) => prop.kind === 'market'),
      false,
    )
    assert.equal(journeys(p), undefined)
    assert.deepEqual(walks(p, [], [], []), [])
  }
})
test('四境水线各异，市场面向街道。街坊避开运输线，载具沿开放走廊往返', () => {
  const banks = new Set()
  for (const t of towns) {
    const layout = exhibitionPlan(t)
    const p = districtPlan(t.id, lotsFor(t, layout))
    const { sites } = streetLayout(evaluateTown(t, layout.buildings).active)
    assert.ok(p.props.some((x) => x.kind === 'market'))
    banks.add(
      full
        .filter(([x, z]) => p.shore(x * 3 - 9, z * 3 - 9) < 0)
        .map(([x, z]) => x + 7 * z)
        .join(','),
    )
    const path = passage(p, [])
    assert.ok(path.length > 25)
    for (const [x, z] of path) {
      assert.ok(p.clearance(x, z) > 0.53)
      assert.equal(p.shore(x, z) < 0, t.id === 'river' || t.id === 'sky')
    }
    const pedestrians = walks(p, sites, path, [])
    assert.ok(pedestrians.length >= 4 && pedestrians.length <= 10)
    for (const route of pedestrians)
      for (const [x, z] of route) assert.ok(p.clearance(x, z) > 0.238 && p.shore(x, z) > 0.13)
    const group = new T.Group()
    const dummy = () => {}
    const pose = journeys(
      p,
      'storybook',
      group,
      { box: dummy, light: dummy, peg: dummy },
      () => new T.Group(),
      [],
      -0.042,
      sites,
      [],
    )
    const snap = () =>
      group.children.map((o) => {
        o.updateMatrix()
        if (!o.isInstancedMesh) return o.matrix.toArray()
        assert.ok(o.count <= o.instanceMatrix.count)
        assert.ok(o.instanceMatrix.array.every(Number.isFinite))
        return o.instanceMatrix.array.slice()
      })
    const initial = snap()
    pose(3.82)
    assert.notDeepEqual(snap(), initial)
    pose(20)
    assert.deepEqual(snap(), initial)
    for (const o of group.children) {
      o.dispose?.()
      o.geometry?.dispose()
      o.material?.dispose()
    }
  }
  assert.equal(banks.size, 4)
})
