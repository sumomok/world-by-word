import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { modelFor } from '../sandbox/town-kit.js'
import { hasMotion, rigModel, poseMotion, motionClip } from '../sandbox/town-motion.js'
import { prepareLighting, illuminateBuilding } from '../sandbox/town-lighting.js'
import { towns } from '../skill-engine/towns.js'
import { looks } from '../skill-engine/town-plan.js'

const inspect = (g) => {
  // Check the full orbit analytically. At each vertex the extrema on
  // each axis are the centre +/- the projected radius in that direction.
  const joints = rigModel(g)
  const p = new T.Vector3()
  for (const { node, axis } of joints) {
    assert.ok(Math.abs(axis.length() - 1) < 1e-6)
    for (const piece of node.children) {
      const pos = piece.geometry.getAttribute('position')
      piece.updateMatrix()
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(piece.matrix)
        const dot = p.dot(axis)
        const r = Math.sqrt(Math.max(0, p.lengthSq() - dot * dot))
        for (const k of ['x', 'y', 'z']) {
          const c = node.position[k] + axis[k] * dot
          const reach = r * Math.sqrt(Math.max(0, 1 - axis[k] * axis[k]))
          if (c - reach < (k === 'y' ? -0.001 : -1.30001) || c + reach > (k === 'y' ? 4.501 : 1.30001))
            assert.fail(g.name + ' 的转动部件越界 ' + k)
        }
      }
    }
  }
  return joints
}
function vertices(model) {
  let n = 0
  model.traverse((o) => {
    if (o.isMesh) n += o.geometry.attributes.position.count
  })
  return n
}
function dispose(g) {
  const assets = new Set()
  g.traverse((o) => {
    if (o.isMesh) {
      assets.add(o.geometry)
      assets.add(o.material)
    }
  })
  for (const a of assets) a.dispose()
}

test('四境三种风轮的四个变体全周不越界，动静分离后仍有原面数、轴心和材质', () => {
  for (const style of Object.keys(looks))
    for (const t of towns) {
      const b = t.buildings.find((b) => b.form === 'wind')
      for (let variant = 0; variant < 4; variant++) {
        const g = modelFor(t.id, { ...b, style, turn: variant, variant })
        assert.ok(hasMotion(g))
        const before = new T.Box3().setFromObject(g, true),
          count = vertices(g)
        prepareLighting(g)
        const joints = inspect(g)
        assert.ok(joints.length)
        const frame = new T.Box3().setFromObject(g, true)
        assert.ok(before.min.distanceTo(frame.min) + before.max.distanceTo(frame.max) < 1e-5)
        assert.equal(count, vertices(g))
        const centers = joints.map((j) => j.node.getWorldPosition(new T.Vector3()))
        poseMotion(joints, 3.2)
        illuminateBuilding(g, t.id, style, 'night')
        for (const [i, j] of joints.entries()) {
          assert.ok(j.node.getWorldPosition(new T.Vector3()).distanceTo(centers[i]) < 1e-8)
          for (const p of j.node.children) {
            assert.ok(p.material.isMaterial)
            assert.equal(p.geometry.attributes.color.count, p.geometry.attributes.position.count)
            if (p.material.emissiveMap) assert.ok(p.geometry.attributes.uv)
          }
        }
        assert.deepEqual(rigModel(g), [])
        dispose(g)
      }
    }
})
test('浑天仪的正反转与导出循环一致，暂停或反复跳转无累计漂移', () => {
  const t = towns.find((t) => t.id === 'sky')
  const g = modelFor(t.id, { ...t.buildings.find((b) => b.form === 'observatory'), style: 'storybook' })
  const joints = inspect(g)
  assert.ok(joints.some((j) => j.rpm < 0) && joints.some((j) => j.rpm > 0))
  const clip = motionClip(joints)
  const mixer = new T.AnimationMixer(g)
  mixer.clipAction(clip).play()
  for (const time of [0, 0.53, 5.347, 12, 19.999, 20, 20.01, 3600.7, 7.73]) {
    poseMotion(joints, time)
    const expected = joints.map((j) => j.node.quaternion.clone())
    mixer.setTime(time)
    for (const [i, j] of joints.entries()) assert.ok(j.node.quaternion.angleTo(expected[i]) < 0.001)
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(g)
  dispose(g)
})
test('纯静态或替换图纸没有虚构的机械动画，拒绝错误边界或重叠的运动范围', () => {
  const g = modelFor('river', {
    name: '测试',
    replace: true,
    parts: [['box', '#AABBCC', 0, 0, 0, 10, 20, 10]],
  })
  assert.equal(hasMotion(g), false)
  assert.equal(motionClip(rigModel(g)), null)
  const mesh = g.children[0]
  mesh.geometry = mesh.geometry.toNonIndexed()
  const sample = { start: 0, end: 12, pivot: [0, 0, 0], axis: [0, 0, 1], rpm: 6 }
  for (const invalid of [
    { ...sample, end: 14 },
    { ...sample, rpm: 4 },
    { ...sample, end: 96 },
    { ...sample, axis: [0, 0, 0] },
  ]) {
    mesh.geometry.userData.rotors = [invalid]
    assert.throws(() => rigModel(g), /转轴/)
  }
  mesh.geometry.userData.rotors = [sample, sample]
  assert.throws(() => rigModel(g), /转轴/)
  dispose(g)
})
