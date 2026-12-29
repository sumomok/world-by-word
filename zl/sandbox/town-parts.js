import * as T from 'three'

export const architecturalParts = Object.freeze([
  'arch',
  'lattice',
  'railing',
  'stairs',
  'door',
  'shutter',
])

const { sin, cos, PI, max, min, round, sqrt } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]
const clipped = (x0, y0, x1, y1, c) => {
  const x = (x1 - x0) * c,
    y = (y1 - y0) * c
  return [
    [x0 + x, y0],
    [x1 - x, y0],
    [x1, y0 + y],
    [x1, y1 - y],
    [x1 - x, y1],
    [x0 + x, y1],
    [x0, y1 - y],
    [x0, y0 + y],
  ]
}
const xy = (path, z) => path.map(([x, y]) => [x, y, z])
// A left-to-right extrusion. In a side profile u measures run from the front.
const yz = (path, x) => path.map(([u, y]) => [x, y, 1 - u])

// Work in the unit box, then form normals in physical space. The three
// multipliers are neutral so the same stonework can be sandstone or marble.
export function craftPart(kind, style, w, h, d) {
  if (!architecturalParts.includes(kind)) throw new Error('未知建筑构件。')
  if (!['storybook', 'real', 'tech'].includes(style)) throw new Error('未知建筑风格。')
  if (![w, h, d].every((n) => Number.isFinite(n) && n > 0)) throw new Error('构件尺寸必须是正数。')
  const tech = style === 'tech',
    real = style === 'real'
  const positions = [],
    colors = []
  function vertex([x, y, z], tone) {
    positions.push((x - 0.5) * w, (y - 0.5) * h, (z - 0.5) * d)
    // Darken the foot of a post and the reveal of a recessed face.
    const light = min(1, tone * (0.84 + 0.105 * y + 0.055 * z))
    colors.push(light, light, light)
  }
  function face(a, b, c, tone) {
    vertex(a, tone)
    vertex(b, tone)
    vertex(c, tone)
  }
  // Connect two counter-clockwise contours. Reversing the sweep makes
  // the inside of a reveal face inward without requiring double-sided paint.
  function join(a, b, tone) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      const shade = typeof tone === 'number' ? tone : tone[i]
      face(a[i], a[j], b[j], shade)
      face(a[i], b[j], b[i], shade)
    }
  }
  function cap(loop, tone, reverse = false) {
    for (let i = 1; i < loop.length - 1; i++) {
      if (reverse) face(loop[0], loop[i + 1], loop[i], tone)
      else face(loop[0], loop[i], loop[i + 1], tone)
    }
  }
  // The arch and stair stringers are concave. Both end faces use the same
  // triangulation with opposite winding, leaving the opening truly empty.
  const triangulate = (points) =>
    T.ShapeUtils.triangulateShape(
      points.map(([x, y]) => new T.Vector2(x, y)),
      [],
    )
  function solid(profile, plane, a, b, tone, edgeTones = tone, indices = triangulate(profile)) {
    const low = plane(profile, a),
      high = plane(profile, b)
    for (const [i, j, k] of indices) {
      face(low[k], low[j], low[i], tone)
      face(high[i], high[j], high[k], tone)
    }
    join(low, high, edgeTones)
  }
  // Reliefs seat directly on a substrate. No duplicate contact faces.
  function relief(path, base, end, tone, bevel = 0, overhang = false) {
    if (overhang) cap(xy(path, base), tone * 0.57, true)
    const shoulder = end - (end - base) * bevel
    let front = xy(path, shoulder)
    join(xy(path, base), front, tone * 0.7)
    if (bevel) {
      const cx = path.reduce((v, p) => v + p[0], 0) / path.length
      const cy = path.reduce((v, p) => v + p[1], 0) / path.length
      const lip = xy(
        path.map(([x, y]) => [x + (cx - x) * bevel, y + (cy - y) * bevel]),
        end,
      )
      join(front, lip, tone * 1.17)
      front = lip
    }
    cap(front, tone)
  }
  // One moulding surrounds the opening. The slight reveal around its inner
  // edge also conceals the ends of the slats or glazing bars.
  const rimWidth = 0.087 * min(w, h)
  const fx = max(rimWidth / w, 0.048) * (tech ? 1.14 : 1)
  const fy = max(rimWidth / h, 0.046) * (tech ? 1.14 : 1)
  function frame(back = 0, front = 1, open = true) {
    const shape = tech ? clipped : rect
    const profile = tech
      ? [
          [0, back],
          [0, 0.74],
          [0.31, front],
          [0.64, front],
          [0.74, 0.8],
          [1, 0.8],
          [1, back],
        ]
      : real
        ? [
            [0, back],
            [0, 0.74],
            [0.16, front],
            [0.56, front],
            [0.74, 0.84],
            [0.86, 0.84],
            [1, 0.72],
            [1, back],
          ]
        : [
            [0, back],
            [0, 0.78],
            [0.23, front],
            [0.74, front],
            [1, 0.78],
            [1, back],
          ]
    const tones = tech
      ? [0.54, 1, 0.84, 0.44, 0.32, 0.55]
      : real
        ? [0.67, 1.12, 0.92, 0.73, 0.98, 0.62, 0.48]
        : [0.68, 1.1, 0.93, 0.84, 0.57]
    const rings = profile.map(([m, z]) => xy(shape(m * fx, m * fy, 1 - m * fx, 1 - m * fy, 0.046), z))
    for (let i = 1; i < rings.length; i++) join(rings[i - 1], rings[i], tones[i - 1])
    if (open) join(rings.at(-1), rings[0], 0.71)
  }
  function arch() {
    // A circular opening whenever height allows, a flattened arch in a
    // shallow lintel. Stones taper radially and leave mortar between joints.
    const n = tech ? 7 : real ? 11 : 9
    const rx = tech ? 0.315 : real ? 0.293 : 0.28
    const ry = min(0.48, (rx * w) / h)
    const spring = 0.765 - ry
    const radial = clamp((0.12 * w) / h, 0.048, 0.138)
    const vault = (angle, offset = 0) => [
      0.5 - (rx + 0.119 * offset) * cos(angle),
      spring + (ry + radial * offset) * sin(angle),
    ]
    const left = 0.5 - rx,
      right = 0.5 + rx
    const outline = [
      [0, 0],
      [left, 0],
    ]
    for (let i = 0; i <= n * 2; i++) outline.push(vault((i * PI) / (2 * n)))
    outline.push([right, 0], [1, 0], [1, 1], [0, 1])
    const base = 0.64
    solid(
      outline,
      xy,
      0,
      base,
      0.68,
      outline.map((_, i) => (i > 0 && i <= 2 * n + 2 ? 0.47 : 0.77)),
    )
    for (let i = 0; i < n; i++) {
      const key = i === (n - 1) / 2
      const m = tech ? 0.065 : 0.027
      const a = (PI * (i + m)) / n,
        b = (PI * (i + 1 - m)) / n
      const outer = key ? 1.37 : tech && i % 2 ? 0.76 : 1
      const inner = tech ? 0.18 : 0.092
      const path = [vault(a, inner), vault(b, inner), vault(b, outer), vault(a, outer)]
      relief(
        path,
        base,
        key ? 1 : tech ? 0.94 : 0.925 - 0.012 * (i % 3),
        key ? 1 : tech && i % 2 ? 0.46 : 0.79 + 0.057 * ((i * 7) % 4),
        tech ? 0.19 : 0.115,
      )
    }
    const course = (side, low, high, radius, z, c, bevel = 0.105) => {
      const x = 0.5 + side * (rx + 0.081)
      relief(rect(x - radius, low * spring, x + radius, high * spring), base, z, c, bevel)
    }
    for (const side of [-1, 1]) {
      course(side, 0, 0.166, 0.079, 0.966, 0.86)
      course(side, 0.178, 0.252, 0.068, 0.91, 0.48, 0)
      const blocks = real ? 2 : 1
      for (let i = 0; i < blocks; i++)
        course(
          side,
          0.266 + (i * 0.522) / blocks,
          0.266 + ((i + 1) * 0.522) / blocks - 0.01,
          0.056,
          0.861,
          tech ? 0.51 : 0.83 + i * 0.024,
          0.067,
        )
      course(side, 0.791, 0.871, 0.065, 0.9, 0.54)
      course(side, 0.882, 0.993, 0.08, 0.979, 0.98)
      if (tech) {
        const x = 0.5 + side * (rx + 0.081)
        relief(rect(x - 0.019, 0.343 * spring, x + 0.019, 0.688 * spring), 0.861, 0.94, 1, 0.18)
        for (const y of [0.079, 0.938])
          relief(
            rect(x - 0.018, (y - 0.024) * spring, x + 0.018, (y + 0.024) * spring),
            y < 0.5 ? 0.966 : 0.979,
            0.995,
            0.27,
          )
      }
    }
  }
  function lattice() {
    frame()
    const ratio = sqrt(w / h)
    const bars = (k) => {
      const n = real ? 2 * clamp(round(k * 2), 1, 3) + 1 : clamp(round((tech ? 3.1 : 2.8) * k), 2, 6)
      const division = 1 / (n + (real ? 1 : 0))
      return Array.from(
        { length: n - 1 },
        (_, i) => (i + 1 + (real && i >= n / 2 - 1 ? 1 : 0)) * division,
      )
    }
    const X = bars(ratio).map((t) => fx + (1 - 2 * fx) * t)
    const Y = bars(1 / ratio).map((t) => fy + (1 - 2 * fy) * t)
    const dx = min(0.12 / (X.length + 1), fx * 0.266)
    const dy = min(0.12 / (Y.length + 1), fy * 0.266)
    for (const y of Y)
      join(
        yz(rect(0.48, y - dy, 0.771, y + dy), fx),
        yz(rect(0.48, y - dy, 0.771, y + dy), 1 - fx),
        [0.51, 0.88, 0.59, 0.78],
      )
    for (const [i, x] of X.entries()) {
      const r = dx * (tech && i % 2 ? 0.63 : 1)
      const path = [
        [x - r, 0.19],
        [x + r, 0.19],
        [x + r, 0.445],
        [x + r * 0.69, 0.519],
        [x - r * 0.69, 0.519],
        [x - r, 0.445],
      ]
      const at = (y) => path.map(([u, v]) => [u, y, v + 0.204])
      // A CCW loop in XZ faces -Y, so join downwards.
      join(at(1 - 0.93 * fy), at(0.93 * fy), [0.55, 0.67, 1, 0.91, 1, 0.59])
    }
    if (real) {
      // A diamond fitted into the wide central light, with a raised fillet.
      // Its points meet the four central bars but the middle remains open.
      const a = X[X.length / 2] - 0.5,
        b = Y[Y.length / 2] - 0.5
      const diamond = (s, z) =>
        xy(
          [
            [0.5, 0.5 - b * s],
            [0.5 + a * s, 0.5],
            [0.5, 0.5 + b * s],
            [0.5 - a * s, 0.5],
          ],
          z,
        )
      const rear = diamond(1, 0.403),
        outer = diamond(1, 0.59),
        lip = diamond(0.929, 0.688),
        inside = diamond(0.761, 0.688),
        back = diamond(0.761, 0.403)
      join(rear, outer, 0.59)
      join(outer, lip, 1)
      join(lip, inside, 0.79)
      join(inside, back, 0.51)
      join(back, rear, 0.7)
    }
    const cx = X.length - 1,
      cy = Y.length - 1
    for (let i = 0; i <= cx; i++)
      for (let j = 0; j <= cy; j++) {
        if (real ? (i !== 0 && i !== cx) || (j !== 0 && j !== cy) : (i + j) % 2 === 1) continue
        const x = X[i],
          y = Y[j]
        const a = dx * (tech ? 1.45 : 2.1),
          b = dy * (tech ? 1.45 : 2.1)
        const plate = tech
          ? rect(x - a, y - b, x + a, y + b)
          : [
              [x, y - b],
              [x + a, y],
              [x, y + b],
              [x - a, y],
            ]
        relief(plate, 0.689, 0.887, real ? 0.48 : tech ? 0.27 : 1, 0.3, true)
      }
  }

  function railing() {
    // The newels carry the entire cap. Spindles sit between two continuous
    // rails, with open ends at each joint instead of overlapping end caps.
    const top = tech ? 0.8 : 0.823
    const path = tech
      ? [
          [0.09, top],
          [0.91, top],
          [1, 0.9],
          [0.91, 1],
          [0.09, 1],
          [0, 0.9],
        ]
      : real
        ? [
            [0.16, top],
            [0.84, top],
            [0.84, 0.86],
            [1, 0.89],
            [1, 0.951],
            [0.76, 1],
            [0.24, 1],
            [0, 0.951],
            [0, 0.89],
            [0.16, 0.86],
          ]
        : [
            [0.13, top],
            [0.87, top],
            [1, 0.934],
            [0.79, 1],
            [0.21, 1],
            [0, 0.934],
          ]
    solid(
      path,
      yz,
      0,
      1,
      0.84,
      path.map(([, y]) => (y === top ? 0.45 : y > 0.9 ? 1 : 0.71)),
    )
    const bays = clamp(round((w / h) * 0.87), 1, 4)
    const thick = clamp((0.093 * h) / w, 0.027, 0.105)
    const post = (x, levels, base = false) => {
      let ring
      for (const [y, r, t, c] of levels) {
        const next = rect(x - r, 0.5 - t, x + r, 0.5 + t).map(([a, b]) => [a, y, 1 - b])
        if (ring) join(ring, next, c)
        else if (base) cap(next, 0.56, true)
        ring = next
      }
    }
    const xAt = (i) => (i === bays ? 1 - thick : thick + ((1 - 2 * thick) * i) / bays)
    const rail = (x0, x1, y, r, c) => {
      const section = rect(0.31, y - r, 0.69, y + r)
      join(yz(section, x0), yz(section, x1), c)
    }
    for (let i = 0; i <= bays; i++) {
      const x = xAt(i)
      // The plinth, shaft and collar have separate profiles and tones.
      post(
        x,
        [
          [0, thick, 0.436],
          [0.107, thick, 0.436, 0.72],
          [0.154, thick * 0.76, 0.336, 1],
          [0.674, thick * 0.76, 0.336, tech ? 0.46 : 0.85],
          [0.72, thick * 0.95, 0.37, 1],
          [top, thick * 0.95, 0.323, 0.76],
        ],
        true,
      )
      if (!i) continue
      const x0 = xAt(i - 1) + 0.76 * thick,
        x1 = x - 0.76 * thick
      rail(x0, x1, 0.221, 0.055, tech ? 0.41 : 0.59)
      if (tech) {
        rail(x0, x1, 0.592, 0.041, 0.85)
        const span = x1 - x0
        for (const direction of [-1, 1]) {
          const tie = (level, r) => {
            const x = x0 + span * (0.5 + direction * r)
            const width = 0.041 * span
            return rect(x - width, 0.36, x + width, 0.64).map(([u, v]) => [u, level, 1 - v])
          }
          join(tie(0.276, 0.064), tie(0.551, 0.378), 0.74)
        }
      } else {
        const n = clamp(
          round((((x1 - x0) * w) / h) * (real ? 3.8 : 2.6)),
          1,
          real ? min(4, Math.floor(9 / bays)) : 3,
        )
        const r = min(thick * 0.42, (0.19 * (x1 - x0)) / n)
        for (let j = 0; j < n; j++) {
          const center = x0 + ((j + 0.5) * (x1 - x0)) / n
          post(
            center,
            real
              ? [
                  [0.276, r, 0.158],
                  [0.39, r * 0.64, 0.093, 0.91],
                  [0.558, r, 0.153, 0.79],
                  [top, r * 0.66, 0.108, 0.96],
                ]
              : [
                  [0.276, r * 0.85, 0.128],
                  [0.498, r * 1.16, 0.158, 0.84],
                  [top, r * 0.74, 0.118, 0.95],
                ],
          )
        }
      }
    }
  }
  function stairs() {
    // A single solid with real risers, treads and a profiled nosing. The
    // landing at the back is level with the top of the requested part.
    const n = clamp(round((h / 0.172 + d / 0.255) * 0.5), 2, real ? 12 : 10)
    const rim = tech
      ? [
          [0.495, 1, 0.82],
          [0.434, 0.967, 0.62],
          [0.288, 0.967, 0.31],
          [0.24, 1, 0.48],
          [0.118, 1, 1],
          [0, 0.856, 0.74],
          [0, 0.682, 0.46],
          [0.036, 0.603, 0.41],
          [0.036, 0.159, 0.64],
          [0, 0.091, 0.48],
        ]
      : real
        ? [
            [0.072, 1, 0.87],
            [0, 0.93, 1],
            [0, 0.814, 0.77],
            [0.099, 0.783, 0.42],
            [0.099, 0.131, 0.64],
          ]
        : [
            [0.13, 1, 0.98],
            [0.026, 0.927, 0.87],
            [0, 0.832, 0.78],
          ]
    // Repeated corners lie on parallel diagonals. Triangulate just one
    // tread above the diagonal, so no sliver collapses on Float32 export.
    const step = triangulate([[0, 0], [1, 1], ...rim])
    const path = [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      shade = [0.56, 0.62],
      faces = []
    for (let i = n - 1; i >= 0; i--) {
      const top = path.length - 1
      for (const [u, v, c] of rim) {
        path.push([(i + u) / n, (i + v) / n])
        shade.push(real && v === 1 ? c + 0.055 * (i % 3) : c)
      }
      const lower = i ? path.push([i / n, i / n]) - 1 : 0
      shade.push(real ? 0.51 : 0.68)
      faces.push([lower, 1, top])
      for (const face of step) faces.push(face.map((j) => (j ? top + j - 1 : lower)))
    }
    solid(path, yz, 0, 1, tech ? 0.46 : 0.69, shade, faces)
  }
  function door() {
    const shape = tech ? clipped : rect
    solid(rect(0, 0, 1, 1), xy, 0, 0.276, 0.42)
    frame(0.276, 0.843, false)
    const leaves = w > 0.88 * h ? 2 : 1
    for (let leaf = 0; leaf < leaves; leaf++) {
      const width = (1 - 2 * fx) / leaves
      const x0 = fx + leaf * width
      const panel = (a, b, c, e) => [
        x0 + a * width,
        fy + b * (1 - 2 * fy),
        x0 + c * width,
        fy + e * (1 - 2 * fy),
      ]
      relief(rect(...panel(0.013, 0.015, 0.987, 0.985)), 0.276, 0.44, 0.74, 0.027)
      const fields = tech
        ? [
            [0.075, 0.247],
            [0.304, 0.931],
          ]
        : real
          ? [
              [0.064, 0.352],
              [0.414, 0.726],
              [0.783, 0.943],
            ]
          : [
              [0.072, 0.341],
              [0.432, 0.927],
            ]
      for (const [bottom, top] of fields) {
        const both = leaves === 1 && real && top < 0.78
        const count = both ? 2 : 1
        for (let k = 0; k < count; k++) {
          const [a, b, c, e] = panel(
            0.087 + k * 0.422,
            bottom,
            count === 2 && k === 0 ? 0.469 : 0.906,
            top,
          )
          // Raised field with a mitred fillet around a darker inset panel.
          const rim = (m, z) => {
            const x0 = a + (c - a) * m,
              x1 = c - (c - a) * m,
              y0 = b + (e - b) * m,
              y1 = e - (e - b) * m
            if (!real && !tech && top > 0.9) {
              const rise = (y1 - y0) * 0.21
              const curve = Array.from({ length: 7 }, (_, i) => [
                0.5 * (x0 + x1 + (x1 - x0) * cos((i * PI) / 6)),
                y1 - rise * (1 - sin((i * PI) / 6)),
              ])
              return xy([[x0, y0], [x1, y0], ...curve], z)
            }
            return xy(shape(x0, y0, x1, y1, 0.11), z)
          }
          const outer = rim(0, 0.44),
            lip = rim(0.059, 0.617),
            inside = rim(0.119, 0.617),
            field = rim(0.157, 0.517)
          join(outer, lip, 0.56)
          join(lip, inside, 1)
          join(inside, field, 0.34)
          cap(field, tech ? 0.36 : real ? 0.63 : 0.79)
        }
      }
      // A pair of strap hinges or a recessed latch on each door leaf.
      if (tech) {
        const [a, b, c, e] = panel(0.253, 0.71, 0.754, 0.75)
        relief(rect(a, b, c, e), 0.517, 0.578, 0.71)
      } else {
        const [a, , c] = panel(leaf ? 0.949 : 0.03, 0, leaf ? 0.97 : 0.051, 0)
        for (const y of [fy + 0.171 * (1 - 2 * fy), fy + 0.823 * (1 - 2 * fy)]) {
          relief(rect(a, y - 0.038, c, y + 0.038), 0.44, 0.658, 0.24)
          if (real) relief(rect(a, y - 0.017, c, y + 0.017), 0.658, 0.706, 0.8)
        }
      }
      const x = x0 + width * (leaf ? 0.183 : 0.817)
      const y = fy + (tech ? 0.276 : real ? 0.383 : 0.387) * (1 - 2 * fy)
      const r = width * 0.062,
        t = clamp((r * w) / h, 0.013, 0.024) * (tech ? 0.74 : real ? 0.865 : 1.19)
      const knob = (z, radius) => {
        const sides = tech ? 6 : 8
        return Array.from({ length: sides }, (_, i) => [
          x + r * radius * cos((2 * PI * i) / sides),
          y + t * radius * sin((2 * PI * i) / sides),
          z,
        ])
      }
      const mount = knob(0.44, 1.15),
        plate = knob(0.677, 1.15),
        pin = knob(0.677, 0.41),
        tip = knob(0.846, 0.41)
      join(mount, plate, 0.26)
      join(plate, pin, 0.21)
      join(pin, tip, 0.48)
      if (real || tech) {
        const sign = leaf ? 1 : -1
        const low = x + width * (sign < 0 ? -0.221 : -0.039),
          high = x + width * (sign < 0 ? 0.039 : 0.221)
        relief(rect(low, y - t * 0.65, high, y + t * 0.65), 0.811, 1, tech ? 1 : 0.29, 0.153, true)
      } else {
        const ball = knob(0.936, 0.954),
          end = knob(1, 0.621)
        join(tip, ball, 0.44)
        join(ball, end, 1.08)
        cap(end, 0.97)
      }
    }
  }
  function shutter() {
    frame()
    const split = w / h > 1.35
    const n = clamp(round(h / (real ? 0.107 : tech ? 0.144 : 0.164)), 3, split ? 10 : 16)
    const pitch = (1 - 2 * fy) / n
    const center = fx * 0.457
    // Recess the blade tips into the stiles. The leading edge projects
    // beyond the frame's inner bevel but must still close at both ends.
    if (split) solid(rect(0.5 - center, fy * 0.53, 0.5 + center, 1 - fy * 0.53), xy, 0.083, 0.922, 0.86)
    const seat = fx * 0.53
    const blades = split
      ? [
          [seat, 0.5 - center * 0.8],
          [0.5 + center * 0.8, 1 - seat],
        ]
      : [[seat, 1 - seat]]
    if (real)
      for (const [a, b] of blades) {
        // A narrow tilt rod meets the lip of each blade and clears the sill.
        const radius = min(0.011, (b - a) * 0.02),
          x = (a + b) / 2
        solid(
          rect(x - radius, fy + pitch * 0.16, x + radius, 1 - fy - 0.8 * pitch),
          xy,
          0.843,
          0.935,
          0.77,
        )
      }
    const blade = tech
      ? [
          [0.152, 0.088],
          [0.871, 0.637],
          [0.871, 0.898],
          [0.241, 0.432],
          [0.152, 0.33],
        ]
      : real
        ? [
            [0.131, 0.082],
            [0.856, 0.747],
            [0.811, 0.93],
            [0.182, 0.368],
            [0.111, 0.212],
          ]
        : [
            [0.135, 0.067],
            [0.83, 0.631],
            [0.83, 0.903],
            [0.135, 0.357],
          ]
    const ends = triangulate(blade)
    for (const [a, b] of blades)
      for (let i = 0; i < n; i++) {
        const outline = blade.map(([u, t]) => [u, fy + (i + t) * pitch])
        const shades = tech
          ? [0.39, 0.68, 0.74, 1, 0.53]
          : real
            ? [0.53, 0.7, 0.92 + 0.048 * (i % 3), 1, 0.78]
            : [0.53, 0.7, 1, 0.81]
        solid(outline, yz, a, b, 0.6, shades, ends)
      }
  }
  const make = { arch, lattice, railing, stairs, door, shutter }
  make[kind]()
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
