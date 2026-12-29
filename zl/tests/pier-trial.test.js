import test from 'node:test'
import assert from 'node:assert/strict'
import { sweepPier } from '../skill-engine/pier-trial.js'
import { stations } from '../skill-engine/river.js'
import { trial } from '../skill-engine/workbench.js'
import { mockup } from '../sandbox/mockup.js'
const site = { station: 0, wood: 8, stone: 16 }
const input = { kg: 600, beam: false, raised: true }
test('石峡口偏移一米，用承重余量换取航道，质量仅差一公斤时结论改变', () => {
  const sample = sweepPier(site, input)
  assert.deepEqual(
    sample.options.map((p) => p.left),
    [2, 4],
  )
  assert.equal(sample.positions[2].result.load, 800)
  assert.equal(sample.positions[2].result.channel, 2.5)
  assert.equal(sample.positions[1].result.load, 600)
  assert.equal(sample.positions[1].result.channel, 3.5)
  assert.equal(sweepPier(site, { ...input, kg: 601 }).options.length, 0)
  assert.equal(sweepPier(site, { ...input, kg: 601, beam: true }).options.length, 4)
  assert.equal(sweepPier(site, { ...input, raised: false }).options.length, 0)
})
test('11 处河段所有接缝的三维桥墩、较宽侧航线和载荷与同一份材料相符', () => {
  for (const { station, width } of stations)
    for (const beam of [true, false]) {
      const w = { station, wood: 16, stone: 12 }
      const { parts, positions, center } = sweepPier(w, { ...input, beam })
      assert.equal(positions.length, width - 1)
      const old = trial(w, parts)
      for (const p of positions) {
        const { result, left, right } = p
        const supports = []
        const pose = mockup(parts, result, (color, x) => {
          if (color === '#747e73') supports.push(x)
        })
        assert.equal(supports[2] + width / 2, left)
        assert.equal(result.load, Math.floor((beam ? 4800 : 2400) / Math.max(left, right)))
        assert.equal(result.channel, Math.max(left, right) - 0.5)
        assert.equal(width / 2 - Math.abs(pose.lane), result.channel / 2)
        assert.equal(pose.lane < 0, left > right)
        assert.equal(result.wood, old.wood)
        assert.equal(result.stone, old.stone)
        if (left === center) assert.deepEqual(result, { ...old, pierAt: left })
      }
    }
})
test('试验拒绝缺料、无墩、岸上或非整数支点，试验不改动现场', () => {
  const parts = sweepPier(site, input).parts
  for (const x of [0, null, 1.2, 6, '1', -1]) assert.throws(() => trial(site, parts, x), /整米/)
  assert.throws(() => trial(site, { ...parts, pier: false }, 2), /整米/)
  assert.throws(() => sweepPier({ ...site, wood: 5 }, input), /木板/)
  assert.throws(() => sweepPier({ ...site, stone: 8 }, input), /石料/)
  assert.throws(() => sweepPier(site, { ...input, kg: 0 }), /总重/)
  assert.deepEqual(site, { station: 0, wood: 8, stone: 16 })
})
