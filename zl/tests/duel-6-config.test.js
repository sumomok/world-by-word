import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, readFile } from 'node:fs/promises'
import { pilot } from '../duel/policy.js'
import { match } from '../duel/trial.js'
import { summarize } from '../duel/replay.js'

test('06 • paired seeds, only defender reserve threshold changes from 40% to 20%', async () => {
  const pairs = []
  for (let seed = 0; seed < 8; seed++) {
    const cases = []
    for (const threshold of [40, 20]) {
      const tape = await match({ seed, defender: pilot('defend', { threshold }) })
      const firstReserve = tape.rounds.findIndex((r) => r.actions[1].type === 'reserve') + 1
      cases.push({ threshold, firstReserve, ...summarize(tape) })
    }
    pairs.push(cases)
  }
  assert.deepEqual(
    pairs[2].map((r) => [r.firstReserve, r.winner]),
    [
      [6, 'attack'],
      [10, 'defend'],
    ],
  )
  const flips = pairs.filter(([a, b]) => a.winner !== b.winner).length
  assert.ok(flips > 0)
  console.log(
    '相同种子 2，预备队首次调动与胜方',
    pairs[2].map((r) => [r.firstReserve, r.winner]),
    '胜方改变的组数',
    flips,
  )
  const file = new URL('../duel/proof/thresholds.json', import.meta.url)
  if (process.env.SAVE_DUEL_PROOF === '1')
    await writeFile(file, '[\n' + pairs.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n')
  assert.deepEqual(pairs, JSON.parse(await readFile(file, 'utf8')))
})
