import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {
  readPlan,
  rotorReport,
  mergePlan,
  townPrompt,
  looks,
  partExample,
} from '../skill-engine/town-plan.js'
import { towns } from '../skill-engine/towns.js'
import { modelFor, placedModels } from '../sandbox/town-kit.js'
import { rigModel, hasMotion, motionClip, poseMotion } from '../sandbox/town-motion.js'

const parts = [
  ['box', '#945823', 0, 0, -4, 80, 200, 22, 'wood'],
  ['axle', '#704528', 0, 183, 9, 34, 34, 34, 'metal'],
  ['impeller', '#528164', 0, 88, 27, 224, 224, 28, 'metal'],
  ['box', '#fff691', 21, 196, 42, 8, 8, 3, 'glow'],
]
const joint = { axis: 'z', pivot: [0, 200, 28], rpm: 9, parts: [3, 4] }
const plan = (rotors = [joint], pieces = parts) => ({
  version: 1,
  theme: 'river',
  buildings: [{ id: 'river-yard', x: 3, z: 3, replace: true, parts: pieces, rotors }],
})

test('转轴使用 1 起始构件序号，校验和合并后不共享用户数组，建模指令可跨工具复用', () => {
  const original = plan()
  const parsed = readPlan(original)
  assert.deepEqual(original, parsed)
  const input = structuredClone(parsed)
  const merged = mergePlan({ ...input, buildings: [] }, input)
  input.buildings[0].rotors[0].parts.push(1)
  input.buildings[0].rotors[0].pivot[1] = 211
  assert.deepEqual(merged, parsed)
  const prompt = townPrompt(parsed, '新建风力水车')
  for (const k of ['rotors', 'pivot', 'rpm', 'axis', 'axle', 'rim', 'impeller'])
    assert.ok(prompt.includes(k))
  const [info] = rotorReport(parsed)
  assert.equal(info.radiusCm, 112)
  assert.equal(info.limitCm, 130)
  for (const k of ['axle', 'rim', 'impeller']) assert.equal(partExample(k)[0], k)
})

test('转轴拒绝代码、非整数、重复标记、运动越界、无效轴向或销轴位置', () => {
  for (const patch of [
    { axis: 'Z' },
    { axis: ['z'] },
    { axis: 'x()' },
    { axis: null },
    { script: 'alert()' },
    { pivot: [0, 200] },
    { pivot: [0, 200, 0, 0] },
    { pivot: [0, 199.9, 1] },
    { pivot: [0, 200, 131] },
    { parts: [] },
    { parts: [0] },
    { parts: [3, 3] },
    { parts: [3, 5] },
    { parts: ['4'] },
    { parts: '4' },
    ...[-63, 0, 61, 5, 4.5, null, '9', false, Infinity].map((rpm) => ({ rpm })),
  ])
    assert.throws(() => readPlan(plan([{ ...joint, ...patch }])), /转轴/)
  for (const rotors of [[], false, {}, null, '', Array(5).fill(joint), [joint, joint]])
    assert.throws(() => readPlan(plan(rotors)), /转轴/)
  const load = plan()
  delete load.buildings[0].parts
  delete load.buildings[0].replace
  assert.throws(() => readPlan(load), /转轴/)
  const at = (axis, pivot, row) =>
    readPlan(plan([{ axis, pivot, rpm: -60, parts: [2] }], [parts[0], row]))
  const ring = (yaw) => ['rim', '#654321', 0, 20, 0, 260, 260, 8, 'wood', yaw]
  const box = ['box', '#654321', 0, 20, 0, 260, 260, 8, 'wood']
  assert.ok(at('z', [0, 150, 0], ring(0)))
  assert.ok(at('x', [0, 150, 0], ring(-90)))
  assert.throws(() => at('z', [0, 150, 0], box), /构件 2 旋转时越界/)
  assert.throws(() => at('x', [0, 150, 0], [...box, 90]), /越界/)
  assert.throws(() => at('y', [0, 150, 0], box), /越界/)
  assert.throws(() => at('x', [0, 70, 0], ring(90)), /越界/)
  assert.throws(() => at('z', [1, 150, 0], ring(0)), /越界/)
  assert.ok(at('y', [0, 150, 0], ['box', '#338811', 0, 50, 0, 240, 10, 60, 'metal', 45]))
  assert.throws(
    () => at('y', [0, 150, 0], ['box', '#338811', 0, 50, 0, 250, 10, 80, 'metal', 45]),
    /越界/,
  )
})

function release(g) {
  g.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
}

test('三风格四朝向下多材质共轴，转速符号正确，运动不改变静止支架与世界轴心', () => {
  for (const style of Object.keys(looks))
    for (const turn of [0, 1, 2, 3]) {
      const data = readPlan(plan())
      data.buildings[0].turn = turn
      const [{ building }] = placedModels(towns[0], { ...data, style })
      const root = modelFor('river', building)
      assert.ok(hasMotion(root))
      const joints = rigModel(root)
      assert.equal(joints.length, 1)
      const [{ node }] = joints
      assert.equal(node.children.length, 2)
      assert.equal(new Set(node.children.map((m) => m.material)).size, 2)
      const fixed = root.children[0].children.find((o) => o.isMesh && o.name === 'wood')
      root.updateMatrixWorld(true)
      const matrix = fixed.matrixWorld.clone()
      const world = node.getWorldPosition(new T.Vector3())
      assert.ok(world.distanceTo(new T.Vector3(0, 2, 0.28).applyQuaternion(root.quaternion)) < 1e-6)
      poseMotion(joints, 5 / 3)
      root.updateMatrixWorld(true)
      assert.ok(node.getWorldPosition(new T.Vector3()).distanceTo(world) < 1e-6)
      assert.ok(
        new T.Vector3(1, 0, 0).applyQuaternion(node.quaternion).distanceTo(new T.Vector3(0, 1, 0)) <
          1e-6,
      )
      assert.ok(fixed.matrixWorld.equals(matrix))
      const clip = motionClip(joints)
      assert.equal(clip.tracks.length, 1)
      assert.equal(clip.duration, 20)
      poseMotion(joints, 20)
      assert.ok(Math.abs(node.quaternion.w) > 1 - 1e-8)
      release(root)
    }
})

test('向默认建筑加装自定义机构时保留原有机构，绑定无材质基本体也能播放', () => {
  const data = plan(
    [{ ...joint, rpm: -3, parts: [2] }],
    [parts[0], ['pillar', '#734612', 0, 186, 12, 22, 28, 16]],
  )
  const item = data.buildings[0]
  delete item.replace
  item.id = 'river-wind'
  for (const style of Object.keys(looks)) {
    const [{ building }] = placedModels(towns[0], { ...readPlan(data), style })
    const g = modelFor('river', building),
      original = modelFor('river', { ...building, rotors: undefined })
    const fixed = rigModel(original)
    assert.ok(fixed.length)
    const joints = rigModel(g)
    assert.equal(joints.length, fixed.length + 1)
    assert.equal(joints.at(-1).rpm, -3)
    release(g)
    release(original)
  }
})
