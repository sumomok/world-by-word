import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../skill-engine/engine.js'
import { contextOf, planTurn } from '../ai/agent.js'
import { HarnessError, patchFor } from '../ai/dsh.js'
import { createServer } from '../server.js'
import { once } from 'node:events'

const input = () => ({ kind: 'bridge', goal: '先架一座桥', world: initial() })
const answer = (...actions) => JSON.stringify({ summary: '先观察桥址', actions })
const build = { id: 'build-bridge', kind: 'bridge', options: { cart: true } }
test('模型上下文裁剪对话、日志和扩展字段；损坏的存档不发给模型', () => {
  const x = input()
  x.world.other = 'private'
  x.dialog = Array.from({ length: 5 }, (_, i) => ({ user: '问' + i, reply: '答', other: 'private' }))
  x.history = Array(20).fill('记录')
  const ctx = contextOf(x)
  assert.equal(ctx.dialog[0].user, '问2')
  assert.equal(ctx.history.length, 6)
  assert.ok(!JSON.stringify(ctx).includes('private'))
  x.world.stone = 'oops'
  assert.throws(() => contextOf(x), /格式/)
})
test('不合法动作只纠正一次，使用预演结果而非模型声称的库存', async () => {
  const x = input(),
    calls = []
  const turn = await planTurn(x, {
    ask: async (p) => {
      calls.push(p)
      return calls.length === 1 ? answer({ id: 'missing', kind: 'bridge' }) : answer(build)
    },
  })
  assert.equal(turn.attempts, 2)
  assert.match(calls[1], /未知技能/)
  assert.deepEqual(turn.plan.actions, [build])
  assert.deepEqual(x, input())
})
test('不动工和禁伐在服务端独立生效，二次失败仍保留原地形', async () => {
  for (const goal of ['不允许砍树，建马车桥', '先不要施工，给个建议', '只规划，不要动工']) {
    const x = { ...input(), goal }
    let count = 0
    await assert.rejects(
      planTurn(x, {
        ask: async () => {
          count++
          return answer(build)
        },
      }),
      { status: 422 },
    )
    assert.equal(count, 2)
    assert.deepEqual(x.world, initial())
  }
})
test('网络失败最多重试一次；带执行反馈再规划、认证失败、取消不再重试', async () => {
  for (const [reason, feedback, expected] of [
    ['timeout', '', 2],
    ['network', '', 2],
    ['network', '缺木材', 1],
    ['auth', '', 1],
  ]) {
    let n = 0
    await assert.rejects(
      planTurn(
        { ...input(), feedback },
        {
          ask: async () => {
            n++
            throw new HarnessError(reason, '失败')
          },
        },
      ),
    )
    assert.equal(n, expected)
  }
  const c = new AbortController()
  await assert.rejects(
    planTurn(input(), {
      signal: c.signal,
      ask: async () => {
        c.abort()
        return answer(build)
      },
    }),
    { name: 'AbortError' },
  )
})
test('dsh 运行时白名单禁用工具、持久化和未识别的插件', () => {
  const ids =
    'timer llm session agent agent-default-model session-projection tools system-prompt agent-loop headless-startup headless-runner llm-deepseek credentials authorization deepseek-account llm-deepseek-account tool-fs tool-bash session-persistence-jsonl future-plugin'.split(
      ' ',
    )
  const rows = JSON.parse(
    patchFor(ids.map((id) => '- id: ' + id + '\n  name: example').join('\n'), false),
  )
  assert.ok(rows.slice(-4).every((r) => r.disabled))
  assert.ok(rows.find((r) => r.id === 'credentials').config.path.endsWith('.credentials.yaml'))
  assert.throws(() => patchFor('- id: llm', false), { code: 'version' })
})
test('HTTP 仅接受本站请求，接口不会暴露项目文件、模型凭据或执行任意代码', async (t) => {
  let calls = 0
  const server = createServer({
    ask: async () => {
      calls++
      return answer(build)
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const send = (body, origin = base) =>
    fetch(base + '/api/plan', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-wbw': 'valley' },
      body: JSON.stringify(body),
    })
  assert.equal((await send(input(), 'https://other.invalid')).status, 403)
  assert.equal((await send({})).status, 400)
  assert.equal((await send({ goal: 'x'.repeat(25000) })).status, 413)
  assert.equal((await fetch(base + '/ai/dsh.js')).status, 404)
  assert.equal((await fetch(base + '/api/plan')).status, 405)
  const res = await send(input())
  assert.equal(res.status, 200)
  assert.equal(calls, 1)
  assert.deepEqual((await res.json()).plan.actions, [build])
})
