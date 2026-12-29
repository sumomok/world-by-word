import http from 'node:http'
import { readFile } from 'node:fs/promises'

const files = {
  '/': 'sandbox/index.html',
  '/style.css': 'sandbox/style.css',
  '/app.js': 'sandbox/app.js',
  '/scene.js': 'sandbox/scene.js',
  '/engine.js': 'skill-engine/engine.js',
  '/icons.js': 'node_modules/lucide/dist/umd/lucide.min.js',
  '/three.js': 'node_modules/three/build/three.module.js',
  '/orbit.js': 'node_modules/three/examples/jsm/controls/OrbitControls.js',
}
const port = Number(process.env.PORT || 8787)
http
  .createServer(async (req, res) => {
    const file = files[req.url.split('?')[0]]
    if (typeof file !== 'string') return res.writeHead(404).end()
    try {
      const data = await readFile(new URL(file, import.meta.url))
      const type = file.endsWith('.html')
        ? 'text/html'
        : file.endsWith('.css')
          ? 'text/css'
          : 'text/javascript'
      res
        .writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache' })
        .end(data)
    } catch {
      res.writeHead(500).end('Run npm ci inside zl first.')
    }
  })
  .listen(port, '127.0.0.1', () => console.log('万言界 · http://127.0.0.1:' + port))
