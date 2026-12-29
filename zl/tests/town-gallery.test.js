import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildGallery } from '../gallery/build.mjs'
import { towns } from '../skill-engine/towns.js'
import { looks } from '../skill-engine/town-plan.js'

test('单文件图鉴的三维展厅、静态和动画导出都由本地模块支持', async () => {
  const { html, catalogue } = await buildGallery()
  const entries = Object.values(catalogue)
  assert.equal(entries.length, 288)
  assert.ok(entries.filter((c) => c.moving).length >= 99)
  for (const t of towns)
    for (const style of Object.keys(looks)) {
      for (const b of t.buildings) assert.ok(catalogue[b.id + '-' + style].faces > 0)
    }
  assert.ok(!html.includes('@@'))
  assert.ok(!html.includes('127.0.0.1'))
  assert.ok(!html.includes('WBW_MODEL_KEY'))
  assert.ok(html.includes('three.js authors'))
  assert.ok(html.includes('Lucide Contributors'))
  const { imports } = JSON.parse(html.match(/<script type="importmap">([^<]*)<\/script>/)[1])
  for (const key of ['gallery/town-studio.js', 'gallery/glb.js', 'gallery/town-motion.js', 'three'])
    assert.ok(Object.hasOwn(imports, key))
  for (const [k, v] of Object.entries(imports)) {
    assert.match(v, /^data:text\/javascript;base64,/)
    if (k === 'three') continue
    const code = Buffer.from(v.split(',')[1], 'base64').toString()
    for (const dep of code.matchAll(/(?:\bfrom\s+|\bimport\(\s*)["']([^"']+)["']/g)) {
      assert.ok(Object.hasOwn(imports, dep[1]), k + ' needs ' + dep[1])
    }
    assert.doesNotMatch(code, /\/api\/town|process\.env/)
  }
})
