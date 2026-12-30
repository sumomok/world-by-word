// Reuse the town's renderer and PNG writer. No browser or API key required.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { crc32, gzipSync } from 'node:zlib'
import {
  buildSharedBuilding,
  describeBuilding,
  hallDrawing,
} from '../../../sandbox/shared-building.js'
import { readPlan } from '../../../skill-engine/town-plan.js'
import { withNodeGlb } from '../../model-town/scripts/node-glb.mjs'

export function validateRows(drawing) {
  if (!Array.isArray(drawing?.parts) || !drawing.parts.length || drawing.parts.length > 192)
    throw Error('需要 1 至 192 个构件。')
  const rows = drawing.parts.flatMap((p) => p.pieces)
  if (rows.length > 256 || !rows.some((row) => row?.[3] === 0))
    throw Error('最多 256 个零件且需要接地。')
  for (let i = 0; i < rows.length; i += 48) {
    readPlan({
      version: 1,
      theme: 'dune',
      buildings: [{ id: 'dune-hall', x: 0, z: 0, parts: rows.slice(i, i + 48) }],
    })
  }
}

// ObjectLoader uses random UUIDs by default. Give the same source repeatable
// references in the file, without mutating Three's live shared swatches.
export function objectBytes(root) {
  const refs = new Map()
  const prefix = crc32(JSON.stringify(root.userData)).toString(16).padStart(8, '0')
  const text = JSON.stringify(root.toJSON(), (key, value) => {
    // A user's id may itself look like a UUID. It is the join key across
    // GLB, manifest and game, and must never be rewritten as a Three ref.
    if (key === 'id' || key === 'name' || key === 'label') return value
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value))
      return value
    if (!refs.has(value))
      refs.set(value, prefix + '-0000-4000-8000-' + refs.size.toString(16).padStart(12, '0'))
    return refs.get(value)
  })
  return gzipSync(text)
}

export async function build(drawing, output) {
  validateRows(drawing)
  const root = buildSharedBuilding(drawing)
  const manifest = describeBuilding(root)
  const glb = await withNodeGlb((Exporter) => new Exporter().parseAsync(root, { binary: true }))
  const object = objectBytes(root)
  await mkdir(output, { recursive: true })
  const save = (suffix, data) => writeFile(resolve(output, drawing.id + suffix), data)
  const json = (value) => JSON.stringify(value, null, 2) + '\n'
  await save('.glb', glb)
  await save('.manifest.json', json(manifest))
  await save('.object.json.gz', object)
  await save('.drawing.json', json(drawing))
  return manifest
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, out] = process.argv.slice(2)
  if (file && file !== '-' && !out) throw Error('请在自定义图纸后指定输出目录。')
  const dir = out ? resolve(out) : fileURLToPath(new URL('../assets/', import.meta.url))
  const drawing = file && file !== '-' ? JSON.parse(await readFile(file, 'utf8')) : hallDrawing()
  const { id, parts, triangles, textures } = await build(drawing, dir)
  console.log(JSON.stringify({ id, parts: parts.length, triangles, textures, directory: dir }))
}
