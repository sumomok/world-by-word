// Static, low-tide rendition of the interactive /pass scene. No DOM or GPU.
import { writeFile } from 'node:fs/promises'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, draco } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { withNodeGlb } from '../skills/model-town/scripts/node-glb.mjs'
import { buildCity } from '../sandbox/pass-city.js'
import { mountains, relief } from '../sandbox/pass-land.js'
import { towns } from '../skill-engine/towns.js'
import {
  generator,
  roads,
  smooth,
  shore,
  shots,
  manor,
  pagoda,
  wall,
  bridges,
  strongholds,
} from '../sandbox/pass-plan.js'
const { abs, min, max, floor, ceil, sin, cos, hypot, PI } = Math
const mist = new T.Color(0xc7d7cd)

function swatch(data, n) {
  const map = new T.DataTexture(data, n, n)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// The player uses two canvases to draw roads and contact shadows. Rasterize
// the same footprints in plane UVs, leaving the relief geometry intact.
function mainland(contacts) {
  const { terrain, colors } = relief()
  const { position, uv } = terrain.attributes
  const span = terrain.parameters.width,
    n = 2048
  const bytes = new Uint8Array(4 * n * n).fill(255)
  const distance = new Float32Array(n * n).fill(1)
  const rnd = generator(3108)
  function paint(x, z, r, s, draw) {
    const u = (x / span + 0.5) * n,
      v = (0.5 - z / span) * n
    const dx = (r * n) / span,
      dy = (s * n) / span
    const x0 = max(0, floor(u - dx)),
      x1 = min(n, ceil(u + dx))
    const y0 = max(0, floor(v - dy)),
      y1 = min(n, ceil(v + dy))
    for (let j = y0; j < y1; j++)
      for (let i = x0; i < x1; i++) {
        draw(i + j * n, ((i + 0.5 - u) * span) / n, ((v - j - 0.5) * span) / n)
      }
  }
  for (const [w, path] of roads) {
    for (let j = 1; j < path.length; j++) {
      const [x, z] = path[j - 1],
        [u, v] = path[j]
      const len = hypot(u - x, v - z)
      if (!len) continue
      const a = (u - x) / len,
        b = (v - z) / len,
        pad = w / 2 + 0.3
      paint((x + u) / 2, (z + v) / 2, abs(u - x) / 2 + pad, abs(v - z) / 2 + pad, (id, dx, dz) => {
        const t = dx * a + dz * b,
          lateral = dx * b - dz * a
        const d = hypot(max(0, abs(t) - len * 0.5), lateral) - w / 2
        if (d > 0.19 || d >= distance[id]) return
        distance[id] = d
        const tile = (t + len / 2) * 4.17
        const light = (0.91 + 0.09 * rnd()) * (tile - floor(tile) < 0.13 ? 0.86 : 1)
        const rgb = d < 0 ? [239, 226, 201] : d < 0.11 ? [156, 148, 132] : [186, 181, 162]
        for (let k = 0; k < 3; k++) bytes[4 * id + k] = rgb[k] * light
      })
    }
  }
  const c = new T.Color(),
    chalk = new T.Color('#faf5e8')
  for (let i = 0; i < position.count; i++) {
    const id = min(n - 1, floor(n * uv.getX(i))) + n * min(n - 1, floor(n * uv.getY(i)))
    const strength = 0.97 * smooth(0.2, -0.07, distance[id])
    c.fromArray(colors, 3 * i)
      .lerp(chalk, strength)
      .multiplyScalar(0.91)
      .toArray(colors, 3 * i)
  }
  for (const [x, z, w, d, turn] of contacts) {
    const a = cos(turn),
      b = sin(turn),
      r = hypot(w, d) / 2 + 0.88
    paint(x, z, r, r, (id, dx, dz) => {
      const edge = max(abs(dx * a - dz * b) - w / 2, abs(dx * b + dz * a) - d / 2)
      const shade = 1 - 0.54 * smooth(0.68, -0.12, edge)
      for (let k = 0; k < 3; k++) bytes[4 * id + k] *= shade
    })
  }
  const mesh = new T.Mesh(
    terrain,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      map: swatch(bytes, n),
    }),
  )
  mesh.name = '九湾河流域'
  return mesh
}

// Bake the estuary's depth gradient and a seamless rippled surface; reflection,
// time and sea level are live viewer controls, not part of the GLB.
function lowTide() {
  const geo = new T.PlaneGeometry(360, 360, 240, 240).rotateX(-PI / 2)
  const { position, uv } = geo.attributes
  const colors = new Float32Array(position.count * 3)
  const jade = new T.Color('#60b7a8'),
    bay = new T.Color('#3d8e9d'),
    foam = new T.Color('#9dd7c9')
  const tint = new T.Color()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i)
    const edge = max(abs(x), abs(z)) < 70 ? smooth(-1.55, 0.38, shore(x, z)) : 0
    tint
      .copy(jade)
      .lerp(bay, smooth(18, 59, z))
      .lerp(foam, edge * 0.89)
      .lerp(mist, smooth(68, 173, hypot(x, z)))
      .toArray(colors, i * 3)
    uv.setXY(i, uv.getX(i) * 19, uv.getY(i) * 19)
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  const n = 512,
    bytes = new Uint8Array(4 * n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = (2 * PI * i) / n,
        v = (2 * PI * j) / n
      const long = sin(u * 5 + v * 14 + 1.65 * sin(v * 5 - u * 3))
      const small = cos(v * 29 - u * 9 + 1.9 * sin(u * 11 + v * 5) + long)
      const crest = sin(u * 22 - v * 63 + 2.9 * small)
      const level = 217 + floor(12 * long + 8 * small + 6 * crest)
      const glint = max(0, small + crest - 1.32) * 35
      const k = 4 * (j * n + i)
      bytes[k] = bytes[k + 1] = bytes[k + 2] = min(255, level + glint)
      bytes[k + 3] = 255
    }
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      map: swatch(bytes, n),
      roughness: 0.31,
      metalness: 0.06,
    }),
  )
  mesh.name = '东海潮面'
  return mesh
}

// A player draw call can contain all the roofs or windows in a district.
// Restore one movable parent per building at its exact Float32 plot centre.
const lotKey = (x, z) => Math.fround(x) + '/' + Math.fround(z)
function addressBook(lots) {
  const names = new Map(towns.find((t) => t.id === 'river').buildings.map((b) => [b.form, b.name]))
  const sites = new Map()
  function add({ x, z }, name, form) {
    sites.set(lotKey(x, z), { name, form })
  }
  for (const p of lots) add(p, names.get(p.form) ?? '水巷里宅', p.form)
  add(manor, '李府', 'manor')
  add(pagoda, '镇海塔', 'pagoda')
  for (const [x, z] of wall) add({ x, z }, '城角望楼', 'tower')
  for (const g of strongholds) add(g, g.type === 'gate' ? '陈塘关门楼' : '水关', g.type)
  for (const b of bridges) add(b, '石拱桥', 'bridge')
  return sites
}

// Replace EXT_mesh_gpu_instancing and its non-portable _COLOR_0 attribute.
// Bake tiny untiled bricks and rocks into batches, keep larger meshes shared.
function expand(source, sites) {
  const matrix = new T.Matrix4(),
    tint = new T.Color()
  const bake = source.count > 80 && !source.material.map && !source.geometry.attributes.color
  const result = new T.Group(),
    materials = new Map(),
    pieces = []
  result.name = source.name || (source.geometry.type === 'BoxGeometry' ? '街区台基与城垣' : '岸边小景')
  result.userData = { copies: 0 }
  source.updateMatrix()
  result.applyMatrix4(source.matrix)
  const onGrid = source.parent.isScene && source.matrix.equals(new T.Matrix4())
  for (let i = 0; i < source.count; i++) {
    source.getMatrixAt(i, matrix)
    if (source.instanceColor) source.getColorAt(i, tint)
    if (bake) {
      const geo = source.geometry.clone().applyMatrix4(matrix)
      const count = geo.attributes.position.count
      const colors = new T.BufferAttribute(new Float32Array(3 * count), 3)
      for (let j = 0; j < count; j++) colors.setXYZ(j, tint.r, tint.g, tint.b)
      geo.setAttribute('color', colors)
      geo.deleteAttribute('uv')
      pieces.push(geo)
    } else {
      const key = tint.getHex()
      if (!materials.has(key)) {
        const mat = source.material.clone()
        mat.color.multiply(tint)
        if (source.name === 'window') {
          mat.emissive.set(0x431906)
          mat.emissiveIntensity = 0.17
        }
        materials.set(key, mat)
      }
      const mesh = new T.Mesh(source.geometry, materials.get(key))
      const site = sites.get(lotKey(matrix.elements[12], matrix.elements[14]))
      if (site && onGrid) {
        if (!site.group) {
          site.group = new T.Group()
          site.group.name = site.name
          site.group.userData = { form: site.form, copies: 0 }
          site.group.applyMatrix4(matrix)
          site.group.quaternion.normalize()
          source.parent.add(site.group)
          site.transform = matrix.clone()
        }
        if (site.transform.equals(matrix)) {
          mesh.name = source.name
          site.group.add(mesh)
          site.group.userData.copies++
          continue
        }
      }
      matrix.decompose(mesh.position, mesh.quaternion, mesh.scale)
      mesh.quaternion.normalize()
      result.add(mesh)
      result.userData.copies++
    }
  }
  if (bake) {
    const mat = source.material.clone()
    mat.vertexColors = true
    result.add(new T.Mesh(mergeGeometries(pieces), mat))
    result.userData.copies = source.count
  }
  if (result.children.length) source.parent.add(result)
  source.removeFromParent()
}

const world = new T.Scene()
world.name = '陈塘关 · 九湾入海'
const { lots, contacts } = buildCity(world)
world.userData = { tide: 0, lots: lots.length }
const instances = []
const sites = addressBook(lots)
world.traverse((o) => {
  if (o.isInstancedMesh) instances.push(o)
})
for (const mesh of instances) expand(mesh, sites)
world.add(mainland(contacts), lowTide())
mountains(world)
// Replace the live scene fog with a subtle atmospheric tint on distant ridges.
const ridge = world.getObjectByName('海上层峦')
ridge.material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
const { position, color } = ridge.geometry.attributes
const mountainColor = new T.Color()
for (let i = 0; i < position.count; i++) {
  const distance = hypot(position.getX(i), position.getZ(i))
  mountainColor
    .fromBufferAttribute(color, i)
    .lerp(mist, 0.77 * smooth(40, 138, distance))
    .toArray(color.array, 3 * i)
}
for (const [name, caption, target, eye] of shots) {
  const camera = new T.PerspectiveCamera(34, 16 / 9, 0.15, 470)
  camera.name = name
  camera.userData = { caption }
  camera.position.set(...eye)
  camera.lookAt(...target)
  world.add(camera)
}
world.updateMatrixWorld(true)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
})
const raw = await withNodeGlb((Exporter) => new Exporter().parseAsync(world, { binary: true, trs: true }))
const doc = await io.readBinary(raw)
for (const node of doc.getRoot().listNodes()) node.getCamera()?.setName(node.getName())
await doc.transform(
  dedup(),
  draco({ quantizePosition: 16, quantizeNormal: 10, quantizeColor: 10, quantizeTexcoord: 14 }),
)
const bytes = await io.writeBinary(doc)
const root = (await io.readBinary(bytes)).getRoot()
const copies = root.listNodes().reduce((n, m) => n + (m.getExtras().copies ?? 0), 0)
const expected = instances.reduce((n, m) => n + m.count, 0)
const buildings = root.listNodes().filter((n) => n.getExtras().form && n.listChildren().length)
for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) {
    const vertices = primitive.getAttribute('POSITION').getCount()
    const triangles = primitive.getIndices().getArray()
    if (!vertices || !triangles.length || triangles.length % 3 || triangles.some((i) => i >= vertices))
      throw Error('导出网格的三角面索引无效')
    for (const attribute of primitive.listAttributes())
      if (attribute.getCount() !== vertices || !attribute.getArray().every(Number.isFinite))
        throw Error('导出网格的顶点数据无效')
  }
}
if (
  copies !== expected ||
  buildings.length !== sites.size ||
  shots.some(([name]) => !root.listCameras().some((cam) => cam.getName() === name)) ||
  root.listExtensionsUsed().some((e) => e.extensionName === 'EXT_mesh_gpu_instancing') ||
  root.listTextures().some((t) => !t.getImage()?.length) ||
  root.listNodes().some((node) => !node.getWorldMatrix().every(Number.isFinite))
)
  throw Error('陈塘关导出复验失败')
console.log({
  lots: lots.length,
  buildings: buildings.length,
  copies,
  cameras: root.listCameras().length,
  meshes: root.listMeshes().length,
  images: root.listTextures().length,
  raw: raw.length,
  bytes: bytes.length,
})
if (bytes.length > 25_000_000) throw Error('模型超过大小预算')
await writeFile(new URL('chentang.glb', import.meta.url), bytes)
