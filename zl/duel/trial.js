import http from 'node:http'
import { once } from 'node:events'
import { mountArena } from './room.js'
import { connect } from './wire.js'
import { pilot, presets } from './policy.js'

export const trials = Array.from({ length: 72 }, (_, i) => ({
  seed: i % 8,
  attack: Math.floor(i / 24),
  defend: Math.floor(i / 8) % 3,
}))

export async function match({
  seed,
  attack = 0,
  defend = 0,
  attacker,
  defender,
  turnMs = 2000,
  fast = true,
}) {
  const server = http.createServer()
  const invalid = []
  mountArena(server, { turnMs, fast, onReject: (e) => invalid.push(e) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'ws://127.0.0.1:' + server.address().port + '/duel/socket'
  const seat = Promise.withResolvers(),
    end = Promise.withResolvers()
  const failure = (m) => {
    if (['network', 'reject', 'closed'].includes(m.type)) {
      const error = Error(m.reason || '连接中断')
      seat.reject(error)
      end.reject(error)
    }
  }
  const a = connect(
    url,
    { type: 'create', side: 'attack', seed },
    attacker ?? pilot('attack', presets.attack[attack]),
    (m) => {
      if (m.type === 'seat') seat.resolve(m.code)
      if (m.type === 'over') end.resolve(m.replay)
      failure(m)
    },
  )
  let d
  try {
    d = connect(
      url,
      { type: 'join', code: await seat.promise },
      defender ?? pilot('defend', presets.defend[defend]),
      failure,
    )
    const tape = await end.promise
    if (invalid.length) throw Error('试验出现非法指令')
    return tape
  } finally {
    a.close()
    d?.close()
    server.close()
  }
}
