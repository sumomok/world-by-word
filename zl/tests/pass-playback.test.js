import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { Group, Matrix4 } from 'three'
import { createServer } from '../server.js'
import { createRun, frameAt, viewpoints } from '../sandbox/flood-sequence.js'
import { createVoyage } from '../sandbox/flood-voyage.js'
import { ship, instances } from '../sandbox/pass-kit.js'

test('水淹陈塘关独立入口及浏览器依赖均在白名单内，平潮页保留滑杆', async (t) => {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const read = async (url) => {
    const res = await fetch(base + url)
    assert.equal(res.status, 200, url)
    return res.text()
  }
  const pass = await read('/pass')
  assert.match(pass, /href="\/flood"/)
  assert.match(pass, /id="level"/)
  const player = await read('/flood?play=0&t=10.9')
  assert.match(player, /id="seek"/)
  assert.match(player, /href="\/pass"/)
  for (const file of [
    'flood.css',
    'flood.js',
    'flood-sequence.js',
    'flood-voyage.js',
    'flood-weather.js',
    'pass-flood.js',
    'pass-surge.js',
    'pass-damage.js',
    'pass-damage-parts.js',
  ])
    assert.ok((await read('/' + file)).length > 0)
})

test('播放速度不影响联算顺序，反向定位和跨帧追算可复现同一结果', () => {
  const log = []
  const tick = (name) => ({
    step(dt) {
      assert.equal(dt, 1 / 30)
      log.push(name)
    },
    reset() {
      log.push('-' + name)
    },
  })
  const run = createRun({ duration: 2, ...tick('流') }, tick('楼'), tick('船'))
  for (let n = 0; n < 48; n++) run.advance(1 / 48)
  assert.equal(run.time, 1)
  const first = log.splice(0)
  assert.equal(first.join(''), '流楼船'.repeat(30))
  run.advance(0)
  assert.deepEqual(log, [])
  run.seek(-4)
  run.advance(0)
  assert.deepEqual(log.splice(0), ['-流', '-楼', '-船'])
  run.seek(1)
  run.advance(0, 0)
  assert.equal(run.target, 1)
  while (run.target !== null) run.advance(0, 0)
  assert.deepEqual(log, first)
  run.seek(Infinity)
  assert.equal(run.target, null)
  run.advance(10)
  assert.ok(run.finished)
  assert.equal(run.time, 2)
  run.seek(0)
  run.advance(0)
  assert.ok(!run.finished)
  assert.equal(run.time, 0)
})

test('镜头从东海移到两闸内侧，画面机位可在停播时独立切换', () => {
  const sim = {
    duration: 60,
    gates: [{ broken: false }, { broken: false }],
    sample: () => ({ surface: 0, depth: 0 }),
  }
  assert.ok(frameAt(0, 0, 1.75, sim).from[2] > 55)
  assert.ok(frameAt(8.8, 0, 1.75, sim).focus[0] > 0)
  assert.ok(frameAt(10.9, 0, 1.75, sim).focus[0] < 0)
  for (const aspect of [0.48, 1, 1.78])
    for (const i of viewpoints.keys()) {
      for (let t = 0; t <= 60; t++) {
        const { from, focus } = frameAt(t, i, aspect, sim)
        assert.ok([...from, ...focus].every(Number.isFinite))
        assert.ok(from[1] > focus[1])
      }
    }
})

test('艏艉水位差会引起船体纵摇，灯笼与乌篷同步运动，重播清除漂移', () => {
  const fleet = new Group(),
    boats = instances(fleet)
  boats.put(ship(3), 1, 0, 32)
  boats.bake()
  const matrix = (mesh) => {
    const value = new Matrix4()
    mesh.getMatrixAt(0, value)
    return value.toArray()
  }
  const initial = matrix(fleet.children[0])
  const sim = {
    time: 3,
    sample: (x, z, o) =>
      Object.assign(o, { surface: 2 + (z - 32) * 0.08, depth: 2, vx: 0.4, vz: -2.5 }),
  }
  const voyage = createVoyage(fleet, sim)
  assert.equal(voyage.boats.length, 1)
  for (let i = 0; i < 60; i++) voyage.step(1 / 30)
  voyage.update()
  const hull = voyage.boats[0]
  assert.ok(hull.y > 1.4 && hull.z < 32 && hull.pitch < 0)
  assert.deepEqual(matrix(fleet.children[0]), matrix(fleet.children[1]))
  assert.notDeepEqual(matrix(fleet.children[0]), initial)
  voyage.reset()
  assert.deepEqual(matrix(fleet.children[0]), initial)
})
