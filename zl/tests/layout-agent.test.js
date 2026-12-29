import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { firstTrial } from '../skill-engine/workbench.js'
import { layoutRequest, layoutContext } from '../skill-engine/layout-advice.js'
import { layoutTurn } from '../ai/layout.js'
import { createServer } from '../server.js'

const site = { station: 5, wood: 8, stone: 16 },
  parts = firstTrial(site)
const ticks = Array(3).fill('tick'),
  fall = Array(3).fill('fall'),
  move = Array(4).fill('boards>deck')
const raw = {
  version: 1,
  name: '私密名称',
  note: '私密笔记',
  site,
  parts,
  leaky: false,
  a: [...move, 'rise', ...ticks, ...fall, ...ticks],
  b: ['deck>boards', 'rise', ...ticks, ...fall, 'boards>deck', ...move, ...ticks],
}
const settings = { goal: 'peak', weather: 'recorded', metric: 'walking', limit: 4 }
const input = layoutRequest(raw, { ...site, note: '私密' }, parts, false, settings, '想多走一秒')
const choice = { index: 1, reason: '选峰值 1240 升，通行 5 秒。' }
test('本机重算同场候选，模型只接收匿名结果，不能从请求伪造成绩或附带笔记', async () => {
  assert.doesNotMatch(JSON.stringify(input), /私密/)
  const data = structuredClone(input)
  data.plans = [{ index: 0, peak: 0, name: '私密' }]
  data.site.note = '私密'
  data.sample.name = '私密'
  data.sample.parts.note = '私密'
  const value = await layoutTurn(data, {
    ask: async (prompt) => {
      assert.doesNotMatch(prompt, /私密|boards>|deck>|sample/)
      const context = JSON.parse(prompt.split('\n').at(-1))
      assert.deepEqual(
        context.plans.map((p) => [p.index, p.peak, p.walking]),
        [
          [0, 1120, 4],
          [1, 1240, 5],
        ],
      )
      assert.equal(context.control.peak, 1360)
      assert.equal(context.preference, '想多走一秒')
      return JSON.stringify(choice)
    },
  })
  assert.deepEqual(value, choice)
})
test('无选择余地、条件非法、复验反转、记录过长和水量越界均不调用 DSH', async () => {
  let calls = 0
  for (const patch of [
    { limit: 5 },
    { limit: 6 },
    { limit: -1 },
    { limit: '4' },
    { goal: 'none' },
    { metric: 'peak' },
    { weather: undefined },
    { preference: ' ' },
    { preference: '长'.repeat(241) },
    { parts: { ...parts, inner: 5, outer: 5 }, leaky: true },
    { parts: { ...parts, outer: 6 } },
    { sample: { ...input.sample, a: [...raw.a, 'tick'] } },
    { sample: { ...input.sample, b: Array(257).fill('tick') } },
  ]) {
    await assert.rejects(
      layoutTurn(
        { ...input, ...patch },
        {
          ask: async () => {
            calls++
          },
        },
      ),
      { status: 400 },
    )
  }
  assert.equal(calls, 0)
  assert.equal(layoutContext({ ...input, leaky: true }).plans[0].peak, 1128)
})
test('只允许现有候选编号或澄清，拒绝代码或动作字段，取消后丢弃延迟回复', async () => {
  const abstain = { ...choice, index: null }
  assert.deepEqual(await layoutTurn(input, { ask: async () => JSON.stringify(abstain) }), abstain)
  for (const bad of [
    { ...choice, index: 2 },
    { ...choice, index: -1 },
    { ...choice, index: '1' },
    { ...choice, actions: ['tick'] },
    { ...choice, reason: '' },
    null,
  ]) {
    await assert.rejects(layoutTurn(input, { ask: async () => JSON.stringify(bad) }), { status: 422 })
  }
  const c = new AbortController()
  await assert.rejects(
    layoutTurn(input, {
      signal: c.signal,
      ask: async () => {
        c.abort()
        return JSON.stringify(choice)
      },
    }),
    { name: 'AbortError' },
  )
})
test('试摆顾问使用本机同源接口，拒绝跨来源请求', async (t) => {
  const server = createServer({ ask: async () => JSON.stringify(choice) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const post = (origin) =>
    fetch(url + '/api/layout', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-wbw': 'valley' },
      body: JSON.stringify(input),
    })
  assert.equal((await post('http://example.invalid')).status, 403)
  assert.deepEqual(await (await post(url)).json(), choice)
})
