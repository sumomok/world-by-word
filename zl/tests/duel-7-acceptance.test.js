import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createServer } from '../server.js'
import { match } from '../duel/trial.js'
import { replay } from '../duel/replay.js'
import { connect } from '../duel/wire.js'
import { pilot } from '../duel/policy.js'
import { limit } from '../duel/engine.js'

test('07 • at the same tide either side can change the outcome with its own policy', async () => {
  const fight = (attack, defend) => match({ seed: 2, attack, defend })
  const a = await fight(0, 1),
    b = await fight(2, 1),
    c = await fight(2, 0)
  assert.deepEqual(
    [a, b, c].map((t) => t.result.winner),
    ['attack', 'defend', 'attack'],
  )
  assert.deepEqual(
    replay(a)
      .filter((f) => f.state.last?.event)
      .map((f) => f.state.front),
    [1, 0, 1, 2, 3],
  )
  assert.deepEqual(await fight(2, 1), b)
  const corrupt = structuredClone(a)
  corrupt.rounds[0].actions[0].wall = 2
  assert.throws(() => replay(corrupt), /接敌/)
})

test('07 • time limit also awards a defended wall with unused supplies', async () => {
  const wait = { decide: (_, legal) => legal[0] }
  const tape = await match({ seed: 2, attacker: wait, defender: wait })
  assert.equal(tape.rounds.length, limit)
  assert.deepEqual(tape.result, { winner: 'defend', reason: 'time' })
})

test(
  '07 • same service accepts the web client and a practice agent, rejects foreign launch requests',
  { timeout: 12000 },
  async (t) => {
    const server = createServer({ arenaOptions: { fast: true, turnMs: 4000 } })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const host = '127.0.0.1:' + server.address().port
    const base = 'http://' + host
    t.after(() => server.close())
    for (const path of [
      '/duel',
      '/duel/app.js',
      '/duel/engine.js',
      '/duel/proof/dsh.json',
      '/flood/compare',
      '/flood-stages/0-8.6.jpg',
    ]) {
      const res = await fetch(base + path)
      assert.equal(res.status, 200, path)
      await res.arrayBuffer()
    }
    for (const path of ['/duel/room.js', '/duel/command.js', '/api/duel/rooms'])
      assert.equal((await fetch(base + path)).status, 404)
    const seated = Promise.withResolvers(),
      ending = Promise.withResolvers()
    const ws = connect(
      'ws://' + host + '/duel/socket',
      { type: 'create', side: 'defend', seed: 2 },
      pilot('defend'),
      (m) => {
        if (m.type === 'seat') seated.resolve(m.code)
        if (m.type === 'over') ending.resolve(m.replay)
        if (m.type === 'reject') ending.reject(Error(m.reason))
      },
    )
    t.after(() => ws.close())
    const code = await seated.promise
    const join = (origin) =>
      fetch(base + '/api/duel/spar', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-wbw': 'valley', origin },
        body: JSON.stringify({ code, partner: 'rules' }),
      })
    assert.equal((await join('https://example.invalid')).status, 403)
    assert.equal((await join(base)).status, 200)
    assert.equal((await join(base)).status, 400)
    const tape = await ending.promise
    assert.ok(replay(tape).at(-1).state.result)
    assert.ok(tape.rounds.every((x) => x.late.length === 0))
  },
)
