import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene } from 'three'
import { createDamage } from '../sandbox/pass-damage.js'
import { kit, lane } from '../sandbox/pass-kit.js'

const dt = 1 / 30

function experiment(model, surface, vx = 0, shear = 0, type = 'fixture') {
  const sim = {
    sample(x, z, out) {
      return Object.assign(out, { bed: 0, depth: surface, surface, vx, vz: shear * x })
    },
    collapse() {},
  }
  const damage = createDamage(new Scene(), sim, [])
  damage.place(type, 0, model, 0, 0, 0)
  damage.bake()
  const { parts } = damage.sites[0]
  function advance(frames = 1) {
    for (let i = 0; i < frames; i++) damage.step(dt)
  }
  return { damage, parts, advance }
}

test('单侧柱脚失效时，楼板和仍连接的屋脊一同向缺口倾覆，换侧则倾覆方向反转', () => {
  const { damage, parts, advance } = experiment(lane(1, true), 0.95, 0, 0, 'house')
  const roof = parts.get('roof:1')
  const deck = parts.get('deck0')
  for (const side of [-1, 1]) {
    damage.reset()
    advance(12)
    assert.ok(roof.home.equals(roof.position))
    // Force just one failed joint, isolating the gravitational moment
    // from any water velocity or other failures.
    parts.get('post0:' + side).stress = 1
    advance(12)
    assert.equal(damage.detached, 1)
    assert.ok(deck.rotation.z * side < -0.07)
    for (const upper of [roof, parts.get('deck1'), parts.get('ridge')]) {
      assert.ok(!upper.free && upper.stress === 0)
      assert.ok((upper.position.x - upper.home.x) * side > 0.15)
      assert.ok(upper.home.y - upper.position.y > 0.08)
    }
  }
})

test('流向改变会改变整屋预倾方向，干屋面随楼层连续下落，触地后没有穿入河床', () => {
  const { damage, parts, advance } = experiment(lane(1, true), 0.95, 2, 0, 'house')
  const roof = parts.get('roof:1')
  assert.ok(roof.shape.y < roof.half.y * 0.6)
  assert.ok(Math.abs(roof.pitch.x) > 0.1)
  function run() {
    const samples = []
    const prev = roof.position.clone()
    let inherited = false
    for (let i = 0; i < 145; i++) {
      advance()
      if (i === 59) {
        assert.ok(!roof.free && roof.position.x - roof.home.x > 0.1)
        assert.ok(roof.rotation.z < -0.04)
      }
      if (!roof.free && roof.velocity.y < -0.9 && roof.stress === 0) inherited = true
      assert.ok(roof.position.distanceTo(prev) < 0.32)
      prev.copy(roof.position)
      for (const p of parts.values()) if (p.free) assert.ok(p.position.y - p.extent > -1e-6)
      samples.push([...roof.position, ...roof.rotation])
    }
    assert.ok(roof.free && inherited)
    return samples
  }
  const first = run()
  damage.reset()
  assert.deepEqual(run(), first)
  const reverse = experiment(lane(1, true), 0.95, -2, 0, 'house')
  reverse.advance(60)
  const other = reverse.parts.get('roof:1')
  assert.ok(other.position.x - other.home.x < -0.1 && other.rotation.z > 0.04)
})

test('薄片从四米处落下，单帧位移超过板厚也不能穿过已落稳的板件', () => {
  const c = kit(true)
  for (const [i, y] of [0.05, 4].entries()) {
    c.section('window0:1:' + i)
    c.box(0x804020, 0, y, 0, 1, 0.1, 1)
  }
  const { parts, advance } = experiment(c.end('双层薄板'), 0.03)
  const [lower, upper] = parts.values()
  lower.stress = 1
  advance(60)
  assert.ok(lower.sleep && !upper.free)
  upper.stress = 1
  let travel = 0
  for (let i = 0; i < 120; i++) {
    advance()
    travel = Math.max(travel, -upper.velocity.y * dt)
    assert.ok(upper.position.y - upper.extent >= lower.position.y + lower.extent - 0.004)
  }
  assert.ok(travel > 0.2 && lower.sleep && upper.sleep)
  assert.ok(Math.abs(upper.position.y - 0.15) < 0.004)
})

test('漂浮木板在相反剪切流下反向旋转，平水中的最终吃水与密度相符', () => {
  const c = kit(true)
  c.section('door0:1:1')
  c.box(0x804020, 0, 1.5, 0, 1.6, 0.1, 0.45)
  const panel = c.end('漂浮木板')
  for (const shear of [-1.4, 0, 1.4]) {
    const { damage, parts, advance } = experiment(panel, 1, 0, shear)
    const [board] = parts.values()
    const splashes = []
    damage.onSplash = (...args) => splashes.push(args)
    board.stress = 1
    advance(30)
    assert.equal(splashes.length, 1)
    if (shear) assert.ok(board.spin.y * shear < -0.3)
    else assert.equal(board.spin.y, 0)
    advance(180)
    const draft = 1 - board.position.y + board.extent
    assert.ok(!board.sleep && Math.abs(draft - board.density * 2 * board.extent) < 0.002)
  }
})

test('水关闸板保留原接缝高度，埋入河床的部分不在松脱时弹出', () => {
  const c = kit(true)
  c.section('leaf:0:toe')
  c.box(0x804020, 0, -0.6, 0, 0.3, 1.6, 0.12)
  const bed = -0.3
  const sim = {
    gates: [null, { damage: 1, broken: true, brokenAt: 0 }],
    time: 0.5,
    sample: (x, z, out) => Object.assign(out, { bed, depth: 1, surface: bed + 1, vx: 0, vz: -1 }),
  }
  const d = createDamage(new Scene(), sim, [])
  d.place('gate', 1, c.end('水关底板'), 0, 0, 0)
  d.bake()
  const [toe] = d.sites[0].order
  assert.ok(Math.abs(toe.position.y - toe.half.y - bed) < 1e-6)
  assert.ok(Math.abs(toe.position.y + toe.half.y - 0.2) < 1e-6)
  d.step(dt)
  assert.ok(toe.free && Math.abs(toe.position.y - toe.home.y) < 0.05)
  assert.ok(toe.position.y - toe.extent >= bed - 1e-6)
})
