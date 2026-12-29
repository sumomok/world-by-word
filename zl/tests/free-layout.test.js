import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../skill-engine/engine.js'
import { benchAt, firstTrial, movePlank, trial } from '../skill-engine/workbench.js'
import { compileLesson, learn } from '../skill-engine/lessons.js'

const site = benchAt(initial())
const start = firstTrial(site)
test('逐块挪动同一批木板，实际水流、支承、载荷和可学技能一起变化', () => {
  let parts = start
  for (let n = 1; n <= 4; n++) {
    parts = movePlank(site, parts, 'boards', 'deck')
    const t = trial(site, parts)
    assert.equal(parts.boards, 4 - n)
    assert.equal(parts.deck, 4 + n)
    assert.equal(t.wood, 0)
    assert.equal(t.flow, '外水倒灌')
    assert.equal(t.load, n === 4 ? 300 : 0)
    assert.equal(t.stone, n === 4 ? 12 : 10)
  }
  const skill = compileLesson(learn(site, start, parts, '挪板'))
  assert.deepEqual(skill.targets, ['行人过河'])
  assert.deepEqual(skill.apply(site, start).losses, ['阻止倒灌'])
  assert.deepEqual(skill.apply(site, start).parts, parts)
  assert.deepEqual(start, firstTrial(site))
})

test('一次换位只结算结束时的支承用石，不会透支或提前扣板', () => {
  const small = { ...site, wood: 1, stone: 4 }
  const only = firstTrial(small)
  assert.equal(only.boards, 1)
  const after = movePlank(small, only, 'boards', 'deck')
  assert.equal(trial(small, after).stone, 0)
  assert.deepEqual(movePlank(small, after, 'deck', 'boards'), only)
  assert.throws(() => movePlank({ ...small, stone: 3 }, only, 'boards', 'deck'), /石料/)
  assert.equal(only.boards, 1)
  assert.equal(only.deck, 0)
})

test('拒绝空堆取料、同处移动、超过石槽和河宽、非木板区与无效起点', () => {
  const ample = { ...site, wood: 20 }
  assert.throws(() => movePlank(site, start, 'pile', 'deck'), /没有木板/)
  assert.throws(() => movePlank(site, start, 'deck', 'deck'), /不同/)
  assert.throws(() => movePlank(ample, { ...start, boards: 6 }, 'deck', 'boards'), /放满/)
  assert.throws(() => movePlank(ample, { ...start, deck: 8 }, 'pile', 'deck'), /放满/)
  for (const key of ['beam', 'inner', '__proto__', 'toString', 'stone', null, 1]) {
    assert.throws(() => movePlank(site, start, key, 'pile'))
    assert.throws(() => movePlank(site, start, 'boards', key))
  }
  assert.throws(() => movePlank(site, { ...start, deck: 8 }, 'deck', 'pile'), /没有多余/)
})

test('所有河宽下成功的搬动都可逆，每步守恒，梁、墩、高度和初始水位不变', () => {
  const places = ['boards', 'deck', 'pile']
  for (let station = 0; station < 11; station++) {
    const here = { station, wood: 20, stone: 16 }
    const width = trial(here, start).width
    for (let boards = 0; boards <= 6; boards++)
      for (let deck = 0; deck <= width; deck++) {
        const parts = { ...start, boards, deck, beam: true, raised: true, pier: true }
        for (const from of places)
          for (const to of places) {
            if (
              from === to ||
              parts[from] === 0 ||
              (to === 'boards' && boards === 6) ||
              (to === 'deck' && deck === width)
            )
              continue
            const next = movePlank(here, parts, from, to)
            assert.equal(next.boards + next.deck + trial(here, next).wood + 2, here.wood)
            assert.deepEqual(movePlank(here, next, to, from), parts)
          }
      }
  }
})
