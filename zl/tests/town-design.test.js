import test from 'node:test'
import assert from 'node:assert/strict'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import { designDefaults } from '../skill-engine/town-design.js'
import {
  looks,
  readDraft,
  readPlan,
  mergePlan,
  townPrompt,
  partNotes,
} from '../skill-engine/town-plan.js'
import { assemblyScan } from '../sandbox/town-clearance.js'
import { townTurn } from '../ai/town.js'

const input = (theme, design) => ({
  version: 1,
  theme,
  buildings: [{ id: theme + '-house', x: 3, z: 3, turn: 1, design }],
})
test('多层建筑简写按当地样式展开，原稿可继续编辑，保存时只保留独立构件', () => {
  for (const town of towns) {
    const brief = input(town.id, {})
    const { plan, source } = readDraft('```json\n' + JSON.stringify(brief) + '\n```', town.id)
    assert.deepEqual(source, brief)
    assert.deepEqual(plan, readPlan(input(town.id, designDefaults(town.id))))
    assert.deepEqual(plan, readPlan(JSON.stringify(plan)))
    assert.deepEqual(plan, mergePlan({ version: 1, theme: town.id, buildings: [] }, brief))
    const [b] = plan.buildings
    assert.ok(b.replace)
    assert.equal(b.turn, 1)
    assert.equal(b.design, undefined)
    assert.ok(b.parts.some((p) => p[0] === designDefaults(town.id).roof))
    source.buildings[0].design.floors = 3
    assert.notDeepEqual(readPlan(source), plan)
    assert.deepEqual(plan, readPlan(brief))
    assert.deepEqual(
      evaluateTown(town, plan.buildings),
      evaluateTown(town, [{ id: b.id, x: 3, z: 3, turn: 1 }]),
    )
  }
})
test('四境每种层数、门面、窗式与屋顶在奇偶和极限尺寸下均入界，三层挑廊有正确标高', () => {
  let count = 0
  for (const { id } of towns)
    for (const floors of [1, 2, 3])
      for (const front of ['awning', 'arcade', 'truss'])
        for (const roof of ['tiledHip', 'tiledGable', 'ribDome', 'terrace'])
          for (const windows of ['bayWindow', 'lattice', 'shutter'])
            for (const [width, depth] of [
              [160, 116],
              [171, 125],
              [208, 160],
            ]) {
              const p = readPlan(input(id, { floors, front, roof, windows, width, depth }))
              const parts = p.buildings[0].parts
              assert.ok(parts.length <= 48)
              assert.equal(parts.filter((r) => r[0] === 'door').length, floors)
              assert.equal(parts.filter((r) => r[0] === 'balcony').length, floors - 1)
              const head = parts.filter((r) => r[0] === 'door').slice(1)
              for (const [i, b] of parts.filter((r) => r[0] === 'balcony').entries())
                assert.ok(Math.abs(b[3] + b[6] * 0.349 - head[i][3]) < 1)
              assert.ok(parts.some((r) => r[0] === front))
              assert.ok(parts.some((r) => r[0] === (roof === 'terrace' ? 'tank' : roof)))
              assert.equal(parts.filter((r) => r[8] === 'glow').length, 2)
              assert.deepEqual(partNotes(p), [])
              count++
            }
  assert.equal(count, 1296)
})
test('三种风格的单层灯座、多层平台、奇数墙厚及顶层设备能沿实际表面连到地面', () => {
  for (const town of towns)
    for (const style of Object.keys(looks))
      for (const design of [
        { floors: 1, width: 171, depth: 127 },
        { floors: 3, front: 'truss', windows: 'lattice', roof: 'terrace', width: 203, depth: 159 },
      ]) {
        const plan = readPlan({ ...input(town.id, design), style })
        const report = []
        for (const _ of assemblyScan(plan, report, town)) {
        }
        assert.deepEqual(report[0].groups, [])
      }
})
test('无效参数和混写不会被静默接受，八栋满预算后不能再多放一件', () => {
  for (const design of [
    null,
    1,
    'hi',
    [],
    { width: 159 },
    { width: 209 },
    { width: '184' },
    { depth: 115 },
    { depth: 161 },
    { floors: 1.5 },
    { floors: 4 },
    { floors: 0 },
    { front: 'garden' },
    { roof: 'hip' },
    { windows: 'glass' },
    { trim: '#fed' },
    { wall: 'red' },
    { roofColor: 123456 },
    { path: 'x' },
    JSON.parse('{"__proto__":{}}'),
  ]) {
    assert.throws(() => readPlan(input('snow', design)), /建筑 1/)
  }
  for (const extra of [
    { parts: [] },
    { replace: true },
    { variant: 0 },
    { rotors: [] },
    { accent: '#ff0000' },
  ]) {
    const p = input('river', {})
    Object.assign(p.buildings[0], extra)
    assert.throws(() => readPlan(p), /design/)
  }
  const full = input('river', { floors: 3, front: 'truss', windows: 'lattice', roof: 'terrace' })
  const [b] = full.buildings
  full.buildings = Array.from({ length: 8 }, (_, i) => ({ ...b, x: i % 7, z: Math.floor(i / 7) }))
  assert.equal(
    readPlan(full).buildings.reduce((n, b) => n + b.parts.length, 0),
    384,
  )
  full.buildings.push({ id: b.id, x: 2, z: 2, parts: [['box', '#ff1155', 0, 0, 0, 25, 20, 10]] })
  assert.throws(() => readPlan(full), /384/)
})
test('dsh 和兼容接口共用参数提示，拒绝越界和风格偷换，返回简写以便继续编辑', async () => {
  const plan = { version: 1, theme: 'sky', style: 'tech', buildings: [] }
  const goal = '青瓦飞檐三层客栈'
  const answer = input('sky', { floors: 3, roofColor: '#295E66', width: 179 })
  answer.buildings.push({ id: 'sky-tower', x: 4, z: 3 })
  const prompt = townPrompt(plan, goal)
  assert.ok(prompt.includes('design') && prompt.includes('roofColor') && prompt.includes('sky-house'))
  for (const provider of ['dsh', 'compatible']) {
    let calls = 0
    const send = async (text) => {
      assert.equal(text, prompt)
      calls++
      return '```json\n' + JSON.stringify(answer) + '\n```'
    }
    const result = await townTurn({ plan, goal, provider }, { ask: send, compatible: send })
    assert.equal(calls, 1)
    assert.deepEqual(result, answer)
    const saved = mergePlan(plan, result)
    assert.equal(saved.style, 'tech')
    assert.ok(saved.buildings[0].parts.some((p) => p[1] === '#295E66'))
    assert.equal(saved.buildings[1].id, 'sky-tower')
  }
  for (const bad of [{ ...answer, style: 'real' }, input('sky', { depth: 400 })]) {
    await assert.rejects(
      () => townTurn({ plan, goal }, { ask: async () => JSON.stringify(bad) }),
      /校验/,
    )
  }
})
