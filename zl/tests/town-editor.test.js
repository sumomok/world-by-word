import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { readDraft, readPlan, partExample, looks, shapes, mergePlan } from '../skill-engine/town-plan.js'
import { modelFor } from '../sandbox/town-kit.js'
import { selectableModel } from '../sandbox/town-selection.js'
import { revisions, revisionSource } from '../sandbox/town-revision.js'

const piece = (x = 0) => ['box', '#568088', x, 0, 0, 12, 25, 8, 'wood']
const draft = (parts, extra = {}) => ({
  version: 1,
  theme: 'river',
  buildings: [{ id: 'river-house', x: 0, z: 0, parts, ...extra }],
})
function release(group) {
  group.traverse((m) => {
    m.geometry?.dispose()
    m.material?.dispose()
  })
}
const edit = (src) => revisions(src, readPlan)

test('编辑一次手势只记一次撤销，越界拒绝，分支历史不会保留重做', () => {
  const original = draft([piece()])
  const editor = edit(original)
  const session = {}
  for (const x of [1, 17, 112]) editor.revise({ kind: 'set', row: piece(x) }, session)
  const valid = editor.current
  assert.throws(() => editor.revise({ kind: 'set', row: piece(126) }, session), /越界/)
  assert.equal(editor.current, valid)
  editor.undo()
  assert.equal(editor.current.plan, original)
  assert.equal(editor.canUndo, false)
  editor.redo()
  assert.equal(editor.current, valid)
  editor.undo()
  editor.revise({ kind: 'copy' })
  assert.equal(editor.canRedo, false)
  assert.equal(editor.current.index, 1)
  assert.deepEqual(original, draft([piece()]))
})

test('删除与复制维护多个旋转组的序号，最后一件离开时撤去空轴', () => {
  const rotor = (...parts) => ({ axis: 'y', rpm: -9, pivot: [0, 10, 0], parts })
  const src = draft([piece(), piece(10), piece(20), piece(30)], {
    replace: true,
    rotors: [rotor(2), rotor(3, 4)],
  })
  const editor = edit(src)
  const current = () => editor.current.plan.buildings[0]
  editor.revise({ kind: 'remove' })
  assert.deepEqual(current().rotors, [rotor(1), rotor(2, 3)])
  editor.revise({ kind: 'copy' })
  assert.deepEqual(current().rotors, [rotor(1, 4), rotor(2, 3)])
  editor.revise({ kind: 'remove' })
  editor.select(0, 0)
  editor.revise({ kind: 'remove' })
  assert.deepEqual(current().rotors, [rotor(1, 2)])
  editor.revise({ kind: 'remove' })
  assert.throws(() => editor.revise({ kind: 'remove' }), /至少/)
  for (let i = 0; i < 5; i++) editor.undo()
  assert.deepEqual(current().rotors, [rotor(2), rotor(3, 4)])
  const addon = edit(draft([piece()], { rotors: [rotor(1)] }))
  addon.revise({ kind: 'remove' })
  assert.deepEqual(addon.current.plan.buildings[0], { id: 'river-house', x: 0, z: 0 })
  addon.revise({ kind: 'add', row: partExample('bracket') })
  assert.equal(addon.current.index, 0)
})

test('改动单栋保留相邻参数简写，转轴越界与整图超额不进入预览', () => {
  const source = draft([['box', '#568088', 0, 6, 0, 12, 12, 8, 'wood']], {
    rotors: [{ axis: 'x', pivot: [0, 12, 0], parts: [1], rpm: 12 }],
  })
  source.buildings.push({ id: 'river-house', x: 2, z: 1, design: { floors: 2 } })
  const { plan } = readDraft(source)
  const editor = edit(plan)
  assert.throws(
    () => editor.revise({ kind: 'set', row: ['box', '#ff9900', 0, 0, 0, 20, 92, 70] }),
    /转轴/,
  )
  editor.revise({ kind: 'set', row: ['box', '#ff9900', 0, 6, 0, 20, 12, 6] })
  const changed = revisionSource(source, plan, editor.current.plan)
  assert.deepEqual(changed.buildings[1], source.buildings[1])
  assert.deepEqual(readPlan(changed), editor.current.plan)
  const large = draft([])
  large.buildings = Array.from({ length: 8 }, (_, i) => ({
    ...large.buildings[0],
    x: i % 7,
    z: 1 + Math.floor(i / 7),
    parts: Array.from({ length: 48 }, () => piece()),
  }))
  const empty = draft(undefined)
  const add = revisions(empty, (p) => mergePlan(large, p))
  assert.throws(() => add.revise({ kind: 'add', row: piece() }), /384/)
  assert.equal(add.canUndo, false)
  const full = edit(large)
  assert.throws(() => full.revise({ kind: 'copy' }), /48/)
  assert.equal(full.canUndo, false)
})

for (const style of Object.keys(looks)) {
  test(style + ' · 真网格拾取穿过拱孔，同材质和整栋转角不干扰，单件隔离可还原', () => {
    const front = ['arch', '#aa9044', 0, 0, 30, 180, 160, 30, 'stone']
    const back = ['box', '#882211', 0, 0, -30, 180, 160, 10, 'stone']
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 32)
    for (let turn = 0; turn < 4; turn++) {
      const b = { style, replace: true, turn, parts: [front, back] }
      const view = selectableModel('river', b)
      const a = (turn * Math.PI) / 2
      camera.position.set(5 * Math.sin(a), 0.6, 5 * Math.cos(a))
      camera.lookAt(0, 0.6, 0)
      camera.updateMatrixWorld()
      assert.equal(view.pick(camera, 0, 0), 1)
      assert.equal(view.pick(camera, 0.85, 0), 0)
      assert.equal(view.pick(camera, 0.95, 0), -1)
      view.select(0, true)
      assert.equal(view.pick(camera, 0, 0), -1)
      view.select(1, true)
      assert.equal(view.pick(camera, 0.85, 0), 1)
      view.select(0, false)
      assert.equal(view.pick(camera, 0.85, 0), 0)
      assert.equal(view.pick(camera, 0, 0), 1)
      release(view.model)
    }
  })
  test(style + ' · 27 种构件单件尺寸与合批相符，8 项旧式图纸的索引几何可选中', () => {
    const parts = shapes.map((kind, i) => (i % 2 ? partExample(kind) : partExample(kind).slice(0, 8)))
    const b = { style, replace: true, parts }
    const view = selectableModel('river', b)
    const untracked = modelFor('river', b)
    const data = (root) => {
      const batches = []
      root.traverse((m) => {
        if (m.isMesh)
          batches.push([
            m.name,
            m.geometry.attributes.position.array,
            m.geometry.index?.array,
            m.geometry.userData,
          ])
      })
      return batches
    }
    assert.deepEqual(data(view.model), data(untracked))
    for (const [i, row] of parts.entries()) {
      const target = modelFor('river', { ...b, parts: [row] })
      const bounds = new T.Box3().setFromObject(target, true)
      const selected = view.select(i, true)
      assert.ok(
        bounds.min.distanceTo(selected.min) < 1e-5 && bounds.max.distanceTo(selected.max) < 1e-5,
        row[0],
      )
      release(target)
    }
    release(untracked)
    release(view.model)
  })
}
