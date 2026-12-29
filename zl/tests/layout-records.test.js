import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import { layoutActions, replayLayout } from '../skill-engine/layout-run.js'
import { readLayoutRecord, revisitLayout, layoutHistory } from '../skill-engine/layout-records.js'

const site = { station: 5, wood: 8, stone: 16 }
const parts = firstTrial(site)
const raw = {
  version: 1,
  name: '  提前抽板 ',
  note: '保留通行',
  site,
  parts,
  leaky: false,
  a: ['tick'],
  b: ['boards>deck', 'tick', 'deck>boards'],
}
test('试摆本只保留原料、环境和完整操作，跨址重算两组，不采信存储的成绩', () => {
  const original = structuredClone(raw)
  const { record, source, target } = revisitLayout(
    { ...raw, site: { ...site, secrets: 1 }, parts: { ...parts, load: 500 }, peak: 0 },
    { ...site, station: 1 },
    { ...parts, inner: 4, outer: 2 },
    true,
  )
  assert.deepEqual(record, { ...raw, name: raw.name.trim() })
  assert.equal(source.b.inner - source.a.inner, 120)
  assert.ok(target.b.inner < target.a.inner)
  record.a.push('pier')
  assert.deepEqual(raw, original)
})
test('试摆本拒绝错序、截断和无效配置，禁止装拆反转，复验不透支中间库存', () => {
  for (const bad of [
    { version: 2 },
    { name: ' ' },
    { note: 'a'.repeat(121) },
    { leaky: 1 },
    { a: [], b: [] },
    { a: ['rise', 'tick'] },
    { b: ['tick', 'unknown'] },
    { b: Array(4097).fill('tick') },
    { site: { ...site, wood: 7 } },
  ])
    assert.throws(() => readLayoutRecord({ ...raw, ...bad }))
  const pier = { ...raw, b: ['pier', 'tick', 'pier'] }
  assert.throws(() => revisitLayout(pier, site, { ...parts, pier: true }, false), /装拆/)
  assert.throws(() => revisitLayout(pier, { ...site, stone: 6 }, parts, false), /第 1 步.*石料/)
  assert.throws(() => revisitLayout(raw, site, { ...parts, boards: 0 }, false), /第 1 步/)
})
test('长记录重建最近 60 步的滑块，撤回和另存仍保留完整起因', () => {
  const actions = [...raw.b, ...Array(120).fill('tick')]
  const history = layoutHistory(site, parts, false, actions)
  assert.equal(history.length, 61)
  for (const i of [0, 45, 60]) {
    const expected = actions.slice(0, actions.length - 60 + i)
    assert.deepEqual(layoutActions(history[i].log), expected)
    assert.deepEqual(history[i].run, replayLayout(site, parts, false, expected).run)
  }
  assert.throws(() => layoutHistory(site, parts, false, Array(4097).fill('tick')), /4096/)
})
