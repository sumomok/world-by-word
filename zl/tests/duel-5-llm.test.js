import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { summarize } from '../duel/replay.js'
import { commander } from '../duel/command.js'
import { match } from '../duel/trial.js'

test('05 • replay recorded DeepSeek battle, confirm metering and actual legal decisions', async () => {
  const { calls, tape, summary } = JSON.parse(
    await readFile(new URL('../duel/proof/dsh.json', import.meta.url)),
  )
  assert.deepEqual(summary, summarize(tape))
  assert.equal(summary.late, 0)
  assert.ok(calls.length > 0 && calls.length <= 3)
  assert.equal(new Set(calls.map((c) => c.wall)).size, calls.length)
  for (const call of calls) {
    assert.ok(call.ms > 0 && call.input > 0 && call.output > 0 && call.model)
    assert.equal(call.total, call.input + call.output + call.cacheRead + call.cacheWrite)
    assert.ok(call.applied > call.turn && call.direct)
    assert.deepEqual(tape.rounds[call.applied].actions[0], call.opening)
  }
})

test('05 • slow or malformed planning cannot block a turn or issue an order', async () => {
  const deferred = Promise.withResolvers()
  let calls = 0
  const agent = commander('defend', {}, () => {
    calls++
    return deferred.promise
  })
  const tape = await match({ seed: 2, defender: agent })
  assert.equal(summarize(tape).late, 0)
  assert.equal(calls, 1)
  deferred.resolve({ text: '{"doctrine":2,"opening":900}' })
  assert.equal((await agent.finish())[0].error, 'invalid-plan')
})
