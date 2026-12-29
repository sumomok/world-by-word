import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { modelFor, placedModels } from '../sandbox/town-kit.js'
import { readPlan, examplePlan, mergePlan, townPrompt, arrangeLink } from '../skill-engine/town-plan.js'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import { townTurn } from '../ai/town.js'
import { townProvider, askCompatible } from '../ai/town-provider.js'
const starter = (t) => ({ version: 1, theme: t.id, buildings: t.starter })
const river = towns[0]
const empty = { ...starter(river), buildings: [] }
const example = examplePlan(river)
test('场景图纸交换，按位置覆盖且不能伪造收益、越权跨区或堆叠', () => {
  const source = starter(river)
  const snap = structuredClone(source)
  const fenced = '```json\n' + JSON.stringify(example) + '\n```'
  assert.deepEqual(readPlan(fenced), example)
  assert.equal(mergePlan(source, fenced).buildings.length, 13)
  assert.deepEqual(mergePlan(source, fenced, true), example)
  assert.deepEqual(source, snap)
  assert.throws(() => mergePlan(source, empty))
  assert.throws(() => mergePlan(source, starter(towns[1])))
  assert.throws(() => readPlan({ ...example, buildings: [...example.buildings, ...example.buildings] }))
  for (const extra of [
    { id: 'sky-tower' },
    { turn: 4 },
    { accent: 'url()' },
    { x: 9 },
    { variant: -1 },
    { replace: 1 },
    { base: { 宜居: 50 } },
    { script: 'bad' },
  ])
    assert.throws(() => readPlan({ ...example, buildings: [{ ...example.buildings[0], ...extra }] }))
})
test('自定义构件边界、数量、落地及完整地图上限', () => {
  const piece = ['box', '#abcdef', 0, 0, 0, 260, 450, 260]
  const make = (parts) => ({ ...example, buildings: [{ ...example.buildings[0], parts }] })
  assert.deepEqual(readPlan(make([piece])), make([piece]))
  for (const [i, v] of [
    [0, 'raw'],
    [1, 'blue'],
    [2, -1],
    [3, 1],
    [4, 0.2],
    [5, 0],
    [6, 451],
    [7, 261],
  ]) {
    const bad = [...piece]
    bad[i] = v
    assert.throws(() => readPlan(make([bad])))
  }
  assert.throws(() => readPlan(make(Array(49).fill(piece))))
  const many = Array.from({ length: 9 }, (_, n) => ({
    ...make(Array(48).fill(piece)).buildings[0],
    x: n % 7,
    z: Math.floor(n / 7),
  }))
  assert.throws(() => readPlan({ ...example, buildings: many }), /384/)
})
test('84 个联动可从空地图逐一试排，已有建筑不被覆盖，输入不变', () => {
  for (const t of towns) {
    for (const l of t.links)
      for (const prev of [[], t.starter]) {
        const plan = { ...starter(t), buildings: prev }
        const copy = structuredClone(plan)
        const next = arrangeLink(plan, l.name, { x: 0, z: 0 })
        assert.ok(evaluateTown(t, next.buildings).active.some((a) => a.link === l))
        assert.deepEqual(plan, copy)
        assert.deepEqual(next.buildings.slice(0, prev.length), prev)
        assert.deepEqual(arrangeLink(next, l.name), next)
      }
  }
  const full = {
    ...empty,
    buildings: Array.from({ length: 49 }, (_, i) => ({
      id: 'river-tower',
      x: i % 7,
      z: Math.floor(i / 7),
    })),
  }
  assert.throws(() => arrangeLink(full, river.links[0].name), /空地/)
})
test('验证四境建筑的网格边界、三维法线和可导入穹顶商街的联动', () => {
  for (const t of towns)
    for (const b of t.buildings)
      for (let variant = 0; variant < 4; variant++) {
        const g = modelFor(t.id, { ...b, variant, turn: variant, accent: '#ff00ff' })
        const { min, max } = new Box3().setFromObject(g)
        assert.ok(
          min.y >= -0.001 &&
            max.y < 4.501 &&
            min.x >= -1.301 &&
            min.z >= -1.301 &&
            max.x < 1.301 &&
            max.z < 1.301,
          b.name,
        )
        const mesh = g.children[0]
        const attr = mesh.geometry.attributes
        for (const name of ['position', 'normal', 'color'])
          assert.ok(attr[name].array.every(Number.isFinite))
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
  const patch = readPlan(
    readFileSync(new URL('../skills/model-town/assets/oasis.json', import.meta.url), 'utf8'),
  )
  const items = placedModels(towns[1], patch)
  assert.equal(modelFor('dune', items[0].building).children.length, 48)
  const next = mergePlan(starter(towns[1]), patch)
  assert.equal(next.buildings.length, 16)
  assert.equal(evaluateTown(towns[1], next.buildings).active.length, 11)
})
test('dsh、兼容接口与复制指令共用上下文，拒绝非法返回，不重试', async () => {
  const data = { goal: '双层亭', plan: empty, focus: { x: 3, z: 3 } }
  const expected = townPrompt(empty, data.goal, data.focus)
  let count = 0
  const ask = async (prompt) => {
    count++
    assert.equal(prompt, expected)
    return JSON.stringify(example)
  }
  assert.deepEqual(await townTurn(data, { ask }), example)
  assert.deepEqual(
    await townTurn({ ...data, provider: 'compatible' }, { compatible: ask, ask: () => assert.fail() }),
    example,
  )
  await assert.rejects(townTurn({ ...data, provider: 'wrong' }, { ask }), { status: 400 })
  await assert.rejects(townTurn({ ...data, goal: '' }, { ask }), { status: 400 })
  await assert.rejects(townTurn(data, { ask: async () => '{bad' }), { status: 422 })
  assert.equal(count, 2)
})
test('模型连接只用本机配置，拒绝重定向且隐藏凭据及响应错误', async () => {
  const env = {
    WBW_MODEL_URL: 'http://127.0.0.1:9876/v1/chat/completions',
    WBW_MODEL_NAME: 'test',
    WBW_MODEL_KEY: 'secret',
  }
  assert.deepEqual(townProvider(env), { model: 'test', host: '127.0.0.1:9876' })
  for (const url of [
    'http://example.com/v1',
    'https://key@example.com/',
    'file:///tmp/no',
    'https://example.com/?k=1',
  ])
    assert.equal(townProvider({ ...env, WBW_MODEL_URL: url }), null)
  const send = async (url, opts) => {
    assert.equal(url, env.WBW_MODEL_URL)
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.headers.authorization, 'Bearer secret')
    assert.equal(JSON.parse(opts.body).messages[0].content, 'goal')
    return Response.json({ choices: [{ message: { content: 'valid' } }] })
  }
  assert.equal(await askCompatible('goal', { env, send }), 'valid')
  await assert.rejects(
    askCompatible('goal', {
      env,
      send: async () => {
        throw Error('secret')
      },
    }),
    (e) => e.status === 502 && !e.message.includes('secret'),
  )
})
