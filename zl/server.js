import { mountArena } from './duel/room.js'
import { sparring } from './duel/spar.js'
import { townProvider } from './ai/town-provider.js'
import { townTurn } from './ai/town.js'
import { layoutTurn } from './ai/layout.js'
import { waterTurn } from './ai/water.js'
import { experimentTurn } from './ai/experiment.js'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { HarnessError, status } from './ai/dsh.js'
import { RequestError, planTurn } from './ai/agent.js'

const handlers = new Map([
  ['/api/town', townTurn],
  ['/api/plan', planTurn],
  ['/api/experiment', experimentTurn],
  ['/api/water', waterTurn],
  ['/api/layout', layoutTurn],
])
const files = {
  '/arena': 'arena/index.html',
  '/arena/': 'arena/index.html',
  ...Object.fromEntries(
    ['app.js', 'sim.js', 'language.js', 'club.js', 'field.js', 'style.css', 'commanders.png']
      .map((name) => ['/arena/' + name, 'arena/' + name]),
  ),
  '/duel': 'duel/index.html',
  '/duel/style.css': 'duel/style.css',
  '/duel/app.js': 'duel/app.js',
  '/duel/map.js': 'duel/map.js',
  '/duel/wire.js': 'duel/wire.js',
  '/duel/policy.js': 'duel/policy.js',
  '/duel/engine.js': 'duel/engine.js',
  '/duel/replay.js': 'duel/replay.js',
  '/duel/proof/dsh.json': 'duel/proof/dsh.json',
  '/duel/proof/matches.json': 'duel/proof/matches.json',
  '/duel/proof/thresholds.json': 'duel/proof/thresholds.json',
  '/pass': 'sandbox/pass.html',
  '/flood': 'sandbox/flood.html',
  '/flood/compare': 'sandbox/pass-compare.html',
  '/pass-flood.js': 'sandbox/pass-flood.js',
  '/pass-damage.js': 'sandbox/pass-damage.js',
  '/pass-damage-parts.js': 'sandbox/pass-damage-parts.js',
  '/pass-surge.js': 'sandbox/pass-surge.js',
  '/flood-voyage.js': 'sandbox/flood-voyage.js',
  '/flood-sequence.js': 'sandbox/flood-sequence.js',
  '/flood-weather.js': 'sandbox/flood-weather.js',
  '/flood.js': 'sandbox/flood.js',
  '/flood.css': 'sandbox/flood.css',
  '/chentang.glb': 'models/chentang.glb',
  '/hall': 'sandbox/hall.html',
  '/reflector.js': 'node_modules/three/examples/jsm/objects/Reflector.js',
  '/skill-engine/towns.js': 'skill-engine/towns.js',
  '/skills/model-town/assets/street-dune.json': 'skills/model-town/assets/street-dune.json',
  '/pass-plan.js': 'sandbox/pass-plan.js',
  '/pass-kit.js': 'sandbox/pass-kit.js',
  '/pass-land.js': 'sandbox/pass-land.js',
  '/pass-landmarks.js': 'sandbox/pass-landmarks.js',
  '/pass-city.js': 'sandbox/pass-city.js',
  '/pass-life.js': 'sandbox/pass-life.js',
  '/pass.js': 'sandbox/pass.js',
  '/pass.css': 'sandbox/pass.css',
  '/hall.js': 'sandbox/hall.js',
  '/hall.css': 'sandbox/hall.css',
  '/shared-building.js': 'sandbox/shared-building.js',
  '/dune-hall.glb': 'skills/shared-building/assets/dune-hall.glb',
  '/dune-hall.manifest.json': 'skills/shared-building/assets/dune-hall.manifest.json',
  '/dune-hall.drawing.json': 'skills/shared-building/assets/dune-hall.drawing.json',
  '/dune-hall.wanxiang.json': 'skills/shared-building/assets/dune-hall.wanxiang.json',
  '/dune-hall.object.json.gz': 'skills/shared-building/assets/dune-hall.object.json.gz',

  '/': 'sandbox/index.html',
  '/street-river.json': 'skills/model-town/assets/street-river.json',
  '/street-dune.json': 'skills/model-town/assets/street-dune.json',
  '/street-snow.json': 'skills/model-town/assets/street-snow.json',
  '/street-sky.json': 'skills/model-town/assets/street-sky.json',
  '/facade-river.json': 'skills/model-town/assets/facade-river.json',
  '/facade-dune.json': 'skills/model-town/assets/facade-dune.json',
  '/facade-sky.json': 'skills/model-town/assets/facade-sky.json',
  '/facade-snow.json': 'skills/model-town/assets/facade-snow.json',
  '/motion-river.json': 'skills/model-town/assets/motion-river.json',
  '/motion-dune.json': 'skills/model-town/assets/motion-dune.json',
  '/motion-snow.json': 'skills/model-town/assets/motion-snow.json',
  '/motion-sky.json': 'skills/model-town/assets/motion-sky.json',
  '/oasis.json': 'skills/model-town/assets/oasis.json',
  '/town': 'sandbox/town.html',
  '/town.css': 'sandbox/town.css',
  '/town.js': 'sandbox/town.js',
  '/town-source.js': 'sandbox/town-source.js',
  '/town-bevel.js': 'sandbox/town-bevel.js',
  '/town-lighting.js': 'sandbox/town-lighting.js',
  '/town-surfaces.js': 'sandbox/town-surfaces.js',
  '/town-portrait.js': 'sandbox/town-portrait.js',
  '/town-studio.js': 'sandbox/town-studio.js',
  '/town-studio.css': 'sandbox/town-studio.css',
  '/town-district.js': 'sandbox/town-district.js',
  '/town-landscape.js': 'sandbox/town-landscape.js',
  '/town-journeys.js': 'sandbox/town-journeys.js',
  '/town-waterside.js': 'sandbox/town-waterside.js',
  '/town-highlands.js': 'sandbox/town-highlands.js',
  '/town-terrain.js': 'sandbox/town-terrain.js',
  '/town-streams.js': 'sandbox/town-streams.js',
  '/town-paper.js': 'sandbox/town-paper.js',
  '/real-models.js': 'sandbox/real-models.js',
  '/tech-models.js': 'sandbox/tech-models.js',
  '/town-routes.js': 'sandbox/town-routes.js',
  '/town-traces.js': 'sandbox/town-traces.js',
  '/town-alleys.js': 'sandbox/town-alleys.js',
  '/town-street-file.js': 'sandbox/town-street-file.js',
  '/town-clearance.js': 'sandbox/town-clearance.js',
  '/town-machinery.js': 'sandbox/town-machinery.js',
  '/town-roofs.js': 'sandbox/town-roofs.js',
  '/town-fronts.js': 'sandbox/town-fronts.js',
  '/town-structure.js': 'sandbox/town-structure.js',
  '/town-utilities.js': 'sandbox/town-utilities.js',
  '/town-parts.js': 'sandbox/town-parts.js',
  '/town-packing.js': 'sandbox/town-packing.js',
  '/town-motion.js': 'sandbox/town-motion.js',
  '/town-kit.js': 'sandbox/town-kit.js',
  '/town-models.js': 'sandbox/town-models.js',
  '/town-shade.js': 'sandbox/town-shade.js',
  '/town-instances.js': 'sandbox/town-instances.js',
  '/town-framing.js': 'sandbox/town-framing.js',
  '/town-scene.js': 'sandbox/town-scene.js',
  '/towns.js': 'skill-engine/towns.js',
  '/town-design.js': 'skill-engine/town-design.js',
  '/town-revision.js': 'sandbox/town-revision.js',
  '/town-landing.js': 'sandbox/town-landing.js',
  '/town-editor.js': 'sandbox/town-editor.js',
  '/town-selection.js': 'sandbox/town-selection.js',
  '/town-designer.js': 'sandbox/town-designer.js',
  '/town-plan.js': 'skill-engine/town-plan.js',
  '/glb.js': 'node_modules/three/examples/jsm/exporters/GLTFExporter.js',
  '/style.css': 'sandbox/style.css',
  '/app.js': 'sandbox/app.js',
  '/assistant.js': 'sandbox/assistant.js',
  '/mockup.js': 'sandbox/mockup.js',
  '/timeline-view.js': 'sandbox/timeline-view.js',
  '/scene.js': 'sandbox/scene.js',
  '/saves.js': 'sandbox/saves.js',
  '/water-advice.js': 'skill-engine/water-advice.js',
  '/water-planner.js': 'skill-engine/water-planner.js',
  '/water-guide.js': 'sandbox/water-guide.js',
  '/water-skills.js': 'skill-engine/water-skills.js',
  '/water-notebook.js': 'sandbox/water-notebook.js',
  '/drafts.js': 'skill-engine/drafts.js',
  '/drafts-panel.js': 'sandbox/drafts-panel.js',
  '/checkpoints.js': 'skill-engine/checkpoints.js',
  '/site-order.js': 'skill-engine/site-order.js',
  '/site-options.js': 'skill-engine/site-options.js',
  '/site-picker.js': 'sandbox/site-picker.js',
  '/river.js': 'skill-engine/river.js',
  '/drawing-fit.js': 'skill-engine/drawing-fit.js',
  '/blueprints.js': 'skill-engine/blueprints.js',
  '/guide.js': 'sandbox/guide.js',
  '/experiment-planner.js': 'skill-engine/experiment-planner.js',
  '/lessons.js': 'skill-engine/lessons.js',
  '/notebook.js': 'sandbox/notebook.js',
  '/advice.js': 'skill-engine/advice.js',
  '/layout-3d.js': 'sandbox/layout-3d.js',
  '/layout-model.js': 'sandbox/layout-model.js',
  '/layout-sketch.js': 'sandbox/layout-sketch.js',
  '/layout-playback.js': 'sandbox/layout-playback.js',
  '/layout-film.js': 'skill-engine/layout-film.js',
  '/layout-advisor.js': 'sandbox/layout-advisor.js',
  '/layout-advice.js': 'skill-engine/layout-advice.js',
  '/layout-planner.js': 'skill-engine/layout-planner.js',
  '/layout-skills.js': 'skill-engine/layout-skills.js',
  '/layout-lesson.js': 'sandbox/layout-lesson.js',
  '/layout-records.js': 'skill-engine/layout-records.js',
  '/layout-shelf.js': 'sandbox/layout-shelf.js',
  '/layout-levels.js': 'sandbox/layout-levels.js',
  '/layout-compare.js': 'sandbox/layout-compare.js',
  '/layout-run.js': 'skill-engine/layout-run.js',
  '/free-layout.js': 'sandbox/free-layout.js',
  '/workshop.js': 'sandbox/workshop.js',
  '/flume-panel.js': 'sandbox/flume-panel.js',
  '/flume.js': 'skill-engine/flume.js',
  '/workbench.js': 'skill-engine/workbench.js',
  '/load-order.js': 'skill-engine/load-order.js',
  '/load-options.js': 'skill-engine/load-options.js',
  '/pier-lab.js': 'sandbox/pier-lab.js',
  '/pier-trial.js': 'skill-engine/pier-trial.js',
  '/load-test.js': 'sandbox/load-test.js',
  '/library.js': 'sandbox/library.js',
  '/sluice.js': 'sandbox/sluice.js',
  '/board-order.js': 'skill-engine/board-order.js',
  '/gate.js': 'skill-engine/gate.js',
  '/engine.js': 'skill-engine/engine.js',
  '/intent.js': 'skill-engine/intent.js',
  '/planner.js': 'skill-engine/planner.js',
  '/icons.js': 'node_modules/lucide/dist/umd/lucide.min.js',
  '/three.js': 'node_modules/three/build/three.module.js',
  '/orbit.js': 'node_modules/three/examples/jsm/controls/OrbitControls.js',
}
async function readPayload(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new RequestError(415, '需要 JSON')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 24576) throw new RequestError(413, '任务描述太长')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new RequestError(400, '请求格式错误')
  }
}
export function createServer({ ask, arenaOptions } = {}) {
  let busy = false
  const requests = []
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    )
    const reply = (code, data) =>
      res
        .writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify(data))
    const url = req.url.split('?')[0]
    const port = req.socket.localPort
    const host = req.headers.host
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host))
      return reply(403, { error: '仅支持本机访问' })
    try {
      if (url === '/api/duel/spar' && req.method === 'POST') {
        if (req.headers.origin !== 'http://' + host || req.headers['x-wbw'] !== 'valley')
          return reply(403, { error: '仅接受沙盘内的指令' })
        return reply(...invite(await readPayload(req), port))
      }
      const handler = handlers.get(url)
      if (handler && req.method === 'POST') {
        if (req.headers.origin !== 'http://' + host || req.headers['x-wbw'] !== 'valley')
          return reply(403, { error: '仅接受沙盘内的指令' })
        const body = await readPayload(req)
        if (busy) throw new RequestError(409, '上一轮规划尚未结束，请稍后再试。')
        while (requests.length && Date.now() - requests[0] >= 60000) requests.shift()
        if (requests.length >= 12) throw new RequestError(429, '每分钟最多提交 12 次规划，请稍等。')
        const ctrl = new AbortController()
        res.once('close', () => {
          if (!res.writableEnded) ctrl.abort()
        })
        busy = true
        try {
          requests.push(Date.now())
          const result = await handler(body, { signal: ctrl.signal, ask })
          if (!res.destroyed) reply(200, result)
        } finally {
          busy = false
        }
        return
      }
      if (req.method !== 'GET' || handler) return reply(405, { error: '方法不支持' })
      if (url === '/api/town-provider') return reply(200, townProvider())
      if (url === '/api/status') return reply(200, await status())
      const file = /^\/flood-stages\/[0-3]-[0-9]{1,2}(?:\.[0-9]{1,2})?\.jpg$/.test(url)
        ? 'models' + url
        : files[url]
      if (typeof file !== 'string') return res.writeHead(404).end()
      const data = await readFile(new URL(file, import.meta.url))
      if (/\.(?:glb|gz|jpg|png)$/.test(file)) {
        res
          .writeHead(200, {
            'Content-Type': file.endsWith('.glb')
              ? 'model/gltf-binary'
              : file.endsWith('.jpg')
                ? 'image/jpeg'
                : file.endsWith('.png') ? 'image/png' : 'application/gzip',
            'Content-Length': data.length,
          })
          .end(data)
        return
      }
      const type = file.endsWith('.json')
        ? 'application/json'
        : file.endsWith('.html')
          ? 'text/html'
          : file.endsWith('.css')
            ? 'text/css'
            : 'text/javascript'
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(data)
    } catch (e) {
      if (res.destroyed) return
      if (e.code === 'ENOENT') return res.writeHead(404).end()
      if (e instanceof RequestError) return reply(e.status, { error: e.message })
      if (e instanceof HarnessError) return reply(502, { error: e.message, code: e.code })
      reply(500, { error: '本地服务异常，请确认已安装依赖并重新启动。' })
    }
  })
  const arena = mountArena(server, {
    onReject: (e) => console.warn('守关裁判', e),
    ...arenaOptions,
  })
  const invite = sparring(arena)
  return server
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 8787)
  createServer().listen(port, '127.0.0.1', () => console.log('万言界 · http://127.0.0.1:' + port))
}
