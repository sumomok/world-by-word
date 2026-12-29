import test from 'node:test'
import assert from 'node:assert/strict'
import { stations } from '../skill-engine/river.js'
import { beginLayout, layoutReading } from '../skill-engine/layout-run.js'
import { layoutExample, layoutFrames } from '../skill-engine/layout-film.js'
import { layoutModel } from '../sandbox/layout-model.js'

test('三维回放按每一秒的真实水量与部件渲染，桥面和水槽可分开观察', () => {
  const example = layoutExample(),
    { site, parts } = example
  for (const frame of layoutFrames(site, parts, false, example)) {
    for (const run of [frame.a, frame.b]) {
      const snap = structuredClone(run)
      const boxes = layoutModel(run, layoutReading(site, run))
      const channel = layoutModel(run, layoutReading(site, run), 'channel')
      const bridge = layoutModel(run, layoutReading(site, run), 'bridge')
      assert.equal(boxes.length, channel.length + bridge.length)
      for (const key of ['inner', 'outer']) {
        const cell = boxes.find((box) => box.kind === key)
        assert.equal(cell.h, run.water.actual[key] / 1000)
        assert.equal(cell.y - cell.h / 2, 0)
      }
      assert.equal(channel.filter((box) => box.kind === 'board').length, run.parts.boards)
      assert.equal(bridge.filter((box) => box.color === '#207b72').length, run.parts.deck * 2)
      assert.equal(channel.filter((box) => box.kind === 'tick').length, 12)
      if (frame.a.water.seconds === 3)
        assert.equal(channel.filter((box) => box.kind === 'spill').length, run === frame.a ? 3 : 0)
      assert.deepEqual(run, snap)
    }
  }
})
test('十一处河段的空槽满槽和全套支撑都在渲染预算内，干池不生成水块', () => {
  for (const { station, width } of stations)
    for (const n of [0, 6]) {
      const site = { station, wood: 32, stone: 16 }
      const run = beginLayout(site, {
        boards: n,
        deck: width,
        inner: n,
        outer: 6 - n,
        pier: true,
        raised: true,
        beam: true,
      })
      const boxes = layoutModel(run, layoutReading(site, run))
      assert.ok(boxes.length <= 384)
      assert.equal(boxes.filter((b) => b.kind === (n ? 'outer' : 'inner')).length, 0)
      assert.equal(boxes.find((b) => b.kind === (n ? 'inner' : 'outer')).h, 3)
      for (const { x, y, z, w, h, d } of boxes) {
        assert.ok([x, y, z, w, h, d].every(Number.isFinite))
        assert.ok(w > 0 && h > 0 && d > 0)
      }
    }
})
