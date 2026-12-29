import * as T from 'three'

export const structureParts = Object.freeze(['arcade', 'truss', 'bracket'])

const { PI, min, max, sin, cos, round, abs } = Math
const repeat = (length, make) => Array.from({ length }, (_, i) => make(i))
const count = (x, lo, hi) => min(hi, max(lo, round(x)))

// Profiles are drawn in [0, 1]² and extruded either side of the centre.
// In the side view of a bracket the eave is on the left, wall on the
// right. Rotating this frame around Y preserves triangle winding.
function meshBuilder(side, w, h, d) {
  const positions = [],
    colors = []
  // Half-bay endpoints can arrive via opposite arithmetic paths.
  // Collapse residue at the centre planes before conversion to Float32.
  const snap = (x) => (abs(x) < 1e-12 ? 0 : x)
  function vertex([u, y, v], tone) {
    const x = side ? v : u - 0.5,
      z = side ? 0.5 - u : v
    positions.push(w * snap(x), h * snap(y - 0.5), d * snap(z))
    const light = min(1, tone * (0.816 + 0.131 * y + 0.096 * abs(v)))
    colors.push(light, light, light)
  }
  function tri(a, b, c, tone = 1) {
    vertex(a, tone)
    vertex(b, tone)
    vertex(c, tone)
  }
  function quad(a, b, c, d, tone = 1) {
    tri(a, b, c, tone)
    tri(a, c, d, tone)
  }
  // Stitch a 2-point edge to a subdivided edge without T-junctions.
  function strip(lower, upper, tone) {
    let i = 0,
      j = 0
    const n = lower.length - 1,
      m = upper.length - 1
    while (i < n || j < m) {
      if (j === m || (i < n && (2 * i + 1) * m <= (2 * j + 1) * n)) {
        tri(lower[i], lower[i + 1], upper[j], tone)
        i++
      } else {
        tri(lower[i], upper[j + 1], upper[j], tone)
        j++
      }
    }
  }
  function finish() {
    const mesh = new T.BufferGeometry()
    mesh.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    mesh.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    mesh.computeVertexNormals()
    return mesh
  }
  return { tri, quad, strip, finish }
}

// A level change in a pier or cornice includes all four exposed sides.
// A constant XZ perimeter order keeps both horizontal ledges and
// vertical courses facing outwards.
function course(mesh, xs, y, z) {
  const front = xs.map((x) => [x, y, z]),
    back = xs.map((x) => [x, y, -z]).reverse()
  const left = [back.at(-1), front[0]],
    right = [front.at(-1), back[0]]
  return {
    front,
    back,
    left,
    right,
    connect(next, tone) {
      mesh.strip(front, next.front, tone)
      mesh.strip(back, next.back, tone)
      mesh.strip(left, next.left, tone * 0.89)
      mesh.strip(right, next.right, tone * 0.89)
      return next
    },
  }
}
function arcade(mesh, style, w, h) {
  const real = style === 'real',
    tech = style === 'tech'
  const bays = count(w / (h * 0.65), 2, 4)
  const width = real ? 0.236 : tech ? 0.28 : 0.306
  const pitch = 1 / (bays + width),
    half = width * pitch * 0.5
  const spring = real ? 0.48 : tech ? 0.616 : 0.513
  const crown = tech ? 0.879 : 0.913
  const depth = tech ? 0.328 : 0.353
  const pier = (i) => half + i * pitch
  const spandrel = [0]
  // Vary the width of the opening, start of curvature and treatment
  // of the keystone. Joint lines are changes of actual surface depth.
  const blocks = tech ? 5 : real ? 9 : 7
  const cuts = tech
    ? [0, 0.108, 0.244, 0.47, 0.53, 0.756, 0.892, 1]
    : [
        0,
        ...repeat(blocks - 1, (i) => [
          (i + 0.933) / blocks,
          (i + 1) / blocks,
          (i + 1.067) / blocks,
        ]).flat(),
        1,
      ]
  const layers = real ? [0, 0.671, 1] : tech ? [0, 0.185, 0.346, 0.79, 1] : [0, 0.278, 0.902, 1]

  const relief = tech
    ? [0.006, 0.124, 0.053, 0.091, 0]
    : real
      ? [0.071, 0.105, 0]
      : [0.015, 0.089, 0.101, 0]
  const tint = tech ? [0.74, 0.46, 1.054, 0.626] : real ? [1.041, 0.616] : [0.894, 1.06, 0.696]
  const last = layers.length - 1
  const rise = real ? 0.322 : tech ? 0.181 : 0.254
  const band = real ? 0.082 : tech ? 0.074 : 0.112
  for (let j = 0; j < bays; j++) {
    const center = pier(j) + pitch * 0.5
    // The span ends meet the half capitals of adjoining piers. All
    // relief returns to the same bearing plane at the spring line.
    const front = cuts.map((t, index) => {
      const u = tech ? 2 * t - 1 : -cos(t * PI)
      // Each profile has its own rise: splayed, pointed or rounded.
      const height = tech
        ? min(1, (1 - abs(u)) / 0.411)
        : real
          ? Math.sqrt((1 - abs(u)) * (1 + 0.438 * abs(u)))
          : sin(t * PI) ** 0.87
      const atEnd = index === 0 || index === cuts.length - 1
      const key = abs(t - 0.5) < 0.485 / blocks
      const seam = !tech && index % 3 === 2
      return layers.map((f, layer) => {
        const x = center + u * (pitch * 0.5 - half * (1 - f))
        const y = atEnd ? spring : spring + height * (rise + band * f) + (key && !tech ? f * 0.026 : 0)
        const offset = atEnd ? 0 : relief[layer] * (seam ? 0.292 : key ? 1.366 : 1)
        return [x, y, depth + offset]
      })
    })
    const back = front.map((row) => row.map(([x, y, z]) => [x, y, -z]))
    for (let i = 0; i < cuts.length - 1; i++) {
      // The intrados is a single uninterrupted vault through the wall.
      const block = tech ? i : Math.floor((i + 1) / 3)
      const shade = tech ? (i === 3 ? 0.644 : 0.906) : 0.847 + ((block * 7 + j) % 5) * 0.039
      mesh.quad(front[i][0], back[i][0], back[i + 1][0], front[i + 1][0], 0.597)
      spandrel.push(front[i][last][0])
      for (const [l, r] of [
        [front[i], front[i + 1]],
        [back[i + 1], back[i]],
      ]) {
        const joint = !tech && i % 3 !== 0
        for (let k = 0; k < last; k++) {
          mesh.quad(l[k], r[k], r[k + 1], l[k + 1], shade * tint[k] * (joint ? 0.697 : 1))
        }
        const a = l[last],
          b = r[last]
        mesh.quad(a, b, [b[0], crown, b[2]], [a[0], crown, a[2]], tech ? 0.743 : 0.819)
      }
    }
  }
  spandrel.push(pier(bays), 1)
  // The flat ends of the two outer bays close the wall against the
  // end piers. The cornice gathers the arch divisions into one beam.
  for (const side of [1, -1]) {
    const x = side === 1 ? 0 : 1,
      end = x + side * half
    const a = [x, spring, side * depth],
      b = [x, spring, -side * depth]
    mesh.quad(b, a, [x, crown, a[2]], [x, crown, b[2]], 0.81)
    for (const z of [depth, -depth]) {
      const l = side * z > 0 ? x : end,
        r = l === x ? end : x
      mesh.quad([l, spring, z], [r, spring, z], [r, crown, z], [l, crown, z], tech ? 0.743 : 0.819)
    }
  }
  const cap = real
    ? [
        [0.93, 0.398, 0.72],
        [0.95, 0.403, 1],
        [0.957, 0.472, 0.646],
        [0.991, 0.497, 1],
        [1, 0.481, 0.917],
      ]
    : tech
      ? [
          [0.895, 0.452, 0.53],
          [0.926, 0.469, 0.872],
          [0.946, 0.417, 0.489],
          [0.969, 0.5, 1],
          [1, 0.482, 0.794],
        ]
      : [
          [0.933, 0.463, 0.646],
          [0.976, 0.492, 1],
          [1, 0.437, 1.032],
        ]
  let head = course(mesh, spandrel, crown, depth)
  for (const [y, z, tone] of cap) head = head.connect(course(mesh, [0, 1], y, z), tone)
  mesh.quad(...head.front, ...head.back, 0.982)

  // Each column has a full load path, with plinth, shaft, neck and
  // capital. The top coordinates include the arch moulding seams.
  const profiles = real
    ? [
        [0, 1, 0.493],
        [0.089, 1, 0.5],
        [0.141, 0.912, 0.461],
        [0.163, 0.797, 0.417],
        [0.218, 0.792, 0.417],
        [0.261, 0.625, 0.333],
        [0.747, 0.576, 0.316],
        [0.765, 0.667, 0.366],
        [0.818, 0.681, 0.366],
        [0.842, 0.608, 0.334],
        [0.937, 1, 0.456],
        [0.979, 1, 0.451],
      ]
    : tech
      ? [
          [0, 1, 0.465],
          [0.09, 1, 0.5],
          [0.146, 0.752, 0.395],
          [0.206, 0.747, 0.45],
          [0.241, 0.706, 0.362],
          [0.728, 0.706, 0.362],
          [0.773, 0.788, 0.442],
          [0.914, 0.815, 0.446],
          [0.964, 1, 0.397],
        ]
      : [
          [0, 0.957, 0.461],
          [0.126, 1, 0.5],
          [0.214, 0.907, 0.476],
          [0.264, 0.708, 0.395],
          [0.718, 0.655, 0.358],
          [0.759, 0.804, 0.433],
          [0.826, 0.804, 0.433],
          [0.902, 1, 0.491],
          [0.971, 1, 0.487],
        ]
  for (let i = 0; i <= bays; i++) {
    const center = pier(i)
    let previous
    for (const [j, [level, k, z]] of profiles.entries()) {
      const xs = [center - half * k, center + half * k]
      const next = course(mesh, xs, level * spring, z)
      if (previous) previous.connect(next, j % 3 === 0 ? 0.689 : j % 3 === 1 ? 0.992 : 0.923)
      else mesh.quad(...next.back.slice().reverse(), ...next.front.slice().reverse(), 0.56)
      previous = next
    }
    const left = i === 0 ? [0] : layers.slice(0, -1).map((t) => center - half * (1 - t))
    const right =
      i === bays
        ? [1]
        : layers
            .slice(0, -1)
            .reverse()
            .map((t) => center + half * (1 - t))
    previous.connect(course(mesh, [...left, center, ...right], spring, depth), 0.697)
  }
}

// Work from closed counterclockwise outlines. Each projection removes
// its own footprint from the supporting face. The reveal, bevel, front
// cap and bolt bosses therefore share edges with the structural web.
function ccw(path) {
  let sum = 0
  for (const [i, [x, y]] of path.entries()) {
    const [u, v] = path[(i + 1) % path.length]
    sum += x * v - y * u
  }
  return sum < 0 ? path.slice().reverse() : path
}
function rectangle(l, b, r, t) {
  return [
    [l, b],
    [r, b],
    [r, t],
    [l, t],
  ]
}
function polygon(x, y, rx, ry, n, offset = 0) {
  return repeat(n, (j) => [
    x + rx * cos((2 * PI * j) / n + offset),
    y + ry * sin((2 * PI * j) / n + offset),
  ])
}
function trim(path, amount) {
  return path.flatMap(([x, y], j) =>
    [-1, 1].map((s) => {
      const [u, v] = path[(j + s + path.length) % path.length]
      return [x + (u - x) * amount, y + (v - y) * amount]
    }),
  )
}
function shrink(path, f) {
  const n = path.length
  const cx = path.reduce((s, p) => s + p[0], 0) / n
  const cy = path.reduce((s, p) => s + p[1], 0) / n
  return path.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f])
}
function plate(outline, z, tint, bevel = 0.91, pins = []) {
  return { outline: ccw(outline), z, tint, bevel, pins }
}
function web(mesh, outline, depth, openings, pads, rail = false) {
  const contours = openings.map(ccw)
  const plane = (loop, z) => loop.map(([x, y]) => [x, y, z])
  const points = (path) => path.map(([x, y]) => new T.Vector2(x, y))
  function connect(a, b, tone, skipEnds = false) {
    for (let i = 0; i < a.length; i++) {
      if (skipEnds && i % 2 === 0) continue
      const j = (i + 1) % a.length
      mesh.quad(a[i], a[j], b[j], b[i], tone)
    }
  }
  function panel(loop, holes, z, tone) {
    const vertices = plane([loop, ...holes].flat(), z)
    const triangles = T.ShapeUtils.triangulateShape(points(loop), holes.map(points))
    // Earcut can replace a row of collinear cut edges by one long
    // triangle edge. Restore the skipped vertices on that edge so
    // the surrounding reveals share exactly the same subdivision.
    const needsSplit = triangles.length !== vertices.length + 2 * holes.length - 2
    function emit(i, j, k) {
      if (needsSplit) {
        const ids = [i, j, k]
        for (let e = 0; e < 3; e++) {
          const a = ids[e],
            b = ids[(e + 1) % 3],
            c = ids[(e + 2) % 3]
          const [x, y] = vertices[a],
            dx = vertices[b][0] - x,
            dy = vertices[b][1] - y
          for (let m = 0; m < vertices.length; m++) {
            const u = vertices[m][0] - x,
              v = vertices[m][1] - y
            if ((u - dx) * u + (v - dy) * v >= 0 || abs(dx * v - dy * u) > 1e-12) continue
            emit(a, m, c)
            emit(m, b, c)
            return
          }
        }
      }
      if (z < 0) mesh.tri(vertices[k], vertices[j], vertices[i], tone)
      else mesh.tri(vertices[i], vertices[j], vertices[k], tone)
    }
    for (const [i, j, k] of triangles) emit(i, j, k)
  }
  function extrude({ outline, z, tint, bevel, pins }, base, side) {
    const lip = shrink(outline, bevel)
    const from = plane(outline, side * base),
      to = plane(lip, side * z)
    if (side > 0) connect(from, to, tint * 0.677)
    else connect(to, from, tint * 0.677)
    panel(
      lip,
      pins.map((pin) => pin.outline),
      side * z,
      tint,
    )
    for (const pin of pins) extrude(pin, z, side)
  }
  connect(plane(outline, -depth), plane(outline, depth), 0.703, rail)
  for (const loop of contours) {
    const middle = shrink(loop, 0.925),
      core = depth * 0.771
    const a = plane(middle, core),
      b = plane(middle, -core)
    connect(plane(loop, depth), a, 0.642)
    connect(a, b, 0.484)
    connect(b, plane(loop, -depth), 0.642)
  }
  for (const side of [1, -1]) {
    panel(outline, [...contours, ...pads.map((p) => p.outline)], side * depth, 0.947)
    for (const pad of pads) extrude(pad, depth, side)
  }
}

function truss(mesh, style, w, h) {
  const real = style === 'real',
    tech = style === 'tech'
  const bays = count((w / h) * (tech ? 0.789 : 0.94), 2, 6),
    pitch = 1 / bays
  const depth = real ? 0.234 : tech ? 0.242 : 0.287
  const pads = [],
    holes = []
  const clip = (points, f) => holes.push(trim(points, f))
  for (let i = 0; i < bays; i++) {
    const at = (x, y) => [(i + (i % 2 && style !== 'storybook' ? 1 - x : x)) * pitch, y]
    if (real) {
      // A vertical post between every pair of panels. The diagonal
      // spans opposite corners of the two chamfered triangular lights.
      clip([at(0.093, 0.321), at(0.737, 0.765), at(0.093, 0.765)], 0.056)
      clip([at(0.907, 0.679), at(0.263, 0.235), at(0.907, 0.235)], 0.056)
    } else if (tech) {
      // K-shaped struts are folded around a central bolted web.
      holes.push([
        at(0.079, 0.234),
        at(0.273, 0.234),
        at(0.627, 0.46),
        at(0.627, 0.54),
        at(0.273, 0.766),
        at(0.079, 0.766),
      ])
      for (const y of [0.224, 0.776]) {
        const yf = y < 0.5 ? 0.406 : 0.594
        holes.push([at(0.517, y), at(0.915, y), at(0.915, yf), at(0.801, yf)])
      }
      const [x, y] = at(0.814, 0.5)
      const lug = polygon(x, y, pitch * 0.153, 0.077, 6)
      const fastener = plate(polygon(x, y, pitch * 0.064, 0.044, 6), 0.483, 1.07, 0.786)
      pads.push(plate(lug, 0.369, 0.651, 0.879, [fastener]))
    } else {
      // A continuous Warren web. Both tips of each broad timber
      // diagonal end under a joint plate on the appropriate chord.
      clip([at(0.139, 0.228), at(0.861, 0.228), at(0.5, 0.718)], 0.13)
      if (i + 1 < bays) clip([at(0.639, 0.772), at(1.361, 0.772), at(1, 0.282)], 0.13)
    }
  }
  for (const side of [1, -1]) {
    const chords = tech
      ? [
          [0, 0.5, 0.97],
          [0.027, 0.5, 0.74],
          [0.045, 0.452, 0.56],
          [0.067, 0.395, 0.92],
          [0.083, 0.406, 0.63],
          [0.113, depth, 0.852],
        ]
      : real
        ? [
            [0, 0.491, 0.934],
            [0.047, 0.491, 0.91],
            [0.059, 0.453, 0.704],
            [0.061, 0.339, 0.63],
            [0.101, 0.322, 0.876],
            [0.113, depth, 0.671],
          ]
        : [
            [0, 0.439, 1],
            [0.031, 0.5, 0.914],
            [0.076, 0.5, 0.869],
            [0.113, depth, 0.676],
          ]
    const levels = side > 0 ? chords : chords.slice().reverse()
    let previous
    for (const [delta, z, tone] of levels) {
      const row = course(mesh, [0, 1], side > 0 ? delta : 1 - delta, z)
      if (previous) previous.connect(row, tone)
      previous = row
      if (delta === 0) {
        if (side > 0) mesh.quad(...row.front.slice().reverse(), ...row.back.slice().reverse(), 0.674)
        else mesh.quad(...row.front, ...row.back, 1)
      }
    }
    const y = side === 1 ? 0.17 : 0.83
    if (tech) {
      for (let i = 0; i < bays; i++) {
        const x = (i + 0.5) * pitch
        const slot = trim(rectangle(x - pitch * 0.238, y - 0.032, x + pitch * 0.238, y + 0.032), 0.208)
        pads.push(plate(slot, 0.326, 0.486, 0.871))
      }
    } else {
      const offset = !real && side < 0 ? 0.5 : 0
      for (let j = 0; j + offset <= bays; j++) {
        const end = j + offset === 0 || j + offset === bays
        const x = end ? (j === 0 ? 0.137 * pitch : 1 - 0.137 * pitch) : (j + offset) * pitch
        const r = (end ? 0.108 : 0.163) * pitch
        const node = real
          ? trim(rectangle(x - r, y - 0.047, x + r, y + 0.047), 0.164)
          : polygon(x, y, r, 0.049, 8, PI / 8)
        const pin = polygon(x, y, pitch * 0.044, 0.029, real ? 6 : 8)
        pads.push(plate(node, 0.374, real ? 0.69 : 0.773, 0.91, [plate(pin, 0.5, 1.087, 0.787)]))
      }
    }
  }
  web(mesh, rectangle(0, 0.113, 1, 0.887), depth, holes, pads, true)
}

function bracket(mesh, style) {
  const real = style === 'real',
    tech = style === 'tech'
  const pads = [],
    holes = []
  let outline
  // In this side profile the continuous top runs all the way from
  // the outer nose (0,1) to the rear bearing (1,1).
  if (real) {
    outline = [
      [0.811, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0.811],
      [0.057, 0.761],
      [0.16, 0.761],
      [0.761, 0.16],
      [0.761, 0.057],
    ]
    holes.push(
      trim(
        [
          [0.441, 0.746],
          [0.746, 0.441],
          [0.746, 0.746],
        ],
        0.071,
      ),
    )
    pads.push(
      plate(
        [
          [0.171, 0.789],
          [0.788, 0.172],
          [0.84, 0.236],
          [0.234, 0.842],
        ],
        0.382,
        0.847,
        0.969,
      ),
    )
    for (const vertical of [false, true]) {
      const bar = trim(rectangle(0.226, 0.887, 0.746, 0.932), 0.133)
      pads.push(plate(vertical ? bar.map(([x, y]) => [y, x]) : bar, 0.339, 0.692))
    }
  } else if (tech) {
    outline = [
      [0.755, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0.755],
      [0.057, 0.69],
      [0.164, 0.69],
      [0.36, 0.483],
      [0.382, 0.427],
      [0.427, 0.382],
      [0.483, 0.36],
      [0.69, 0.164],
      [0.69, 0.057],
    ]
    holes.push([
      [0.424, 0.755],
      [0.746, 0.433],
      [0.789, 0.442],
      [0.789, 0.68],
      [0.684, 0.789],
      [0.448, 0.789],
    ])
    for (const vertical of [false, true]) {
      const port = [
        [0.285, 0.834],
        [0.563, 0.834],
        [0.656, 0.928],
        [0.234, 0.928],
        [0.234, 0.89],
      ]
      holes.push(vertical ? port.map(([x, y]) => [y, x]) : port)
    }
    const anchor = plate(polygon(0.528, 0.528, 0.046, 0.046, 6), 0.493, 1.072, 0.747)
    pads.push(plate(polygon(0.528, 0.528, 0.084, 0.084, 8, PI / 8), 0.408, 0.623, 0.927, [anchor]))
    for (const flip of [false, true]) {
      const lug = [
        [0.283, 0.634],
        [0.391, 0.526],
        [0.459, 0.59],
        [0.351, 0.698],
      ]
      pads.push(plate(flip ? lug.map(([x, y]) => [y, x]) : lug, 0.339, 0.782, 0.912))
    }
  } else {
    const curve = (a, b, r, n) =>
      repeat(n + 1, (i) => {
        const t = a + ((b - a) * i) / n
        return [r * cos(t), r * sin(t)]
      })
    const arc = curve(1.384, 0.187, 0.715, 18)
    outline = [[0.761, 0], [1, 0], [1, 1], [0, 1], [0, 0.761], [0.044, 0.708], ...arc, [0.708, 0.044]]
    holes.push([[0.754, 0.754], ...curve(1.006, 0.565, 0.887, 9)])
    const strap = [...curve(1.291, 0.28, 0.743, 17), ...curve(0.28, 1.291, 0.812, 17)]
    pads.push(plate(strap, 0.405, 0.788, 0.977))
    for (const flip of [true, false]) {
      const flourish = trim(rectangle(0.231, 0.865, 0.723, 0.952), 0.212)
      pads.push(plate(flip ? flourish.map(([x, y]) => [y, x]) : flourish, 0.387, 0.672, 0.857))
    }
  }
  for (const [x, y] of [
    [0.121, 0.878],
    [0.878, 0.121],
    [0.878, 0.878],
  ]) {
    const r = real ? 0.079 : 0.087
    const bolt = polygon(x, y, 0.044, 0.044, real ? 6 : tech ? 8 : 12, tech ? PI / 8 : 0)
    const pin = plate(bolt, 0.5, 1.064, real ? 0.846 : 0.764)
    const pad = real
      ? trim(rectangle(x - r, y - r, x + r, y + r), 0.116)
      : polygon(x, y, r, r, tech ? 6 : 12)
    pads.push(plate(pad, 0.431, real ? 0.532 : tech ? 0.648 : 0.796, 0.886, [pin]))
  }
  web(mesh, outline, real ? 0.286 : tech ? 0.247 : 0.315, holes, pads)
}

// Dimensions are in metres, positions are centred, and +Z faces the street.
export function craftStructure(kind, style, w, h, d) {
  if (!structureParts.includes(kind)) throw new Error('未知结构构件。')
  if (!['storybook', 'real', 'tech'].includes(style)) throw new Error('未知建筑风格。')
  if (![w, h, d].every((x) => Number.isFinite(x) && x > 0)) throw new Error('构件尺寸必须是正数。')
  const mesh = meshBuilder(kind === 'bracket', w, h, d)
  if (kind === 'arcade') arcade(mesh, style, w, h)
  else if (kind === 'truss') truss(mesh, style, w, h)
  else bracket(mesh, style)
  return mesh.finish()
}
