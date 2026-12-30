import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, readFile } from 'node:fs/promises'
import { match, trials } from '../duel/trial.js'
import { summarize } from '../duel/replay.js'
import { limit } from '../duel/engine.js'

test('04 • 3×3 strategies across all eight tides over WebSocket, replay and supply curves', async () => {
  const rows = [],
    winners = new Set()
  for (const trial of trials) {
    const tape = await match(trial),
      s = summarize(tape)
    rows.push({ bots: [trial.attack, trial.defend], ...s })
    winners.add(s.winner)
    assert.equal(s.late, 0)
    assert.ok(s.turns <= limit)
    let front = 0
    for (const [, event, index] of s.events) {
      front += event === 'breach' ? 1 : -1
      assert.equal(front, index)
    }
    assert.equal(front === 3, s.winner === 'attack')
    for (const curve of [s.attack, s.defend]) {
      assert.equal(curve.length, s.turns + 1)
      assert.ok(curve.every((x, i) => x >= 0 && (!i || x <= curve[i - 1])))
    }
  }
  assert.equal(winners.size, 2)
  assert.ok(rows.some((row) => row.events.some((e) => e[1] === 'reclaim')))
  const file = new URL('../duel/proof/matches.json', import.meta.url)
  if (process.env.SAVE_DUEL_PROOF === '1')
    await writeFile(file, '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n')
  assert.deepEqual(rows, JSON.parse(await readFile(file, 'utf8')))
  console.log(
    '72 局攻胜 / 守胜',
    ...['attack', 'defend'].map((side) => rows.filter((r) => r.winner === side).length),
    '夺回',
    rows.filter((r) => r.events.some((e) => e[1] === 'reclaim')).length,
  )
})
