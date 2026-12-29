import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Color, Raycaster, Vector3 } from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildTechModel } from '../sandbox/tech-models.js'
import { rigModel, poseMotion } from '../sandbox/town-motion.js'

// Sample the first visible surface, not just the presence of a material.
// x, y (z for a plan view), sample half-width, material, optional fixed tint.
const sights = {
  farm: {
    river: [
      ['front', 0.15, 0.965, 0.155, 'leaf', 0xfbb339],
      ['rear', -0.637, 1.047, 0.088, 'leaf', 0xffead3],
    ],
    dune: [
      ['front', -0.068, 1.165, 0.098, 'leaf', 0xb63915],
      ['plan', 0.684, -0.651, 0.241, 'glass'],
    ],
    snow: [
      ['front', 0.664, 0.61, 0.086, 'leaf', 0xf05c23],
      ['rear', 0, 0.74, 0.092, 'glass'],
    ],
    sky: [
      ['front', 0, 0.83, 0.081, 'leaf', 0xffa1ad],
      ['rear', 0.466, 0.526, 0.12, 'water'],
    ],
  },
  garden: {
    river: [
      ['front', -0.397, 1.76, 0.362, 'leaf', 0xdf3f67],
      ['plan', 0.712, 0.043, 0.107, 'wood'],
    ],
    dune: [
      ['front', 0.635, 0.591, 0.097, 'wood'],
      ['plan', 0.786, -0.36, 0.248, 'leaf'],
    ],
    snow: [
      ['front', 0.218, 0.78, 0.168, 'leaf'],
      ['rear', 0, 1.278, 0.118, 'glass'],
    ],
    sky: [
      ['front', 0.273, 1.525, 0.046, 'paint', 0xd53126],
      ['rear', 0.493, 0.489, 0.058, 'glass'],
    ],
  },
  well: {
    river: [
      ['front', 0, 1.804, 0.142, 'fabric'],
      ['rear', 0.054, 0.663, 0.224, 'stone'],
    ],
    dune: [
      ['front', 0.317, 1.022, 0.046, 'water'],
      ['rear', 0.44, 0.621, 0.107, 'stone'],
    ],
    snow: [
      ['front', 0, 1.237, 0.051, 'water'],
      ['plan', 0.934, 0, 0.232, 'snow'],
    ],
    sky: [
      ['front', 0, 1.323, 0.082, 'water'],
      ['plan', 0.645, 0.192, 0.221, 'ceramic'],
    ],
  },
  bath: {
    river: [
      ['plan', 0.166, 0.393, 0.362, 'paint', 0xf24519],
      ['rear', -0.356, 0.796, 0.094, 'glass'],
    ],
    dune: [
      ['front', 0.492, 1.086, 0.026, 'water'],
      ['plan', -0.709, -0.082, 0.237, 'ceramic'],
    ],
    snow: [
      ['front', 0.814, 0.771, 0.1, 'fabric'],
      ['front', 0, 1.054, 0.114, 'water'],
    ],
    sky: [
      ['front', -0.104, 1.832, 0.092, 'water'],
      ['rear', -0.301, 1.224, 0.114, 'glass'],
    ],
  },
}

function visible(model, [view, x, y, r, material, tint]) {
  const ray = new Raycaster()
  const rear = view === 'rear',
    top = view === 'plan'
  if (top) ray.ray.direction.set(0, -1, 0)
  else ray.ray.direction.set(0, 0, rear ? 1 : -1)
  const rgb = new Color()
  let hits = 0
  for (let j = -3; j <= 3; j++)
    for (let i = -3; i <= 3; i++) {
      const u = x + (i * r) / 3,
        v = y + (j * r) / 3
      if (top) ray.ray.origin.set(u, 5, v)
      else ray.ray.origin.set(u, v, rear ? -2 : 2)
      const hit = ray.intersectObject(model)[0]
      if (hit?.object.name !== material) continue
      if (tint && rgb.fromBufferAttribute(hit.object.geometry.attributes.color, hit.face.a).getHex() !== tint)
        continue
      if (++hits === 2) return true
    }
  return false
}

function pivots(theme, form) {
  if (form === 'farm') {
    const covered = theme === 'snow'
    return [-1, 0, 1].map((i) => [i * 0.291, covered ? 1.483 : 1.855, covered ? 0.78 : -0.28, i ? 15 : -15])
  }
  if (form === 'well') return [[-0.781, 0.785094, 0.493, 60]]
  if (form === 'bath' && theme !== 'snow') return [[0.588, 1.719196, -0.667, 45]]
  return []
}
function checkModel(model, theme, form, label) {
  const count = model.children.reduce((n, c) => n + c.geometry.attributes.position.count / 3, 0)
  assert.ok(count > 0 && count <= 35000, label + ' 面数 ' + count)
  model.updateMatrixWorld(true)
  for (const sight of sights[form][theme]) assert.ok(visible(model, sight), label + ' 遮挡 ' + sight.join(' '))
  const joints = rigModel(model)
  const expected = pivots(theme, form)
  assert.equal(joints.length, expected.length, label)
  if (form === 'farm') {
    // Even the tallest date frond must clear the low end of a rotating nozzle.
    const crop = model.children.find((child) => child.name === 'leaf')
    const crown = new Box3().setFromObject(crop, true).max.y
    assert.ok(crown < expected[0][1] - 0.07, label + ' 作物侵入旋转喷头高度')
  }
  for (const [x, y, z, rpm] of expected) {
    const center = new Vector3(x, y, z)
    const joint = joints.find((j) => j.node.position.distanceTo(center) < 1e-5)
    assert.ok(joint && joint.axis.y > 0.99999, label + ' 转轴偏移')
    assert.equal(joint.rpm, rpm, label)
  }
  for (const time of joints.length ? [0, 0.213, 1.718, 4.091] : [0]) {
    poseMotion(joints, time)
    const { min, max } = new Box3().setFromObject(model, true)
    assert.ok(
      Math.abs(min.y) < 1e-5 && max.y <= 4.5 && Math.max(-min.x, max.x, -min.z, max.z) <= 1.30001,
      label + ' 越界',
    )
  }
}

for (const [form, name] of Object.entries({ farm: '农场', garden: '庭园', well: '井台', bath: '水池' }))
  test('近未来' + name + '四境四档保留特色设施、转轴和占地', () => {
    for (const town of towns) {
      const base = town.buildings.find((b) => b.form === form)
      for (let variant = 0; variant < 4; variant++) {
        const model = buildTechModel(town.id, { ...base, variant, accent: '#607c89' })
        try {
          checkModel(model, town.id, form, base.id + '-' + variant)
        } finally {
          const resources = new Set()
          model.traverse((o) => {
            if (o.isMesh) {
              resources.add(o.geometry)
              resources.add(o.material)
            }
          })
          resources.forEach((item) => item.dispose())
        }
      }
    }
  })
