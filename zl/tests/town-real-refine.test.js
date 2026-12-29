import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildRealModel } from '../sandbox/real-models.js'

function specimen(theme, form, inspect, options = { variant: 0 }) {
  const b = towns.find((t) => t.id === theme).buildings.find((b) => b.form === form)
  const root = buildRealModel(theme, { ...b, ...options })
  try {
    const cast = (x, y, z, direction, target = root) =>
      new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(...direction)).intersectObject(target)[0]
    const above = (x, z, y = 5) => cast(x, y, z, [0, -1, 0])
    inspect({ root, cast, above })
  } finally {
    root.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }
}

// Exact shape hashes do not catch a missing entrance, a tier buried in the
// floor or a prop blocking the use of the central space. Probe the walkable
// surfaces in the unscaled variant, including the spaces under the roofs.
test('写实广场保留四种用途的通道、座席和场地', () => {
  specimen('river', 'arena', ({ above }) => {
    const aisle = above(0.03, 0.81)
    assert.equal(aisle.object.name, 'stone')
    for (const s of [-1, 1]) {
      const bench = above(s * 0.66, 0.763)
      assert.equal(bench.object.name, 'wood')
      assert.ok(bench.point.y > aisle.point.y + 0.12)
    }
    const stage = above(0.01, -0.332, 0.94)
    assert.ok(stage.point.y > aisle.point.y + 0.28)
    assert.equal(above(0.01, -0.332).object.name, 'tile')
  })
  specimen('dune', 'arena', ({ above }) => {
    assert.equal(above(0, 0.01).object.name, 'fabric')
    const entry = above(0.05, 1.11)
    for (const s of [-1, 1]) {
      let y = entry.point.y
      for (const x of [0.64, 0.81, 1.045]) {
        const tier = above(s * x, 0.02, 1)
        assert.ok(tier.point.y > y + 0.12, '阶梯座席需逐排升高')
        y = tier.point.y
      }
    }
  })
  specimen('snow', 'arena', ({ above, cast }) => {
    for (const x of [-0.71, -0.22, 0.22, 0.71]) {
      const ice = above(x, 0.071)
      assert.equal(ice.object.name, 'glass')
      assert.ok(Math.abs(ice.point.y - 0.203) < 0.004)
    }
    assert.ok(!cast(0, 0.36, 0.58, [0, 0, 1]), '台阶处应留出上冰开口')
    assert.equal(cast(0.31, 0.36, 0.58, [0, 0, 1]).object.name, 'stone')
    for (const s of [-1, 1]) assert.equal(above(0.827 * s, 0.127).object.name, 'paint')
  })
  specimen('sky', 'arena', ({ above }) => {
    const a = above(0.08, 0.12),
      b = above(0.08, -0.12)
    assert.notEqual(a.object.name, b.object.name)
    assert.ok(Math.abs(a.point.y - b.point.y) < 0.0001, '太极纹必须齐平')
    for (const x of [-0.31, -0.13, 0.13, 0.31])
      for (const z of [-0.35, 0.35])
        assert.ok(above(x, z).point.y < 0.48, '对练区中央不应被兵器或旗杆占用')
  })
})

test('写实水池可见水面、取水设施与立体水流', () => {
  specimen('river', 'bath', ({ above, root }) => {
    assert.equal(above(0.89, 0.32).object.name, 'wood')
    assert.equal(above(0.09, 0.32).object.name, 'water')
    const cloth = root.getObjectByName('fabric')
    const { min, max } = new T.Box3().setFromObject(cloth)
    const level = above(0.09, 0.32).point.y
    assert.ok(min.y < level && max.y > level + 0.5, '抬网网兜需要入水且上连牵绳')
  })
  specimen('dune', 'bath', ({ above, cast, root }) => {
    const inlet = above(0.08, -0.758)
    const level = above(0.1, 0.58)
    assert.equal(inlet.object.name, 'water')
    assert.equal(level.object.name, 'water')
    assert.ok(inlet.point.y > level.point.y + 0.65)
    for (const x of [-0.697, 0, 0.697]) assert.ok(!cast(x, 0.81, -0.73, [0, 0, -1]), '渡槽桥拱未贯通')
    const water = root.getObjectByName('water')
    for (const y of [0.72, 1, 1.3]) assert.ok(cast(0.023, y, 0.25, [0, 0, -1], water))
  })
  specimen('snow', 'bath', ({ above, root }) => {
    const pool = above(0.09, 0.32),
      deck = above(0.089, 0.93)
    assert.equal(pool.object.name, 'water')
    assert.equal(deck.object.name, 'wood')
    assert.ok(deck.point.y > pool.point.y + 0.09)
    assert.ok(root.getObjectByName('window'))
    assert.ok(new T.Box3().setFromObject(root.getObjectByName('water')).max.y > pool.point.y + 0.33)
  })
  specimen('sky', 'bath', ({ above, cast, root }) => {
    const blade = above(0, 0.16)
    const water = root.getObjectByName('water')
    assert.ok(blade.point.y > 2)
    for (const s of [-1, 1]) {
      assert.ok(cast(s * 0.337, 0.701, 0.11, [0, 0, -1], water), '左右龙首均须有出水')
      assert.equal(above(s * 0.36, 0.53).object.name, 'water')
    }
  })
})

test('写实广场与水池的四种变体都接地、可换色且没有退化三角面', () => {
  for (const { id } of towns)
    for (const form of ['arena', 'bath'])
      for (let variant = 0; variant < 4; variant++) {
        const tag = [id, form, variant].join('/')
        specimen(
          id,
          form,
          ({ root }) => {
            const { min, max } = new T.Box3().setFromObject(root)
            assert.ok(Math.abs(min.y) < 1e-5 && max.y <= 4.5, tag)
            assert.ok(min.x >= -1.3 && min.z >= -1.3 && max.x <= 1.3 && max.z <= 1.3, tag)
            let faces = 0,
              tinted = false
            for (const mesh of root.children) {
              const { position: p, normal: n, color: c } = mesh.geometry.attributes
              faces += p.count / 3
              for (let i = 0; i < p.count; i += 3) {
                const length = n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2
                if (!(Math.abs(length - 1) < 1e-4))
                  assert.fail(tag + ' / ' + mesh.name + ' 退化面 ' + i / 3)
                if (c.getX(i) > 0.35 && c.getY(i) === 0 && c.getZ(i) > 0.35) tinted = true
              }
            }
            assert.ok(faces > 0 && faces < 50000, tag)
            assert.ok(tinted, tag)
          },
          { variant, accent: '#ff00ff' },
        )
      }
})
