import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildTechModel } from '../sandbox/tech-models.js'
import { illuminateBuilding } from '../sandbox/town-lighting.js'
import { rigModel, poseMotion, motionClip } from '../sandbox/town-motion.js'

// Look into the specific work area from the street. A roof of the same
// material, or an accessory hidden inside a solid wall, must not pass.
// [surface, horizontal interval, vertical interval, view from the side]
const features = {
  house: {
    river: ['fabric', 0.4, 1.03, 0.72, 1.07], // drying rail
    dune: ['leaf', 0.47, 0.93, 0.74, 0.89], // shaded window boxes
    snow: ['glow', 0.54, 0.94, 0.84, 1.11], // hearth
    sky: ['fabric', 0.53, 0.94, 0.44, 0.549], // cushion inside the moon gate
  },
  archive: {
    river: ['wood', -0.654, 0.313, 1.74, 2.17],
    dune: ['glass', 0.429, 1.056, 0.59, 1.1],
    snow: ['stone', -0.513, 0.391, 0.628, 2.521, true],
    sky: ['fabric', 0.656, 1.172, 0.5, 1.243],
  },
  shrine: {
    river: ['fabric', -0.438, 0.456, 2.373, 2.764],
    dune: ['water', 0.572, 0.859, 0.74, 0.97],
    snow: ['glass', -0.263, 0.291, 2.408, 2.806],
    sky: ['fabric', 0.642, 0.914, 0.93, 1.383],
  },
  tent: {
    river: ['fabric', 0.492, 0.643, 0.493, 1.368],
    dune: ['fabric', -0.822, -0.36, 0.434, 0.812],
    snow: ['stone', -0.836, -0.427, 0.663, 0.994],
    sky: ['fabric', -0.17, 0.188, 0.629, 1.291, true],
  },
}

function checkFeature(model, theme, form, label) {
  const [finish, left, right, bottom, top, side] = features[form][theme]
  const ray = new Raycaster()
  ray.ray.direction.set(side ? -1 : 0, 0, side ? 0 : -1)
  let hits = 0
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) {
      const u = left + ((right - left) * (i + 0.5)) / 5,
        y = bottom + ((top - bottom) * (j + 0.5)) / 5
      ray.ray.origin.set(side ? 2 : u, y, side ? u : 2)
      if (ray.intersectObject(model)[0]?.object.name === finish && ++hits >= 2) return
    }
  assert.fail(label + ' 的工作区被遮住或缺少 ' + finish)
}

function checkEntrance(model, theme, form, label) {
  // Stop before the door leaf, stage lights or common table. The two
  // shrine facilities must leave a lane all the way to the threshold.
  const [center, span, z] = {
    house: [-0.281, 0.147, 0.91],
    archive: [-0.17, 0.139, 0.852],
    shrine: [0, 0.203, 0.449],
    tent: [0, 0.191, { river: 0.087, dune: -0.109, snow: 1.089, sky: 0.432 }[theme]],
  }[form]
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1), 0, 1.325 - z)
  for (const u of [-span, 0, span])
    for (const y of [0.511, 0.872, 1.137]) {
      ray.ray.origin.set(center + u, y, 1.325)
      assert.equal(ray.intersectObject(model).length, 0, label + ' 的入口被挡住')
    }
}

function checkWindows(model, theme, label) {
  const windows = model.getObjectByName('window')?.material
  assert.ok(windows, label + ' 缺少室内透光面')
  const glass = model.getObjectByName('glass')?.material
  const instrument = glass?.emissive.clone()
  const initial = windows.emissiveIntensity
  illuminateBuilding(model, theme, 'tech', 'night')
  assert.ok(windows.emissiveIntensity > 0 && windows.emissive.getHex() !== 0, label)
  if (glass) assert.ok(glass.emissive.equals(instrument), label + ' 仪器玻璃随室内灯点亮')
  illuminateBuilding(model, theme, 'tech', 'day')
  assert.equal(windows.emissiveIntensity, initial, label)
}

function checkMechanics(model, theme, form, label) {
  const faces = model.children.reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0)
  assert.ok(faces > 0 && faces <= 35000, label + ' 三角面数 ' + faces)
  const fanPair = theme === 'snow' && form === 'tent'
  const joints = rigModel(model)
  assert.equal(joints.length, fanPair ? 2 : form === 'house' ? 1 : 0, label + ' 转轴数')
  for (const { node, axis, rpm } of joints) {
    const side = Math.sign(node.position.x)
    const pivot = fanPair ? new Vector3(side * 1.066, 1.203, 0) : new Vector3(0.683, 0.74156, -0.519)
    assert.ok(node.position.distanceTo(pivot) < 1e-5, label + ' 风机轴心变化')
    assert.ok((fanPair ? side * axis.x : -axis.z) > 0.99999, label)
    assert.equal(rpm, 45, label)
  }
  const clip = motionClip(joints)
  for (const time of clip ? [0, 0.173, 0.464, clip.duration] : [0]) {
    if (clip) poseMotion(joints, time)
    const { min, max } = new Box3().setFromObject(model, true)
    assert.ok(
      Math.max(-min.x, -min.z, max.x, max.z) <= 1.30001 && Math.abs(min.y) < 1e-5 && max.y <= 4.5,
      label + ' 越界',
    )
  }
}

for (const [form, title] of Object.entries({ house: '民居', archive: '藏馆', shrine: '祠堂', tent: '营帐' }))
  test('近未来' + title + '四境四档重涂后仍可见工作区，保留入口、窗光及风机位置', () => {
    for (const town of towns) {
      const building = town.buildings.find((b) => b.form === form)
      for (let variant = 0; variant < 4; variant++) {
        const label = building.id + '-' + variant
        const model = buildTechModel(town.id, { ...building, variant, accent: '#45746b' })
        try {
          checkFeature(model, town.id, form, label)
          checkEntrance(model, town.id, form, label)
          checkWindows(model, town.id, label)
          checkMechanics(model, town.id, form, label)
        } finally {
          const owned = new Set()
          model.traverse((o) => {
            if (o.isMesh) {
              owned.add(o.geometry)
              owned.add(o.material)
            }
          })
          for (const asset of owned) asset.dispose()
        }
      }
    }
  })
