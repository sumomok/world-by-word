import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Color, Vector3 } from 'three'
import { services, serviceFor, streetLayout } from '../sandbox/town-routes.js'
import { routeOverlay } from '../sandbox/town-traces.js'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import { exhibitionPlan } from '../skill-engine/town-plan.js'

const link = (bonus, ...cells) => ({ link: { bonus }, cells })
const a = { x: 3, z: 3 },
  b = { x: 4, z: 3 },
  c = { x: 3, z: 4 },
  d = { x: 4, z: 4 }

test('84 组联动各自连通，组合后道路、设施不重复，导入顺序不改变结果', () => {
  const seen = new Set()
  for (const town of towns) {
    const active = evaluateTown(town, exhibitionPlan(town).buildings).active
    assert.equal(active.length, 21)
    const before = structuredClone(active)
    for (const item of active) {
      const { paths } = streetLayout([item])
      assert.equal(paths.length, item.cells.length - 1)
      assert.deepEqual(new Set(paths.flatMap((p) => [p.a, p.b])), new Set(item.cells))
      for (const p of paths) {
        const { dx, dz, x, z, type, color } = p
        seen.add(type)
        assert.ok(Math.hypot(dx, dz) <= Math.SQRT2)
        assert.equal(x, (p.a.x - 3) * 3 + 1.5 * dx)
        assert.equal(z, (p.a.z - 3) * 3 + 1.5 * dz)
        assert.equal(type, serviceFor(item.link.bonus))
        assert.equal(color, services[type].color)
      }
    }
    const layout = streetLayout(active)
    assert.deepEqual(active, before)
    assert.deepEqual(
      layout,
      streetLayout(before.reverse().map((i) => link(i.link.bonus, ...i.cells.reverse()))),
    )
    const { paths, sites } = layout
    assert.equal(paths.length, new Set(paths.map((p) => p.a.id + '/' + p.b.id)).size)
    assert.equal(sites.length, new Set(sites.map((p) => [p.x, p.z].join(','))).size)
    for (const path of paths) assert.ok(sites.some((s) => s.x === path.x && s.z === path.z))
  }
  assert.deepEqual(seen, new Set(Object.keys(services)))
})

test('转角优先共边，不连多余对角线。多条联动共用一路，按正向收益汇总选址', () => {
  const ordinary = streetLayout([link({ 给养: 3 }, b, a, c)])
  assert.deepEqual(
    ordinary.sites.map((s) => s.along),
    ['x', 'z'],
  )
  assert.ok(ordinary.paths.every((p) => p.dx * p.dz === 0))
  const shared = streetLayout([
    link({ 商贸: 5, 宜居: -4 }, a, b),
    link({ 宜居: 3 }, b, a),
    link({ 宜居: 3 }, a, b),
  ])
  assert.equal(shared.paths.length, 1)
  assert.equal(shared.paths[0].type, 'life')
  assert.equal(shared.sites[0].type, 'life')
  const crossed = streetLayout([link({ 给养: 3 }, a, d), link({ 营造: 3 }, b, c)])
  assert.equal(crossed.paths.length, 2)
  assert.deepEqual(crossed.sites, [
    { x: 1.5, z: 1.5, along: 'corner', type: 'supply', color: services.supply.color },
  ])
})

test('四组实例共享道路绘制。缩放只收窄笔画，端点位置与服务颜色匹配', () => {
  assert.equal(routeOverlay([]).children.length, 0)
  const { paths } = streetLayout([
    link({ 商贸: 4 }, a, d),
    link({ 营造: 2 }, b, c),
    link({ 宜居: 3 }, b, d),
    link({ 给养: 3 }, c, d),
  ])
  const overlay = routeOverlay(paths)
  const { children } = overlay
  assert.equal(children.length, 4)
  const [rim, span, cuffs, caps] = children
  assert.deepEqual(
    children.map((m) => m.count),
    [4, 4, 8, 8],
  )
  const matrix = new Matrix4(),
    color = new Color()
  const point = (obj, index, x = 0) => {
    obj.getMatrixAt(index, matrix)
    return new Vector3(x, 0, 0).applyMatrix4(matrix)
  }
  const positions = []
  for (const zoom of [1, 6, 2, 1]) {
    overlay.userData.fit(zoom)
    for (const m of children) assert.equal(m.material.depthTest, zoom > 2.65)
    for (const [i, path] of paths.entries()) {
      const tone = new Color(path.color)
      span.getColorAt(i, color)
      assert.equal(tone.getHex(), color.getHex())
      point(span, i)
      assert.ok(
        Math.abs(new Vector3().setFromMatrixScale(matrix).z - 0.112 * Math.min(1, 1.62 / zoom)) < 1e-6,
      )
      for (let side = 0; side <= 1; side++) {
        const j = 2 * i + side
        const end = point(caps, j)
        caps.getColorAt(j, color)
        assert.equal(tone.getHex(), color.getHex())
        for (const edge of [rim, span]) assert.ok(point(edge, i, side - 0.5).distanceTo(end) < 1e-6)
        assert.ok(point(cuffs, j).distanceTo(end) < 1e-6)
        if (positions[j]) assert.deepEqual(end, positions[j])
        else positions[j] = end
      }
    }
  }
  for (const mesh of children) {
    mesh.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
})
