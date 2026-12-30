import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGame, observe, step, legalActions } from '../duel/engine.js'

const shoot = (g) => ({ type: 'focus', lane: 1, wall: g.front })
const stay = (g) => ({ type: 'hold', wall: g.front })

test('01 • no targeting through a standing wall, including a forged action', () => {
  const g = createGame(13),
    pristine = structuredClone(g)
  for (const wall of [1, 2]) {
    assert.throws(() => step(g, { ...shoot(g), wall }, stay(g)), /接敌/)
    assert.deepEqual(g, pristine)
  }
  for (let i = 0; i < 3; i++) {
    step(g, shoot(g), stay(g))
    assert.deepEqual(g.walls.slice(1), pristine.walls.slice(1))
  }
})

test('01 • breach opens exactly the next contour for both sides and absorbs overkill', () => {
  const g = createGame()
  for (let i = 0; i < 3; i++) {
    while (g.front === i && !g.result) {
      assert.ok(legalActions(g, 'attack').every((o) => o.wall === i))
      step(g, shoot(g), stay(g))
      for (const w of g.walls.slice(i + 1)) assert.deepEqual(w.hp, [100, 100, 100])
    }
    assert.equal(g.front, i + 1)
    assert.equal(g.last.event, 'breach')
    for (const team of ['attack', 'defend']) {
      const v = observe(g, team)
      assert.equal(v.walls[i].fallen, true)
      assert.deepEqual(
        v.walls.map((w) => w.attackable),
        [0, 1, 2].map((n) => n === i + 1),
      )
    }
  }
  assert.deepEqual(g.result, { winner: 'attack', reason: 'core' })
})

test('01 • withdrawal, reserve and temporary recapture close the route again', () => {
  const g = createGame(2)
  step(g, shoot(g), { type: 'reserve', wall: 0 })
  assert.equal(g.walls[1].garrison, 2)
  while (!g.front) step(g, shoot(g), stay(g))
  assert.equal(g.walls[1].garrison, 3)
  step(g, { type: 'wait', wall: 1 }, { type: 'reclaim', wall: 1 })
  assert.equal(g.front, 0)
  assert.equal(observe(g, 'defend').walls[1].attackable, false)
  assert.ok(!legalActions(g, 'defend').some((a) => a.type === 'reclaim'))
  assert.equal(g.walls[0].hp[1], 32)
})
