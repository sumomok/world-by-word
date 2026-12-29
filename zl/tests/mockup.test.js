import test from 'node:test'
import assert from 'node:assert/strict'
import { trial } from '../skill-engine/workbench.js'
import { stations } from '../skill-engine/river.js'
import { mockup } from '../sandbox/mockup.js'

function draw(row, extra = {}) {
  const parts = {
    deck: row.width,
    boards: 0,
    inner: 2,
    outer: 4,
    pier: false,
    raised: false,
    beam: false,
    ...extra,
  }
  const result = trial({ ...row, wood: 32, stone: 16 }, parts)
  const boxes = []
  const pose = mockup(parts, result, (color, x, y, z, w, h, d) =>
    boxes.push({ color, x, y, z, w, h, d }),
  )
  return { ...pose, result, boxes }
}
test('各桥址的墩位、最宽航道和梁底净空与承载实验一致', () => {
  for (const row of stations)
    for (let mask = 0; mask < 8; mask++) {
      const pier = !!(mask & 1),
        beam = !!(mask & 2),
        raised = !!(mask & 4)
      const { result, top, lane, half, boxes } = draw(row, { pier, beam, raised })
      assert.equal(half * 2, row.width)
      assert.equal(half - lane, result.channel / 2)
      assert.ok(Math.abs(top - 0.17 - (beam ? 0.26 : 0) - result.clearance) < 1e-8)
      for (const b of boxes) {
        assert.ok([b.x, b.y, b.z, b.w, b.h, b.d].every(Number.isFinite))
        assert.ok(b.w > 0 && b.h > 0 && b.d > 0)
      }
      const heads = boxes.filter((b) => b.color === '#747e73')
      assert.equal(heads.length, pier ? 3 : 2)
      if (pier) assert.equal(heads[2].x + 0.5, lane - result.channel / 2)
      const rails = boxes.filter((b) => b.color === (result.boat ? '#c5ffe7' : '#ff994f'))
      assert.equal(rails.length, 22)
      assert.equal(rails.at(-1).x - rails[0].x, 3)
    }
})
test('每铺一块板替换一米虚线，缺板时不显示航线或虚假桥面', () => {
  const row = stations[5]
  for (let deck = 0; deck < row.width; deck++) {
    const { boxes } = draw(row, { deck })
    assert.equal(boxes.filter((b) => b.color === '#abfff1').length, 4 * (row.width - deck))
    assert.equal(boxes.filter((b) => b.color === '#207b72').length, 2 * deck)
    assert.equal(boxes.filter((b) => ['#de984c', '#e9b266'].includes(b.color)).length, 3 * deck)
    assert.equal(boxes.filter((b) => ['#ff994f', '#c5ffe7'].includes(b.color)).length, 0)
  }
})
