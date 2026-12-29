import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { plotLibrary } from '../sandbox/town-instances.js'
import { modelFor } from '../sandbox/town-kit.js'
import { illuminateBuilding } from '../sandbox/town-lighting.js'
import { towns } from '../skill-engine/towns.js'

const camera = new T.OrthographicCamera()
const house = towns.find((town) => town.id === 'river').buildings.find((b) => b.id === 'river-house')
function setup(factory = modelFor) {
  const scene = new T.Scene()
  const library = plotLibrary(scene, factory)
  function add(b, preview = false, theme = 'river') {
    const root = library.acquire(theme, b, preview)
    scene.add(root)
    return root
  }
  const draw = (render, time = 'day', close = false) => library.render({ render }, camera, time, close)
  const batches = () => scene.children.filter((o) => o.isInstancedMesh && o.visible)
  return { library, scene, add, draw, batches }
}
function parts(root) {
  const list = []
  root.traverse((o) => {
    if (o.isMesh) list.push(o)
  })
  return list
}
test('同款 49 座共享顶点且保留每处的世界矩阵，清空后释放每个批次', () => {
  const { library, add, draw, batches, scene } = setup()
  const roots = Array.from({ length: 49 }, (_, i) => {
    const root = add({ ...house, style: 'real', turn: i % 4 })
    root.position.set((i % 7) * 3, 0, Math.floor(i / 7) * 3)
    return root
  })
  const template = parts(roots[0])
  const disposed = { geometry: 0, batch: 0, material: 0 }
  for (const part of template) part.geometry.addEventListener('dispose', () => disposed.geometry++)
  for (const root of roots)
    for (const m of parts(root)) m.material.addEventListener('dispose', () => disposed.material++)
  draw(() => {
    const list = batches()
    assert.equal(list.length, template.length)
    for (const mesh of list) mesh.addEventListener('dispose', () => disposed.batch++)
    for (const [i, root] of roots.entries()) {
      assert.ok(Math.abs(root.rotation.y - roots[0].rotation.y - ((i % 4) * Math.PI) / 2) < 1e-7)
      for (const [j, part] of parts(root).entries()) {
        assert.equal(part.geometry, template[j].geometry)
        if (i) assert.notEqual(part.material, template[j].material)
        assert.equal(part.visible, false)
        const instanced = list[j]
        assert.equal(instanced.count, 49)
        const matrix = new T.Matrix4()
        instanced.getMatrixAt(i, matrix)
        assert.deepEqual(matrix.elements, part.matrixWorld.elements.map(Math.fround))
      }
    }
  })
  assert.equal(batches().length, 0)
  for (const root of roots.slice(1)) library.release(root)
  assert.equal(disposed.geometry, 0)
  assert.equal(disposed.batch, template.length)
  library.release(roots[0])
  library.release(roots[0])
  library.dispose()
  assert.equal(disposed.geometry, template.length)
  assert.equal(disposed.material, template.length * 49)
  assert.equal(scene.children.length, 0)
})
test('样式、着色、场景、构件和运动不同的图纸不串用几何，坐标和朝向独立', () => {
  let count = 0
  const { library, add } = setup(() => {
    count++
    return new T.Group()
  })
  const b = {
    ...house,
    style: 'tech',
    variant: 1,
    accent: '#345678',
    parts: [['box', '#ffffff', 0, 20, 0, 50, 50, 50]],
    replace: true,
    rotors: [{ axis: 'z', pivot: [0, 45, 0], parts: [1], rpm: 6 }],
  }
  add(b)
  add({ ...structuredClone(b), turn: 2, x: 5, z: 3 })
  assert.equal(count, 1)
  for (const changes of [
    { id: 'river-mill' },
    { variant: 2 },
    { accent: '#ffffff' },
    { style: 'real' },
    { parts: [] },
    { replace: false },
    { rotors: [{ ...b.rotors[0], rpm: -6 }] },
  ])
    add({ ...b, ...changes })
  add(b, false, 'snow')
  assert.equal(count, 9)
  library.dispose()
})
test('淡出、预放、遮蔽及近看分开渲染，渲染异常也恢复拾取对象', () => {
  const { add, draw, batches, library } = setup()
  const roots = Array.from({ length: 5 }, (_, i) => add(house, i === 4))
  roots[2].visible = false
  roots[3].userData.faded = true
  const ghost = parts(roots[4])[0]
  assert.equal(ghost.castShadow, false)
  assert.equal(ghost.material.opacity, 0.55)
  draw(
    () => {
      assert.equal(batches().length, 0)
    },
    'day',
    true,
  )
  assert.throws(
    () =>
      draw(() => {
        assert.equal(batches()[0].count, 2)
        for (const root of roots.slice(2)) assert.equal(parts(root)[0].visible, true)
        throw Error('renderer')
      }),
    /renderer/,
  )
  assert.equal(batches().length, 0)
  assert.equal(roots[2].visible, false)
  for (const root of roots) assert.ok(parts(root).every((p) => p.visible))
  roots[2].visible = true
  draw(() => assert.equal(batches()[0].count, 3))
  library.dispose()
})
test('不同地块的纸窗共用遮罩坐标，暮色与夜灯仍独立调光', () => {
  for (const style of ['storybook', 'tech', 'real']) {
    const { library, add, draw, batches } = setup()
    const [a, b] = [add({ ...house, style }), add({ ...house, style })]
    const window = (model) =>
      parts(model).find((p) => p.name === 'window' || p.geometry.userData.apertures)
    const first = window(a),
      second = window(b)
    assert.ok(first, style)
    for (const phase of ['night', 'dusk', 'day']) {
      illuminateBuilding(a, 'river', style, phase, 0)
      const uv = first.geometry.attributes.uv
      illuminateBuilding(b, 'river', style, phase, 7)
      assert.ok(uv)
      assert.equal(second.geometry.attributes.uv, uv)
      if (phase !== 'day')
        assert.notEqual(first.material.emissiveIntensity, second.material.emissiveIntensity)
      draw(() => {
        assert.equal(first.visible, phase !== 'day')
        assert.equal(second.visible, phase !== 'day')
        for (const m of parts(a).filter((p) => p.name === 'glow')) {
          const batch = batches().find((o) => o.geometry === m.geometry)
          assert.equal(batch.material.emissiveIntensity, m.material.emissiveIntensity)
        }
      }, phase)
    }
    library.dispose()
  }
})

test('同款机械的转动件与固定件都共享，暂停、增删和复位不改原几何', () => {
  for (const style of ['real', 'tech', 'storybook']) {
    const { library, add, draw, batches } = setup()
    assert.equal(library.movable(), false)
    const wind = { ...towns[0].buildings.find((b) => b.form === 'wind'), style }
    const a = add(wind),
      b = add({ ...wind, turn: 1 })
    b.position.set(3, 0, -3)
    const original = parts(b).map((m) => m.geometry)
    const count = parts(a).reduce((n, m) => n + m.geometry.attributes.position.count, 0)
    let disposals = 0
    for (const geo of original) geo.addEventListener('dispose', () => disposals++)
    const facings = []
    for (const time of [0, 1.3, 20]) {
      library.pose(time)
      a.updateMatrixWorld()
      b.updateMatrixWorld()
      assert.ok(library.movable())
      assert.ok(library.articulated(a))
      assert.equal(
        parts(a).reduce((n, m) => n + m.geometry.attributes.position.count, 0),
        count,
      )
      const rotor = a.getObjectByName('Rotor_1')
      facings.push(rotor.quaternion.clone())
      draw(() => {
        for (const [i, part] of parts(b).entries()) {
          assert.equal(part.geometry, parts(a)[i].geometry)
          const m = new T.Matrix4()
          batches()[i].getMatrixAt(1, m)
          assert.deepEqual(m.elements, part.matrixWorld.elements.map(Math.fround))
        }
      })
    }
    assert.ok(facings[0].angleTo(facings[1]) > 0.001)
    assert.ok(facings[0].angleTo(facings[2]) < 0.0001)
    library.release(a)
    const c = add(wind)
    library.pose(2.8)
    const split = parts(c).filter((m) => !original.includes(m.geometry))
    let released = 0
    for (const part of split) part.geometry.addEventListener('dispose', () => released++)
    draw(() => assert.equal(batches().length, parts(c).length))
    library.pose(null)
    assert.equal(disposals, 0)
    assert.equal(released, split.length)
    assert.ok(!library.articulated(b))
    assert.equal(b.getObjectByName('Rotor_1'), undefined)
    for (const part of parts(b)) assert.ok(original.includes(part.geometry))
    draw(() => assert.equal(batches().length, original.length))
    library.dispose()
    assert.equal(disposals, original.length)
  }
})
