import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { createSession, review } from './referee.js'
import { HZ } from './rules.js'
import { isDeepStrictEqual } from 'node:util'

const assets = new Map(
  ['rules.js', 'client.js', 'art.js', 'world.js', 'index.html', 'ui.css'].map((file) => ['/' + file, file]),
)
assets.set('/', 'index.html')
assets.set('/icons.js', '../node_modules/lucide/dist/umd/lucide.min.js')
assets.set('/commanders.png', '../arena/commanders.png')
const isLocal = (req) =>
  ['localhost', '127.0.0.1'].some((ip) => req.headers.host === ip + ':' + req.socket.localPort)
const allowed = (obj, keys) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  isDeepStrictEqual(Object.keys(obj).sort(), keys.sort())

export function serve() {
  const server = http.createServer(async (req, res) => {
    const path = req.url.split('?')[0],
      f = assets.get(path)
    if (!isLocal(req) || !f || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end()
    const mime = { css: 'text/css', js: 'text/javascript', html: 'text/html', png: 'image/png' }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' ws://" +
        req.headers.host +
        "; style-src 'self' 'unsafe-inline'; object-src 'none'; img-src 'self' data:; frame-ancestors 'none'",
    )
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const data = await readFile(new URL(f, import.meta.url))
      res.writeHead(200, { 'Content-Type': mime[f.split('.').pop()] }).end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  const io = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  server.on('upgrade', (req, socket, head) => {
    if (
      !isLocal(req) ||
      req.url !== '/battle' ||
      (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) ||
      io.clients.size >= 16
    )
      return socket.destroy()
    io.handleUpgrade(req, socket, head, (ws) => io.emit('connection', ws))
  })
  io.on('connection', (socket) => {
    let session = null,
      finished = null,
      view = null,
      paused = false,
      speed = 1,
      config,
      slow = false
    const send = (data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
    }
    const warn = (error) => send({ kind: 'error', error })
    function update() {
      if (socket.bufferedAmount > 500000) {
        slow = true
        return
      }
      slow = false
      send({
        kind: 'frame',
        state: session.view(view),
        config,
        paused,
        speed,
        view,
        duration: session.duration || 0,
      })
    }
    const interval = setInterval(() => {
      if (!session || paused || session.world.end) {
        if (slow) update()
        return
      }
      for (let i = 0; i < speed; i++) session.advance()
      update()
    }, 1000 / HZ)
    socket.on('close', () => clearInterval(interval))
    socket.on('error', () => socket.terminate())
    socket.on('message', (data, binary) => {
      try {
        if (binary) return warn('仅接受 JSON')
        const msg = JSON.parse(data.toString())
        if (
          msg.kind === 'start' &&
          allowed(msg, ['kind', 'config']) &&
          allowed(msg.config, ['human', 'styles', 'seed'])
        ) {
          const next = createSession(msg.config)
          finished = null
          session = next
          config = msg.config
          paused = false
          view = config.human
          speed = 1
          send({ kind: 'new' })
          update()
        } else if (!session) return warn('先选择对局')
        else if (msg.kind === 'command' && allowed(msg, ['kind', 'action'])) {
          if (paused) return warn('继续对战后可下令')
          const result = session.command(msg.action)
          if (result) return warn(result)
          send({ kind: 'ok', action: msg.action })
        } else if (msg.kind === 'pause' && typeof msg.value === 'boolean') {
          paused = msg.value
          update()
        } else if (msg.kind === 'speed' && [1, 2, 4].includes(msg.value)) {
          speed = msg.value
          update()
        } else if (
          msg.kind === 'view' &&
          (config.human === null || finished) &&
          [null, 0, 1].includes(msg.value)
        ) {
          view = msg.value
          update()
        } else if (msg.kind === 'review' && session.world.end) {
          finished ??= session.world
          session = review(finished)
          view = null
          paused = false
          speed = 1
          send({ kind: 'new' })
          update()
        } else if (msg.kind === 'seek' && finished) {
          session.seek(msg.tick)
          paused = true
          update()
        } else if (msg.kind === 'tape' && session.world.end) {
          send({
            kind: 'tape',
            config,
            version: session.world.version,
            log: session.world.log,
            end: session.world.end,
          })
        } else warn('此操作在当前席位不可用')
      } catch {
        warn('请求无效')
      }
    })
  })
  return server
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.RTS_PORT || 8791)
  serve().listen(port, '127.0.0.1', () => console.log('Agent Arena · 裂湾前线 http://127.0.0.1:' + port))
}
