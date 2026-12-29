import { mockup } from './mockup.js'

// The channel and the bridge are two separate instruments in the workshop.
// Water heights and board spacing are in metres. Pool widths are enlarged
// for the cutaway; the bridge's navigation clearance is measured separately.
export function layoutModel(run, result, view = 'both') {
  const { parts, water } = run
  const boxes = []
  const box = (color, x, y, z, w, h, d, kind = 'solid') => boxes.push({ color, x, y, z, w, h, d, kind })
  const half = result.width / 2
  if (view !== 'channel') {
    const z = view === 'both' ? -2.45 : 0
    const bridge = (color, x, y, d, ...size) => box(color, x, y, d + z, ...size)
    const { top } = mockup(parts, result, bridge, false)
    bridge('#386b72', 0, -0.28, 0, result.width + 3.4, 0.46, 3.92)
    bridge('#4aa6b5', 0, -0.09, 0, result.width, 0.17, 3.9)
    for (let i = 0; i < 7; i++) {
      bridge(
        '#bce8da',
        -half + 0.6 + (i * (result.width - 1.2)) / 6,
        0.002,
        1.5 + (i % 3) * 0.13,
        0.32 + (i % 2) * 0.22,
        0.01,
        0.033,
      )
    }
    for (const side of [-1, 1]) {
      bridge('#90846b', side * (half + 0.86), 0.2, 0, 1.72, 0.67, 3.94)
      bridge('#90ae69', side * (half + 0.86), 0.58, 0, 1.72, 0.16, 3.94)
      if (parts.deck || parts.pier || parts.beam || parts.raised) {
        bridge('#beac82', side * (half + 1.4), (top + 0.6) / 2, 0, 0.6, top - 0.6, 2.46)
      }
      for (const d of [-1, 1]) {
        bridge('#4a7050', side * (half + 1.39), 0.8, d * 1.63, 0.55, 0.38, 0.42)
        bridge('#78a64e', side * (half + 1.3), 1.04, d * 1.58, 0.39, 0.2, 0.31)
      }
    }
  }
  if (view !== 'bridge') {
    const z = view === 'both' ? 2.1 : 0
    const tank = (color, x, y, d, ...size) => box(color, x, y, z + d, ...size)
    tank('#566862', 0, -0.22, 0, 8.4, 0.44, 2.75)
    tank('#839188', 0, 1.54, -1.22, 8.4, 3.08, 0.18)
    for (const side of [-1, 1]) {
      const kind = side < 0 ? 'inner' : 'outer'
      const h = water.actual[kind] / 1000
      tank('#849588', side * 4.1, 1.54, 0, 0.2, 3.08, 2.58)
      tank('#c8cbb8', side * 4.1, 3.1, 0, 0.24, 0.08, 2.61)
      tank('#425651', side * 4.1, 1.5, 1.31, 0.22, 3, 0.055)
      for (let j = 1; j <= 6; j++) {
        tank('#fff6cf', side * 4.1, j * 0.5, 1.35, j % 2 ? 0.115 : 0.195, 0.036, 0.04, 'tick')
      }
      if (h > 0) {
        tank(side < 0 ? '#45afa6' : '#378fc1', side * 2, h / 2, 0, 4, h, 2.24, kind)
        for (let j = 0; j < 4; j++) {
          tank(
            '#a9ebed',
            side * (0.7 + j * 0.82),
            h + 0.006,
            (((j * 7) % 5) - 2) * 0.36,
            0.46,
            0.012,
            0.045,
          )
        }
      }
    }
    // A short cascade marks predicted overtopping only. Never move the
    // displayed surfaces ahead of the measured frame, or depict a seam leak as a spill.
    if (Math.abs(result.outward) > result.leak) {
      const high = Math.max(water.actual.inner, water.actual.outer) / 1000
      const low = Math.min(water.actual.inner, water.actual.outer) / 1000
      const direction = Math.sign(result.outward)
      for (let i = -1; i <= 1; i++) {
        const d = i * 0.58
        tank('#91ddeb', direction * 0.16, high + 0.012, d, 0.53, 0.024, 0.23, 'spill')
        tank('#72cbd5', direction * 0.4, (high + low) / 2, d, 0.05, high - low, 0.23)
        tank('#d7f6f0', direction * 0.49, low + 0.024, d, 0.36, 0.048, 0.32)
      }
    }
    if (parts.boards) {
      for (const d of [-1, 1]) {
        tank('#4e5854', 0, 1.55, d * 1.19, 0.41, 3.1, 0.2)
        tank('#c5b58b', 0, 3.13, d * 1.19, 0.46, 0.09, 0.24)
      }
      for (let i = 0; i < parts.boards; i++) {
        tank(i % 2 ? '#d88939' : '#ecaa52', 0, 0.25 + i * 0.5, 0, 0.32, 0.48, 2.25, 'board')
        tank('#8b4c28', 0, 0.49 + i * 0.5, 0, 0.32, 0.02, 2.25)
        tank('#f1af54', 0, 0.25 + i * 0.5, 1.33, 0.63, 0.39, 0.2)
        tank('#824c24', 0, 0.25 + i * 0.5, 1.45, 0.12, 0.12, 0.06)
      }
    }
  }
  return boxes
}
