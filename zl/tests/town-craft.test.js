import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { modelFor } from '../sandbox/town-kit.js'
import { mapSurface, surface } from '../sandbox/town-surfaces.js'

function inspect(theme, form, style, check, variant = 0) {
  const entry = towns.find((t) => t.id === theme).buildings.find((b) => b.form === form)
  const model = modelFor(theme, { ...entry, style, variant })
  model.updateMatrixWorld(true)
  const ray = (x, y, z, dx, dy, dz) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObject(model)[0]
  try {
    check(
      model,
      (x, y) => ray(x, y, 2, 0, 0, -1),
      (x, z, y = 4) => ray(x, y, z, 0, -1, 0),
    )
  } finally {
    model.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }
}

test('井栏、看台与器材在 32 个变体中维持单一网格、无退化面、无越界', () => {
  for (const { id } of towns)
    for (const form of ['well', 'arena'])
      for (let variant = 0; variant < 4; variant++)
        inspect(
          id,
          form,
          'storybook',
          (model) => {
            assert.equal(model.children.length, 1)
            const mesh = model.children[0]
            const { position, normal } = mesh.geometry.attributes
            const label = [id, form, variant].join(' ')
            assert.ok(position.count / 3 <= 5500, label)
            const n = new T.Vector3()
            for (let i = 0; i < normal.count; i++)
              assert.ok(Math.abs(n.fromBufferAttribute(normal, i).lengthSq() - 1) < 0.001, label)
            const { min, max } = new T.Box3().setFromObject(model, true)
            assert.ok(
              Math.max(-min.x, -min.z, max.x, max.z) < 1.301 && min.y >= -0.0001 && max.y < 3.55,
              label,
            )
          },
          variant,
        )
})

test('从井内看到的水面低于分块井沿，四座广场的器材各有对应的位置', () => {
  for (const { id } of towns)
    inspect(id, 'well', 'storybook', (_, front, above) => {
      const water = above(0.18, 0.362, 0.86),
        rim = above(0.03, 0.745, 0.86)
      assert.ok(water.point.y < 0.7 && rim.point.y > 0.81, id)
      assert.ok(front(1.042, 1.321).point.z > 0, id)
    })
  inspect('snow', 'arena', 'storybook', (_, front, above) => {
    assert.ok(front(0, 1.154).point.z < -0.75)
    assert.ok(above(0.03, 0.06).point.y > 0.72)
    assert.ok(above(0.406, 0.128).point.y < 0.32)
  })
  inspect('sky', 'arena', 'storybook', (_, front, above) =>
    assert.ok(above(-0.626, 0.176).point.y > 1.17),
  )
  inspect('dune', 'arena', 'storybook', (_, front, above) =>
    assert.ok(above(-0.648, 0.041).point.y > 1.25),
  )
  inspect('river', 'arena', 'storybook', (_, front, above) =>
    assert.ok(above(0.48, 0.079).point.y > 1.62),
  )
})

test('近看时可辨认店幌褶皱、井字竹编、柱脚釉饰、融雪与帆面零件', () => {
  inspect('river', 'shop', 'real', (_, front) => {
    const z = Array.from({ length: 21 }, (_, i) => front(-0.702 + i * 0.012, 1.026).point.z)
    assert.ok(Math.max(...z) - Math.min(...z) > 0.028)
    const weave = Array.from({ length: 15 }, (_, i) => front(0.361 + i * 0.014, 1.023))
    assert.ok(weave.every((p) => p.object.name === 'wood' && p.point.z > 0.43))
    assert.ok(new Set(weave.map((p) => p.point.z.toFixed(4))).size >= 4)
  })
  inspect('dune', 'hall', 'real', (_, front) => assert.equal(front(0.474, 0.461).object.name, 'ceramic'))
  inspect('snow', 'mill', 'real', (_, front, above) =>
    assert.equal(above(-0.77, 0.67).object.name, 'snow'),
  )
  inspect('sky', 'dock', 'real', (_, front) => assert.equal(front(-0.214, 1.2).object.name, 'metal'))
})

test('木纹顺着三向梁的长边，贴图可复用且釉面、瓦片、烤漆与积雪各有独立粗糙度', () => {
  for (let axis = 0; axis < 3; axis++) {
    const sizes = [0.11, 0.12, 0.13]
    sizes[axis] = 1.78
    const g = new T.BoxGeometry(...sizes).toNonIndexed()
    mapSurface(g, 'wood')
    const { position, uv, normal } = g.attributes
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(normal.array[i * 3 + axis]) > 0.5) continue
      assert.ok(Math.abs(uv.getX(i) - position.array[i * 3 + axis] / 0.89) < 1e-5)
    }
    g.dispose()
  }
  const patterns = []
  for (const kind of ['ceramic', 'tile', 'paint', 'snow', 'fabric', 'plaster', 'metal']) {
    const a = surface(kind, 'real'),
      b = surface(kind, 'tech')
    assert.equal(a.map, b.map)
    assert.equal(a.map.wrapS, T.RepeatWrapping)
    assert.equal(a.map.wrapT, T.RepeatWrapping)
    const data = a.roughnessMap.image.data
    let min = 255,
      max = 0
    for (let i = 1; i < data.length; i += 4) {
      min = Math.min(min, data[i])
      max = Math.max(max, data[i])
    }
    assert.ok(max - min > 30, kind)
    for (const prev of patterns) assert.notDeepEqual(prev.subarray(0, 88), data.subarray(0, 88))
    patterns.push(data)
    a.dispose()
    b.dispose()
  }
})
