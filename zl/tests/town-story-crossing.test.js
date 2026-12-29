import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildModel } from '../sandbox/town-models.js'
import { illuminateBuilding } from '../sandbox/town-lighting.js'
import { rigModel, poseMotion } from '../sandbox/town-motion.js'

const themes = towns.map((t) => t.id)
function inspect(theme, form, check, variant = 0) {
  const building = towns.find((t) => t.id === theme).buildings.find((b) => b.form === form)
  const model = buildModel(theme, { ...building, variant })
  const mesh = model.children[0]
  model.updateMatrixWorld()
  // Probe in design metres, independent of any height limit on tall spires.
  const cast = (x, y, z, dx, dy, dz) => {
    const origin = new T.Vector3(x, y, z).multiply(mesh.scale)
    const direction = new T.Vector3(dx, dy, dz).multiply(mesh.scale).normalize()
    const hit = new T.Raycaster(origin, direction).intersectObject(model)[0]
    return hit?.point.divide(mesh.scale)
  }
  const top = (x, z) => cast(x, 5, z, 0, -1, 0)?.y
  const front = (x, y) => cast(x, y, 2, 0, 0, -1)?.z
  try {
    check({ model, mesh, cast, top, front })
  } finally {
    model.traverse((o) => o.geometry?.dispose())
    mesh.material.dispose()
  }
}

test('绘本码头、塔楼、信号灯与磨坊四档比例下均落地、单网格、法线有效并独立点灯', () => {
  for (const theme of themes)
    for (const form of ['dock', 'tower', 'beacon', 'mill'])
      for (let variant = 0; variant < 4; variant++)
        inspect(
          theme,
          form,
          ({ model, mesh }) => {
            assert.equal(model.children.length, 1)
            const { position, normal } = mesh.geometry.attributes
            const high = form === 'tower' || form === 'beacon'
            const pagoda = form === 'tower' && (theme === 'river' || theme === 'sky')
            assert.ok(position.count / 3 <= (pagoda ? 10000 : 5500), model.name)
            const { min, max } = new T.Box3().setFromObject(model, true)
            assert.ok(Math.abs(min.y) < 1e-5 && max.y <= (high ? 4.451 : 3.551), model.name)
            assert.ok(Math.max(-min.x, max.x, -min.z, max.z) < 1.301, model.name)
            const n = new T.Vector3()
            for (let i = 0; i < normal.count; i++)
              if (!(Math.abs(n.fromBufferAttribute(normal, i).lengthSq() - 1) < 1e-5))
                assert.fail(model.name + ' 的法线无效')
            const lights = illuminateBuilding(model, theme, 'storybook', 'night')
            assert.ok(lights.length >= 1 && lights.length <= 2, model.name)
            assert.ok(mesh.material.emissiveIntensity > 0)
            assert.deepEqual(illuminateBuilding(model, theme, 'storybook', 'day'), [])
            assert.equal(mesh.material.emissiveIntensity, 0)
            assert.equal(mesh.geometry.attributes.position, position)
          },
          variant,
        )
})

test('四座灯罩在上下承座之间整周旋转，避开灯芯、护栏与立柱', () => {
  for (const theme of themes)
    inspect(theme, 'beacon', ({ mesh }) => {
      const { position: p } = mesh.geometry.attributes
      const [joint] = mesh.geometry.userData.rotors
      assert.deepEqual(joint.axis, [0, 1, 0])
      assert.equal(joint.rpm, theme === 'sky' ? 6 : 3)
      // The whole projected triangle must fit in the free annulus, including
      // the parts of a slat between vertices. Box distance is a lower bound.
      const box = new T.Box3(),
        v = new T.Vector3(),
        axis = new T.Vector3()
      const drum = new T.Box3()
      for (let i = joint.start; i < joint.end; i++) drum.expandByPoint(v.fromBufferAttribute(p, i))
      let seats = 0
      for (let i = 0; i < p.count; i += 3) {
        box.makeEmpty()
        let outer = 0
        for (let j = 0; j < 3; j++) {
          box.expandByPoint(v.fromBufferAttribute(p, i + j))
          outer = Math.max(outer, Math.hypot(v.x, v.z))
        }
        const inner = box.distanceToPoint(axis.set(0, box.min.y, 0))
        if (i >= joint.start && i < joint.end) {
          assert.ok(inner > 0.25 && outer < 0.41, theme)
        } else if (box.max.y > drum.min.y + 1e-5 && box.min.y < drum.max.y - 1e-5) {
          assert.ok(outer < 0.25 || inner > 0.41, theme)
        } else if (inner < 0.25 && outer > 0.41) {
          if (Math.abs(box.max.y - drum.min.y) < 1e-5) seats |= 1
          if (Math.abs(box.min.y - drum.max.y) < 1e-5) seats |= 2
        }
      }
      assert.equal(seats, 3)
    })
})

test('水轮、环锯、灵砂碾的轴端坐实，四档扫掠不越界，入口持续可见，转满一周回到原位', () => {
  for (const [theme, rpm] of [
    ['river', -6],
    ['snow', -12],
    ['sky', 9],
  ])
    for (let variant = 0; variant < 4; variant++)
      inspect(
        theme,
        'mill',
        ({ model, mesh, cast, front }) => {
          const { position: p } = mesh.geometry.attributes
          const [rotor] = mesh.geometry.userData.rotors
          const [x, y] = rotor.pivot
          assert.deepEqual(rotor.axis, [0, 0, 1])
          assert.equal(rotor.rpm, rpm)
          let radius = 0,
            hub = Infinity
          for (let i = rotor.start; i < rotor.end; i++) {
            const r = Math.hypot(p.getX(i) - x, p.getY(i) - y)
            radius = Math.max(radius, r)
            if (r < 0.2) hub = Math.min(hub, p.getZ(i))
          }
          const shaft = cast(x, y, hub + 0.005, 0, 0, -1)
          assert.ok(Math.abs(shaft.z - hub) < 1e-5)
          assert.ok(
            radius > 0.84 && radius < y && x - radius > -0.64 && (radius + x) * mesh.scale.x < 1.3,
          )
          assert.equal(mesh.scale.x, mesh.scale.y)
          const sources = illuminateBuilding(model, theme, 'storybook', 'night')
          assert.ok(sources.length)
          const joints = rigModel(model)
          assert.equal(joints.length, 1)
          const [joint] = joints
          assert.ok(joint.node.children[0].geometry.attributes.uv)
          for (let i = 0; i <= 8; i++) {
            poseMotion(joints, (i * 7.5) / Math.abs(rpm))
            model.updateMatrixWorld()
            const door = front(-0.685, 0.671)
            assert.ok(door > 0.34 && door < 0.46, model.name)
          }
          assert.ok(joint.node.quaternion.angleTo(new T.Quaternion()) < 1e-5)
        },
        variant,
      )
})

test('栈台装卸位可见乌篷桨、吊箱间隙、缆车踏步和船帆，飞舟由双叉托住', () => {
  inspect('river', 'dock', ({ top }) => {
    assert.ok(top(-0.18, 0.725) > 0.761)
    assert.ok(top(-1.075, 1.124) > 0.196)
  })
  inspect('dune', 'dock', ({ cast, top }) => {
    assert.ok(top(0.71, 0.729) > 1.72)
    const deck = cast(0.717, 0.387, 0.729, 0, -1, 0)
    const cargo = cast(0.717, 0.387, 0.729, 0, 1, 0)
    assert.ok(cargo.y - deck.y > 0.24)
  })
  inspect('snow', 'dock', ({ cast }) => {
    for (let i = 0; i < 3; i++) {
      const step = cast(0.02, 0.441, 0.963 - i * 0.162, 0, -1, 0)
      assert.ok(Math.abs(step.y - (0.173 + i * 0.089)) < 1e-4)
    }
  })
  inspect('sky', 'dock', ({ top, cast }) => {
    assert.ok(top(0.28, 0.632) > 2.31)
    for (const s of [-1, 1]) assert.ok(cast(0.563 * s, -1, 0.642, 0, 1, 0).y < 0.01)
    assert.ok(cast(0, -1, 0.642, 0, 1, 0).y > 0.301)
  })
})

test('镇水尺、望远镜、矿斗、檐铃在各自的工作位置，石磨驼四蹄着地', () => {
  inspect('river', 'tower', ({ front }) => {
    for (const y of [0.318, 0.738, 1.158, 1.578]) assert.ok(front(0.916, y) > 1.076)
  })
  inspect('dune', 'tower', ({ front }) => assert.ok(front(0.11, 2.71) > 1.057))
  inspect('snow', 'tower', ({ front }) => {
    assert.ok(front(0.378, 1.11) > 1.119)
    assert.equal(front(0.398, 0.603), undefined)
  })
  inspect('sky', 'tower', ({ front }) => {
    for (const s of [-1, 1]) {
      assert.ok(front(s * 0.934, 0.829) > 0.96)
      assert.ok(front(s * 0.765, 2.052) > 0.79)
    }
  })
  inspect('dune', 'mill', ({ cast }) => {
    for (const [x, z] of [
      [0.064, 1.098],
      [0.644, 1.098],
      [0.206, 0.846],
      [0.502, 0.846],
    ]) {
      assert.ok(Math.abs(cast(x, -1, z, 0, 1, 0).y) < 1e-5)
      assert.ok(Math.abs(cast(x, 0.151, z, 0, -1, 0).y - 0.136) < 1e-5)
    }
  })
})
