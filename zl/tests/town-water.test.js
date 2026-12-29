import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { addSpray, driftWater, paperFalls } from '../sandbox/town-streams.js'

test('水面与法线逆向通过接缝，同一帧可复现，二十秒后回到原位', () => {
  const map = new T.Texture(),
    bump = new T.Texture()
  const pose = (t) => {
    driftWater(map, bump, t)
    return [...map.offset.toArray(), ...bump.offset.toArray()]
  }
  const still = pose(0)
  const quarter = pose(5)
  assert.ok(quarter[1] > 0 && quarter[0] === -quarter[2])
  assert.deepEqual(pose(20), still)
  assert.deepEqual(pose(25), quarter)
  map.dispose()
  bump.dispose()
})
test('水珠沿下落抛物线单批绘制，按高度加速，离开大图或循环结束可还原', () => {
  const group = new T.Group()
  addSpray(group, [], 'real')
  assert.equal(group.children.length, 0)
  const channel = { x: 1, y: 2, z: 3, dx: 0, dz: 1, width: 1.4, height: 4.52, reach: 0.75, mist: true }
  addSpray(group, [channel], 'real')
  assert.equal(group.children.length, 1)
  const mesh = group.children[0]
  assert.ok(mesh.isInstancedMesh && !mesh.frustumCulled && !mesh.castShadow)
  const pose = (t) => {
    group.userData.spray(t)
    return mesh.instanceMatrix.array.slice()
  }
  const start = pose(0),
    next = pose(0.01),
    later = pose(0.02)
  let falling = 0
  for (let i = 0; i < mesh.count; i++) {
    const y = i * 16 + 13
    if (later[y] > start[y]) continue
    const acc = (later[y] - 2 * next[y] + start[y]) / 0.01 ** 2
    assert.ok(Math.abs(acc + 9.81) < 0.31)
    assert.ok(start[y] <= 2 && start[y] >= -2.52)
    assert.ok(later[y + 1] > start[y + 1])
    falling++
  }
  assert.ok(falling > mesh.count * 0.85)
  assert.deepEqual(pose(20), start)
  assert.deepEqual(pose(0), start)
  const copy = new T.Group()
  addSpray(copy, [channel], 'real')
  assert.deepEqual(copy.children[0].instanceMatrix.array, start)
  for (const o of [copy.children[0], mesh]) {
    o.geometry.dispose()
    o.material.dispose()
    o.dispose()
  }
})
test('绘本河道有回溅，水雾不越过池底和出水口', () => {
  const group = new T.Group()
  addSpray(
    group,
    [-1, 1].map((dx) => ({
      x: dx * 11.4,
      y: 0,
      z: 4.5,
      dx,
      dz: 0,
      width: 0.68,
      height: 2.12,
      reach: 0.09,
      mist: false,
    })),
    'storybook',
  )
  const [mesh] = group.children
  const m = new T.Matrix4()
  let rises = 0
  for (let step = 0; step <= 120; step++) {
    group.userData.spray(step / 30)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      const [x, y, z] = m.elements.slice(12, 15)
      assert.ok(Math.abs(x) >= 11.39 && Math.abs(x) <= 12)
      assert.ok(y <= 0 && y >= -2.121 && Math.abs(z - 4.5) < 0.46)
      assert.ok(m.determinant() > 0)
      if (m.elements[5] > 0) {
        assert.ok(y < -1.84)
        rises++
      }
    }
  }
  assert.ok(rises > 0)
  mesh.geometry.dispose()
  mesh.material.dispose()
  mesh.dispose()
})

test('绘本水帘具备完整正反面和厚度，水口经四向旋转后依旧连续', () => {
  const group = new T.Group()
  const channels = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ].map(([dx, dz], i) => ({
    x: dx * 11.17,
    y: 0,
    z: dz * 11.17,
    dx,
    dz,
    width: 0.65,
    height: 2.13,
    reach: 0.48,
    mist: i === 3,
  }))
  paperFalls(group, channels)
  assert.equal(group.children.length, 1)
  const mesh = group.children[0]
  const { position, normal } = mesh.geometry.attributes
  const edges = new Map()
  const p = (i) => new T.Vector3().fromBufferAttribute(position, i)
  for (let i = 0; i < position.count; i += 3) {
    const tri = new T.Triangle(p(i), p(i + 1), p(i + 2))
    assert.ok(tri.getArea() > 1e-7)
    const n = new T.Vector3().fromBufferAttribute(normal, i)
    assert.ok(tri.getNormal(new T.Vector3()).dot(n) > 0.999)
    for (let j = 0; j < 3; j++) {
      const key = [p(i + j).toArray(), p(i + ((j + 1) % 3)).toArray()].sort().join('|')
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  }
  assert.ok([...edges.values()].every((n) => n === 2))
  mesh.geometry.dispose()
  mesh.material.dispose()
})
