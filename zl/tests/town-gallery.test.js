import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildGallery } from '../gallery/build.mjs'
import { towns } from '../skill-engine/towns.js'
import { looks, readPlan, partNotes } from '../skill-engine/town-plan.js'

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
  assert.match(html, /id="openDesign"/)
  assert.match(html, /id="openTown"/)
  const template = html.match(/<template id="boardMarkup">([\s\S]+?)<\/template>/)[1]
  assert.match(template, /id="board"/)
  assert.match(template, /id="partsLibrary"/)
  assert.match(template, /id="animated"/)
  assert.match(template, /id="withStreets"/)
  assert.match(template, /id="editParts"/)
  assert.doesNotMatch(template, /src=|href="\/|<script/i)
  const samples = JSON.parse(
    html.match(/<script id="samples" type="application\/json">([^<]+)<\/script>/)[1],
  )
  for (const slug of [
    'oasis',
    ...towns.flatMap((t) => ['facade-' + t.id, 'motion-' + t.id, 'street-' + t.id]),
  ]) {
    const p = readPlan(samples[slug], slug === 'oasis' ? 'dune' : slug.slice(7))
    assert.equal(p.buildings[0].parts.length, 48)
    assert.deepEqual(partNotes(p), [])
  }
  for (const key of [
    'gallery/town.js',
    'gallery/orbit.js',
    'gallery/town-scene.js',
    'gallery/town-district.js',
    'gallery/town-landscape.js',
    'gallery/town-journeys.js',
    'gallery/town-waterside.js',
    'gallery/town-highlands.js',
    'gallery/town-paper.js',
    'gallery/town-design.js',
    'gallery/town-designer.js',
    'gallery/town-editor.js',
    'gallery/town-revision.js',
    'gallery/town-selection.js',
    'gallery/town-fronts.js',
    'gallery/town-structure.js',
    'gallery/town-utilities.js',
    'gallery/town-streams.js',
    'gallery/town-clearance.js',
    'gallery/town-landing.js',
    'gallery/town-source.js',
    'gallery/town-studio.js',
    'gallery/town-alleys.js',
    'gallery/town-street-file.js',
    'gallery/town-routes.js',
    'gallery/glb.js',
    'gallery/town-motion.js',
    'three',
  ])
    assert.ok(Object.hasOwn(imports, key))
  for (const [k, v] of Object.entries(imports)) {
    assert.match(v, /^data:text\/javascript;base64,/)
    if (k === 'three') continue
    const code = Buffer.from(v.split(',')[1], 'base64').toString()
    for (const dep of code.matchAll(/(?:\bfrom\s+|\bimport\(\s*)["']([^"']+)["']/g)) {
      assert.ok(Object.hasOwn(imports, dep[1]), k + ' needs ' + dep[1])
    }
    assert.doesNotMatch(code, /\/api\/town|process\.env/)
    if (['gallery/town.js', 'gallery/town-source.js'].includes(k))
      assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|WebSocket/)
    if (k === 'gallery/town-source.js') assert.match(code, /offline = true/)
  }
})
