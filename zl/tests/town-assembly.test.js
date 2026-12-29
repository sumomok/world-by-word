import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { towns } from '../skill-engine/towns.js'
import { partNotes, readPlan, looks } from '../skill-engine/town-plan.js'
import { assemblyScan } from '../sandbox/town-clearance.js'

function scan(plan) {
  const before = structuredClone(plan)
  const report = []
  const town = towns.find((t) => t.id === plan.theme)
  const steps = [...assemblyScan(plan, report, town)]
  assert.deepEqual(plan, before)
  assert.equal(steps.length, 2 * report.reduce((n, b) => n + b.count, 0))
  for (const { building, count } of report) {
    const progress = steps.filter((s) => s.building === building)
    assert.deepEqual(
      progress.map((s) => s.part),
      Array.from({ length: 2 * count }, (_, i) => i + 1),
    )
    assert.ok(progress.every((s) => s.total === count * 2))
  }
  return report
}
const box = (x, y, z, w = 10, h = 10, d = 10, yaw = 0) => [
  'box',
  '#338899',
  x,
  y,
  z,
  w,
  h,
  d,
  'wood',
  yaw,
]
const layout = (parts, options = {}) =>
  readPlan({
    version: 1,
    theme: 'river',
    buildings: [{ id: 'river-house', x: 3, z: 3, replace: true, parts, ...options }],
  })

test('两块木件接在一起，落在拱洞内。测得各风格内壁的真实距离', () => {
  const plan = layout([
    ['arch', '#decaba', 0, 0, 0, 200, 200, 40, 'stone'],
    box(0, 60, 0, 30),
    box(0, 70, 0),
  ])
  assert.deepEqual(partNotes(plan), [])
  for (const [style, gap] of Object.entries({ storybook: 41, real: 43.6, tech: 48 })) {
    const [entry] = scan({ ...plan, style })
    assert.equal(entry.connected, 1)
    assert.equal(entry.groups.length, 1)
    const [group] = entry.groups
    assert.deepEqual(group.parts, [2, 3])
    assert.equal(group.from, 2)
    assert.equal(group.to, 1)
    assert.equal(group.gapCm, gap)
    const [a, b] = group.pointsCm
    assert.equal(Math.abs(a[0]), 15)
    assert.ok(Math.abs(Math.hypot(...a.map((x, k) => x - b[k])) - gap) < 0.02)
    assert.deepEqual(scan({ ...plan, style, buildings: [{ ...plan.buildings[0], turn: 1 }] }), [entry])
  }
})

test('斜梁接触、共面交叉和反向排列均沿构件传递，留缝时返回最近的接地端点', () => {
  const parts = [box(0, 20, 0, 80, 10, 8, -33), box(0, 10, 0, 80, 10, 8, 57), box(0, 0, 0)]
  assert.equal(scan(layout(parts))[0].connected, 3)
  parts[0][3]++
  const [gap] = scan(layout(parts))[0].groups
  assert.equal(gap.gapCm, 1)
  assert.equal(gap.to, 2)
  assert.equal(gap.from, 1)
  const [a, b] = gap.pointsCm
  assert.equal(a[1], 21)
  assert.equal(b[1], 20)
  assert.deepEqual([a[0], a[2]], [b[0], b[2]])
  const [diag, ground] = scan(layout([box(0, 0, 0, 10, 50), box(13, 30, 14), box(-80, 2, 0)]))[0].groups
  assert.equal(diag.gapCm, 5)
  assert.equal(diag.to, 1)
  assert.equal(ground.to, 'ground')
  assert.equal(ground.gapCm, 2)
  assert.equal(ground.pointsCm[1][1], 0)
})
test('加装件计入默认建筑的几何。跳过没有构件的楼，支持中途退出', () => {
  const input = layout([box(50, 410, 50)], { replace: false, variant: 2 })
  assert.throws(() => [...assemblyScan(input, [])], /建筑清单/)
  input.buildings.unshift({ id: 'river-house', x: 0, z: 0 })
  input.buildings.push({ ...input.buildings[1], x: 1, parts: [box(0, 0, 0, 10, 220)] })
  const plan = readPlan({ ...input, style: 'real' })
  const result = scan(plan)
  assert.deepEqual(
    result.map((b) => b.building),
    [2, 3],
  )
  assert.equal(result[0].groups[0].to, 'base')
  assert.ok(result[0].groups[0].gapCm > 0 && result[0].groups[0].gapCm < 410)
  assert.equal(result[1].connected, 1)
  const report = []
  const it = assemblyScan(
    plan,
    report,
    towns.find((t) => t.id === plan.theme),
  )
  assert.equal(it.next().value.building, 2)
  it.return()
  assert.equal(it.next().done, true)
  assert.deepEqual(report, [])
})
test('十三份参考图纸的初始姿态在三套造型下均与地面相连', () => {
  const dir = new URL('../skills/model-town/assets/', import.meta.url)
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const plan = readPlan(readFileSync(new URL(file, dir), 'utf8'))
    for (const style of Object.keys(looks)) {
      const entries = scan({ ...plan, style })
      assert.ok(entries.length)
      for (const entry of entries) {
        assert.deepEqual(entry.groups, [], file + ' ' + style)
        assert.equal(entry.count, entry.connected)
      }
    }
  }
})
