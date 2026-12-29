import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { alleyModels } from '../sandbox/town-alleys.js'
import { lightTerrain } from '../sandbox/town-lighting.js'
import { services } from '../sandbox/town-routes.js'

const types = Object.keys(services)
const themes = ['river', 'snow', 'dune', 'sky']
const styles = ['storybook', 'tech', 'real']

function site(type, along, x, z) {
  return { x, z, type, along, color: services[type].color }
}

function release(group) {
  for (const mesh of group.children) {
    mesh.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

// Work per instance: a box around the entire group would also enclose
// the pedestrian crossing between the two halves of an installation.
function bounds(group, origin) {
  const matrix = new T.Matrix4()
  const boxes = []
  for (const mesh of group.children) {
    mesh.geometry.computeBoundingBox()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      assert.ok(matrix.determinant() > 0)
      boxes.push(mesh.geometry.boundingBox.clone().applyMatrix4(matrix).translate(origin))
    }
  }
  return boxes
}

test('四境三种风格的小景不占建筑范围、桥面或巷道中央，桩脚接地', () => {
  for (const theme of themes)
    for (const style of styles)
      for (const type of types)
        for (const [along, x, z] of [
          ['x', -3, 4.5],
          ['z', -4.5, 3],
          ['corner', -4.5, 4.5],
          ['x', 6, -7.5],
          ['z', 7.5, -6],
          ['corner', 7.5, -7.5],
        ]) {
          const p = site(type, along, x, z)
          const label = [theme, style, type, along, x, z].join('/')
          const group = alleyModels(theme, style, [p])
          const boxes = bounds(group, new T.Vector3(-x, 0, -z))
          const corner = along === 'corner'
          const canal = theme === 'river' && (x === -4.5 || z === 4.5)
          const bottom = style === 'tech' ? -0.16 : style === 'storybook' ? -0.057 : 0
          const limit = { x: along === 'x' ? 1.18 : 0.185, z: along === 'z' ? 1.18 : 0.185 }
          const feet = new Set()
          for (const { min, max } of boxes) {
            assert.ok(min.x >= -limit.x && max.x <= limit.x && min.z >= -limit.z && max.z <= limit.z, label)
            assert.ok(min.y >= -0.18 && max.y <= 0.7, label)
            if (!corner) assert.ok(min[along] >= 0.43 || max[along] <= -0.43, label)
            if (min.y <= bottom) feet.add(corner ? 0 : Math.sign(max[along]))
          }
          assert.equal(feet.size, corner ? 1 : 2, label)
          assert.ok(
            boxes.some((b) => b.max.y >= 0.2),
            label,
          )
          if (canal) {
            const surface = { storybook: -0.009, real: 0.01, tech: -0.049 }[style]
            const piles = boxes.filter((b) => b.min.y < surface && b.max.y > surface)
            assert.ok(piles.length >= (corner ? 2 : 4), label + ' 水面下没有支撑桩')
            for (const b of piles) {
              const size = b.getSize(new T.Vector3())
              assert.ok(size.x < 0.15 && size.z < 0.15, label + ' 横截河道')
            }
          }
          // Every fitting must reach a footing through a chain of contacts.
          const grounded = boxes.filter((b) => b.min.y <= bottom)
          const loose = new Set(boxes.filter((b) => b.min.y > bottom))
          for (const box of grounded) {
            box.expandByScalar(1e-6)
            for (const other of loose)
              if (box.intersectsBox(other)) {
                grounded.push(other)
                loose.delete(other)
              }
          }
          assert.equal(loose.size, 0, label + ' 有孤立构件')
          release(group)
        }
})

test('不同服务使用对应标识色和不同造型，夜灯在白昼恢复原值', () => {
  for (const style of styles)
    for (const along of ['x', 'corner']) {
      const layouts = new Set()
      for (const type of types) {
        const p = site(type, along, along === 'corner' ? -1.5 : 0, 1.5)
        const group = alleyModels('sky', style, [p])
        layouts.add(group.children.map((mesh) => mesh.count).join(','))
        const colors = new Set()
        for (const mesh of group.children) {
          const c = new T.Color()
          for (let i = 0; i < mesh.count; i++) {
            mesh.getColorAt(i, c)
            colors.add(c.getHexString())
          }
        }
        assert.ok(colors.has(p.color.slice(1)))
        const luminous = group.children.map((o) => o.material).filter((m) => m.userData.nightGlow != null)
        assert.ok(luminous.length)
        const read = () => luminous.map((m) => m.emissive.getHex())
        const day = read()
        lightTerrain(group, 'dusk')
        assert.notDeepEqual(read(), day)
        lightTerrain(group, 'night')
        assert.deepEqual(
          read(),
          luminous.map((m) => m.userData.nightGlow),
        )
        lightTerrain(group, 'day')
        assert.deepEqual(read(), day)
        release(group)
      }
      assert.equal(layouts.size, types.length)
    }
})

test('四十处街景共享不多于七批静态网格，可重建、独立释放', () => {
  const empty = alleyModels('river', 'tech', [])
  assert.ok(empty.isGroup)
  assert.equal(empty.children.length, 0)
  const sites = Array.from({ length: 40 }, (_, n) =>
    Object.freeze(site(types[n % 4], 'x', ((n % 7) - 3) * 3, Math.floor(n / 7) * 3 - 7.5)),
  )
  for (const style of styles) {
    const first = alleyModels('river', style, sites)
    const second = alleyModels('river', style, sites)
    assert.ok(first.children.length <= 7 && first.children.length > 0)
    assert.equal(first.children.length, second.children.length)
    let faces = 0
    for (const [i, mesh] of first.children.entries()) {
      const other = second.children[i]
      assert.ok(mesh.isInstancedMesh)
      assert.notEqual(mesh.material, other.material)
      assert.notEqual(mesh.geometry, other.geometry)
      assert.deepEqual(mesh.instanceMatrix.array, other.instanceMatrix.array)
      assert.deepEqual(mesh.instanceColor.array, other.instanceColor.array)
      faces += (mesh.count * (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count)) / 3
    }
    assert.ok(faces < 90000)
    release(first)
    release(second)
  }
})
