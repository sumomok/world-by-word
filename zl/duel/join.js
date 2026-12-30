// A second local seat for custom clients. Pass the fragment invite from the
// browser. Keep the URL out of any replay and leave model use opt-in.
import { connect } from './wire.js'
import { pilot, configure } from './policy.js'
import { commander } from './command.js'
import { summarize } from './replay.js'

const [link, kind = 'rules', params = '{}'] = process.argv.slice(2)
if (!link || !['dsh', 'rules'].includes(kind))
  throw Error('用法：node duel/join.js "邀请链接" rules 或 dsh，可再附一个 JSON 配置')
const u = new URL(link)
const fragment = new URLSearchParams(u.hash.slice(1))
const side = fragment.get('side'),
  code = fragment.get('room')
if (
  u.protocol !== 'http:' ||
  !['127.0.0.1', 'localhost'].includes(u.hostname) ||
  !u.port ||
  u.pathname !== '/duel' ||
  !/^[a-f0-9]{24}$/.test(code) ||
  !['attack', 'defend'].includes(side)
)
  throw Error('请使用本机三重潮防的邀请链接')
const settings = JSON.parse(params)
if (
  !settings ||
  typeof settings !== 'object' ||
  Array.isArray(settings) ||
  Object.keys(settings).some((k) => !['risk', 'threshold', 'priority', 'weight'].includes(k))
)
  throw Error('策略参数无效')
configure(side, settings)
const agent = kind === 'dsh' ? commander(side, settings) : pilot(side, settings)
const ws = connect('ws://' + u.host + '/duel/socket', { type: 'join', code }, agent, async (m) => {
  if (m.type === 'seat' && m.side !== side) {
    ws.close()
    throw Error('邀请阵营不符')
  }
  if (['reject', 'network', 'closed'].includes(m.type)) {
    console.error(m.reason || '房间连接失败')
    process.exitCode = 1
    ws.close()
  }
  if (m.type === 'turn')
    console.log(
      '回合',
      m.state.tick + 1,
      '接敌',
      m.state.walls[m.state.front].name,
      '补给',
      m.state.supply,
    )
  if (m.type === 'over') {
    console.log('结局', summarize(m.replay))
    if (agent.finish) console.log('DSH 调用记录', await agent.finish())
  }
})
