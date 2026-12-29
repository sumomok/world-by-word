import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { buildModel } from '../sandbox/town-models.js'
import { illuminateBuilding } from '../sandbox/town-lighting.js'

function inspect(theme, form, check, variant = 0) {
  const town = towns.find((t) => t.id === theme)
  const subject = town.buildings.find((b) => b.form === form)
  const model = buildModel(theme, { ...subject, variant })
  model.updateMatrixWorld()
  const cast = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(model)
  const above = (x, z) => cast(x, 4, z, 0, -1, 0)[0]?.point.y
  try {
    check({ model, cast, above })
  } finally {
    model.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }
}

test('绘本农田、庭园、水景与畜棚的 64 个变体均有夜灯，日夜切换不复制网格', () => {
  for (const t of towns)
    for (const form of ['farm', 'garden', 'bath', 'stable'])
      for (let variant = 0; variant < 4; variant++)
        inspect(
          t.id,
          form,
          ({ model }) => {
            const mesh = model.children[0]
            const { position, normal } = mesh.geometry.attributes
            assert.ok(position.count / 3 <= 5500, model.name)
            const n = new T.Vector3()
            for (let i = 0; i < normal.count; i++)
              if (Math.abs(n.fromBufferAttribute(normal, i).lengthSq() - 1) > 1e-5)
                assert.fail(model.name + ' 法线异常')
            const lights = illuminateBuilding(model, t.id, 'storybook', 'night')
            assert.ok(lights.length >= 1 && lights.length <= 2, model.name)
            assert.ok(mesh.material.emissiveIntensity > 0)
            assert.deepEqual(illuminateBuilding(model, t.id, 'storybook', 'day'), [])
            assert.equal(mesh.material.emissiveIntensity, 0)
            assert.equal(model.children.length, 1)
            assert.equal(mesh.geometry.attributes.position, position)
          },
          variant,
        )
})

test('稻田保留水垄，椰枣园留渠过水，暖棚可通行，药圃留出采收路', () => {
  inspect('river', 'farm', ({ above }) => {
    for (let i = -2; i <= 2; i++) assert.ok(above(i * 0.413, 0.412) > 0.39)
    for (let i = -2; i < 2; i++) assert.ok(above((i + 0.5) * 0.413, 0.412) < 0.19)
    assert.ok(above(0.384, -0.697) > 1.5, '稻草人')
  })
  inspect('dune', 'farm', ({ above }) => {
    assert.ok(above(-0.582, -0.544) > above(0.579, 0.25))
    assert.ok(above(0, -0.66) > 0.3, '跨渠踏板')
    assert.ok(above(0, 0.62) < 0.23, '灌溉水面')
  })
  inspect('snow', 'farm', ({ cast, above }) => {
    assert.ok(above(0, 0) > 1.5)
    for (const x of [-0.125, 0, 0.125])
      for (const y of [0.26, 0.84]) assert.equal(cast(x, y, 2, 0, 0, -1).length, 0)
  })
  inspect('sky', 'farm', ({ above }) => {
    for (const z of [-0.547, 0.081, 0.709]) {
      assert.ok(above(0, z) < 0.24)
      for (const x of [-0.634, 0.634]) assert.ok(above(x, z) > 0.6)
    }
  })
})

test('梅花坞桥下过水，荫廊下可通行，苗圃高低分区，双鹤一饮一立', () => {
  inspect('river', 'garden', ({ cast, above }) => {
    assert.ok(above(0, 0.316) > above(0.97, 0.316) + 0.14)
    assert.equal(cast(0, 0.402, 1.5, 0, 0, -1).length, 0)
  })
  inspect('dune', 'garden', ({ cast, above }) => {
    assert.ok(above(0, 0) > 1.6)
    assert.equal(cast(0, 0.976, 2, 0, 0, -1).length, 0)
  })
  inspect('snow', 'garden', ({ above }) => {
    for (const s of [-1, 1]) {
      const sapling = above(0.591 * s + 0.198, 0.42)
      assert.ok(sapling > 0.57 && sapling < above(0.685 * s, -0.571))
    }
  })
  inspect('sky', 'garden', ({ above }) => {
    const drinking = above(0.021, 0.131)
    assert.ok(drinking > 0.52 && drinking < 0.69)
    assert.ok(above(-0.293, 0.597) > 1.46)
  })
})

test('蓄水池四向落水，鱼塘有抄网，温泉两边可坐，洗剑池双剑错落', () => {
  inspect('dune', 'bath', ({ cast }) => {
    for (const s of [-1, 1]) {
      assert.ok(cast(s * 0.837, 0.71, 2, 0, 0, -1).length)
      assert.ok(cast(2, 0.71, s * 0.837, -1, 0, 0).length)
    }
  })
  inspect('river', 'bath', ({ above }) => {
    assert.ok(above(-0.526, -0.884) > 1.6)
    assert.ok(above(-0.651, -0.449) > 0.72)
  })
  inspect('snow', 'bath', ({ above }) => {
    for (const s of [-1, 1]) {
      const bench = above(0.829 * s, 0.076)
      assert.ok(bench > 0.46 && bench < 0.56)
    }
  })
  inspect('sky', 'bath', ({ above }) => {
    const left = above(-0.618, 0.092)
    assert.ok(left > 1.73 && above(0.67, 0.092) > left + 0.26)
    assert.ok(above(0, 0.092) < 0.3)
  })
})

test('每座畜棚有一对相向动物和八处着地的足蹄，无遮挡的中央通道', () => {
  for (const t of towns)
    inspect(t.id, 'stable', ({ model, cast, above }) => {
      const ground = above(0, 0.387)
      for (const s of [-1, 1]) {
        const z = 0.461 - 0.071 * s
        assert.ok(above(0.26 * s, z) > 0.58, model.name)
        for (const dx of [-0.163, 0.163]) {
          const x = s * 0.497 + dx
          const feet = cast(x, ground + 0.002, 0.88, 0, 0, -1)
          for (const dz of [-0.089, 0.089]) {
            assert.ok(
              feet.some(({ point }) => Math.abs(point.z - z - dz) < 0.06),
              model.name,
            )
            assert.ok(above(x, z + dz) > 0.29)
          }
        }
      }
      const aisle = cast(0, 0.35, 0.83, 0, 0, -1)
      assert.ok(
        aisle.every(({ point }) => point.z < -0.85),
        model.name,
      )
    })
})
