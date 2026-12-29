import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildModel } from '../sandbox/town-models.js'
import { illuminateBuilding } from '../sandbox/town-lighting.js'

const forms = ['house', 'shop', 'pavilion', 'tent']
const sides = [-1, 1]

function inspect(theme, form, check, variant = 0) {
  const building = towns.find((t) => t.id === theme).buildings.find((b) => b.form === form)
  const model = buildModel(theme, { ...building, variant })
  model.updateMatrixWorld()
  const cast = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(model)
  const front = (x, y) => cast(x, y, 2, 0, 0, -1)[0]?.point.z
  const top = (x, z) => cast(x, 4, z, 0, -1, 0)[0]?.point.y
  try {
    check({ model, cast, front, top })
  } finally {
    model.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }
}

test('绘本四地的民居、商铺、亭子和帐篷在四档比例下均为单网格，有夜灯且法线有效', () => {
  for (const t of towns)
    for (const form of forms)
      for (let variant = 0; variant < 4; variant++)
        inspect(
          t.id,
          form,
          ({ model }) => {
            const { min, max } = new T.Box3().setFromObject(model, true)
            assert.ok(Math.abs(min.y) < 0.0001 && max.y <= 3.551, model.name)
            assert.ok(Math.max(-min.x, -min.z, max.x, max.z) < 1.301, model.name)
            const mesh = model.children[0]
            const { position, normal } = mesh.geometry.attributes
            assert.ok(position.count / 3 <= 5500, model.name)
            const n = new T.Vector3()
            for (let i = 0; i < normal.count; i++)
              if (Math.abs(n.fromBufferAttribute(normal, i).lengthSq() - 1) > 1e-5)
                assert.fail(model.name + ' 法线异常')
            const lamps = illuminateBuilding(model, t.id, 'storybook', 'night')
            assert.ok(lamps.length >= 1 && lamps.length <= 2, model.name)
            assert.ok(mesh.material.emissiveIntensity > 0)
            assert.deepEqual(illuminateBuilding(model, t.id, 'storybook', 'day'), [])
            assert.equal(mesh.material.emissiveIntensity, 0)
            assert.equal(model.children.length, 1)
            assert.equal(mesh.geometry.attributes.position, position)
          },
          variant,
        )
})

test('民居门前可达，水巷有晾晒架，客舍有风塔，长屋有烟囱，栖云居踏步逐级上升', () => {
  inspect('river', 'house', ({ front, top }) => {
    assert.ok(front(-0.185, 0.73) < 0.45)
    assert.ok(top(0.87, 0.771) > 1.44)
    assert.ok(top(0, -1.18) < 0.11)
  })
  inspect('dune', 'house', ({ front, top }) => {
    assert.ok(front(-0.145, 0.47) < 0.51)
    assert.ok(top(-0.612, -0.572) > 2.58)
    assert.ok(top(0.27, 0.113) < 1.61)
  })
  inspect('snow', 'house', ({ front, top }) => {
    assert.ok(front(0, 0.72) < 0.67)
    assert.ok(top(-0.568, -0.663) > 2.68)
    assert.ok(top(-0.808, 0.903) > 0.34)
  })
  inspect('sky', 'house', ({ front, top }) => {
    assert.ok(front(0, 1.24) < 0.44)
    let previous = 0
    for (let i = 0; i < 5; i++) {
      const step = top(0, 1.179 - i * 0.151)
      assert.ok(step > previous + 0.14 && step < previous + 0.2)
      previous = step
    }
  })
})

test('三维沙盘俯看仍能看到柜面商品，屋顶招牌不遮挡蒸笼、香料、皮衣或茶壶', () => {
  for (const [theme, x, y, z] of [
    ['river', -0.409, 0.956, 0.955],
    ['dune', 0, 0.851, 0.873],
    ['snow', 0, 0.708, 0.889],
    ['sky', -0.437, 0.708, 0.864],
  ]) {
    inspect(theme, 'shop', ({ cast, top }) => {
      const merchandise = top(x, z)
      assert.ok(merchandise > 0.67 && merchandise < 1.22, theme)
      const first = cast(x + 1.5, y + 2, z + 3, -1.5, -2, -3)[0]?.point
      assert.ok(first && first.z > 0.64 && first.y < 1.22 && first.y > 0.57, theme)
      assert.ok(top(0, -0.276) > 2.25, theme)
    })
  }
})

test('亭内可落座，歇脚亭前后贯通，听雨亭有棋局，避雪亭有炉，听风亭有长短风铎', () => {
  inspect('river', 'pavilion', ({ front }) => {
    assert.ok(front(-0.057, 0.771) > -0.116)
    for (const s of sides) assert.ok(front(-0.057 + s * 0.531, 0.594) > 0.28)
  })
  inspect('dune', 'pavilion', ({ cast }) => {
    for (const x of [-0.15, 0, 0.15])
      for (const y of [0.443, 0.94, 1.236]) assert.equal(cast(x, y, 2, 0, 0, -1).length, 0)
  })
  inspect('snow', 'pavilion', ({ front }) => {
    assert.ok(front(0, 0.534) < -0.209 && front(0, 0.534) > -0.35)
    assert.ok(front(-0.243, 1.191) < -0.69)
  })
  inspect('sky', 'pavilion', ({ front }) => {
    assert.ok(front(0, 1.352) < -0.6)
    assert.equal(front(0, 1.075), undefined)
    assert.ok(front(0.57, 1.075) < -0.6)
    for (const side of sides) assert.ok(front(side * 0.587, 1.277) > 0.73)
  })
})

test('帐篷入口可见戏偶、交易台、岩样和地图，避开原先的整面封墙', () => {
  inspect('river', 'tent', ({ front }) => {
    for (const s of sides) assert.ok(front(0.26 * s, 0.797) > 0.933)
    assert.ok(front(0, 0.451) < 0.603)
  })
  inspect('dune', 'tent', ({ front }) => {
    for (const x of [-0.262, 0, 0.262]) assert.ok(front(x, 0.695) > 0.624)
    assert.ok(front(0, 0.833) < -0.79)
  })
  inspect('snow', 'tent', ({ front }) => {
    for (const x of [0.321, 0.559, 0.797]) assert.ok(front(x, 0.375) > 1.018)
    assert.ok(front(0, 0.922) < -1)
  })
  inspect('sky', 'tent', ({ front }) => {
    assert.ok(front(0, 0.541) > 0.441)
    assert.ok(front(0, 0.897) < -0.8)
  })
})
