import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { rigModel } from '../sandbox/town-motion.js'
import { buildRealModel } from '../sandbox/real-models.js'

// Probe the actual scene from street level, under eaves and across open bays.
function inspect(theme, form, check, variant = 0) {
  const entry = towns.find((t) => t.id === theme).buildings.find((b) => b.form === form)
  const root = buildRealModel(theme, { ...entry, variant, accent: '#ff00ff' })
  const ray = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(root)[0]
  const above = (x, z, y = 5) => ray(x, y, z, 0, -1, 0)
  const front = (x, y) => ray(x, y, 2, 0, 0, -1)
  try {
    check({ above, front, ray, root })
  } finally {
    root.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }
}

test('码头有乌篷船、装盐吊臂、悬挂车厢与上船台阶', () => {
  inspect('river', 'dock', ({ above }) => {
    const water = above(0.03, 1.18),
      cover = above(-0.533, 0.732)
    assert.equal(water.object.name, 'water')
    assert.equal(cover.object.name, 'wood')
    assert.ok(cover.point.y > water.point.y + 0.524)
    assert.ok(above(0.019, -0.539, 0.87).point.y < 0.31, '候船处的地板上应留出通道')
  })
  inspect('dune', 'dock', ({ above }) => {
    const hoist = above(0.677, 0.63),
      load = above(0.678, 0.632, 0.822)
    assert.equal(hoist.object.name, 'metal')
    assert.equal(load.object.name, 'stone')
    assert.ok(hoist.point.y > load.point.y + 0.828)
    assert.ok(above(-0.231, 0.708).point.y < load.point.y, '船舱内的盐堆应低于吊箱')
    assert.equal(above(-0.551, -0.56).object.name, 'fabric')
  })
  inspect('snow', 'dock', ({ above, ray }) => {
    assert.equal(above(0.012, 0.419).object.name, 'metal')
    const winch = ray(-0.105, 0.565, -2, 0, 0, 1)
    assert.equal(winch.object.name, 'metal')
    assert.ok(winch.point.z < -0.91, '从栈台后侧能看到缆车绞盘')
  })
  inspect('sky', 'dock', ({ above, front }) => {
    const sail = front(0.088, 1.38)
    assert.equal(sail.object.name, 'fabric')
    assert.ok(sail.point.z > 0.56)
    assert.equal(above(0, 0.871).object.name, 'wood')
    assert.ok(above(-0.461, -0.684).point.y > above(-0.461, -1.069).point.y + 0.39)
  })
})

test('四境门楼留出完整通道，河道、拱顶、雪道和月洞可从街上辨认', () => {
  for (const { id } of towns)
    for (let v = 0; v < 4; v++)
      inspect(
        id,
        'gate',
        ({ above, front, ray }) => {
          for (const x of [-0.248, 0.017, 0.241])
            for (const y of [0.566, 0.789, 0.918]) assert.ok(!front(x, y), id + ' 门扇或门框占用过道')
          const floor = above(0.043, 0.122, 0.892),
            ceiling = ray(0.016, 0.575, 0.09, 0, 1, 0)
          assert.equal(floor.object.name, id === 'river' ? 'water' : 'stone')
          assert.ok(ceiling.point.y - floor.point.y > 1.21, id + ' 门洞净高')
          if (id === 'sky') assert.ok(!front(0.03, 1.629), '月洞应在横梁以下保持开敞')
        },
        v,
      )
  inspect('river', 'gate', ({ front }) => {
    const sluice = front(0, 1.211)
    assert.equal(sluice.object.name, 'wood')
    assert.ok(sluice.point.z < -0.24)
  })
  inspect('dune', 'gate', ({ front }) => {
    assert.equal(front(0.914, 0.854).object.name, 'window')
    assert.equal(front(0.03, 1.74).object.name, 'stone')
  })
  inspect('snow', 'gate', ({ above }) => {
    for (const x of [-0.519, 0.519]) assert.equal(above(x, 0.961).object.name, 'snow')
  })
})

test('高塔以水位标尺和鼓、八面望楼、矿井两载具和悬钟分辨用途', () => {
  inspect('river', 'tower', ({ front, above }) => {
    assert.equal(above(1.136, 0.909).object.name, 'water')
    assert.equal(front(0.034, 3.124).object.name, 'fabric')
    assert.ok(front(1.009, 0.622).point.z > 0.774)
  })
  inspect('dune', 'tower', ({ front }) => {
    assert.equal(front(0.061, 1.819).object.name, 'window')
    assert.ok(!front(-0.363, 3.211), '瞭望层两侧应该通视')
  })
  inspect('snow', 'tower', ({ front, above }) => {
    assert.equal(front(0.346, 0.646).object.name, 'wood')
    assert.equal(front(-0.346, 0.568).object.name, 'metal')
    for (const x of [-0.347, 0.347]) assert.equal(above(x, 0.943, 0.363).object.name, 'rubber')
  })
  inspect('sky', 'tower', ({ front }) => {
    assert.equal(front(-0.129, 0.975).object.name, 'metal')
    assert.equal(front(0.056, 3.106).object.name, 'window')
  })
})

test('各地航标的信号透镜保留独立光色，支承在街道视角可辨', () => {
  const hues = new Set()
  for (const { id } of towns)
    inspect(id, 'beacon', ({ root, front }) => {
      const glow = root.getObjectByName('glow')
      const [lens] = glow.geometry.userData.rotors
      assert.ok(lens && lens.end > lens.start)
      const tint = new T.Color().fromBufferAttribute(glow.geometry.attributes.color, lens.start)
      hues.add(tint.getHexString())
      if (id === 'river') assert.equal(front(0.818, 0.893).object.name, 'metal')
      if (id === 'dune') assert.equal(front(0.717, 0.94).object.name, 'glow')
      if (id === 'snow') assert.ok(!front(0.261, 1.482), '桁架中部保留空隙')
      if (id === 'sky') assert.equal(front(0.118, 1.431).object.name, 'glass')
    })
  assert.equal(hues.size, 4)
})

test('转动机构的轴心、方向与转速保持对齐', () => {
  const cases = [
    [
      'snow',
      'dock',
      [
        [0, 0.592478, -1.057, -1, -9],
        [0.851, 1.770478, 0.439, 1, 12],
      ],
    ],
    ['snow', 'tower', [[0, 3.303, 0.993, 1, -9]]],
    ...towns.map(({ id }) => [
      id,
      'beacon',
      [[0, id === 'river' ? 3.013364 : 3.012, 0, 1, id === 'dune' ? 9 : id === 'sky' ? -6 : 6]],
    ]),
  ]
  for (const [id, form, expected] of cases)
    inspect(id, form, ({ root }) => {
      const joints = rigModel(root)
      assert.equal(joints.length, expected.length)
      for (const [x, y, z, sign, rpm] of expected) {
        const joint = joints.find((j) => j.rpm === rpm)
        assert.ok(joint.node.position.distanceTo(new T.Vector3(x, y, z)) < 1e-5)
        assert.ok(Math.abs((form === 'beacon' ? joint.axis.y : joint.axis.z) - sign) < 1e-7)
      }
    })
})
test('四境通行建筑的 64 个变体接地、可换色，保留模型边界和面数预算', () => {
  for (const { id } of towns)
    for (const form of ['dock', 'gate', 'tower', 'beacon'])
      for (let v = 0; v < 4; v++) {
        const key = [id, form, v].join('/')
        inspect(
          id,
          form,
          ({ root }) => {
            const { min, max } = new T.Box3().setFromObject(root)
            assert.ok(Math.abs(min.y) < 1e-5 && max.y <= 4.5, key)
            assert.ok(Math.max(-min.x, -min.z, max.x, max.z) <= 1.3, key)
            let triangles = 0,
              tinted = false
            for (const mesh of root.children) {
              const { position, normal, color } = mesh.geometry.attributes
              triangles += position.count / 3
              for (let i = 0; i < position.count; i += 3) {
                const n = normal.getX(i) ** 2 + normal.getY(i) ** 2 + normal.getZ(i) ** 2
                if (!(Math.abs(n - 1) < 1e-4)) assert.fail(key + ' 退化面 ' + mesh.name + ' ' + i / 3)
                if (color.getX(i) > 0.35 && color.getY(i) === 0 && color.getZ(i) > 0.35) tinted = true
              }
            }
            assert.ok(triangles > 0 && triangles < 50000, key)
            assert.ok(tinted, key)
          },
          v,
        )
      }
})
