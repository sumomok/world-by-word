import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3, Color } from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildTechModel } from '../sandbox/tech-models.js'
import { rigModel, poseMotion, motionClip } from '../sandbox/town-motion.js'

// A named material somewhere in a batch is insufficient. Sample only
// the work bed, display rack or hopper where the product should be visible.
// [material, view, x interval, y (elevation) or z (plan) interval, fixed tint?]
const productViews = {
  yard: {
    river: ['water', 'plan', -0.491, 0.489, 0.294, 0.659],
    dune: ['fabric', 'plan', -0.379, 0.375, 0.405, 0.836],
    snow: ['stone', 'plan', -0.495, 0.494, 1.008, 1.109],
    sky: ['ceramic', 'rear', -0.54, 0.554, 0.462, 0.704],
  },
  forge: {
    river: ['metal', 'front', 0.57, 1.069, 0.519, 0.996, 0x9daab1],
    dune: ['metal', 'front', 0.624, 1.022, 0.59, 0.867, 0xcb7941],
    snow: ['wood', 'front', 0.71, 0.985, 0.992, 1.317],
    sky: ['glow', 'plan', -0.064, 0.064, 0.381, 0.706],
  },
  kiln: {
    river: ['ceramic', 'front', -0.866, -0.55, 0.503, 1.128],
    dune: ['glass', 'front', 0.581, 0.943, 0.693, 1.17],
    snow: ['wood', 'front', -0.916, -0.528, 0.584, 1.007],
    sky: ['leaf', 'front', -0.874, -0.566, 0.704, 0.893],
  },
  store: {
    river: ['stone', 'plan', -0.753, 0.776, 0.422, 0.684],
    dune: ['stone', 'plan', -0.953, -0.586, 0.586, 0.878],
    snow: ['fabric', 'front', -0.927, -0.495, 0.753, 0.913],
    sky: ['glass', 'front', -0.923, -0.569, 0.868, 1.144],
  },
}

function checkProduct(model, theme, form, label) {
  const [kind, view, left, right, low, high, tint] = productViews[form][theme]
  const ray = new Raycaster()
  if (view === 'plan') ray.ray.direction.set(0, -1, 0)
  else ray.ray.direction.set(0, 0, view === 'rear' ? 1 : -1)
  let hits = 0
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 7; j++) {
      const x = left + ((right - left) * (i + 0.5)) / 7,
        v = low + ((high - low) * (j + 0.5)) / 7
      if (view === 'plan') ray.ray.origin.set(x, 5, v)
      else ray.ray.origin.set(x, v, view === 'rear' ? -2 : 2)
      const hit = ray.intersectObject(model)[0]
      if (hit?.object.name !== kind) continue
      if (tint) {
        const rgb = hit.object.geometry.attributes.color
        if (new Color().fromBufferAttribute(rgb, hit.face.a).getHex() !== tint) continue
      }
      if (++hits >= 2) return
    }
  assert.fail(label + ' 的成品或原料区被遮挡 ' + kind)
}

// px,py,pz, axis, rpm. The spool pair counter-rotates. Each horizontal
// draw roll shares a centreline and speed with its own timing pulley.
const pair = (fn) => [-1, 1].map(fn)
function expectedRig(theme, form) {
  if (form === 'forge') return pair((s) => [s * 0.826, 1.872, 0, s, 0, 0, 45])
  if (form === 'store')
    return theme === 'sky' || theme === 'dune' ? [] : pair((s) => [s * 0.487, 1.26, 0.244, 0, 0, 1, 45])
  if (form === 'kiln') {
    const rear = [0, 1.059, -0.994, 0, 0, -1, 45]
    if (theme === 'snow') return [rear, ...pair((s) => [s * 0.933, 0.931, 0.134, s, 0, 0, 30])]
    return theme === 'dune' ? [rear] : []
  }
  if (theme === 'snow')
    return [
      ...pair((s) => [0, 2.566, -0.451 + s * 0.245566, 0, 1, 0, 45]),
      ...pair((s) => [s * 0.874, 0.457, 1.012, 0, 0, 1, 60]),
      [-0.851, 1.027, -0.766, 0, 0, -1, -18],
    ]
  return [
    ...pair((s) => [s * 0.888, 0.8535, 0.824, 0, 1, 0, s * 9]),
    ...[0.728, 1.626].flatMap((y) => [0, -1.111].map((x) => [x, y, -0.479, -1, 0, 0, -12])),
  ]
}

function checkMotion(model, theme, form, label) {
  const count = model.children.reduce((sum, o) => sum + o.geometry.attributes.position.count / 3, 0)
  assert.ok(count > 0 && count <= 35000, label + ' 三角面过多 ' + count)
  const expected = expectedRig(theme, form)
  const joints = rigModel(model)
  assert.equal(joints.length, expected.length, label)
  for (const [x, y, z, ax, ay, az, rpm] of expected) {
    const center = new Vector3(x, y, z)
    const rotor = joints.find((j) => center.distanceTo(j.node.position) < 1e-5)
    assert.ok(rotor, label + ' 缺少转轴 ' + center.toArray().join(','))
    assert.ok(rotor.axis.dot(new Vector3(ax, ay, az)) > 0.99999, label + ' 转轴偏移')
    assert.equal(rotor.rpm, rpm, label)
  }
  const clip = motionClip(joints)
  if (joints.length) assert.equal(clip.duration, 20, label)
  for (const time of clip ? [0, 0.419, 2.173, clip.duration] : [0]) {
    if (clip) poseMotion(joints, time)
    const { min, max } = new Box3().setFromObject(model, true)
    assert.ok(
      Math.abs(min.y) < 1e-5 && max.y <= 4.5 && Math.max(-min.x, -min.z, max.x, max.z) <= 1.30001,
      label + ' 越界',
    )
  }
}

for (const [form, title] of Object.entries({ yard: '工场', forge: '锻坊', kiln: '窑场', store: '仓库' }))
  test('近未来' + title + '四境四档重涂保留原料或成品、传动机构和占地', () => {
    for (const town of towns) {
      const building = town.buildings.find((b) => b.form === form)
      for (let variant = 0; variant < 4; variant++) {
        const label = building.id + '-' + variant
        const model = buildTechModel(town.id, { ...building, variant, accent: '#5e7486' })
        try {
          checkProduct(model, town.id, form, label)
          checkMotion(model, town.id, form, label)
        } finally {
          const assets = new Set()
          model.traverse((o) => {
            if (o.isMesh) {
              assets.add(o.geometry)
              assets.add(o.material)
            }
          })
          for (const asset of assets) asset.dispose()
        }
      }
    }
  })
