import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Box3 } from 'three'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import {
  looks,
  finishes,
  exhibitionPlan,
  readPlan,
  townPrompt,
  examplePlan,
  mergePlan,
} from '../skill-engine/town-plan.js'
import { modelFor, placedModels } from '../sandbox/town-kit.js'
import { townTurn } from '../ai/town.js'

function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
}
const plan = (t) => ({ version: 1, theme: t.id, buildings: t.starter })
test('全景风格可以独立切换、叠加和还原，不改变用途或联动', () => {
  assert.deepEqual(Object.keys(looks), ['storybook', 'tech', 'real'])
  for (const t of towns) {
    const original = plan(t)
    assert.deepEqual(readPlan(original), original)
    const result = evaluateTown(t, original.buildings)
    for (const style of Object.keys(looks)) {
      const full = exhibitionPlan(t, style)
      assert.equal(full.style, style)
      assert.equal(full.buildings.length, 24)
      assert.equal(new Set(full.buildings.map((b) => b.id)).size, 24)
      assert.equal(evaluateTown(t, full.buildings).active.length, 21)
      const patch = examplePlan(t)
      const styled = readPlan(JSON.stringify({ ...original, style }))
      assert.deepEqual(evaluateTown(t, styled.buildings), result)
      assert.ok(placedModels(t, styled).every((p) => p.building.style === style))
      assert.equal(mergePlan(styled, patch).style, style)
      assert.equal(mergePlan(styled, { ...patch, style: 'real' }, true).style, 'real')
      assert.equal(readPlan(styled).style, style)
    }
  }
  for (const style of ['constructor', 'unknown', '__proto__', null, 5, ['real']]) {
    assert.throws(() => readPlan({ ...plan(towns[0]), style }), /风格/)
  }
})
test('建模指令包含风格和材质，兼容接口与 dsh 都会校验返回风格', async () => {
  const t = towns[0]
  for (const style of Object.keys(looks)) {
    const input = { plan: { ...plan(t), style }, goal: '建一个作坊' }
    const expected = townPrompt(input.plan, input.goal)
    assert.ok(expected.includes(looks[style]))
    for (const name of finishes) assert.ok(expected.includes(name))
    for (const provider of ['dsh', 'compatible']) {
      const answer = { ...examplePlan(t), style }
      const ask = async (text) => {
        assert.equal(text, expected)
        return JSON.stringify(answer)
      }
      assert.deepEqual(await townTurn({ ...input, provider }, { ask, compatible: ask }), answer)
      answer.style = style === 'tech' ? 'real' : 'tech'
      await assert.rejects(townTurn({ ...input, provider }, { ask, compatible: ask }), /风格/)
    }
  }
})
test('自建图纸的旧构件和显式材质可以混用，导出所需贴图可在本地生成', () => {
  const t = towns[0]
  const draft = examplePlan(t)
  const b = draft.buildings[0]
  const named = finishes.map((m, i) => [
    i % 2 ? 'box' : 'pillar',
    '#ed7226',
    0,
    i * 17,
    0,
    18,
    17,
    18,
    m,
  ])
  b.parts.push(...named)
  for (const style of Object.keys(looks)) {
    const checked = readPlan({ ...draft, style })
    const root = modelFor(t.id, placedModels(t, checked)[0].building)
    const kinds = new Set()
    root.traverse((o) => {
      if (!o.isMesh || !o.name) return
      kinds.add(o.name)
      const m = o.material
      const a = o.geometry.attributes
      assert.equal(a.uv.count, a.position.count)
      if (o.name === 'glow') {
        assert.ok(m.emissiveMap?.isDataTexture && m.emissiveIntensity > 1)
        assert.ok(a.uv.array.every((v) => v > 0 && v < 1))
      } else if (!['glass', 'window'].includes(o.name)) {
        assert.ok(m.normalMap?.isDataTexture && m.roughnessMap?.isDataTexture && m.map?.isDataTexture)
        assert.equal(m.metalnessMap, m.roughnessMap)
      }
    })
    assert.deepEqual(kinds, new Set(finishes))
    dispose(root)
  }
  const last = b.parts.at(-1)
  for (const m of ['https://example.com/a.png', '__proto__', '', [], null]) {
    last[8] = m
    assert.throws(() => readPlan(draft), /材质/)
  }
})
for (const style of ['tech', 'real'])
  test(looks[style] + '四境 96 栋建筑的独立几何、材质、边界与法线', () => {
    const signatures = new Map()
    for (const t of towns)
      for (const b of t.buildings) {
        const root = modelFor(t.id, { ...b, style })
        const { min, max } = new Box3().setFromObject(root)
        assert.ok(Math.abs(min.y) < 0.001 && max.y < 4.501 && max.y > 0.1, b.id)
        assert.ok(min.x >= -1.301 && min.z >= -1.301 && max.x < 1.301 && max.z < 1.301, b.id)
        const hash = createHash('sha256')
        let faces = 0
        root.traverse((o) => {
          if (!o.isMesh) return
          assert.ok(o.castShadow && o.receiveShadow, b.id)
          const { position, normal, uv, color } = o.geometry.attributes
          assert.ok(finishes.includes(o.name))
          assert.equal(position.count % 3, 0)
          faces += position.count / 3
          hash.update(position.array)
          for (const attr of [position, normal, uv, color]) {
            assert.equal(attr.count, position.count)
            for (const value of attr.array)
              if (!Number.isFinite(value)) assert.fail(b.id + ' 不是有效网格')
          }
          const n = normal.array
          if (o.material.normalMap) {
            const tangent = o.geometry.attributes.tangent
            assert.equal(tangent.count, normal.count)
            const a = tangent.array
            for (let i = 0, j = 0; i < n.length; i += 3, j += 4) {
              const dot = a[j] * n[i] + a[j + 1] * n[i + 1] + a[j + 2] * n[i + 2]
              if (!(Math.abs(dot) < 1e-4 && Math.abs(a[j + 3]) === 1))
                assert.fail(b.id + ' 切线与法线不正交')
            }
          }
          for (let i = 0; i < n.length; i += 3) {
            const length = n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2
            if (Math.abs(length - 1) > 0.005) assert.fail(b.id + ' 非单位法线 ' + o.name)
          }
        })
        assert.ok(faces > 0 && faces < 50000, b.id + ' ' + faces)
        const sig = hash.digest('hex')
        assert.ok(!signatures.has(sig), b.id + ' 的几何与 ' + signatures.get(sig) + ' 相同')
        signatures.set(sig, b.id)
        dispose(root)
      }
    assert.equal(signatures.size, 96)
  })
