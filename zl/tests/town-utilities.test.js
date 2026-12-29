import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { craftUtility, utilityParts } from '../sandbox/town-utilities.js'

const styles = ['storybook', 'real', 'tech']
const references = { chimney: [0.38, 1.15, 0.38], vent: [0.86, 0.49, 0.64], tank: [0.84, 1.41, 0.86] }
const sizes = []
for (const width of [0.01, 2.6])
  for (const height of [0.01, 4.5]) for (const depth of [0.01, 2.6]) sizes.push([width, height, depth])

// Reconstruct adjacency by position, keeping the render mesh non-indexed.
// A hollow flue or intake is valid only with a continuous skin around it.
function checkShell(geometry, dims, id) {
  const { position, normal, color } = geometry.attributes
  const count = position.count
  assert.equal(geometry.index, null, id)
  assert.equal(count % 3, 0, id)
  assert.ok(count > 0 && count / 3 <= 1800, id + ' 三角面预算')
  for (const a of [position, normal, color]) {
    assert.equal(a.count, count, id)
    assert.equal(a.itemSize, 3, id)
    assert.ok(a.array.every(Number.isFinite), id)
  }
  assert.ok(
    color.array.every((v) => v > 0 && v <= 1),
    id + ' 线性乘色范围',
  )
  assert.ok(new Set(color.array).size >= 6, id + ' 明暗层次')
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  for (const [axis, size] of dims.entries()) {
    assert.equal(min.getComponent(axis), Math.fround(-size / 2), id)
    assert.equal(max.getComponent(axis), Math.fround(size / 2), id)
  }
  const ids = new Map(),
    edges = new Set(),
    neighbours = []
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  const vertices = []
  let volume = 0
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(position, i)
    b.fromBufferAttribute(position, i + 1).sub(a)
    c.fromBufferAttribute(position, i + 2).sub(a)
    b.cross(c)
    if (!b.lengthSq()) assert.fail(id + ' 退化三角面')
    volume += b.dot(a) / 6
    b.normalize()
    for (let j = 0; j < 3; j++) {
      if (b.distanceToSquared(c.fromBufferAttribute(normal, i + j)) > 1e-8) assert.fail(id + ' 法线不匹配')
      const key = c
        .fromBufferAttribute(position, i + j)
        .toArray()
        .join(',')
      if (!ids.has(key)) {
        ids.set(key, ids.size)
        neighbours.push([])
      }
      vertices[j] = ids.get(key)
    }
    for (let j = 0; j < 3; j++) {
      const start = vertices[j],
        end = vertices[(j + 1) % 3]
      const key = start * count + end
      if (edges.has(key)) assert.fail(id + ' 重叠有向边')
      edges.add(key)
      neighbours[start].push(end)
    }
  }
  for (const edge of edges) {
    const opposite = (edge % count) * count + Math.floor(edge / count)
    if (!edges.has(opposite)) assert.fail(id + ' 未接合的边')
  }
  const connected = new Set([0])
  for (const i of connected) for (const j of neighbours[i]) connected.add(j)
  assert.equal(connected.size, ids.size, id + ' 存在分离的构件')
  assert.ok(volume > 0 && volume < dims[0] * dims[1] * dims[2], id + ' 方向或体积错误')
}

test('烟囱、通风器与水罐在三种风格和极薄尺寸下均为贴合边界的完整实体', () => {
  assert.deepEqual(utilityParts, ['chimney', 'vent', 'tank'])
  assert.ok(Object.isFrozen(utilityParts))
  for (const kind of utilityParts) {
    const shapes = new Set()
    for (const style of styles)
      for (const dims of [references[kind], ...sizes]) {
        const geometry = craftUtility(kind, style, ...dims)
        try {
          checkShell(geometry, dims, [kind, style, ...dims].join('/'))
          if (dims === references[kind]) shapes.add(geometry.attributes.position.array.join(','))
        } finally {
          geometry.dispose()
        }
      }
    assert.equal(shapes.size, styles.length, kind + ' 缺少独立造型')
  }
})

test('设备构件拒绝未知名称、未知风格和无效尺寸', () => {
  assert.throws(() => craftUtility('constructor', 'storybook', 1, 1, 1), /构件/)
  assert.throws(() => craftUtility('tank', 'unknown', 1, 1, 1), /风格/)
  for (const size of [NaN, -1, 0, Infinity, '1'])
    assert.throws(() => craftUtility('vent', 'real', 1, size, 1), /尺寸/)
})

function probe(kind, style, run) {
  const obj = new T.Mesh(craftUtility(kind, style, 1, 1, 1), new T.MeshBasicMaterial({ side: T.DoubleSide }))
  const ray = new T.Raycaster()
  function cast(x, y, z, u, v, w) {
    ray.ray.origin.set(x, y, z)
    ray.ray.direction.set(u, v, w)
    return ray.intersectObject(obj)[0]?.point
  }
  try {
    run(cast)
  } finally {
    obj.geometry.dispose()
    obj.material.dispose()
  }
}
function runs(values) {
  return values.filter((v, i) => v && !values[(i + values.length - 1) % values.length]).length
}

test('烟道从压顶一直通到底面，顶部凸檐外挑且烟口有厚度', () => {
  for (const style of styles)
    probe('chimney', style, (cast) => {
      for (const x of [-0.093, 0, 0.093])
        for (const z of [-0.093, 0.093]) {
          assert.equal(cast(x, 1, z, 0, -1, 0), undefined, style)
          assert.equal(cast(x, -1, z, 0, 1, 0), undefined, style)
        }
      for (const s of [-1, 1]) {
        const inner = cast(0.031, 0.492, 0, 0, 0, s)
        const outer = cast(0.031, 0.492, s, 0, 0, -s)
        assert.ok(s * inner.z > 0.15 && s * (outer.z - inner.z) > 0.048, style)
      }
      const depth = (y) => cast(0.037, y, 1, 0, 0, -1).z
      const ledge = Math.max(...[0.276, 0.309, 0.353, 0.38].map(depth))
      assert.ok(ledge > depth(0.166) + 0.011, style)
    })
})

test('罩盖下的百叶在前后和两侧都留下多条贯穿风道', () => {
  for (const style of styles)
    probe('vent', style, (cast) => {
      const top = cast(0.016, 1, 0.021, 0, -1, 0)
      assert.ok(top.y > 0.43, style)
      for (const [x, z] of [
        [0, 1],
        [1, 0],
      ]) {
        const openings = Array.from({ length: 233 }, (_, i) => {
          const y = ((i + 0.347) / 233) * 0.8 - 0.4
          return !cast(x + 0.005, y, z + 0.005, -x, 0, -z)
        })
        assert.ok(runs(openings) >= 3, style + ' 百叶被封堵')
        assert.ok(openings.filter(Boolean).length < 90, style + ' 缺少叶片')
      }
    })
})

test('立式水罐四脚架空，腰身上下有环箍，前侧管路离开壳面', () => {
  for (const style of styles)
    probe('tank', style, (cast) => {
      const support = Array.from({ length: 120 }, (_, i) => {
        const a = ((i + 0.263) * Math.PI) / 60
        return cast(0.29 * Math.cos(a), -1, 0.29 * Math.sin(a), 0, 1, 0).y < -0.499
      })
      assert.equal(runs(support), 4, style)
      assert.ok(cast(0.005, -1, 0.011, 0, 1, 0).y > -0.379, style)
      const radius = (a, y) => {
        const x = Math.sin(a),
          z = Math.cos(a)
        const p = cast(x, y, z, -x, 0, -z)
        return Math.hypot(p.x, p.z)
      }
      for (const y of [-0.136, 0.192]) {
        assert.ok(radius(0.384, y) > radius(0.384, 0) + 0.005, style)
      }
      const front = Array.from({ length: 101 }, (_, i) => radius((i * Math.PI) / 200, -0.013))
      assert.ok(Math.max(...front) > 0.551, style + ' 缺少外接管路')
    })
})
