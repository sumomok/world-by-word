import { randomInt } from 'node:crypto'
import { pilot, presets } from './policy.js'
import { connect } from './wire.js'
import { commander } from './command.js'

// A practice partner runs as a separate loopback client. It never hands its
// observation, model prompt or private policy to the browser that invited it.
export function sparring(arena) {
  let lastLLM = -Infinity
  const joining = new Set()
  return function invite(body, port) {
    const { code, partner } = body ?? {}
    if (!['rules', 'dsh'].includes(partner) || !arena.waiting(code) || joining.has(code))
      return [400, { error: '房间未在等候对手' }]
    if (partner === 'dsh') {
      if (Date.now() - lastLLM < 45000) return [429, { error: '本机每 45 秒可启动一场 DSH 陪练' }]
      lastLLM = Date.now()
    }
    joining.add(code)
    let agent
    const client = connect(
      'ws://127.0.0.1:' + port + '/duel/socket',
      { type: 'join', code },
      {
        decide(s, l) {
          return agent.decide(s, l)
        },
      },
      (m) => {
        if (m.type === 'seat') {
          agent =
            partner === 'dsh' ? commander(m.side) : pilot(m.side, presets[m.side][randomInt(3)])
        }
        if (m.type === 'reject') client.close()
        if (m.type === 'offline') {
          joining.delete(code)
          agent?.finish?.().then((calls) => {
            const adopted = calls.filter((c) => c.applied !== null).length
            console.log('DSH 陪练 · 生效 ' + adopted + ' / ' + calls.length + '，其余由规则接管')
          })
        }
      },
    )
    return [200, { ok: true }]
  }
}
