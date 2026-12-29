import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import {
  shapes,
  looks,
  partExample,
  partNotes,
  mergePlan,
  readPlan,
  townPrompt,
} from '../skill-engine/town-plan.js'
import { modelFor, placedModels } from '../sandbox/town-kit.js'
import { roofParts } from '../sandbox/town-roofs.js'
import { architecturalParts } from '../sandbox/town-parts.js'

const diagram = (parts, replace = true) => ({
  version: 1,
  theme: 'river',
  buildings: [{ id: 'river-house', x: 1, z: 2, parts, replace }],
})
const block = ['box', '#ccac88', 0, 0, 0, 10, 10, 10, 'wood']
const dispose = (g) =>
  g.traverse((o) => {
    o.material?.dispose()
    o.geometry?.dispose()
  })

test('新构件与图册、提示词和旧版图纸共用校验规则', () => {
  const prompt = townPrompt(diagram([block]), '建造带格窗和穿堂拱门的商铺')
  for (const key of [...architecturalParts, ...roofParts]) assert.ok(shapes.includes(key))
  for (const k of shapes) {
    assert.ok(prompt.includes(k))
    const row = partExample(k)
    assert.equal(row[0], k)
    for (const length of [8, 9, 10]) {
      const plan = diagram([row.slice(0, length)])
      assert.deepEqual(readPlan(plan), plan)
    }
  }
  assert.throws(() => partExample('__proto__'))
  for (const bad of ['railing()', 'javascript', 'constructor', '__proto__', '']) {
    assert.throws(() => readPlan(diagram([[bad, ...block.slice(1)]])))
  }
})

test('绕局部 Y 轴转向后才检查边界，整栋转向不影响局部摆放', () => {
  const side = ['railing', '#a67441', 122, 0, 0, 260, 40, 16, 'metal', 90]
  assert.deepEqual(readPlan(diagram([side])), diagram([side]))
  for (const bad of [0, 89, 90.5, '90', NaN, Infinity, null, true, 361, -361, [], {}]) {
    assert.throws(() => readPlan(diagram([[...side.slice(0, 9), bad]])))
  }
  assert.throws(() => readPlan(diagram([[...side, 'extra']])))
  assert.throws(() => readPlan(diagram([[...block.slice(0, 8), null, 90]])))
  for (const a of [45, -45, 135, -315]) {
    const square = (n) => [...block.slice(0, 5), n, 70, n, 'wood', a]
    assert.ok(readPlan(diagram([square(183)])))
    assert.throws(() => readPlan(diagram([square(184)])), /越界/)
  }
  for (const style of Object.keys(looks)) {
    const g = modelFor('river', { ...diagram([side]).buildings[0], style, turn: 1 })
    const box = new Box3().setFromObject(g, true)
    assert.ok(box.getCenter(new Vector3()).distanceTo(new Vector3(0, 0.2, -1.22)) < 1e-5)
    assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(2.6, 0.4, 0.16)) < 1e-5)
    dispose(g)
  }
})

test('外框分离检查覆盖斜向间隙、间接支承与重合。加装时保留原模型的支承可能', () => {
  const beam = (x, y, z, turn = 45) => ['box', '#af4f4a', x, y, z, 160, 20, 8, 'wood', turn]
  const notes = (parts, full) => partNotes(readPlan(diagram(parts, full)))
  assert.equal(notes([beam(0, 0, 0), beam(0, 40, 0), beam(0, 20, 0)]).length, 0)
  assert.match(notes([beam(0, 0, 0), beam(8, 20, 8)])[0], /2 外框与接地结构分离/)
  assert.equal(notes([beam(4, 50, 4)], false).length, 0)
  assert.match(notes([beam(0, 0, 0), beam(0, 0, 0, -315)])[0], /重合/)
})

test('四张地方图纸不覆盖初始建筑，自建造型均能成组联动，三种风格保留尺寸与透光窗', () => {
  for (const town of towns) {
    const plan = readPlan(
      readFileSync(
        new URL('../skills/model-town/assets/facade-' + town.id + '.json', import.meta.url),
        'utf8',
      ),
      town.id,
    )
    const base = { version: 1, theme: town.id, buildings: town.starter }
    const merged = mergePlan(base, plan)
    assert.equal(merged.buildings.length, town.starter.length + 3)
    assert.deepEqual(partNotes(plan), [])
    const result = evaluateTown(town, plan.buildings)
    assert.deepEqual(
      new Set(result.active.flatMap((m) => m.cells.map((c) => c.id))),
      new Set(plan.buildings.map((b) => b.id)),
    )
    assert.ok(
      evaluateTown(town, merged.buildings).active.length >
        evaluateTown(town, town.starter).active.length,
    )
    const parts = plan.buildings[0].parts
    assert.ok(plan.buildings[0].replace && parts.length <= 48)
    assert.ok(parts.some((p) => p[9]))
    assert.ok(parts.some((p) => architecturalParts.includes(p[0])))
    for (const style of Object.keys(looks)) {
      const b = placedModels(town, { ...plan, style })[0].building
      const g = modelFor(town.id, b)
      const box = new Box3().setFromObject(g, true)
      assert.ok(Math.abs(box.min.y) < 1e-6 && box.max.y <= 4.50001)
      for (const k of ['x', 'z']) assert.ok(box.min[k] >= -1.30001 && box.max[k] <= 1.30001)
      assert.ok(g.getObjectByName('window') || g.getObjectByName('glow'))
      g.traverse((o) => {
        if (!o.isMesh) return
        for (const a of Object.values(o.geometry.attributes)) assert.ok(a.array.every(Number.isFinite))
      })
      dispose(g)
    }
  }
})
