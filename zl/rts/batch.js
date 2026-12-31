import { createSession, review } from './referee.js'
import { LIMIT, openings, HZ, VERSION } from './rules.js'
import { snapshot } from './match.js'
import { deepStrictEqual, equal, ok } from 'node:assert/strict'

const seeds = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [10, 11]
const rows = []
for (const seed of seeds)
  for (const left of openings)
    for (const right of openings) {
      const config = { human: null, styles: [left, right], seed }
      const s = createSession(config)
      const g = s.world
      let peak = 0,
        contact = null
      for (let i = 0; i < LIMIT && !g.end; i++) {
        s.advance()
        if (g.shots.length && contact === null) contact = g.tick / HZ
        peak = Math.max(peak, g.units.length)
      }
      ok(g.end)
      const r = review(g)
      r.seek(g.tick)
      deepStrictEqual(snapshot(r.world), snapshot(g))
      deepStrictEqual(r.world.log, g.log)
      for (const side of g.sides) equal(side.ore, 245 + side.income - side.spent)
      rows.push({
        seed,
        left,
        right,
        seconds: g.tick / HZ,
        contact,
        peak,
        winner: g.end.winner,
        reason: g.end.reason,
        kills: g.sides.map((s) => s.kills),
        gathered: g.sides.map((s) => s.income),
        orders: g.sides.map((s) => s.commands),
        refused: s.failed.length,
      })
      if (s.failed.length) console.error(seed, left, right, s.failed.slice(0, 2))
    }
const wins = [0, 1, null].map((id) => rows.filter((r) => r.winner === id).length)
console.log(
  JSON.stringify(
    {
      version: VERSION,
      games: rows.length,
      checkedReplays: rows.length,
      wins: { left: wins[0], right: wins[1], draw: wins[2] },
      refused: rows.reduce((n, r) => n + r.refused, 0),
      rows,
    },
    null,
    2,
  ),
)
