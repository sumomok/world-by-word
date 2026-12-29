import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { craftMachine, machineryParts } from '../sandbox/town-machinery.js'

const styles = ['storybook', 'real', 'tech']
const sizes = [
  [1, 1, 1],
  [1.288, 0.734, 0.257],
  [0.123, 2.117, 0.93],
]
for (const width of [0.01, 2.6])
  for (const height of [0.01, 4.5]) for (const depth of [0.01, 2.6]) sizes.push([width, height, depth])

// A welded edge must appear twice with opposite windings. The adjacency
// check also excludes detached bolts or disconnected blades, even on a rim
// where the bore changes the expected Euler characteristic.
function checkShell(g, kind, dims, id) {
  const { position: p, normal: n, color: c } = g.attributes
  assert.equal(g.index, null, id)
  const triangles = p.count / 3
  assert.ok(Number.isInteger(triangles) && triangles > 0 && triangles <= 1800, id + ' 三角面预算')
  for (const a of [p, n, c]) {
    assert.equal(a.count, p.count)
    assert.equal(a.itemSize, 3)
    assert.ok(a.array.every(Number.isFinite), id)
  }
  const points = new Map(),
    edges = new Set(),
    neighbours = []
  const v = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3()
  const [w, h, d] = dims
  const ids = []
  let volume = 0
  for (let i = 0; i < p.count; i += 3) {
    v.fromBufferAttribute(p, i)
    a.fromBufferAttribute(p, i + 1).sub(v)
    b.fromBufferAttribute(p, i + 2).sub(v)
    a.cross(b)
    volume += a.dot(v) / 6
    if (a.lengthSq() === 0) assert.fail(id + ' 退化面')
    a.normalize()
    for (let j = 0; j < 3; j++) {
      const k = i + j
      v.fromBufferAttribute(p, k)
      const r = ((2 * v.x) / w) ** 2 + ((2 * v.y) / h) ** 2
      if (r > 1 || Math.abs(2 * v.z) > d) assert.fail(id + ' 超出椭圆柱 ' + r)
      const key = v.toArray().join(',')
      if (!points.has(key)) {
        points.set(key, points.size)
        neighbours.push([])
      }
      ids[j] = points.get(key)
      const shade = c.getX(k)
      if (!(shade > 0 && shade <= 1 && shade === c.getY(k) && shade === c.getZ(k)))
        assert.fail(id + ' 非中性顶点色')
      if (a.distanceToSquared(v.fromBufferAttribute(n, k)) > 1e-8) assert.fail(id + ' 法线不匹配')
    }
    for (let j = 0; j < 3; j++) {
      const u = ids[j],
        v = ids[(j + 1) % 3]
      const key = u * p.count + v
      if (edges.has(key)) assert.fail(id + ' 重复有向边')
      edges.add(key)
      neighbours[u].push(v)
    }
  }
  for (const key of edges) {
    const opposite = (key % p.count) * p.count + Math.floor(key / p.count)
    if (!edges.has(opposite)) assert.fail(id + ' 孔隙或未对齐接缝')
  }
  const visited = new Set([0])
  for (const point of visited) for (const next of neighbours[point]) visited.add(next)
  assert.equal(visited.size, points.size, id + ' 悬空部件')
  assert.equal(points.size - edges.size / 2 + triangles, kind === 'rim' ? 0 : 2, id + ' 拓扑')
  assert.ok(volume > 0, id + ' 面朝向')
  assert.ok(new Set(c.array).size >= 5, id + ' 明暗层次')
  g.computeBoundingBox()
  for (const [i, s] of dims.entries()) {
    assert.ok(Math.abs(g.boundingBox.min.getComponent(i) + s * 0.5) < 1e-6, id + ' 最小边界')
    assert.ok(Math.abs(g.boundingBox.max.getComponent(i) - s * 0.5) < 1e-6, id + ' 最大边界')
  }
}

test('轮轴、轮圈与叶轮在独立缩放后仍是完整的单个闭合实体，并受内切椭圆柱约束', () => {
  assert.deepEqual(machineryParts, ['axle', 'rim', 'impeller'])
  for (const kind of machineryParts)
    for (const style of styles)
      for (const dims of sizes) {
        const g = craftMachine(kind, style, ...dims)
        checkShell(g, kind, dims, [kind, style, ...dims].join('/'))
        g.dispose()
      }
})

function probe(kind, style, check) {
  const mesh = new T.Mesh(craftMachine(kind, style, 1, 1, 1), new T.MeshBasicMaterial())
  const cast = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(mesh)[0]?.point
  // Sample away from the angular seams to avoid hitting two shared edges.
  const scan = (r, side = 1) =>
    Array.from({ length: 288 }, (_, i) => {
      const angle = ((i + 0.047) * Math.PI) / 144
      return cast(r * Math.cos(angle), r * Math.sin(angle), side, 0, 0, -side)?.z
    })
  try {
    check(cast, scan)
  } finally {
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

test('轮圈沿 Z 贯通，整周保留约 82% 半径的安装孔', () => {
  for (const style of styles)
    probe('rim', style, (cast, scan) => {
      for (const sign of [-1, 1]) {
        assert.equal(cast(0, 0, sign, 0, 0, -sign), undefined)
        assert.ok(scan(0.402, sign).every((z) => z === undefined))
        assert.ok(scan(0.443, sign).every(Number.isFinite))
      }
      for (let i = 0; i < 51; i++) {
        const a = ((i + 0.123) * Math.PI * 2) / 51
        const hit = cast(0, 0, 0.011, Math.cos(a), Math.sin(a), 0)
        assert.ok(Math.abs(Math.hypot(hit.x, hit.y) * 2 - 0.82) < 0.012, style)
      }
    })
})

test('轮轴中段细于两端法兰，端面实心且存在凸起的紧固件', () => {
  for (const style of styles)
    probe('axle', style, (cast, scan) => {
      const waist = cast(0.003, 1, 0.013, 0, -1, 0).y
      assert.ok(waist > 0.12 && waist < 0.25)
      for (const side of [-1, 1]) {
        const center = cast(0, 0, side, 0, 0, -side)
        assert.ok(Math.abs(center.z * side - 0.5) < 1e-6)
        const bolts = scan(0.341, side)
        assert.ok(bolts.every(Number.isFinite))
        assert.ok(Math.max(...bolts) - Math.min(...bolts) > 0.034)
        assert.ok(cast(0.003, 1, side * 0.323, 0, -1, 0).y > 0.45)
      }
    })
})

test('叶轮围绕实体轮毂形成独立通风间隙，叶片沿弦向倾斜', () => {
  const counts = new Set()
  for (const style of styles)
    probe('impeller', style, (cast, scan) => {
      const front = scan(0.382)
      const blades = front.filter(
        (z, i) => z !== undefined && front[(i + front.length - 1) % front.length] === undefined,
      ).length
      counts.add(blades)
      const hits = front.filter(Number.isFinite)
      assert.ok(blades >= 3 && hits.length > 0.37 * front.length && hits.length < 0.9 * front.length)
      assert.ok(Math.max(...hits) > 0.15 && Math.min(...hits) < -0.1)
      assert.ok(scan(0.061).every(Number.isFinite))
    })
  assert.equal(counts.size, 3)
})

test('三种风格均有独立造型，未知名称、风格及非正尺寸拒绝生成', () => {
  for (const kind of machineryParts) {
    const shapes = new Set()
    for (const style of styles) {
      const g = craftMachine(kind, style, 1, 0.87, 0.451)
      shapes.add(g.attributes.position.array.join(','))
      g.dispose()
    }
    assert.equal(shapes.size, styles.length)
  }
  assert.throws(() => craftMachine('__proto__', 'tech', 1, 1, 1), /构件/)
  assert.throws(() => craftMachine('axle', 'dark', 1, 1, 1), /风格/)
  for (const bad of [0, -1, NaN, Infinity, null, '1'])
    assert.throws(() => craftMachine('rim', 'real', 1, 1, bad), /尺寸/)
})
