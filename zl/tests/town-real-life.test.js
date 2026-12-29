import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { illuminateBuilding } from '../sandbox/town-lighting.js'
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

test('民居的洗衣台、外廊梯、柴棚和架空露台可从街角辨认', () => {
  inspect('river', 'house', ({ front, above }) => {
    assert.equal(above(0.582, 1.117).object.name, 'water')
    assert.equal(front(-0.689, 0.914).object.name, 'fabric')
    const window = front(0.056, 0.94)
    assert.equal(window.object.name, 'window')
    assert.ok(window.point.z < -0.79, '推开的门扇应让出通向后窗的视线')
  })
  inspect('dune', 'house', ({ above }) => {
    let height = 0
    for (const z of [0.864, 0.59, 0.31, 0.03, -0.25, -0.52]) {
      const step = above(0.787, z)
      assert.equal(step.object.name, 'stone')
      assert.ok(step.point.y > height + 0.17)
      height = step.point.y
    }
    assert.ok(height > 1.2, '楼梯应通往二层露台')
  })
  inspect('snow', 'house', ({ above, front }) => {
    assert.equal(above(-0.744, 0.914).object.name, 'snow')
    assert.equal(above(0.063, -1.14, 0.8).object.name, 'snow')
    assert.equal(front(0, 0.525).object.name, 'wood')
  })
  inspect('sky', 'house', ({ above, front }) => {
    assert.ok(above(-0.157, 0.451).point.y > above(-0.157, 1.074).point.y + 0.46)
    const rear = front(-0.137, 1.424)
    assert.equal(rear.object.name, 'window')
    assert.ok(rear.point.z < -0.71)
  })
})
test('四处营帐分别可见锣鼓、待客茶具、勘探工具和卧榻', () => {
  inspect('river', 'tent', ({ front, above }) => {
    assert.equal(front(-0.539, 0.61).object.name, 'metal')
    assert.equal(front(0.536, 0.565).object.name, 'paint')
    assert.equal(above(0.05, 0.191, 0.753).object.name, 'fabric')
  })
  inspect('dune', 'tent', ({ front, above }) => {
    assert.ok(front(0.212, 0.59).point.z < -0.8, '开敞的帐口能看见后帘')
    assert.equal(above(0.184, -0.293, 0.439).object.name, 'metal')
  })
  inspect('snow', 'tent', ({ front, above }) => {
    assert.equal(front(0.017, 0.311).object.name, 'glow')
    assert.equal(above(0.967, 0.42).object.name, 'metal')
    assert.ok(above(0.18, -0.524).point.y > 1.7, '排烟管应高于帐篷')
  })
  inspect('sky', 'tent', ({ front, above }) => {
    assert.equal(above(-0.395, -0.176, 0.665).object.name, 'fabric')
    assert.equal(front(0.325, 0.558).object.name, 'glass')
    assert.equal(above(0, 0).object.name, 'glass')
  })
})
test('祠庙的拱桥、水泉、火盆与星仪具有独立的进深和材质', () => {
  inspect('river', 'shrine', ({ front, above, ray }) => {
    const channel = above(0.446, 0.891),
      bridge = above(0.07, 0.71)
    assert.equal(channel.object.name, 'water')
    assert.equal(bridge.object.name, 'stone')
    assert.ok(bridge.point.y - channel.point.y > 0.2)
    assert.ok(!ray(2, 0.187, 0.62, -1, 0, 0), '水道应在桥下贯通')
    assert.ok(front(0, 0.913).point.z < -0.29, '开门能看见香案')
  })
  inspect('dune', 'shrine', ({ above, ray }) => {
    assert.equal(above(0.242, 0.112, 0.737).object.name, 'water')
    assert.equal(ray(2, 0.897, 0.16, -1, 0, 0).object.name, 'water', '从廊柱间能看到喷水的水柱')
  })
  inspect('snow', 'shrine', ({ front }) => {
    for (const x of [-0.653, 0.653]) assert.equal(front(x, 0.438).object.name, 'glow')
    assert.equal(front(0, 1.822).object.name, 'stone')
  })
  inspect('sky', 'shrine', ({ front, above }) => {
    assert.equal(front(0.07, 1.415).object.name, 'glass')
    assert.equal(above(0.05, 0.188, 0.728).object.name, 'stone')
  })
})
test('厅堂保留通视的验货道、交易天平、暖炉餐桌和授课席', () => {
  inspect('river', 'hall', ({ front }) => {
    for (const x of [-0.6, 0.6]) assert.equal(front(x, 0.791).object.name, 'fabric')
    assert.ok(front(0, 1.1).point.z < -0.78, '丝绸展示架不应挡住中央过道')
  })
  inspect('dune', 'hall', ({ front, above }) => {
    const scale = front(0.288, 0.982)
    assert.equal(scale.object.name, 'metal')
    assert.ok(scale.point.z < -0.1)
    assert.equal(above(0, 0.45, 0.81).object.name, 'fabric')
  })
  inspect('snow', 'hall', ({ front, above }) => {
    assert.equal(front(0, 0.324).object.name, 'glow')
    for (const x of [-0.419, 0.419]) assert.equal(above(x, 0, 1.18).object.name, 'ceramic')
  })
  inspect('sky', 'hall', ({ front, above }) => {
    assert.equal(above(0.503, 0.436, 1.1).object.name, 'wood')
    const scroll = front(0, 1.35)
    assert.equal(scroll.object.name, 'fabric')
    assert.ok(scroll.point.z < -0.76)
  })
})
test('四境生活建筑的 64 个变体接地、可换色，保留模型边界和面数预算', () => {
  for (const { id } of towns)
    for (const form of ['house', 'tent', 'shrine', 'hall'])
      for (let v = 0; v < 4; v++) {
        const key = [id, form, v].join('/')
        inspect(
          id,
          form,
          ({ root }) => {
            const { min, max } = new T.Box3().setFromObject(root)
            assert.ok(Math.abs(min.y) < 1e-5 && max.y <= 4.5, key)
            assert.ok(Math.max(-min.x, -min.z, max.x, max.z) <= 1.3, key)
            const lamp = illuminateBuilding(root, id, 'real', 'night')
            assert.ok(lamp.length >= 1, key + ' 入夜后门前应能得到照明')
            const window = root.getObjectByName('window')
            if (form === 'house' || form === 'hall') assert.ok(window, key + ' 应有采光窗')
            if (window) assert.ok(window.material.emissiveIntensity > 0, key)
            assert.deepEqual(illuminateBuilding(root, id, 'real', 'day'), [])
            if (window) assert.equal(window.material.emissive.getHex(), 0, key)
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
