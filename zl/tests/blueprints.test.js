import assert from 'node:assert/strict'
import test from 'node:test'
import { initial, dismantle, relocate, toggle } from '../skill-engine/engine.js'
import { simulate, applyAction } from '../skill-engine/planner.js'
import { readDrawing, draw, describe, estimate } from '../skill-engine/blueprints.js'

const build = (kind, id, options = {}) =>
  simulate(initial(), { summary: '样板', actions: [{ kind, id, options }] }).world
const sample = build('bridge', 'build-bridge', { boat: true, cart: true })
const sheet = draw(sample, 'bridge', '两岸通行')
test('图纸只来自已验收工程，名称去空白且不保存操作、库存和模型文本', () => {
  assert.throws(() => draw(initial(), 'bridge', '空地'), /验收/)
  assert.deepEqual(
    readDrawing({ ...sheet, name: ' 两岸通行 ', stock: 99, command: 'run', actions: ['test-boat'] }),
    sheet,
  )
  for (const bad of [
    { name: '' },
    { name: '\n' },
    { name: 'a'.repeat(33) },
    { kind: 'house' },
    { cart: 1 },
    { station: 999 },
    { version: 2 },
  ]) {
    assert.throws(() => readDrawing({ ...sheet, ...bad }))
  }
  assert.equal(describe(sheet).recipe.wood, 14)
})
test('复建预演在新址按跨度重算并保留车船需求，原世界不变', () => {
  const before = relocate(dismantle(sample, 'bridge'), 0)
  const out = estimate(before, sheet)
  assert.equal(out.extra, -2)
  assert.equal(out.recipe.wood, 12)
  assert.equal(out.world.salvage, 2)
  assert.equal(out.world.bridge.plan.cart, true)
  assert.equal(out.world.bridge.plan.boat, true)
  assert.equal(before.bridge.plan, null)
  assert.equal(before.salvage, 14)
  assert.deepEqual(
    out.steps.reduce((w, s) => applyAction(w, s).world, before),
    out.world,
  )
})
test('预演报告旧木和石料缺口，已有的工程不可被静默替换', () => {
  const missing = estimate({ ...initial(), stone: 2 }, sheet, true)
  assert.equal(missing.shortage, 6)
  assert.equal(missing.stoneShort, 6)
  assert.equal(missing.steps, undefined)
  assert.match(estimate(sample, sheet).reason, /已有/)
  assert.match(estimate(build('bridge', 'place-material'), sheet).reason, /不符/)
})
test('续建扣除在途和已到场的材料，保护工地原有护林约定', () => {
  const reserved = build('bridge', 'gather-material', { protect: true })
  assert.equal(estimate(reserved, sheet).shortage, 6)
  for (const id of ['gather-material', 'transport-material']) {
    const draft = build('bridge', id)
    const out = estimate(draft, sheet)
    assert.equal(out.cut, 6)
    assert.equal(out.world.forest, 18)
    assert.equal(out.world.bridge.verified, true)
  }
})
test('水门图纸不继承开闭状态，重建重新扣料并验收', () => {
  const gate = toggle(build('gate', 'build-water-gate'))
  const stored = draw(gate, 'gate', '水门')
  const out = estimate(initial(), stored)
  assert.equal(out.world.opened, false)
  assert.equal(out.world.stone, 10)
  assert.equal(out.world.gate.verified, true)
  assert.throws(() => readDrawing({ ...stored, boat: true }))
})
