import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Float32BufferAttribute, BoxGeometry } from 'three'
import { packVertices } from '../sandbox/town-packing.js'
import { modelFor } from '../sandbox/town-kit.js'
import { towns } from '../skill-engine/towns.js'

function verify(g) {
  const saved = Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, a.array.slice()]))
  assert.equal(packVertices(g), true)
  assert.equal(packVertices(g), false)
  const unpacked = g.toNonIndexed()
  for (const [name, data] of Object.entries(saved)) {
    assert.deepEqual(
      new Uint32Array(unpacked.attributes[name].array.buffer),
      new Uint32Array(data.buffer),
      name,
    )
  }
  unpacked.dispose()
}

test('无损索引逐位恢复三种风格各自的颜色、法线、切线与纹理坐标', () => {
  const town = towns[0]
  for (const style of ['storybook', 'tech', 'real']) {
    const model = modelFor(town.id, { ...town.buildings.find((b) => b.form === 'hall'), style })
    let before = 0,
      after = 0
    model.traverse((o) => {
      if (!o.isMesh) return
      const g = o.geometry
      const bytes = () =>
        Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0) +
        (g.index?.array.byteLength ?? 0)
      before += bytes()
      const copy = g.clone()
      if (packVertices(copy)) verify(g)
      after += bytes()
      copy.dispose()
      g.dispose()
      o.material.dispose()
    })
    assert.ok(after < before * 0.95, style)
  }
})

test('同位置不同顶点属性、镜面拼接和符号零均分别保留', () => {
  const g = new BufferGeometry()
  for (const name of ['position', 'normal', 'uv', 'color', 'tangent']) {
    const width = name === 'uv' ? 2 : name === 'tangent' ? 4 : 3
    const a = new Float32BufferAttribute(new Float32Array(60 * width), width)
    a.array[['position', 'normal', 'uv', 'color', 'tangent'].indexOf(name) * width + width - 1] =
      name === 'position' ? -0 : 1
    g.setAttribute(name, a)
  }
  verify(g)
  assert.equal(g.attributes.position.count, 6)
  assert.ok(g.index.array instanceof Uint16Array)
  assert.equal(packVertices(new BoxGeometry()), false)
  const noGain = new BufferGeometry()
  noGain.setAttribute('position', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1], 3))
  assert.equal(packVertices(noGain), false)
  assert.equal(noGain.index, null)
})

test('索引避开 glTF 的保留值，大网格不截断顶点编号', () => {
  for (const n of [65535, 65536]) {
    const g = new BufferGeometry()
    const a = new Float32Array(n * 9)
    for (let i = 0; i < n * 3; i++) a[i * 3] = i % n
    g.setAttribute('position', new Float32BufferAttribute(a, 3))
    verify(g)
    assert.equal(g.index.array.BYTES_PER_ELEMENT, n === 65535 ? 2 : 4)
    assert.equal(g.index.getX(n - 1), n - 1)
  }
})
