import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { match, issue, snapshot, step, replay } from '../rts/match.js'
import { kinds, LIMIT, bridgeAt, TERRAIN, at } from '../rts/rules.js'
import { createSession, review } from '../rts/referee.js'
import { serve } from '../rts/server.js'

const run = (g, n) => {
  for (let i = 0; i < n; i++) step(g)
}
const unit = (g, id) => g.units.find((u) => u.id === id)
const build = { op: 'build', ids: [2], x: 16.5, y: 22.5, type: 'camp' }
const config = { seed: 10, human: null, styles: ['突袭', '重装'] }

test('RTS | cargo only pays on delivery, structures require a worker, production reserves supply', () => {
  const g = match()
  const first = snapshot(g).sides
  assert.deepEqual(first[0], first[1])
  assert.equal(first[0].workers, 5)
  assert.equal(first[0].soldiers, 4)
  assert.equal(first[0].pop, 12)
  assert.equal(issue(g, 0, { ...build, type: 'forge' }), '需要先完成机兵营')
  assert.equal(issue(g, 0, build), null)
  assert.equal(g.sides[0].ore, 245 - kinds.camp.cost)
  const camp = g.units.at(-1)
  const order = { op: 'train', type: 'rifle', ids: [camp.id] }
  run(g, 6)
  assert.equal(camp.progress, 0)
  assert.equal(g.sides[0].income, 0)
  assert.match(issue(g, 0, order), /已完工/)
  run(g, 88)
  assert.equal(camp.done, true)
  assert.ok(g.sides[0].income > 0)
  assert.equal(g.sides[0].ore, 245 + g.sides[0].income - g.sides[0].spent)
  assert.equal(issue(g, 0, order), null)
  assert.match(issue(g, 0, order), /人口不足/)
  assert.equal(snapshot(g, 0).sides[0].pop, 14)
  run(g, kinds.rifle.time - 1)
  assert.equal(snapshot(g, 0).sides[0].soldiers, 4)
  step(g)
  assert.equal(snapshot(g, 0).sides[0].soldiers, 5)
})
test('RTS | destroyed builders cannot remotely finish a site or open sight', () => {
  const g = match()
  assert.equal(issue(g, 0, build), null)
  const site = g.units.at(-1)
  g.units = g.units.filter((u) => u.id !== 2)
  run(g, 2)
  assert.ok(!unit(g, site.id))
  assert.ok(g.events.some((e) => e.text.includes('中断')))
})
test('RTS | point orders path around rocks and only cross the river on a bridge', () => {
  const g = match()
  assert.equal(issue(g, 0, { op: 'move', ids: [7], x: 58, y: 12 }), null)
  let crosses = false
  for (let i = 0; i < 100; i++) {
    step(g)
    const s = unit(g, 7)
    assert.equal(TERRAIN[at(s.x, s.y)], 1)
    if (Math.abs(s.x - 40) < 1) {
      assert.ok(bridgeAt(s.y))
      crosses = true
    }
  }
  assert.ok(crosses)
  assert.ok(unit(g, 7).x > 56)
})
test('RTS | human and AI seats use identical validation, ownership and input limits', () => {
  const a = createSession({ ...config, human: 0 })
  const b = match()
  assert.match(createSession(config).command(build), /观战/)
  const invalid = [
    null,
    { ...build, op: 'credit' },
    { ...build, cost: 0 },
    { ...build, x: NaN },
    { ...build, ids: [11] },
    { ...build, type: 'core' },
    { op: 'move', ids: [7, 17], x: 20, y: 19 },
    { op: 'attack', ids: [7], target: 11 },
    { op: 'move', ids: [7], x: 40, y: 23 },
  ]
  for (const action of invalid) {
    const error = a.command(action)
    assert.ok(error)
    assert.equal(error, issue(b, 0, action))
    assert.equal(a.world.log.length, 0)
    assert.deepEqual(snapshot(a.world), snapshot(match()))
  }
  const stop = { op: 'stop', ids: [8] }
  for (let i = 0; i < 5; i++) {
    assert.equal(a.command(stop), null)
    assert.equal(issue(b, 0, stop), null)
  }
  assert.match(a.command(stop), /过快/)
  assert.match(issue(b, 0, stop), /过快/)
  assert.deepEqual(snapshot(a.world), snapshot(b))
  run(a.world, 10)
  assert.equal(a.command(stop), null)
})
test('RTS | an invisible army, order, bank and depleted deposit do not enter a player view', () => {
  const s = createSession({ ...config, human: 1 })
  const g = s.world
  const before = s.view(null)
  assert.equal(before.side, 1)
  assert.equal(before.intent[0], null)
  assert.equal(before.sides[0], null)
  assert.equal(before.nodes[0].amount, undefined)
  assert.ok(before.units.every((u) => u.team === 1))
  assert.equal(issue(g, 0, build), null)
  g.nodes[0].amount = 0
  assert.deepEqual(s.view(0), before)
  assert.deepEqual(s.view(null), before)
  assert.throws(() => review(g))
  const scout = unit(g, 7)
  scout.x = 63
  scout.y = 21
  const partial = unit(s.view(null), 7)
  for (const k of ['queue', 'order', 'cool', 'rally', 'cargo', 'mark']) assert.ok(!(k in partial))
  partial.hp = 1
  assert.equal(scout.hp, kinds.scout.hp)
  assert.equal(s.command({ op: 'attack', ids: [18], target: 7 }), null)
  scout.x = 16
  scout.y = 21
  step(g)
  assert.equal(unit(g, 18).order.op, 'push')
  assert.equal(unit(g, 18).order.x, 63)
  assert.equal(unit(s.view(0), 7), undefined)
})
test('RTS | a warned bombardment damages stationary targets but a scout can dodge', () => {
  const battle = (dodge) => {
    const g = match()
    const attacker = unit(g, 8),
      target = unit(g, 17)
    Object.assign(attacker, { x: 20, y: 18, type: 'mortar' })
    Object.assign(target, { x: 28, y: 18 })
    assert.equal(issue(g, 0, { op: 'attack', ids: [8], target: 17 }), null)
    run(g, kinds.mortar.wind)
    assert.equal(g.shots.length, 0)
    step(g)
    assert.equal(g.shots[0].type, 'mortar')
    const ticks = g.shots[0].left
    if (dodge) assert.equal(issue(g, 1, { op: 'move', ids: [17], x: 28, y: 11 }), null)
    run(g, ticks)
    return target.hp
  }
  assert.equal(battle(true), kinds.scout.hp)
  assert.equal(battle(false), kinds.scout.hp - kinds.mortar.power)
})
test('RTS | both players finish, actions reproduce the match, review can seek without new decisions', () => {
  const s = createSession(config)
  const g = s.world
  s.advance()
  assert.ok(s.view(null).orders.some((o) => o.s === 1))
  assert.ok(s.view(0).orders.every((o) => o.s === 0))
  assert.ok(s.view(1).orders.every((o) => o.s === 1))
  for (let i = 1; i < LIMIT && !g.end; i++) s.advance()
  assert.deepEqual(s.failed, [])
  assert.equal(g.end.reason, 'core')
  for (const team of [0, 1]) {
    assert.ok(g.sides[team].income > 500 && g.sides[team].kills > 0)
    const ops = g.log.filter((o) => o.s === team).map((o) => o.action.op)
    for (const op of ['move', 'build', 'train', 'push']) assert.ok(ops.includes(op))
  }
  const tape = review(g)
  tape.seek(g.tick)
  assert.deepEqual(snapshot(tape.world), snapshot(g))
  tape.seek(556)
  assert.deepEqual(snapshot(tape.world), snapshot(replay(g.seed, g.log, 556)))
  assert.match(tape.command(build), /回放/)
  assert.throws(() => tape.seek(-1))
  assert.ok(tape.view(1).orders.every((o) => o.s === 1))
  while (!tape.world.end) tape.advance()
  assert.deepEqual(tape.world.log, g.log)
  assert.deepEqual(snapshot(tape.world), snapshot(g))
})
test(
  'RTS | WebSocket keeps player seats private and rejects invalid instructions',
  { timeout: 5000 },
  async (t) => {
    const server = serve().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = '127.0.0.1:' + server.address().port
    const socket = new WebSocket('ws://' + url + '/battle', { origin: 'http://' + url })
    t.after(() => {
      socket.terminate()
      server.close()
    })
    await once(socket, 'open')
    const response = (msg, kind) =>
      new Promise((resolve) => {
        function receive(data) {
          const value = JSON.parse(data)
          if (value.kind !== kind) return
          socket.off('message', receive)
          resolve(value)
        }
        socket.on('message', receive)
        socket.send(JSON.stringify(msg))
      })
    const m = await response({ kind: 'start', config: { ...config, human: 0 } }, 'frame')
    assert.equal(m.view, 0)
    assert.equal(m.state.sides[1], null)
    assert.equal(m.state.intent[1], null)
    for (const msg of [
      { kind: 'view', value: null },
      { kind: 'tape' },
      { kind: 'review' },
      { kind: 'seek', tick: 10 },
      { kind: 'command', action: { op: 'train', ids: [11], type: 'worker' } },
    ]) {
      assert.ok((await response(msg, 'error')).error)
    }
    assert.deepEqual((await response({ kind: 'command', action: build }, 'ok')).action, build)
    assert.equal((await fetch('http://' + url + '/match.js')).status, 404)
  },
)

test('RTS | own production IDs are independent of construction under fog', () => {
  const g = match(),
    control = match()
  assert.equal(issue(g, 0, build), null)
  for (const v of [g, control]) {
    assert.equal(issue(v, 1, { op: 'train', ids: [11], type: 'worker' }), null)
    run(v, kinds.worker.time)
  }
  assert.deepEqual(snapshot(g, 1), snapshot(control, 1))
})

test('RTS | the same player changes production only after scouting heavy tech', async () => {
  const { player } = await import('../rts/player.js')
  const g = match()
  assert.equal(issue(g, 0, build), null)
  assert.equal(issue(g, 0, { ...build, ids: [3], x: 12.5, y: 31.5, type: 'grid' }), null)
  assert.equal(issue(g, 1, { ...build, ids: [12], x: 63.5, y: 23.5 }), null)
  run(g, 100)
  assert.equal(issue(g, 1, { ...build, type: 'forge', ids: [13], x: 63.5, y: 16.5 }), null)
  run(g, 135)
  const decide = () => player(0, '突袭', 4).decide(snapshot(g, 0))
  const buildsForge = (orders) => orders.some((a) => a.op === 'build' && a.type === 'forge')
  assert.equal(buildsForge(decide()), false)
  Object.assign(unit(g, 7), { x: 55, y: 15 })
  assert.equal(buildsForge(decide()), true)
  assert.equal(buildsForge(player(0, '固守', 4).decide(snapshot(g, 0))), false)
})
test('RTS | a mixed match can replay a human production queue and manual movement', () => {
  const s = createSession({ ...config, human: 0 })
  assert.equal(s.command(build), null)
  assert.equal(s.command({ op: 'move', ids: [7, 8], x: 40, y: 12 }), null)
  for (let i = 0; i < 100; i++) s.advance()
  const camp = s.world.units.find((u) => u.type === 'camp' && u.team === 0)
  assert.equal(s.command({ op: 'train', ids: [camp.id], type: 'scout' }), null)
  for (let i = 0; i < LIMIT && !s.world.end; i++) s.advance()
  assert.ok(s.world.end)
  const tape = review(s.world)
  assert.ok(tape.view(null).sides.every(Boolean))
  tape.seek(s.world.tick)
  assert.deepEqual(snapshot(tape.world), snapshot(s.world))
})
