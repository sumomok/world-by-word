import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildTechModel } from '../sandbox/tech-models.js'
import { rigModel, motionClip, poseMotion } from '../sandbox/town-motion.js'

const forms = ['shop', 'pavilion', 'hall']
function inspect(forms, check) {
  let checked = 0
  for (const town of towns)
    for (const b of town.buildings) {
      if (!forms.includes(b.form)) continue
      for (let variant = 0; variant < 4; variant++) {
        const model = buildTechModel(town.id, { ...b, variant, accent: '#c78149' })
        try {
          check(model, town.id, b.form, b.id + '-' + variant)
          checked++
        } finally {
          const assets = new Set()
          model.traverse((o) => {
            if (!o.isMesh) return
            assets.add(o.geometry)
            assets.add(o.material)
          })
          for (const asset of assets) asset.dispose()
        }
      }
    }
  assert.equal(checked, towns.length * forms.length * 4)
}

// Limit the check to the actual display area. Decorations on a roof or an
// adjacent billboard must not be mistaken for the goods on the counter.
function materialIn(model, name, low, high) {
  const box = new T.Box3(new T.Vector3(...low), new T.Vector3(...high))
  const p = new T.Vector3()
  for (const mesh of model.children) {
    if (mesh.name !== name) continue
    const a = mesh.geometry.getAttribute('position')
    for (let j = 0; j < a.count; j++) if (box.containsPoint(p.fromBufferAttribute(a, j))) return true
  }
  return false
}

test('四境科技商铺的蒸笼、香料、皮料和茶具位于柜台与雨棚之间', () => {
  const goods = { river: 'wood', dune: 'leaf', snow: 'fabric', sky: 'ceramic' }
  inspect(['shop'], (model, theme, form, id) => {
    assert.ok(materialIn(model, goods[theme], [-0.74, 0.884, 0.42], [0.74, 1.32, 0.897]), id)
    assert.ok(materialIn(model, 'glow', [-0.901, 1.339, 0.9], [0.901, 1.61, 1.051]), id + ' 台面工作灯')
  })
})

test('四境科技亭廊和会馆保留入口、侧廊座席或服务设备', () => {
  const furniture = { river: 'water', dune: 'water', snow: 'glow', sky: 'glass' }
  inspect(['pavilion', 'hall'], (model, theme, form, id) => {
    const hut = form === 'pavilion'
    const w = hut ? 0.175 : 0.307
    if (hut) {
      assert.ok(
        materialIn(model, furniture[theme], [-0.415, 0.461, -0.415], [0.415, 1.04, 0.415]),
        id + ' 中央设施',
      )
      assert.ok(
        materialIn(
          model,
          theme === 'sky' || theme === 'river' ? 'wood' : 'fabric',
          [-0.396, 0.563, -0.91],
          [0.396, 0.641, -0.465],
        ),
        id + ' 后廊座席',
      )
    } else {
      // Cloth and scroll, published rates, or the contents of the kettle.
      const service = { river: 'fabric', dune: 'glow', snow: 'ceramic', sky: 'fabric' }
      assert.ok(
        materialIn(model, service[theme], [-1, 0.69, 0.789], [1, 1.526, 1.09]),
        id + ' 门廊工作区',
      )
    }
    // Probe from the street to the threshold, stopping before the door
    // leaf or the central fixture. Test the full standing height.
    for (const x of [-w, 0.017, w])
      for (const y of [0.367, 0.627, 1.087, 1.344]) {
        const ray = new T.Raycaster(
          new T.Vector3(x, y, 1.305),
          new T.Vector3(0, 0, -1),
          0,
          hut ? 0.83 : 0.735,
        )
        assert.equal(ray.intersectObject(model).length, 0, id + ' 阻挡入口')
      }
  })
})

test('科技商亭和会馆的 48 个变体保持面数、尺寸与机械循环', () => {
  inspect(forms, (model, theme, form, id) => {
    let count = 0
    model.traverse((o) => {
      if (o.isMesh) count += o.geometry.attributes.position.count / 3
    })
    assert.ok(count > 0 && count <= 35000, id + ' 三角面数 ' + count)
    const { min, max } = new T.Box3().setFromObject(model, true)
    assert.ok(
      Math.max(-min.x, -min.z, max.x, max.z) <= 1.30001 && Math.abs(min.y) < 1e-5 && max.y <= 4.5,
      id,
    )
    const joints = rigModel(model)
    const vertical =
      (theme === 'sky' && form === 'pavilion') || (['snow', 'dune'].includes(theme) && form === 'hall')
    const moving = vertical || form === 'hall' || form === 'shop'
    const twin = theme === 'river' && form === 'hall'
    assert.equal(joints.length, twin ? 2 : moving ? 1 : 0, id)
    if (!moving) return
    if (twin)
      assert.deepEqual(
        joints.map((j) => j.rpm).sort((a, b) => a - b),
        [-18, 18],
      )
    for (const { node, axis, rpm } of joints) {
      if (vertical) {
        assert.ok(axis.y > 0.9999 && node.position.y > 2.6, id)
        assert.ok(rpm > 0 && rpm % 3 === 0, id)
      } else if (form === 'hall') {
        assert.ok(axis.z > 0.9999 && node.position.z > 0.91, id)
        assert.equal(Math.abs(rpm), twin ? 18 : 9)
      } else assert.ok(axis.z < -0.9999 && node.position.z < -0.92, id)
    }
    const clip = motionClip(joints)
    assert.equal(clip.duration, 20)
    poseMotion(joints, form === 'hall' && theme !== 'snow' ? 0.697 : 0.287)
    for (const { node } of joints) assert.ok(Math.abs(node.quaternion.w) < 0.99, id)
    for (let step = 0; step <= 32; step++) {
      poseMotion(joints, (step * clip.duration) / 32)
      for (const { node } of joints) {
        const bounds = new T.Box3().setFromObject(node, true)
        assert.ok(
          Math.max(-bounds.min.x, -bounds.min.z, bounds.max.x, bounds.max.z) <= 1.30001 &&
            bounds.min.y >= 0 &&
            bounds.max.y <= 4.5,
          id,
        )
      }
    }
    for (const { node } of joints) assert.ok(Math.abs(Math.abs(node.quaternion.w) - 1) < 1e-7, id)
  })
})
