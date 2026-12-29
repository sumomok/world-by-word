import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { experimentTurn } from '../ai/experiment.js'
import { createServer } from '../server.js'
import { learn } from '../skill-engine/lessons.js'
import { firstTrial } from '../skill-engine/workbench.js'

const site = { station: 5, wood: 8, stone: 16 }
const current = firstTrial(site)
const deck = { ...current, deck: 8, boards: 0 }
const records = [
  learn(site, current, deck, '私密名字'),
  learn(site, deck, { ...deck, raised: true }, '垫高'),
]
const payload = { site, current, goal: '先搭桥再垫高', required: ['boat'], records }
const answer = { targets: ['boat'], route: [0, 1] }
test('实验助手只看必要字段，一次推理，顺序复验两项匿名技能', async () => {
  let calls = 0
  const out = await experimentTurn(
    { ...payload, current: { ...current, extra: '私密字段' } },
    {
      ask: async (prompt) => {
        calls++
        assert.doesNotMatch(prompt, /私密/)
        assert.match(prompt, /铺至对岸/)
        return JSON.stringify(answer)
      },
    },
  )
  assert.deepEqual(out, answer)
  assert.equal(calls, 1)
})
test('不发出损坏请求，不执行额外指令或忽略玩家勾选的目标', async () => {
  let calls = 0
  for (const bad of [
    { records: [{}] },
    { current: { ...current, beam: true } },
    { required: ['boat', 'bad'] },
    { goal: '' },
  ])
    await assert.rejects(experimentTurn({ ...payload, ...bad }, { ask: () => calls++ }), { status: 400 })
  assert.equal(calls, 0)
  for (const bad of [
    { ...answer, extra: 'other' },
    { targets: ['walk'], route: [] },
    { targets: ['other'], route: [] },
  ])
    await assert.rejects(experimentTurn(payload, { ask: async () => JSON.stringify(bad) }), {
      status: 422,
    })
})
test('反序、重复、越界或未达目标的组合退回本地搜索，取消不返回迟到结果', async () => {
  for (const route of [[1, 0], [0], [0, 0], [9], [-1], null]) {
    const out = await experimentTurn(payload, { ask: async () => JSON.stringify({ ...answer, route }) })
    assert.deepEqual(out, { targets: ['boat'], route: [], rejected: true })
  }
  const c = new AbortController()
  await assert.rejects(
    experimentTurn(payload, {
      signal: c.signal,
      ask: async () => {
        c.abort()
        return JSON.stringify(answer)
      },
    }),
    { name: 'AbortError' },
  )
})
test('实验接口只接受沙盘同源请求，使用注入的离线模型', async (t) => {
  const server = createServer({ ask: async () => JSON.stringify(answer) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const post = (o) =>
    fetch(origin + '/api/experiment', {
      method: 'POST',
      headers: { origin: o, 'x-wbw': 'valley', 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
  assert.equal((await post('https://example.invalid')).status, 403)
  assert.deepEqual(await (await post(origin)).json(), answer)
})
