import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate, validateStation, passage, dismantle } from '../skill-engine/engine.js'
import { applyAction, simulate, decodePlan } from '../skill-engine/planner.js'
import { readWorld } from '../skill-engine/checkpoints.js'
import { draw, estimate, commissionPier } from '../skill-engine/blueprints.js'
import { sweepPier } from '../skill-engine/pier-trial.js'
import { stations } from '../skill-engine/river.js'
import { contextOf } from '../ai/agent.js'

const unbuilt = relocate(initial(), 0)
const request = { kg: 600, pierAt: 2, raised: true, beam: false }
const play = (w, steps) => steps.reduce((state, step) => applyAction(state, step).world, w)
test('偏心墩现场试行与正式工程、存档、拆除一致', () => {
  for (const { station } of stations) {
    const world = relocate({ ...initial(), salvage: 16, forest: 16 }, station)
    for (const beam of [false, true]) {
      const input = { ...request, kg: 80, beam }
      const sample = sweepPier({ station, wood: 16, stone: 16 }, input)
      for (const position of sample.options) {
        const info = commissionPier(world, { ...input, pierAt: position.left })
        const done = play(world, info.steps)
        assert.deepEqual(done, info.world)
        assert.equal(done.bridge.plan.components.pierAt, position.left)
        assert.equal(done.bridge.plan.load, position.result.load)
        assert.equal(done.bridge.plan.channel, position.result.channel)
        assert.equal(passage(done, 'boat').ok, true)
        assert.deepEqual(readWorld(done), done)
        assert.equal(dismantle(done, 'bridge').salvage, world.salvage)
      }
    }
  }
})
test('移墩图纸可以复建，未验收不能保存，错误墩位和伪造承重无法通过', () => {
  const info = commissionPier(unbuilt, request)
  const done = info.world
  const sheet = draw(done, 'bridge', '右孔通航')
  assert.equal(sheet.components.pierAt, 2)
  assert.deepEqual(estimate(unbuilt, sheet, true).world, done)
  for (const pierAt of [0, 6, -1, 1.5, null, '2']) {
    const broken = structuredClone(done)
    broken.bridge.plan.components.pierAt = pierAt
    assert.throws(() => validateStation(broken))
  }
  const forged = structuredClone(done)
  forged.bridge.plan.components.pierAt = 3
  assert.throws(() => validateStation(forged))
  assert.throws(() =>
    decodePlan(
      JSON.stringify({
        summary: '外部',
        actions: [{ id: 'build-bridge', kind: 'bridge', options: { components: sheet.components } }],
      }),
    ),
  )
  for (let i = 4; i < info.steps.length; i++) {
    const start = play(unbuilt, info.steps.slice(0, i))
    assert.throws(() => draw(start, 'bridge', '未验收'))
    const context = contextOf({ world: start, goal: '继续', kind: 'bridge' })
    const result = simulate(
      start,
      { summary: '续建', actions: [{ id: 'build-bridge', kind: 'bridge' }] },
      context,
    )
    assert.deepEqual(result.world, done)
  }
})

test('换址保留近岸距离，正中墩按新跨度调整，图纸与改搭试验采用相同位置', async () => {
  const { fitDrawing } = await import('../skill-engine/drawing-fit.js')
  const { commission } = await import('../skill-engine/blueprints.js')
  for (const [pierAt, expected] of [
    [1, 1],
    [2, 2],
    [3, 4],
    [4, 6],
    [5, 7],
  ]) {
    const done = commissionPier(unbuilt, { ...request, kg: 80, pierAt }).world
    const sheet = draw(done, 'bridge', '原墩位')
    const w = initial()
    const rebuild = estimate(w, sheet, true)
    assert.equal(rebuild.recipe.components.pierAt, expected)
    assert.equal(rebuild.world.bridge.plan.components.pierAt, expected)
    const sample = fitDrawing(w, sheet).rows[5].variants[0]
    assert.equal(sample.parts.pierAt, expected)
    assert.deepEqual(commission(w, sample.parts, true).world, rebuild.world)
    assert.equal(sheet.components.pierAt, pierAt)
  }
  const vehicle = draw(
    commissionPier(unbuilt, { ...request, beam: true, kg: 1200 }).world,
    'bridge',
    '重车',
  )
  assert.match(estimate(initial(), vehicle).reason, /货车承重/)
  const shifted = draw(
    commissionPier(relocate(initial(), 5), { ...request, kg: 480, pierAt: 3 }).world,
    'bridge',
    '高桥',
  )
  assert.match(estimate(unbuilt, shifted).reason, /通船/)
})
test('拒绝缺料、试载超重和禁用部件，改动和重算不得带入伪造参数', () => {
  const original = structuredClone(unbuilt)
  assert.throws(() => commissionPier(unbuilt, { ...request, pierAt: '2' }), /墩位/)
  assert.throws(() => commissionPier({ ...unbuilt, salvage: 5 }, request), /木板/)
  assert.match(commissionPier(unbuilt, { ...request, kg: 601, load: 999 }).reason, /超载/)
  assert.match(commissionPier(unbuilt, request, { noPier: true }).reason, /不设墩/)
  assert.match(commissionPier(unbuilt, { ...request, pierAt: 3 }, { boat: true }).reason, /通船条件/)
  assert.equal(commissionPier(unbuilt, { ...request, pierAt: 3 }).world.bridge.plan.boat, false)
  assert.deepEqual(unbuilt, original)
  const step = commissionPier(unbuilt, request).steps[0]
  for (const at of [0, '1', null, 1.5, 6]) {
    const tampered = structuredClone(step)
    tampered.options.components.pierAt = at
    assert.throws(() => applyAction(unbuilt, tampered))
  }
})
test('实桥三维墩帽及航线与验收记录一致', async () => {
  const { mockup } = await import('../sandbox/mockup.js')
  for (const at of [2, 4]) {
    const { bridge } = commissionPier(unbuilt, { ...request, pierAt: at }).world
    const boxes = []
    const geometry = mockup(
      { ...bridge.plan.components, deck: bridge.width },
      { ...bridge.plan, width: bridge.width },
      (color, x) => {
        if (color === '#747e73') boxes.push(x)
      },
      false,
    )
    assert.equal(boxes.at(-1), at - 3)
    assert.equal(geometry.lane, at === 2 ? 1.25 : -1.25)
  }
})
