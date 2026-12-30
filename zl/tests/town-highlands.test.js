import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { highlands } from '../sandbox/town-highlands.js'
import { lightTerrain } from '../sandbox/town-lighting.js'

const styles = ['storybook', 'real', 'tech']
const themes = ['sky', 'snow']
const limits = {
  grove: [1.1, 0.95, 1.7, 2.2],
  market: [1.1, 0.95, 1, 2.2],
  boat: [1.125, 0.475, 0.9, 2.2],
  reeds: [0.525, 0.4, 0.25, 0.8],
}
const eps = 1e-6
function release(group) {
  for (const mesh of group.children) {
    mesh.geometry.dispose()
    mesh.material.dispose()
    mesh.dispose()
  }
}
function inspect(group) {
  const pieces = []
  let faces = 0
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh)
    assert.equal(mesh.userData.propIndices.length, mesh.count)
    assert.ok(mesh.userData.propIndices.every((index) => index === 0))
    const geometry = mesh.geometry
    geometry.computeBoundingBox()
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite))
    assert.ok(mesh.instanceColor.array.every(Number.isFinite))
    faces += (mesh.count * (geometry.index?.count ?? geometry.attributes.position.count)) / 3
    for (let i = 0; i < mesh.count; i++) {
      const matrix = new T.Matrix4()
      mesh.getMatrixAt(i, matrix)
      assert.ok(matrix.determinant() > 0)
      if (!mesh.material.transparent) pieces.push(geometry.boundingBox.clone().applyMatrix4(matrix))
    }
  }
  return { pieces, faces }
}

test('高地小景三种风格均落在预留范围内，每个实体都能沿支撑追溯至地面', () => {
  for (const theme of themes)
    for (const [kind, [rx, rz, low, high]] of Object.entries(limits)) {
      const variants = new Set()
      for (const style of styles)
        for (const x of [0, 0.49, -3.9]) {
          const site = { kind, x, z: 0 }
          const label = [theme, style, kind, x].join('/')
          const group = highlands(theme, style, [site])
          const box = new T.Box3().setFromObject(group)
          assert.ok(Math.abs(box.min.y) < eps, label)
          assert.ok(box.max.y >= low && box.max.y <= high, label)
          assert.ok(box.min.x >= x - rx && box.max.x <= x + rx, label)
          assert.ok(box.min.z >= -rz && box.max.z <= rz, label)
          const { pieces, faces } = inspect(group)
          assert.ok(faces < 8000, label)
          if (x === 0) variants.add(pieces.map((b) => b.min.toArray().map((v) => v.toFixed(4))).join())
          const grounded = pieces.filter((b) => b.min.y < eps)
          const loose = new Set(pieces.filter((b) => b.min.y >= eps))
          for (const b of grounded) {
            b.expandByScalar(eps)
            for (const c of loose)
              if (c.intersectsBox(b)) {
                loose.delete(c)
                grounded.push(c)
              }
          }
          assert.equal(loose.size, 0, label)
          release(group)
        }
      assert.equal(variants.size, styles.length, theme + '/' + kind + ' 风格仍使用相同几何')
    }
})

test('矿车四轮在轨面相切，前后两轴严格跨 48 厘米轨距', () => {
  for (const style of styles) {
    const group = highlands('snow', style, [{ kind: 'boat', x: 0, z: 0 }])
    const { pieces } = inspect(group)
    const contacts = pieces.filter((b) => b.min.y < eps).map((b) => b.getCenter(new T.Vector3()))
    assert.equal(contacts.length, 4)
    for (const x of [-1, 1])
      for (const z of [-0.24, 0.24]) {
        const wheel = contacts.find((p) => Math.sign(p.x) === x && Math.abs(p.z - z) < eps)
        assert.ok(wheel && wheel.y > 0.1)
        const ray = new T.Raycaster(new T.Vector3(wheel.x, -1, z), new T.Vector3(0, 1, 0))
        const hit = ray.intersectObject(group).find((h) => !h.object.material.transparent)
        assert.ok(hit && Math.abs(hit.point.y) < eps)
      }
    release(group)
  }
})

test('世界坐标、海拔、转向和比例对每个部件一致，植被变化不依赖插入顺序', () => {
  const origin = new T.Vector3(7.7, 1.15, -4.5)
  const yaw = 1.32,
    scale = 0.76
  const transform = new T.Matrix4()
    .makeTranslation(...origin.toArray())
    .multiply(new T.Matrix4().makeRotationY(yaw))
    .scale(new T.Vector3().setScalar(scale))
    .multiply(new T.Matrix4().makeTranslation(-origin.x, 0, -origin.z))
  for (const theme of themes) {
    const sites = Object.keys(limits).map((kind) => ({ kind, x: origin.x, z: origin.z }))
    const base = highlands(theme, 'storybook', sites)
    const placed = highlands(
      theme,
      'storybook',
      sites.map((s) => ({ ...s, y: origin.y, yaw, scale })),
    )
    for (const [j, mesh] of base.children.entries()) {
      const target = placed.children[j]
      assert.equal(mesh.count, target.count)
      const a = new T.Matrix4(),
        b = new T.Matrix4()
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, a)
        target.getMatrixAt(i, b)
        a.premultiply(transform)
        assert.ok(a.elements.every((n, index) => Math.abs(n - b.elements[index]) < eps))
      }
    }
    // Isolating a single vignette must include its lights and shadows, even
    // if every other prop was placed at exactly the same coordinates.
    const reversed = highlands(theme, 'storybook', sites.toReversed())
    for (const [j, mesh] of base.children.entries()) {
      const batch = reversed.children[j]
      for (let owner = 0; owner < sites.length; owner++) {
        const signature = (part, i) =>
          part.userData.propIndices.flatMap((index, n) =>
            index === i ? Array.from(part.instanceMatrix.array.slice(n * 16, n * 16 + 16)) : [],
          )
        assert.deepEqual(signature(mesh, owner), signature(batch, sites.length - 1 - owner))
      }
    }
    for (const group of [base, placed, reversed]) release(group)
  }
})

test('按轮廓合批、无空网格，夜间灯光可恢复', () => {
  for (const theme of themes)
    for (const style of styles) {
      assert.equal(highlands(theme, style, []).children.length, 0)
      const sites = Array.from({ length: 40 }, (_, i) => ({
        kind: Object.keys(limits)[i % 4],
        x: i * 3,
        z: 2,
      }))
      const group = highlands(theme, style, sites)
      assert.ok(group.children.length <= 12)
      const bulb = group.children.find((mesh) => mesh.material.userData.nightGlow).material
      const day = bulb.emissive.clone()
      lightTerrain(group, 'night')
      assert.notDeepEqual(bulb.emissive, day)
      lightTerrain(group, 'day')
      assert.deepEqual(bulb.emissive, day)
      release(group)
    }
})
