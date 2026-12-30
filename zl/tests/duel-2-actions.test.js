import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { createGame, validate, legalActions } from '../duel/engine.js'
import { mountArena } from '../duel/room.js'
import { connect } from '../duel/wire.js'

test('02 • exact action enumeration rejects extra keys, wrong sides, lanes and types', () => {
  const g = createGame()
  for (const role of ['attack', 'defend'])
    for (const a of legalActions(g, role)) assert.equal(validate(g, role, a), null)
  for (const a of [
    null,
    [],
    {},
    { type: 'brace', wall: 0, lane: 1 },
    { type: 'focus', wall: 0, lane: '1' },
    { type: 'focus', wall: 0, lane: 3 },
    { type: 'wait', wall: 0, bonus: 99 },
  ])
    assert.ok(validate(g, 'attack', a))
})

test(
  '02 • deliberately illegal bot gets a private, logged rejection and may correct its turn',
  { timeout: 4500 },
  async (t) => {
    const log = []
    const server = http.createServer()
    mountArena(server, { turnMs: 1000, onReject: (entry) => log.push(entry) })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'ws://127.0.0.1:' + server.address().port + '/duel/socket'
    const seat = Promise.withResolvers(),
      response = Promise.withResolvers(),
      sealed = Promise.withResolvers()
    const rogue = { decide: () => ({ type: 'focus', wall: 2, lane: 0 }) }
    const a = connect(url, { type: 'create', side: 'attack' }, rogue, (m) => {
      if (m.type === 'seat') seat.resolve(m.code)
      if (m.type === 'reject') response.resolve(m)
      if (m.type === 'sealed') sealed.resolve(m)
    })
    t.after(() => {
      a.close()
      server.close()
    })
    const d = connect(
      url,
      { type: 'join', code: await seat.promise },
      { decide: (_, list) => list[0] },
    )
    t.after(() => d.close())
    const bad = await response.promise
    assert.deepEqual(log, [bad])
    assert.equal(bad.tick, 0)
    assert.match(bad.reason, /当前接敌/)
    console.log('非法 bot', JSON.stringify(bad))
    a.send(JSON.stringify({ type: 'order', tick: 0, action: { type: 'wait', wall: 0 } }))
    assert.equal((await sealed.promise).tick, 0)
  },
)
