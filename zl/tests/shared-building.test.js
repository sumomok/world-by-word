import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { modelFor } from '../sandbox/town-kit.js'
import { buildSharedBuilding, describeBuilding, hallDrawing } from '../sandbox/shared-building.js'
import { build, validateRows } from '../skills/shared-building/scripts/build.mjs'

const asset = (suffix) =>
  readFileSync(new URL('../skills/shared-building/assets/dune-hall.' + suffix, import.meta.url))
const drawing = hallDrawing()
const scene = buildSharedBuilding(drawing)
const manifest = describeBuilding(scene)

test('议价厅模型和清单按构件一一对应，导入 Three 后保持尺度和独立外观', () => {
  validateRows(drawing)
  assert.deepEqual(JSON.parse(asset('drawing.json')), drawing)
  assert.deepEqual(JSON.parse(asset('manifest.json')), manifest)
  const imported = new T.ObjectLoader().parse(JSON.parse(gunzipSync(asset('object.json.gz'))))
  assert.deepEqual(describeBuilding(imported), manifest)
  assert.equal(imported.children.length, 95)
  assert.equal(new Set(imported.children.map((o) => o.name)).size, 95)
  assert.equal(manifest.textures, 22)
  assert.equal(manifest.label, JSON.parse(asset('wanxiang.json')).building.name)
  assert.deepEqual(
    manifest.min.map((n) => Math.round(n * 100) || 0),
    [-122, 0, -129],
  )
  assert.deepEqual(
    manifest.max.map((n) => Math.round(n * 100)),
    [122, 355, 130],
  )
  for (const node of imported.children) {
    assert.equal(node.userData.id, node.name)
    assert.ok(node.children.every((o) => o.isMesh && o.geometry.attributes.uv))
  }
  const dome = imported.getObjectByName('cupola-2').children[0].material
  for (const prop of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'])
    assert.equal(dome[prop].image.data.length, 256 * 256 * 4)
})

test('GLB 保留分件层级、编号、角色、面数及全部内嵌纹理', () => {
  const glb = asset('glb')
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(glb.readUInt32LE(4), 2)
  assert.equal(glb.readUInt32LE(8), glb.length)
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  const root = doc.nodes[doc.scenes[doc.scene].nodes[0]]
  assert.equal(root.name, manifest.id)
  const parts = root.children.map((idx) => doc.nodes[idx])
  assert.deepEqual(
    parts.map((p) => p.extras),
    manifest.parts.map(({ id, role, label }) => ({ id, role, label })),
  )
  for (const [i, part] of parts.entries()) {
    const geometry = part.children.flatMap((j) => doc.meshes[doc.nodes[j].mesh].primitives)
    const triangles = geometry.reduce(
      (n, p) => n + doc.accessors[p.indices ?? p.attributes.POSITION].count / 3,
      0,
    )
    assert.equal(triangles, manifest.parts[i].triangles)
  }
  assert.equal(doc.images.length, manifest.textures)
  for (const image of doc.images) {
    assert.equal(image.mimeType, 'image/png')
    assert.ok(doc.bufferViews[image.bufferView].byteLength > 100)
  }
})

function trace(start, end) {
  const a = new T.Vector3(...start),
    b = new T.Vector3(...end)
  const ray = new T.Raycaster(a, b.clone().sub(a).normalize(), 0, a.distanceTo(b))
  return [...new Set(ray.intersectObject(scene, true).map(({ object }) => object.parent.name))]
}

test('12 处门窗后均为真开口，独立选取与移除不会误中相邻构件', () => {
  const paths = [
    ['portal', [0, 0.55, 2], [0, 0.55, -0.1]],
    ['rear-door', [0, 0.6, -2], [0, 0.6, -0.8]],
    ['upper-front', [-0.19, 1.78, 2], [-0.19, 1.78, 0.25]],
    ['upper-back', [-0.42, 1.86, -1], [-0.42, 1.86, -0.55]],
  ]
  for (const [s, prefix] of [
    [-1, 'west'],
    [1, 'east'],
  ]) {
    paths.push(
      [prefix + '-front-light', [s * 0.64, 0.675, 2], [s * 0.64, 0.675, 0.05]],
      [prefix + '-side-shutter', [s * 2, 0.75, -0.42], [s * 0.55, 0.75, -0.42]],
      [prefix + '-rear-shutter', [s * 0.65, 0.735, -2], [s * 0.65, 0.735, -0.75]],
      [prefix + '-upper-light', [s * 0.74 - 0.19, 1.86, -0.27], [s * 0.4 - 0.19, 1.86, -0.27]],
    )
  }
  for (const [id, from, to] of paths) {
    assert.deepEqual(trace(from, to), [id])
    const node = scene.getObjectByName(id)
    const i = scene.children.indexOf(node)
    scene.remove(node)
    try {
      assert.deepEqual(trace(from, to), [])
      assert.equal(scene.children.length, 94)
    } finally {
      scene.add(node)
      scene.children.splice(i, 0, scene.children.pop())
    }
  }
  assert.deepEqual(describeBuilding(scene), manifest)
})

test('四柱、三拱、檐梁和四瓣穹顶均可直接命中，并能看到剖面', () => {
  for (const [i, x] of [-1.01, -0.34, 0.34, 1.01].entries())
    assert.deepEqual(trace([x, 0.52, 2], [x, 0.52, 0.7]), ['arcade-column-' + (i + 1)])
  for (const [i, x] of [-0.67, 0, 0.67].entries())
    assert.deepEqual(trace([x, 1.2, 2], [x, 1.2, 0.68]), ['arcade-arch-' + (i + 1)])
  assert.deepEqual(trace([0, 1.3, 2], [0, 1.3, 0.68]), ['arcade-lintel'])
  assert.deepEqual(trace([1.4, 0.7, 0.05], [0.9, 0.7, 0.05]), ['east-wing-front'])
  for (const i of [1, 2, 3, 4]) {
    const x = -0.19 + (i % 2 ? -0.25 : 0.25)
    const z = -0.04 + (i < 3 ? 0.25 : -0.25)
    const id = 'cupola-' + i
    assert.deepEqual(trace([x, 4, z], [x, 2, z]), [id])
    const node = scene.getObjectByName(id)
    const ray = new T.Raycaster(
      new T.Vector3(-0.19, 2.6, z),
      new T.Vector3(Math.sign(x + 0.19), 0, 0),
      0,
      0.1,
    )
    ray.ray.origin.x -= ray.ray.direction.x * 0.04
    assert.equal(ray.intersectObject(node, true)[0]?.object.name, id + '-section')
  }
})

// Compare expanded tuples rather than vertex counts: a packed GLB may
// correctly reuse coincident vertices with identical UVs, normals and tints.
function trianglesOf(
  geometry,
  start = 0,
  count = geometry.index?.count ?? geometry.attributes.position.count,
) {
  const faces = []
  const channels = Object.values(geometry.attributes)
  for (let i = start; i < start + count; i += 3) {
    const row = []
    for (let j = i; j < i + 3; j++) {
      const k = geometry.index?.getX(j) ?? j
      for (const a of channels)
        for (let c = 0; c < a.itemSize; c++) row.push(a.array[k * a.itemSize + c])
    }
    faces.push(row.join(','))
  }
  return faces
}

test('保留原模型拱券、穹顶、门、遮篷与水罐的每个外表面和顶点属性', () => {
  const ref = JSON.parse(
    readFileSync(new URL('../skills/model-town/assets/street-dune.json', import.meta.url)),
  )
  const compare = new Map([
    [5, 'portal'],
    [6, 'arcade'],
    [12, 'cupola'],
    [15, 'baldachin'],
    [18, 'cistern'],
  ])
  modelFor('dune', { ...ref.buildings[0], style: 'real' }, (i, mesh, start, count) => {
    if (!compare.has(i + 1)) return
    const prefix = compare.get(i + 1)
    const source = trianglesOf(mesh.geometry, start, count)
    const current = scene.children
      .filter((n) => n.name === prefix || n.name.startsWith(prefix + '-'))
      .flatMap((n) =>
        n.children
          .filter((o) => !o.name.endsWith('-section'))
          .flatMap((o) => trianglesOf(o.geometry)),
      )
    assert.deepEqual(current.sort(), source.sort())
    compare.delete(i + 1)
  })
  assert.equal(compare.size, 0)
})

test('另一张图纸独立导出，校验器拒绝重复编号、错位剖分和越界构件', async () => {
  const sample = {
    schema: 'wbw.shared-building',
    version: 1,
    id: 'tiny',
    label: '门架',
    parts: [
      {
        id: 'a54d02c4-3f56-4ae8-93c1-cb0989a46990',
        role: 'column',
        label: '西柱',
        pieces: [['pillar', '#DDA760', -48, 0, 0, 14, 116, 14, 'stone']],
      },
      {
        id: 'east-post',
        role: 'column',
        label: '东柱',
        pieces: [['pillar', '#DDA760', 48, 0, 0, 14, 116, 14, 'stone']],
      },
      {
        id: 'lintel',
        role: 'beam',
        label: '门楣',
        pieces: [['box', '#874A2A', 0, 116, 0, 116, 14, 17, 'wood']],
      },
    ],
  }
  const tmp = mkdtempSync(resolve(tmpdir(), 'building-'))
  try {
    const result = await build(sample, tmp)
    assert.deepEqual(
      result.parts.map((p) => p.id),
      [sample.parts[0].id, 'east-post', 'lintel'],
    )
    assert.equal(readdirSync(tmp).length, 4)
    const imported = JSON.parse(gunzipSync(readFileSync(resolve(tmp, 'tiny.object.json.gz'))))
    assert.equal(imported.object.children[0].userData.id, sample.parts[0].id)
    assert.throws(
      () => buildSharedBuilding({ ...sample, parts: sample.parts.concat(sample.parts[0]) }),
      /重复/,
    )
    const arch = structuredClone(drawing.parts.find((p) => p.cut === 'bays'))
    arch.pieces[0][9] = 90
    assert.throws(() => buildSharedBuilding({ ...sample, parts: [arch] }), /转向/)
    sample.parts[0].pieces[0][2] = 299
    await assert.rejects(build(sample, tmp), /越界/)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
