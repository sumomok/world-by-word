import * as T from 'three'

export const roofParts = Object.freeze(['tiledHip', 'tiledGable', 'ribDome'])

const { sin, cos, PI, max, min, round, hypot } = Math
const count = (x, lo, hi) => min(hi, max(lo, round(x)))
const sequence = (n, make) => Array.from({ length: n }, (_, i) => make(i))

// Join two matching boundaries even when the number of points changes.
// Each edge is used once in either direction. The seam therefore remains
// closed where a half tile abuts two full tiles, and at changes in rib pitch.
function surface(w, h, d) {
  const xyz = [],
    shades = []
  function vertex([x, y, z, tint = 1], tone) {
    xyz.push(x * w, (y - 0.5) * h, z * d)
    const light = min(1, tint * tone * (0.91 + 0.09 * y))
    shades.push(light, light, light)
  }
  function tri(a, b, c, tone = 1) {
    vertex(a, tone)
    vertex(b, tone)
    vertex(c, tone)
  }
  function quad(a, b, c, d, tone) {
    tri(a, b, c, tone)
    tri(a, c, d, tone)
  }
  function zip(a, b, tone = 1) {
    const n = a.length - 1,
      m = b.length - 1
    let i = 0,
      j = 0
    while (i < n || j < m) {
      if (j === m || (i < n && (i + 0.5) * m <= (j + 0.5) * n)) {
        tri(a[i], a[i + 1], b[j], tone)
        i++
      } else {
        tri(a[i], b[j + 1], b[j], tone)
        j++
      }
    }
  }
  function close(loop, point, tone) {
    for (let i = 0; i < loop.length; i++) tri(point, loop[i], loop[(i + 1) % loop.length], tone)
  }
  function finish() {
    const result = new T.BufferGeometry()
    result.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    result.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
    result.computeVertexNormals()
    return result
  }
  return { quad, zip, close, finish }
}

// Walk clockwise in plan, beginning at the left end of the front eave.
function edge(side, a, b, u, y, tone = 1) {
  const v = 2 * u - 1
  if (side === 0) return [a * v, y, b, tone]
  if (side === 1) return [a, y, -b * v, tone]
  if (side === 2) return [-a * v, y, -b, tone]
  return [-a, y, b * v, tone]
}
function merge(a, b = []) {
  return [...new Set([...a, ...b])].sort((u, v) => u - v)
}

function pitched(mesh, gable, style, w, h, d) {
  const { zip, quad, close } = mesh
  const real = style === 'real',
    tech = style === 'tech'
  // The old hip and gable share these bearing lines. A narrow, uninterrupted
  // crown allows a block, second storey or finial to sit at exactly +h/2.
  const ridge = gable ? 0.5 : 0.19
  const breadth = tech ? 0.062 : real ? 0.052 : 0.074
  const shoulder = tech ? 0.821 : real ? 0.862 : 0.814
  const lift = gable ? 0.007 : tech ? 0.009 : real ? 0.076 : 0.148
  const curb = tech ? 0.057 : real ? 0.043 : 0.065
  const rise = gable ? (tech ? 0.103 : real ? 0.089 : 0.117) : tech ? 0.13 : real ? 0.11 : 0.145
  const relief = tech ? 0.044 : real ? 0.049 : 0.076
  const courses = count(
    hypot(0.47 * d, 0.74 * h) / (tech ? 0.34 : real ? 0.243 : 0.377),
    2,
    tech ? 3 : real ? 5 : 4,
  )
  const halfWidth = (s) => 0.5 - (0.5 - ridge) * s
  const halfDepth = (s) => 0.5 - (0.5 - breadth) * s
  const height = (s, u) =>
    rise +
    (shoulder - rise) * s * (1 - (tech ? 0 : real ? 0.148 : 0.24) * (1 - s)) +
    lift * (1 - s) ** 3 * (2 * u - 1) ** 4
  function point(side, s, u, delta = 0, tone = 1) {
    return edge(side, halfWidth(s), halfDepth(s), u, height(s, u) + delta, tone)
  }
  function border(side, s, u) {
    const f = min(u, 1 - u) / curb
    if (f > 0.98) return point(side, s, u, 0, 0.61)
    return point(side, s, u, relief * (1 - s) * (f > 0.1 ? 0.82 : 1.36), f > 0.1 ? 0.88 : 1.04)
  }

  // The profiles are shared by all four sides. Even the underside is a
  // single full-size plane, including the corners supported by columns.
  const apron = tech
    ? [
        [0, 0.5, 0.52],
        [0.032, 0.5, 0.66],
        [0.047, 0.476, 0.32],
        [0.083, 0.476, 0.44],
        [0.117, 0.5, 0.96],
      ]
    : real
      ? [
          [0, 0.5, 0.57],
          [0.024, 0.5, 0.48],
          [0.033, 0.488, 0.4],
          [0.049, 0.488, 0.66],
          [0.059, 0.5, 0.92],
          [0.09, 0.5, 0.79],
        ]
      : [
          [0, 0.5, 0.58],
          [0.043, 0.5, 0.57],
          [0.061, 0.482, 0.42],
          [0.091, 0.5, 0.93],
          [0.116, 0.5, 0.72],
        ]
  const corners = sequence(4, (i) => edge(i, 0.5, 0.5, 0, 0))
  quad(...corners.reverse(), 0.52)
  function eave(side, rim) {
    let prev
    for (const [levelY, r, tone] of apron) {
      const y = (levelY * (rise - 0.033)) / apron.at(-1)[0]
      const level = [edge(side, r, r, 0, y), edge(side, r, r, 1, y)]
      if (prev) zip(prev, level, tone)
      prev = level
    }
    const lip = rim.map(([x, , z]) => [x, rise - 0.011, z])
    zip(prev, lip, 0.97)
    zip(lip, rim, tech ? 0.51 : 0.81)
  }

  // Shift butt joints on alternate rows. The union of the two cut lists
  // forms the exposed groove shared by the tiles above and below.
  function rows(side) {
    const end = side % 2
    const nominal = count((end ? d : w) / (tech ? 0.374 : real ? 0.219 : 0.328), 3, end ? 5 : 7)
    return sequence(courses, (i) => {
      const s = (i + 0.5) / courses
      const n = max(1, round(nominal * 2 * (end ? halfDepth(s) : halfWidth(s))))
      const shift = i % 2 && n > 1 ? 0.5 : 0
      return sequence(n + 1, (j) => {
        if (j === 0) return curb
        if (j === n) return 1 - curb
        // Divide first so coincident cuts (e.g. 1/2 and 3/6) use the
        // exact same coordinate, including at the centre of the panel.
        const u = (j - shift) / (n - 2 * shift)
        return curb + (1 - 2 * curb) * u
      })
    })
  }
  function panel(side, row, col, low, high, a, b) {
    const s = row / courses
    const margin = (b - a) * (tech ? 0.049 : real ? 0.028 : 0.033)
    const shade = (row * 7 + col * 11) % 5
    const tone = tech ? (shade === 0 ? 0.61 : 0.89) : 0.813 + shade * 0.046
    const delta = relief * min(1, 3.4 / courses)
    const p = (f, u, r, k = 1) => point(side, f, u, delta * r, tone * k)
    if (tech) {
      // A pressed panel has four clipped corners. Occasional shallow
      // recesses are folds in the panel itself, with no second sheet.
      const seam = (r, lift, cut = margin) => [
        p(s + r / courses, a + cut, lift),
        p(s + r / courses, b - cut, lift),
      ]
      const outline = [seam(0.074, 1.034, margin * 3.12), seam(0.18, 1)]
      const groove = (row + col) % 3 === 0
      if (groove) outline.push(seam(0.626, 0.85), seam(0.711, 0.55))
      outline.push(seam(0.814, 0.787), seam(0.923, 0.751, margin * 3.12))
      zip(low, outline[0], 0.62)
      for (let i = 1; i < outline.length; i++)
        zip(outline[i - 1], outline[i], groove && i === 3 ? 0.32 : i === 1 ? 1.13 : 0.96)
      zip(outline.at(-1), high, 0.43)
      zip(
        outline.map((row) => row[0]),
        [low[0], high[0]],
        0.51,
      )
      zip(
        [low.at(-1), high.at(-1)],
        outline.map((row) => row[1]),
        0.51,
      )
    } else {
      // Roll the nose of each tile over a darkened drip edge. The
      // narrower half tiles finish alternate rows.
      const foot = (row + 0.055) / courses
      const top = (row + 0.944) / courses
      const m = (a + b) / 2
      const lower = [p(foot, a + margin, 0.61), p(foot, m, 1.339, 1.097), p(foot, b - margin, 0.61)]
      const upper = [p(top, a + margin, 0.211), p(top, m, 0.784, 1.049), p(top, b - margin, 0.211)]
      zip(low, lower, 0.72)
      zip(lower, upper)
      zip(upper, high, 0.61)
      quad(low[0], lower[0], upper[0], high[0], 0.62)
      quad(low.at(-1), high.at(-1), upper.at(-1), lower.at(-1), 0.62)
    }
  }

  function slope(side) {
    const cuts = rows(side)
    const lines = sequence(courses + 1, (i) => {
      const joints = merge(cuts[i - 1] ?? [], cuts[i])
      const s = i / courses
      const all = [0, curb * 0.57, ...joints, 1 - curb * 0.57, 1]
      return { all: all.map((u) => border(side, s, u)), joints }
    })
    eave(side, lines[0].all)
    for (let i = 0; i < courses; i++) {
      const low = lines[i],
        high = lines[i + 1]
      const trimTone = i % 2 ? 0.93 : 1.03
      zip(low.all.slice(0, 3), high.all.slice(0, 3), trimTone)
      zip(low.all.slice(-3), high.all.slice(-3), trimTone)
      for (let j = 0; j < cuts[i].length - 1; j++) {
        const a = cuts[i][j],
          b = cuts[i][j + 1]
        const span = (l) => l.all.slice(2 + l.joints.indexOf(a), 3 + l.joints.indexOf(b))
        panel(side, i, j, span(low), span(high), a, b)
      }
    }
    return lines.at(-1).all
  }

  // Recess the ends between two sloping verge boards. Their outer arris
  // coincides with the gable edge for the full length of both roof planes.
  function gableEnd(side) {
    // Half a verge in [position, recess, following face tone]. The central
    // member continues to the ridge between braces or folded metal seams.
    const half = tech
      ? [
          [0, 0, 0.98],
          [0.061, 0, 0.4],
          [0.085, 0.017, 0.31],
          [0.107, 0.017, 0.98],
          [0.129, 0.008, 0.79],
          [0.338, 0.008, 0.45],
          [0.355, 0.023, 0.27],
          [0.401, 0.023, 0.7],
          [0.439, 0, 0.97],
        ]
      : real
        ? [
            [0, 0, 0.94],
            [0.091, 0, 0.46],
            [0.139, 0.019, 0.74],
            [0.431, 0.019, 0.49],
            [0.457, 0, 0.94],
          ]
        : [
            [0, 0, 1],
            [0.091, 0, 0.56],
            [0.127, 0.026, 0.83],
            [0.246, 0.026, 0.52],
            [0.272, 0.009, 0.98],
            [0.308, 0.009, 0.49],
            [0.333, 0.026, 0.82],
            [0.419, 0.026, 0.56],
            [0.465, 0, 1],
          ]
    const trim = [
      ...half,
      ...half
        .slice()
        .reverse()
        .map(([u, inset]) => [1 - u, inset]),
    ]
    let prev
    for (let i = 0; i <= courses; i++) {
      const s = i / courses
      const y = border(0, s, 0)[1]
      const band = trim.map(([u, inset]) => edge(side, 0.5 - inset * (1 - s), halfDepth(s), u, y))
      if (!prev) eave(side, band)
      else
        for (let j = 0; j < band.length - 1; j++) {
          const tone = half[min(j, band.length - 2 - j)][2]
          quad(prev[j], prev[j + 1], band[j + 1], band[j], tone)
        }
      prev = band
    }
    return prev
  }

  const ends = sequence(4, (i) => (gable && i % 2 ? gableEnd(i) : slope(i)))

  // A continuous flat spine carries segmented ridge covers. The collars
  // narrow transversely, so no joints ever open in the bearing surface.
  const segments = count((2 * ridge * w) / (tech ? 0.383 : real ? 0.263 : 0.335), 3, 6)
  const profile = tech
    ? [
        [0.869, 1],
        [0.937, 0.985],
        [0.964, 0.63],
        [1, 0.615],
      ]
    : real
      ? [
          [0.883, 1],
          [0.955, 0.735],
          [1, 0.287],
        ]
      : [
          [0.857, 1],
          [0.927, 0.875],
          [0.982, 0.489],
          [1, 0.273],
        ]
  const rails = sequence(3 * segments + 1, (i) => {
    const t = (Math.floor(i / 3) + [0, 0.168, 0.874][i % 3]) / segments
    const x = ridge * (2 * t - 1)
    const collar = i % 3 === 0 ? 1 : tech ? 0.761 : 0.823
    const half = profile.map(([y, r], j) => [x, y, breadth * r * (j ? collar : 1)])
    return [
      ...half,
      ...half
        .slice()
        .reverse()
        .map(([x, y, z]) => [x, y, -z]),
    ]
  })
  for (let i = 1; i < rails.length; i++) {
    const a = rails[i - 1],
      b = rails[i]
    const tone = i % 3 === 1 ? 0.59 : i % 3 === 2 ? 0.91 : 1
    for (let j = 1; j < a.length; j++) quad(a[j - 1], b[j - 1], b[j], a[j], tone)
  }
  zip(
    ends[0],
    rails.map((l) => l[0]),
    0.76,
  )
  zip(ends[2], rails.map((l) => l.at(-1)).reverse(), 0.76)
  close([...ends[1], ...rails.at(-1).slice().reverse()], [ridge, 0.921, 0], 0.74)
  close([...ends[3], ...rails[0]], [-ridge, 0.921, 0], 0.74)
}

// The ribs and the spaces between them belong to the same skin. Alternate
// fine and coarse contours let the ribs die into the base and top mouldings.
function dome(mesh, style, w, d) {
  const real = style === 'real',
    tech = style === 'tech'
  const diameter = max(w, d)
  const n = real && diameter >= 0.86 ? 12 : 8
  const small = diameter < 0.5
  const ribs = tech
    ? [
        [0, 1, 1],
        [0.069, 1, 0.94],
        [0.089, 0.942, 0.47],
        [0.199, 0.942, 0.72],
        [0.801, 0.942, 0.72],
        [0.911, 0.942, 0.47],
        [0.931, 1, 0.94],
      ]
    : real
      ? [
          [0, 1, 1.06],
          [0.048, 0.992, 1.05],
          [0.104, 0.954, 0.49],
          [0.5, 0.967, 0.94],
          [0.896, 0.954, 0.49],
          [0.952, 0.992, 1.05],
        ]
      : [
          [0, 1, 1.12],
          [0.058, 0.991, 1],
          [0.12, 0.91, 0.65],
          [0.5, 0.964, 0.95],
          [0.88, 0.91, 0.65],
          [0.942, 0.991, 1],
        ]
  // Small corner cupolas keep the same silhouette and all eight ribs,
  // but a single crease per flank suffices at that scale.
  const flutes = small ? [ribs[0], ribs[2], [0.5, tech ? 0.942 : 0.964, 0.94], ribs.at(-2)] : ribs
  const ring = small
    ? [
        [0, 1, 1],
        [0.5, 1, 1],
      ]
    : [
        [0, 1, 1],
        [1 / 3, 1, 1],
        [2 / 3, 1, 1],
      ]
  // [elevation, diameter, tone, expose ribs]
  const profile = tech
    ? [
        [0, 1, 0.61],
        [0.067, 1, 0.92],
        [0.081, 0.943, 0.36],
        [0.116, 0.941, 0.45],
        [0.137, 0.99, 1],
        [0.171, 0.99, 0.94, 1],
        [0.35, 0.946, 0.85, 1],
        [0.369, 0.926, 0.47, 1],
        [0.398, 0.926, 0.91, 1],
        [0.595, 0.829, 0.88, 1],
        [0.624, 0.774, 0.48, 1],
        [0.652, 0.764, 0.99, 1],
        [0.807, 0.562, 0.83, 1],
        [0.868, 0.431, 0.89, 1],
        [0.884, 0.418, 0.46],
        [0.907, 0.431, 0.87],
        [0.953, 0.384, 1],
        [0.963, 0.302, 0.58],
        [1, 0.256, 0.91],
      ]
    : real
      ? [
          [0, 1, 0.65],
          [0.032, 1, 0.95],
          [0.043, 0.955, 0.48],
          [0.109, 0.953, 0.73],
          [0.124, 0.985, 0.89],
          [0.156, 0.989, 1, 1],
          [0.242, 0.981, 0.89, 1],
          [0.4, 0.94, 0.89, 1],
          [0.56, 0.842, 0.9, 1],
          [0.702, 0.696, 0.93, 1],
          [0.814, 0.52, 0.93, 1],
          [0.891, 0.356, 0.94, 1],
          [0.942, 0.196, 0.97, 1],
          [0.958, 0.184, 0.54],
          [0.973, 0.206, 0.97],
          [1, 0.161, 1],
        ]
      : [
          [0, 1, 0.7],
          [0.052, 1, 0.88],
          [0.086, 0.858, 0.46],
          [0.138, 0.843, 0.68],
          [0.156, 0.901, 0.96],
          [0.179, 0.898, 0.51, 1],
          [0.228, 0.961, 0.96, 1],
          [0.366, 1, 0.99, 1],
          [0.532, 0.924, 0.98, 1],
          [0.682, 0.747, 0.97, 1],
          [0.799, 0.512, 0.93, 1],
          [0.88, 0.277, 0.88, 1],
          [0.918, 0.186, 0.98, 1],
          [0.937, 0.185, 0.69],
          [0.966, 0.226, 0.98],
          [1, 0.164, 1],
        ]
  function contour([y, r, tone, fluted]) {
    const angles = fluted ? flutes : ring
    const line = []
    for (let i = 0; i < n; i++)
      for (const [u, stretch, light] of angles) {
        const a = ((i + u) * 2 * PI) / n
        const radius = r * 0.5 * stretch
        const patina = fluted && u > 0.1 && u < 0.9 ? (i % 2 ? 1 : tech ? 0.71 : 0.91) : 1
        line.push([radius * sin(a), y, radius * cos(a), tone * light * patina])
      }
    return line
  }
  let prev
  for (const row of profile) {
    const loop = contour(row)
    if (!prev) mesh.close([...loop].reverse(), [0, 0, 0], 0.61)
    else mesh.zip([...prev, prev[0]], [...loop, loop[0]])
    prev = loop
  }
  mesh.close(prev, [0, 1, 0], 0.97)
}

// All dimensions arrive in metres. Apply them before computing flat normals
// so even a centimetre-deep cornice can have a strongly asymmetric plan.
export function craftRoof(kind, style, w, h, d) {
  if (!roofParts.includes(kind)) throw new Error('未知屋面构件。')
  if (!['storybook', 'real', 'tech'].includes(style)) throw new Error('未知建筑风格。')
  if (![w, h, d].every((x) => Number.isFinite(x) && x > 0)) throw new Error('构件尺寸必须是正数。')
  const mesh = surface(w, h, d)
  if (kind === 'ribDome') dome(mesh, style, w, d)
  else pitched(mesh, kind === 'tiledGable', style, w, h, d)
  return mesh.finish()
}
