import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { frontParts, craftFront } from '../sandbox/town-fronts.js'

const styles = ['storybook', 'real', 'tech']
const examples = {
  bayWindow: [1.18, 0.94, 0.38],
  awning: [1.6, 0.46, 0.69],
  balcony: [1.55, 0.77, 0.65],
}
const extremes = [0.01, 2.6].flatMap((w) =>
  [0.01, 4.5].flatMap((h) => [0.01, 2.6].map((d) => [w, h, d])),
)

test('外墙构件仅接受公开的三种名称、三种风格和正数尺寸', () => {
  assert.deepEqual(frontParts, Object.keys(examples))
  assert.ok(Object.isFrozen(frontParts))
  assert.throws(() => craftFront('__proto__', 'real', 1, 1, 1), /构件/)
  assert.throws(() => craftFront('bayWindow', 'night', 1, 1, 1), /风格/)
  for (const v of [0, -0.01, NaN, Infinity, null, '1'])
    for (let i = 0; i < 3; i++) {
      const size = [1, 1, 1]
      size[i] = v
      assert.throws(() => craftFront('awning', 'real', ...size), /尺寸/)
    }
})

function verify(g, size, name) {
  assert.equal(g.index, null)
  g.computeBoundingBox()
  for (const [i, s] of size.entries()) {
    assert.ok(Math.abs(g.boundingBox.min.getComponent(i) + s / 2) < 1e-6, name)
    assert.ok(Math.abs(g.boundingBox.max.getComponent(i) - s / 2) < 1e-6, name)
  }
  const { position: p, normal: n, color: c } = g.attributes
  assert.ok(p.count > 0 && p.count % 3 === 0 && p.count <= 1800 * 3, name)
  for (const attr of [p, n, c]) {
    assert.equal(attr.count, p.count)
    assert.equal(attr.itemSize, 3)
    assert.ok(attr.array.every(Number.isFinite))
  }
  assert.ok(
    c.array.every((x) => x > 0 && x <= 1),
    name,
  )
  assert.ok(new Set(c.array).size > 8, name)
  const a = new T.Vector3(),
    b = a.clone(),
    v = a.clone()
  let rear = 0
  for (let i = 0; i < p.count; i += 3) {
    v.fromBufferAttribute(p, i)
    a.fromBufferAttribute(p, i + 1).sub(v)
    b.fromBufferAttribute(p, i + 2).sub(v)
    a.cross(b)
    if (!a.lengthSq()) assert.fail(name + ' 存在退化面')
    if (a.z < 0 && a.x === 0 && a.y === 0 && Math.abs(v.z + size[2] / 2) < 1e-6) rear -= a.z / 2
    a.normalize()
    for (let j = i; j < i + 3; j++)
      if (v.fromBufferAttribute(n, j).distanceToSquared(a) > 1e-8) assert.fail(name + ' 法线不符')
  }
  assert.ok(rear > size[0] * size[1] * 0.05, name + ' 背面缺少贴墙区')
}

test('含一厘米薄件的宽高深组合均完整贴盒，背板朝墙，线性乘色和逐面法线有效', () => {
  for (const kind of frontParts)
    for (const style of styles)
      for (const size of [examples[kind], ...extremes]) {
        const g = craftFront(kind, style, ...size)
        verify(g, size, [kind, style, ...size].join('/'))
        g.dispose()
      }
})

// Every directed edge has exactly one reverse edge on the same solid.
// This detects missing end caps and reversed triangles, including soffits.
function verifyEdges(p, name) {
  const ids = new Map(),
    edges = new Set(),
    faces = new Set()
  const id = (i) => {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].join(',')
    if (!ids.has(key)) ids.set(key, ids.size)
    return ids.get(key)
  }
  for (let i = 0; i < p.count; i += 3) {
    const tri = [id(i), id(i + 1), id(i + 2)]
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3]
      const edge = a * p.count + b
      if (edges.has(edge)) assert.fail(name + ' 出现同向重边')
      edges.add(edge)
    }
    const face = tri.sort((a, b) => a - b).join(',')
    if (faces.has(face)) assert.fail(name + ' 出现重合面')
    faces.add(face)
  }
  for (const edge of edges) {
    const reverse = (edge % p.count) * p.count + Math.floor(edge / p.count)
    if (!edges.has(reverse)) assert.fail(name + ' 有未闭合的边')
  }
}

test('九种外挑构件的每个实体均封口，风格切换会改变几何形态', () => {
  for (const kind of frontParts) {
    const shapes = new Set()
    for (const style of styles) {
      const g = craftFront(kind, style, ...examples[kind])
      const p = g.attributes.position
      verifyEdges(p, kind + '/' + style)
      shapes.add(p.array.join(','))
      g.dispose()
    }
    assert.equal(shapes.size, 3)
  }
})

function probe(kind, style, check) {
  const dims = examples[kind]
  const g = craftFront(kind, style, ...dims)
  g.scale(...dims.map((v) => 1 / v)).translate(0.5, 0.5, 0.5)
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial())
  const cast = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(mesh)[0]?.point
  try {
    check({
      front: (x, y) => cast(x, y, 2, 0, 0, -1)?.z,
      top: (x, z) => cast(x, 2, z, 0, -1, 0)?.y,
      under: (x, z) => cast(x, -1, z, 0, 1, 0)?.y,
      side: (s, y, z) => cast(s > 0 ? 2 : -1, y, z, -s, 0, 0)?.x,
    })
  } finally {
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

test('飘窗正面玻璃内凹，左右斜窗向墙面展开，上下檐口挡住两侧接缝', () => {
  for (const style of styles)
    probe('bayWindow', style, ({ front, side }) => {
      const pane = front(0.458, 0.513)
      assert.ok(pane > 0.81 && pane < 0.904)
      assert.ok(front(0.484, 0.203) > pane + 0.08)
      assert.ok(front(0.484, 0.899) > pane + 0.048)
      for (const s of [-1, 1]) {
        assert.ok(front(0.5 + s * 0.414, 0.522) < 0.4)
        const outer = side(s, 0.541, 0.226),
          inner = side(s, 0.541, 0.58)
        assert.ok(s * (outer - inner) > 0.037)
      }
    })
})

test('篷面向外排水，底面完整，织物波浪檐和科技支臂下方均有真实空隙', () => {
  for (const style of styles)
    probe('awning', style, ({ top, under, front }) => {
      let y = 1
      for (const z of [0.155, 0.335, 0.55, 0.755, 0.91]) {
        const surface = top(0.516, z),
          bottom = under(0.516, z)
        assert.ok(surface < y && bottom < surface - 0.015 && bottom > 0.2)
        y = surface
      }
      if (style === 'tech') {
        assert.equal(front(0.5, 0.054), undefined)
        assert.ok(front(0.097, 0.054) > 0.1)
        assert.ok(front(0.5, 0.373) > 0.964)
      } else {
        assert.ok(front(0.5, 0.054) > 0.975)
        assert.equal(front(0.5 - 0.5 / (style === 'real' ? 9 : 7), 0.054), undefined)
      }
    })
})

test('阳台中央可从贴墙处走到前栏，楼板下有托座，三边扶手连续且透空', () => {
  for (const style of styles)
    probe('balcony', style, ({ front, side, under, top }) => {
      for (const x of [0.314, 0.516, 0.69]) {
        for (const z of [0.036, 0.248, 0.492, 0.691]) {
          const y = top(x, z)
          assert.ok(y > 0.328 && y < 0.356)
        }
        assert.ok(front(x, 0.88) > 0.9)
      }
      for (const s of [-1, 1]) {
        const support = style === 'tech' ? 0.164 : 0.145
        assert.ok(under(s < 0 ? support : 1 - support, 0.05) < 0.016)
        for (const z of [0.138, 0.361, 0.583, 0.751]) assert.ok(s * (side(s, 0.881, z) - 0.5) > 0.4)
      }
      assert.ok(under(0.504, 0.05) > 0.164)
      const gaps = Array.from({ length: 31 }, (_, i) => front(0.164 + i * 0.022, 0.624)).filter(
        (z) => z === undefined,
      )
      assert.ok(gaps.length > 0 && gaps.length < 30)
    })
})
