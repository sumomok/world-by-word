import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { craftRoof, roofParts } from '../sandbox/town-roofs.js'

const styles = ['storybook', 'real', 'tech']
const sizes = [
  [1.91, 0.43, 1.37],
  [2.19, 0.371, 1.746], // a half-course seam meets the centre of a tech plate
  [0.84, 1.18, 0.71],
  [1, 1, 1],
]
for (const w of [0.01, 2.6]) for (const h of [0.01, 4.5]) for (const d of [0.01, 2.6]) sizes.push([w, h, d])

// Vertices repeat at hard normals and tint changes. Weld by exact Float32
// position, then check both directions of every edge, including hidden seams.
function verify(g, dims, label) {
  assert.equal(g.index, null)
  g.computeBoundingBox()
  for (const [i, size] of dims.entries()) {
    assert.ok(Math.abs(g.boundingBox.min.getComponent(i) + size / 2) < 1e-6, label + ' 下界')
    assert.ok(Math.abs(g.boundingBox.max.getComponent(i) - size / 2) < 1e-6, label + ' 上界')
  }
  const { position: p, normal: n, color: c } = g.attributes
  const faces = p.count / 3
  assert.ok(Number.isInteger(faces) && faces > 0 && faces <= 1800, label + ' 面数')
  for (const attr of [p, n, c]) {
    assert.equal(attr.itemSize, 3)
    assert.equal(attr.count, p.count)
    assert.ok(attr.array.every(Number.isFinite), label)
  }
  assert.ok(new Set(c.array).size >= 5, label + ' 明暗层次')
  const points = new Map(),
    edges = new Set()
  const v = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3()
  const ids = []
  let volume = 0
  for (let i = 0; i < p.count; i += 3) {
    v.fromBufferAttribute(p, i)
    a.fromBufferAttribute(p, i + 1).sub(v)
    b.fromBufferAttribute(p, i + 2).sub(v)
    a.cross(b)
    volume += v.dot(a) / 6
    if (!a.lengthSq()) assert.fail(label + ' 退化面 ' + i / 3)
    a.normalize()
    for (let j = 0; j < 3; j++) {
      const k = i + j
      if (v.fromBufferAttribute(n, k).distanceToSquared(a) > 1e-8) assert.fail(label + ' 法线错误')
      const shade = c.getX(k)
      if (!(shade > 0 && shade <= 1 && shade === c.getY(k) && shade === c.getZ(k)))
        assert.fail(label + ' 非中性染色乘数')
      const point = [p.getX(k), p.getY(k), p.getZ(k)].join(',')
      if (!points.has(point)) points.set(point, points.size)
      ids[j] = points.get(point)
    }
    for (let j = 0; j < 3; j++) {
      const key = ids[j] * p.count + ids[(j + 1) % 3]
      if (edges.has(key)) assert.fail(label + ' 重复有向边')
      edges.add(key)
    }
  }
  for (const key of edges) {
    const reverse = (key % p.count) * p.count + Math.floor(key / p.count)
    if (!edges.has(reverse)) assert.fail(label + ' 屋面未封闭')
  }
  assert.equal(points.size - edges.size / 2 + faces, 2, label + ' 表面拓扑')
  assert.ok(volume > 0, label + ' 绕序')
}

test('三类屋面的极限尺寸、三角面预算、法线和封闭接缝', () => {
  assert.deepEqual(roofParts, ['tiledHip', 'tiledGable', 'ribDome'])
  for (const kind of roofParts)
    for (const style of styles)
      for (const dims of sizes) {
        const g = craftRoof(kind, style, ...dims)
        verify(g, dims, [kind, style, ...dims].join('/'))
        g.dispose()
      }
})

function probe(kind, style, check) {
  const mesh = new T.Mesh(craftRoof(kind, style, 1, 1, 1), new T.MeshBasicMaterial())
  const cast = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(mesh)[0].point
  try {
    check(cast)
  } finally {
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

test('瓦屋脊沿 X 轴保持原 hip、gable 的全段承托面，檐底齐平', () => {
  for (const style of styles)
    for (const [kind, span] of [
      ['tiledHip', 0.19],
      ['tiledGable', 0.5],
    ])
      probe(kind, style, (cast) => {
        for (const side of [-1, 1]) {
          for (let j = 1; j <= 32; j++) {
            const x = (side * (span - 0.0001) * j) / 32
            assert.ok(Math.abs(cast(x, 1, 0.0001, 0, -1, 0).y - 0.5) < 1e-6)
          }
          for (const z of [-0.498, 0.498])
            assert.ok(Math.abs(cast(side * 0.499, -1, z, 0, 1, 0).y + 0.5) < 1e-6)
          assert.ok(cast(0.001, 1, side * 0.411, 0, -1, 0).y < 0.02)
          if (kind === 'tiledHip') assert.ok(cast(side * 0.41, 1, 0.001, 0, -1, 0).y < 0.1)
        }
      })
})

test('穹顶的拱肋凸出瓣面，底部与顶部有完整的支座', () => {
  for (const style of styles)
    probe('ribDome', style, (cast) => {
      const radius = (a) => {
        const x = Math.sin(a),
          z = Math.cos(a)
        const hit = cast(x, -0.064, z, -x, 0, -z)
        return Math.hypot(hit.x, hit.z)
      }
      const step = (Math.PI * 2) / (style === 'real' ? 12 : 8)
      assert.ok(radius(0.003) > radius(step * 0.17) + 0.01, style)
      assert.ok(Math.abs(cast(0.01, -1, 0.02, 0, 1, 0).y + 0.5) < 1e-6)
      assert.ok(Math.abs(cast(0.01, 1, 0.02, 0, -1, 0).y - 0.5) < 1e-6)
    })
})

test('屋面各风格独立造型且重复生成稳定', () => {
  for (const kind of roofParts) {
    const forms = new Set()
    for (const style of styles) {
      const a = craftRoof(kind, style, ...sizes[0]),
        b = craftRoof(kind, style, ...sizes[0])
      for (const key of ['position', 'color', 'normal'])
        assert.deepEqual(a.attributes[key].array, b.attributes[key].array)
      forms.add(a.attributes.position.array.join(','))
      a.dispose()
      b.dispose()
    }
    assert.equal(forms.size, styles.length)
  }
})

test('拒绝未知屋面、非法风格和非正尺寸', () => {
  assert.throws(() => craftRoof('toString', 'real', 1, 1, 1), /构件/)
  assert.throws(() => craftRoof('tiledHip', 'night', 1, 1, 1), /风格/)
  for (const v of [NaN, Infinity, 0, -1, '1', null])
    assert.throws(() => craftRoof('ribDome', 'tech', 1, v, 1), /尺寸/)
})

test('小型角穹顶简化细分，仍保留完整的外包尺寸和连续拱肋', () => {
  for (const style of styles) {
    const dims = [0.38, 0.21, 0.38]
    const small = craftRoof('ribDome', style, ...dims)
    const large = craftRoof('ribDome', style, 1.74, 0.9, 1.74)
    verify(small, dims, style + ' 角穹顶')
    assert.ok(small.attributes.position.count < large.attributes.position.count)
    small.dispose()
    large.dispose()
  }
})
