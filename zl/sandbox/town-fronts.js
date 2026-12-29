import * as T from 'three'

export const frontParts = Object.freeze(['bayWindow', 'awning', 'balcony'])

const { min, max, round, sin, cos, PI } = Math
const count = (v, lo, hi) => max(lo, min(hi, round(v)))
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i))
const mix = (a, b, t) => a + (b - a) * t
const rect = (l, b, r, t, c = 0) => {
  if (!c)
    return [
      [l, b],
      [r, b],
      [r, t],
      [l, t],
    ]
  const u = (r - l) * c,
    v = (t - b) * c
  return [
    [l + u, b],
    [r - u, b],
    [r, b + v],
    [r, t - v],
    [r - u, t],
    [l + u, t],
    [l, t - v],
    [l, b + v],
  ]
}
const front = ([x, y], z) => [x, y, z]
const end = ([y, z], x) => [x, y, z]
const plan = ([x, z], y) => [x, y, z]

// Model in the unit cube with the wall at z=0. A contour is counterclockwise
// as seen from the positive end of its sweep. Caps are shared by the whole
// loft, so mouldings, fabric stripes and folded edges have no internal faces.
function mesh(w, h, d) {
  const positions = [],
    colors = []
  function vertex([x, y, z], paint) {
    positions.push((x - 0.5) * w, (y - 0.5) * h, (z - 0.5) * d)
    const shade = 0.84 + 0.09 * y + 0.07 * z
    if (typeof paint === 'number') {
      const gray = min(1, shade * paint)
      colors.push(gray, gray, gray)
    } else colors.push(shade * paint[0], shade * paint[1], shade * paint[2])
  }
  function tri(a, b, c, paint) {
    vertex(a, paint)
    vertex(b, paint)
    vertex(c, paint)
  }
  function join(a, b, tone) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      const c = typeof tone === 'function' ? tone(i) : tone
      tri(a[i], a[j], b[j], c)
      tri(a[i], b[j], b[i], c)
    }
  }
  function loft(sections, paint, ends, indices) {
    const first = sections[0],
      last = sections.at(-1)
    for (let i = 1; i < sections.length; i++)
      join(sections[i - 1], sections[i], typeof paint === 'function' ? (j) => paint(i - 1, j) : paint)
    for (const [i, j, k] of indices ?? seq(first.length - 2, (i) => [0, i + 1, i + 2])) {
      tri(first[k], first[j], first[i], ends)
      tri(last[i], last[j], last[k], ends)
    }
  }
  function prism(path, plane, a, b, tone) {
    loft(
      [a, b].map((u) => path.map((p) => plane(p, u))),
      tone,
      tone,
    )
  }
  function box(x0, y0, z0, x1, y1, z1, tone, c = 0) {
    prism(rect(x0, y0, x1, y1, c), front, z0, z1, tone)
  }
  function cut(path) {
    return T.ShapeUtils.triangulateShape(
      path.map(([u, v]) => new T.Vector2(u, v)),
      [],
    )
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()
    return g
  }
  return { box, prism, cut, loft, join, finish }
}

// Pairs of corbels. Each profile starts with the foot against the wall.
// The inner curve is cut through the full thickness of the bracket.
function brackets(m, style, level, reach, offset) {
  const tech = style === 'tech',
    real = style === 'real'
  const profile = tech
    ? [
        [0, 0],
        [0.719, 0],
        [1, 0.042],
        [1, 1],
        [0.762, 0.888],
        [0.704, 0.536],
        [0.09, 0.194],
        [0, 0.117],
      ]
    : real
      ? [
          [0, 0],
          [0.719, 0],
          [1, 0.042],
          [1, 1],
          [0.779, 0.984],
          [0.706, 0.843],
          ...seq(7, (i) => [
            0.103 + 0.58 * cos(((i + 1) * PI) / 16),
            0.876 - 0.631 * sin(((i + 1) * PI) / 16),
          ]),
          [0.115, 0.218],
          [0, 0.209],
        ]
      : [
          [0, 0],
          [0.719, 0],
          [1, 0.042],
          [1, 1],
          [0.707, 0.951],
          [0.648, 0.728],
          [0.196, 0.344],
          [0, 0.231],
        ]
  const side = profile.map(([y, z]) => [level * y, reach * z])
  for (const x of [offset, 1 - offset]) {
    const half = real ? 0.036 : 0.046
    const pair = [x - half, x + half].map((u) => side.map((p) => end(p, u)))
    m.loft(pair, (_, i) => (i === 1 ? 0.41 : i < 4 ? 0.76 : 0.57), tech ? 0.36 : 0.71, m.cut(side))
    if (tech) {
      m.box(x - 0.023, level * 0.069, reach * 0.061, x + 0.023, level * 0.209, reach * 0.184, 0.9, 0.139)
    } else {
      m.box(
        x - half - 0.009,
        level * 0.801,
        0.018,
        x + half + 0.009,
        level * 0.968,
        reach * 0.906,
        0.94,
        0.08,
      )
    }
  }
}

function bayWindow(m, style, w, h) {
  const tech = style === 'tech',
    real = style === 'real'
  // Hip cap, continuous glass bay, sash and sill use the same three angles.
  const cut = tech ? 0.173 : real ? 0.241 : 0.212
  const outline = (inset, depth, back = 0) => [
    [cut + inset * 0.53, depth],
    [1 - cut - inset * 0.53, depth],
    [1 - inset, back],
    [inset, back],
  ]
  const level = (y, inset, depth, back) => outline(inset, depth, back).map((p) => plan(p, y))
  const cornice = (rows) =>
    m.loft(
      rows.map(([y, i, z]) => level(y, i, z)),
      (i) => rows[i][3],
      0.82,
    )
  brackets(m, style, 0.134, 0.682, 0.224)
  cornice(
    tech
      ? [
          [0.118, 0.079, 0.787, 0.38],
          [0.142, 0.026, 0.946, 0.76],
          [0.188, 0.026, 0.946, 0.32],
          [0.193, 0, 1, 0.94],
          [0.224, 0, 1],
        ]
      : real
        ? [
            [0.114, 0.078, 0.791, 0.63],
            [0.141, 0.057, 0.889, 0.49],
            [0.156, 0.057, 0.889, 0.84],
            [0.181, 0.014, 0.978, 0.54],
            [0.19, 0, 1, 0.93],
            [0.217, 0, 1],
          ]
        : [
            [0.116, 0.074, 0.814, 0.51],
            [0.146, 0.042, 0.893, 0.71],
            [0.175, 0, 1, 0.97],
            [0.233, 0, 1],
          ],
  )
  const eave = tech ? 0.843 : real ? 0.834 : 0.79
  cornice(
    tech
      ? [
          [eave, 0.047, 0.906, 0.29],
          [0.887, 0.047, 0.906, 0.67],
          [0.914, 0, 1, 0.84],
          [0.968, 0, 1, 0.98],
          [0.988, 0.024, 0.948],
        ]
      : real
        ? [
            [eave, 0.047, 0.916, 0.71],
            [0.853, 0.033, 0.94, 0.46],
            [0.878, 0.033, 0.94, 0.84],
            [0.894, 0.01, 0.971, 0.67],
            [0.916, 0, 0.993, 0.98],
            [0.947, 0, 0.993, 0.78],
            [1, 0.023, 0.943],
          ]
        : [
            [eave, 0.051, 0.898, 0.48],
            [0.836, 0, 0.982, 0.98],
            [0.874, 0, 0.982, 0.68],
            [1, 0.081, 0.558],
          ],
  )
  if (tech) {
    // Raised vent banks and a lintel marker on the horizontal return.
    for (const a of [0.22, 0.78])
      for (let i = -2; i <= 2; i++) {
        const x = a + i * 0.039
        m.box(x - 0.009, 0.979, 0.116, x + 0.009, 1, 0.377, 0.26)
      }
    for (const s of [-1, 1]) {
      const x = 0.5 + s * 0.199
      m.box(x - 0.044, 0.859, 0.896, x + 0.044, 0.877, 0.925, [0.379, 0.899, 1])
    }
  } else if (!real) {
    // A little diamond escutcheon, seated in the lip of the hood.
    m.prism(
      [
        [0.5, 0.792],
        [0.561, 0.849],
        [0.5, 0.922],
        [0.439, 0.849],
      ],
      front,
      0.929,
      0.988,
      0.479,
    )
    m.prism(
      [
        [0.5, 0.815],
        [0.536, 0.849],
        [0.5, 0.894],
        [0.464, 0.849],
      ],
      front,
      0.978,
      1,
      [1, 0.71, 0.292],
    )
  }
  const pane = outline(0.078, 0.839, 0.012)
  const glass = tech ? [0.058, 0.175, 0.247] : real ? [0.104, 0.215, 0.363] : [0.104, 0.278, 0.554]
  m.loft(
    [0.203, eave + 0.013].map((y) => pane.map((p) => plan(p, y))),
    glass,
    0.39,
  )
  for (let i = 0; i < 3; i++) {
    const [x0, z0] = pane[(i + 3) % 4],
      [x1, z1] = pane[i]
    const centre = i === 1
    const bottom = centre ? 0.205 : 0.209
    const corner = tech ? 0.127 : 0
    const point = ([u, v], r) => [
      mix(x0, x1, u) - (z1 - z0) * 0.074 * r,
      mix(bottom, eave + (centre ? 0.012 : 0.006), v),
      mix(z0, z1, u) + (x1 - x0) * 0.153 * r,
    ]
    const panel = (path, near, far, c) =>
      m.loft(
        [near, far].map((r) => path.map((uv) => point(uv, r))),
        c,
        c,
      )
    // Raised frame with separate bevel, dark inner bead and open middle.
    const moulding = tech
      ? [
          [0, -0.073, 0.36],
          [0, 0.91, 0.9],
          [0.123, 0.91, 0.22],
          [0.132, 0.366, 0.52],
          [0.16, 0.366, 0.24],
          [0.16, -0.073, 0.31],
        ]
      : real
        ? [
            [0, -0.043, 0.51],
            [0, 0.65, 1],
            [0.036, 0.878, 0.84],
            [0.076, 0.878, 0.92],
            [0.091, 0.656, 0.58],
            [0.115, 0.581, 0.78],
            [0.128, 0.276, 0.34],
            [0.128, -0.043, 0.48],
          ]
        : [
            [0, -0.069, 0.69],
            [0, 0.739, 0.99],
            [0.045, 1, 0.87],
            [0.107, 1, 1],
            [0.141, 0.691, 0.54],
            [0.141, -0.069, 0.52],
          ]
    const rim = moulding.map(([k, r]) => {
      const u = k * (centre ? 0.712 : 1.246)
      return rect(u, k * 0.706, 1 - u, 1 - k * 0.706, corner).map((uv) => point(uv, r))
    })
    rim.forEach((loop, j) => m.join(loop, rim[(j + 1) % rim.length], moulding[j][2]))
    if (tech) {
      const cyan = [0.34, 0.87, 1]
      if (centre) {
        panel(rect(0.148, 0.198, 0.852, 0.231, 0.106), -0.032, 0.229, cyan)
        for (const x of [0.193, 0.758])
          panel(
            [
              [x, 0.065],
              [x + 0.039, 0.065],
              [x + 0.096, 0.928],
              [x + 0.061, 0.928],
            ],
            -0.026,
            0.521,
            0.41,
          )
        panel(rect(0.344, 0.902, 0.656, 0.969, 0.106), 0.892, 1, [0.203, 0.792, 0.957])
      } else {
        for (let j = 0; j < 3; j++)
          panel(rect(0.264, 0.211 + j * 0.112, 0.737, 0.255 + j * 0.112, 0.159), -0.031, 0.511, 0.675)
      }
    } else {
      const n = centre ? count((real ? 2.55 : 1.86) * Math.sqrt(w / h), 2, real ? 4 : 3) : 1
      const rows = real ? count(2.742 * Math.sqrt(h / w), 2, 4) : 2
      const vertical = real ? 0.025 : 0.047
      for (let j = 1; j < n; j++)
        panel(rect(j / n - vertical * 0.5, 0.042, j / n + vertical * 0.5, 0.956), -0.021, 0.559, 0.86)
      for (let j = 1; j < rows; j++) {
        const y = real ? j / rows : 0.663
        const dy = real ? 0.018 : 0.029
        panel(rect(0.053, y - dy, 0.947, y + dy), -0.027, 0.492, real ? 0.87 : 0.97)
      }
      if (!real) {
        const r = centre ? 0.051 : 0.097
        panel(
          [
            [0.5, 0.588],
            [0.5 + r, 0.663],
            [0.5, 0.738],
            [0.5 - r, 0.663],
          ],
          0.464,
          0.909,
          [1, 0.753, 0.399],
        )
      } else if (centre) {
        for (const x of [0.309, 0.691]) {
          panel(rect(x - 0.044, 0.013, x + 0.044, 0.072, 0.14), 0.844, 1.003, 0.44)
          panel(rect(x - 0.021, 0.027, x + 0.021, 0.144, 0.084), 0.978, 1.127, 0.87)
        }
      }
    }
  }
}

// The fabric crosses the nose and folds back under itself. Each seam follows
// the actual surface, including the hanging hem. No flat decal or alpha map.
function cloth(m, style, w) {
  const real = style === 'real'
  const stripes = 2 * count(w / (real ? 0.361 : 0.464), 2, 4) + 1
  const rise = real ? 0.308 : 0.348
  const steps = real ? 7 : 4,
    scallop = real ? 4 : 6
  const section = (x, t) => {
    const arch = 4 * t * (1 - t)
    const hem = real ? 0.078 * (1 - arch) : 0.164 * (1 - arch)
    const curl = seq(steps + 1, (i) => {
      const a = i / steps
      const y = real ? rise + 0.649 * cos((a * PI) / 2) : mix(0.943, rise, a) - 0.081 * sin(PI * a)
      const z = real ? 0.019 + 0.97 * sin((a * PI) / 2) : mix(0.019, 0.989, a)
      return [y - 0.026 * arch * (1 - a), z + 0.011 * arch * a]
    })
    const edge = real ? 0.028 : 0.045
    const back = curl.map(([y, z], i) => [y - 0.042 * (1 - i / steps) - 0.022, z - (0.031 * i) / steps])
    return [
      ...curl,
      [hem + edge, 0.989 + 0.011 * arch],
      [hem, 0.982 + 0.011 * arch],
      [hem, 0.953 + 0.011 * arch],
      [hem + edge, 0.958 + 0.011 * arch],
      ...back.reverse(),
    ].map(([y, z]) => [x, y, z])
  }
  const panels = seq(stripes * scallop + 1, (i) =>
    section(i / (stripes * scallop), (i % scallop) / scallop),
  )
  const seams = m.cut(panels[0].map(([, y, z]) => [y, z]))
  const light = real ? [0.888, 0.87, 0.814] : [1, 0.88, 0.632]
  const dark = real ? 0.432 : 0.286
  m.loft(
    panels,
    (i, j) => {
      const darkStripe = Math.floor(i / scallop) % 2 === 0
      if (j === steps + 1) return darkStripe ? light : dark
      if (j > steps + 1) return darkStripe ? 0.204 : 0.532
      return darkStripe ? dark : light
    },
    0.66,
    seams,
  )
  // A broad roll and wall shoes, clear of the underside of the fabric.
  const drum = (y, z, r, width, c) => {
    const loops = width.map((x) =>
      seq(8, (j) => [x, y + r * cos((j * PI) / 4), z + r * sin((j * PI) / 4)]),
    )
    m.loft(loops, c, c)
  }
  m.box(0.021, 0.831, 0, 0.979, 1, 0.081, 0.736, 0.128)
  drum(0.297, 0.904, 0.067, [0.011, 0.989], 0.43)
  const bracket = real
    ? [
        [0, 0],
        [0.765, 0],
        [0.882, 0.026],
        [0.882, 0.078],
        [0.359, 0.092],
        [0.348, 0.922],
        [0.241, 0.922],
        [0.204, 0.443],
        [0.022, 0.104],
        [0, 0.076],
      ]
    : [
        [0, 0],
        [0.755, 0],
        [0.872, 0.026],
        [0.872, 0.079],
        [0.338, 0.088],
        [0.342, 0.928],
        [0.224, 0.928],
        [0.203, 0.631],
        [0.025, 0.106],
        [0, 0.073],
      ]
  for (const x of [0.063, 0.937]) {
    const half = real ? 0.014 : 0.022
    const slices = [x - half, x + half].map((u) => bracket.map((p) => end(p, u)))
    m.loft(slices, (_, j) => (j < 3 ? 0.571 : 0.42), 0.65, m.cut(bracket))
    drum(0.151, 0.082, 0.049, [x - half - 0.018, x + half + 0.018], 0.94)
    if (real) {
      // Link rod between the hinge at the wall and the folding arm.
      const arm = [
        [0.669, 0.071],
        [0.735, 0.084],
        [0.316, 0.676],
        [0.257, 0.659],
      ]
      m.prism(arm, end, x - 0.009, x + 0.009, 0.82)
      drum(0.294, 0.665, 0.046, [x - 0.029, x + 0.029], 0.71)
    }
  }
}

// A rigid projecting hood with clipped corners, braced arms and
// inset photovoltaic cassettes, each edged by a proud pair of battens.
function hood(m, w) {
  const cyan = [0.285, 0.849, 1]
  const slope = (z) => 0.956 - 0.386 * z
  const slab = (outline, a, b, c) => {
    m.loft(
      [a, b].map((y) => outline.map(([x, z]) => [x, slope(z) + y, z])),
      c,
      c,
    )
  }
  const border = [
    [0, 0.845],
    [0.064, 1],
    [0.936, 1],
    [1, 0.845],
    [1, 0.016],
    [0, 0.016],
  ]
  slab(border, -0.128, 0, 0.574)
  m.box(0.013, 0.744, 0, 0.987, 1, 0.095, 0.794, 0.088)
  const n = count(w / 0.378, 3, 7)
  for (let i = 0; i < n; i++) {
    const left = 0.061 + (i * 0.878) / n,
      right = left + 0.879 / n - 0.009
    const frame = (dx, dz) => rect(left + dx, 0.837 - dz, right - dx, 0.083 + dz, 0.081)
    slab(frame(0, 0), -0.031, 0.042, 0.819)
    slab(frame(0.013, 0.039), 0.035, 0.063, [0.097, 0.194, 0.29])
    for (let j = 0; j < 4; j++) {
      const z = 0.22 + j * 0.149
      slab(
        [
          [left + 0.016, z + 0.012],
          [right - 0.016, z + 0.012],
          [right - 0.016, z],
          [left + 0.016, z],
        ],
        0.058,
        0.068,
        0.464,
      )
    }
  }
  for (const x of [0.097, 0.903]) {
    const profile = [
      [0, 0],
      [0.682, 0],
      [0.864, 0.057],
      [0.864, 0.115],
      [0.367, 0.123],
      [0.143, 0.313],
      [0.107, 0.278],
      [0, 0.177],
    ]
    m.loft(
      [x - 0.038, x + 0.038].map((u) => profile.map((p) => end(p, u))),
      0.549,
      0.731,
      m.cut(profile),
    )
    const brace = [
      [0.064, 0.087],
      [0.224, 0.078],
      [0.586, 0.811],
      [0.493, 0.826],
    ]
    m.prism(brace, end, x - 0.023, x + 0.023, 0.379)
    m.box(x - 0.023, 0.282, 0.044, x + 0.023, 0.627, 0.147, cyan, 0.147)
  }
  m.box(0.077, 0.332, 0.843, 0.923, 0.474, 0.974, 0.283, 0.087)
  for (const x of [0.167, 0.5, 0.833])
    m.box(x - 0.057, 0.359, 0.966, x + 0.057, 0.408, 0.989, cyan, 0.137)
}

function balcony(m, style, w, d) {
  const tech = style === 'tech',
    real = style === 'real'
  const chamfer = tech ? 0.085 : real ? 0.032 : 0.019
  const deck = (y, r) => [
    [r + chamfer, y, 1 - r],
    [1 - r - chamfer, y, 1 - r],
    [1 - r, y, 1 - r - chamfer * 1.692],
    [1 - r, y, 0],
    [r, y, 0],
    [r, y, 1 - r - chamfer * 1.692],
  ]
  brackets(m, style, 0.201, 0.875, tech ? 0.164 : 0.145)
  const levels = tech
    ? [
        [0.177, 0.058, 0.344],
        [0.253, 0, 0.868],
        [0.296, 0, 0.396],
        [0.333, 0.021],
      ]
    : real
      ? [
          [0.175, 0.048, 0.48],
          [0.202, 0.036, 0.607],
          [0.255, 0.036, 0.733],
          [0.262, 0.014, 0.462],
          [0.29, 0.014, 0.79],
          [0.299, 0, 0.921],
          [0.333, 0],
        ]
      : [
          [0.177, 0.028, 0.522],
          [0.221, 0, 0.828],
          [0.302, 0, 0.971],
          [0.333, 0.013],
        ]
  m.loft(
    levels.map(([y, r]) => deck(y, r)),
    (i) => levels[i][2],
    0.698,
  )
  // The finished floor sits 34.9% of the way up from the bottom.
  const boards = count(d / (real ? 0.119 : 0.186), 3, 9)
  for (let i = 0; i < boards; i++) {
    const z = 0.014 + (i * 0.819) / boards
    m.box(0.084, 0.319, z, 0.916, 0.349, z + 0.817 / boards - 0.01, i % 2 ? 0.718 : 0.79)
  }
  // Front and two returns, with no rail across the doorway at the wall.
  const x0 = tech ? 0.105 : 0.065,
    x1 = 1 - x0,
    z0 = 0.072,
    z1 = tech ? 0.861 : 0.896
  const post = (x, z) => {
    const r = real ? 0.031 : 0.044
    const profile = tech
      ? [
          [0.304, 1.142, 0.72],
          [0.514, 1.142, 0.971],
          [0.56, 0.767, 0.426],
          [0.91, 0.767, 0.881],
          [0.943, 1.114, 0.712],
          [1, 1.114],
        ]
      : real
        ? [
            [0.316, 1.211, 0.842],
            [0.414, 1.211, 0.94],
            [0.444, 0.831, 0.667],
            [0.864, 0.831, 0.853],
            [0.914, 1.113, 0.498],
            [0.947, 1.113, 0.784],
            [0.961, 1.271, 0.936],
            [1, 0.455],
          ]
        : [
            [0.306, 1.058, 0.718],
            [0.476, 1.058, 0.89],
            [0.497, 0.84, 0.617],
            [0.852, 0.84, 0.845],
            [0.892, 1.081, 0.992],
            [0.921, 1.081, 0.747],
            [1, 0.259],
          ]
    const shape = profile.map(([y, k]) =>
      rect(x - r * k, z + 0.053 * k, x + r * k, z - 0.053 * k, tech ? 0.241 : 0).map((p) => plan(p, y)),
    )
    m.loft(shape, (i) => profile[i][2], 0.921)
    if (tech) m.box(x - 0.019, 0.614, z + 0.034, x + 0.019, 0.824, z + 0.059, [0.25, 0.822, 1], 0.137)
  }
  for (const x of [x0, x1]) for (const z of [z0, z1]) post(x, z)
  // Along each run u is the distance between posts and v is height.
  // Reverse the run on the right return to keep normals outward.
  function rail(side, n) {
    const map = ([u, v], r) =>
      side
        ? [side > 0 ? x1 + r * 0.047 : x0 - r * 0.047, v, side > 0 ? mix(z1, z0, u) : mix(z0, z1, u)]
        : [mix(x0, x1, u), v, z1 + r * 0.091]
    function panel(points, a, b, c) {
      m.loft(
        [a, b].map((r) => points.map((uv) => map(uv, r))),
        c,
        c,
      )
    }
    const strip = (l, b, r, t, z, c) => {
      // The horizontal beams socket into the posts at either end.
      const margin = side ? 0.035 : 0
      panel(rect(l + margin, b + (side ? 0.006 : 0), r - margin, t - (side ? 0.006 : 0)), -z, z, c)
    }
    strip(0.009, 0.838, 0.991, 0.92, 0.756, tech ? 0.356 : 0.772)
    strip(0.014, 0.408, 0.986, 0.456, 0.477, 0.551)
    if (real) {
      strip(0.013, 0.899, 0.987, 0.941, 0.851, 0.952)
      strip(0.022, 0.816, 0.978, 0.852, 0.542, 0.561)
      for (let i = 1; i <= n; i++) {
        const [x, , z] = map([i / (n + 1), 0], 0)
        const size = min(1, 7 / (n + 1))
        // Turned spindle with a swelling lower body, collar and neck.
        const sections = [
          [0.438, 0.732, 0.69],
          [0.545, 1, 0.92],
          [0.626, 0.878, 0.746],
          [0.726, 0.434, 0.892],
          [0.763, 0.686, 0.643],
          [0.836, 0.686],
        ]
        const rings = sections.map(([y, r]) =>
          seq(6, (j) => {
            const a = (PI * j) / 3
            return [
              x + r * size * (side ? 0.032 : 0.034) * sin(a),
              y,
              z + r * size * (side ? 0.068 : 0.062) * cos(a),
            ]
          }),
        )
        m.loft(rings, (j) => sections[j][2], 0.52)
      }
    } else if (tech) {
      strip(0.014, 0.893, 0.986, 0.964, 0.934, 0.926)
      strip(0.019, 0.683, 0.981, 0.721, 0.369, 0.495)
      strip(0.018, 0.542, 0.982, 0.591, 0.369, 0.527)
      for (let i = 0; i < n; i++) {
        const a = (i + 0.092) / n,
          b = (i + 0.908) / n
        panel(rect(a, 0.441, b, 0.858, 0.118), -0.437, 0.511, i % 2 ? 0.649 : 0.819)
        panel(
          rect(a + 0.089 / n, 0.515, b - 0.089 / n, 0.79, 0.167),
          0.447,
          0.664,
          [0.093, 0.181, 0.261],
        )
        const left = a + 0.137 / n
        panel(rect(left, 0.559, b - 0.244 / n, 0.605), 0.635, 0.744, [0.236, 0.818, 0.991])
      }
    } else {
      // Through-cut crosses. Their half-lap joint is marked by a medallion.
      strip(0.017, 0.892, 0.983, 0.923, 0.839, [1, 0.815, 0.578])
      for (let i = 0; i < n; i++) {
        const a = i / n,
          b = (i + 1) / n,
          u = (a + b) * 0.5
        const lo = side ? 0.434 : 0.443,
          hi = side ? 0.861 : 0.85
        if (i) panel(rect(a - 0.053 / n, 0.431, a + 0.053 / n, 0.874), -0.546, 0.546, 0.819)
        panel(
          [
            [a, lo],
            [a + 0.134 / n, lo],
            [b, hi],
            [b - 0.134 / n, hi],
          ],
          -0.333,
          0.257,
          0.757,
        )
        panel(
          [
            [b - 0.134 / n, lo],
            [b, lo],
            [a + 0.134 / n, hi],
            [a, hi],
          ],
          -0.242,
          0.365,
          0.922,
        )
        panel(
          [
            [u, 0.552],
            [u + 0.132 / n, 0.645],
            [u, 0.74],
            [u - 0.132 / n, 0.645],
          ],
          0.295,
          0.663,
          [1, 0.674, 0.365],
        )
      }
    }
  }
  rail(0, real ? count(w / 0.219, 4, 7) : count(w / 0.528, 2, 4))
  for (const side of [-1, 1]) rail(side, real ? count(d / 0.242, 2, 4) : count(d / 0.674, 1, 2))
}

export function craftFront(kind, style, w, h, d) {
  if (!frontParts.includes(kind)) throw new Error('未知外墙构件。')
  if (!['storybook', 'real', 'tech'].includes(style)) throw new Error('未知建筑风格。')
  if (![w, h, d].every((v) => Number.isFinite(v) && v > 0)) throw new Error('构件尺寸必须是正数。')
  const m = mesh(w, h, d)
  if (kind === 'bayWindow') bayWindow(m, style, w, h)
  else if (kind === 'balcony') balcony(m, style, w, d)
  else if (style === 'tech') hood(m, w)
  else cloth(m, style, w)
  return m.finish()
}
