import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildRealModel } from '../sandbox/real-models.js'

// Cast into the actual meshes. An attached shelf behind a solid wall or a
// prop hidden below a roof should not count as a usable opening or display.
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

test('写实店铺的蒸笼、香料、绷皮架和药柜从街道可见', () => {
  inspect('river', 'shop', ({ above }) => {
    const left = above(-0.011, 0.675),
      right = above(0.459, 0.675)
    assert.equal(left.object.name, 'stone')
    assert.ok(right.point.y > left.point.y + 0.085)
    assert.equal(above(0.766, 0.679).object.name, 'metal')
  })
  inspect('dune', 'shop', ({ above }) => {
    for (const x of [-0.252, 0.172, 0.596]) {
      const tray = above(x, 0.763)
      assert.ok(tray.point.y > 0.55 && tray.point.y < 0.72)
      assert.ok(above(x, 0.309, 0.99).point.y > tray.point.y + 0.091)
    }
  })
  inspect('snow', 'shop', ({ front }) => {
    const hide = front(-0.42, 0.654)
    assert.equal(hide.object.name, 'fabric')
    assert.ok(hide.point.z > 0.29)
    assert.equal(front(0.605, 0.888).object.name, 'wood')
  })
  inspect('sky', 'shop', ({ front, above }) => {
    assert.equal(front(0.52, 0.914).object.name, 'wood')
    assert.equal(front(0.084, 0.997).object.name, 'leaf')
    assert.equal(above(0.473, 0.387).object.name, 'metal')
  })
})

test('写实仓库有开敞的装卸面、下行甬道、冰窖开门和灵玉陈列', () => {
  inspect('river', 'store', ({ above }) => {
    for (const z of [0.16, 0.403, 0.712]) assert.equal(above(0.015, z).object.name, 'stone')
    for (const x of [-0.561, 0.561]) assert.ok(above(x, -0.358).point.y > 2)
    assert.ok(above(0.687, 0.432, 1.08).point.y > 0.821)
  })
  inspect('dune', 'store', ({ above, front }) => {
    let floor = above(0.04, 0.495, 0.754).point.y
    for (const z of [0.33, 0.15, -0.03, -0.21, -0.39]) {
      const next = above(0.04, z, 0.754).point.y
      assert.ok(next < floor - 0.049, '往窖内的每级台阶都应降低')
      floor = next
    }
    assert.ok(front(0.09, 0.684).point.z < -0.63, '回廊应能看见后门')
  })
  inspect('snow', 'store', ({ above, front }) => {
    const stock = front(0.17, 0.636)
    assert.equal(stock.object.name, 'glass')
    assert.ok(stock.point.z < -0.28)
    assert.equal(above(0.802, 0.46).object.name, 'glass')
    assert.equal(above(0.18, -0.156).object.name, 'snow')
  })
  inspect('sky', 'store', ({ ray, front }) => {
    assert.equal(front(0.05, 1.164).object.name, 'glass')
    assert.equal(ray(2, 1.235, 0.112, -1, 0, 0).object.name, 'metal')
  })
})

test('写实窑炉保留窑口视线、分级火室和架空的炉身', () => {
  inspect('river', 'kiln', ({ above, front }) => {
    const heights = [0.482, -0.006, -0.492].map((z) => above(-0.281, z).point.y)
    for (let i = 1; i < heights.length; i++) assert.ok(heights[i] > heights[i - 1] + 0.2)
    assert.equal(front(-0.289, 0.334).object.name, 'glow')
    assert.equal(above(0.705, -0.052).object.name, 'ceramic')
  })
  inspect('dune', 'kiln', ({ front }) => {
    assert.equal(front(-0.411, 0.463).object.name, 'glow')
    assert.equal(front(0.67, 0.605).object.name, 'glass')
  })
  inspect('snow', 'kiln', ({ above, front }) => {
    assert.equal(front(-0.23, 0.312).object.name, 'glow')
    assert.equal(above(0.892, -0.209).object.name, 'snow')
    assert.equal(above(-0.226, -0.195).object.name, 'rubber')
  })
  inspect('sky', 'kiln', ({ above, front }) => {
    assert.equal(front(0.138, 0.473).object.name, 'glow')
    assert.equal(above(0, 0).object.name, 'glass')
    assert.equal(front(0.03, 1.39).object.name, 'metal')
  })
})

test('听雨亭临水、歇脚亭贯通、避雪亭挡风、听风亭悬铃', () => {
  inspect('river', 'pavilion', ({ above }) => {
    const water = above(1.13, 0.34),
      deck = above(0.38, 0.438, 0.57)
    assert.equal(water.object.name, 'water')
    assert.ok(deck.point.y > water.point.y + 0.25)
  })
  inspect('dune', 'pavilion', ({ front, above, ray }) => {
    assert.ok(!front(0.04, 0.941))
    assert.ok(!ray(2, 0.911, -0.103, -1, 0, 0))
    assert.equal(above(0, -0.111).object.name, 'metal')
  })
  inspect('snow', 'pavilion', ({ front, above }) => {
    assert.equal(front(0, 0.542).object.name, 'glow')
    assert.equal(front(0.31, 0.61).object.name, 'wood')
    for (const x of [-0.677, 0.677]) assert.equal(above(x, 0.14, 0.677).object.name, 'wood')
  })
  inspect('sky', 'pavilion', ({ front, ray }) => {
    for (const x of [-0.66, 0.66]) assert.equal(front(x, 1.176).object.name, 'metal')
    for (const z of [-0.304, 0, 0.304]) assert.equal(ray(2, 1.324, z, -1, 0, 0).object.name, 'metal')
  })
})

test('四族写实原型的 64 个变体接地、可换色，保留模型边界和面数预算', () => {
  for (const { id } of towns)
    for (const form of ['shop', 'store', 'kiln', 'pavilion'])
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
