import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { craftStructure, structureParts } from '../sandbox/town-structure.js'

const styles = ['storybook', 'real', 'tech']
const reference = {
  arcade: [2.18, 1.16, 0.3],
  truss: [2.1, 0.47, 0.17],
  bracket: [0.19, 0.52, 0.51],
}
const sizes = []
for (const w of [0.01, 2.6])
  for (const h of [0.01, 4.5]) for (const d of [0.01, 2.6]) sizes.push([w, h, d])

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
  assert.ok(Number.isInteger(faces) && faces > 0 && faces <= 3000, label + ' 面数')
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
  const links = []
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
      if (!points.has(point)) {
        points.set(point, points.size)
        links.push([])
      }
      ids[j] = points.get(point)
    }
    for (let j = 0; j < 3; j++) {
      const key = ids[j] * p.count + ids[(j + 1) % 3]
      if (edges.has(key)) assert.fail(label + ' 重复有向边')
      edges.add(key)
      links[ids[j]].push(ids[(j + 1) % 3])
    }
  }
  for (const key of edges) {
    const reverse = (key % p.count) * p.count + Math.floor(key / p.count)
    if (!edges.has(reverse)) assert.fail(label + ' 接缝未封闭')
  }

  const connected = new Set([0])
  for (const point of connected) for (const neighbour of links[point]) connected.add(neighbour)
  assert.equal(connected.size, points.size, label + ' 悬空或嵌套壳体')
  assert.ok(volume > 0 && volume < dims[0] * dims[1] * dims[2], label + ' 体积或绕序')
  // A closed connected orientable surface has Euler characteristic 2-2g.
  // An arch meets the ground, so only the free web openings count as tunnels.
  return 1 - (points.size - edges.size / 2 + faces) / 2
}
test('结构件目录与非法入参', () => {
  assert.deepEqual(structureParts, Object.keys(reference))
  assert.ok(Object.isFrozen(structureParts))
  assert.throws(() => craftStructure('beam', 'real', 1, 1, 1), /结构/)
  assert.throws(() => craftStructure('arcade', 'plain', 1, 1, 1), /风格/)
  for (const invalid of [0, -1, NaN, Infinity, undefined, '1']) {
    assert.throws(() => craftStructure('bracket', 'tech', invalid, 1, 1), /尺寸/)
    assert.throws(() => craftStructure('arcade', 'real', 1, invalid, 1), /尺寸/)
    assert.throws(() => craftStructure('truss', 'storybook', 1, 1, invalid), /尺寸/)
  }
})

test('三种结构的包围盒、法线、封闭边、单一连通面与镂空拓扑', () => {
  for (const kind of structureParts)
    for (const style of styles) {
      const configurations = [reference[kind], ...sizes]
      // Include all intermediate span counts between the shortest and longest runs.
      if (kind === 'truss')
        for (const ratio of [3.21, 3.87, 4.88, 5.28, 6.61])
          configurations.push([ratio * 0.23, 0.23, 0.15])
      for (const dims of configurations) {
        const label = [kind, style, ...dims].join('/')
        const g = craftStructure(kind, style, ...dims)
        const genus = verify(g, dims, label)
        if (dims === reference[kind]) {
          assert.ok(g.attributes.position.count / 3 <= 1800, label + ' 常用尺寸面数')
          if (kind === 'truss') assert.equal(genus, { storybook: 7, real: 8, tech: 12 }[style], label)
        }
        if (kind === 'arcade') assert.equal(genus, 0, label)
        if (kind === 'bracket') assert.equal(genus, style === 'tech' ? 3 : 1, label)
        if (kind === 'truss') assert.ok(Number.isInteger(genus) && genus >= 3 && genus <= 18, label)
        g.dispose()
      }
    }
})

function inspect(kind, style, run) {
  const [w, h, d] = reference[kind]
  const mesh = new T.Mesh(craftStructure(kind, style, w, h, d), new T.MeshBasicMaterial())
  try {
    for (const s of [1, -1]) {
      const direction = kind === 'bracket' ? new T.Vector3(-s, 0, 0) : new T.Vector3(0, 0, -s)
      const ray = new T.Raycaster(new T.Vector3(), direction)
      run((u, v) => {
        const y = (v - 0.5) * h
        if (kind === 'bracket') ray.ray.origin.set(s * w, y, (0.5 - u) * d)
        else ray.ray.origin.set((u - 0.5) * w, y, s * d)
        return ray.intersectObject(mesh).length > 0
      })
    }
  } finally {
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

function gaps(hit, y, inset = 0) {
  let count = 0,
    wasClosed = true
  for (let i = 0; i < 147; i++) {
    const closed = hit(inset + ((1 - 2 * inset) * (i + 0.5)) / 147, y)
    if (wasClosed && !closed) count++
    wasClosed = closed
  }
  return count
}

test('拱廊前后贯通三跨，四座柱脚着地且冠梁连续', () => {
  for (const style of styles)
    inspect('arcade', style, (hit) => {
      for (const y of [0.017, 0.34, 0.65]) assert.equal(gaps(hit, y, 0.04), 3, style)
      assert.equal(gaps(hit, 0.959), 0, style)
      for (const u of [0.19, 0.5, 0.81]) assert.equal(hit(u, 0.028), false, style)
    })
})

test('桁架的上下弦连续，腹杆之间可双向透视', () => {
  for (const style of styles)
    inspect('truss', style, (hit) => {
      assert.equal(gaps(hit, 0.037), 0, style)
      assert.equal(gaps(hit, 0.958), 0, style)
      assert.equal(gaps(hit, 0.51), { storybook: 7, real: 8, tech: 4 }[style], style)
    })
})

test('挑檐撑的后缘贴负 Z，悬臂朝正 Z，斜杆上方留孔', () => {
  for (const style of styles)
    inspect('bracket', style, (hit) => {
      assert.equal(gaps(hit, 0.973), 0, style)
      for (const y of [0.026, 0.296, 0.503, 0.634, 0.955]) assert.ok(hit(0.967, y), style)
      assert.equal(hit(0.05, 0.93), true, style)
      assert.equal(hit(0.08, 0.16), false, style)
      assert.equal(hit(0.514, 0.513), true, style)
      assert.equal(hit(0.65, 0.65), false, style)
    })
})
