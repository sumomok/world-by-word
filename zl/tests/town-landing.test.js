import { test } from 'node:test'
import assert from 'node:assert/strict'
import { towns } from '../skill-engine/towns.js'
import { readPlan, looks } from '../skill-engine/town-plan.js'
import { assemblyScan, landedBuilding } from '../sandbox/town-clearance.js'
import { revisions } from '../sandbox/town-revision.js'

const river = towns.find((t) => t.id === 'river')
const box = (x, y, z, w = 10, h = 10, d = 10) => ['box', '#865432', x, y, z, w, h, d, 'wood']
const layout = (parts, style = 'real', extra = {}) =>
  readPlan({
    version: 1,
    theme: 'river',
    style,
    buildings: [{ id: 'river-house', x: 1, z: 2, replace: true, parts, ...extra }],
  })
function report(plan) {
  const before = structuredClone(plan)
  const out = []
  for (const _ of assemblyScan(plan, out, river, { drops: true })) {
  }
  assert.deepEqual(plan, before)
  return out[0]
}

for (const style of Object.keys(looks)) {
  test(style + ' · 拱孔内的相连两件落地，孔边的支承不误挡，整栋转向不影响局部姿态', () => {
    const arch = ['arch', '#DECABA', 0, 0, 0, 200, 200, 40, 'stone']
    for (let turn = 0; turn < 4; turn++) {
      const plan = layout([arch, box(0, 60, 0, 30), box(0, 70, 0)], style, { turn })
      const [g] = report(plan).groups
      assert.deepEqual(g.parts, [2, 3])
      assert.equal(g.drop.cm, 60)
      assert.equal(g.drop.to, 'ground')
      const next = landedBuilding(plan, 0, g, river)
      assert.deepEqual(
        next.parts.map((p) => p[3]),
        [0, 0, 10],
      )
      assert.equal(next.turn, turn)
      const editor = revisions(plan, readPlan)
      editor.select(0, g.drop.from - 1)
      editor.revise({ kind: 'land', building: next })
      assert.equal(report(editor.current.plan).connected, 3)
      editor.undo()
      assert.equal(editor.current.plan, plan)
      editor.redo()
      assert.equal(report(editor.current.plan).connected, 3)
    }
  })

  test(style + ' · 连续下移不会穿过一厘米薄板，接触后保留形状、漆色、角度与其余坐标', () => {
    const stack = [box(-80, 0, 0, 20, 75, 20), box(0, 75, 0, 180, 1, 100), [...box(22, 385, 11, 24), 37]]
    const plan = layout(stack, style)
    const [issue] = report(plan).groups
    assert.deepEqual(issue.drop, { cm: 309, from: 3, to: 2 })
    const landed = landedBuilding(plan, 0, issue, river)
    assert.deepEqual(landed.parts[2], [...box(22, 76, 11, 24), 37])
    assert.equal(landed.parts[1], plan.buildings[0].parts[1])
    assert.equal(plan.buildings[0].parts[2][3], 385)
  })
}
test('落在斜面中途无法用整厘米表示时拒绝舍入，不跨过悬空的下层', () => {
  const roof = ['gable', '#555555', 0, 0, 0, 100, 71, 104, 'tile']
  const plan = layout([roof, box(0, 210, 29)])
  const [issue] = report(plan).groups
  assert.match(issue.drop.reason, /整厘米/)
  assert.throws(() => landedBuilding(plan, 0, issue, river), /整厘米/)
  const pair = layout([box(-85, 0, 0), box(0, 102, 0), box(0, 50, 0)])
  const [above, below] = report(pair).groups
  assert.match(above.drop.reason, /下层/)
  const lower = landedBuilding(pair, 0, below, river)
  const [top] = report({ ...pair, buildings: [lower] }).groups
  assert.equal(top.drop.cm, 92)
})
test('有转轴的自建和默认建筑保持原装配，允许继续查看最近接触面', () => {
  const rotor = { axis: 'y', pivot: [0, 50, 0], rpm: -6, parts: [2] }
  const original = layout([box(-55, 0, 0), box(0, 55, 0)], 'tech', { rotors: [rotor] })
  const addon = layout([box(0, 401, 0)], 'real', { id: 'river-mill', replace: false })
  for (const input of [original, addon]) {
    const [g] = report(input).groups
    assert.ok(g.gapCm > 0)
    assert.match(g.drop.reason, /运动/)
    assert.throws(() => landedBuilding(input, 0, g, river), /运动/)
  }
})
test('不同高低的支脚优先停在最先接触的那一件，其他构件保持相对高度', () => {
  const parts = [box(35, 0, 0, 10, 60), box(-35, 80, 0, 10, 20), box(0, 100, 0, 100), box(35, 90, 0)]
  const plan = layout(parts, 'storybook')
  const [issue] = report(plan).groups
  assert.deepEqual(issue.drop, { cm: 30, from: 4, to: 1 })
  const moved = landedBuilding(plan, 0, issue, river)
  assert.deepEqual(
    moved.parts.map((r) => r[3]),
    [0, 50, 70, 60],
  )
  assert.equal(report({ ...plan, buildings: [moved] }).connected, 4)
})
