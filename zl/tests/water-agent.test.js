import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { firstTrial } from '../skill-engine/workbench.js'
import { waterTurn } from '../ai/water.js'
import { planWater } from '../skill-engine/water-planner.js'
import { waterContext, waterRequest } from '../skill-engine/water-advice.js'
import { learnWater } from '../skill-engine/water-skills.js'
import { createServer } from '../server.js'

const site = { station: 5, wood: 8, stone: 16 }
const parts = firstTrial(site)
const skill = learnWater(
  site,
  parts,
  { leaky: false, actions: ['remove', 'tick'] },
  'store',
  '私密技能',
).record
const idle = { leaky: false, actions: [] }
const settings = { goal: 'store', seconds: 10, tide: 'none', at: 0 }
function request(water = idle, options = settings, p = parts) {
  const result = planWater(site, p, water, options, [skill])
  const rows = [...result.choices, result.baseline]
  return { rows, payload: waterRequest(site, p, water, options, rows, '只抽一块') }
}
const input = request()
const choice = { index: 1, reason: '用一次操作蓄水。' }
test('只分享当前水量和有界匿名方案，服务端独立复算，不发送笔记和回放日志', async () => {
  let calls = 0
  const data = structuredClone(input.payload)
  data.history = ['私密记录']
  data.candidates[1].name = '私密名称'
  data.candidates[1].final = 3000
  const out = await waterTurn(data, {
    ask: async (prompt) => {
      calls++
      assert.doesNotMatch(prompt, /私密|history|actions/)
      const context = JSON.parse(prompt.split('\n').at(-1))
      assert.equal(context.plans[1].learned, true)
      assert.equal(context.plans[1].final, 1473)
      assert.deepEqual(context.plans[1].touches, [-1])
      assert.equal(context.plans[2].final, 1000)
      return JSON.stringify(choice)
    },
  })
  assert.deepEqual(out, choice)
  assert.equal(calls, 1)
})
test('从实时池和有效余料重建，渗漏及潮汐条件保持一致', () => {
  for (const leaky of [false, true])
    for (const tide of ['none', 'rise', 'fall'])
      for (const goal of ['peak', 'store', 'drain']) {
        const water = { leaky, actions: ['remove', 'tick', 'tick'] }
        const { payload, rows } = request(water, { ...settings, goal, tide, at: 4 })
        if (rows.length === 1) continue
        const { plans } = waterContext(payload)
        for (const [i, row] of rows.entries()) {
          for (const field of ['peak', 'final', 'minWood', 'cost'])
            assert.equal(row[field], plans[i][field])
          assert.equal(plans[i].endBoards, row.boards)
        }
      }
})
test('拒绝损坏的输入、越界时刻、超预算动作和虚构备选，失败不消耗推理', async () => {
  let calls = 0
  const corrupt = [
    { inner: 3001 },
    { wood: -1 },
    { tide: 'inject' },
    { seconds: 100 },
    { preference: ' ' },
    { candidates: [] },
    { leaky: 1 },
    { boards: 6, stone: 16 },
    ...[[1], [-11], [0], [-2, -1], [-1, -1, -1], ['remove']].map((touches) => ({
      candidates: [
        { touches, learned: false },
        { touches: [], learned: false },
      ],
    })),
  ]
  for (const patch of corrupt)
    await assert.rejects(
      waterTurn(
        { ...input.payload, ...patch },
        {
          ask: async () => {
            calls++
          },
        },
      ),
      { status: 400 },
    )
  assert.equal(calls, 0)
})
test('推荐仅限已有编号或追问，拒绝额外指令，取消后不接收迟到回复', async () => {
  for (const index of [null, 0, 1, 2]) {
    const value = { ...choice, index }
    assert.deepEqual(await waterTurn(input.payload, { ask: async () => JSON.stringify(value) }), value)
  }
  for (const bad of [
    { ...choice, actions: [] },
    { ...choice, index: '1' },
    { ...choice, index: 3 },
    { ...choice, index: -1 },
    { ...choice, reason: ' ' },
    null,
    {},
  ]) {
    await assert.rejects(waterTurn(input.payload, { ask: async () => JSON.stringify(bad) }), {
      status: 422,
    })
  }
  const ctrl = new AbortController()
  await assert.rejects(
    waterTurn(input.payload, {
      signal: ctrl.signal,
      ask: async () => {
        ctrl.abort()
        return JSON.stringify(choice)
      },
    }),
    { name: 'AbortError' },
  )
})
test('水渠推荐复用同源和一次只处理一个规划的服务约束', async (t) => {
  let unlock, started
  const wait = new Promise((resolve) => {
    unlock = resolve
  })
  const pending = new Promise((resolve) => {
    started = resolve
  })
  const server = createServer({
    ask: async () => {
      started()
      await wait
      return JSON.stringify(choice)
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    unlock()
    server.close()
  })
  const url = 'http://127.0.0.1:' + server.address().port
  const post = (origin, route = '/api/water') =>
    fetch(url + route, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-wbw': 'valley' },
      body: JSON.stringify(input.payload),
    })
  assert.equal((await post('http://example.invalid')).status, 403)
  const res = post(url)
  await pending
  assert.equal((await post(url, '/api/plan')).status, 409)
  unlock()
  assert.deepEqual(await (await res).json(), choice)
})
