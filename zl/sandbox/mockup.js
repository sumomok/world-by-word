// Local bridge section in metres. Camera and trial vehicles share the same
// deck, clearances and widest navigable channel as the workshop probes.
export function mockup(parts, result, box, guides = true) {
  const { width, clearance } = result
  const half = width / 2
  const pier = (result.pierAt ?? parts.pierAt ?? Math.floor(width / 2)) - half
  const top = clearance + (parts.beam ? 0.26 : 0) + 0.17
  // Centre the sailing line in the larger opening. Ties use the right lane.
  const lane = parts.pier ? (pier + (pier > 0 ? -1 : 1) * (half + 0.5)) / 2 : 0
  const active = parts.deck || parts.raised || parts.beam || parts.pier
  function masonry(x, w, h) {
    const rows = Math.ceil(h / 0.36)
    for (let row = 0; row < rows; row++) {
      const n = row % 2 ? 2 : 3
      for (let i = 0; i < n; i++) {
        box(
          (i + row) % 2 ? '#a2a69b' : '#b7baaa',
          x,
          ((row + 0.5) * h) / rows,
          ((i - (n - 1) / 2) * 2.58) / n,
          w,
          h / rows - 0.014,
          2.58 / n - 0.02,
        )
      }
    }
    box('#747e73', x, h - 0.06, 0, w, 0.12, 2.62)
  }
  if (active) {
    for (const d of [-1, 1]) {
      masonry(d * (half + 0.55), 1.1, top - 0.17)
      box('#ddb069', d * (half + 0.55), top - 0.085, 0, 1.1, 0.17, 2.5)
    }
    if (parts.pier) masonry(pier, 1, clearance)
  }
  for (const d of [-1, 1]) {
    if (parts.beam) box('#824628', 0, clearance + 0.13, d * 0.82, width + 0.18, 0.26, 0.24)
    for (let i = 0; i < width; i++) {
      const x = i - half + 0.5
      if (i < parts.deck) {
        if (d === 1)
          for (let j = 0; j < 3; j++) {
            box((i + j) % 2 ? '#de984c' : '#e9b266', x + (j - 1) / 3, top - 0.085, 0, 0.322, 0.17, 2.45)
          }
        box('#633b27', x, top + 0.008, d * 0.95, 0.09, 0.018, 0.09)
        box('#207b72', x, top - 0.088, d * 1.23, 0.96, 0.1, 0.033)
      } else {
        for (const offset of [-0.25, 0.25]) box('#abfff1', x + offset, top, d * 1.18, 0.32, 0.045, 0.064)
      }
    }
    if (guides && result.walk)
      for (let j = -5; j <= 5; j++) {
        box(result.boat ? '#c5ffe7' : '#ff994f', lane + d * 1.5, 0.07, j * 0.56, 0.065, 0.028, 0.31)
      }
  }
  return { lane, top, half }
}
