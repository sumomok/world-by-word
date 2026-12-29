import { crossing } from './river.js'
import { trial, loadProbe, checkMass } from './workbench.js'

// A fresh bridge-only sample uses the same stock at every joint. No water
// history or main workshop parts are changed when the support moves.
export function sweepPier(site, { kg, beam, raised }) {
  const { width } = crossing(site.station)
  checkMass(kg)
  const parts = { deck: width, pier: true, beam, raised, inner: 0, outer: 0, boards: 0 }
  const positions = Array.from({ length: width - 1 }, (_, index) => {
    const left = index + 1,
      right = width - left
    const result = trial(site, parts, left)
    const truck = loadProbe(result.load, kg)
    return {
      left,
      right,
      result,
      truck,
      side: left > right ? '左' : '右',
      both: truck.ok && result.boat,
    }
  })
  const center = Math.floor(width / 2)
  const options = positions
    .filter((p) => p.both)
    .sort((a, b) => a.result.span - b.result.span || a.left - b.left)
  return { width, parts, positions, center, options }
}
