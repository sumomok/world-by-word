import assert from 'node:assert/strict'
import test from 'node:test'
import { DataTexture, Fog, Group, PerspectiveCamera, Scene } from 'three'
import { createVoyage } from '../sandbox/flood-voyage.js'
import { instances, ship } from '../sandbox/pass-kit.js'
import { createFlood } from '../sandbox/pass-flood.js'
import { historicLots } from '../sandbox/pass-plan.js'
import { createSurge } from '../sandbox/pass-surge.js'

const cell = ({ x0, z0, dx, nx }, x, z) => (x - x0) / dx + ((z - z0) / dx) * nx

function sediment({ nx, nz, dx, depth, silt, deposit, siltExport }) {
  let amount = 0
  for (let i = 0; i < nx * (nz - 1); i++) amount += depth[i] * silt[i] + deposit[i]
  return amount * dx * dx + siltExport
}

test('海船两端相反的横流会使船身偏航，反转水流后偏航方向相反', () => {
  const fleet = new Group()
  const batch = instances(fleet)
  batch.put(ship(0), 0, 0, 41)
  batch.bake()
  let shear = 1
  const voyage = createVoyage(fleet, {
    time: 0,
    sample: (x, z, out) =>
      Object.assign(out, { vx: shear * (z - 41), vz: 0, surface: 0, depth: 2 }),
  })
  const sample = (sign) => {
    shear = sign
    voyage.reset()
    for (let n = 0; n < 24; n++) voyage.step(1 / 30)
    return voyage.boats[0].yaw
  }
  const neutral = sample(0)
  assert.ok(sample(1) > neutral + 0.04)
  assert.ok(sample(-1) < neutral - 0.04)
})

test('闸板从中央向两侧依次失效，闸门流量随破口展开，封闸期间无夹气和悬沙越闸', () => {
  const sim = createFlood()
  const [land, sea] = sim.gates
  sim.step(8)
  assert.equal(sea.aperture, 0)
  assert.equal(sea.discharge, 0)
  assert.ok(sim.air[cell(sim, 8, 24)] > 0.1)
  assert.equal(sim.air[cell(sim, 8, 21)], 0)
  assert.equal(sim.silt[cell(sim, 8, 21)], 0)
  while (!sea.broken && sim.time < 10) sim.step()
  assert.ok(sea.broken && sea.aperture > 0 && sea.aperture < 0.1)
  const first = sea.discharge
  assert.ok(first > 0 && sim.sample(8, 22).vz < 0)
  assert.equal(sim.sample(10, 22).vz, 0)
  for (let i = 0; i < 15; i++) {
    const before = sea.aperture
    sim.step()
    assert.ok(sea.aperture >= before && sea.aperture <= 1)
  }
  assert.equal(sea.aperture, 1)
  assert.ok(sea.discharge > 8 * first && sim.sample(10, 22).vz < -1)
  assert.equal(land.aperture, 0)
  assert.equal(land.discharge, 0)
})

test('水关投入的脉冲示踪剂随流进入河道，返浪携带出海的泥沙单独记账', () => {
  const sim = createFlood()
  const { nx, nz, dx, z0, depth } = sim
  sim.deposit.fill(0) // Isolate transport from local entrainment.
  sim.step(10)
  const origin = cell(sim, 8, 21)
  sim.silt[origin] = 0.93
  const mass = sediment(sim)
  sim.step(1)
  let weight = 0,
    moment = 0
  for (let i = 0; i < depth.length; i++) {
    const load = depth[i] * sim.silt[i]
    weight += load
    moment += load * (z0 + Math.floor(i / nx) * dx)
  }
  assert.ok(moment / weight < 19 && sim.silt[origin] < 0.01)
  assert.ok(Math.abs(sediment(sim) / mass - 1) < 1e-6)
  sim.step(7)
  const edge = nx * (nz - 1)
  sim.silt.fill(0.5, edge - nx, edge)
  const pulse = sediment(sim)
  sim.step(0.3)
  assert.ok(sim.siltExport > 0)
  assert.ok(Math.abs(sediment(sim) / pulse - 1) < 1e-6)
})

test('整场潮水中悬沙与床沙合计守恒，街巷的首波浑水会被后续来流稀释', () => {
  const sim = createFlood()
  const first = sediment(sim)
  const street = cell(sim, -9, 20)
  for (let t = 1; t <= sim.duration; t++) {
    sim.step(1)
    assert.ok(Math.abs(sediment(sim) / first - 1) < 1e-6)
    assert.ok(sim.deposit.every((m) => m >= 0 && Number.isFinite(m)))
    for (const c of [sim.air, sim.silt]) assert.ok(c.every((v) => v >= 0 && v <= 1))
    if (t === 12) {
      assert.ok(sim.silt[street] > 0.4 && sim.air[street] > 0.25)
      assert.equal(sim.silt[cell(sim, 0, 40)], 0)
    }
    if (t === 16) assert.ok(sim.silt[street] < 0.1)
  }
})

test('宅基倒塌只释放一次瓦土，模型复原后逐格复现悬沙和夹气，着色器读取同一份流场', () => {
  const lots = historicLots(),
    sim = createFlood(lots)
  const lot = lots.findIndex(({ x, z }) => Math.abs(x - 14) < 1 && z > 18)
  const home = cell(sim, 14, 19),
    road = cell(sim, -9, 12)
  const run = () => {
    assert.equal(sim.foundations[home], 1)
    sim.step(14)
    const before = sediment(sim)
    sim.collapse(lot)
    assert.equal(sim.foundations[home], 0)
    const after = sediment(sim)
    assert.ok(after > before)
    sim.collapse(lot)
    assert.equal(sediment(sim), after)
    sim.step(2)
    assert.ok(Math.abs(sediment(sim) / after - 1) < 1e-6)
  }
  run()
  const sand = sim.silt.slice(),
    bubbles = sim.air.slice()
  sim.reset()
  run()
  assert.deepEqual(sim.silt, sand)
  assert.deepEqual(sim.air, bubbles)
  const world = new Scene()
  world.fog = new Fog(0xeeeeee, 1, 100)
  const bed = new DataTexture(),
    camera = new PerspectiveCamera()
  const surge = createSurge(world, sim, bed)
  surge.update(0, false, camera)
  const { drift, wake } = world.getObjectByName('东海涌潮').material.uniforms
  assert.equal(drift.value.image.data[road * 4], Math.round(sim.silt[road] * 255))
  assert.ok(wake.value.image.data[road * 4 + 2] >= Math.floor(sim.air[road] * 0.77 * 255))
  surge.dispose()
  bed.dispose()
  assert.equal(world.children.length, 0)
})
