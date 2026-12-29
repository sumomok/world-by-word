import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { architecturalParts, craftPart } from '../sandbox/town-parts.js'

const styles = ['storybook', 'real', 'tech']
const each = (xs, ys, zs) => xs.flatMap((x) => ys.flatMap((y) => zs.map((z) => [x, y, z])))
const limits = each([0.02, 2.6], [0.02, 4.5], [0.02, 2.6])
const samples = [
  [1, 1, 0.2],
  [1.62, 0.58, 0.13],
  [0.86, 1.73, 0.16],
  [0.11, 2.1, 0.21],
]
function verify(geometry, dimensions, name) {
  assert.equal(geometry.index, null)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  for (const [i, s] of dimensions.entries()) {
    assert.ok(Math.abs(box.min.getComponent(i) + s / 2) < 1e-6, name + ' 最小边界')
    assert.ok(Math.abs(box.max.getComponent(i) - s / 2) < 1e-6, name + ' 最大边界')
  }
  const { position: p, normal: n, color: c } = geometry.attributes
  assert.ok(p.count % 3 === 0 && p.count > 0 && p.count <= 512 * 3, name + ' 面数')
  for (const attr of [p, n, c]) {
    assert.equal(attr.itemSize, 3)
    assert.equal(attr.count, p.count)
    assert.ok(attr.array.every(Number.isFinite), name)
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    v = new T.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    v.fromBufferAttribute(p, i)
    a.fromBufferAttribute(p, i + 1).sub(v)
    b.fromBufferAttribute(p, i + 2).sub(v)
    a.cross(b)
    if (a.lengthSq() === 0) assert.fail(name + ' 退化三角形 ' + i / 3)
    a.normalize()
    for (let j = i; j < i + 3; j++) {
      if (v.fromBufferAttribute(n, j).distanceToSquared(a) > 1e-8)
        assert.fail(name + ' 法线方向或长度有误')
      const tone = c.getX(j)
      if (!(tone > 0 && tone <= 1 && c.getY(j) === tone && c.getZ(j) === tone))
        assert.fail(name + ' 染色乘数应为中性')
    }
  }
  assert.ok(new Set(c.array).size >= 4, name + ' 缺乏明暗层次')
}

test('六种建筑构件的尺寸边界、面数预算和逐面法线', () => {
  assert.deepEqual(architecturalParts, ['arch', 'lattice', 'railing', 'stairs', 'door', 'shutter'])
  for (const kind of architecturalParts)
    for (const style of styles)
      for (const dims of [...limits, ...samples]) {
        const geometry = craftPart(kind, style, ...dims)
        verify(geometry, dims, [kind, style, ...dims].join('/'))
        geometry.dispose()
      }
})

test('同一尺寸下三种风格有不同轮廓，且无重复三角形', () => {
  for (const kind of architecturalParts) {
    const shapes = new Set()
    for (const style of styles) {
      const geometry = craftPart(kind, style, 1.37, 1.08, 0.255)
      const p = geometry.getAttribute('position').array
      const keys = new Set()
      for (let i = 0; i < p.length; i += 9) {
        const key = [0, 3, 6]
          .map((k) => p.subarray(i + k, i + k + 3).join(','))
          .sort()
          .join('/')
        assert.ok(!keys.has(key), kind + ' ' + style + ' 有重叠面')
        keys.add(key)
      }
      shapes.add(p.join(','))
      geometry.dispose()
    }
    assert.equal(shapes.size, 3, kind)
  }
})

// Cast against front faces only, so a missing or inverted soffit is detected.
function probe(kind, style, check) {
  const mesh = new T.Mesh(craftPart(kind, style, 1, 1, 1), new T.MeshBasicMaterial())
  const cast = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(mesh)[0]
  try {
    check(cast)
  } finally {
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

test('拱门中央贯通，拱腹从柱脚一侧向中间升高', () => {
  for (const style of styles)
    probe('arch', style, (cast) => {
      for (const side of [-1, 1]) {
        assert.ok(!cast(0.012, -0.47, side, 0, 0, -side))
        assert.ok(!cast(0.022, 0.08, side, 0, 0, -side))
        assert.ok(cast(0.42, -0.38, side, 0, 0, -side))
        assert.ok(cast(0.008, 0.45, side, 0, 0, -side))
      }
      const top = (x) => cast(x, -0.48, -0.104, 0, 1, 0).point.y
      assert.ok(top(0.001) > 0.24)
      assert.ok(top(0.001) - top(0.22) > 0.067)
      assert.ok(Math.abs(top(-0.22) - top(0.22)) < 1e-6)
    })
})

test('窗格、栏杆及百叶可透视，镶板门封闭且把手突出', () => {
  for (const style of styles) {
    for (const kind of ['lattice', 'railing', 'shutter', 'door'])
      probe(kind, style, (cast) => {
        let holes = 0,
          slopes = 0
        for (let i = 0; i < 23; i++)
          for (let j = 0; j < 23; j++) {
            const x = (i + 0.39) / 23 - 0.5,
              y = (j + 0.16) / 23 - 0.5
            const hit = cast(x, y, 1, 0, 0, -1)
            if (!hit && !cast(x, y, -1, 0, 0, 1)) holes++
            if (hit && hit.face.normal.y > 0.03 && hit.face.normal.z > 0.03) slopes++
          }
        if (kind === 'door') {
          assert.equal(holes, 0)
          assert.ok(cast(0.008, 0.018, 1, 0, 0, -1).point.z < 0.3)
        } else assert.ok(holes > 12 && holes < 470, style + ' ' + kind + ' 孔隙率异常')
        if (kind === 'shutter') assert.ok(slopes > 65)
      })
    const door = craftPart('door', style, 0.84, 1.41, 0.18)
    const p = door.getAttribute('position')
    const handle = []
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.0899) handle.push(p.getX(i))
    assert.ok(handle.length > 0 && handle.every((x) => x > 0.025), style + ' 门把手位置')
    door.dispose()
  }
})

test('楼梯从前向后逐级升高，每种踏步数量均无共线面', () => {
  for (const style of styles) {
    for (let n = 2; n <= 12; n++) {
      const run = Math.min(n * 0.255, 2.6)
      const dims = [0.51, (2 * n - run / 0.255) * 0.172, run]
      const stairs = craftPart('stairs', style, ...dims)
      verify(stairs, dims, style + ' 阶梯 ' + n)
      stairs.dispose()
    }
    probe('stairs', style, (cast) => {
      const top = (z) => cast(0.068, 1, z, 0, -1, 0).point.y
      assert.ok(top(0.47) < -0.12)
      assert.ok(Math.abs(top(-0.47) - 0.5) < 1e-6)
      let y = -0.5,
        rises = 0
      for (let j = 0; j < 80; j++) {
        const at = top(0.494 - j / 81)
        if (at > y + 0.05) rises++
        assert.ok(at >= y - 0.02)
        y = at
      }
      assert.ok(rises >= 4)
    })
  }
})

test('构件名、风格或尺寸非法时拒绝生成', () => {
  assert.throws(() => craftPart('__proto__', 'real', 1, 1, 1), /构件/)
  assert.throws(() => craftPart('arch', 'night', 1, 1, 1), /风格/)
  for (const bad of [NaN, Infinity, 0, -0.1, null, '1'])
    assert.throws(() => craftPart('door', 'tech', 1, bad, 0.1), /尺寸/)
})
