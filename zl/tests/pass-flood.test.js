import assert from 'node:assert/strict'
import test from 'node:test'
import { createFlood } from '../sandbox/pass-flood.js'
import { historicLots, inside, manor, pagoda } from '../sandbox/pass-plan.js'

test('首浪从东海传来，封闸时城内守平潮，破口后先灌河再进街巷', () => {
  const sim = createFlood()
  const [gate, sluice] = sim.gates
  const { nx, dx, x0, z0, bed, depth } = sim
  sim.step(4)
  assert.ok(sim.sample(8, 42).surface > 1)
  assert.ok(sim.sample(8, 42).vz < -1)
  assert.equal(sim.sample(8, 23).surface, 0)
  sim.step(4)
  assert.ok(sim.sample(8, 23).surface > 2)
  assert.ok(sluice.damage > 0 && !sluice.broken && !gate.broken)
  for (let i = 0; i < depth.length; i++) {
    const x = x0 + (i % nx) * dx,
      z = z0 + Math.floor(i / nx) * dx
    if (inside(x, z)) assert.equal(depth[i], Math.max(0, -bed[i]))
  }
  sim.step(2)
  assert.ok(sluice.broken && sluice.brokenAt > 8 && sluice.damage === 1)
  assert.ok(gate.damage > 0 && !gate.broken && gate.brokenAt === null)
  assert.ok(sim.sample(8, 21).vz < -2)
  assert.equal(sim.sample(-9, 20).depth, 0)
  sim.step(2)
  assert.ok(gate.broken && gate.brokenAt > sluice.brokenAt && gate.damage === 1)
  assert.ok(sim.sample(-9, 20).vz < -2)
  assert.equal(sim.sample(-9, 10).depth, 0)
  sim.step(6)
  assert.ok(sim.sample(-9, 10).depth > 0.1)
  assert.ok(sim.sample(3, 2).surface > 0.5)
  assert.ok(sim.sample(-22, -3).surface < 0.02)
  sim.step(6)
  assert.ok(sim.sample(-22, -3).vx < -0.5)
  assert.ok(sim.inundation > 0.2 && sim.inundation < 0.5)
  assert.equal(sim.sample(manor.x, manor.z).depth, 0)
  assert.equal(sim.sample(pagoda.x, pagoda.z).depth, 0)
})

test('两轮海涌到全城淹没期间，水深非负且蓄水量变化仅来自海侧通量', () => {
  const sim = createFlood()
  const { nx, nz, dx, depth, vx, vz } = sim
  // Exclude the prescribed offshore reservoir from the integrated volume.
  const edge = nx * (nz - 1)
  function stored() {
    let h = 0
    for (let i = 0; i < edge; i++) h += depth[i]
    return h * dx * dx
  }
  let water = stored()
  for (let frame = 1; frame <= sim.duration * 30; frame++) {
    sim.step(1 / 30)
    for (let i = edge; i < depth.length; i++) water -= (vz[i] * depth[i] * dx) / 30
    if (frame % 30) continue
    assert.ok(Math.abs(stored() - water) < 1e-6 * water)
    assert.ok(depth.every((h) => h >= 0 && h < 9))
    assert.ok(vx.every(Number.isFinite) && vz.every(Number.isFinite))
    assert.ok(sim.inundation >= 0 && sim.inundation <= 1)
  }
  assert.equal(sim.time, sim.duration)
  assert.equal(sim.inundation, 1)
  assert.ok(sim.sample(manor.x, manor.z).depth > 0.5)
  assert.ok(sim.sample(pagoda.x, pagoda.z).depth > 1)
  const end = depth.slice()
  sim.step(10)
  assert.deepEqual(depth, end)
})

test('受损民居改变局部阻力，复原后再次播放可逐格重现', () => {
  const lots = historicLots()
  const sim = createFlood(lots)
  const target = lots.findIndex((p) => p.z > 18 && Math.abs(p.x - 14) < 1)
  assert.ok(target >= 0)
  const { x, z } = lots[target]
  const speed = () => {
    const p = sim.sample(x, z)
    return Math.hypot(p.vx, p.vz)
  }
  sim.step(22)
  const intact = speed(),
    reference = sim.depth.slice()
  sim.reset()
  sim.step(20)
  sim.collapse(target)
  sim.step(2)
  assert.ok(speed() > intact * 1.3)
  sim.reset()
  assert.equal(sim.inundation, 0)
  assert.ok(sim.gates.every((g) => !g.broken && g.damage === 0 && g.brokenAt === null))
  for (let frame = 0; frame < 660; frame++) sim.step()
  assert.deepEqual(sim.depth, reference)
})

test('采样保留世界坐标方向、双线性插值和海面边界条件', () => {
  const sim = createFlood([])
  const { nx, nz, dx, x0, z0 } = sim
  sim.step(5)
  const x = 8,
    z = 36
  const p = {}
  assert.equal(sim.sample(x + dx / 2, z + dx / 2, p), p)
  const corners = [
    sim.sample(x, z),
    sim.sample(x + dx, z),
    sim.sample(x, z + dx),
    sim.sample(x + dx, z + dx),
  ]
  for (const key of ['bed', 'depth', 'vx', 'vz', 'surface']) {
    assert.ok(Math.abs(p[key] - corners.reduce((s, v) => s + v[key], 0) / 4) < 1e-6)
  }
  assert.deepEqual(sim.sample(200, 200), sim.sample(x0 + dx * (nx - 1), z0 + dx * (nz - 1)))
  assert.deepEqual(sim.sample(-200, -200), sim.sample(x0, z0))
})
