import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { viewBounds, fitView, vegetation } from '../sandbox/town-framing.js'

test('相机按可见的屋脊和台阶构图，计入父级转向，不把隐藏网格当成边界', () => {
  const block = new T.Group()
  const tower = new T.Mesh(new T.ConeGeometry(1, 4, 9), new T.MeshBasicMaterial())
  tower.position.set(0.1, 2.25, 0.1)
  const hidden = tower.clone()
  hidden.position.set(0, 300, 0)
  hidden.visible = false
  const step = new T.Mesh(new T.BoxGeometry(1, 0.25, 0.26), tower.material)
  step.position.set(0, 0.125, 1.15)
  block.add(tower, step, hidden)
  block.rotation.y = Math.PI / 2
  const world = new T.Group()
  world.position.set(-9, 0, 9)
  world.add(block)
  const angle = new T.Quaternion().setFromEuler(new T.Euler(-0.53, 0.46, 0, 'YXZ'))
  const bounds = viewBounds([block], angle)
  const size = bounds.getSize(new T.Vector3())
  assert.ok(size.y > 3 && size.y < 4.6)
  const box = new T.Box3().setFromObject(tower, true)
  box.union(new T.Box3().setFromObject(step, true))
  box.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(angle).transpose())
  assert.ok(size.y < box.getSize(new T.Vector3()).y - 0.1)
  const limits = { minZoom: 0.76, maxZoom: 8.5 }
  for (const [width, height, top, bottom] of [
    [320, 274, 42, 90],
    [375, 312, 42, 73],
    [998, 830, 69, 89],
  ]) {
    const hud = { width, height, top, bottom }
    const cam = new T.OrthographicCamera(
      -18,
      18,
      (18 * height) / width,
      (-18 * height) / width,
      0.1,
      128,
    )
    cam.quaternion.copy(angle)
    const { target, zoom } = fitView(bounds, cam, hud, limits)
    cam.zoom = zoom
    cam.position.set(0, 0, 44).applyQuaternion(angle).add(target)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const area = new T.Box3()
    for (const node of [tower, step]) {
      const pos = node.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const point = new T.Vector3()
          .fromBufferAttribute(pos, i)
          .applyMatrix4(node.matrixWorld)
          .project(cam)
        area.expandByPoint(new T.Vector3(((point.x + 1) * width) / 2, ((1 - point.y) * height) / 2, 0))
      }
    }
    assert.ok(area.min.y > top && area.max.y < height - bottom)
    assert.ok(Math.abs(area.min.y - top - (height - bottom - area.max.y)) < 1e-5)
    assert.ok(area.min.x > 0 && area.max.x < width)
    assert.equal(fitView(new T.Box3(), cam, hud, limits), null)
  }
  step.geometry.dispose()
  tower.geometry.dispose()
  tower.material.dispose()
})

test('同一树的枝干与树冠同时让开、复原。仅在可见性改变时通知重绘阴影', () => {
  const root = new T.Group()
  const grow = vegetation(root)
  const first = grow(1, 2, 3),
    next = grow(-1, -2, 1)
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 3)
  const matrix = new T.Matrix4()
  for (const [i, tree] of [first, first, next].entries()) {
    const m = new T.Matrix4().makeTranslation(tree.x, i, tree.z)
    tree.parts.push([mesh, i, m])
    mesh.setMatrixAt(i, m)
  }
  const visible = (i) => {
    mesh.getMatrixAt(i, matrix)
    return matrix.determinant() > 0
  }
  const { sightline } = root.userData
  assert.equal(sightline(), false)
  assert.equal(
    sightline((x, z, h) => x === 1 && z === 2 && h > 2),
    true,
  )
  assert.deepEqual([0, 1, 2].map(visible), [false, false, true])
  const version = mesh.instanceMatrix.version
  assert.equal(
    sightline((x) => x === 1),
    false,
  )
  assert.equal(mesh.instanceMatrix.version, version)
  assert.equal(sightline(), true)
  for (const [obj, i, m] of [...first.parts, ...next.parts]) {
    obj.getMatrixAt(i, matrix)
    assert.ok(m.equals(matrix))
  }
  assert.equal(sightline(), false)
  mesh.dispose()
  mesh.geometry.dispose()
  mesh.material.dispose()
})
