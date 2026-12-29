// Generate a single offline file. No server, bundler, credentials, API
// handlers, or hard-coded URLs to the developer's machine are included.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { towns } from '../skill-engine/towns.js'
import { looks } from '../skill-engine/town-plan.js'
import { modelFor } from '../sandbox/town-kit.js'
import { hasMotion } from '../sandbox/town-motion.js'

const project = fileURLToPath(new URL('../', import.meta.url))
const read = (path) => readFile(resolve(project, path), 'utf8')
const { version } = JSON.parse(await read('package.json'))
const b64 = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
const escapeJSON = (value) => JSON.stringify(value).replaceAll('<', '\\u003c')
export async function buildGallery(withPhotos = false) {
  const imports = { three: b64(await read('node_modules/three/build/three.module.min.js')) }
  // Relative imports need stable bare specifiers inside data: modules. Discover
  // only the browser renderer's dependency tree. The studio never imports town.js.
  const files = {
    'towns.js': 'skill-engine/towns.js',
    'town-plan.js': 'skill-engine/town-plan.js',
    'glb.js': 'node_modules/three/examples/jsm/exporters/GLTFExporter.js',
  }
  async function add(name) {
    if (!/^[a-z-]+\.js$/.test(name)) throw Error('意外模块 ' + name)
    const key = 'gallery/' + name
    if (Object.hasOwn(imports, key)) return
    imports[key] = ''
    const deps = new Set()
    const code = (await read(files[name] ?? 'sandbox/' + name)).replace(
      /(\bfrom\s+|\bimport\(\s*)(["'])\.\/([a-z-]+\.js)\2/g,
      (_, prefix, q, leaf) => {
        deps.add(leaf)
        return prefix + q + 'gallery/' + leaf + q
      },
    )
    imports[key] = b64(code)
    for (const leaf of deps) await add(leaf)
  }
  await add('town-studio.js')

  const catalogue = {}
  for (const t of towns)
    for (const style of Object.keys(looks)) {
      const plate =
        withPhotos && JSON.parse(await read('.runtime/preview-' + t.id + '-' + style + '.json'))
      for (const b of t.buildings) {
        const model = modelFor(t.id, { ...b, style })
        const entry = { faces: 0, moving: hasMotion(model) }
        model.traverse((o) => {
          if (!o.isMesh) return
          entry.faces += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3
          o.geometry.dispose()
          o.material.dispose()
        })
        if (plate) {
          const item = plate.row.find((r) => r.id === b.id)
          if (
            entry.faces !== item?.faces ||
            !/^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i.test(item.picture)
          )
            throw Error('缩略图与模型不一致 ' + b.id + ' ' + style)
          entry.image = item.picture
        }
        catalogue[b.id + '-' + style] = entry
      }
    }
  const template = await read('gallery/index.html')
  const replacements = {
    LICENSE:
      (await read('node_modules/three/LICENSE')) + '\n' + (await read('node_modules/lucide/LICENSE')),
    VERSION: version,
    STYLE: (await read('gallery/style.css')) + '\n' + (await read('sandbox/town-studio.css')),
    MAP: escapeJSON({ imports }),
    ICONS: b64(await read('node_modules/lucide/dist/umd/lucide.min.js')),
    CATALOGUE: escapeJSON(catalogue),
    SCRIPT: await read('gallery/gallery.js'),
  }
  const html = template.replace(/@@([A-Z]+)@@/g, (_, name) => replacements[name] ?? '')
  return { html, catalogue }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const withPhotos = process.argv.includes('--previews')
  const dest = resolve(
    project,
    withPhotos ? '.runtime/四境营造-三维图鉴.html' : '.runtime/四境营造-轻量图鉴.html',
  )
  const { html, catalogue } = await buildGallery(withPhotos)
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, html)
  console.log(
    dest,
    Object.keys(catalogue).length + ' 款造型',
    Object.values(catalogue).filter((o) => o.moving).length + ' 款可动',
    Math.round(Buffer.byteLength(html) / 1024) + ' KiB',
  )
}
