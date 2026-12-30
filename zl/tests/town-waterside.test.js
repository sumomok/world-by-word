import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { waterside } from '../sandbox/town-waterside.js'

const styles = ['storybook', 'real', 'tech']
const themes = ['river', 'dune']
const limits = {
  grove: [2.2, 1.9, 1.55, 2.2],
  market: [2.2, 1.9, 1, 1.5],
  boat: [2.25, 0.95, 0.56, 0.91],
  reeds: [1.05, 0.8, 0.24, 0.57],
}
const kinds = Object.keys(limits)
function release(group) {
  const materials = new Set()
  for (const mesh of group.children) {
    mesh.dispose()
    mesh.geometry.dispose()
    materials.add(mesh.material)
  }
  for (const material of materials) material.dispose()
}

function checkTriangles(mesh, id) {
  const { position: p, color: c, normal: n } = mesh.geometry.attributes
  assert.equal(p.count % 3, 0, id)
  assert.ok(p.array.every(Number.isFinite), id)
  assert.ok(
    c.array.every((v) => v >= 0 && v <= 1),
    id,
  )
  assert.equal(c.count, p.count, id)
  if (n) {
    assert.equal(n.count, p.count, id)
    assert.ok(n.array.every(Number.isFinite), id)
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    v = new T.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    v.fromBufferAttribute(p, i)
    a.fromBufferAttribute(p, i + 1).sub(v)
    b.fromBufferAttribute(p, i + 2).sub(v)
    a.cross(b)
    if (!a.lengthSq()) assert.fail(id + ' 存在退化面 ' + i)
    if (n && a.normalize().distanceToSquared(v.fromBufferAttribute(n, i)) > 1e-7)
      assert.fail(id + ' 法线不匹配 ' + i)
  }
}

test('江南与赤沙四种岸景三套风格有独立轮廓并留在水岸占地范围内', () => {
  for (const theme of themes)
    for (const kind of kinds) {
      const profiles = []
      for (const style of styles) {
        const id = [theme, kind, style].join('/')
        const g = waterside(theme, style, [{ kind, x: 0, z: 0, yaw: 0, scale: 1 }])
        try {
          assert.ok(g.isGroup, id)
          const bounds = new T.Box3().setFromObject(g, true)
          const [w, d, low, high] = limits[kind]
          const { min, max } = bounds
          assert.ok(Math.max(Math.abs(min.x), Math.abs(max.x)) <= w / 2, id + ' 宽度')
          assert.ok(Math.max(Math.abs(min.z), Math.abs(max.z)) <= d / 2, id + ' 深度')
          assert.ok(min.y >= -0.061 && min.y <= 0.003, id + ' 地面或水线')
          assert.ok(max.y >= low && max.y <= high, id + ' 高度')
          const main = g.children.find((m) => m.castShadow)
          assert.ok(main?.receiveShadow, id)
          const profile = main.geometry.attributes.position.array
          for (const previous of profiles) assert.notDeepEqual(profile, previous, id + ' 只有换色')
          profiles.push(profile)
          const shade = g.children.find((m) => m.material.transparent)
          assert.ok(shade && !shade.material.depthWrite && !shade.castShadow, id + ' 接触阴影')
          assert.equal(shade.geometry.attributes.color.itemSize, 4, id)
          for (const mesh of g.children) checkTriangles(mesh, id)
        } finally {
          release(g)
        }
      }
    }
})

test('同类小景的阴影、灯和主体共用摆位，数量增加时总绘制批次不超过十二', () => {
  for (const theme of themes)
    for (const style of styles) {
      const props = Array.from({ length: 36 }, (_, i) => ({
        kind: kinds[i % 4],
        x: i * 0.82 - 4,
        z: 1.7 - i * 0.26,
        yaw: i * 0.37,
        scale: 0.47 + i * 0.013,
        ...(i % 3 ? { y: 0.45 - i * 0.016 } : {}),
      }))
      const g = waterside(theme, style, props)
      const each = waterside(theme, style, props.slice(0, 4))
      try {
        assert.ok(g.children.length <= 12)
        assert.equal(g.children.length, each.children.length)
        assert.deepEqual(new Set(g.children.map((m) => m.userData.kind)), new Set(kinds))
        assert.ok(g.children.some((m) => m.material.userData.nightGlow))
        const matrix = new T.Matrix4()
        for (const mesh of g.children) {
          const placements = props.filter((p) => p.kind === mesh.userData.kind)
          assert.ok(mesh.isInstancedMesh)
          assert.equal(mesh.count, placements.length)
          assert.deepEqual(
            mesh.userData.propIndices,
            placements.map((p) => props.indexOf(p)),
          )
          const one = each.children.find((m) => m.name === mesh.name)
          assert.deepEqual(one.geometry.attributes.position.array, mesh.geometry.attributes.position.array)
          if (mesh.instanceColor) {
            const sampled = new T.Color(),
              solo = new T.Color()
            mesh.getColorAt(0, sampled)
            one.getColorAt(0, solo)
            assert.ok(sampled.equals(solo))
          }
          for (const [index, { x, y = 0, z, yaw, scale }] of placements.entries()) {
            mesh.getMatrixAt(index, matrix)
            const expected = new T.Matrix4().compose(
              new T.Vector3(x, y, z),
              new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw),
              new T.Vector3().setScalar(scale),
            )
            for (let k = 0; k < 16; k++) assert.ok(Math.abs(matrix.elements[k] - expected.elements[k]) < 1e-5)
          }
        }
      } finally {
        release(g)
        release(each)
      }
    }
  assert.equal(waterside('river', 'storybook', []).children.length, 0)
})

// Ray hits in the cabin, sculler's hat, twin humps and front guide distinguish
// the two travellers. The keel is the only conveyance that enters the water.
test('船尾有船工，驼队前有牵驼人，两者都沿正 X 前进', () => {
  for (const theme of themes)
    for (const style of styles) {
      const g = waterside(theme, style, [{ kind: 'boat' }])
      const body = g.children.find((m) => m.castShadow)
      const ray = new T.Raycaster()
      ray.ray.direction.set(0, -1, 0)
      const height = (x, z) => {
        ray.ray.origin.set(x, 2, z)
        return ray.intersectObject(body)[0]?.point.y
      }
      try {
        if (theme === 'river') {
          assert.ok(height(-0.756, 0.008) > 0.57, style + ' 船工')
          assert.ok(height(0.16, 0.019) > 0.6, style + ' 乌篷')
          assert.ok(height(1.061, 0.009) > 0.18, style + ' 船首')
          assert.ok(new T.Box3().setFromObject(body, true).min.y < 0)
        } else {
          assert.ok(height(0.931, -0.017) > 0.4, style + ' 牵驼人')
          assert.ok(height(-0.539, -0.125) > 0.43, style + ' 后驼')
          assert.ok(height(0.308, 0.108) > 0.44, style + ' 前驼')
          assert.ok(new T.Box3().setFromObject(body, true).min.y >= -1e-5)
        }
      } finally {
        release(g)
      }
    }
})
