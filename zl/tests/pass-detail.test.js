import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Scene, Vector3 } from 'three'
import { createDamage } from '../sandbox/pass-damage.js'
import { createFlood } from '../sandbox/pass-flood.js'
import { lane } from '../sandbox/pass-kit.js'
import { landmark } from '../sandbox/pass-landmarks.js'

test('六种里宅的曲瓦、木构、粉墙和布幌沿用分件边界，保留贴图且没有退化面', () => {
  const normal = new Vector3()
  for (let i = 0; i < 6; i++) {
    const house = lane(i, true)
    const tile = house.getObjectByName('tile')
    assert.ok(tile.material.normalMap && tile.material.roughnessMap)
    const owners = new Set(tile.geometry.userData.spans.map((s) => s.name))
    assert.deepEqual(owners, new Set(['roof:1', 'roof:-1', 'gable:1', 'gable:-1', 'ridge']))
    for (const { geometry, material, name } of house.children) {
      const { position, uv, tangent, color, normal: norms } = geometry.attributes
      assert.ok(position.array.every(Number.isFinite))
      assert.equal(color.count, position.count)
      if (name !== 'window') {
        assert.ok(material.map && uv.count === position.count && tangent.count === position.count)
        assert.ok(uv.array.every(Number.isFinite) && tangent.array.every(Number.isFinite))
      }
      for (let j = 0; j < norms.count; j += 3)
        assert.ok(normal.fromBufferAttribute(norms, j).lengthSq() > 0.99, name)
      const spans = geometry.userData.spans
      assert.equal(spans[0].start, 0)
      for (const [k, span] of spans.entries()) {
        assert.ok(span.start % 3 === 0 && span.start < position.count)
        if (k) assert.ok(spans[k - 1].start < span.start)
      }
    }
  }
})

test('柱脚和山墙位于各自承重侧，楼板不被归到左柱；瓦面、斗拱、匾额随其主体移动', () => {
  const world = new Scene()
  const damage = createDamage(world, createFlood([]), [])
  for (let i = 0; i < 6; i++)
    damage.place('house', i, lane(i, true), i * 4, 1, 0, 0.57, 0.91, 1.08, 0.91)
  damage.place('gate', 0, landmark('gate', true), 0, 0, 12)
  damage.place('gate', 1, landmark('watergate', true), 15, 0, 12)
  damage.bake()
  for (const site of damage.sites) {
    const { parts } = site
    if (site.type === 'house') {
      for (const side of [-1, 1]) {
        for (const tag of ['post0', 'post1', 'gable']) {
          const p = parts.get(tag + ':' + side)
          if (!p && tag === 'post1' && !parts.has('deck1')) continue
          assert.ok(p.center.x * side > 0.94 && p.half.x < 0.2, tag)
        }
        assert.ok(parts.get('roof:' + side).center.z * side > 0.5)
      }
      assert.ok(Math.abs(parts.get('deck0').center.x) < 1e-5)
      if (site.index === 1 || site.index === 4) assert.ok(parts.get('sign').center.x < -0.9)
    }
    const piece = parts.get(site.type === 'house' ? 'roof:1' : 'guard:-1:2')
    assert.ok(piece.draws.length >= 2)
    const matrices = () =>
      piece.draws.map(({ batch, slot }) => batch.mesh.getMatrixAt(slot, new Matrix4()))
    const before = matrices()
    piece.position.y -= 0.76
    piece.rotation.setFromAxisAngle(new Vector3(0, 0, 1), 0.22)
    piece.dirty = true
    damage.update()
    const moved = matrices()
    assert.ok(!moved[0].equals(before[0]))
    assert.ok(moved.every((m) => m.equals(moved[0])))
    damage.reset()
    assert.deepEqual(matrices(), before)
  }
})
