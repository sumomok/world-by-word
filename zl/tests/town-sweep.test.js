import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import { readPlan, mergePlan, partNotes, looks } from '../skill-engine/town-plan.js'
import { modelFor, placedModels } from '../sandbox/town-kit.js'
import { motionSweep } from '../sandbox/town-clearance.js'
import { poseMotion, rigModel } from '../sandbox/town-motion.js'
import { Box3 } from 'three'

const sweep = (plan) => {
  const report = []
  const progress = [...motionSweep(plan, report)]
  assert.equal(progress.length, 127)
  assert.equal(progress.at(-1).sample, 127)
  return report
}

test('四个地方机构可独立联动、无原有建筑被替换。三套风格扫掠只发现桨板入水', () => {
  for (const town of towns) {
    const plan = readPlan(
      readFileSync(
        new URL('../skills/model-town/assets/motion-' + town.id + '.json', import.meta.url),
        'utf8',
      ),
      town.id,
    )
    assert.equal(plan.buildings.length, 3)
    assert.ok(evaluateTown(town, plan.buildings).active.length)
    assert.equal(
      mergePlan({ version: 1, theme: town.id, buildings: town.starter }, plan).buildings.length,
      town.starter.length + 3,
    )
    const hero = plan.buildings[0]
    assert.equal(hero.parts.length, 48)
    assert.ok(hero.replace)
    assert.deepEqual(partNotes(plan), [])
    for (const style of Object.keys(looks)) {
      const input = { ...plan, style },
        before = structuredClone(input)
      const result = sweep(input)
      assert.deepEqual(input, before)
      if (town.id === 'river') {
        assert.equal(result.length, 8)
        assert.ok(result.every((r) => r.type === 'water' && r.hits > 0 && r.hits < 127))
      } else assert.deepEqual(result, [])
      const [{ building }] = placedModels(town, input)
      const model = modelFor(town.id, building)
      const joints = rigModel(model)
      assert.equal(joints.length, hero.rotors.length)
      for (let step = 0; step <= 13; step++) {
        poseMotion(joints, (step * 20) / 13)
        const bounds = new Box3().setFromObject(model, true)
        for (const k of ['x', 'z']) {
          assert.ok(bounds.min[k] >= -1.300001)
          assert.ok(bounds.max[k] <= 1.300001)
        }
        assert.ok(bounds.min.y >= -1e-6 && bounds.max.y <= 4.500001)
      }
      model.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
    }
  }
})

test('初始姿势无接触仍能在运动中发现相交。共面、同轴整体与完全分离不误报', () => {
  const fixture = (blocker, same = false) => {
    const parts = [
      ['box', '#334455', 0, 0, -80, 100, 6, 70],
      ['box', '#ee6611', 0, 173, 12, 198, 10, 17],
      blocker,
    ]
    return readPlan({
      version: 1,
      theme: 'river',
      buildings: [
        {
          id: 'river-yard',
          x: 1,
          z: 1,
          parts,
          replace: true,
          rotors: [{ axis: 'z', pivot: [0, 178, 12], rpm: 60, parts: same ? [2, 3] : [2] }],
        },
      ],
    })
  }
  const box = ['box', '#883355', 16, 249, 14, 19, 29, 21]
  const [row] = sweep(fixture(box))
  assert.deepEqual(row.parts, [2, 3])
  assert.ok(row.firstSeconds > 0 && row.hits < 127 && row.type === 'intermittent')
  assert.deepEqual(sweep(fixture(box, true)), [])
  assert.deepEqual(sweep(fixture(['box', '#883355', 16, 249, -7, 19, 29, 21])), [])
  assert.deepEqual(sweep(fixture(['box', '#883355', 16, 249, 48, 19, 29, 21])), [])
})
