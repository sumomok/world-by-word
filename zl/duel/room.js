import { randomBytes } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { createGame, observe, validate, step, legalActions, roles } from './engine.js'

const send = (socket, data) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
}

// The battle protocol has only two seats. There is no spectator subscription,
// no opponent id in observations and no client-supplied scores or clock.
export function mountArena(server, { turnMs = 1450, fast = false, onReject = () => {} } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  const rooms = new Map()
  server.on('upgrade', (req, socket, head) => {
    const host = req.headers.host
    const port = req.socket.localPort
    if (
      req.url !== '/duel/socket' ||
      !['localhost:' + port, '127.0.0.1:' + port].includes(host) ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      wss.clients.size >= 64
    )
      return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws))
  })
  function end(r, reason) {
    if (r.closed) return
    r.closed = true
    rooms.delete(r.code)
    clearTimeout(r.timer)
    for (const ws of Object.values(r.seats)) {
      if (reason) send(ws, { type: 'closed', reason })
      ws.close(1000)
    }
  }
  function resolve(r) {
    if (r.closed) return
    clearTimeout(r.timer)
    const g = r.game
    const late = roles.filter((side) => !r.orders[side])
    const decisions = roles.map((side) => r.orders[side] ?? legalActions(g, side)[0])
    step(g, ...decisions)
    r.rounds.push({ actions: decisions, late })
    if (g.result) {
      const replay = { version: 1, seed: g.seed, rounds: r.rounds, result: g.result }
      for (const side of roles)
        send(r.seats[side], { type: 'over', state: observe(g, side), replay })
      end(r)
    } else begin(r)
  }
  function begin(r) {
    clearTimeout(r.timer)
    r.orders = {}
    r.timer = setTimeout(() => resolve(r), turnMs)
    for (const side of roles)
      send(r.seats[side], {
        type: 'turn',
        state: observe(r.game, side),
        legalActions: legalActions(r.game, side),
        turnMs,
      })
  }
  wss.on('connection', (ws) => {
    let room,
      side,
      rejects = 0
    const idle = setTimeout(() => ws.close(1008), 12000)
    const reject = (reason) => {
      const info = { type: 'reject', tick: room?.game.tick ?? null, side: side ?? null, reason }
      onReject(info)
      send(ws, info)
      if (++rejects >= 20) ws.close(1008)
    }
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearTimeout(idle)
      if (room) end(room, '有一方离线，本场中止')
    })
    ws.on('message', (data, binary) => {
      if (room?.closed) return
      if (binary) return reject('仅接受 JSON 文本')
      let msg
      try {
        msg = JSON.parse(data.toString())
      } catch {
        return reject('不是有效的 JSON')
      }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return reject('需要协议对象')
      if (!room) {
        if (msg.type === 'create') {
          if (!roles.includes(msg.side)) return reject('阵营无效')
          if (rooms.size >= 24) return reject('房间已满')
          let game
          try {
            game = createGame(msg.seed)
          } catch {
            return reject('种子无效')
          }
          const code = randomBytes(12).toString('hex')
          room = { code, seats: {}, rounds: [], game }
          side = msg.side
          rooms.set(code, room)
          room.timer = setTimeout(() => end(room, '等候超过五分钟'), 300000)
        } else if (msg.type === 'join') {
          const waiting = rooms.get(msg.code)
          if (!waiting || waiting.orders) return reject('邀请无效或房间已满')
          room = waiting
          side = room.seats.attack ? 'defend' : 'attack'
        } else return reject('请先创建房间或加入对战')
        clearTimeout(idle)
        room.seats[side] = ws
        send(ws, { type: 'seat', side, code: room.code })
        if (room.seats.attack && room.seats.defend) begin(room)
        return
      }
      const g = room.game
      if (!room.orders || msg.type !== 'order') return reject('当前不接受指令')
      if (msg.tick !== g.tick) return reject('回合已过期或尚未开始')
      if (room.orders[side]) return reject('本回合已经封令')
      if (Object.keys(msg).length !== 3) return reject('多余的指令字段')
      const error = validate(g, side, msg.action)
      if (error) return reject(error)
      room.orders[side] = msg.action
      // Never signal receipt or timing to the other seat.
      send(ws, { type: 'sealed', tick: g.tick })
      if (fast && room.orders.attack && room.orders.defend) resolve(room)
    })
  })
  server.once('close', () => {
    for (const r of rooms.values()) end(r, '服务已关闭')
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  })
  return { waiting: (code) => rooms.has(code) && !rooms.get(code).orders }
}
