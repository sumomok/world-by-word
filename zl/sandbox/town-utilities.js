import * as T from 'three'

export const utilityParts = Object.freeze(['chimney', 'vent', 'tank'])
const { sin, cos, PI } = Math
const tau = 2 * PI
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const sides = [-1, 1]

// Normalised patterns have their base at y=0. Ring winding is positive
// looking down the Y axis. Each dimension is applied before computing normals.
function surface(w, h, d) {
  const xyz = [],
    rgb = []
  function point([x, y, z], shade) {
    xyz.push(x * w, (y - 0.5) * h, z * d)
    const v = Math.min(1, shade * (0.89 + y * 0.11))
    rgb.push(v, v, v)
  }
  function tri(a, b, c, tone) {
    point(a, tone)
    point(b, tone)
    point(c, tone)
  }
  function quad([a, b, c, d], tone) {
    tri(a, b, c, tone)
    tri(c, d, a, tone)
  }
  function cap(loop, center, tone) {
    for (let i = 0; i < loop.length; i++) tri(center, loop[i], loop[(i + 1) % loop.length], tone)
  }
  // On a beaded or chamfered rim both profiles share their first corner.
  // Split the longer edge chains without leaving unmatched vertices.
  function join(a, b, tone) {
    const n = a.length,
      m = b.length
    let i = 0,
      j = 0
    while (i < n || j < m) {
      if (j === m || (i < n && (i + 0.5) * m <= (j + 0.5) * n)) {
        tri(a[i % n], a[(i + 1) % n], b[j % m], tone)
        i++
      } else {
        tri(a[i % n], b[(j + 1) % m], b[j % m], tone)
        j++
      }
    }
    return b
  }
  function belt(a, b, draw) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      draw([a[i], a[j], b[j], b[i]], i)
    }
    return b
  }
  // The four outside edges remain whole. Only the inner field is divided,
  // so a line of rivets or a bank of louvres can share its frame with a wall.
  function field(face, cols, rows, tone, draw) {
    const grid = rows.map((v) => cols.map((u) => uv(face, u, v)))
    const frame = [
      grid[0],
      grid.map((r) => r.at(-1)),
      [...grid.at(-1)].reverse(),
      grid.map((r) => r[0]).reverse(),
    ]
    for (let i = 0; i < 4; i++) {
      const a = face[i],
        b = face[(i + 1) % 4],
        edge = frame[i]
      tri(a, b, edge.at(-1), tone)
      for (let j = edge.length - 1; j > 0; j--) tri(a, edge[j], edge[j - 1], tone)
    }
    for (let j = 1; j < rows.length; j++)
      for (let i = 1; i < cols.length; i++)
        draw([grid[j - 1][i - 1], grid[j - 1][i], grid[j][i], grid[j][i - 1]], i - 1, j - 1)
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    g.computeVertexNormals()
    return g
  }
  return { tri, join, belt, field, quad, cap, finish }
}

function uv([a, b, c, d], u, v, delta = [0, 0, 0]) {
  return a.map((k, i) => (k * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v + delta[i])
}
function inset(face, u, v, delta) {
  return [
    [u, v],
    [1 - u, v],
    [1 - u, 1 - v],
    [u, 1 - v],
  ].map(([x, y]) => uv(face, x, y, delta))
}
function disk(face, ru, rv, delta, n = 8) {
  return seq(n, (i) => {
    const angle = (i * tau) / n - PI * 0.75
    return uv(face, 0.5 + ru * cos(angle), 0.5 + rv * sin(angle), delta)
  })
}
function ring(y, r, n = 16, phase = -PI / 4) {
  return seq(n, (i) => [r * sin((i * tau) / n + phase), y, r * cos((i * tau) / n + phase)])
}
function box(y, r, cut) {
  const a = r - cut
  return [
    [-a, r],
    [a, r],
    [r, a],
    [r, -a],
    [a, -r],
    [-a, -r],
    [-r, -a],
    [-r, a],
  ].map(([x, z]) => [x, y, z])
}
function out(i, s) {
  return [
    [0, 0, s],
    [s, 0, 0],
    [0, 0, -s],
    [-s, 0, 0],
  ][i]
}
function scale(vec, m) {
  return vec.map((v) => v * m)
}
function relief(m, face, dir, depth, tone = 1) {
  const edge = inset(face, 0.047, 0.064)
  m.join(face, edge, 0.38)
  const front = inset(face, 0.081, 0.103, scale(dir, depth))
  m.join(edge, front, 0.69)
  m.quad(front, tone)
}
function stud(m, face, dir, ru, rv) {
  const foot = disk(face, ru, rv)
  const head = disk(face, ru * 0.81, rv * 0.81, dir)
  m.join(face, foot, 0.57)
  m.join(foot, head, 0.35)
  m.cap(head, uv(face, 0.5, 0.5, scale(dir, 1.21)), 1)
}

function rivet(m, face, dir, ru, rv) {
  const foot = disk(face, ru, rv, [0, 0, 0], 6)
  m.join(face, foot, 0.42)
  m.cap(foot, uv(face, 0.5, 0.5, dir), 0.99)
}
function facet(m, face, delta, u = 0.073, v = 0.091, tone = 1) {
  const edge = inset(face, u, v, delta)
  m.join(face, edge, 0.41)
  m.quad(edge, tone)
}

// Recover soot without removing the shaft. Each row of the staggered
// masonry has its own edge divisions, also on the jamb of the access door.
function cleanout(m, cells) {
  const lower = cells[0],
    upper = cells[1]
  const opening = [lower[0][0], lower.at(-1)[1], upper.at(-1)[2], upper[0][3]]
  const ledge = inset(opening, 0.146, 0.043, [0, 0, 0.031])
  const bars = [
    [...lower.map((q) => q[0]), lower.at(-1)[1]],
    [lower.at(-1)[1], lower.at(-1)[2], upper.at(-1)[2]],
    [upper.at(-1)[2], ...upper.map((q) => q[3]).reverse()],
    [upper[0][3], lower[0][3], lower[0][0]],
  ]
  for (let k = 0; k < 4; k++) {
    const chain = bars[k],
      i = (chain.length - 1) / 2
    const start = ledge[k],
      end = ledge[(k + 1) % 4]
    for (let j = 0; j < i; j++) m.tri(chain[j], chain[j + 1], start, 0.639)
    for (let j = i; j < chain.length - 1; j++) m.tri(chain[j], chain[j + 1], end, 0.724)
    m.tri(start, chain[i], end, 0.792)
  }
  const rim = inset(ledge, 0.046, 0.037, [0, 0, 0.017])
  m.join(ledge, rim, 0.397)
  const plate = m.join(rim, inset(rim, 0.064, 0.067, [0, 0, -0.012]), 0.24)
  m.field(plate, [0.013, 0.206, 0.645, 0.965], [0.093, 0.317, 0.649, 0.903], 0.307, (face, col, row) => {
    if (col === 0 && row !== 1) facet(m, face, [0, 0, 0.031], 0.076, 0.151, 0.878)
    else if (col === 2 && row === 1) stud(m, face, [0, 0, 0.043], 0.388, 0.321)
    else m.quad(face, 0.349)
  })
}

// An open flue, including a return across the underside of the footing.
function chimney(m, style) {
  const tech = style === 'tech',
    real = style === 'real'
  function outline(y, r) {
    if (tech) return ring(y, r, 12, -PI / 6)
    if (real) return box(y, r, r * 0.079)
    // Hand-fired stack with a small rake. The liner bends with the shaft.
    const offset = 0.064 * Math.max(0, (y - 0.174) / 0.826)
    const course = y > 0.896 ? ring(y, r) : box(y, r, r * 0.193)
    return course.map(([x, h, z]) => [x + offset, h, z])
  }
  const base = outline(0, 0.458)
  let last = base
  function courses(rows) {
    for (const [y, r, tone] of rows) last = m.join(last, outline(y, r), tone)
  }
  if (tech) {
    courses([
      [0.031, 0.5, 0.54],
      [0.087, 0.5, 0.93],
      [0.108, 0.41, 0.56],
      [0.146, 0.41, 0.28],
      [0.183, 0.429, 0.97],
      [0.208, 0.429, 0.8],
      [0.222, 0.348, 0.44],
    ])
    // The thin inner stack carries two banks of segmented heat shields.
    for (let j = 0; j < 2; j++) {
      const y = 0.222 + j * 0.278
      const top = outline(y + 0.25, 0.348)
      last = m.belt(last, top, (face, i) => {
        const a = ((i + 0.5) * tau) / 12 - PI / 6
        const dir = [sin(a), 0, cos(a)]
        if (i % 3 === j) {
          m.field(face, [0.137, 0.863], [0.1, 0.298, 0.492, 0.688, 0.899], 0.226, (q) =>
            facet(m, q, scale(dir, 0.032), 0.045, 0.119, 0.77),
          )
        } else {
          const base = inset(face, 0.046, 0.037, scale(dir, 0.025))
          m.join(face, base, 0.29)
          const outer = inset(face, 0.109, 0.071, scale(dir, 0.052))
          m.join(base, outer, 0.8)
          if (i % 3 === 2) {
            const pad = inset(outer, 0.194, 0.283)
            m.join(outer, pad, 0.71)
            rivet(m, pad, scale(dir, 0.018), 0.396, 0.118)
          } else m.quad(outer, (i + 3 * j) % 2 ? 0.763 : 1)
        }
      })
      courses([
        [y + 0.257, 0.402, 0.57],
        [y + 0.272, 0.402, 0.97],
        [y + 0.278, 0.348, 0.35],
      ])
    }
    courses([
      [0.812, 0.372, 0.19],
      [0.827, 0.439, 0.78],
      [0.867, 0.439, 0.98],
      [0.881, 0.403, 0.62],
      [0.903, 0.321, 0.38],
      [0.94, 0.321, 0.52],
      [0.956, 0.358, 0.94],
      [0.99, 0.358, 0.68],
      [1, 0.339, 1],
      [1, 0.264, 0.91],
      [0.987, 0.247, 0.33],
    ])
  } else {
    courses(
      real
        ? [
            [0.024, 0.5, 0.54],
            [0.092, 0.5, 0.87],
            [0.12, 0.433, 0.98],
            [0.141, 0.414, 0.39],
          ]
        : [
            [0.062, 0.5, 0.77],
            [0.124, 0.5, 0.97],
            [0.158, 0.457, 0.65],
            [0.173, 0.422, 0.42],
          ],
    )
    const bottom = last
    const peak = outline(real ? 0.782 : 0.712, real ? 0.376 : 0.327)
    last = m.belt(bottom, peak, (face, i) => {
      if (i % 2) return m.quad(face, 0.68)
      const count = real ? 8 : 5
      const dir = out(i / 2, real ? 0.011 : 0.022)
      // Alternating half bricks. Additional points on the long mortar edges
      // are shared by both adjacent courses, even at the staggered joints.
      const rows = seq(count + 1, (k) => 0.014 + (0.972 * k) / count)
      const cols = real ? [0.011, 0.174, 0.338, 0.5, 0.662, 0.826, 0.989] : [0.012, 0.251, 0.5, 0.749, 0.988]
      const pending = [],
        door = [[], []]
      m.field(face, cols, rows, 0.46, (tile, col, row) => {
        if (!real && i === 0 && row < 2) {
          door[row].push(tile)
          if (row === 1 && col === cols.length - 2) cleanout(m, door)
          return
        }
        pending.push(tile)
        if ((col + row) % 2 === 0 && col < cols.length - 2) return
        const brick = [pending[0][0], pending.at(-1)[1], pending.at(-1)[2], pending[0][3]]
        const cap = inset(brick, real ? 0.034 : 0.058, real ? 0.065 : 0.087, dir)
        const rim = [
          pending[0][0],
          ...pending.map((cell) => cell[1]),
          pending.at(-1)[2],
          ...pending.reverse().map((cell) => cell[3]),
        ]
        m.join(rim, cap, 0.59)
        m.quad(cap, [0.89, 0.77, 1, 0.85, 0.96][(col * 2 + i + row * 3) % 5])
        pending.length = 0
      })
    })
    courses(
      real
        ? [
            [0.807, 0.398, 0.52],
            [0.818, 0.472, 0.42],
            [0.848, 0.472, 0.89],
            [0.862, 0.491, 0.75],
            [0.894, 0.491, 0.96],
            [0.914, 0.451, 0.86],
            [0.914, 0.367, 0.96],
            [0.924, 0.348, 0.48],
            [0.982, 0.348, 0.68],
            [1, 0.333, 0.93],
            [1, 0.246, 0.8],
            [0.983, 0.232, 0.32],
          ]
        : [
            [0.734, 0.357, 0.4],
            [0.768, 0.423, 0.66],
            [0.773, 0.423, 0.95],
            [0.788, 0.438, 0.5],
            [0.831, 0.438, 0.96],
            [0.846, 0.373, 0.87],
            [0.851, 0.348, 0.34],
            [0.875, 0.352, 0.95],
            [0.909, 0.312, 0.74],
            [0.932, 0.312, 0.483],
            [0.954, 0.389, 0.819],
            [0.988, 0.389, 0.936],
            [1, 0.365, 1],
            [1, 0.258, 0.874],
            [0.984, 0.235, 0.312],
          ],
    )
  }
  courses([
    [0.86, 0.212, 0.16],
    [0.724, 0.201, 0.114],
    [0.172, 0.249, 0.071],
    [0.017, 0.249, 0.123],
    [0, 0.271, 0.29],
  ])
  m.join(last, base, 0.43)
}

// Blank out the wall only where a continuous opening leads to the plenum.
// The material at both ends of every inclined blade is part of the jamb.
function intake(m, outside, inside, s, style) {
  const tech = style === 'tech',
    real = style === 'real'
  const n = tech ? 4 : real ? 5 : 3
  const lip = inset(outside, 0.041, 0.047, out(s, 0.018))
  const mouth = inset(outside, tech ? 0.136 : 0.099, 0.113, out(s, -0.011))
  const throat = inset(inside, 0.045, 0.134)
  m.join(outside, lip, 0.89)
  m.join(lip, mouth, 0.52)
  m.join(throat, inside, 0.178)
  m.quad([mouth[0], mouth[1], throat[1], throat[0]], 0.27)
  m.quad([mouth[2], mouth[3], throat[3], throat[2]], 0.18)
  const ends = []
  const rows = seq(n + 1, (i) => 0.012 + (0.976 * i) / n)
  for (const side of sides) {
    const a =
      side === -1 ? [mouth[0], throat[0], throat[3], mouth[3]] : [throat[1], mouth[1], mouth[2], throat[2]]
    m.field(a, [0.034, 0.966], rows, 0.234, (face, _, j) => {
      const reach = tech ? 0.508 : real ? 0.612 : 0.449
      const thickness = tech ? 0.317 : real ? 0.224 : 0.393
      const wedge = [
        [0.013, 0.031],
        [0.987, 0.031 + reach],
        [0.987, 0.031 + reach + thickness],
        [0.013, 0.031 + thickness],
      ]
      const socket = wedge.map(([u, v]) => uv(face, side < 0 ? u : 1 - u, v))
      m.join(face, side < 0 ? socket : [socket[1], socket[0], socket[3], socket[2]], 0.176)
      if (side < 0) ends.push(socket)
      else
        m.belt(ends[j], socket, (q, i) => {
          if (i === 2 && tech && j % 2 === 0) {
            const lower = inset(q, 0.116, 0.058)
            m.join(q, lower, 0.74)
            m.quad(lower, 0.464)
          } else m.quad(q, [0.32, 0.25, real ? 0.827 : 0.911, 1][i])
        })
    })
  }
}
function turbine(m, rim) {
  // Recessed wheel with swept paddles. A shared angular parameter keeps
  // neighbouring blade tips separate even after stretching the plan.
  const contour = (y, r) => ring(y, r, 16, -PI / 4 + PI / 24)
  let last = rim
  for (const [y, r, tone] of [
    [0.955, 0.368, 0.7],
    [0.99, 0.342, 0.98],
    [0.99, 0.308, 0.906],
    [0.966, 0.296, 0.42],
    [0.901, 0.296, 0.161],
    [0.884, 0.277, 0.3],
  ]) {
    last = m.join(last, contour(y, r), tone)
  }
  const hub = contour(0.884, 0.093)
  m.belt(last, hub, (q, i) => {
    if (i % 2) return m.quad(q, 0.093)
    const blade = q.map(([x, , z], j) => {
      const a = Math.atan2(x, z) + (j < 2 ? 0.229 : -0.077)
      const r = j < 2 ? 0.269 : 0.104
      return [r * sin(a), j === 0 || j === 3 ? 0.967 : 0.907, r * cos(a)]
    })
    const outer = inset(q, 0.072, 0.021)
    m.join(q, outer, 0.158)
    const cap = inset(blade, 0.069, 0.023)
    m.join(outer, cap, 0.49)
    m.quad(cap, 0.982)
  })
  const collar = m.join(hub, ring(0.96, 0.084, 12), 0.481)
  const lid = m.join(collar, ring(1, 0.077, 12), 0.938)
  m.cap(lid, [0, 1, 0], 0.845)
}
function vent(m, style) {
  const real = style === 'real',
    tech = style === 'tech'
  const clip = tech ? 0.265 : real ? 0.09 : 0.149
  const casing = (y, r) => box(y, r, clip * r)
  const floor = tech ? 0.234 : real ? 0.178 : 0.165
  const ceiling = tech ? 0.734 : real ? 0.761 : 0.675
  let last = casing(0, 0.476)
  m.cap([...last].reverse(), [0, 0, 0], 0.42)
  for (const [y, r, tone] of [
    [0.041, 0.5, 0.718],
    [0.089, 0.5, 0.968],
    [0.119, 0.436, 0.584],
    [floor - 0.019, 0.436, 0.368],
    [floor, 0.406, 0.862],
  ]) {
    last = m.join(last, casing(y, r), tone)
  }
  const lower = last,
    upper = casing(ceiling, 0.406)
  const innerBase = box(floor, 0.247, 0.057),
    innerTop = box(ceiling, 0.247, 0.057)
  m.cap(innerBase, [0, floor, 0], 0.132)
  m.cap([...innerTop].reverse(), [0, ceiling, 0], 0.096)
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8
    const face = [lower[i], lower[j], upper[j], upper[i]]
    const inner = [innerBase[i], innerBase[j], innerTop[j], innerTop[i]]
    if (i % 2 === 0) intake(m, face, inner, i / 2, style)
    else {
      m.quad([...inner].reverse(), 0.162)
      const dir = out((i - 1) / 2, 0.017)
      const axis = out(((i + 1) / 2) % 4, 0.017).map((v, k) => v + dir[k])
      if (real || tech)
        m.field(face, [0.101, 0.899], [0.027, 0.231, 0.769, 0.973], 0.666, (panel, _, row) => {
          if (row === 1) relief(m, panel, axis, 1, tech ? 0.369 : 0.849)
          else rivet(m, panel, axis, 0.303, 0.257)
        })
      else relief(m, face, axis, 1)
    }
  }
  last = upper
  if (tech) {
    for (const [y, r, tone] of [
      [0.768, 0.461, 0.494],
      [0.828, 0.461, 0.847],
      [0.835, 0.49, 0.441],
      [0.898, 0.49, 0.922],
      [0.94, 0.433, 0.962],
    ]) {
      last = m.join(last, casing(y, r), tone)
    }
    // Start the circular bezel at the same plan angle as the clipped corners.
    const inlet = ring(0.94, 0.398, 24, -PI / 4 + PI / 24)
    for (let i = 0; i < 8; i++) {
      const a = last[i],
        b = last[(i + 1) % 8]
      const start = i % 2 ? 6 * Math.floor(i / 2) + 5 : 3 * i
      const width = i % 2 ? 1 : 5
      const edge = seq(width + 1, (j) => inlet[(start + j) % 24])
      const mid = (width - 1) / 2
      for (let j = 0; j < mid; j++) {
        m.tri(a, edge[j + 1], edge[j], 0.829)
        m.tri(b, edge[width - j], edge[width - j - 1], 0.829)
      }
      m.quad([a, b, edge[mid + 1], edge[mid]], i % 2 ? 0.491 : 0.84)
    }
    turbine(m, inlet)
    return
  }
  if (real) {
    // Folded sheet-metal rain hood with rolled drip edge and raised bonnet.
    for (const [y, r, tone] of [
      [0.779, 0.418, 0.251],
      [0.793, 0.489, 0.395],
      [0.823, 0.492, 0.932],
      [0.833, 0.473, 0.58],
      [0.855, 0.473, 0.841],
      [0.924, 0.337, 1],
      [0.932, 0.223, 0.794],
      [0.951, 0.201, 0.496],
      [0.988, 0.201, 0.856],
      [1, 0.179, 0.973],
    ]) {
      const next = casing(y, r)
      if (y === 0.924) {
        // Folded standing seams on the sloping shoulder of the steel hood.
        last = m.belt(last, next, (face, i) => {
          if (i % 2) return m.quad(face, 0.773)
          m.field(face, [0.036, 0.226, 0.269, 0.732, 0.775, 0.964], [0.024, 0.972], 0.944, (q, j) => {
            if (j % 2) facet(m, q, [0, 0.022, 0], 0.19, 0.067, 0.98)
            else m.quad(q, tone)
          })
        })
      } else last = m.join(last, next, tone)
    }
    const hatch = box(1, 0.134, 0.025)
    m.belt(last, hatch, (q, i) => {
      if (i % 2) rivet(m, q, [0, -0.018, 0], 0.315, 0.396)
      else m.quad(q, 0.832)
    })
    m.cap(hatch, [0, 1, 0], 0.929)
  } else {
    // Lift each hip independently. Two interior points on each eave
    // let the tile courses follow the curve all the way to the crown.
    for (const [y, r, lift, tone, tiles] of [
      [0.693, 0.431, 0.007, 0.398],
      [0.711, 0.498, 0.101, 0.518],
      [0.759, 0.498, 0.101, 0.916],
      [0.768, 0.46, 0.093, 0.623],
      [0.848, 0.337, 0.037, 0.986, true],
      [0.867, 0.337, 0.037, 0.506],
      [0.954, 0.161, 0.006, 0.923, true],
      [0.963, 0.128, 0, 0.47],
      [0.991, 0.117, 0, 0.962],
      [1, 0.086, 0, 0.791],
    ]) {
      const corners = casing(y + lift, r)
      const next = corners.flatMap((p, i) => {
        if (i % 2) return [p]
        const q = corners[i + 1]
        const point = (u) => p.map((v, k) => (k === 1 ? y : v + (q[k] - v) * u))
        return [p, point(0.329), point(0.671)]
      })
      if (last.length === 8) {
        m.belt(last, corners, (q, i) => {
          if (i % 2) m.quad(q, tone)
          else {
            const [a, b, c, d] = q,
              mid = next[i * 2 + 1],
              end = next[i * 2 + 2]
            m.tri(a, mid, d, tone)
            m.quad([a, b, end, mid], tone)
            m.tri(b, c, end, tone)
          }
        })
        last = next
      } else
        last = m.belt(last, next, (face, i) => {
          if (tiles && i % 4 !== 3) relief(m, face, [0, 1, 0], 0.016, tone)
          else m.quad(face, i % 4 === 3 ? 0.683 : tone)
        })
    }
    m.cap(last, [0, 1, 0], 0.925)
  }
}

// Turn an eight-sided pipe section around a horizontal tangent. Positive
// bends point up to the sight glass, negative bends down to the drain.
function pipeSection(angle, r, height, bend, radius) {
  return seq(8, (i) => {
    const theta = (tau * i) / 8 - 0.75 * PI
    const u = radius * cos(theta),
      v = radius * sin(theta)
    const a = r - v * sin(bend)
    return [a * sin(angle) + u * cos(angle), height + v * cos(bend), a * cos(angle) - u * sin(angle)]
  })
}
function drain(m, face, angle) {
  let last = face
  for (const [r, h, bend, size, tone] of [
    [0.458, 0.278, 0, 0.053, 0.49],
    [0.491, 0.278, 0, 0.053, 0.879],
    [0.513, 0.278, 0, 0.031, 0.326],
    [0.541, 0.266, -0.734, 0.029, 0.931],
    [0.553, 0.241, -PI / 2, 0.029, 0.89],
    [0.553, 0.22, -PI / 2, 0.038, 0.568],
    [0.553, 0.204, -PI / 2, 0.038, 0.935],
    [0.553, 0.204, -PI / 2, 0.027, 0.761],
    [0.553, 0.238, -PI / 2, 0.019, 0.211],
  ])
    last = m.join(last, pipeSection(angle, r, h, bend, size), tone)
  m.cap(last, [0.553 * sin(angle), 0.238, 0.553 * cos(angle)], 0.09)
}
// The sight glass and both elbows share their port boundaries with the shell.
function gauge(m, ports, angle, style) {
  const tech = style === 'tech',
    real = style === 'real'
  const width = tech ? 0.031 : real ? 0.022 : 0.035
  let last = ports[0]
  function loop(r, height, bend, size, shade) {
    last = m.join(last, pipeSection(angle, r, height, bend, size), shade)
  }
  function elbow(top) {
    const k = top ? 1 : -1
    const y = top ? 0.794 : 0.277
    const emit = (r, offset, bend, size, shade) =>
      loop(r, y - k * offset, top ? PI - bend : bend, size * width, shade)
    const path = [
      [0.452, 0, 0, 1.437, 0.271],
      [0.476, 0, 0, 1.437, 0.944],
      [0.488, 0, 0, 1, 0.55],
      [0.539, 0, 0, 1, 0.831],
      [0.57, 0.013, 0.691, 1, 0.864],
      [0.574, 0.047, PI / 2, 1, 0.928],
      [0.574, 0.081, PI / 2, 1, 0.631],
      [0.574, 0.087, PI / 2, 1.33, 0.424],
      [0.574, 0.117, PI / 2, 1.33, 1],
      [0.574, 0.123, PI / 2, 0.78, 0.363],
    ]
    if (top) path.reverse()
    for (const [r, h, theta, radius, shade] of path) emit(r, h, theta, radius, shade)
  }
  elbow(false)
  loop(0.574, 0.493, PI / 2, width * 0.78, 0.331)
  loop(0.574, 0.503, PI / 2, width, 0.812)
  loop(0.574, 0.529, PI / 2, width, 0.983)
  loop(0.574, 0.538, PI / 2, width * 0.78, 0.327)
  elbow(true)
  const [a, b, c, d] = ports[1]
  m.join(last, [d, c, b, a], 0.347)
}
function tank(m, style) {
  const real = style === 'real',
    tech = style === 'tech'
  const n = real ? 20 : 16
  const port = Math.floor(n / 8),
    hoop = tech ? 0.482 : 0.468
  const crown = 0.5 / cos(PI / n)
  const staves = [0.878, 0.993, 0.916, 0.954]
  // Put a complete facet on each diagonal for the pipe fittings.
  const contour = (y, r) => ring(y, r, n, -PI / n)
  const seat = contour(0.174, 0.389)
  const pan = contour(0.174, 0.153)
  m.cap([...pan].reverse(), [0, 0.149, 0], 0.521)
  m.belt(pan, seat, (face, i) => {
    if (i % (n / 4) !== port) return m.quad(face, 0.533)
    const anchor = (i * tau) / n
    const foot = (y, w, d) =>
      [
        [-w, -d],
        [w, -d],
        [w, d],
        [-w, d],
      ].map(([u, v]) => {
        const r = 0.294 + v
        return [r * sin(anchor) + u * cos(anchor), y, r * cos(anchor) - u * sin(anchor)]
      })
    const width = tech ? 0.076 : real ? 0.046 : 0.069
    let end = m.join(face, inset(face, 0.092, 0.118), 0.363)
    for (const [y, f, g, shade] of [
      [0.149, 1.084, 0.091, 0.671],
      [0.063, 0.896, 0.073, 0.824],
      [0.042, 1.289, 0.119, 0.298],
      [0, 1.289, 0.119, 0.938],
    ]) {
      end = m.join(end, foot(y, width * f, g), shade)
    }
    m.quad(end, 0.49)
  })
  const ports = []
  let last = seat
  const rows = [
    [0.199, 0.421, 0.642],
    [0.219, 0.438, 0.839],
    [0.34, 0.438, 0.888],
    [0.352, hoop, 0.551],
    [0.382, hoop, 0.424],
    [0.393, 0.443, 0.926],
    [0.657, 0.443, 1],
    [0.676, hoop, 0.661],
    [0.708, hoop, 0.384],
    [0.722, 0.438, 0.973],
    [0.855, 0.438, 0.896],
    [0.864, 0.466, 0.592],
    [0.88, real || tech ? crown : 0.466, 0.806],
  ]
  for (const [y, r, tone] of rows) {
    last = m.belt(last, contour(y, r), (face, i) => {
      if (i === port && (y === 0.34 || y === 0.855)) {
        ports.push(face)
        return
      }
      const angle = (tau * i) / n
      const dir = [sin(angle), 0, cos(angle)]
      if (y === 0.34 && i === n - port && !tech) {
        return drain(m, face, angle)
      }
      if (y === 0.657) {
        if (tech) {
          const plate = m.join(face, inset(face, 0.059, 0.076, scale(dir, 0.023)), 0.363)
          if (i % 4 === 0) {
            m.field(plate, [0.19, 0.81], [0.111, 0.295, 0.472, 0.649, 0.826], 0.623, (q) =>
              facet(m, q, scale(dir, 0.014), 0.066, 0.138, 0.328),
            )
          } else m.quad(plate, i % 4 === 2 ? 0.523 : 0.991)
          return
        }
        if (real && i === 0) {
          const frame = m.join(face, inset(face, 0.046, 0.074, scale(dir, 0.013)), 0.444)
          m.field(frame, [0.217, 0.783], [0.091, 0.298, 0.493, 0.675, 0.921], 0.791, (q) =>
            facet(m, q, scale(dir, 0.01), 0.056, 0.219, 0.319),
          )
          return
        }
        if (!real) {
          const plank = inset(face, 0.049, 0.056, scale(dir, 0.015))
          m.join(face, plank, 0.592)
          m.quad(plank, staves[i % 4])
          return
        }
      }
      if (i % 4 === 0 && (y === 0.382 || y === 0.708)) {
        rivet(m, face, scale(dir, 0.018), real ? 0.167 : 0.139, 0.371)
        return
      }
      m.quad(face, !real && !tech && (y === 0.34 || y === 0.855) ? staves[i % 4] : tone)
    })
  }
  gauge(m, ports, (port * tau) / n, style)
  const top = tech
    ? [
        [0.905, 0.418, 0.936],
        [0.916, 0.402, 0.341],
        [0.936, 0.357, 0.775],
        [0.936, 0.293, 0.471],
        [0.968, 0.281, 0.92],
        [0.968, 0.19, 0.527],
        [0.992, 0.179, 0.982],
        [1, 0.143, 0.715],
      ]
    : real
      ? [
          [0.903, 0.431, 0.526],
          [0.938, 0.376, 0.819],
          [0.963, 0.283, 0.976],
          [0.967, 0.175, 0.838],
          [0.988, 0.169, 0.418],
          [1, 0.173, 0.927],
        ]
      : [
          [0.895, crown, 0.361],
          [0.92, crown, 0.816],
          [0.986, 0.114, 0.984],
          [1, 0.095, 0.551],
        ]
  for (const [y, r, shade] of top) {
    const next = contour(y, r)
    last = m.belt(last, next, (q, i) => m.quad(q, y === 0.986 && i % 2 ? 0.728 : shade))
  }
  if (!tech && !real) {
    // Recess the centre of the wooden cap.
    const edge = contour(1, 0.065)
    m.join(last, edge, 0.861)
    const recess = contour(0.991, 0.054)
    m.join(edge, recess, 0.452)
    m.cap(recess, [0, 0.994, 0], 0.692)
  } else m.cap(last, [0, 1, 0], tech ? 0.736 : 0.997)
}

// The service side faces +Z. Coordinates and dimensions are in metres.
export function craftUtility(kind, style, w, h, d) {
  if (!utilityParts.includes(kind)) throw new Error('未知设备构件。')
  if (!['storybook', 'real', 'tech'].includes(style)) throw new Error('未知建筑风格。')
  if (![w, h, d].every((x) => Number.isFinite(x) && x > 0)) throw new Error('构件尺寸必须是正数。')
  const mesh = surface(w, h, d)
  if (kind === 'chimney') chimney(mesh, style)
  else if (kind === 'vent') vent(mesh, style)
  else tank(mesh, style)
  return mesh.finish()
}
