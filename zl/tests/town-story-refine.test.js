import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildModel } from '../sandbox/town-models.js'
import { illuminateBuilding } from '../sandbox/town-lighting.js'
import { motionClip, poseMotion, rigModel } from '../sandbox/town-motion.js'

const forms = ['gate', 'store', 'kiln', 'yard', 'forge']
const sides = [-1, 1]

function specimen(town, form, variant = 0) {
  const b = town.buildings.find((b) => b.form === form)
  assert.ok(b)
  return buildModel(town.id, { ...b, variant })
}
function release(root) {
  const assets = new Set()
  root.traverse((o) => {
    if (o.isMesh) {
      assets.add(o.geometry)
      assets.add(o.material)
    }
  })
  for (const a of assets) a.dispose()
}

test('绘本四境的门楼、仓库、窑炉和作坊各有不同轮廓，夜间点灯不增加网格', () => {
  for (const form of forms) {
    const shapes = new Set()
    for (const town of towns) {
      const model = specimen(town, form)
      const mesh = model.children[0]
      const { position, normal } = mesh.geometry.attributes
      assert.equal(mesh.geometry.index, null)
      assert.ok(position.count / 3 <= 5500)
      assert.equal(position.count, normal.count)
      // Coarse front and side profiles, independent of paint and topology.
      const profile = Array(32).fill(0)
      const point = new T.Vector3()
      for (let i = 0; i < position.count; i++) {
        if (Math.abs(point.fromBufferAttribute(normal, i).lengthSq() - 1) > 1e-5)
          assert.fail(model.name + ' 法线异常')
        point.fromBufferAttribute(position, i)
        const height = Math.round(point.y * 10)
        const front = Math.floor(((point.x + 1.3) * 16) / 2.6)
        const side = 16 + Math.floor(((point.z + 1.3) * 16) / 2.6)
        profile[front] = Math.max(profile[front], height)
        profile[side] = Math.max(profile[side], height)
      }
      shapes.add(profile.join())
      const lit = illuminateBuilding(model, town.id, 'storybook', 'night')
      assert.ok(lit.length > 0 && lit.length <= 2, model.name)
      assert.equal(model.children.length, 1)
      assert.equal(illuminateBuilding(model, town.id, 'storybook', 'day').length, 0)
      release(model)
    }
    assert.equal(shapes.size, 4, form + ' 轮廓重复')
  }
})

test('四种门楼的水闸、雨篷、落闸和挂饰均避开中央通道', () => {
  for (const town of towns) {
    for (let v = 0; v < 4; v++) {
      const model = specimen(town, 'gate', v)
      model.updateMatrixWorld()
      for (const s of sides)
        for (const x of [-0.24, 0, 0.24])
          for (const y of [0.18, 0.44, 0.88]) {
            const ray = new T.Raycaster(new T.Vector3(x, y, 2 * s), new T.Vector3(0, 0, -s))
            assert.equal(ray.intersectObject(model).length, 0, model.name + ' 通道被阻挡')
          }
      release(model)
    }
  }
})

test('缫丝车各变体始终接住轴座，转动全周不越界，20 秒动画闭合', () => {
  const river = towns.find((t) => t.id === 'river')
  for (let v = 0; v < 4; v++) {
    const model = specimen(river, 'yard', v)
    const joints = rigModel(model)
    assert.equal(joints.length, 1)
    const { node, axis } = joints[0]
    assert.deepEqual(axis.toArray(), [0, 0, 1])
    const fixed = model.children.find((o) => o.isMesh)
    const clip = motionClip(joints)
    assert.equal(clip.duration, 20)
    model.updateMatrixWorld()
    const center = node.getWorldPosition(new T.Vector3())
    const probe = (s, root) => {
      const ray = new T.Raycaster(
        new T.Vector3(center.x + 0.013, center.y + 0.009, 2 * s),
        new T.Vector3(0, 0, -s),
      )
      return ray.intersectObject(root)[0].point.z
    }
    const axle = probe(1, fixed)
    const p = new T.Vector3()
    for (const piece of node.children) {
      piece.updateMatrix()
      const attr = piece.geometry.attributes.position
      for (let i = 0; i < attr.count; i++) {
        p.fromBufferAttribute(attr, i).applyMatrix4(piece.matrix)
        const radius = Math.hypot(p.x, p.y)
        assert.ok(Math.abs(center.x) + radius < 1.3 && Math.abs(center.z + p.z) < 1.3)
        assert.ok(center.y - radius > 0.076 && center.y + radius < 4.5)
      }
    }
    for (const t of [0, 0.43, 1.23, 3.54, 7.409]) {
      poseMotion(joints, t)
      model.updateMatrixWorld()
      assert.ok(probe(-1, node) < axle)
      const orientation = node.quaternion.clone()
      poseMotion(joints, t + clip.duration)
      assert.ok(orientation.angleTo(node.quaternion) < 1e-6)
    }
    release(model)
  }
})
