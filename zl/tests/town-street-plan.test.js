import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import {
  shapes,
  looks,
  partExample,
  partGuides,
  partNotes,
  mergePlan,
  readPlan,
  townPrompt,
} from '../skill-engine/town-plan.js'
import { modelFor, placedModels } from '../sandbox/town-kit.js'
import { frontParts } from '../sandbox/town-fronts.js'
import { utilityParts } from '../sandbox/town-utilities.js'
import { structureParts } from '../sandbox/town-structure.js'

const kinds = [...frontParts, ...utilityParts, ...structureParts]
function inspect(g) {
  const bounds = new T.Box3().setFromObject(g, true)
  let triangles = 0
  const materials = new Set()
  g.traverse((o) => {
    if (!o.isMesh) return
    triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3
    materials.add(o.name)
    for (const a of Object.values(o.geometry.attributes)) assert.ok(a.array.every(Number.isFinite))
    o.geometry.dispose()
    o.material.dispose()
  })
  return { bounds, triangles, materials }
}
test('图册示例、安装指引、模型提示与实际尺寸在四种朝向下一致', () => {
  assert.deepEqual(new Set(shapes), new Set(Object.keys(partGuides)))
  assert.equal(new Set(kinds).size, 9)
  for (const style of Object.keys(looks)) {
    const prompt = townPrompt({ version: 1, theme: 'river', buildings: [], style }, '给会馆加挑台')
    for (const kind of kinds) {
      assert.ok(shapes.includes(kind) && prompt.includes(kind))
      for (const degrees of [0, 90, 180, 270]) {
        const row = partExample(kind)
        row[9] = degrees
        row[3] = 30
        const plan = readPlan({
          version: 1,
          theme: 'river',
          style,
          buildings: [
            {
              id: 'river-hall',
              x: 0,
              z: 0,
              parts: [row, ['box', '#ffffff', 0, 0, 0, 2, 30, 2, 'stone']],
              replace: true,
            },
          ],
        })
        const [{ building }] = placedModels(
          towns.find((t) => t.id === 'river'),
          plan,
        )
        const { bounds, triangles } = inspect(modelFor('river', building))
        const [w, h, d] = row.slice(5, 8)
        const expected = degrees % 180 ? [d, h + 30, w] : [w, h + 30, d]
        assert.ok(
          bounds
            .getSize(new T.Vector3())
            .multiplyScalar(100)
            .distanceTo(new T.Vector3(...expected)) < 0.001,
          kind,
        )
        assert.ok(triangles > 100 && triangles <= 3200, kind)
      }
    }
  }
})
test('四张街区样板用齐九种新构件，全部成员参与联动并给示范聚落增加新联动', () => {
  const used = new Set()
  for (const town of towns) {
    const plan = readPlan(
      readFileSync(
        new URL('../skills/model-town/assets/street-' + town.id + '.json', import.meta.url),
        'utf8',
      ),
      town.id,
    )
    const original = { version: 1, theme: town.id, buildings: town.starter }
    const joined = mergePlan(original, plan)
    assert.equal(joined.buildings.length, town.starter.length + plan.buildings.length)
    const links = (p) => evaluateTown(town, p.buildings).active
    assert.ok(links(joined).length > links(original).length)
    const ids = new Set(links(plan).flatMap((m) => m.cells.map((c) => c.id)))
    assert.deepEqual(ids, new Set(plan.buildings.map((b) => b.id)))
    assert.deepEqual(partNotes(plan), [])
    const first = plan.buildings[0]
    assert.ok(first.replace && first.parts.length === 48)
    first.parts.forEach(([k]) => used.add(k))
    for (const style of Object.keys(looks)) {
      const [{ building }] = placedModels(town, { ...plan, style })
      const { bounds, triangles, materials } = inspect(modelFor(town.id, building))
      assert.ok(Math.abs(bounds.min.y) < 0.00001 && bounds.max.y <= 4.50001)
      for (const k of ['x', 'z']) assert.ok(bounds.min[k] >= -1.30001 && bounds.max[k] <= 1.30001)
      assert.ok(triangles < 25000)
      assert.ok(materials.has('window') && materials.has('glow'))
    }
  }
  for (const key of kinds) assert.ok(used.has(key), key)
})
