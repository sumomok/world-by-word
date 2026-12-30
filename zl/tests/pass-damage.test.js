import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Raycaster, Scene, Vector3 } from 'three'
import { buildCity } from '../sandbox/pass-city.js'
import { createDamage } from '../sandbox/pass-damage.js'
import { createFlood } from '../sandbox/pass-flood.js'
import { lane } from '../sandbox/pass-kit.js'
import { landmark } from '../sandbox/pass-landmarks.js'
import { historicLots } from '../sandbox/pass-plan.js'

const dt = 1 / 30

test('平潮导出保留门洞，洪潮版有门板、闸木，原几何的分件范围和颜色有效', () => {
  for (const name of ['gate', 'watergate']) {
    const ray = new Raycaster(new Vector3(0.079, 0.73, 4), new Vector3(0, 0, -1))
    const open = landmark(name)
    const sealed = landmark(name, true)
    assert.equal(ray.intersectObject(open).length, 0)
    assert.ok(ray.intersectObject(sealed).length > 0)
    for (const mesh of open.children) assert.equal(mesh.geometry.userData.spans, undefined)
    for (const { geometry } of sealed.children) {
      const { position, color } = geometry.attributes
      assert.ok(color.array.every((c) => c >= 0 && Number.isFinite(c)))
      const spans = geometry.userData.spans
      assert.equal(spans[0].start, 0)
      for (const [i, { start }] of spans.entries()) {
        assert.ok(start % 3 === 0 && start < position.count)
        if (i) assert.ok(start > spans[i - 1].start)
      }
    }
  }
})

test('同一水位下，迎流的里宅先失门窗再失立柱，水面以上的上层因失托下坠', () => {
  const events = []
  let current = 0
  const sim = {
    sample: (x, z, out) =>
      Object.assign(out, { bed: 0, surface: 0.95, depth: 0.95, vx: current, vz: 0 }),
    collapse: (index) => events.push(index),
  }
  const world = new Scene(),
    damage = createDamage(world, sim, [])
  const model = lane(1, true)
  damage.place('house', 3, model, 0, 0, 0)
  damage.bake()
  const site = damage.sites[0]
  const { parts } = site,
    door = parts.get('door0:1:0'),
    roof = parts.get('roof:1')
  const post = parts.get('post0:1')
  const frame = () => {
    damage.step(dt)
    damage.update()
  }
  const run = (n) => {
    for (let i = 0; i < n; i++) frame()
  }
  const matrix = (p) => {
    const { batch, slot } = p.draws[0]
    return batch.mesh.getMatrixAt(slot, new Matrix4()).toArray()
  }
  const start = matrix(door)
  assert.equal(
    world.children.reduce((n, o) => n + o.geometry.attributes.position.count, 0),
    model.children.reduce((n, o) => n + o.geometry.attributes.position.count, 0),
  )
  const weight = post.load
  run(140)
  assert.equal(damage.damaged, 0)
  assert.deepEqual(matrix(door), start)
  damage.reset()
  current = 2
  run(20)
  assert.ok(door.free && !roof.free && !post.free)
  assert.notDeepEqual(matrix(door), start)
  assert.equal(damage.damaged, 1)
  assert.equal(damage.collapsed, 0)
  run(25)
  assert.ok(post.load > weight)
  run(95)
  assert.deepEqual(events, [3])
  assert.ok(roof.free && roof.low > 0.95 && roof.position.y < roof.home.y)
  assert.equal(roof.stress, 0)
  assert.ok(door.position.x > door.home.x + 1)
  const dropped = matrix(door)
  damage.reset()
  assert.equal(damage.detached, 0)
  assert.deepEqual(matrix(door), start)
  run(140)
  assert.deepEqual(dropped, matrix(door))
})

test('陈塘关逐帧联算，海埠、闸门和街巷依次受冲击，只有实际失去主体的宅基改变阻力', () => {
  const lots = historicLots(),
    sim = createFlood(lots),
    world = new Scene()
  const damage = createDamage(world, sim, lots)
  const failures = [],
    collapse = sim.collapse
  sim.collapse = (i) => {
    failures.push(i)
    collapse(i)
  }
  let splashes = 0
  damage.onSplash = (x, y, z, vx, vz, power) => {
    assert.ok([x, y, z, vx, vz, power].every(Number.isFinite) && power > 0 && power <= 1)
    splashes++
  }
  buildCity(world, damage)
  const sites = (kind) => damage.sites.filter((s) => s.type === kind)
  const [gate, sluice] = sites('gate'),
    homes = sites('house')
  assert.equal(homes.length, lots.length)
  assert.equal(sites('bridge').length, 5)
  assert.equal(sites('harbour').length, damage.harbourTotal)
  assert.ok(world.children.filter((o) => o.isBatchedMesh).length < 30)
  const members = damage.sites.flatMap((s) => s.order)
  assert.ok(members.length > 3000)
  for (const p of members) {
    assert.ok(p.seats.every((q) => p.site.order.indexOf(q) < p.site.order.indexOf(p)))
    if (p.kind === 'eave' || p.kind === 'crown') assert.ok(p.half.length() < 1.8)
  }
  function until(t) {
    while (sim.time + dt / 2 < t) {
      sim.step(dt)
      damage.step(dt)
    }
    damage.update()
  }
  until(8)
  assert.ok(damage.harbourDamaged > 0)
  assert.equal(damage.damaged, 0)
  assert.ok(!gate.damaged && !sluice.damaged)
  until(10)
  assert.ok(sluice.damaged && !sluice.collapsed && !gate.damaged)
  assert.ok(sluice.order.filter((p) => p.leaf).every((p) => p.free))
  until(14)
  assert.ok(gate.collapsed && sluice.collapsed && damage.damaged > 0)
  assert.ok(damage.collapsed < damage.damaged)
  const replay = members.filter((p) => p.free).map((p) => p.position.toArray())
  until(sim.duration)
  assert.ok(damage.damaged > 90 && damage.collapsed > 60 && damage.collapsed < damage.damaged)
  assert.equal(damage.collapsed, failures.length)
  assert.deepEqual(new Set(failures), new Set(homes.filter((s) => s.collapsed).map((s) => s.index)))
  assert.ok(
    splashes > 100 &&
      sites('bridge').some((s) => s.collapsed) &&
      sites('fixture').some((s) => s.damaged),
  )
  assert.ok(members.every((p) => [...p.position, ...p.rotation].every(Number.isFinite)))
  assert.ok(members.some((p) => p.sleep && p.density > 1))
  assert.ok(members.some((p) => p.density < 1 && p.free && p.position.y > 3))
  sim.reset()
  damage.reset()
  assert.equal(damage.detached, 0)
  assert.equal(damage.collapsed, 0)
  assert.ok(members.every((p) => p.home.equals(p.position) && !p.free && !p.stress))
  until(14)
  assert.deepEqual(
    members.filter((p) => p.free).map((p) => p.position.toArray()),
    replay,
  )
})
