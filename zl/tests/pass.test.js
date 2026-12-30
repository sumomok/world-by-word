import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { Scene } from 'three'
import {
  elevation,
  streetLevel,
  shore,
  wallDistance,
  historicLots,
  strongholds,
  shots,
  inside,
  bridges,
  walkLevel,
  river,
  canal,
  manor,
  pagoda,
} from '../sandbox/pass-plan.js'
import { life } from '../sandbox/pass-life.js'
import { towns } from '../skill-engine/towns.js'
import { createServer } from '../server.js'

test('陈塘关的双水系通海，陆门和水门位于正确的城墙缺口', () => {
  for (let z = -34; z <= 38; z += 0.1) assert.ok(elevation(river(z), z) < 0)
  for (let x = -42; x <= 2.5; x += 0.1) assert.ok(elevation(x, canal(x)) < 0)
  for (const { x, z, type } of strongholds) {
    assert.equal(wallDistance(x, z), 0)
    assert.equal(elevation(x, z) > 0, type === 'gate')
  }
  const tide = [
    [-17, 25],
    [-16, 10],
    [-22, -13],
    [pagoda.x, pagoda.z],
    [manor.x, manor.z],
  ].map(([x, z]) => elevation(x, z))
  assert.ok(tide.every((h, i) => i === 0 || tide[i - 1] < h))
  assert.ok(tide[0] > 0.1 && tide.at(-1) > 3.6)
})
test('城内各宅基地与岸线、城防和相邻房屋留有间距', () => {
  const lots = historicLots()
  assert.ok(lots.length >= 100)
  assert.deepEqual(lots, historicLots())
  lots.forEach(({ x, z, size }, n) => {
    assert.ok(inside(x, z) && shore(x, z) > 2.2 && wallDistance(x, z) >= 3)
    for (const item of lots.slice(0, n))
      assert.ok(Math.hypot(item.x - x, item.z - z) >= 1.53 * (item.size + size))
  })
})
test('五座桥均有走通的行程，桥面高于河床，两端接到陆街', () => {
  for (const b of bridges) {
    const { x, z, turn, span } = b
    assert.ok(elevation(x, z) < 0 && walkLevel(x, z) > streetLevel(x, z) + 0.94)
    for (const side of [-1, 1]) {
      const u = x + Math.cos(turn) * span * 0.5 * side,
        v = z - Math.sin(turn) * span * 0.5 * side
      assert.ok(elevation(u, v) > 0 && Math.abs(walkLevel(u, v) - elevation(u, v)) < 0.06)
    }
  }
  const scene = new Scene(),
    tick = life(scene)
  const people = scene.getObjectByName('市井晨行').children.filter((o) => o.name === '街坊')
  assert.ok(people.length > 30)
  const crossed = new Set()
  for (let time = 0; time < 128; time += 0.5) {
    tick(time, 0)
    for (const p of people) {
      const { x, y, z } = p.position
      assert.ok(p.visible && y > 0 && Number.isFinite(y))
      if (shore(x, z) > 0.42) continue
      const span = bridges.find(
        (b) =>
          Math.abs(b.turn ? x - b.x : z - b.z) < 0.78 &&
          Math.abs(b.turn ? z - b.z : x - b.x) < b.span / 2,
      )
      assert.ok(span)
      crossed.add(span)
    }
  }
  assert.equal(crossed.size, 5)
  tick(0, 3.6)
  assert.ok(people.every((o) => !o.visible || o.position.y > 3.6))
})

function glb(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(4), 2)
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  assert.ok(doc.buffers.every((b) => !b.uri))
  assert.ok((doc.images ?? []).every((img) => Number.isInteger(img.bufferView)))
  return doc
}
test('四境 12 个 GLB 的 288 栋模型均可按编号找到并保留机构动画', async () => {
  for (const town of towns)
    for (const style of ['storybook', 'real', 'tech']) {
      const file = new URL('../models/' + town.id + '-' + style + '.glb', import.meta.url)
      const doc = glb(await readFile(file))
      const ids = doc.nodes.map((n) => n.extras?.id).filter(Boolean)
      assert.deepEqual(ids.sort(), town.buildings.map((b) => b.id).sort())
      assert.ok(doc.animations[0].channels.length)
      assert.deepEqual(doc.extensionsRequired, ['KHR_draco_mesh_compression'])
      if (style !== 'storybook') assert.ok(doc.images.length >= 22)
    }
})
test('展厅、城关、模型下载都从本机白名单服务提供，保留平潮六个机位', async (t) => {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  for (const path of [
    'pass',
    'hall',
    'pass-plan.js',
    'pass-kit.js',
    'pass-land.js',
    'pass-city.js',
    'pass-landmarks.js',
    'pass-life.js',
    'reflector.js',
    'shared-building.js',
    'hall.js',
    'pass.js',
    'pass.css',
    'hall.css',
    'skill-engine/towns.js',
    'skills/model-town/assets/street-dune.json',
    'dune-hall.drawing.json',
    'dune-hall.manifest.json',
    'dune-hall.wanxiang.json',
  ]) {
    const res = await fetch(base + '/' + path)
    assert.equal(res.status, 200, path)
    await res.body.cancel()
  }
  for (const file of ['chentang', 'dune-hall']) {
    const res = await fetch(base + '/' + file + '.glb')
    assert.equal(res.headers.get('content-type'), 'model/gltf-binary')
    const doc = glb(Buffer.from(await res.arrayBuffer()))
    if (file === 'dune-hall') {
      assert.ok(!doc.extensionsRequired?.includes('KHR_draco_mesh_compression'))
      assert.equal(doc.nodes.filter((n) => n.extras?.role).length, 95)
    } else {
      assert.deepEqual(
        doc.cameras.map((c) => c.name),
        shots.map((s) => s[0]),
      )
      assert.equal(doc.scenes[0].extras.lots, historicLots().length)
      assert.equal(doc.scenes[0].extras.tide, 0)
      assert.equal(doc.nodes.filter((n) => n.extras?.form).length, historicLots().length + 24)
    }
  }
  const res = await fetch(base + '/dune-hall.object.json.gz')
  assert.equal(res.headers.get('content-type'), 'application/gzip')
  assert.equal(Buffer.from(await res.arrayBuffer()).readUInt16BE(), 0x1f8b)
  assert.equal((await fetch(base + '/models/pack.mjs')).status, 404)
})
