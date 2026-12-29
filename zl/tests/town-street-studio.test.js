import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { streetExhibits, streetLayout, services, serviceFor } from '../sandbox/town-routes.js'
import { streetSpecimen, alleyModels } from '../sandbox/town-alleys.js'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import { exhibitionPlan } from '../skill-engine/town-plan.js'

function release(group) {
  for (const mesh of group.children) {
    mesh.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

test('84 组联动的展品按实际路口拆分，先展示机关，不重复货物和街椅', () => {
  const seen = new Set()
  let shared = 0,
    links = 0
  for (const town of towns) {
    const { active } = evaluateTown(town, exhibitionPlan(town).buildings)
    const { sites } = streetLayout(active)
    for (const entry of active) {
      links++
      const list = streetExhibits(entry, sites)
      assert.deepEqual(list, streetExhibits(entry, sites.toReversed()))
      assert.equal(list.length, new Set(list.map((x) => x.id)).size)
      assert.equal(new Set(list.map((x) => x.fixture.site)).size, entry.cells.length - 1)
      for (const item of list) {
        const { site, side } = item.fixture
        seen.add(site.type + '/' + side)
        assert.ok(sites.includes(site))
        assert.ok(item.effect.includes(services[site.type].metric))
        if (site.type !== serviceFor(entry.link.bonus)) {
          assert.match(item.effect, /共用路口/)
          shared++
        }
        const sample = streetSpecimen(town.id, 'real', item.fixture)
        const first = list.find((x) => x.fixture.site === site)
        assert.equal(!!sample.userData.pose, item === first)
        release(sample)
      }
    }
  }
  assert.ok(shared > 0)
  assert.equal(links, 84)
  assert.equal(seen.size, 12)
})

function entries(group) {
  const res = new Map(),
    matrix = new T.Matrix4(),
    color = new T.Color()
  for (const mesh of group.children)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getColorAt(i, color)
      const k = mesh.geometry.type + '/' + color.getHex() + '/' + !!mesh.material.userData.nightGlow
      if (!res.has(k)) res.set(k, [])
      mesh.getMatrixAt(i, matrix)
      res.get(k).push(matrix.clone())
    }
  return res
}
test('展台与同一河道旁的街景逐件核对位置、颜色与节拍，展示时不带桩脚', () => {
  // Along the X lane at (3,4.5) the long pad is west. Its opposite
  // carries supplies, cargo, timber or the rotating lantern.
  for (const type of Object.keys(services))
    for (const style of ['storybook', 'real', 'tech'])
      for (const along of ['x', 'corner']) {
        const site = { type, color: services[type].color, along, x: along === 'x' ? 3 : 4.5, z: 4.5 }
        const street = alleyModels('river', style, [site])
        const samples = (along === 'x' ? ['long', 'short'] : ['corner']).map((side) => ({
          group: streetSpecimen('river', style, { site, side }),
          offset: new T.Matrix4().makeTranslation(
            site.x + (side === 'corner' ? 0 : side === 'long' ? -0.8 : 0.8),
            0.066,
            site.z,
          ),
        }))
        for (const t of [0, 0.447, 1.04, 5.75, 19.982]) {
          street.userData.pose(t)
          const current = entries(street)
          for (const { group, offset } of samples) {
            group.userData.pose?.(t)
            const box = new T.Box3()
            for (const mesh of group.children) {
              mesh.computeBoundingBox()
              box.union(mesh.boundingBox)
            }
            assert.ok(box.min.y > -0.009 && box.min.y < 0.001)
            const radius = Math.hypot(Math.max(-box.min.x, box.max.x), Math.max(-box.min.z, box.max.z))
            assert.ok(radius * group.scale.x < 1.7)
            for (const [key, list] of entries(group)) {
              const batch = current.get(key)
              for (const local of list) {
                const world = local.premultiply(offset)
                const index = batch.findIndex((m) =>
                  m.elements.every((n, i) => Math.abs(n - world.elements[i]) < 1e-6),
                )
                assert.notEqual(index, -1, type + '/' + style + '/' + along + '/' + key + ' ' + t)
                batch.splice(index, 1)
              }
            }
          }
        }
        release(street)
        for (const { group } of samples) release(group)
      }
})
