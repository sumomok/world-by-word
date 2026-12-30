import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { landmark } from '../sandbox/pass-landmarks.js'
import { lightTerrain } from '../sandbox/town-lighting.js'

const bounds = {
  gate: [8, 6, 3.6],
  watergate: [10, 5.5, 3.5],
  tower: [3.5, 5, 3.5],
  bridge: [7, 1.4, 1.55],
  manor: [13, 6, 9],
  pagoda: [4, 11, 4],
}

test('陈塘关六种地标可按占地中心实例化，分批共享材质并随场景亮灯', () => {
  for (const [type, extent] of Object.entries(bounds)) {
    const model = landmark(type)
    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3()).toArray()
    const center = box.getCenter(new THREE.Vector3())
    assert.ok(Math.abs(box.min.y) < 1e-5, type)
    assert.ok(Math.hypot(center.x, center.z) < 0.01, type)
    for (const [i, target] of extent.entries()) assert.ok(Math.abs(size[i] - target) < 0.09, type)
    assert.ok(model.children.length <= 3)
    for (const child of model.children) {
      assert.ok(child.isMesh && child.material.vertexColors)
      assert.ok(child.matrixWorld.equals(new THREE.Matrix4()))
      const { position, normal, uv, color } = child.geometry.attributes
      assert.ok(position.count > 0 && position.count % 3 === 0)
      for (const attribute of [normal, uv, color]) assert.equal(attribute.count, position.count)
      const v = new THREE.Vector3()
      for (let i = 0; i < normal.count; i += 3)
        assert.ok(v.fromBufferAttribute(normal, i).lengthSq() > 0.99, type)
    }
    const glass = model.getObjectByName('window').material
    const day = glass.emissive.clone()
    lightTerrain(model, 'night')
    assert.equal(glass.emissive.getHex(), 0xffaf5a)
    lightTerrain(model, 'day')
    assert.ok(day.equals(glass.emissive))
  }
  assert.throws(() => landmark('fort'), RangeError)
})

test('关门可穿行，水关与石桥底部真实贯通，桥面沿 X 连续落到两岸', () => {
  const gate = landmark('gate'),
    pier = landmark('watergate'),
    bridge = landmark('bridge')
  const forward = new THREE.Vector3(0, 0, -1)
  const through = (model, x, y) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 4), forward)
    return ray.intersectObject(model).length === 0
  }
  assert.ok(through(gate, 0, 2.04))
  assert.ok(!through(gate, 0, 2.15))
  for (const s of [-1, 1]) {
    assert.ok(through(gate, s * 1.12, 1.04))
    assert.ok(!through(gate, s * 1.45, 0.53))
    for (const x of [0, 1.3, 2.5]) for (const y of [0.04, 1, 2.145]) assert.ok(through(pier, s * x, y))
    assert.ok(!through(pier, s * 2.9, 1))
    assert.ok(through(bridge, 1.88 * s, 0.26))
    assert.ok(!through(bridge, 2.77 * s, 0.19))
  }
  const ray = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  for (const stretch of [0.72, 1, 1.5]) {
    bridge.scale.x = stretch
    bridge.updateMatrixWorld()
    let prev = 0
    for (let i = 0; i < 35; i++) {
      const x = 3.49 - i * 0.1
      ray.set(new THREE.Vector3(stretch * x, 2, 0), down)
      const [{ point }] = ray.intersectObject(bridge)
      assert.ok(point.y > prev && point.y - prev < 0.075)
      prev = point.y
    }
    assert.ok(prev > 0.99)
  }
})
