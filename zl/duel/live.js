import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { commander } from './command.js'
import { match } from './trial.js'
import { summarize } from './replay.js'

const attacker = commander('attack')
const tape = await match({ seed: 5, attacker, defend: 0, turnMs: 1450, fast: false })
const calls = await attacker.finish()
console.log('DSH 战略决策', calls)
const summary = summarize(tape)
console.log('对战结局', summary.winner, summary.turns, '回合，迟交', summary.late)
await mkdir('.runtime', { recursive: true })
const output = process.argv[2] ?? '.runtime/duel-live.json'
await writeFile(output, JSON.stringify({ calls, tape, summary }, null, 2) + '\n')
assert.equal(summary.late, 0)
assert.ok(calls.length >= 1 && calls.length <= 3)
assert.ok(
  calls.some((c) => c.direct),
  '需要至少一道实际采用的大模型指令',
)
for (const c of calls) {
  assert.ok(
    c.model &&
      Number.isSafeInteger(c.input) &&
      c.input >= 0 &&
      c.output > 0 &&
      c.ms > 0 &&
      c.total >= c.input + c.output,
    '缺少真实用量',
  )
  assert.ok(!c.error || (c.error === 'expired' && c.applied === null), '规划格式错误或接口失败')
  if (c.direct) assert.deepEqual(tape.rounds[c.applied].actions[0], c.opening)
}
console.log('已保存', output)
