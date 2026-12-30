import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGame, observe, legalActions, step } from '../duel/engine.js'
import { mountArena } from '../duel/room.js'
import { connect } from '../duel/wire.js'
import http from 'node:http'
import { once } from 'node:events'

test('03 • changing hidden deployments, reserves or charge gives byte-equivalent enemy input', () => {
  const g = createGame()
  step(g, { type: 'wait', wall: 0 }, { type: 'reserve', wall: 0 })
  for (const [role, change] of [
    [
      'attack',
      (h) => {
        h.reserve = 0
        h.walls[0].slots = [2, 3, 0]
        h.walls[1].garrison = 4
        h.stock.defend = 0
        h.walls[2].hp[0] = 79
      },
    ],
    [
      'defend',
      (h) => {
        h.charge = 0
        h.stock.attack = 42
        h.plan = { target: 2 }
      },
    ],
  ]) {
    const h = structuredClone(g)
    change(h)
    const observeInput = (x) => JSON.stringify([observe(x, role), legalActions(x, role)])
    assert.equal(observeInput(h), observeInput(g))
  }
  const v = observe(g, 'attack')
  v.walls[0].hp[0] = 0
  v.last.impacts[1] = 999
  assert.equal(g.walls[0].hp[0], 100)
  assert.equal(g.last.impacts[1], 0)
})

test(
  '03 • real sockets receive only own side and completed impacts, no sealed order',
  { timeout: 4000 },
  async (t) => {
    const server = http.createServer()
    mountArena(server, { turnMs: 1200, fast: true })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'ws://127.0.0.1:' + server.address().port + '/duel/socket'
    const observations = {},
      ready = Promise.withResolvers(),
      done = Promise.withResolvers()
    const history = { attack: [], defend: [] }
    const agent = (type) => ({
      decide: (state, list) => {
        observations[state.side] ??= structuredClone([state, list])
        return list.find((x) => x.type === type && (x.lane ?? 2) === 2) ?? list[0]
      },
    })
    function watch(side) {
      return (m) => {
        if (m.type === 'seat' && side === 'attack') ready.resolve(m.code)
        if (m.type === 'turn' && m.state.tick === 1) done.resolve()
        if (m.type === 'turn' && m.state.tick === 0) history[side].push(m)
      }
    }
    const a = connect(url, { type: 'create', side: 'attack' }, agent('focus'), watch('attack'))
    t.after(() => {
      a.close()
      server.close()
    })
    const d = connect(
      url,
      { type: 'join', code: await ready.promise },
      agent('reserve'),
      watch('defend'),
    )
    t.after(() => d.close())
    await done.promise
    const [att] = observations.attack,
      [def] = observations.defend
    assert.ok(!('reserve' in att))
    assert.deepEqual(Object.keys(att.walls[1]).sort(), ['attackable', 'fallen', 'name'])
    assert.equal(def.last, null)
    assert.equal(def.reserve, 4)
    for (const side of ['attack', 'defend'])
      assert.deepEqual(Object.keys(history[side][0]).sort(), [
        'legalActions',
        'state',
        'turnMs',
        'type',
      ])
    assert.doesNotMatch(
      JSON.stringify(history.attack),
      /garrison|reserve|reclaim|capacity|slots|strategy|orders|defend/,
    )
    assert.doesNotMatch(
      JSON.stringify(history.defend),
      /focus|spread|charge|target|strategy|orders|direction|intent/,
    )
  },
)
