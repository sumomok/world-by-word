import * as T from 'three'
import { cutBox } from './town-bevel.js'
import { finishModel, recordRotor } from './town-surfaces.js'

const { sin, cos, PI, abs, min, max, floor, hypot } = Math
const TAU = 2 * PI
const sides = [-1, 1]
const vec = (x, y, z) => new T.Vector3(x, y, z)
const mix = (a, b, t) => a + (b - a) * t
const plus = (p, y) => [p[0], p[1] + y, p[2]]
const material = (kind, color) => [kind, new T.Color(color)]
const tone = ([m, c], k) => [m, c.clone().multiplyScalar(k)]
const profiles = {
  river: {
    wall: 0xe7e4d6,
    stone: 0x919791,
    wood: 0x764328,
    trim: 0xab7547,
    roof: [0x3d5355, 0x485257, 0x375957, 0x505963],
    paint: 0x94442a,
    cloth: 0xa93c25,
    leaf: 0x6d883d,
  },
  sky: {
    wall: 0xebe2cb,
    stone: 0xb7b4b1,
    wood: 0x70352a,
    trim: 0xc0945c,
    roof: [0x2b6866, 0x365676, 0x398983, 0x525372],
    paint: 0x9b3e2a,
    cloth: 0xe59955,
    leaf: 0x358468,
  },
  dune: {
    wall: 0xeac38f,
    stone: 0xb89266,
    wood: 0x70462e,
    trim: 0xab6d3f,
    roof: [0x247578, 0x305676, 0x1a8374, 0x8c5331],
    paint: 0x326366,
    cloth: 0x9c3e2d,
    leaf: 0x728351,
  },
  snow: {
    wall: 0xc99d69,
    stone: 0x878681,
    wood: 0x7e5036,
    trim: 0xbb8955,
    roof: [0x496068, 0x343d48, 0x89482f, 0x484957],
    paint: 0x933c28,
    cloth: 0xa34333,
    leaf: 0x335f4e,
  },
}
const brass = material('metal', 0xd4a560),
  bronze = material('metal', 0x986031),
  iron = material('metal', 0x464c50)
// Only occupied rooms illuminate after dusk. Ice, optics, garden glass
// and glazed ornaments keep their own reflective surface at all hours.
const pane = material('window', 0x516a71)
const glass = material('glass', 0x45616a),
  lit = material('glow', 0xffc074),
  fire = material('glow', 0xff842e)
const jade = material('glass', 0x68c7bc),
  ice = material('snow', 0xe8f2fc),
  black = material('rubber', 0x251f1c)
const linen = material('fabric', 0xe6d5b0),
  blue = material('ceramic', 0x186c77),
  sienna = material('ceramic', 0xa84e30)
const cream = material('stone', 0xe4d4b5),
  slate = material('stone', 0x505454),
  straw = material('leaf', 0xb69b53)
const water = material('water', 0x328d8d),
  hemp = material('fabric', 0xbc905d)
const cut = cutBox(0.027).attributes.position
const cube = new T.BoxGeometry().toNonIndexed().attributes.position
const oval = new T.SphereGeometry(0.5, 12, 8).toNonIndexed().attributes.position
const ball = new T.IcosahedronGeometry(0.5).attributes.position
const up = vec(0, 1, 0)
const axleX = [1, 0, 0],
  axleY = [0, 1, 0],
  axleZ = [0, 0, 1]

// Assemble triangles in local frames. A facade and all of its trim can be
// copied onto the opposite gable without mirroring the face winding.
function atelier() {
  const batches = {}
  let X = 0,
    Y = 0,
    Z = 0,
    C = 1,
    S = 0
  let pos, colors, col
  function place(x, y, z, r, build) {
    const old = [X, Y, Z, C, S]
    X += C * x + S * z
    Y += y
    Z += C * z - S * x
    const c = cos(r),
      s = sin(r)
    C = c * old[3] - s * old[4]
    S = c * old[4] + s * old[3]
    build()
    ;[X, Y, Z, C, S] = old
  }
  // Positions are batched in the parcel frame, including nested rear and
  // side work bays. Transform the axis as a direction, never as a point.
  function spin([x, y, z], [a, b, c], rpm, build) {
    const pivot = [X + C * x + S * z, Y + y, Z + C * z - S * x]
    const axis = [C * a + S * c, b, C * c - S * a].map((t) => (abs(t) < 1e-12 ? 0 : t))
    recordRotor(batches, pivot, axis, rpm, build)
  }
  function begin([kind, paint]) {
    const batch = (batches[kind] ??= { positions: [], colors: [] })
    pos = batch.positions
    colors = batch.colors
    col = paint
  }
  function vertex(x, y, z) {
    pos.push(X + C * x + S * z, Y + y, Z + C * z - S * x)
    colors.push(col.r, col.g, col.b)
  }
  function tri(c, a, b, d) {
    begin(c)
    vertex(...a)
    vertex(...b)
    vertex(...d)
  }
  function quad(c, a, b, d, e) {
    tri(c, a, b, d)
    tri(c, d, e, a)
  }
  const v = vec(0, 0, 0),
    q = new T.Quaternion()
  function solid(shape, c, x, y, z, w, h, d, rotation) {
    begin(c)
    for (let i = 0; i < shape.count; i++) {
      v.fromBufferAttribute(shape, i)
      v.set(v.x * w, v.y * h, v.z * d)
      if (rotation) v.applyQuaternion(rotation)
      vertex(x + v.x, y + v.y, z + v.z)
    }
  }
  function box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const shape = min(w, h, d) > 0.061 && max(w, h, d) < 1.261 ? cut : cube
    solid(shape, c, x, y, z, w, h, d, rx || ry || rz ? q.setFromEuler(new T.Euler(rx, ry, rz)) : null)
  }
  function round(c, x, y, z, w, h, d, angle = 0) {
    solid(oval, c, x, y, z, w, h, d, angle ? q.setFromAxisAngle(vec(0, 0, 1), angle) : null)
  }
  function rock(c, x, y, z, w, h = w, d = w, rotation = 0) {
    solid(ball, c, x, y, z, w, h, d, rotation ? q.setFromAxisAngle(up, rotation) : null)
  }
  function beam(c, a, b, w, d = w) {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const h = v.length()
    q.setFromUnitVectors(up, v.normalize())
    solid(cube, c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, h, d, q)
  }
  // Turn a sequence of [local height,radius] pairs. A radius of zero
  // closes the profile on the axis; open contours can form ewers and bowls.
  function lathe(c, x, y, z, path, n = 12) {
    let prev
    for (const [h, r] of path) {
      const rim = []
      for (let j = 0; j < n; j++) {
        const a = (j * TAU) / n
        rim.push([x + r * sin(a), y + h, z + r * cos(a)])
      }
      if (prev)
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n
          if (prev[0][2] !== z) tri(c, prev[i], prev[k], rim[k])
          if (r) tri(c, rim[k], rim[i], prev[i])
        }
      prev = rim
    }
  }
  function cyl(c, x, y, z, r, h, t = r, n = 12) {
    lathe(
      c,
      x,
      y,
      z,
      [
        [0, 0],
        [0, r],
        [h, t],
        [h, 0],
      ],
      n,
    )
  }
  // Polygonal pipe along an arbitrary centre line, for waterwheel axles,
  // rafters and bent copper trim. End caps are optional at shared joints.
  function rod(c, a, b, r, n = 7, cap = true) {
    const axis = vec(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const u = vec(0, 0, 0)
      .crossVectors(axis, abs(axis.y) > 0.98 ? vec(1, 0, 0) : up)
      .normalize()
    const t = axis.clone().cross(u)
    const offset = (p, i) => [p[0] + i.x, p[1] + i.y, p[2] + i.z]
    let left, right
    for (let i = 0; i <= n; i++) {
      const angle = (i * TAU) / n
      const dir = u
        .clone()
        .multiplyScalar(r * cos(angle))
        .addScaledVector(t, r * sin(angle))
      const l = offset(a, dir),
        h = offset(b, dir)
      if (i) {
        quad(c, left, l, h, right)
        if (cap) {
          tri(c, a, l, left)
          tri(c, b, right, h)
        }
      }
      left = l
      right = h
    }
  }
  function hoop(c, center, u, v, r, t, n = 24) {
    const point = (j) =>
      center.map((p, k) => p + r * (cos((j * TAU) / n) * u[k] + sin((j * TAU) / n) * v[k]))
    for (let i = 0; i < n; i++) rod(c, point(i), point(i + 1), t, 5, false)
  }
  function finish(name, variant) {
    // Keep attached details within the parcel; shrink the whole miniature
    // together rather than clipping the ends of rafters.
    const shaftDirections = new Set()
    let radius = 0,
      bottom = Infinity,
      top = 0
    for (const { positions: p, rotors = [] } of Object.values(batches)) {
      for (let i = 0; i < p.length; i += 3) {
        radius = max(radius, abs(p[i]), abs(p[i + 2]))
        bottom = min(bottom, p[i + 1])
        top = max(top, p[i + 1])
      }
      // A sail may initially lie on a diagonal. Fit the swept circle of
      // every moving vertex, not just the rest pose, before parcel scaling.
      for (const {
        start,
        end,
        pivot: [x, y, z],
        axis: [a, b, c],
      } of rotors) {
        shaftDirections.add(abs(a) === 1 ? 'x' : abs(b) === 1 ? 'y' : abs(c) === 1 ? 'z' : 'oblique')
        const rx = hypot(b, c),
          ry = hypot(a, c),
          rz = hypot(a, b)
        for (let i = start * 3; i < end * 3; i += 3) {
          const u = p[i] - x,
            v = p[i + 1] - y,
            w = p[i + 2] - z
          const t = u * a + v * b + w * c
          const r = hypot(u - t * a, v - t * b, w - t * c)
          radius = max(radius, abs(x + t * a) + rx * r, abs(z + t * c) + rz * r)
          top = max(top, y + t * b + ry * r)
        }
      }
    }
    const scale = min(1, 1.294 / radius)
    let tall = min([1, 1.054, 0.965, 1.099][variant] * scale, 4.48 / (top - bottom))
    let width = scale * [1, 0.972, 1, 0.974][variant],
      depth = scale * [1, 1, 0.964, 0.948][variant]
    // A rigid wheel stays circular in the finished world frame. Dissimilar
    // shaft directions constrain all three dimensions to one common scale.
    if (shaftDirections.size > 1 || shaftDirections.has('oblique')) {
      width = tall = depth = min(width, tall, depth)
    } else if (shaftDirections.has('x')) tall = depth = min(tall, depth)
    else if (shaftDirections.has('y')) width = depth = min(width, depth)
    else if (shaftDirections.has('z')) width = tall = min(width, tall)
    // Darken splash zones and recesses in porous surfaces. The world-space
    // field stays continuous across the seams of individual facing stones.
    for (const [kind, { positions: p, colors: c, rotors = [] }] of Object.entries(batches)) {
      for (const motion of rotors) {
        const [x, y, z] = motion.pivot
        motion.pivot = [x * width, (y - bottom) * tall, z * depth]
      }
      const porous = ['wood', 'plaster', 'stone'].includes(kind)
      for (let i = 0; i < p.length; i += 3) {
        if (porous) {
          const x = p[i],
            y = p[i + 1] - bottom,
            z = p[i + 2]
          const stain =
            sin(13 * x - 10 * z) * 0.29 + sin(5 * z + 8 * x) * 0.4 + sin(43 * x + 21 * z) * 0.19
          const damp = max(0, 1 - y * (4.12 + stain * 2.9))
          const light = 1 + 0.093 * stain - damp * (0.28 + 0.164 * stain)
          c[i] *= light - damp * 0.035
          c[i + 1] *= light
          c[i + 2] *= light - damp * 0.092
        }
        p[i] *= width
        p[i + 1] = (p[i + 1] - bottom) * tall
        p[i + 2] *= depth
      }
    }
    return finishModel(name, batches, 'real')
  }
  return { finish, place, spin, box, round, rock, beam, tri, quad, lathe, cyl, rod, hoop }
}

export function buildRealModel(theme, building) {
  const { finish, place, spin, box, round, rock, beam, tri, quad, lathe, cyl, rod, hoop } = atelier()
  const { name, form, accent, variant = 0 } = building
  const river = theme === 'river',
    sky = theme === 'sky',
    dune = theme === 'dune',
    snow = theme === 'snow'
  const spec = profiles[theme],
    v = variant & 3
  const stone = material('stone', spec.stone),
    wood = material('wood', spec.wood),
    oak = material('wood', spec.trim)
  const woodDark = tone(wood, 0.48),
    wall = material('plaster', spec.wall),
    mortar = tone(stone, 0.63)
  const paint = material('paint', accent ?? spec.paint),
    roof = material('tile', accent ?? spec.roof[v])
  const cloth = material('fabric', accent ?? spec.cloth),
    leaf = material('leaf', spec.leaf)
  const trim = sky ? brass : dune ? blue : snow ? iron : tone(roof, 1.28)
  let seed = 731 + v * 1009 + form.charCodeAt(0) * 31 + form.length * 21
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const vary = (color, f = 0.17) => tone(color, 1 + f * (rand() * 2 - 1))
  const corners = (fn) => {
    for (const i of sides) for (const j of sides) fn(i, j)
  }
  const circle = (n, fn) => {
    for (let i = 0; i < n; i++) fn((TAU * i) / n, i)
  }
  const line = (n, span, fn) => {
    for (let i = 0; i < n; i++) fn(span * ((i + 0.5) / n - 0.5), i)
  }
  const cardinal = (x, y, z, w, d, fn) => {
    for (const s of sides) {
      place(x, y, z + (s * d) / 2, s > 0 ? 0 : PI, () => fn(w, s))
      place(x + (s * w) / 2, y, z, (s * PI) / 2, () => fn(d, 2 * s))
    }
  }
  function base(x, y, z, w, h, d, rows = 2, c = stone) {
    box(tone(c, 0.61), x, y + (h - 0.012) * 0.5, z, w - 0.025, h - 0.012, d - 0.025)
    cardinal(x, y, z, w, d, (width) => {
      const n = Math.ceil(width / 0.34)
      for (let j = 0; j < rows; j++) {
        const stretch = width / n
        const offset = j % 2 ? 0.5 : 0
        for (let i = 0; i < n + offset; i++) {
          const a = max(i - offset, 0),
            b = min(n, i + 1 - offset)
          box(
            vary(c),
            ((a + b) / 2 - n / 2) * stretch,
            (h * (j + 0.5)) / rows,
            -0.015,
            (b - a) * stretch - 0.009,
            h / rows - 0.007,
            0.035,
          )
        }
      }
    })
    box(tone(c, 1.13), x, y + h - 0.012, z, w + 0.018, 0.024, d + 0.018)
  }
  function stairs(x, z, y, w, n = 3) {
    for (let j = 0; j < n; j++) {
      const h = y * (1 - j / n)
      box(vary(stone), x, h / 2, z + 0.057 + j * 0.112, w + j * 0.048, h, 0.186)
      box(cream, x, h - 0.016, z + 0.151 + j * 0.112, w + j * 0.048, 0.023, 0.014)
    }
  }
  function terrace(y, r, n = 3) {
    for (let j = 0; j < n; j++) {
      const rr = r - 0.081 * j
      cyl(j % 2 ? tone(stone, 0.77) : stone, 0, (j * y) / n, 0, rr, y / n, rr, 12)
      cyl(j === n - 1 ? trim : cream, 0, ((j + 1) * y) / n - 0.029, 0, rr + 0.01, 0.024, rr + 0.01, 12)
    }
  }
  function lamp(x, y, z, s = 1) {
    const r = 0.076 * s
    cyl(bronze, x, y - 0.145 * s, z, 0.011, 0.174 * s)
    lathe(
      dune || ['tent', 'gate', 'dock'].includes(form) ? lit : cloth,
      x,
      y - 0.136 * s,
      z,
      [
        [0, 0],
        [0, r * 0.6],
        [-r * 0.48, r],
        [-r * 1.67, r],
        [-r * 2.1, r * 0.6],
        [-r * 2.1, 0],
      ].reverse(),
      10,
    )
    for (let j = 0; j <= 4; j++)
      cyl(
        j % 4 === 0 ? brass : bronze,
        x,
        y - (0.135 + j * 0.04) * s,
        z,
        r * (j % 4 === 0 ? 0.75 : 1.026),
        0.009 * s,
      )
    cyl(brass, x, y - 0.385 * s, z, 0.011 * s, 0.095 * s)
    rock(lit, x, y - 0.352 * s, z, 0.029 * s)
  }
  function pennant(x, y, z, h, full = false) {
    cyl(woodDark, x, y, z, 0.019, h, 0.015, 8)
    rock(brass, x, y + h, z, 0.058, 0.099, 0.058)
    const w = full ? 0.446 : 0.272,
      d = full ? 0.442 : 0.291
    const point = (j, t) => [
      x + (w * j) / 5,
      y + h - 0.06 - d * t - 0.034 * sin((j * PI) / 5),
      z + 0.068 * sin(j * 1.27),
    ]
    for (let j = 0; j < 5; j++) {
      const a = point(j, 0),
        b = point(j + 1, 0),
        c = point(j + 1, 1),
        q = point(j, 1)
      quad(cloth, q, c, b, a)
      quad(cloth, a, b, c, q)
      beam(brass, point(j, 0.81), point(j + 1, 0.81), 0.018)
    }
  }
  // Front-only inlay on a solid backing. These are never stand-alone panes.
  function inset(c, x, y, z, w, h) {
    const l = x - 0.5 * w,
      r = x + 0.5 * w,
      b = y - 0.5 * h,
      t = y + 0.5 * h
    quad(c, [l, b, z], [r, b, z], [r, t, z], [l, t, z])
  }
  function louvre(x, y, z, w, h, finish = oak) {
    box(woodDark, x, y, z, w + 0.038, h + 0.038, 0.041)
    inset(black, x, y, z + 0.022, w, h)
    const n = max(3, Math.round(h / 0.047))
    line(n, h, (t, i) =>
      box(i % 3 ? finish : tone(finish, 0.81), x, y + t, z + 0.036, w, (h / n) * 0.71, 0.044, 0.437),
    )
    for (const side of sides) box(wood, x + side * w * 0.5, y, z + 0.033, 0.019, h + 0.047, 0.048)
    box(trim, x, y + h * 0.5 + 0.013, z + 0.041, w + 0.064, 0.024, 0.073)
  }
  function screen(x, y, z, w, h, doors = false) {
    // The carved transom, sill and timber jambs sit at different depths.
    const casing = dune ? cream : woodDark
    box(casing, x, y, z, w + 0.063, h + 0.042, 0.051)
    if (doors) box(wood, x, y, z + 0.03, w, h, 0.024)
    else inset(pane, x, y, z + 0.042, w, h)
    for (const i of sides) {
      box(oak, x + (i * w) / 2, y, z + 0.044, 0.021, h + 0.034, 0.024)
      box(oak, x, y + (i * h) / 2, z + 0.039, w + 0.074, 0.024, 0.054)
    }
    if (doors) {
      for (const i of sides) {
        const u = x + i * w * 0.249
        box(paint, u, y, z + 0.046, w * 0.465, h * 0.98, 0.013)
        box(tone(paint, 0.7), u, y - h * 0.233, z + 0.054, w * 0.353, h * 0.363, 0.018)
        for (const f of [-0.385, -0.11, 0.214, 0.427])
          box(
            woodDark,
            u,
            y + h * f,
            z + 0.064,
            w * 0.429,
            0.026,
            ['house', 'gate', 'tower', 'beacon'].includes(form) ? 0.026 : 0.021,
          )
        for (let j = 0; j < 4; j++)
          rock(brass, x + i * w * (0.055 + 0.123 * j), y + h * 0.212, z + 0.078, 0.022)
        rod(
          bronze,
          [x + i * 0.061, y + 0.012, z + 0.052],
          [x + i * 0.061, y + 0.012, z + 0.081],
          0.036,
          12,
        )
        rod(
          brass,
          [x + i * 0.061, y + 0.019, z + 0.071],
          [x + i * 0.061, y + 0.019, z + 0.105],
          0.012,
          8,
        )
        hoop(brass, [x + i * 0.061, y - 0.014, z + 0.1], [1, 0, 0], [0, 1, 0], 0.033, 0.006, 10)
      }
      return
    }
    const n = max(2, Math.round(w / 0.084))
    for (let i = 1; i < n; i++) box(wood, x + w * (i / n - 0.5), y, z + 0.052, 0.014, h, 0.014)
    for (let i = -1; i <= 1; i++) box(wood, x, y + h * i * 0.226, z + 0.054, w, 0.015, 0.015)
    if (sky || river)
      for (const i of sides)
        box(
          trim,
          x + i * w * 0.274,
          y,
          z + 0.064,
          min(h * 0.22, w * 0.26),
          min(h * 0.22, w * 0.26),
          0.015,
          0,
          0,
          PI / 4,
        )
    if (dune) {
      // Pierced screens sit proud of the window with a pair of diagonal
      // strips in every lattice bay.
      for (let i = 0; i < n; i++) {
        const u = x + w * (i / n - 0.5)
        for (const sign of sides)
          beam(
            oak,
            [u, y + sign * h * 0.216, z + 0.064],
            [u + w / n, y - sign * h * 0.216, z + 0.069],
            0.011,
          )
      }
      for (const sign of sides) {
        box(cream, x + sign * w * 0.524, y, z + 0.063, 0.039, h + 0.091, 0.053)
        box(trim, x + sign * w * 0.524, y + h * 0.476, z + 0.083, 0.055, 0.055, 0.041, 0, 0, 0.785)
      }
    } else if (snow) {
      for (const sign of sides) {
        box(iron, x + sign * 0.414 * w, y - h / 2 - 0.048, z + 0.058, 0.032, 0.073, 0.075)
        rod(
          iron,
          [x + sign * 0.411 * w, y + h * 0.448, z + 0.042],
          [x + sign * 0.411 * w, y + h * 0.448, z + 0.078],
          0.013,
          6,
        )
      }
      box(ice, x, y - h / 2 + 0.009, z + 0.094, w + 0.039, 0.021, 0.059)
    }
    if (dune || snow) box(trim, x, y - h / 2 - 0.022, z + 0.048, w + 0.104, 0.044, 0.128)
  }
  function arch(x, y, z, w, h) {
    const r = w / 2,
      baseY = y + h - r * 1.23
    const pt = (t, lift) => [
      x + cos(PI * t) * (r + lift),
      baseY + (r + lift) * sin(PI * t) * (1.254 - 0.236 * abs(cos(PI * t))),
      z + 0.048,
    ]
    for (let i = 0; i < 14; i++) {
      const a = i / 14,
        b = (i + 1) / 14
      tri(pane, [x, baseY - 0.01, z + 0.049], pt(a, 0), pt(b, 0))
      quad(i % 2 ? cream : trim, pt(a, 0), pt(a, 0.055), pt(b, 0.055), pt(b, 0))
      beam(bronze, [x, baseY, z + 0.058], pt(a, 0), 0.01)
      const lip = (t) => {
        const p = pt(t, 0.052)
        return [p[0], p[1], p[2] + 0.023]
      }
      beam(cream, lip(a), lip(b), 0.022, 0.073)
      beam(brass, pt(a, 0), pt(b, 0), 0.016)
    }
    for (const i of sides) {
      const u = x + i * (r + 0.035)
      box(cream, u, mix(y, baseY, 0.5), z, 0.057, baseY - y, 0.11)
      box(trim, u, mix(y, baseY, 0.5), z + 0.061, 0.028, baseY - y, 0.022)
      for (const t of [0.05, 0.96]) box(brass, u, mix(y, baseY, t), z + 0.042, 0.079, 0.032, 0.076)
    }
    screen(x, mix(y, baseY, 0.5), z, w - 0.012, baseY - y, true)
  }

  // Woven rugs have a knotted border, alternating stepped lozenges, and
  // individually cut warp ends. Keep the relief shallow enough for doors.
  function rug(x, y, z, w, d, rotation = 0) {
    place(x, y, z, rotation, () => {
      box(cloth, 0, 0.008, 0, w, 0.016, d)
      for (const side of sides) {
        for (const t of [0.37, 0.445]) {
          box(t === 0.37 ? brass : linen, side * w * t, 0.018, 0, 0.016, 0.006, d * 0.916)
          box(t === 0.37 ? brass : linen, 0, 0.019, side * d * t, w * 0.916, 0.006, 0.013)
        }
        line(23, w * 0.954, (u) =>
          box(vary(linen), u, 0.009, side * (d * 0.5 + 0.023), 0.012, 0.012, 0.07 + rand() * 0.033),
        )
      }
      const n = max(3, Math.round((3 * w) / d))
      line(n, w * 0.742, (u, j) => {
        const size = (0.427 * w) / n
        for (const k of [1, 0.618, 0.288])
          box(
            k === 1 ? blue : k === 0.618 ? linen : cloth,
            u,
            0.03 - k * 0.006,
            0,
            size * k,
            0.006,
            size * k,
            0,
            PI / 4,
          )
        for (const side of sides)
          box(j % 2 ? linen : blue, u, 0.023, side * 0.271 * d, 0.021, 0.014, 0.021, 0, PI / 4)
      })
    })
  }
  function basket(x, y, z, h, produce) {
    const r = h * 0.612
    lathe(
      hemp,
      x,
      y,
      z,
      [
        [0, 0],
        [0, r * 0.736],
        [h * 0.896, r],
        [h, r * 0.96],
        [h, r * 0.844],
        [h * 0.612, 0],
      ],
      16,
    )
    for (let j = 1; j <= 6; j++) {
      const t = j / 6,
        ring = r * (0.745 + t * 0.271)
      cyl(j === 6 ? wood : oak, x, y + h * (t - 0.057), z, ring, h * 0.04, ring, 16)
    }
    circle(12, (a) =>
      rod(
        wood,
        [x + r * 0.73 * sin(a), y, z + r * 0.73 * cos(a)],
        [x + r * sin(a), y + h, z + r * cos(a)],
        0.006,
        5,
      ),
    )
    for (const j of [0, 1])
      circle(j ? 4 : 8, (a) => {
        const d = r * (j ? 0.339 : 0.635)
        rock(
          vary(produce, 0.392),
          x + d * sin(a),
          y + h * (0.954 + j * 0.141),
          z + d * cos(a),
          r * 0.577,
          r * 0.563,
          r * 0.663,
        )
      })
  }
  // Twelve facets give the logs contact points every 60 degrees. Use that
  // spacing where freshly stacked timber is visible from the end.
  function woodpile(x, y, z, w, d, angle = 0, tight = false) {
    place(x, y, z, angle, () => {
      const n = Math.ceil(w / 0.109),
        r = (0.5 * w) / n
      for (const side of sides) {
        box(iron, side * (w * 0.5 + 0.021), 0.176, 0, 0.044, 0.352, d * 0.763)
        box(oak, side * (w * 0.5 + 0.02), 0.366, 0, 0.069, 0.044, d * 0.832)
      }
      for (let j = 0; j < 4; j++) {
        line(n - (j % 2), (n - (j % 2)) * r * 2, (u) => {
          const end = d * (0.429 + rand() * 0.163),
            v = r * (1 + j * 1.721)
          rod(vary(wood, 0.349), [u, v, -d * 0.5], [u, v, end], r, tight ? 12 : 9)
          rod(vary(oak), [u, v, end - 0.006], [u, v, end + 0.009], r * 0.815, 10)
          rod(wood, [u + 0.005, v, end + 0.008], [u + 0.005, v, end + 0.012], r * 0.25, 7)
        })
      }
      if (snow)
        line(n, w, (u) =>
          round(vary(ice, 0.031), u, r * (tight ? 7.75 : 7.87), 0, r * 2.81, r * 1.58, d * 1.052),
        )
    })
  }
  function planter(x, z, h) {
    vessel(x, 0, z, h, blue)
    for (let j = 0; j < 3; j++) {
      const a = j * 2.09
      const pt = (t) => [x + 0.113 * sin(a) * t, h * (0.92 + t * 0.92), z + 0.113 * cos(a) * t]
      rod(wood, pt(0), pt(1), 0.009)
      for (let i = 0; i < 8; i++)
        blade(
          vary(leaf, 0.338),
          ...pt(0.146 + i * 0.105),
          a + i * 2.321,
          0.025,
          0.117 - i * 0.006,
          0.043,
        )
      circle(5, (r) => blade(j === 1 ? linen : cloth, ...pt(1), r, 0.023, 0.054, 0.032))
    }
  }
  // A rope stays coiled flat, with the bitter end leading out of the spiral.
  function coil(x, y, z, r) {
    const pt = (t) => [
      x + (0.27 + 0.73 * t) * r * sin(22 * t),
      y + 0.011,
      z + (0.27 + 0.73 * t) * r * cos(22 * t),
    ]
    for (let i = 0; i < 68; i++) rod(hemp, pt(i / 68), pt((i + 1) / 68), 0.013, 5, false)
    rod(hemp, pt(1), [x + r, y + 0.012, z - r * 1.242], 0.012)
  }
  // Four ruled tile surfaces shrink toward one shared ridge. The common
  // corner function keeps hip caps aligned even on the swept-up sky roofs.
  function tiled(w, d, h, grand, tier) {
    const vented = !tier && ['mill', 'forge', 'yard', 'stable'].includes(form)
    // Production halls have a longer ridge for the exhaust lantern.
    const length = vented
      ? 0.672
      : form === 'pavilion'
        ? 0.112
        : form === 'gate'
          ? 0.654
          : form === 'hall'
            ? 0.514
            : sky
              ? 0.214
              : 0.516
    const sweep = min(w, d) * (sky ? 0.145 : 0.066),
      ridge = w * length
    const edge = (u, t, i, j) => [
      i * mix(w, ridge, t) * 0.5,
      h * (0.55 * t + 0.45 * t * t) + sweep * abs(u) ** 2.4 * (1 - t) ** 2,
      j * d * 0.5 * (1 - 0.984 * t),
    ]
    const pts = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]
    for (let f = 0; f < 4; f++) {
      const [a, b] = pts[f],
        [c, k] = pts[(f + 1) % 4]
      const pt = (q, t) => edge(2 * q - 1, t, mix(a, c, q), mix(b, k, q))
      const n = Math.ceil((f % 2 ? d : w) / (grand ? 0.098 : 0.13))
      // The upper storey encloses the inner part of the roof. Model
      // the exposed eaves only, terminating inside the solid cornice.
      const rows = grand ? 6 : 4
      const exposed = tier ? 3 : rows
      for (let i = 0; i < n; i++) {
        const l = i / n,
          r = (i + 1) / n
        const p = pt(l, 0),
          q = pt(r, 0)
        quad(woodDark, plus(p, -0.061), plus(q, -0.061), q, p)
        beam(sky ? brass : wood, plus(p, -0.054), plus(q, -0.054), 0.035, 0.032)
        const mid = pt((l + r) / 2, 0)
        beam(woodDark, plus(mid, -0.062), plus(pt((l + r) / 2, 0.376), -0.107), 0.043, 0.031)
        const lip = [mid[0] + (a + c) * 0.013, mid[1], mid[2] + (b + k) * 0.013]
        rod(sky ? brass : tone(roof, 0.68), mid, lip, 0.021, 6)
        for (let j = 0; j < exposed; j++) {
          const t = j / rows,
            u = (j + 1) / rows
          const p = pt(l, t),
            q = pt(r, t),
            s = pt(r, u),
            m = pt(l, u)
          quad(vary(roof, 0.112), p, q, s, m)
          quad(woodDark, plus(m, -0.058), plus(s, -0.058), plus(q, -0.058), plus(p, -0.058))
          if (i || !j) {
            const n1 = pt((i + 0.225) / n, t),
              n2 = pt((i + 0.225) / n, u)
            const c1 = plus(p, 0.024 * (1 - 0.45 * t)),
              c2 = plus(m, 0.024 * (1 - 0.45 * u))
            const edge = plus(pt((i + 0.117) / n, t), 0.018 * (1 - 0.45 * t))
            const nextEdge = plus(pt((i + 0.117) / n, u), 0.018 * (1 - 0.45 * u))
            quad(tone(roof, 1.174), c1, edge, nextEdge, c2)
            quad(tone(roof, 0.94), edge, n1, n2, nextEdge)
            if (j && grand) {
              const upper = plus(n1, 0.004)
              const end = plus(q, 0.004)
              quad(tone(roof, 0.55), n1, q, end, upper)
            }
            quad(tone(roof, 0.66), p, c1, c2, m)
          }
        }
      }
      for (let i = 0; i < exposed; i++) {
        const l = i / rows,
          r = (i + 1) / rows
        const p = plus(pt(0, l), 0.023),
          q = plus(pt(0, r), 0.023)
        rod(sky ? brass : tone(roof, 1.21), p, q, 0.043, 8, false)
        if (grand && i < 3)
          rock(sky ? brass : trim, p[0], p[1] + 0.044, p[2], 0.077, 0.128 - i * 0.013, 0.077)
      }
      const corner = pt(0, 0)
      const tip = [corner[0] + a * 0.046, corner[1] + (sky ? 0.155 : 0.096), corner[2] + b * 0.053]
      beam(trim, corner, tip, 0.049)
      if (sky) rock(brass, ...tip, 0.044, 0.086, 0.044)
      if (grand && (sky || river))
        lamp(corner[0] - 0.075 * a, corner[1] - 0.024, corner[2] - 0.075 * b, 0.693)
    }
    if (tier) return
    if (vented) {
      const span = ridge * 0.759
      box(woodDark, 0, h + 0.037, 0, span, 0.314, 0.246)
      for (const side of sides) {
        place(0, h + 0.107, side * 0.124, side < 0 ? PI : 0, () => {
          louvre(0, 0, 0, span * 0.918, 0.114)
        })
        box(roof, 0, h + 0.206, 0.117 * side, span + 0.168, 0.044, 0.257, 0.372 * side)
        box(trim, 0, h + 0.171, 0.233 * side, span + 0.18, 0.027, 0.029)
        line(Math.ceil(span / 0.083), span + 0.086, (x) =>
          box(tone(roof, 1.234), x, h + 0.225, 0.118 * side, 0.016, 0.021, 0.261, 0.372 * side),
        )
      }
      rod(trim, [-span * 0.5 - 0.113, h + 0.267, 0], [span * 0.5 + 0.113, h + 0.267, 0], 0.024, 9)
      return
    }
    box(roof, 0, h + 0.014, 0, ridge + 0.026, 0.076, 0.098)
    rod(trim, [-ridge / 2 - 0.045, h + 0.052, 0], [ridge / 2 + 0.045, h + 0.052, 0], 0.034, 8)
    for (const s of sides) {
      const u = s * (ridge / 2 + 0.02)
      beam(trim, [u, h + 0.047, 0], [u + s * 0.06, h + 0.148, 0], 0.049)
      rock(sky ? brass : roof, u, h + 0.099, 0, 0.111, 0.129, 0.071)
    }
    if (grand && form !== 'shrine') {
      const n = Math.ceil(ridge / 0.124)
      line(n, ridge, (x, i) => {
        box(i % 2 ? trim : roof, x, h + 0.093, 0, (ridge / n) * 0.925, 0.042, 0.076)
        if (i % 2) box(trim, x, h + 0.131, 0, 0.058, 0.058, 0.055, 0, 0, PI / 4)
      })
      for (const side of sides) {
        let last = [side * ridge * 0.5, h + 0.044, 0]
        for (let j = 1; j < 7; j++) {
          const t = j / 6
          const p = [side * (ridge * 0.5 + 0.153 * sin(t * 2.621)), h + 0.269 * t, 0]
          beam(trim, last, p, 0.041 - 0.017 * t)
          last = p
        }
      }
    }
    if (sky) {
      lathe(brass, 0, h + 0.03, 0, [
        [0, 0.08],
        [0.084, 0.026],
        [0.114, 0.061],
        [0.163, 0.038],
        [0.172, 0.049],
        [0.291, 0],
      ])
      rock(jade, 0, h + 0.149, 0, 0.101)
    }
  }
  function gable(w, d, h, tier) {
    const rise = h * 1.4,
      pitch = Math.atan2(rise, w / 2),
      span = hypot(rise, w / 2)
    const service = [
      'mill',
      'tower',
      'yard',
      'gate',
      'stable',
      'forge',
      'dock',
      'pavilion',
      'well',
      'bath',
      'wind',
      'beacon',
    ].includes(form)
    for (const s of sides) {
      const z = s * (d / 2 - 0.135)
      tri(woodDark, [-s * w * 0.47, 0, z], [s * w * 0.47, 0, z], [0, rise, z])
      for (let i = 0; i < 9; i++) {
        const t = i / 9
        box(vary(wood), 0, rise * (t + 0.046), z, w * 0.915 * (0.94 - t), rise * 0.102, 0.025)
      }
      box(oak, 0, rise * 0.467, z, 0.052, rise * 0.871, 0.048)
      if (w > 1.4 && rise > 0.41)
        place(0, 0, z, s === 1 ? 0 : PI, () => {
          if (service || tier) louvre(0, rise * 0.338, 0.027, w * 0.179, rise * 0.29)
          else screen(0, rise * 0.342, 0.024, w * 0.161, rise * 0.323)
        })
      for (const sign of sides) beam(wood, [0, 0, z], [sign * w * 0.252, rise * 0.437, z], 0.056)
    }
    for (const s of sides) {
      const on = (t, off, z) => [
        s * ((w * t) / 2 + sin(pitch) * off),
        rise * (1 - t) + cos(pitch) * off,
        z,
      ]
      box(roof, ...on(0.5, 0, 0), span + 0.061, 0.086, d, 0, 0, -s * pitch)
      for (const j of sides)
        box(oak, ...on(0.5, -0.024, j * d * 0.5), span + 0.076, 0.087, 0.049, 0, 0, -s * pitch)
      const strips = Math.ceil(d / 0.16)
      line(strips, d, (z, j) => {
        const drift = 0.041 * rand()
        box(
          vary(tone(ice, 0.93), 0.074),
          ...on(0.507, 0.083 + drift * 0.52, z),
          span + 0.079 + drift,
          0.076 + drift,
          d / strips + 0.007,
          0,
          0,
          -s * pitch,
        )
        const p = on(1, 0.028, z)
        box(woodDark, ...on(0.928, -0.081, z), 0.266, 0.061, 0.063, 0, 0, -s * pitch)
        if (j % 3 !== 1)
          cyl(ice, p[0] + s * 0.043, p[1] - 0.098 - rand() * 0.057, z, 0.004, 0.146, 0.023, 6)
      })
      if (span > 0.751 && d > 0.721) {
        // Frequent snow loads are retained behind a pair of steel rails.
        const stop = 0.842
        for (const sign of sides) {
          const t = stop + sign * 0.022
          rod(iron, on(t, 0.182, -d * 0.457), on(t, 0.182, d * 0.457), 0.014, 7)
        }
        line(Math.ceil(d / 0.357), d * 0.956, (z) => {
          beam(iron, on(0.793, 0.064, z), on(0.844, 0.196, z), 0.023, 0.046)
          // Both rails on the open shelters share a transverse saddle.
          if (
            ['shop', 'pavilion', 'house', 'hall', 'shrine', 'gate', 'tower', 'dock', 'beacon'].includes(
              form,
            )
          )
            box(iron, ...on(stop, 0.182, z), 0.086, 0.032, 0.053, 0, 0, -s * pitch)
        })
        if (!tier && ['mill', 'yard', 'shop', 'hall', 'archive', 'house'].includes(form)) {
          // Framed roof lights and standing-seam copper flashings. The
          // frames sit parallel to the snow surface, above the drift.
          const sign = form === 'hall' ? -1 : 1
          const windows = d > 1.378 ? 2 : 1
          if (s === sign || form === 'shop' || form === 'yard') {
            const len = span * 0.353,
              width = min(d * 0.279, 0.398)
            line(windows, d * 0.808, (z) => {
              box(iron, ...on(0.457, 0.139, z), len + 0.071, 0.076, width + 0.061, 0, 0, -s * pitch)
              box(service ? glass : pane, ...on(0.457, 0.181, z), len, 0.013, width, 0, 0, -s * pitch)
              for (const a of [-1, 0, 1]) {
                box(
                  woodDark,
                  ...on(0.457 + 0.179 * a, 0.188, z),
                  0.017,
                  0.018,
                  width + 0.061,
                  0,
                  0,
                  -s * pitch,
                )
                box(
                  wood,
                  ...on(0.457, 0.188, z + a * width * 0.5),
                  len + 0.051,
                  0.024,
                  0.013,
                  0,
                  0,
                  -s * pitch,
                )
              }
              box(ice, ...on(0.642, 0.194, z), 0.069, 0.042, width + 0.044, 0, 0, -s * pitch)
            })
          }
        }
      }
      rod(iron, on(1.055, -0.036, -d * 0.48), on(1.055, -0.036, d * 0.48), 0.033, 8)
      rod(iron, [s * (w * 0.5 - 0.06), -0.066, d * 0.43], on(1.055, -0.036, d * 0.43), 0.022, 7)
    }
    if (!tier) {
      box(ice, 0, rise + 0.075, 0, 0.161, 0.156, d + 0.041)
      if (['stable', 'mill', 'forge', 'yard', 'store'].includes(form)) {
        const len = d * 0.458
        box(woodDark, 0, rise + 0.155, 0, 0.26, 0.229, len)
        for (const s of sides) {
          place(0.129 * s, rise + 0.211, 0, (s * PI) / 2, () => louvre(0, 0, 0, len * 0.895, 0.117))
          box(iron, 0.104 * s, rise + 0.302, 0, 0.235, 0.031, len + 0.109, 0, 0, -s * 0.313)
          box(ice, 0.105 * s, rise + 0.344, 0, 0.249, 0.062, len + 0.137, 0, 0, -s * 0.313)
        }
      }
    }
  }
  function dome(x, y, z, r) {
    const profile = [
      [0, 1],
      [0.14, 1.04],
      [0.315, 1.022],
      [0.484, 0.963],
      [0.663, 0.854],
      [0.823, 0.641],
      [0.952, 0.438],
      [1.056, 0.212],
      [1.174, 0.068],
    ]
    lathe(
      roof,
      x,
      y,
      z,
      profile.map(([t, m]) => [t * r, m * r]),
      56,
    )
    circle(14, (a) => {
      const p = ([u, v]) => [x + r * v * 1.009 * sin(a), y + r * u, z + r * v * 1.009 * cos(a)]
      for (let i = 1; i < profile.length; i++)
        rod(brass, p(profile[i - 1]), p(profile[i]), 0.012, 5, false)
    })
    cyl(cream, x, y - 0.069, z, r * 1.096, 0.135, r * 1.09, 40)
    cyl(blue, x, y + 0.038, z, r * 1.058, 0.03, r * 1.058, 24)
    lathe(brass, x, y + 1.099 * r, z, [
      [0, 0.058],
      [0.061, 0.035],
      [0.094, 0.073],
      [0.143, 0.031],
      [0.282, 0],
    ])
  }
  // A four-way windcatcher admits air over the parapet. The vertical
  // shaft, recessed grilles and head cover are visible from the rear.
  function windcatcher(x, z, height) {
    place(x, 0.131, z, 0, () => {
      const w = 0.252
      box(wall, 0, height * 0.5, 0, w, height, w)
      box(cream, 0, 0.043, 0, 0.311, 0.086, 0.311)
      box(trim, 0, height - 0.281, 0, 0.278, 0.03, 0.278)
      cardinal(0, height - 0.137, 0, w, w, () => louvre(0, 0, 0, 0.171, 0.189, oak))
      box(cream, 0, height + 0.029, 0, 0.336, 0.064, 0.334)
      box(roof, 0, height + 0.071, 0, 0.295, 0.027, 0.299)
      for (const sign of sides) box(wall, sign * 0.115, height + 0.101, 0, 0.029, 0.046, 0.286)
    })
  }
  function terraceRoof(w, d, h, grand) {
    base(0, 0, 0, w, 0.134, d, 1, wall)
    cardinal(0, 0.12, 0, w, d, (width) => {
      box(wall, 0, 0.039, -0.05, width, 0.083, 0.107)
      const n = Math.ceil(width / 0.336)
      line(n, width, (x, i) => {
        box(woodDark, x, -0.099, 0.036, 0.043, 0.038, 0.191)
        box(wall, x, 0.114, -0.04, 0.141, 0.093, 0.112)
        box(cream, x, 0.169, -0.04, 0.157, 0.023, 0.134)
      })
      line(n * 3, width, (x, i) =>
        box(
          i % 2 ? trim : roof,
          x,
          -0.047,
          form === 'shop' ? 0.009 : 0.014,
          width / (3 * n) - 0.007,
          0.046,
          0.021,
        ),
      )
    })
    if (grand || h > 0.46) {
      const r = min(w * 0.38, d * 0.38, h * 0.867)
      dome(0, 0.169, 0, r)
      if (['yard', 'store', 'forge'].includes(form)) windcatcher(-w * 0.341, -d * 0.229, 0.542)
      if (form === 'shrine' || form === 'hall') {
        // Inlaid band follows the springing of the dome, clear of its ribs.
        circle(28, (a, j) => {
          const angle = a + PI / 28
          box(
            j % 2 ? trim : brass,
            1.043 * r * sin(angle),
            0.169 + 0.19 * r,
            1.043 * r * cos(angle),
            r * 0.102,
            r * 0.102,
            0.023,
            0,
            angle,
            0.785,
          )
        })
      }
    } else {
      if (form === 'shop' || form === 'mill') {
        windcatcher(-w * 0.329, -d * 0.151, 0.628)
        for (const sign of sides) {
          const x = sign * 0.236 + 0.143
          box(woodDark, x, 0.166, 0, 0.439, 0.068, d * 0.543)
          for (let i = -2; i <= 2; i++) {
            box(i % 2 ? oak : wood, x, 0.209, d * i * 0.108, 0.451, 0.045, 0.026)
            if (i < 2)
              line(6, 0.406, (u, k) => {
                const tint = form === 'mill' ? straw : [sienna, straw, leaf, cloth][i + 2]
                rock(vary(tint, 0.257), x + u, 0.226, (i + 0.51) * 0.108 * d, 0.091, 0.097, d * 0.118, k)
              })
          }
        }
      } else if (!['tower', 'archive', 'gate'].includes(form)) {
        rug(0, 0.134, 0, w * 0.557, d * 0.487)
        if (w > 1.583)
          for (const i of sides) {
            box(woodDark, i * w * 0.323, 0.157, -d * 0.096, 0.148, 0.055, d * 0.419)
            round(i === 1 ? trim : cloth, i * w * 0.323, 0.228, -d * 0.096, 0.154, 0.139, d * 0.411)
          }
      }
    }
  }
  function cover(x, y, z, w, d, h, grand = false, tier = false) {
    place(x, y, z, 0, () => {
      if (dune) terraceRoof(w, d, h, grand)
      else if (snow) gable(w, d, h, tier)
      else tiled(w, d, h, grand, tier)
    })
  }
  function bracket(x, y, z, r) {
    place(x, y, z, r, () => {
      for (let j = 0; j < 3; j++) {
        const h = 0.049 * j
        box(j === 1 ? wood : paint, 0, h, h, 0.113 + j * 0.059, 0.047, 0.119 + h)
        for (const s of sides)
          box(j === 1 ? oak : trim, s * (0.059 + j * 0.032), h + 0.016, h, 0.043, 0.061, 0.147)
      }
      beam(woodDark, [0, -0.091, 0], [0, 0.104, 0.168], 0.042)
    })
  }

  // Wall fittings in the same local frame as the joinery. A screen on
  // the north or east elevation receives the correct hinge and sill offsets.
  function shutters(x, y, z, w, h) {
    screen(x, y, z, w, h)
    for (const side of sides) {
      place(x + side * (w * 0.5 + 0.021), y, z + 0.049, side * -0.327, () => {
        const u = side * w * 0.229
        box(wood, u, 0, 0, w * 0.458, h, 0.032)
        line(3, w * 0.428, (t) => box(paint, u + t, 0, 0.018, w * 0.125, h - 0.012, 0.012))
        for (const sign of sides) {
          box(trim, u, sign * h * 0.314, 0.025, w * 0.471, 0.031, 0.016)
          box(iron, side * 0.011, sign * h * 0.314, 0.024, 0.021, 0.045, 0.023)
        }
      })
    }
  }
  function rose(x, y, z, r) {
    // Recessed round light with eight timber spokes and a glazed centre.
    rod(woodDark, [x, y, z - 0.015], [x, y, z + 0.038], r + 0.043, 24)
    const p = (a, t, d) => [x + r * t * cos(a), y + r * t * sin(a), z + d]
    circle(24, (a) => tri(pane, [x, y, z + 0.042], p(a, 1, 0.042), p(a + TAU / 24, 1, 0.042)))
    hoop(sky ? brass : oak, [x, y, z + 0.051], [1, 0, 0], [0, 1, 0], r, 0.019, 24)
    hoop(wood, [x, y, z + 0.055], [1, 0, 0], [0, 1, 0], r * 0.344, 0.014, 12)
    circle(8, (a) => {
      beam(wood, p(a, 0.33, 0.051), p(a, 1, 0.051), 0.022)
      beam(wood, p(a, 0.694, 0.055), p(a + PI / 4, 0.694, 0.055), 0.014)
    })
  }
  function plantingBox(x, y, z, w) {
    place(x, y, z, 0, () => {
      box(woodDark, 0, 0, 0.089, w, 0.117, 0.174)
      line(Math.ceil(w / 0.085), w, (t) => box(vary(oak), t, 0, 0.178, 0.064, 0.122, 0.014))
      for (const side of sides) {
        box(iron, 0, side * 0.041, 0.188, w + 0.021, 0.016, 0.013)
        beam(wood, [w * side * 0.31, -0.123, -0.011], [w * side * 0.31, -0.041, 0.16], 0.031)
      }
      line(Math.ceil(w / 0.114), w * 0.873, (t, i) => {
        const height = 0.094 + rand() * 0.096
        rod(leaf, [t, 0.047, 0.078], [t, height, 0.086], 0.009, 5)
        circle(6, (a) => blade(vary(leaf, 0.316), t, 0.071, 0.083, a, 0.038, 0.113, 0.087 * rand()))
        if (i % 3 !== 1)
          circle(5, (a) => blade(i % 2 ? linen : cloth, t, height, 0.086, a, 0.021, 0.033, 0.031))
      })
    })
  }
  function loadingDoor(x, z, w, h) {
    place(x, 0.127, z, 0, () => {
      box(woodDark, 0, h * 0.5, 0.006, w + 0.086, h + 0.078, 0.057)
      line(10, w, (u, i) => box(vary(i % 2 ? wood : oak, 0.103), u, h * 0.5, 0.044, w * 0.095, h, 0.026))
      for (const side of sides) {
        const end = w * 0.474 * side
        beam(wood, [end, h * 0.166, 0.066], [0, h * 0.81, 0.066], 0.031)
        for (const t of [0.158, 0.811]) {
          box(iron, 0.263 * w * side, t * h, 0.078, w * 0.544, 0.042, 0.026)
          for (const k of [0.124, 0.357, 0.472]) rock(bronze, w * side * k, t * h, 0.09, 0.023)
        }
      }
      box(iron, 0, h * 0.496, 0.076, 0.137, 0.053, 0.031)
      box(bronze, 0.014, h * 0.462, 0.093, 0.047, 0.061, 0.035)
      box(trim, 0, h + 0.059, 0.047, w + 0.133, 0.054, 0.113)
      box(stone, 0, 0.002, 0.085, w + 0.086, 0.038, 0.171)
    })
  }
  function hatch(w, h, z) {
    // A daylight delivery counter with a hinged hatch, stays and a tray.
    const span = w * 0.544,
      y = h * 0.548,
      height = h * 0.364
    screen(0, y, z, span, height)
    for (const i of sides) {
      const x = i * span * 0.423
      beam(iron, [x, y - 0.017, z + 0.031], [x, y + height * 0.5 - 0.042, z + 0.214], 0.017)
      beam(
        oak,
        [x, y - height * 0.5 - 0.188, z + 0.021],
        [x, y - height * 0.5 - 0.019, z + 0.188],
        0.026,
      )
    }
    box(wood, 0, y + height * 0.5 + 0.018, z + 0.143, span + 0.088, 0.052, 0.282, 0.289)
    line(9, span + 0.082, (x, i) =>
      box(i % 2 ? paint : wood, x, y + height * 0.5 + 0.049, z + 0.147, span / 9, 0.018, 0.269, 0.289),
    )
    const counter = y - height * 0.5
    box(oak, 0, counter, z + 0.106, span + 0.083, 0.041, 0.236)
    line(5, span * 0.867, (x, i) => {
      if (snow) {
        box(i % 2 ? cloth : linen, x, counter + 0.086, z + 0.139, 0.137, 0.137, 0.152)
        box(hemp, x, counter + 0.089, z + 0.144, 0.022, 0.142, 0.158)
      } else {
        const t = [blue, cream, sienna][i % 3]
        lathe(
          t,
          x,
          counter + 0.019,
          z + 0.148,
          [
            [0, 0.038],
            [0.044, 0.067],
            [0.093, 0.061],
            [0.123, 0.04],
            [0.123, 0],
          ],
          10,
        )
        cyl(bronze, x, counter + 0.141, z + 0.148, 0.049, 0.013, 0.048, 10)
      }
    })
  }
  function rearWall(w, h, z, upper) {
    const y = h * 0.533
    const sideLights = (width, height, offset = 0.329) => {
      for (const side of sides) screen(w * side * offset, y, z, width, height)
    }
    switch (form) {
      case 'store':
      case 'mill':
        loadingDoor(0, z, w * 0.34, h * 0.601)
        for (const side of sides) louvre(w * side * 0.334, y + 0.061, z, w * 0.172, h * 0.187)
        break
      case 'shop':
        hatch(w, h, z)
        for (const side of sides) louvre(w * side * 0.393, y + 0.044, z, 0.129, 0.286)
        break
      case 'tower':
        if (!upper) {
          loadingDoor(0, z, w * 0.296, h * 0.579)
          sideLights(w * 0.139, h * 0.298)
        } else line(3, w * 0.808, (t) => louvre(t, y, z, w * 0.157, h * 0.265, sky ? paint : oak))
        break
      case 'shrine':
        rose(0, h * 0.579, z, 0.211 * h)
        if (snow || dune) sideLights(w * 0.128, h * 0.424, 0.317)
        else
          for (const side of sides) {
            const x = side * w * 0.319
            box(woodDark, x, y, z, 0.174, 0.639, 0.057)
            box(paint, x, y, z + 0.035, 0.146, 0.609, 0.026)
            line(4, 0.498, (t) => box(brass, x, y + t, z + 0.051, 0.061, 0.061, 0.014, 0, 0, PI / 4))
          }
        break
      case 'hall':
        if (snow || dune) loadingDoor(0, z, w * 0.246, h * 0.609)
        else rose(0, h * 0.562, z, 0.226 * h)
        for (const side of sides) shutters(side * w * 0.321, y, z, w * 0.136, h * 0.368)
        break
      case 'archive':
        if (upper) {
          screen(0, y, z, w * 0.556, h * 0.428)
          for (const side of sides) louvre(side * w * 0.39, y, z, 0.112, 0.255)
        } else {
          loadingDoor(0, z, w * 0.342, h * 0.622)
          sideLights(w * 0.133, h * 0.376)
          // An outside lifting beam, pulley and return line for boxed books.
          box(wood, 0, h * 0.856, z + 0.226, 0.056, 0.073, 0.491)
          for (const side of sides)
            beam(wood, [side * 0.167, h * 0.734, z], [0, h * 0.856, z + 0.298], 0.038)
          rod(bronze, [-0.048, h * 0.801, z + 0.382], [0.048, h * 0.801, z + 0.382], 0.067, 13)
          rod(hemp, [0, h * 0.797, z + 0.432], [0, 0.421, z + 0.432], 0.009)
          rod(hemp, [0, h * 0.803, z + 0.329], [-0.336, 0.334, z + 0.122], 0.009)
          box(iron, -0.336, 0.329, z + 0.067, 0.048, 0.047, 0.147)
          hoop(iron, [0, 0.391, z + 0.432], [1, 0, 0], [0, 1, 0], 0.036, 0.009, 12)
        }
        break
      case 'house':
        if (dune && w > 1.301) {
          shutters(w * 0.227, y, z, w * 0.187, h * 0.417)
          plantingBox(w * 0.227, y - h * 0.307, z, w * 0.301)
        } else if (dune) {
          louvre(0, h * 0.312, z, w * 0.469, 0.224)
          screen(0, h * 0.649, z, w * 0.484, 0.358)
        } else {
          shutters(-w * 0.206, y, z, w * 0.209, h * 0.374)
          screen(w * 0.215, y, z, w * 0.229, h * 0.374)
          if (!snow) plantingBox(w * 0.215, y - h * 0.291, z, w * 0.379)
        }
        break
      default:
        screen(0, y, z, w * 0.454, h * 0.359)
    }
  }
  function room(x, y, z, w, d, h, cap = 0.493, style = 'house') {
    const open = style === 'open',
      grand = style === 'grand'
    const setback = snow ? 0.033 : dune ? 0.002 : 0.079
    const coreW = w - setback * 2,
      coreD = d - setback * 2
    place(x, y, z, 0, () => {
      base(0, 0, 0, w + 0.098, 0.131, d + 0.106, 1)
      if (!open) {
        box(snow ? woodDark : wall, 0, h / 2, 0, coreW, h - 0.03, coreD)
        if (snow) {
          // Projecting log ends alternate by course at the corners.
          const courses = Math.ceil((h - 0.107) / 0.095)
          const rise = (h - 0.107) / courses
          for (let j = 0; j < courses; j++) {
            const y = 0.107 + (j + 0.426) * rise,
              extra = j % 2 ? 0.145 : 0.084
            for (const s of sides) {
              const z = s * (coreD * 0.5 - 0.02)
              rod(vary(wood), [-w / 2 - extra, y, z], [w / 2 + extra, y, z], rise * 0.51, 8)
              const x = s * coreW * 0.479
              rod(vary(wood), [x, y, -d / 2 - 0.2 + extra], [x, y, d / 2 + 0.2 - extra], rise * 0.507, 8)
              for (const a of sides)
                rock(oak, a * (w / 2 + extra), y, z, 0.012, rise * 0.923, rise * 0.923)
            }
          }
        }
        cardinal(0, 0, 0, coreW, coreD, (width, s) => {
          if (dune && form === 'house' && h > 1.51 && s === -2) {
            louvre(0, h * 0.754, 0.015, 0.26, 0.179)
            return
          }
          const surface = snow ? 0.035 : 0.005
          box(dune ? cream : woodDark, 0, 0.19, surface, width, 0.07, 0.078)
          if (dune) {
            const n = Math.ceil(width / 0.121)
            line(n, width, (x, i) =>
              box(i % 2 ? roof : cream, x, h - 0.142, 0.019, width / n - 0.006, 0.049, 0.037),
            )
          }
          if (s === 1 && dune && form === 'house' && h > 1.51) {
            // The high fanlight clears the roof terrace below.
            screen(0, h * 0.8, surface, width * 0.389, h * 0.194)
          } else if (s === 1) {
            const door = min(width * 0.371, h * 0.407)
            if (dune) arch(0, 0.126, surface, door, h * 0.664)
            else screen(0, 0.119 + h * 0.322, surface, door, h * 0.645, true)
            if (width > 1.005)
              for (const m of sides)
                screen(m * width * 0.321, h * 0.526, surface, width * 0.175, h * 0.346)
          } else if (s === -1) {
            rearWall(width, h, surface, y > 1)
          } else if (form === 'store') {
            line(3, width * 0.738, (x) => louvre(x, h * 0.585, surface, width * 0.148, h * 0.273))
          } else if (form === 'shrine' && !dune) {
            rose(0, h * 0.549, surface, 0.191 * h)
          } else if (form === 'house' && width > 0.921) {
            if (dune && s === 2) screen(width * 0.212, h * 0.533, surface, width * 0.178, h * 0.386)
            else {
              shutters(0, h * 0.55, surface, width * 0.281, h * 0.389)
              if (!snow) plantingBox(0, h * 0.261, surface, width * 0.514)
            }
          } else if (form === 'shop' || form === 'mill') {
            screen(width * 0.163, h * 0.516, surface, width * 0.247, h * 0.349)
            louvre(-width * 0.21, h * 0.589, surface, width * 0.164, h * 0.211)
          } else {
            const n = width > 1.481 ? 3 : width > 0.886 ? 2 : 1
            line(n, width * 0.857, (u) => screen(u, h * 0.522, surface, (width * 0.454) / n, h * 0.359))
            if (form === 'hall' && !snow) plantingBox(0, h * 0.229, surface, width * 0.591)
            if (form === 'archive' && y > 1) louvre(0, h * 0.719, surface, 0.109, 0.143)
          }
        })
      }
      for (const s of sides) {
        box(woodDark, 0, h - 0.065, s * d * 0.5, w + 0.172, 0.111, 0.111)
        box(trim, 0, h - 0.084, s * (d * 0.5 + 0.058), w + 0.176, 0.025, 0.016)
        box(woodDark, s * w * 0.5, h - 0.065, 0, 0.121, 0.111, d + 0.185)
      }
      corners((s, t) => {
        const x = s * w * 0.49,
          z = t * d * 0.49
        if (dune) {
          box(wall, x, h * 0.5, z, 0.145, h, 0.147)
          box(cream, x, h - 0.165, z, 0.171, 0.081, 0.172)
          box(cream, x, 0.173, z, 0.18, 0.261, 0.179)
        } else {
          cyl(stone, x, 0.051, z, 0.098, 0.126, 0.09, 8)
          cyl(sky ? paint : wood, x, 0.154, z, 0.061, h - 0.157, 0.052, 10)
          for (const yy of [0.18, h - 0.206]) cyl(snow ? iron : brass, x, yy, z, 0.067, 0.023, 0.067, 10)
          if (!snow) bracket(x, h - 0.187, z, t > 0 ? 0 : PI)
        }
      })
      if (grand || w > 1.631)
        for (const a of sides) {
          const u = w * 0.199 * a
          cyl(sky ? paint : wood, u, 0.073, d / 2, 0.047, h - 0.088, 0.043, 9)
          cyl(stone, u, 0.08, d / 2, 0.076, 0.106, 0.063, 8)
          if (!dune && !snow) bracket(u, h - 0.188, d / 2, 0)
        }
      if (!open) {
        const wSign = min(w * 0.363, 0.536)
        box(woodDark, 0, h - 0.128, d * 0.5 + 0.073, wSign + 0.041, 0.154, 0.042)
        box(paint, 0, h - 0.128, d * 0.5 + 0.094, wSign, 0.127, 0.016)
        for (let i = -1; i <= 1; i++)
          box(brass, wSign * i * 0.278, h - 0.128, d * 0.5 + 0.107, 0.056, 0.056, 0.016, 0, 0, PI / 4)
      }
      const tier = style === 'tower' || (form === 'archive' && !grand)
      if (cap) cover(0, h, 0, w + 0.386, d + 0.387, cap, grand, tier)
    })
  }

  // Courtyards use the same material batches as the main structures.
  function rail(w, height = 0.366, plinth = 0.105) {
    const n = Math.ceil(w / 0.52)
    box(woodDark, 0, plinth + 0.021, 0, w, 0.038, 0.066)
    box(sky ? paint : wood, 0, plinth + height, 0, w + 0.066, 0.041, 0.058)
    for (let i = 0; i <= n; i++) {
      const u = w * (i / n - 0.5)
      box(wood, u, (plinth + height + 0.042) * 0.5, 0, 0.051, plinth + height + 0.042, 0.055)
      box(trim, u, plinth + height + 0.044, 0, 0.061, 0.035, 0.07)
      if (i < n) {
        const end = u + w / n
        if (snow || dune) {
          beam(oak, [u, plinth + 0.05, 0], [end, plinth + height - 0.029, 0], 0.03)
          beam(oak, [u, plinth + height - 0.029, 0.017], [end, plinth + 0.05, 0.017], 0.026)
        } else
          for (let k = 1; k < 5; k++)
            box(oak, u + (k * w) / (5 * n), plinth + height / 2, 0, 0.02, height, 0.024)
      }
    }
  }
  function chimney(x, z, h) {
    base(x, 0, z, 0.346, h, 0.325, Math.ceil(h / 0.157), snow ? stone : tone(sienna, 0.72))
    for (const j of [0, 0.102]) box(slate, x, h - j, z, 0.395, 0.047, 0.391)
    box(snow ? ice : stone, x, h + 0.051, z, 0.404, 0.059, 0.396)
    box(black, x, h + 0.083, z, 0.282, 0.016, 0.281)
    if (snow) {
      corners((s, t) => box(iron, x + 0.14 * s, h + 0.133, z + 0.13 * t, 0.027, 0.174, 0.026))
      box(iron, x, h + 0.226, z, 0.419, 0.038, 0.425)
      box(ice, x, h + 0.261, z, 0.416, 0.043, 0.448)
    }
  }
  function crate(x, y, z, s = 0.36) {
    box(woodDark, x, y + s / 2, z, s * 0.97, s, s * 0.97)
    cardinal(x, y, z, s, s, (w) => {
      line(5, s, (x) => box(vary(oak), x, s / 2, 0, s * 0.183, s, 0.021))
      for (const sign of sides) box(wood, 0, s / 2 + sign * s * 0.395, 0.014, s, 0.042, 0.026)
      beam(wood, [-s * 0.47, s * 0.141, 0.022], [s * 0.47, s * 0.856, 0.022], 0.034, 0.023)
    })
    line(5, s, (u) => box(vary(oak), u + x, y + s, z, s * 0.191, 0.022, s))
  }
  function vessel(x, y, z, h = 0.358, shade = roof) {
    const r = 0.404 * h
    lathe(
      shade,
      x,
      y,
      z,
      [
        [0, 0],
        [0, r * 0.43],
        [h * 0.149, r * 0.593],
        [h * 0.516, r],
        [h * 0.744, r * 0.94],
        [h * 0.84, r * 0.489],
        [h * 0.93, r * 0.351],
        [h, r * 0.508],
        [h, r * 0.321],
        [h * 0.76, r * 0.298],
        [h * 0.6, 0],
      ],
      20,
    )
    for (const t of [0.577, 0.618])
      cyl(t > 0.6 ? cream : brass, x, y + h * t, z, r * 0.998, h * 0.029, r * 0.999, 20)
    cyl(black, x, y + h * 0.837, z, r * 0.327, 0.006, r * 0.331, 20)
  }
  function awning(x, y, z, w, d) {
    place(x, y, z, 0, () => {
      const n = Math.ceil(w / 0.187),
        pt = (i, j) => [w * (i / n - 0.5), (-0.189 * d * j) / 4 - 0.069 * sin((j * PI) / 4), (d * j) / 4]
      for (let i = 0; i < n; i++) {
        const c = i % 2 ? linen : cloth
        for (let k = 0; k < 4; k++) {
          const a = pt(i, k),
            b = pt(i + 1, k),
            p = pt(i + 1, k + 1),
            q = pt(i, k + 1)
          quad(c, a, q, p, b)
          quad(c, a, b, p, q)
        }
        const a = pt(i, 4),
          b = pt(i + 1, 4)
        quad(c, a, plus(a, -0.089), plus(b, -0.089), b)
        tri(c, plus(b, -0.089), plus(a, -0.089), [(a[0] + b[0]) / 2, a[1] - 0.137, d])
        beam(brass, plus(a, -0.063), plus(b, -0.063), 0.009)
      }
      for (const s of sides) {
        const u = s * (w / 2 - 0.051)
        cyl(wood, u, -y, d - 0.055, 0.026, y - d * 0.179, 0.022, 8)
        beam(wood, [u, -0.073, 0], [u, -0.199 * d - 0.082, d - 0.049], 0.034)
      }
    })
  }
  // Fold each leaf along its midrib. The two-sided facets work both in
  // the sandbox and in external viewers that cull back-facing triangles.
  function blade(shade, x, y, z, a, w, l, h) {
    const s = sin(a),
      c = cos(a)
    const start = [x, y, z]
    const end = [x + s * l, y + h, z + c * l]
    const flank = [x + s * l * 0.5, y + h * 0.68 + w * 0.33, z + c * l * 0.5]
    for (const side of sides) {
      const edge = [flank[0] + side * c * w, flank[1] - w * 0.37, flank[2] - side * s * w]
      quad(shade, edge, end, flank, start)
      quad(shade, edge, start, flank, end)
    }
  }
  function tree(x, y, z, h) {
    place(x, y, z, 0, () => {
      const q = h * 0.031
      const trunk = dune ? 0.765 : snow ? 0.971 : 0.688
      if (dune) {
        for (let i = 0; i < 11; i++)
          cyl(
            vary(wood),
            -0.069 * sin(i * 0.17),
            (h * trunk * i) / 11,
            0,
            q * 1.47,
            (h * trunk) / 11,
            q * 1.131,
            9,
          )
        circle(11, (a, j) => {
          const s = sin(a),
            c = cos(a)
          const pt = (t, off) => [
            -0.07 + h * (s * t * 0.263 + c * off),
            h * trunk + h * (0.138 * sin(t * 3.417) + ((j % 3) - 1) * t * 0.109) - h * abs(off),
            h * (c * t * 0.263 - s * off),
          ]
          for (let k = 0; k < 12; k++) {
            const t = k / 12,
              u = (k + 1) / 12,
              A = pt(t, 0),
              B = pt(u, 0)
            beam(tone(leaf, 0.61), A, B, 0.016)
            for (const g of sides) {
              const tip = pt(u + 0.073 * (1 - t), g * (1 - t) * 0.052)
              const tint = vary(leaf, 0.352)
              tri(tint, A, B, tip)
              tri(tint, A, tip, B)
            }
          }
          if (j % 3 === 1) {
            const fruit = material('leaf', 0xbd622a)
            rod(straw, pt(0.052, 0), [-0.07 + s * 0.088, h * 0.677, c * 0.088], 0.014, 6)
            circle(5, (t) => {
              rock(
                vary(fruit, 0.361),
                -0.07 + s * 0.088 + 0.031 * sin(t),
                h * 0.703,
                c * 0.088 + 0.032 * cos(t),
                0.05,
                0.147,
                0.055,
              )
            })
          }
        })
      } else if (snow) {
        // End the trunk inside the tapered crown instead of leaving an
        // exposed pole above the last snow-covered whorl.
        cyl(wood, 0, 0, 0, q, h * 0.849, 0.013, 8)
        for (let i = 0; i < 6; i++) {
          const r = h * (0.227 - 0.029 * i)
          cyl(vary(leaf, 0.3), 0, h * (0.19 + i * 0.118), 0, r, r * 1.326, 0, 10)
          circle(8, (a) => {
            const x = sin(a + i) * r * 0.68,
              z = cos(a + i) * r * 0.68
            const t = h * (0.19 + i * 0.118) + 0.028 * rand()
            rock(tone(leaf, 0.82), x, t, z, r * 0.73, r * 0.503, r * 0.731)
            rock(ice, x, t + 0.041, z, r * 0.702, r * 0.393, r * 0.693)
          })
          cyl(ice, 0, h * (0.219 + i * 0.118), 0, r * 0.94, r * (i === 5 ? 2.31 : 1.38), 0, 10)
        }
      } else {
        const bloom = river && form === 'garden'
        const tint = bloom ? material('leaf', 0xce777b) : leaf
        const stem = [0.046, h * 0.426, 0.019]
        rod(wood, [0, 0, 0], stem, q * 1.262)
        circle(8, (a, j) => {
          const u = h * (0.126 + (j % 3) * 0.038),
            level = h * (0.533 + j * 0.044)
          const mid = [sin(a) * u * 0.527, level - 0.147, cos(a) * u * 0.546]
          const top = [sin(a) * u, level, cos(a) * u]
          rod(woodDark, stem, mid, q * 0.816, 7)
          rod(wood, mid, top, q * 0.476, 6)
          for (let k = 0; k < 6; k++) {
            const x = top[0] + u * 0.463 * cos(k),
              y = top[1] + rand() * 0.173,
              z = top[2] + u * 0.451 * sin(k)
            const size = h * (0.143 + rand() * 0.101)
            // The branch continues through the canopy. Short sprays on
            // its outer edge break up the silhouette against the sky.
            beam(wood, top, [x, y, z], 0.018)
            rock(vary(tint, 0.32), x, y, z, size * 0.78, size * 0.7, size * 0.78, k)
            circle(9, (r, i) => {
              const a = r + 0.256 * k
              blade(
                vary(tint, 0.54),
                x + size * 0.205 * sin(a),
                y + size * (0.127 + 0.089 * cos(i)),
                z + size * 0.205 * cos(a),
                a,
                size * 0.157,
                size * (0.284 + rand() * 0.236),
                size * (0.45 * rand() - 0.186),
              )
            })
            if (bloom)
              rock(material('leaf', 0xf2c7bc), x + 0.031, y + 0.047, z + 0.061, 0.128, 0.145, 0.132)
          }
        })
      }
    })
  }
  // The channel discharges horizontally. As it falls the jet accelerates
  // and narrows; the impact point sets the centre of the ripples below.
  function spill(x, y, z, level, run, r, tint = water) {
    const drop = y - level
    const point = (t) => [x, y - drop * t * t, z + run * t]
    for (let i = 0; i < 16; i++) {
      const speed = hypot(1, (2 * drop * i) / (16 * run))
      rod(tint, point(i / 16), point((i + 1) / 16), r / Math.sqrt(speed), 10, false)
    }
    for (const size of [0.061, 0.121]) hoop(tone(tint, 1.51), point(1), axleX, axleZ, size, 0.007, 24)
  }

  function fishpond() {
    base(0, 0, 0, 2.314, 0.118, 2.302, 1)
    const level = 0.173
    box(water, 0, 0.142, 0, 2.201, 0.062, 2.191)
    cardinal(0, 0, 0, 2.229, 2.226, (w) => {
      line(10, w, (u) => {
        box(vary(slate), u, 0.177, 0, 0.22, 0.151, 0.113)
        box(vary(stone), u, 0.248, 0, 0.219, 0.047, 0.153)
      })
    })
    // A split-bamboo lifting net: four bent spars stretch a hanging
    // two-way mesh from a pivoted lever over the fish run.
    const boom = [
      [0.184, 1.089, -0.277],
      [1.201, 0.608, -0.277],
    ]
    rod(oak, ...boom, 0.032, 10)
    rod(iron, [0.889, 0.758, -0.366], [0.889, 0.758, -0.183], 0.019, 8)
    for (const s of sides) {
      beam(woodDark, [0.889, 0.296, -0.279 + s * 0.194], [0.89, 0.798, -0.279 + s * 0.029], 0.047)
      beam(oak, [0.889, 0.434, -0.279 + s * 0.155], [1.108, 0.431, -0.279 + s * 0.155], 0.033)
    }
    rod(hemp, [1.164, 0.626, -0.277], [1.164, 0.474, -0.277], 0.009)
    rock(slate, 1.164, 0.439, -0.277, 0.137, 0.147, 0.136)
    place(0.184, 0, -0.277, 0.184, () => {
      const net = material('fabric', 0x94734c)
      const p = (x, z) => [x * 0.301, 0.148 + 0.071 * (x * x + z * z), z * 0.301]
      rod(hemp, [0, 1.088, 0], [0, 0.792, 0], 0.009)
      for (const s of sides) {
        const rib = (u) => [0.301 * u, 0.787 - 0.498 * u * u, 0.301 * u * s]
        for (let j = -7; j < 7; j++) rod(oak, rib(j / 7), rib((j + 1) / 7), 0.011, 6, false)
        for (let j = -5; j < 5; j++) {
          rod(hemp, p(s, j / 5), p(s, (j + 1) / 5), 0.008, 5, false)
          rod(hemp, p(j / 5, s), p((j + 1) / 5, s), 0.008, 5, false)
        }
      }
      for (let i = -5; i <= 5; i++)
        for (let j = -4; j < 4; j++) {
          rod(net, p(i / 6, j / 4), p(i / 6, (j + 1) / 4), 0.0037, 4, false)
          rod(net, p(j / 4, i / 6), p((j + 1) / 4, i / 6), 0.0037, 4, false)
        }
    })
    // A planked service walk is borne by stringers and paired piles.
    for (const x of [0.707, 1.068]) {
      box(woodDark, x, 0.269, 0.034, 0.059, 0.071, 2.193)
      for (const z of [-0.934, -0.277, 0.522, 1.032]) {
        cyl(wood, x, 0.098, z, 0.048, 0.363, 0.045, 10)
        for (const t of [0.39, 0.414]) cyl(hemp, x, t, z, 0.051, 0.017, 0.051, 10)
      }
    }
    line(16, 2.257, (u) => box(vary(oak), 0.888, 0.319, u, 0.519, 0.043, 0.135))
    place(1.068, 0.338, -0.019, PI / 2, () => rail(2.053, 0.231, 0.025))
    basket(0.882, 0.338, 0.771, 0.241, straw)
    basket(0.887, 0.338, -0.803, 0.237, leaf)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4
      rock(
        vary(stone),
        -0.721 + 0.281 * cos(a),
        0.19,
        -0.776 + 0.186 * sin(a),
        0.425,
        0.295 + 0.172 * rand(),
        0.415,
        a,
      )
    }
    tree(-0.691, 0.278, -0.711, 1.16)
    // Koi follow curved paths, with a narrow tail wrist, paired fins
    // and a broken white saddle, clear of the net and walkway.
    const koi = (x, z, angle, c) => {
      place(x, level + 0.006, z, angle, () => {
        round(c, 0, 0, 0, 0.249, 0.078, 0.096)
        round(cream, -0.031, 0.026, 0, 0.073, 0.035, 0.09)
        for (const s of sides) {
          rock(black, 0.086, 0.017, 0.029 * s, 0.017)
          blade(c, -0.088, 0, 0, -PI / 2 + s * 0.454, 0.035, 0.128, 0.011)
          blade(c, 0.045, 0.002, 0.021 * s, s > 0 ? -0.562 : -2.579, 0.024, 0.084, 0.007)
        }
      })
    }
    koi(-0.674, 0.038, 0.963, sienna)
    koi(-0.422, -0.212, 0.449, cream)
    koi(-0.358, 0.279, -0.612, straw)
    koi(0.032, 0.493, -0.207, sienna)
    koi(0.392, 0.264, 0.534, cream)
    koi(0.233, 0.809, -2.614, straw)
    for (let i = 0; i < 6; i++) {
      const a = i * 2.39,
        x = -0.668 + 0.212 * cos(a),
        z = 0.742 + 0.194 * sin(a)
      cyl(vary(leaf), x, level - 0.003, z, 0.103, 0.01, 0.113, 12)
      if (i % 2 === 0)
        circle(7, (u) => blade(material('leaf', 0xeaa29b), x, 0.179, z, u, 0.027, 0.069, 0.042))
      if (i === 2 || i === 4)
        for (let j = 0; j < 5; j++)
          blade(vary(leaf), x, 0.174, z, a + j * 1.22, 0.025, 0.145, 0.241 + 0.167 * rand())
    }
  }

  function cistern() {
    // An open-top aqueduct feeds the cistern. Wedge-shaped voussoirs
    // span the three clear openings between the four abutments.
    base(0, 0, -0.076, 2.352, 0.161, 2.307, 2)
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.697
      base(x, 0.157, -0.95, 0.222, 0.722, 0.326, 5, wall)
      box(cream, x, 0.846, -0.95, 0.264, 0.072, 0.37)
      box(blue, x, 0.794, -0.95, 0.237, 0.047, 0.352)
      box(roof, x, 1.157, -0.954, 0.204, 0.591, 0.29)
    }
    for (const x of [-0.697, 0, 0.697]) {
      for (let i = 0; i < 11; i++) {
        const p = (t, r, d) => [x + r * cos(PI * t), 0.874 + r * sin(PI * t), -0.95 + d]
        const a = i / 11 + 0.001,
          b = (i + 1) / 11 - 0.001
        const keystone = i === 5
        const profile = (z) => [
          p(a, 0.231, z),
          p(a, keystone ? 0.369 : 0.346, z),
          p(b, keystone ? 0.369 : 0.346, z),
          p(b, 0.231, z),
        ]
        const front = profile(keystone ? 0.195 : 0.165),
          back = profile(-0.165)
        // The spandrel fills the wedge up to the lintel on both sides.
        for (const side of sides) {
          const c = p(a, 0.29, side * 0.137),
            d = p(b, 0.29, side * 0.137)
          const A = [c[0], 1.205, c[2]],
            B = [d[0], 1.205, d[2]]
          if (side === 1) quad(wall, c, A, B, d)
          else quad(wall, d, B, A, c)
        }
        const tint = keystone ? blue : i % 2 ? wall : cream
        quad(tint, ...front)
        quad(tint, ...[...back].reverse())
        for (let j = 0; j < 4; j++) {
          const k = (j + 1) % 4
          quad(tint, back[j], back[k], front[k], front[j])
        }
      }
    }
    box(wall, 0, 1.268, -0.95, 2.338, 0.172, 0.319)
    box(water, 0, 1.378, -0.95, 2.328, 0.073, 0.168)
    box(roof, 0, 1.418, -1.09, 2.387, 0.163, 0.118)
    for (const s of sides) {
      box(roof, 0.687 * s, 1.418, -0.821, 1.005, 0.163, 0.128)
      box(cream, 0.681 * s, 1.514, -0.82, 1.016, 0.043, 0.148)
      box(cream, 0.699 * s, 1.489, -1.089, 1.033, 0.052, 0.139)
      for (let j = 0; j < 9; j++)
        box(
          j % 2 ? brass : cream,
          s * (0.248 + 0.108 * j),
          1.412,
          -0.751,
          0.059,
          0.059,
          0.019,
          0,
          0,
          PI / 4,
        )
      box(roof, s * 0.159, 1.404, -0.676, 0.067, 0.13, 0.419)
      box(wall, 1.157 * s, 1.405, -0.953, 0.069, 0.151, 0.273)
    }
    // A riser delivers water to the elevated channel at its left end.
    cyl(bronze, -1.176, 0.161, -0.942, 0.052, 1.468, 0.052)
    rod(bronze, [-1.176, 1.609, -0.942], [-0.89, 1.609, -0.942], 0.048, 12)
    cyl(bronze, -0.902, 1.493, -0.942, 0.046, 0.134)
    cyl(water, -0.902, 1.401, -0.942, 0.028, 0.116)
    for (const h of [0.333, 0.686, 1.176, 1.529]) cyl(brass, -1.176, h, -0.942, 0.061, 0.029)
    box(cream, 0, 1.333, -0.643, 0.399, 0.071, 0.391)
    box(water, 0, 1.392, -0.659, 0.252, 0.048, 0.427)
    // Stepped glazed lip, alternating stone wall courses and a row of
    // triangular tile inlays follow the same polygon as the waterline.
    const level = 0.624
    place(0, 0, 0.177, 0, () => {
      lathe(
        wall,
        0,
        0.157,
        0,
        [
          [0, 0.994],
          [0.072, 1.023],
          [0.106, 0.951],
          [0.431, 0.951],
          [0.485, 1.024],
          [0.552, 1.024],
          [0.552, 0.861],
          [0.416, 0.861],
        ],
        32,
      )
      for (const y of [0.291, 0.481, 0.559]) cyl(blue, 0, y, 0, 0.954, 0.036, 0.954, 32)
      cyl(water, 0, 0.589, 0, 0.881, level - 0.589, 0.881, 32)
      circle(32, (a, i) => {
        const p = (t, r, h) => [r * sin(t), h, r * cos(t)]
        const b = a + TAU / 32
        tri(
          i % 2 ? blue : sienna,
          p(a + 0.016, 0.958, 0.359),
          p(b - 0.016, 0.958, 0.359),
          p((a + b) / 2, 0.958, 0.467),
        )
        box(i % 4 ? cream : roof, 0.941 * sin(a), 0.715, 0.941 * cos(a), 0.178, 0.039, 0.163, 0, a)
      })
    })
    // Thin falling sheet. Both sides share the rolled free edges,
    // keeping the silhouette intact from behind the arcade.
    const stream = (t, k) => [
      0.024 * k * (1 - 0.234 * t),
      1.406 - (1.406 - level) * t * t,
      -0.45 + 0.441 * t + 0.012 * sin(1.84 * k) * sin(t * PI),
    ]
    for (let i = -5; i < 5; i++) {
      for (let j = 0; j < 18; j++) {
        const A = stream(j / 18, i),
          B = stream(j / 18, i + 1),
          C = stream((j + 1) / 18, i + 1),
          D = stream((j + 1) / 18, i)
        const tint = tone(water, i % 3 === 0 ? 1.23 : 0.95)
        quad(tint, A, D, C, B)
        quad(tint, B, C, D, A)
        if (i === -5 || i === 4) rod(jade, i < 0 ? A : B, i < 0 ? D : C, 0.009, 6, false)
      }
    }
    for (const size of [0.163, 0.224]) hoop(jade, [0, level, -0.018], axleX, axleZ, size, 0.009, 28)
    for (const s of sides) {
      base(s * 0.912, 0.141, 0.83, 0.394, 0.277, 0.389, 2)
      vessel(s * 0.914, 0.414, 0.832, 0.429, s > 0 ? blue : sienna)
      hoop(bronze, [s * 0.914, 0.661, 0.949], axleY, axleZ, 0.092, 0.018, 17)
    }
  }

  function hotSpring() {
    // Deep timber revetment keeps the water inside the rock edging.
    const mineral = material('water', 0x76b4b6)
    const level = 0.328
    place(0, 0, -0.113, 0, () => {
      cyl(stone, 0, 0, 0, 1.056, 0.281, 1.031, 32)
      cyl(mineral, 0, 0.273, 0, 1.024, level - 0.273, 1.024, 32)
      circle(34, (a, j) => {
        const x = 1.025 * sin(a),
          z = 1.025 * cos(a)
        const h = 0.325 + 0.17 * rand()
        rock(vary(stone, 0.363), x, 0.206, z, 0.393, h, 0.38, j)
        if (abs(x) > 0.741 || z < -0.38) rock(ice, x, 0.223 + h * 0.331, z, 0.324, 0.149, 0.324, j)
      })
    })
    // A submerged bench leads into the open side of the spring.
    for (const z of [0.691, 0.951]) {
      box(woodDark, 0, 0.389, z, 1.588, 0.071, 0.073)
      for (const x of [-0.711, 0, 0.711]) cyl(wood, x, 0, z, 0.056, 0.421, 0.05, 10)
    }
    line(14, 1.739, (x) => box(vary(oak), x, 0.444, 0.824, 0.118, 0.049, 0.427))
    for (let i = 0; i < 3; i++) {
      const h = 0.421 - 0.141 * i
      box(woodDark, 0, h * 0.5, 1.083 + 0.084 * i, 0.772, h, 0.094)
      box(vary(oak), 0, h, 1.083 + 0.084 * i, 0.812, 0.039, 0.111)
    }
    box(woodDark, 0, 0.369, 0.586, 0.837, 0.094, 0.141)
    for (const sign of sides) {
      box(iron, sign * 0.358, 0.446, 0.656, 0.034, 0.184, 0.038)
      box(iron, sign * 0.358, 0.413, 0.505, 0.034, 0.238, 0.038)
      rod(iron, [sign * 0.358, 0.533, 0.507], [sign * 0.358, 0.533, 0.656], 0.02)
    }
    // The enclosed changing booth and slatted windbreak share a post line.
    place(-0.254, 0, -0.769, 0, () => {
      base(0, 0, 0, 1.356, 0.471, 0.667)
      for (const s of sides) {
        for (const t of sides) box(woodDark, s * 0.581, 0.954, 0.231 * t, 0.083, 1.031, 0.081)
        box(wood, s * 0.581, 1.427, 0, 0.109, 0.085, 0.727)
        place(0.603 * s, 0, 0, (s * PI) / 2, () => louvre(0, 1.011, 0, 0.379, 0.671))
      }
      for (const z of [-0.241, 0.241]) box(wood, 0, 1.412, z, 1.386, 0.118, 0.106)
      line(14, 1.208, (x) => box(vary(wood), x, 0.933, -0.245, 0.081, 0.944, 0.051))
      box(oak, 0, 0.737, 0.223, 1.133, 0.542, 0.049)
      screen(0, 1.137, 0.225, 0.924, 0.393)
      box(wood, 0, 0.966, 0.283, 1.213, 0.071, 0.113)
      cover(0, 1.449, 0, 1.646, 0.884, 0.497)
      lamp(0.491, 1.389, 0.311, 0.703)
    })
    place(-0.254, 0, -1.044, PI, () => {
      louvre(0, 1.096, 0, 0.463, 0.301)
      box(wood, 0, 0.931, 0.038, 0.549, 0.041, 0.134)
      box(ice, 0, 0.959, 0.073, 0.53, 0.025, 0.062)
    })
    for (const side of sides) {
      place(0.982 * side, 0, -0.244, (side * PI) / 2, () => {
        for (const s of sides) box(woodDark, s * 0.513, 0.593, 0, 0.069, 1.186, 0.071)
        line(12, 1.011, (x) => box(vary(wood), x, 0.782, 0, 0.071, 0.711, 0.036))
        for (const h of [0.478, 0.984, 1.155]) box(oak, 0, h, 0, 1.137, 0.049, 0.078)
        box(ice, 0, 1.204, 0, 1.176, 0.067, 0.123)
      })
    }
    rock(stone, 0.728, 0.352, -0.755, 0.649, 0.707, 0.661)
    tree(0.722, 0.516, -0.71, 1.373)
    // Gravity chute delivers warm water from the mineral spring.
    box(woodDark, -0.482, 0.73, -0.319, 0.151, 0.093, 0.457)
    for (const s of sides) box(oak, -0.482 + 0.084 * s, 0.774, -0.312, 0.033, 0.126, 0.473)
    box(mineral, -0.482, 0.787, -0.297, 0.136, 0.033, 0.431)
    spill(-0.482, 0.787, -0.082, level, 0.174, 0.038, mineral)
    for (let j = 0; j < 3; j++)
      rod(
        j === 1 ? cloth : linen,
        [-0.83, 0.52, 0.708 + 0.118 * j],
        [-0.492, 0.52, 0.708 + 0.118 * j],
        0.054,
        12,
      )
    place(0.625, 0.466, 0.837, 0, () => {
      lathe(
        oak,
        0,
        0,
        0,
        [
          [0, 0],
          [0, 0.128],
          [0.197, 0.158],
          [0.202, 0.137],
          [0.144, 0.134],
          [0.142, 0],
        ],
        18,
      )
      for (const h of [0.044, 0.141]) cyl(iron, 0, h, 0, 0.132 + 0.156 * h, 0.018, 0.138 + 0.156 * h, 18)
      cyl(mineral, 0, 0.165, 0, 0.139, 0.01, 0.139, 18)
      rod(oak, [0.094, 0.168, 0.043], [-0.151, 0.312, -0.08], 0.013)
      cyl(wood, -0.139, 0.298, -0.074, 0.061, 0.044, 0.069, 12)
    })
  }

  function swordPool() {
    // A ceremonial blade is polished at the confluence of two channels.
    // The spring rises behind the guard and spills from facing dragon heads.
    terrace(0.19, 1.199)
    lathe(
      cream,
      0,
      0.176,
      0,
      [
        [0, 0.945],
        [0.083, 0.972],
        [0.198, 0.981],
        [0.237, 1.039],
        [0.294, 1.039],
        [0.296, 0.91],
        [0.183, 0.91],
      ],
      40,
    )
    cyl(water, 0, 0.333, 0, 0.935, 0.086, 0.935, 40)
    hoop(brass, [0, 0.389, 0], axleX, axleZ, 1.021, 0.017, 48)
    circle(24, (a, i) => {
      place(1.01 * sin(a), 0.171, 1.01 * cos(a), a, () => {
        // Folded lotus petals brace the lip, with a gilt centre vein.
        const A = [-0.106, 0.136, 0.001],
          B = [0.106, 0.136, 0.001],
          C = [0, 0.319, 0.076],
          D = [0, 0.021, -0.067],
          E = [0, 0.13, 0.079]
        const col = i % 2 ? roof : jade
        for (const [p, q] of [
          [A, D],
          [D, B],
          [B, C],
          [C, A],
        ]) {
          tri(col, p, q, E)
          tri(trim, q, p, [0, 0.149, -0.037])
        }
        rod(brass, E, C, 0.009, 5, false)
      })
    })
    for (const side of sides) {
      place(side * 0.671, 0, -0.484, -side * 0.899, () => {
        cyl(stone, 0, 0.166, 0, 0.219, 0.387, 0.198, 8)
        cyl(brass, 0, 0.531, 0, 0.222, 0.056, 0.221, 12)
        cyl(roof, 0, 0.581, 0, 0.161, 0.436, 0.144, 8)
        round(cream, 0, 1.092, -0.031, 0.427, 0.419, 0.415)
        for (let i = 0; i < 4; i++)
          rock(i % 2 ? brass : roof, 0, 1.268 - i * 0.05, -0.077 - i * 0.057, 0.098, 0.137, 0.154)
        for (const s of sides) {
          for (let i = 0; i < 4; i++)
            rock(
              i % 2 ? stone : cream,
              0.162 * s,
              1.083 - i * 0.041,
              0.012 - 0.059 * i,
              0.129,
              0.163,
              0.151,
            )
          rod(brass, [s * 0.069, 1.218, 0.067], [s * 0.167, 1.263, 0.004], 0.027)
          rock(bronze, s * 0.124, 1.202, 0.132, 0.147, 0.076, 0.103)
        }
        round(cream, 0, 1.086, 0.16, 0.268, 0.169, 0.329)
        round(roof, 0, 1.083, 0.286, 0.267, 0.129, 0.114)
        for (const s of sides) {
          rock(black, s * 0.061, 1.112, 0.327, 0.046, 0.031, 0.033)
          const curve = (t) => [
            s * (0.071 + 0.131 * t),
            1.071 - 0.086 * t + 0.036 * sin(PI * t * 1.7),
            0.309 + 0.076 * t,
          ]
          for (let j = 0; j < 9; j++) rod(brass, curve(j / 9), curve((j + 1) / 9), 0.009, 6, false)
        }
        round(stone, 0, 0.924, 0.149, 0.248, 0.104, 0.296)
        box(black, 0, 1.01, 0.126, 0.193, 0.099, 0.122)
        for (const s of sides) {
          rock(brass, 0.131 * s, 1.171, 0.074, 0.113, 0.084, 0.127)
          rock(iron, 0.142 * s, 1.162, 0.126, 0.05)
          rod(bronze, [0.071 * s, 1.211, -0.048], [0.121 * s, 1.421, -0.193], 0.035)
          rod(brass, [0.121 * s, 1.418, -0.193], [0.127 * s, 1.566, -0.219], 0.02)
          rock(jade, 0.089 * s, 1.113, 0.263, 0.082, 0.07, 0.079)
          cyl(cream, s * 0.083, 0.951, 0.236, 0.004, 0.089, 0.024, 6)
        }
        spill(0, 0.992, 0.171, 0.419, 0.357, 0.029)
      })
    }
    place(0, 0, 0.154, 0.183, () => {
      rock(stone, 0, 0.41, 0, 0.476, 0.424, 0.541, 0.31)
      cyl(brass, 0, 0.591, 0, 0.117, 0.047, 0.097)
      place(0, 1.859, 0, 0, () => swordBlade(-1.311, 0.105))
      box(brass, 0, 1.861, 0, 0.583, 0.069, 0.108)
      box(roof, 0, 1.857, 0, 0.157, 0.157, 0.137, 0, 0, PI / 4)
      for (const s of sides) rock(jade, 0, 1.857, s * 0.076, 0.099)

      for (const s of sides) {
        beam(brass, [s * 0.238, 1.851, 0], [s * 0.392, 1.994, 0], 0.073)
        rock(jade, s * 0.382, 1.991, 0, 0.082, 0.122, 0.119)
      }
      cyl(woodDark, 0, 1.873, 0, 0.056, 0.393, 0.053, 12)
      for (let i = 0; i < 7; i++) cyl(brass, 0, 1.918 + i * 0.049, 0, 0.058, 0.017, 0.058, 12)
      hoop(brass, [0, 2.359, 0], axleX, axleY, 0.116, 0.027, 24)
      rod(hemp, [0.024, 2.453, 0], [0.251, 2.181, 0], 0.012)
      rock(brass, 0.251, 2.185, 0, 0.059)
      cyl(cloth, 0.251, 2.043, 0, 0.053, 0.139, 0.017, 12)
    })
  }

  function pool() {
    base(0, 0, 0, 2.268, 0.183, 2.227, 2)
    box(snow ? material('water', 0x87bbc4) : water, 0, 0.183, 0, 2.11, 0.042, 2.114)
    cardinal(0, 0.19, 0, 2.241, 2.217, (w) => {
      line(10, w, (u) => box(vary(stone), u, 0.058, -0.029, w * 0.096, 0.161, 0.152))
      box(trim, 0, 0.019, 0.042, w, 0.021, 0.017)
      line(22, w, (u, j) => box(j % 2 ? cream : roof, u, 0.123, 0.052, w * 0.038, 0.043, 0.017))
    })
  }

  function gongStand(x, y, z) {
    place(x, y, z, 0, () => {
      for (const s of sides) {
        box(woodDark, 0.224 * s, 0.324, 0, 0.038, 0.648, 0.042)
        box(oak, 0.224 * s, 0.026, 0, 0.083, 0.052, 0.289)
        rod(hemp, [0.112 * s, 0.617, 0], [0.091 * s, 0.497, 0], 0.01)
      }
      box(wood, 0, 0.633, 0, 0.596, 0.061, 0.061)
      rod(bronze, [0, 0.34, -0.019], [0, 0.34, 0.019], 0.193, 32)
      hoop(brass, [0, 0.34, 0.016], axleX, axleY, 0.18, 0.015, 32)
      round(brass, 0, 0.34, 0.022, 0.136, 0.136, 0.092)
    })
  }

  // A fairground stage, with a raised timber apron for the performers.
  // The lantern lines run down the aisles so the centre stays unobstructed.
  function fairground() {
    base(0, 0, 0, 2.377, 0.142, 2.395, 1)
    for (let j = 0; j < 8; j++)
      line(j % 2 ? 9 : 8, 2.331, (x) =>
        box(
          vary(stone, 0.24),
          x,
          0.15,
          -0.128 + j * 0.173,
          2.331 / (j % 2 ? 9 : 8) - 0.006,
          0.024,
          0.167,
        ),
      )
    base(0, 0.138, -0.671, 2.074, 0.341, 0.974, 2)
    line(18, 2.152, (x) => box(vary(oak), x, 0.492, -0.66, 0.116, 0.048, 1.053))
    box(paint, 0, 0.457, -0.154, 2.162, 0.059, 0.063)
    stairs(0, -0.135, 0.513, 0.532, 4)
    for (const s of sides) {
      place(s * 0.995, 0.509, -0.663, (s * PI) / 2, () => rail(0.937, 0.214, 0.065))
      for (const z of [-1.045, -0.264]) {
        const x = 0.939 * s
        cyl(cream, x, 0.506, z, 0.082, 0.089, 0.061)
        cyl(paint, x, 0.583, z, 0.051, 0.854, 0.045, 16)
        cyl(brass, x, 0.627, z, 0.052, 0.032, 0.052, 16)
        bracket(x, 1.309, z, z < -0.5 ? PI : 0)
      }
      box(wood, s * 0.94, 1.421, -0.655, 0.096, 0.067, 0.955)
    }
    box(paint, 0, 1.4, -0.266, 2.121, 0.112, 0.115)
    box(brass, 0, 1.408, -0.205, 2.098, 0.031, 0.019)
    box(woodDark, 0, 1.397, -1.05, 2.014, 0.131, 0.118)
    cover(0, 1.435, -0.606, 2.362, 1.217, 0.452, true)
    // Drapes leave a centre entrance. Folded pleats share their edges.
    for (const s of sides) {
      const point = (i, t) => [
        s * (0.128 + 0.041 * i + 0.073 * sin(PI * t)),
        1.371 - 0.835 * t,
        -1.067 + 0.046 * cos(PI * i),
      ]
      for (let j = 0; j < 6; j++)
        for (let i = 0; i < 16; i++) {
          const a = point(i, j / 6),
            b = point(i + 1, j / 6),
            c = point(i + 1, (j + 1) / 6),
            d = point(i, (j + 1) / 6)
          const color = j === 5 || i === 0 ? linen : cloth
          quad(color, a, b, c, d)
          quad(color, d, c, b, a)
        }
      rod(wood, [s * 0.094, 1.363, -1.06], [s * 0.939, 1.363, -1.06], 0.017)
      cyl(stone, s * 1.077, 0.161, 0.993, 0.089, 0.155, 0.062)
      cyl(wood, s * 1.077, 0.305, 0.993, 0.026, 0.815, 0.021)
      rock(brass, s * 1.077, 1.124, 0.993, 0.067, 0.104, 0.067)
      const cord = (t) => [
        s * (0.939 + 0.138 * t),
        1.382 - 0.294 * t - 0.119 * sin(t * PI),
        -0.238 + 1.231 * t,
      ]
      for (let i = 0; i < 12; i++) rod(hemp, cord(i / 12), cord((i + 1) / 12), 0.009, 5, false)
      for (const j of [2, 6, 10]) lamp(...cord(j / 12), 0.805)
      for (let i = 0; i < 2; i++)
        place(s * 0.724, 0.159, 0.393 + 0.373 * i, 0, () => bench(0.636, 0.155, 0.184))
    }
    // A suspended bronze gong, and a double-skinned barrel drum.
    gongStand(-0.592, 0.514, -0.492)
    cyl(cloth, 0, 0.514, -0.584, 0.289, 0.012, 0.289, 28)
    hoop(linen, [0, 0.526, -0.584], axleX, axleZ, 0.246, 0.008, 32)
    circle(8, (a) =>
      box(brass, 0.166 * sin(a), 0.526, -0.584 + 0.166 * cos(a), 0.056, 0.006, 0.056, 0, a + 0.785),
    )
    place(0.592, 0.515, -0.491, 0, () => {
      corners((s, t) => beam(woodDark, [s * 0.138, 0, t * 0.139], [s * 0.096, 0.255, t * 0.093], 0.042))
      lathe(
        paint,
        0,
        0.197,
        0,
        [
          [0, 0],
          [0, 0.156],
          [0.122, 0.193],
          [0.244, 0.155],
          [0.244, 0],
        ],
        20,
      )
      for (const y of [0.203, 0.43]) cyl(brass, 0, y, 0, 0.165, 0.023, 0.165, 20)
      cyl(cream, 0, 0.449, 0, 0.152, 0.012, 0.152, 20)
      circle(14, (a) =>
        rod(
          oak,
          [sin(a) * 0.158, 0.213, cos(a) * 0.158],
          [sin(a) * 0.19, 0.319, cos(a) * 0.19],
          0.008,
          5,
        ),
      )
      for (const s of sides) rod(wood, [-0.129, 0.469, s * 0.057], [0.125, 0.469, s * 0.013], 0.009)
    })
    const wire = (t) => [t * 0.947, 1.373 - 0.105 * cos((t * PI) / 2), -0.257]
    for (let i = -6; i < 6; i++) rod(hemp, wire(i / 6), wire((i + 1) / 6), 0.009, 5, false)
    for (let i = -2; i <= 2; i++) lamp(...wire(i * 0.327), 0.751)
  }

  function auction() {
    // A stepped horseshoe in cut stone. The two radial openings serve
    // as the public aisle and the loading lane behind the scales.
    terrace(0.158, 1.213, 2)
    const sector = (a, b, r, R, y, h, shade) => {
      const p = (t, u, H) => [u * sin(t), H, u * cos(t)]
      const A = p(a, r, y),
        B = p(a, R, y),
        C = p(b, R, y),
        D = p(b, r, y)
      const E = plus(A, h),
        F = plus(B, h),
        G = plus(C, h),
        H = plus(D, h)
      quad(shade, E, F, G, H)
      quad(shade, A, B, F, E)
      quad(shade, B, C, G, F)
      quad(shade, C, D, H, G)
      quad(shade, D, A, E, H)
      quad(shade, D, C, B, A)
    }
    for (let side = 0; side < 2; side++) {
      for (let j = 0; j < 3; j++) {
        const r = 0.57 + j * 0.196,
          H = 0.141 + (j + 1) * 0.171,
          n = 9 + j
        for (let i = 0; i < n; i++) {
          const p = (t) => side * PI + 0.685 + ((PI - 1.37) * t) / n
          sector(p(i) + 0.002, p(i + 1) - 0.002, r, r + 0.192, 0.061, H - 0.061, vary(wall))
          sector(p(i), p(i + 1), r - 0.016, r + 0.199, H, 0.029, cream)
          if (j === 2)
            sector(
              p(i) + 0.048,
              p(i + 1) - 0.022,
              r - 0.003,
              r + 0.176,
              H + 0.029,
              0.039,
              i % 2 ? cloth : linen,
            )
        }
      }
    }
    rug(0, 0.155, 0.831, 0.638, 0.373)
    // A low stone step bridges the gap between the stage and the market.
    stairs(0, 1.035, 0.158, 0.631, 2)
    for (const s of sides) {
      vessel(0.568 * s, 0.152, 0.753, 0.296, s > 0 ? blue : sienna)
    }
    circle(24, (a, j) =>
      sector(a + 0.006, a + TAU / 24 - 0.006, 0.431, 0.54, 0.155, 0.019, j % 2 ? blue : cream),
    )
    cyl(mortar, 0, 0.157, 0, 0.418, 0.092, 0.417, 32)
    cyl(blue, 0, 0.247, 0, 0.431, 0.031, 0.431, 32)
    cyl(cream, 0, 0.276, 0, 0.408, 0.021, 0.408, 32)
    // A brass balance has a pivot, two equal arms and three-point slings.
    cyl(woodDark, 0, 0.291, -0.096, 0.141, 0.276, 0.106)
    box(oak, 0, 0.58, -0.096, 0.586, 0.059, 0.341)
    cyl(bronze, 0, 0.601, -0.096, 0.06, 0.062, 0.032)
    cyl(brass, 0, 0.655, -0.096, 0.019, 0.404, 0.014)
    rod(iron, [0, 1.016, -0.124], [0, 1.016, -0.036], 0.032, 12)
    beam(brass, [-0.327, 1.014, -0.052], [0.327, 1.014, -0.052], 0.022)
    for (const s of sides) {
      const x = s * 0.251
      circle(3, (a) =>
        rod(hemp, [x, 1.014, -0.052], [x + 0.099 * sin(a), 0.769, -0.052 + 0.099 * cos(a)], 0.005, 5),
      )
      lathe(
        brass,
        x,
        0.718,
        -0.052,
        [
          [0, 0],
          [0.018, 0.07],
          [0.052, 0.112],
          [0.058, 0.106],
          [0.025, 0.065],
          [0.011, 0],
        ],
        16,
      )
      if (s === 1) cyl(iron, x, 0.733, -0.052, 0.051, 0.063, 0.037)
      else rock(jade, x, 0.76, -0.052, 0.128, 0.092, 0.097)
      crate(0.282 * s, 0.151, -0.748, 0.319)
    }
    vessel(-0.284, 0.48, -0.75, 0.364, blue)
    basket(0.285, 0.48, -0.753, 0.285, straw)
    // The saddle canopy dips between four corner rings under tension.
    // Its striped gores meet the edge ropes, not a rigid roof block.
    const selvage = material('fabric', 0x216f72)
    const sail = (i, j) => {
      const u = i / 12,
        v = j / 8
      return [
        (2 * u - 1) * (1.176 - 0.061 * sin(PI * v)),
        1.38 +
          0.312 * (1 - v) +
          0.233 * (2 * u - 1) * (2 * v - 1) -
          0.117 * sin(PI * u) -
          0.072 * sin(PI * v),
        -0.951 + 1.222 * v,
      ]
    }
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 8; j++) {
        const A = sail(i, j),
          B = sail(i + 1, j),
          C = sail(i + 1, j + 1),
          D = sail(i, j + 1)
        const shade = j === 0 || j === 7 ? selvage : i % 4 < 2 ? cloth : linen
        quad(shade, A, D, C, B)
        quad(shade, B, C, D, A)
        if (!j) rod(hemp, A, B, 0.013, 5, false)
        if (j === 7) rod(brass, D, C, 0.014, 5, false)
        if (!i || i === 11) rod(hemp, i ? B : A, i ? C : D, 0.013, 5, false)
      }
    for (const i of [0, 12])
      for (const j of [0, 8]) {
        const [x, y, z] = sail(i, j)
        box(stone, x, 0.091, z, 0.148, 0.182, 0.151)
        cyl(woodDark, x, 0.168, z, 0.038, y - 0.091, 0.022, 10)
        cyl(bronze, x, y - 0.043, z, 0.048, 0.076, 0.048, 10)
        rock(brass, x, y + 0.081, z, 0.083, 0.131, 0.083)
      }
    for (const i of [0, 12]) {
      const [x, y, z] = sail(i, 0)
      beam(wood, [x, 0.146, z], [x * 0.695, 0.124, -0.771], 0.089)
      beam(oak, [x, 0.846, z], [x * 0.696, 0.115, -0.773], 0.045)
      box(stone, x * 0.684, 0.063, -0.793, 0.187, 0.126, 0.179)
    }
    for (const i of [2, 10]) lamp(...sail(i, 8), 0.765)
  }

  // Rounded rink boards follow one continuous outline. The only break
  // coincides with the steps. Painted lines lie directly over the ice.
  function iceRink() {
    const glaze = material('glass', 0x95c4d1),
      red = material('paint', 0xa43128)
    const deck = 0.203,
      center = 0.127
    place(0, 0, center, 0, () => {
      const rink = (a, b, open = false) => {
        const p = [a[0], deck, a[1]],
          q = [b[0], deck, b[1]]
        tri(glaze, [0, deck, 0], p, q)
        quad(slate, plus(p, -deck), plus(q, -deck), q, p)
        if (open) return
        const len = hypot(a[0] - b[0], a[1] - b[1])
        place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(a[1] - b[1], b[0] - a[0]), () => {
          box(vary(cream), 0, 0.289, 0, len + 0.002, 0.243, 0.044)
          box(wood, 0, 0.231, 0.023, len, 0.367, 0.042)
          box(iron, 0, 0.292, 0.048, 0.023, 0.31, 0.031)
          box(paint, 0, 0.417, 0.012, len + 0.006, 0.032, 0.091)
          box(brass, 0, 0.219, -0.023, len, 0.046, 0.012)
        })
      }
      // Counter-clockwise in x/z as seen from above.
      for (const s of sides) {
        for (let i = -4; i < 4; i++)
          rink(
            [s * i * 0.203, s * 0.757],
            [s * (i + 1) * 0.203, s * 0.757],
            s === 1 && (i === 0 || i === -1),
          )
        for (let i = -2; i < 2; i++) rink([s * 1.183, -s * 0.193 * i], [s * 1.183, -s * 0.193 * (i + 1)])
        for (const k of sides) {
          const p = (a) => [s * (0.812 + 0.371 * sin(a)), s * k * (0.386 + 0.371 * cos(a))]
          for (let j = 0; j < 6; j++)
            rink(p(((k === 1 ? j : j + 1) * PI) / 12), p(((k === 1 ? j + 1 : j) * PI) / 12))
        }
      }
      box(red, 0, 0.204, 0, 0.022, 0.004, 1.447)
      cyl(blue, 0, 0.206, 0, 0.048, 0.004, 0.048, 20)
      hoop(blue, [0, 0.208, 0], axleX, axleZ, 0.249, 0.009, 40)
      for (const s of sides) {
        box(blue, 0.359 * s, 0.204, 0, 0.019, 0.004, 1.46)
        box(red, 0.829 * s, 0.204, 0, 0.012, 0.004, 1.446)
        for (const t of sides) {
          const x = s * 0.612,
            z = t * 0.382
          cyl(red, x, 0.203, z, 0.024, 0.005, 0.024, 16)
          hoop(red, [x, 0.206, z], axleX, axleZ, 0.139, 0.007, 24)
        }
        place(s * 0.829, deck, 0, (s * PI) / 2, () => {
          const net = material('fabric', 0xe7f1ec)
          for (const t of sides) {
            rod(red, [t * 0.193, 0, 0], [t * 0.193, 0.231, 0], 0.017)
            rod(iron, [t * 0.193, 0, 0.14], [t * 0.193, 0.231, 0], 0.012)
            rod(iron, [t * 0.193, 0.009, 0], [t * 0.193, 0.009, 0.14], 0.013)
          }
          rod(red, [-0.193, 0.231, 0], [0.193, 0.231, 0], 0.016)
          rod(iron, [-0.193, 0.009, 0.14], [0.193, 0.009, 0.14], 0.012)
          line(12, 0.386, (u) => rod(net, [u, 0.009, 0.14], [u, 0.231, 0], 0.004, 5, false))
          line(7, 1, (u) =>
            rod(
              net,
              [-0.193, 0.12 + 0.222 * u, 0.07 - 0.14 * u],
              [0.193, 0.12 + 0.222 * u, 0.07 - 0.14 * u],
              0.004,
              5,
              false,
            ),
          )
        })
      }
      cyl(black, 0.149, deck, 0.038, 0.047, 0.03, 0.047, 16)
    })
    stairs(0, 0.886, deck, 0.392)
    // Braced timber bleachers and a manual score rack behind the boards.
    for (const s of sides) {
      for (let j = 0; j < 3; j++) {
        const z = -0.762 - 0.184 * j,
          y = 0.221 + 0.172 * j
        box(woodDark, 0.587 * s, y / 2, z, 1.036, y, 0.172)
        for (const k of sides) box(vary(oak), 0.587 * s, y + 0.015, z + 0.042 * k, 1.071, 0.037, 0.077)
      }
      box(wood, s * 0.575, 0.827, -1.127, 0.069, 1.643, 0.078)
      beam(iron, [s * 0.578, 0.743, -1.122], [s * 1.025, 0.438, -0.785], 0.047)
      lamp(0.473 * s, 1.609, -0.942, 0.694)
      for (const t of sides) {
        const x = s * (0.532 + t * 0.081)
        beam(wood, [x, 0.271, 0.967], [x + 0.17 * s, 1.03, 0.871], 0.029)
        beam(iron, [x, 0.271, 0.967], [x - 0.118 * s, 0.258, 0.967], 0.031)
        box(oak, x, 0.214, 0.966, 0.051, 0.119, 0.055)
        beam(iron, [x, 0.189, 0.966], [x, 0.158, 0.906], 0.031)
      }
    }
    for (const s of sides) {
      box(woodDark, s * 0.615, 0.676, -1.171, 1.113, 0.066, 0.083)
      box(ice, s * 0.615, 0.719, -1.171, 1.127, 0.044, 0.086)
      for (const t of sides) box(oak, s * 0.615 + t * 0.476, 0.44, -1.176, 0.057, 0.403, 0.077)
    }
    box(woodDark, 0, 1.272, -1.123, 1.231, 0.604, 0.073)
    box(iron, 0, 1.598, -1.071, 1.452, 0.068, 0.318)
    box(ice, 0, 1.657, -1.064, 1.471, 0.059, 0.336)
    for (const s of sides) {
      box(wood, 0, 1.269 + s * 0.248, -1.049, 1.076, 0.041, 0.061)
      rod(brass, [-0.528, 1.271 + s * 0.104, -1.019], [0.528, 1.271 + s * 0.104, -1.019], 0.009)
      for (let i = 0; i < 7; i++)
        round(
          s > 0 ? red : ice,
          -0.406 + 0.097 * i + (i > (s > 0 ? 2 : 3) ? 0.231 : 0),
          1.271 + s * 0.104,
          -1.019,
          0.079,
          0.114,
          0.084,
        )
    }
    for (const i of [-1, 0, 1]) box(iron, 0.511 * i, 1.275, -1.026, 0.037, 0.516, 0.046)
    for (const s of sides) beam(iron, [0, 1.522, -1.178], [s * 0.577, 1.021, -1.178], 0.048)
    box(wood, 0, 1.527, -1.164, 1.117, 0.045, 0.067)
  }

  // A lozenge section has a distinct cutting edge and a raised spine.
  // The same forged profile is used for the weapons at the polishing pool.
  function swordBlade(length, width) {
    const steel = material('metal', 0xacc8ca)
    const ring = (h, r) => {
      const w = width * r,
        d = w * 0.38 * Math.sign(length)
      return [
        [w, h, 0],
        [0.14 * w, h, -d],
        [-0.14 * w, h, -d],
        [-w, h, 0],
        [-0.14 * w, h, d],
        [0.14 * w, h, d],
      ]
    }
    const edge = ring(0, 0.86),
      belly = ring(length * 0.157, 1),
      end = ring(length * 0.811, 0.734)
    for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6,
        c = j % 3 === 1 ? jade : j % 3 === 2 ? steel : cream
      quad(c, edge[j], edge[k], belly[k], belly[j])
      quad(c, belly[j], belly[k], end[k], end[j])
      tri(c, end[j], end[k], [0, length, 0])
    }
  }
  function dojo() {
    const edging = material('fabric', spec.roof[v])
    gongStand(0, 0.425, -0.923)
    // Concentric stone courses carry the eight-sided sparring floor.
    // The inlay is flush: the two halves meet along two true semicircles.
    place(0, 0, 0, PI / 8, () => {
      for (const [y, h, r, c] of [
        [0, 0.129, 1.255, stone],
        [0.126, 0.046, 1.265, brass],
        [0.17, 0.175, 1.219, wall],
        [0.34, 0.067, 1.266, stone],
        [0.405, 0.024, 1.245, cream],
      ])
        cyl(c, 0, y, 0, r, h, r, 8)
    })
    const r = 0.397,
      y = 0.4315
    lathe(
      bronze,
      0,
      0.423,
      0,
      [
        [0, 0],
        [0, r + 0.023],
        [0.0085, r + 0.023],
        [0.0085, r],
      ],
      48,
    )
    for (const sign of sides) {
      const c = sign > 0 ? jade : slate
      const arc = (u) => [sign * r * sin(u), y, sign * r * cos(u)]
      for (let j = 0; j < 24; j++) {
        // The outer semicircle and the smaller half-radius lobe
        // share a tangent at the pole and meet at the same height.
        const p = (i, outer) => {
          const a = (i * PI) / 24
          return outer ? arc(a) : [sign * r * 0.5 * sin(a), y, sign * r * 0.5 * (1 + cos(a))]
        }
        const A = p(j, true),
          B = p(j + 1, true),
          C = p(j + 1, false),
          D = p(j, false)
        // The first inner point is the exact midpoint of the first
        // outer edge. Both arcs share it, so the first strip has no area.
        if (j) {
          tri(c, A, B, C)
          tri(c, A, C, D)
        }
        tri(sign > 0 ? slate : jade, [0, y, sign * 0.5 * r], D, C)
      }
      cyl(sign > 0 ? jade : slate, 0, y - 0.003, sign * r * 0.5, 0.059, 0.01, 0.059, 20)
    }
    hoop(brass, [0, 0.433, 0], axleX, axleZ, 0.424, 0.011, 48)
    for (const r of [0.504, 0.771]) hoop(roof, [0, 0.429, 0], axleX, axleZ, r, 0.009, 48)
    circle(8, (a, i) =>
      place(0, 0, 0, a, () => {
        const trigrams = [7, 3, 5, 1, 0, 4, 2, 6]
        for (let k = 0; k < 3; k++) {
          const z = 0.567 + 0.071 * k
          if (trigrams[i] & (1 << k)) box(paint, 0, 0.435, z, 0.241, 0.016, 0.034)
          else for (const side of sides) box(bronze, 0.073 * side, 0.435, z, 0.095, 0.016, 0.034)
        }
        box(brass, 0, 0.437, 0.816, 0.058, 0.018, 0.058, 0, PI / 4)
      }),
    )
    for (const s of sides) {
      place(s * 0.924, 0.427, -0.264, -s * 0.292, () => {
        for (const t of sides) {
          box(woodDark, 0, 0.039, t * 0.329, 0.277, 0.078, 0.127)
          box(paint, 0, 0.311, t * 0.329, 0.061, 0.609, 0.071)
          rock(brass, 0, 0.634, t * 0.329, 0.081, 0.107, 0.081)
        }
        for (const h of [0.112, 0.498]) box(wood, 0, h, 0, 0.077, 0.057, 0.739)
        line(5, 0.528, (z, j) => {
          const H = 0.831 + 0.145 * (j % 3)
          rod(oak, [0, 0.074, z], [0, H, z], 0.017)
          cyl(brass, 0, H - 0.088, z, 0.029, 0.108, 0.025, 9)
          if (j % 2 === 0) {
            place(0, H, z, 0.49, () => swordBlade(0.248, 0.044))
            cyl(cloth, 0, H - 0.136, z, 0.04, 0.079, 0.024, 9)
            for (const t of sides)
              rod(cloth, [0, H - 0.072, z], [t * 0.067, H - 0.192, z + 0.013], 0.009)
          } else {
            box(brass, 0, H, z, 0.059, 0.032, 0.167)
            place(0, H, z, PI / 2, () => swordBlade(0.358, 0.039))
            for (let i = 0; i < 3; i++) cyl(brass, 0, H - 0.175 - 0.039 * i, z, 0.021, 0.012, 0.021)
          }
        })
      })
      const x = 0.487 * s
      cyl(stone, x, 0.419, -0.944, 0.143, 0.151, 0.089, 8)
      cyl(woodDark, x, 0.551, -0.944, 0.034, 1.498, 0.026)
      cyl(brass, x, 2.027, -0.944, 0.052, 0.171, 0.001)
      beam(wood, [x, 1.976, -0.952], [x, 1.976, -0.803], 0.039)
      rod(bronze, [x - 0.225, 1.976, -0.812], [x + 0.225, 1.976, -0.812], 0.021)
      const p = (k, j) => [
        x + 0.184 * k,
        1.977 - 0.091 * j - 0.092 * abs(k) * (j / 10),
        -0.812 + 0.061 * sin(0.73 * j + 1.724 * k) * min(1, j / 3),
      ]
      for (let k = -3; k < 3; k++)
        for (let j = 0; j < 10; j++) {
          const A = p(k / 3, j),
            B = p((k + 1) / 3, j),
            C = p((k + 1) / 3, j + 1),
            D = p(k / 3, j + 1)
          const color = j === 9 ? brass : k === -3 || k === 2 ? edging : cloth
          quad(color, A, D, C, B)
          quad(color, A, B, C, D)
        }
      place(s * 0.713, 0, 0.762, 0, () => {
        cyl(cream, 0, 0.427, 0, 0.115, 0.152, 0.082, 8)
        cyl(woodDark, 0, 0.566, 0, 0.052, 0.331, 0.049, 8)
        cyl(bronze, 0, 0.872, 0, 0.129, 0.059, 0.121, 8)
        cyl(lit, 0, 0.921, 0, 0.098, 0.192, 0.098, 8)
        for (const t of sides)
          for (const k of sides) box(wood, t * 0.073, 1.016, 0.073 * k, 0.018, 0.206, 0.017)
        cyl(roof, 0, 1.11, 0, 0.179, 0.111, 0.021, 8)
        rock(brass, 0, 1.227, 0, 0.062)
      })
    }
    stairs(0, 1.031, 0.425, 0.568, 2)
  }

  // Two cheek plates carry the spokes. The axle extends beyond them to
  // bearings on the trestles, clear of the blades and their fasteners.
  function millWheel(x, y, z, r) {
    place(x, y, z, 0, () => {
      const m = sky ? brass : iron
      const point = (a, t, d) => [r * t * cos(a), r * t * sin(a), d]
      const half = snow ? 0.071 : 0.123
      // Four anchor bolts and the bearing caps are fixed.
      for (const front of sides) {
        const d = front * 0.261
        for (const side of sides) {
          const foot = [side * 0.486, 0.149 - y, d]
          beam(woodDark, foot, [0, 0, d], 0.069)
          box(iron, foot[0], foot[1] + 0.041, d, 0.124, 0.073, 0.123)
        }
        box(wood, 0, -0.058, d, 0.327, 0.124, 0.118)
        rod(m, [0, 0, d - 0.053], [0, 0, d + 0.053], 0.091, 18)
        for (const side of sides) rod(m, [0.118 * side, -0.129, d], [0.118 * side, 0.038, d], 0.015)
      }
      rod(woodDark, [0, 0, -0.545], [0, 0, 0.335], 0.064, 16)
      spin([0, 0, 0], axleZ, snow ? -18 : sky ? 6 : 3, () => {
        for (const s of sides) {
          const d = s * half
          hoop(wood, [0, 0, d], axleX, axleY, r * 0.844, 0.034, 32)
          hoop(m, [0, 0, d + s * 0.027], axleX, axleY, r * 0.854, 0.016, 32)
          circle(8, (a) => {
            beam(oak, point(a, 0.061, d), point(a, 0.884, d), 0.059, 0.043)
            beam(wood, point(a, 0.431, d), point(a + 0.362, 0.855, d), 0.034, 0.028)
            rod(m, point(a, 0.842, d + s * 0.012), point(a, 0.842, d + s * 0.056), 0.017, 7)
          })
        }
        rod(oak, [0, 0, -half - 0.04], [0, 0, half + 0.04], 0.104, 20)
        for (const s of sides) {
          rod(m, [0, 0, s * (half + 0.03)], [0, 0, s * (half + 0.053)], 0.118, 20)
          circle(8, (a) =>
            rod(
              brass,
              point(a, 0.119, s * (half + 0.05)),
              point(a, 0.119, s * (half + 0.061)),
              0.012,
              6,
            ),
          )
        }
        if (snow) {
          // A thin toothed annulus around the drive wheel. The radial
          // clearance is based on the actual tooth tips.
          const n = 44
          circle(n, (a, i) => {
            const b = a + TAU / n
            for (const s of sides) {
              const d = 0.032 * s
              const A = point(a, 0.79, d),
                B = point(b, 0.79, d),
                C = point(b, 0.935, d),
                D = point(a, 0.935, d)
              const tip = point(b - 0.017, 1, d)
              if (s > 0) {
                quad(iron, A, D, C, B)
                tri(slate, D, tip, C)
              } else {
                quad(iron, B, C, D, A)
                tri(slate, C, tip, D)
              }
            }
            quad(
              iron,
              point(a, 0.79, 0.032),
              point(b, 0.79, 0.032),
              point(b, 0.79, -0.032),
              point(a, 0.79, -0.032),
            )
            const tooth = [point(a, 0.935, 0), point(b - 0.017, 1, 0), point(b, 0.935, 0)]
            for (let j = 0; j < 2; j++) {
              const depth = (p, s) => [p[0], p[1], 0.032 * s]
              const u = tooth[j],
                v = tooth[j + 1]
              quad(j ? iron : slate, depth(u, -1), depth(v, -1), depth(v, 1), depth(u, 1))
            }
            if (i % 2 === 0) box(wood, ...point(a, 0.819, 0), 0.062, 0.021, 0.149, 0, 0, a)
          })
        } else {
          circle(24, (a) => {
            // Paired planks form a shallow scoop at each rim position.
            box(vary(oak), ...point(a, 0.908, 0), 0.135, 0.037, 0.362, 0, 0, a + 0.167)
            box(wood, ...point(a + 0.051, 0.972, 0), 0.024, 0.089, 0.337, 0, 0, a - 0.122)
            for (const s of sides)
              box(m, ...point(a, 0.883, 0.162 * s), 0.113, 0.043, 0.023, 0, 0, a + 0.167)
          })
          if (sky) {
            hoop(brass, [0, 0, 0.163], axleX, axleY, 0.743, 0.012, 48)
            circle(8, (a) => rock(jade, ...point(a, 0.887, 0.174), 0.072))
          }
        }
      })
    })
  }
  // A grooved sheave turns inside a fixed bearing. The cable, when present,
  // runs along the groove and remains independent of the two flanges.
  function sheave(x, y, z, r, rpm, cable = false) {
    place(x, y, z, 0, () => {
      const pt = (a, t, d) => [t * r * cos(a), t * r * sin(a), d]
      spin([0, 0, 0], axleZ, rpm, () => {
        rod(bronze, [0, 0, -0.071], [0, 0, 0.095], r * 0.244, 16)
        rod(iron, [0, 0, 0.092], [0, 0, 0.119], r * 0.139, 8)
        for (const s of sides) {
          hoop(iron, [0, 0, 0.032 * s], axleX, axleY, r * 0.959, r * 0.058, 36)
          circle(8, (a) => {
            beam(oak, pt(a, 0.158, 0.031 * s), pt(a, 0.948, 0.031 * s), r * 0.104, 0.026)
            rod(brass, pt(a, 0.936, 0.029 * s), pt(a, 0.936, 0.052 * s), 0.011, 7)
          })
        }
        hoop(woodDark, [0, 0, 0], axleX, axleY, r * 0.867, 0.029, 36)
        if (!cable)
          circle(24, (a) => box(iron, ...pt(a, 0.978, 0), r * 0.132, r * 0.094, 0.094, 0, 0, a))
      })
      if (cable) {
        const radius = 0.867 * r + 0.042
        const p = (t) => [radius * cos(t), radius * sin(t), 0]
        for (let j = 0; j < 24; j++) rod(iron, p((PI * j) / 24), p((PI * (j + 1)) / 24), 0.011, 7, false)
        for (const side of sides) rod(iron, [side * radius, 0, 0], [side * radius, -2.4, 0], 0.011, 7)
      }
    })
  }
  function furnace(x, y, z, w, h) {
    const r = w / 2
    const ry = (t) => r * (1.025 - 0.17 * t - (0.575 * max(0, t - 0.479)) / 0.52)
    const bricks = 10
    const refractory = Array.from({ length: bricks + 1 }, (_, j) => [
      (h * j) / bricks,
      ry(j / bricks) * 0.951,
    ])
    lathe(mortar, x, y, z, [...refractory, [h, 0.222 * r], [h * 0.42, 0.18 * r]], 32)
    for (let j = 0; j < bricks; j++) {
      const t = j / bricks,
        s = (j + 1) / bricks
      const n = j < 6 ? 24 : 17
      circle(n, (a, i) => {
        const b = a + TAU / n
        if (j < 4 && (i === 0 || i === n - 1)) return
        const u = (((j % 2) * PI) / n) * 0.731
        const p = (a, t) => [x + sin(a + u) * ry(t), y + h * t, z + cos(a + u) * ry(t)]
        const palette = snow ? stone : sky ? bronze : dune ? wall : sienna
        const A = p(a + 0.006, t),
          B = p(b - 0.006, t),
          C = p(b - 0.006, s - 0.007),
          D = p(a + 0.006, s - 0.007)
        quad(vary(palette, 0.31), A, B, C, D)
        const inset = ([u, v, w]) => [mix(x, u, 0.938), v, mix(z, w, 0.938)]
        quad(tone(palette, 0.75), D, C, inset(C), inset(D))
      })
    }
    for (const t of [0.062, 0.465])
      cyl(iron, x, y + h * t, z, r * (1.036 - 0.17 * t), 0.059, r * (1.036 - 0.17 * t), 24)
    cyl(roof, x, y + h - 0.14, z, 0.402 * r, 0.153, 0.407 * r, 16)
    cyl(black, x, y + h + 0.008, z, 0.288 * r, 0.016, 0.288 * r, 16)
    box(iron, x, y + h * 0.241, z + r, 0.414, h * 0.355, 0.116)
    box(fire, x, y + h * 0.237, z + r + 0.069, 0.35, h * 0.296, 0.029)
    line(6, 0.31, (u) => box(iron, u + x, y + h * 0.243, z + r + 0.087, 0.021, h * 0.363, 0.022))
  }

  // Equipment under the rear eaves is assembled in a common service bay.
  // All dimensions refer to the top of the plinth, facing away from the court.
  function bench(span, depth, height) {
    corners((i, j) => {
      const x = i * (span * 0.5 - 0.049),
        z = j * (depth * 0.5 - 0.036)
      box(wood, x, height * 0.48, z, 0.041, height * 0.96, 0.038)
      beam(oak, [x, height * 0.434, z], [x * 0.723, height - 0.027, z], 0.026)
    })
    for (const i of sides) box(woodDark, 0, 0.093, i * (depth * 0.5 - 0.036), span - 0.049, 0.041, 0.033)
    line(4, depth, (z) => box(vary(oak), 0, height - 0.021, z, span, 0.042, depth / 4 - 0.005))
  }
  function workshop() {
    place(0, 0.131, -0.789, PI, () => {
      if (snow) {
        // Three sorting sieves and a spare shovel behind the sluice.
        box(wood, 0, 0.655, 0.128, 1.674, 0.06, 0.047)
        for (const j of [-1, 0, 1]) {
          const x = j * 0.399
          rod(iron, [x, 0.643, 0.129], [x, 0.643, 0.221], 0.02)
          const pos = [x, 0.449, 0.211]
          hoop(wood, pos, [1, 0, 0], [0, 1, 0], 0.171, 0.019)
          hoop(iron, pos, [1, 0, 0], [0, 1, 0], 0.15, 0.009)
          line(13, 0.292, (u) => {
            const t = Math.sqrt(0.15 * 0.15 - u * u)
            beam(iron, [x - t, 0.449 + u, 0.211], [x + t, 0.449 + u, 0.211], 0.006)
            beam(iron, [x + u, 0.449 - t, 0.214], [x + u, 0.449 + t, 0.214], 0.006)
          })
        }
        return
      }
      bench(1.432, 0.352, 0.379)
      if (dune) {
        line(7, 1.279, (x, j) => {
          const h = j % 2 ? 0.622 : 0.531
          const dye = [cloth, hemp, blue, linen][j % 4]
          cyl(dye, x, 0.379, 0, 0.081, h, 0.077, 16)
          for (const y of [0.406, h + 0.321]) cyl(hemp, x, y, 0, 0.084, 0.029, 0.084, 12)
          cyl(wood, x, h + 0.373, 0, 0.036, 0.037, 0.036)
          cyl(black, x, h + 0.409, 0, 0.019, 0.003, 0.019)
        })
      } else if (sky) {
        box(woodDark, 0, 0.734, -0.133, 1.268, 0.067, 0.054)
        for (const i of sides) box(wood, i * 0.596, 0.572, -0.133, 0.077, 0.406, 0.061)
        line(6, 1.081, (x, j) => {
          const shade = j % 3 ? straw : linen
          box(shade, x, 0.591, -0.107, 0.146, 0.356, 0.018)
          box(paint, x, 0.676, -0.093, 0.073, 0.074, 0.012, 0, 0, 0.785)
          for (let i = 0; i < 4; i++)
            box(sienna, x, 0.594 - i * 0.041, -0.094, 0.076 + 0.027 * sin(i + j), 0.016, 0.014)
          cyl(j % 2 ? blue : sienna, x, 0.379, 0.077, 0.053, 0.089, 0.044)
          cyl(black, x, 0.465, 0.077, 0.038, 0.008)
          beam(wood, [x, 0.456, 0.077], [x + 0.058, 0.677, 0.076], 0.014)
        })
      } else {
        // Winding spindles and the wooden flywheel of the silk reel.
        const x = 0.372,
          y = 0.651

        for (const z of [-0.152, 0.152]) {
          for (const side of sides) beam(wood, [x + 0.194 * side, 0.379, z], [x, y, z], 0.031)
          rod(bronze, [x, y, z - 0.018], [x, y, z + 0.018], 0.043, 12)
        }
        rod(iron, [x, y, -0.193], [x, y, 0.22], 0.022)
        spin([x, y, 0], axleZ, -12, () => {
          for (const z of [-0.083, 0.083]) {
            hoop(wood, [x, y, z], axleX, axleY, 0.222, 0.019)
            circle(6, (a) => {
              const p = [x + 0.222 * sin(a), y + 0.222 * cos(a), z]
              beam(oak, [x, y, z], p, 0.024)
              if (z > 0) rod(linen, [p[0], p[1], -0.101], [p[0], p[1], 0.101], 0.021, 8)
            })
          }
          rod(wood, [x, y, -0.108], [x, y, 0.108], 0.043)
          beam(iron, [x, y, 0.209], [x + 0.082, y + 0.088, 0.209], 0.023)
          rod(wood, [x + 0.082, y + 0.088, 0.201], [x + 0.082, y + 0.088, 0.283], 0.021)
          rod(brass, [x, y, 0.196], [x, y, 0.227], 0.031, 9)
        })
        // A travelling thread cannot cross the spinning spokes. Lead it
        // over fixed guides at the tangent to the full take-up diameter.
        for (const z of [-0.156, 0.156]) beam(wood, [x - 0.107, 0.379, z], [x - 0.273, 0.904, z], 0.022)
        rod(oak, [x - 0.273, 0.904, -0.166], [x - 0.273, 0.904, 0.166], 0.013)
        rod(hemp, [x - 0.273, 0.921, -0.126], [x - 0.273, 0.921, 0.126], 0.009)
        line(4, 0.659, (u, j) => {
          const x = u - 0.309,
            h = 0.169 + 0.034 * j
          cyl(oak, x, 0.378, 0.064, 0.076, 0.028)
          cyl(linen, x, 0.406, 0.064, 0.056, h)
          cyl(oak, x, 0.405 + h, 0.064, 0.079, 0.022)
          const guide = [0.099, 0.918, 0.065 - j * 0.041]
          rod(hemp, [x, 0.423 + h, 0.064], guide, 0.005, 5)
          rod(hemp, guide, [0.372, 0.902, guide[2]], 0.005, 5)
        })
      }
    })
  }
  function forgeBay() {
    place(-0.271, 0.131, -0.767, PI, () => {
      // Quenching trough, hand tools and articulated bellows.
      bench(1.071, 0.271, 0.347)
      lathe(
        iron,
        0.291,
        0.347,
        0,
        [
          [0, 0.127],
          [0.156, 0.151],
          [0.181, 0.13],
          [0.181, 0.112],
          [0.097, 0.09],
          [0.097, 0],
        ],
        16,
      )
      cyl(water, 0.291, 0.473, 0, 0.111, 0.015, 0.116, 16)
      for (const x of [0.249, 0.291, 0.339])
        rod(iron, [x, 0.481, -0.016], [x + 0.053, 0.687, 0.017], 0.013)
      for (let j = 0; j < 6; j++) {
        const t = j / 5
        box(j % 2 ? woodDark : oak, -0.199, 0.369 + 0.029 * j, 0, 0.483, 0.031, 0.219, 0, 0, 0.128 * t)
      }
      for (const side of sides)
        beam(wood, [-0.431, 0.455, side * 0.079], [0.216, 0.633, side * 0.079], 0.038)
      rod(bronze, [-0.428, 0.411, 0], [-0.829, 0.453, -0.364], 0.043)
      box(woodDark, 0, 0.856, 0.136, 1.303, 0.049, 0.073)
      line(5, 0.872, (x, j) => {
        rod(iron, [x, 0.862, 0.141], [x, 0.862, 0.218], 0.013)
        rod(wood, [x, 0.608, 0.212], [x, 0.866, 0.212], 0.014)
        box(j % 2 ? bronze : iron, x, 0.645, 0.212, 0.122, 0.054, 0.055, 0, 0, 0.128)
      })
    })
  }
  function grainChute(x) {
    place(x, 0.214, -0.777, PI, () => {
      // A sliding hopper gate and open chute on the outside of each bin.
      box(woodDark, 0, 0.557, 0, 0.304, 0.462, 0.136)
      box(black, 0, 0.507, 0.074, 0.211, 0.229, 0.044)
      for (const side of sides) {
        box(iron, side * 0.128, 0.612, 0.093, 0.033, 0.444, 0.033)
        box(wood, side * 0.109, 0.35, 0.217, 0.025, 0.079, 0.291, 0.524)
        beam(iron, [side * 0.097, 0.113, -0.028], [side * 0.097, 0.289, 0.307], 0.021)
      }
      box(oak, 0, 0.698, 0.096, 0.202, 0.259, 0.021)
      box(wood, 0, 0.339, 0.216, 0.229, 0.022, 0.299, 0.524)
      box(iron, 0, 0.656, 0.126, 0.147, 0.027, 0.047)
      box(iron, 0, 0.929, 0.049, 0.052, 0.317, 0.053)
      box(oak, 0, 1.083, 0.061, 0.184, 0.037, 0.057)
      basket(0, 0, 0.344, 0.224, straw)
    })
  }
  // Lengths are in animal-local coordinates. Hocks bend away from the
  // forelegs, and alternate feet move forward in opposing pairs.
  function animal(x, z, s = 1, angle = -0.314) {
    const hide = material('fabric', snow ? 0x655f57 : sky ? 0xb88354 : dune ? 0xbf8551 : 0x514542)
    const pale = snow ? linen : tone(hide, 1.34)
    const height = snow ? 0.425 : dune ? 0.663 : sky ? 0.57 : 0.484
    const shoulder = height + (snow ? 0.035 : sky ? 0.036 : 0.024)
    const chest = river ? 0.398 : sky ? 0.308 : 0.344
    const girth = river ? 0.364 : sky ? 0.241 : 0.293
    const hx = dune ? 0.531 : river ? 0.483 : 0.394
    const hy = shoulder + (dune ? 0.404 : sky ? 0.339 : river ? 0.095 : 0.226)
    const point = (x, y, z) => [s * x, s * y, s * z]
    const oval = (c, x, y, z, w, h, d, a = 0) => round(c, s * x, s * y, s * z, s * w, s * h, s * d, a)
    const link = (c, p, q, w) => rod(c, point(...p), point(...q), w * s, 9)
    const joint = (c, p, w) => oval(c, ...p, w, w, w)
    place(x, 0, z, angle, () => {
      oval(hide, -0.012, height, 0, 0.732, chest, girth)
      oval(pale, 0.085, height - 0.064, 0, 0.524, chest * 0.712, girth * 0.936, 0.067)
      oval(hide, -0.249, height + 0.011, 0, 0.296, chest * 0.953, girth * 0.967)
      oval(hide, 0.219, shoulder, 0, 0.304, chest, girth)
      if (dune) oval(hide, -0.051, height + 0.139, 0, 0.381, 0.367, 0.231, 0.17)
      corners((i, j) => {
        const thigh = [i * 0.219, height, j * girth * 0.289]
        const knee = [i > 0 ? 0.213 : -0.155, height * 0.714, j * girth * 0.302]
        const ankle = [i > 0 ? 0.209 + 0.043 * j : -0.281 - 0.043 * j, height * 0.409, j * girth * 0.355]
        const foot = [ankle[0] + 0.028, 0.061, j * girth * 0.363]
        const size = river ? 0.043 : sky ? 0.023 : 0.033
        oval(hide, ...thigh, river ? 0.185 : 0.154, chest * 0.889, girth * 0.477, i > 0 ? -0.193 : 0.382)
        link(hide, thigh, knee, size * 1.52)
        link(hide, knee, ankle, size)
        joint(hide, ankle, size * 2.36)
        link(snow ? linen : hide, ankle, foot, size * 0.778)
        oval(
          snow ? linen : black,
          foot[0] + 0.01,
          0.037,
          foot[2],
          sky ? 0.065 : 0.096,
          0.074,
          size * 1.89,
          0.146,
        )
      })
      const throat = [dune ? 0.427 : 0.316, shoulder + (dune ? 0.108 : river ? 0.052 : 0.087), 0]
      link(hide, [0.218, shoulder, 0], throat, 0.107)
      joint(hide, throat, 0.216)
      if (dune) {
        const bend = [0.494, hy - 0.127, 0]
        link(hide, throat, bend, 0.086)
        link(hide, bend, [hx, hy, 0], 0.075)
        joint(hide, bend, 0.169)
        link(cloth, [0.46, hy - 0.205, 0], [0.468, hy - 0.169, 0], 0.091)
      } else {
        oval(
          snow ? linen : hide,
          (hx + 0.233) / 2,
          (hy + height) / 2,
          0,
          river ? 0.339 : 0.426,
          river ? 0.252 : 0.209,
          girth * 0.804,
          river ? 0.35 : sky ? 1.171 : 0.957,
        )
        link(hide, throat, [hx, hy, 0], 0.08)
        if (snow) link(cloth, [0.34, hy - 0.128, 0], [0.362, hy - 0.091, 0], 0.115)
      }
      oval(hide, hx, hy, 0, river ? 0.293 : 0.218, river ? 0.249 : 0.212, river ? 0.229 : 0.173, -0.357)
      oval(snow ? linen : pale, hx + 0.092, hy - 0.04, 0, 0.224, 0.109, 0.125, -0.35)
      oval(black, hx + 0.188, hy - 0.059, 0, 0.058, 0.046, 0.088)
      for (const j of sides) {
        const dz = river ? 0.101 : 0.076
        joint(black, [hx + 0.045, hy + 0.019, dz * j], 0.033)
        oval(hide, hx - 0.053, hy + 0.089, j * dz, 0.062, dune ? 0.098 : 0.146, 0.047, 0.435)
        if (river) {
          link(cream, [hx - 0.052, hy + 0.048, j * 0.077], [hx - 0.144, hy + 0.087, j * 0.231], 0.029)
          link(cream, [hx - 0.144, hy + 0.087, j * 0.231], [hx - 0.211, hy + 0.165, j * 0.265], 0.018)
        } else if (sky) {
          const fork = [hx - 0.092, hy + 0.211, j * 0.106]
          link(cream, [hx - 0.041, hy + 0.055, j * 0.057], fork, 0.021)
          link(cream, fork, [hx - 0.251, hy + 0.305, j * 0.147], 0.014)
          link(cream, fork, [hx - 0.022, hy + 0.334, j * 0.123], 0.012)
          link(cream, [hx - 0.174, hy + 0.258, j * 0.13], [hx - 0.146, hy + 0.371, j * 0.149], 0.012)
          for (let i = 0; i < 5; i++)
            joint(
              cream,
              [-0.241 + i * 0.058, height + 0.073 + 0.016 * (i % 2), j * (i < 2 ? 0.108 : 0.102)],
              0.033,
            )
        }
        if (dune) {
          // Woven panniers sit below the hump, with a narrow cord and fringe.
          oval(cloth, -0.048, height + 0.013, 0.178 * j, 0.331, 0.322, 0.168)
          oval(trim, -0.048, height + 0.092, 0.19 * j, 0.342, 0.139, 0.171)
          for (const k of sides)
            link(
              hemp,
              [0.084 * k - 0.048, height + 0.197, 0.106 * j],
              [0.084 * k - 0.048, height - 0.081, 0.254 * j],
              0.013,
            )
          line(5, 0.207, (u) =>
            link(
              linen,
              [u - 0.05, height - 0.058, 0.24 * j],
              [u - 0.05, height - 0.119, 0.226 * j],
              0.007,
            ),
          )
        }
      }
      if (snow) {
        oval(hide, -0.406, height + 0.125, 0, 0.351, 0.113, 0.126, -1.072)
        oval(linen, -0.397, height + 0.253, 0, 0.21, 0.093, 0.134, 0.443)
      } else if (sky) oval(linen, -0.378, height + 0.054, 0, 0.126, 0.089, 0.077, -0.691)
      else {
        link(hide, [-0.319, height + 0.05, 0.033], [-0.409, height * 0.541, 0.101], 0.018)
        oval(woodDark, -0.407, height * 0.47, 0.099, 0.052, 0.135, 0.061)
      }
    })
  }
  // A through-vault with a separate intrados and staggered, slightly recessed
  // mortar joints. One shallow course is also a load-bearing arcade.
  function vault(x, y, z, rx, ry, thickness, depth, finish, rows = 1, stones = 17) {
    const corner = (angle, r, k) => [x + (rx + r) * cos(angle), y + (ry + r) * sin(angle), z + k]
    function wedge(a, b, lo, hi, inner, outer, c) {
      const ring = (r, h) => [corner(a, r, h), corner(b, r, h)]
      const [A, B] = ring(outer, hi),
        [C, D] = ring(inner, hi)
      const [E, F] = ring(outer, lo),
        [G, H] = ring(inner, lo)
      quad(c, A, B, D, C)
      quad(c, F, E, G, H)
      quad(c, E, F, B, A)
      quad(c, H, G, C, D)
      quad(c, A, C, G, E)
      quad(c, B, F, H, D)
    }
    const gap = min(0.017, 0.006 / rx)
    for (let i = 0; i < stones; i++) {
      const a = (i * PI) / stones,
        b = ((i + 1) * PI) / stones
      wedge(a, b, -depth / 2 + 0.008, depth / 2 - 0.008, 0.006, thickness - 0.01, tone(finish, 0.71))
      const offset = i % 2 && rows > 1 ? 0.5 : 0
      for (let j = 0; j < rows + offset; j++) {
        const lo = depth * (max(0, j - offset) / rows - 0.5)
        const hi = depth * (min(1, (j + 1 - offset) / rows) - 0.5)
        wedge(
          a + (i ? gap : 0),
          b - (i + 1 < stones ? gap : 0),
          lo + 0.003,
          hi - 0.003,
          0,
          thickness,
          vary(finish),
        )
      }
    }
  }

  // Broad openings need a real lintel and a clear span. The eaves, rear
  // shutter and inner counter may attach separately to this timber frame.
  function portico(x, y, z, w, d, h, rise) {
    place(x, y, z, 0, () => {
      corners((s, t) => {
        const a = (s * w) / 2,
          b = (t * d) / 2
        cyl(stone, a, 0, b, 0.1, 0.132, 0.081, 8)
        cyl(sky ? paint : wood, a, 0.104, b, 0.061, h - 0.17, 0.055, 12)
        for (const j of [0.135, h - 0.21]) cyl(snow ? iron : brass, a, j, b, 0.065, 0.032, 0.065, 12)
        if (snow || dune) {
          beam(oak, [a, h - 0.39, b], [a - 0.282 * s, h - 0.085, b], 0.052)
          beam(wood, [a, h - 0.33, b], [a, h - 0.08, b - 0.24 * t], 0.047)
        } else bracket(a, h - 0.195, b, t > 0 ? 0 : PI)
      })
      for (const s of sides) {
        box(woodDark, 0, h - 0.054, (s * d) / 2, w + 0.23, 0.111, 0.117)
        box(trim, 0, h - 0.053, s * (d / 2 + 0.055), w + 0.236, 0.025, 0.021)
        box(wood, (s * w) / 2, h - 0.058, 0, 0.103, 0.118, d + 0.206)
      }
      const ceremonial = form === 'hall' || form === 'shrine'
      cover(0, h, 0, w + 0.43, d + 0.44, rise, ceremonial)
      if ((river || sky) && (ceremonial || form === 'house')) {
        // The curved soffit is carried by corner cantilevers instead
        // of relying on a single level tie at the top of each post.
        const lift = min(w + 0.43, d + 0.44) * (sky ? 0.145 : 0.066)
        corners((s, t) => {
          const u = (s * w) / 2,
            v = (t * d) / 2
          beam(
            woodDark,
            [u, h - 0.135, v],
            [u + s * 0.209, h + lift - 0.041, v + t * 0.215],
            0.069,
            0.086,
          )
          beam(
            wood,
            [u - s * 0.127, h - 0.042, v],
            [u + s * 0.164, h + lift - 0.068, v + t * 0.107],
            0.054,
          )
          beam(
            wood,
            [u, h - 0.031, v - t * 0.125],
            [u + s * 0.104, h + lift - 0.068, v + t * 0.164],
            0.054,
          )
        })
      }
      if (snow)
        for (const s of sides) box(wood, s * (w / 2 + 0.064), h - 0.071, 0, 0.079, 0.096, d + 0.37)
    })
  }
  function kettle(x, y, z, s) {
    lathe(
      iron,
      x,
      y,
      z,
      [
        [0, 0],
        [0, 0.096 * s],
        [0.05 * s, 0.134 * s],
        [0.151 * s, 0.109 * s],
        [0.163 * s, 0.077 * s],
        [0.17 * s, 0],
      ],
      16,
    )
    cyl(bronze, x, y + 0.16 * s, z, 0.098 * s, 0.021 * s, 0.04 * s)
    cyl(woodDark, x, y + 0.181 * s, z, 0.021 * s, 0.026 * s)
    hoop(bronze, [x, y + 0.17 * s, z], axleX, axleY, 0.108 * s, 0.009 * s)
    rod(iron, [x + 0.075 * s, y + 0.061 * s, z], [x + 0.19 * s, y + 0.166 * s, z], 0.025 * s, 9)
  }

  function worktable(w, d, h) {
    bench(w, d, h)
    // Bearers under all four boards, including the centre pair.
    for (const s of sides) box(woodDark, s * (w / 2 - 0.049), h - 0.057, 0, 0.045, 0.045, d - 0.021)
  }

  // Steam a folded bun. Each twisted pleat narrows towards a pinched
  // opening, leaving a shallow dimple instead of a spike on the crown.
  function foldedBun(x, y, z, dye, phase, size = 1) {
    const profile = [
      [0, 0.044, 0],
      [0.018, 0.059, 0],
      [0.04, 0.061, 0.001],
      [0.062, 0.052, 0.0035],
      [0.081, 0.033, 0.007],
      [0.093, 0.019, 0.005],
      [0.089, 0.009, 0.002],
    ]
    const count = 32
    function point(j, level) {
      const [h, r, fold] = profile[level]
      const theta = (TAU * j) / count
      const a = theta + phase + 0.033 * level
      const ripple = cos(8 * theta)
      const radius = size * (r + fold * ripple)
      return [x + sin(a) * radius, y + size * (h + fold * 0.38 * ripple), z + cos(a) * radius]
    }
    const shadow = tone(dye, 0.67)
    for (let j = 0; j < count; j++) {
      let a = point(j, 0),
        b = point(j + 1, 0)
      tri(dye, [x, y, z], b, a)
      for (let k = 1; k < profile.length; k++) {
        const c = point(j + 1, k),
          d = point(j, k)
        quad(k > 3 && j % 4 === 1 ? shadow : dye, a, b, c, d)
        a = d
        b = c
      }
      tri(shadow, a, b, [x, y + 0.078 * size, z])
    }
  }

  function steamer(x, top, tiers) {
    const z = 0.675
    const bamboo = material('wood', 0xce8c46)
    const binding = material('wood', 0x774129)
    const h = (top - 0.556) / tiers
    for (let layer = 0; layer < tiers; layer++) {
      const y = 0.556 + layer * h
      lathe(
        layer % 2 ? oak : bamboo,
        x,
        y,
        z,
        [
          [0, 0],
          [0, 0.195],
          [0.006, 0.205],
          [h - 0.004, 0.206],
          [h, 0.2],
          [h, 0],
        ],
        32,
      )
      for (const edge of [0.005, h - 0.012]) cyl(binding, x, y + edge, z, 0.209, 0.008, 0.209, 32)
      // The overlapping bamboo strip is pinned at a staggered seam.
      circle(3, (a) => {
        const b = a + 0.14 * (layer % 2) + 0.28
        place(x + 0.206 * sin(b), y + h * 0.5, z + 0.206 * cos(b), b, () => {
          box(tone(oak, 0.92), 0, 0, 0, 0.042, h - 0.016, 0.009)
          for (const s of sides) rod(brass, [0, s * 0.012, 0.004], [0, s * 0.012, 0.009], 0.004, 6)
        })
      })
    }
    circle(6, (a, j) =>
      foldedBun(
        x + 0.131 * sin(a),
        top - 0.002,
        z + 0.131 * cos(a),
        linen,
        a * 0.47,
        0.936 + 0.022 * (j % 3),
      ),
    )
    foldedBun(x, top - 0.002, z, cream, 0.618, 1.06)
  }

  function wovenLid() {
    const shade = material('wood', 0xdba259)
    rod(oak, [0.471, 0.939, 0.483], [0.471, 0.93, 0.448], 0.193, 32)
    // Crossed strips alternate above and below the other set. Clip their
    // ends to the inside of the bent rim rather than a square bounding box.
    for (let i = -7; i <= 7; i++) {
      const o = i * 0.023
      const span = Math.sqrt(0.18 ** 2 - o ** 2)
      for (const upright of [false, true]) {
        const edge = (j, t) => {
          const u = mix(-span, span, t)
          const offset = o + j * 0.0108
          const y = upright ? u : offset
          const depth = 0.488 - 0.25 * y + 0.002 * (upright ? 1 : -1) * cos(PI * (i + u / 0.023))
          return [0.471 + (upright ? offset : u), 0.939 + y, depth]
        }
        const steps = Math.ceil(span / 0.011)
        for (let j = 0; j < steps; j++) {
          const a = j / steps,
            b = (j + 1) / steps
          clothPanel(upright ? shade : oak, edge(-1, a), edge(-1, b), edge(1, b), edge(1, a))
        }
      }
    }
    hoop(wood, [0.471, 0.941, 0.488], axleX, [0, 0.97014, -0.24254], 0.183, 0.012, 32)
    rod(wood, [0.471, 0.939, 0.482], [0.471, 0.945, 0.517], 0.041)
    for (const s of sides)
      rod(bronze, [0.471 + s * 0.023, 0.944, 0.51], [0.471 + s * 0.023, 0.944, 0.543], 0.007)
    rod(woodDark, [0.438, 0.944, 0.543], [0.504, 0.944, 0.543], 0.011)
  }

  function shopCurtain(side) {
    const x = 0.51 * side
    // Folds run all the way into the patterned panel. The bottom curls
    // forward between the hanging loops, with a sewn hem on both faces.
    const p = (u, t, dz = 0) => [
      x + 0.466 * (u - 0.5) + side * 0.018 * t * t,
      1.305 - 0.361 * t - 0.012 * t * sin(PI * u) + 0.006 * t * cos(6 * PI * u),
      0.143 + 0.029 * t * t + 0.019 * (0.5 + 0.5 * t) * sin(TAU * (3 * u + 0.06 * side * t)) + dz,
    ]
    for (let i = 0; i < 30; i++)
      for (let j = 0; j < 10; j++) {
        const a = i / 30,
          b = (i + 1) / 30,
          c = j / 10,
          d = (j + 1) / 10
        clothPanel(j === 9 ? tone(cloth, 0.78) : cloth, p(a, c), p(b, c), p(b, d), p(a, d))
      }
    for (let i = 0; i < 30; i++) {
      const u = i / 30
      for (const t of [0.898, 0.975]) rod(linen, p(u, t), p(u + 1 / 30, t), 0.0027, 5, false)
    }
    for (const u of [0.075, 0.5, 0.925]) {
      const a = p(u, 0)
      rod(hemp, plus(a, -0.018), [a[0], 1.348, 0.146], 0.009)
    }
    const patch = (i, j) => p(0.5 + 0.204 * (i - j), 0.47 + 0.26 * (i + j - 1), 0.004)
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 12; j++) {
        const a = i / 12,
          b = (i + 1) / 12,
          c = j / 12,
          d = (j + 1) / 12
        const inside = min(i, j, 11 - i, 11 - j)
        clothPanel(inside === 1 ? cloth : linen, patch(a, c), patch(b, c), patch(b, d), patch(a, d))
      }
  }

  function streetShop() {
    const counter = (x, z, w, h) => {
      box(woodDark, x, h * 0.49, z, w, 0.98 * h, 0.377)
      const n = Math.ceil(w / 0.13)
      line(n, w, (u) =>
        box(vary(sky ? paint : oak), x + u, h * 0.48, z + 0.193, w / n - 0.007, h * 0.927, 0.021),
      )
      for (const y of [0.071, h - 0.091]) box(wood, x, y, z + 0.206, w + 0.011, 0.043, 0.035)
      box(wood, x, h - 0.026, z, w + 0.077, 0.052, 0.455)
    }
    // The seller can enter through either side. Stop the roof short of the display
    // so the stock is legible even at the board's elevated camera angle.
    base(0, 0, -0.06, 2.17, 0.104, 2.085, 1)
    portico(0, 0.104, -0.422, 1.794, 0.99, 1.31, snow ? 0.442 : 0.408)
    box(snow ? wood : wall, 0, 0.707, -0.933, 1.776, 1.195, 0.069)
    place(0, 0.104, -0.97, PI, () => {
      if (snow)
        line(10, 1.2, (h) => rod(vary(wood), [-0.913, 0.6 + h, 0], [0.913, 0.6 + h, 0], 0.064, 9))
      const r = snow ? 0.069 : 0
      for (const s of sides) screen(s * 0.495, 0.663, r, 0.4, 0.474)
      louvre(0, 0.916, r, 0.258, 0.227)
    })
    for (const s of sides) {
      box(wood, 0, 0.152, -0.425 + s * 0.478, 1.81, 0.096, 0.045)
      if (dune) {
        box(oak, 0.897 * s, 1.184, 0.488, 0.259, 0.051, 0.068)
        lamp(1.003 * s, 1.176, 0.488, 0.934)
      } else lamp(0.754 * s, 1.322, 0.089, 0.82)
    }
    if (dune) {
      awning(0, 1.296, 0.027, 1.99, 0.514)
      // Stepped trays, scoops and a beam balance for weighing spices.
      const spices = [sienna, straw, leaf, cloth, cream, material('leaf', 0xe37823)]
      for (let row = 0; row < 2; row++) {
        const h = row ? 0.509 : 0.309,
          z = row ? 0.309 : 0.763
        counter(0.172, z, 1.326, h)
        line(3, 1.271, (u, i) => {
          const x = u + 0.172
          lathe(
            oak,
            x,
            h,
            z,
            [
              [0, 0],
              [0, 0.123],
              [0.098, 0.183],
              [0.117, 0.174],
              [0.117, 0.154],
              [0.046, 0.117],
            ],
            16,
          )
          cyl(spices[i + 3 * row], x, h + 0.085, z, 0.158, 0.195 + rand() * 0.073, 0.008, 16)
          rod(woodDark, [x + 0.018, h + 0.148, z], [x + 0.146, h + 0.259, z - 0.046], 0.014)
          rock(brass, x + 0.026, h + 0.165, z, 0.089, 0.063, 0.071)
        })
      }
      place(-0.53, 0.104, -0.394, 0, () => {
        worktable(0.663, 0.341, 0.409)
        cyl(brass, 0, 0.409, 0, 0.087, 0.053, 0.035)
        cyl(bronze, 0, 0.451, 0, 0.017, 0.592)
        rod(iron, [-0.293, 0.975, 0], [0.293, 1.014, 0], 0.017)
        for (const sign of sides) {
          const cx = 0.22 * sign
          const y = 0.687 + sign * 0.018
          cyl(brass, cx, y, 0, 0.072, 0.045, 0.132)
          circle(3, (a) =>
            rod(hemp, [cx, y + 0.305, 0], [cx + 0.12 * sin(a), y + 0.044, 0.12 * cos(a)], 0.005, 5),
          )
        }
      })
      rug(-0.701, 0.104, 0.573, 0.484, 0.678)
      box(cloth, -0.701, 0.122, 0.573, 0.395, 0.009, 0.145)
      basket(-0.783, 0.127, 0.744, 0.251, straw)
      line(3, 0.977, (u, i) =>
        vessel(0.337 + u, 0.104, -0.62, 0.337 + 0.093 * i, i === 2 ? trim : sienna),
      )
    } else if (snow) {
      // A stretched hide is laced to a four-sided rail; folded hides
      // remain loose so the merchant can pull them out singly.
      place(-0.392, 0.104, 0.389, -0.26, () => {
        for (const s of sides) {
          box(wood, s * 0.456, 0.617, 0, 0.044, 1.234, 0.051)
          box(oak, 0, 0.646 + s * 0.518, 0, 0.983, 0.048, 0.047)
          box(woodDark, s * 0.456, 0.042, 0, 0.131, 0.084, 0.445)
          beam(wood, [s * 0.456, 0.391, 0], [s * 0.456, 0.068, -0.185], 0.033)
        }
        const points = [
          [-0.351, 0.99],
          [-0.148, 0.892],
          [-0.109, 1.095],
          [0.099, 1.095],
          [0.172, 0.911],
          [0.351, 0.98],
          [0.372, 0.861],
          [0.234, 0.727],
          [0.211, 0.53],
          [0.354, 0.298],
          [0.241, 0.202],
          [0.104, 0.339],
          [0, 0.306],
          [-0.111, 0.335],
          [-0.243, 0.201],
          [-0.341, 0.308],
          [-0.217, 0.497],
          [-0.238, 0.736],
          [-0.376, 0.858],
        ]
        const point = (i, r) => [points[i][0] * r, 0.634 + (points[i][1] - 0.634) * r, 0.029 * (1 - r)]
        for (let i = 0; i < points.length; i++) {
          const j = (i + 1) % points.length
          const a = point(i, 1),
            b = point(j, 1),
            c = point(j, 0.77),
            d = point(i, 0.77)
          quad(vary(linen), a, d, c, b)
          tri(vary(hemp), c, d, [0, 0.634, 0.029])
          tri(tone(hemp, 0.67), a, b, [0, 0.634, 0.029])
          if (i % 2 === 0)
            rod(
              linen,
              a,
              abs(a[0]) > 0.265
                ? [Math.sign(a[0]) * 0.456, a[1], 0]
                : [a[0], a[1] > 0.63 ? 1.164 : 0.126, 0],
              0.007,
            )
        }
      })
      counter(0.605, 0.407, 0.674, 0.435)
      for (let j = 0; j < 3; j++)
        line(3 - j, 0.609 - 0.203 * j, (u) => {
          const x = 0.605 + u,
            y = 0.535 + j * 0.174
          rod(j === 1 ? hemp : linen, [x, y, 0.24], [x, y, 0.669], 0.102, 12)
          rod(wood, [x, y, 0.665], [x, y, 0.676], 0.056)
          rod(cloth, [x, y, 0.427], [x, y, 0.484], 0.106, 12)
        })
      woodpile(0.477, 0.104, -0.58, 0.578, 0.408, 0, true)
      crate(-0.625, 0.104, -0.43, 0.431)
      pennant(0.885, 0.104, -0.885, 2.419)
    } else if (river) {
      counter(0.226, 0.685, 1.331, 0.556)
      // Steamers are open at service height, with the lid propped behind.
      steamer(-0.011, 0.772, 3)
      steamer(0.459, 0.879, 4)
      wovenLid()
      kettle(0.755, 0.556, 0.681, 0.873)
      place(-0.767, 0.104, 0.518, PI / 2, () => worktable(0.864, 0.304, 0.289))
      place(0, 0.104, -0.586, 0, () => worktable(1.52, 0.328, 0.398))
      line(6, 1.48, (x, i) => vessel(x, 0.502, -0.586, 0.224 + (i % 2) * 0.063, i % 2 ? cream : blue))
      rod(woodDark, [-0.889, 1.338, 0.146], [0.889, 1.338, 0.146], 0.022)
      for (const s of sides) shopCurtain(s)
    } else {
      // A wall of labelled herb drawers, a low sampling counter and
      // a second, narrower run of glazed medicine jars.
      box(woodDark, 0, 0.711, -0.748, 1.625, 1.214, 0.266)
      line(7, 1.597, (x) =>
        line(6, 1.111, (y) => {
          box(vary(oak), x, 0.711 + y, -0.6, 0.215, 0.173, 0.041)
          box(linen, x, 0.738 + y, -0.573, 0.087, 0.046, 0.016)
          cyl(brass, x, 0.659 + y, -0.558, 0.026, 0.032, 0.017, 7)
        }),
      )
      counter(0.346, 0.411, 1.089, 0.516)
      counter(-0.49, 0.671, 0.507, 0.329)
      line(4, 1.023, (x, j) => {
        const h = j % 2 ? 0.295 : 0.238
        vessel(0.346 + x, 0.516, 0.387, h, j % 2 ? blue : cream)
        cyl(brass, 0.346 + x, 0.516 + h, 0.387, 0.064, 0.021, 0.041)
      })
      basket(-0.484, 0.329, 0.665, 0.261, leaf)
      place(0.802, 0.104, -0.291, PI / 2, () => {
        worktable(0.448, 0.293, 0.311)
        vessel(0, 0.311, 0, 0.426, jade)
      })
      for (let j = 0; j < 4; j++) {
        const x = -0.339 + 0.212 * j
        rod(hemp, [x, 1.341, 0.079], [x, 1.128, 0.082], 0.009)
        for (let i = -2; i <= 2; i++)
          beam(
            vary(leaf),
            [x, 1.146, 0.081],
            [x + 0.038 * i, 0.879 + 0.068 * rand(), 0.097 + 0.08 * rand()],
            0.031,
            0.048,
          )
        cyl(brass, x, 1.084, 0.085, 0.052, 0.026)
      }
    }
  }

  function granary() {
    base(0, 0, -0.215, 2.337, 0.214, 2.033, 2)
    for (const s of sides) {
      const x = 0.561 * s
      grainChute(x)
      cyl(stone, x, 0.213, -0.358, 0.493, 0.207, 0.491, 18)
      cyl(woodDark, x, 0.412, -0.358, 0.434, 1.035, 0.432, 22)
      circle(22, (a, j) => {
        box(
          vary(j % 6 === 0 ? paint : oak),
          x + 0.437 * sin(a),
          0.933,
          -0.358 + 0.437 * cos(a),
          0.119,
          1.057,
          0.027,
          0,
          a,
        )
        for (const y of [0.468, 0.838, 1.197, 1.429])
          rock(bronze, x + 0.461 * sin(a), y + 0.016, -0.358 + 0.461 * cos(a), 0.029)
      })
      for (const h of [0.461, 0.822, 1.181, 1.415]) cyl(iron, x, h, -0.358, 0.457, 0.057, 0.457, 22)
      cyl(wood, x, 1.439, -0.358, 0.516, 0.052, 0.517, 24)
      cyl(roof, x, 1.451, -0.358, 0.544, 0.571, 0.067, 22)
      for (let j = 0; j < 4; j++) {
        const r = 0.528 - j * 0.107
        cyl(j % 2 ? roof : trim, x, 1.475 + j * 0.127, -0.358, r, 0.028, r - 0.013, 24)
      }
      circle(11, (a) =>
        beam(wood, [x + 0.528 * sin(a), 1.461, -0.358 + 0.528 * cos(a)], [x, 2.031, -0.358], 0.028),
      )
      cyl(trim, x, 1.992, -0.358, 0.093, 0.123, 0.056)
    }
    // A wide-clear loading walk between a fixed inspection ladder and the
    // bag scale. Both rear chute levers can be reached from the rear apron.
    for (const s of sides) {
      const x = -0.565 + s * 0.127
      beam(wood, [x, 0.214, 0.52], [x, 1.479, 0.172], 0.036)
      for (const y of [0.491, 1.186])
        box(iron, x, y, 0.218 - 0.14 * (y - 0.49), 0.041, 0.034, 0.469 - 0.224 * (y - 0.49))
    }
    line(10, 1.202, (u) =>
      rod(oak, [-0.706, 0.846 + u, 0.347 - 0.275 * u], [-0.424, 0.846 + u, 0.347 - 0.275 * u], 0.017),
    )
    const x = 0.684
    box(wood, x, 0.263, 0.41, 0.694, 0.098, 0.595)
    for (const s of sides) {
      box(woodDark, x + 0.28 * s, 0.941, 0.428, 0.072, 1.31, 0.075)
      beam(oak, [x + 0.28 * s, 0.49, 0.429], [x + 0.28 * s, 0.316, 0.642], 0.038)
    }
    box(oak, x, 1.584, 0.428, 0.782, 0.078, 0.098)
    beam(woodDark, [0.405, 1.558, 0.428], [0.394, 1.532, 0.745], 0.044)
    lamp(0.395, 1.527, 0.712, 0.876)
    coil(-0.947, 0.214, 0.537, 0.127)
    hoop(iron, [x, 1.452, 0.428], axleX, axleY, 0.09, 0.013, 14)
    rod(iron, [x, 1.371, 0.428], [x, 1.202, 0.428], 0.019)
    corners((i, j) => rod(hemp, [x, 1.22, 0.428], [x + i * 0.209, 0.554, 0.428 + j * 0.192], 0.009))
    box(woodDark, x, 0.535, 0.428, 0.439, 0.051, 0.411)
    basket(x, 0.56, 0.428, 0.293, straw)
    stairs(0, 0.81, 0.214, 0.667)
  }
  function grainCellar() {
    // The stair passes the raised shoulder of the vault, descending inside
    // a cool corridor to the shuttered grain hatch.
    base(0, 0, 0, 2.345, 0.095, 2.171, 1)
    for (const sign of sides) {
      const x = 0.764 * sign
      base(x, 0.095, -0.178, 0.666, 0.856, 1.617, 5, wall)
      box(cream, x, 0.953, -0.178, 0.707, 0.057, 1.65)
      base(x, 0.979, -0.178, 0.593, 0.357, 1.493, 2, wall)
      box(roof, x, 1.341, -0.178, 0.656, 0.043, 1.546)
      // Latched filling hatch on each vault shoulder.
      box(woodDark, x, 1.382, 0.197, 0.47, 0.052, 0.535)
      line(6, 0.452, (u) => box(vary(oak), x + u, 1.421, 0.197, 0.07, 0.038, 0.493))
      for (const t of sides) box(bronze, x, 1.444, 0.197 + 0.169 * t, 0.455, 0.022, 0.037)
      rod(iron, [x - 0.083, 1.474, 0.181], [x + 0.083, 1.474, 0.181], 0.019)
      for (const t of sides) box(iron, x + 0.083 * t, 1.454, 0.181, 0.029, 0.063, 0.036)
      for (let j = 0; j < 3; j++) {
        const z = 0.511 - j * 0.647
        box(wall, 1.088 * sign, 0.554, z, 0.122, 0.927, 0.172, 0, 0, sign * 0.137)
        box(cream, 1.034 * sign, 1.019, z, 0.165, 0.065, 0.214)
      }
      place(x, 1.23, -0.567, 0, () => windcatcher(0, 0, sign > 0 ? 0.903 : 0.665))
      louvre(x, 0.744, 0.642, 0.29, 0.2)
      box(trim, x, 0.483, 0.641, 0.408, 0.027, 0.039)
      basket(x, 0.095, 0.882, 0.305, straw)
      box(wood, sign * 0.445, 0.958, 0.647, 0.25, 0.043, 0.099)
      lamp(sign * 0.354, 0.934, 0.647, 0.754)
    }
    vault(0, 0.944, -0.161, 0.427, 0.45, 0.155, 1.589, wall, 7)
    box(woodDark, 0, 0.677, -0.879, 0.867, 1.17, 0.113)
    screen(0, 0.583, -0.813, 0.563, 0.8, true)
    for (const t of sides) box(wood, t * 0.14, 0.847, -0.762, 0.164, 0.23, 0.012)
    place(0, 0, -0.93, PI, () => louvre(0, 0.772, 0, 0.57, 0.261))
    for (let j = 0; j < 5; j++) {
      const h = 0.075 + j * 0.064
      box(stone, 0, 0.095 + h / 2, -0.392 + j * 0.181, 0.871, h, 0.182)
    }
    box(cream, 0, 0.29, 0.502, 0.86, 0.39, 0.227)
    for (let j = 0; j < 4; j++) {
      const h = 0.31 - j * 0.078
      box(stone, 0, 0.095 + h / 2, 0.668 + 0.117 * j, 0.838, h, 0.12)
    }
    for (const s of sides) box(blue, s * 0.487, 0.493, 0.67, 0.308, 0.055, 0.169)
  }
  function iceCellar() {
    base(0, 0, -0.081, 2.237, 0.18, 1.915, 2)
    const z = -0.381
    for (const s of sides) base(0.866 * s, 0.18, z, 0.224, 0.567, 1.546, 3)
    vault(0, 0.747, z, 0.754, 0.628, 0.236, 1.551, stone, 7, 19)
    // A continuous deep snow mantle over the voussoirs. Split the doors
    // at the jambs to expose the stacks on raised, drained timber racks.
    vault(0, 0.747, z, 0.983, 0.853, 0.085, 1.474, ice, 1, 21)
    // A small closable vent sits over the rear of the ice chamber.
    place(0, 1.614, -0.737, 0, () => {
      box(slate, 0, 0.043, 0, 0.596, 0.101, 0.447)
      box(wood, 0, 0.171, 0, 0.519, 0.214, 0.365)
      box(woodDark, 0, 0.295, 0, 0.495, 0.058, 0.391)
      for (const s of sides)
        place(0, 0.177, s * 0.186, s > 0 ? 0 : PI, () => louvre(0, 0, 0, 0.419, 0.121))
      for (const s of sides) {
        box(woodDark, s * 0.153, 0.325, 0, 0.365, 0.036, 0.542, 0, 0, -s * 0.287)
        box(ice, s * 0.153, 0.371, 0, 0.36, 0.068, 0.546, 0, 0, -s * 0.287)
      }
    })
    box(woodDark, 0, 0.792, -1.086, 1.516, 1.231, 0.118)
    place(0, 0.17, -1.15, PI, () => louvre(0, 0.846, 0, 0.649, 0.241))
    line(13, 1.401, (x) => box(vary(wood), x, 0.793, -1.153, 0.101, 1.16, 0.029))
    for (const s of sides) {
      box(wood, 0.683 * s, 0.629, 0.368, 0.118, 0.894, 0.128)
      beam(wood, [s * 0.681, 0.875, 0.372], [s * 0.283, 1.261, 0.372], 0.079)
      place(0.684 * s, 0.18, 0.423, -s * 1.353, () => {
        const x = -s * 0.239
        box(woodDark, x, 0.421, 0, 0.481, 0.842, 0.047)
        line(5, 0.47, (u) => box(vary(oak), x + u, 0.421, 0.029, 0.088, 0.815, 0.028))
        for (const y of [0.125, 0.691]) box(iron, x, y, 0.048, 0.497, 0.056, 0.026)
        hoop(iron, [x - 0.17 * s, 0.423, 0.076], axleX, axleY, 0.047, 0.008, 12)
        rod(iron, [x - 0.17 * s, 0.47, 0.009], [x - 0.17 * s, 0.47, 0.082], 0.012)
      })
    }
    place(0, 0.18, -0.659, 0, () => worktable(1.39, 0.569, 0.159))
    const frost = material('glass', 0x89bfd7)
    for (let row = 0; row < 3; row++)
      line(4, 1.377, (u) => {
        const y = 0.338 + 0.206 * row
        box(vary(frost, 0.081), u, y + 0.102, -0.615, 0.329, 0.206, 0.441)
        box(ice, u, y + 0.18, -0.391, 0.306, 0.012, 0.027)
      })
    box(wood, 0, 1.126, 0.379, 1.05, 0.076, 0.133)
    lamp(0, 1.096, 0.438, 0.655)
    stairs(0, 0.883, 0.18, 0.662)
    // Delivery sled with bent runners, exposed cut ice and a tow loop.
    place(0.817, 0.18, 0.559, 0, () => {
      for (const s of sides) {
        box(woodDark, s * 0.129, 0.041, 0, 0.033, 0.082, 0.788)
        beam(iron, [s * 0.129, 0.034, 0.385], [s * 0.129, 0.174, 0.521], 0.034)
        box(oak, 0, 0.103, 0.206 * s, 0.428, 0.051, 0.299)
        beam(hemp, [s * 0.129, 0.173, 0.519], [0, 0.277, 0.631], 0.016)
      }
      box(frost, 0, 0.281, 0, 0.382, 0.309, 0.618)
      for (const t of sides) {
        box(hemp, 0, 0.441, t * 0.185, 0.401, 0.021, 0.031)
        for (const s of sides) box(hemp, s * 0.196, 0.273, t * 0.185, 0.019, 0.344, 0.031)
      }
    })
    woodpile(-0.882, 0.18, 0.639, 0.393, 0.362, 0, true)
    for (const s of sides) {
      // Side buttresses carry lateral thrust and form a drip course.
      box(wood, 0.994 * s, 0.706, -0.381, 0.11, 0.105, 1.589)
      for (const t of [-0.921, -0.357, 0.231])
        box(stone, 1.025 * s, 0.451, t, 0.103, 0.558, 0.14, 0, 0, s * 0.143)
    }
  }
  function jadeTreasury() {
    terrace(0.374, 1.251, 3)
    stairs(0, 0.832, 0.374, 0.67)
    portico(0, 0.374, -0.133, 1.348, 1.197, 1.517, 0.476)
    box(woodDark, 0, 2.338, -0.133, 0.812, 0.544, 0.766)
    corners((s, t) => bracket(0.318 * s, 2.493, -0.133 + t * 0.319, t > 0 ? 0 : PI))
    cover(0, 2.563, -0.133, 1.472, 1.338, 0.529, true)
    cardinal(0, 2.457, -0.133, 0.812, 0.766, (w) => {
      screen(0, 0, 0.009, w * 0.61, 0.124)
    })
    place(0, 0.374, -0.731, PI, () => {
      box(paint, 0, 0.704, 0, 1.385, 1.402, 0.083)
      for (const s of sides) {
        box(woodDark, 0.53 * s, 0.697, 0.039, 0.069, 1.387, 0.057)
        box(wood, 0, 0.704 + s * 0.506, 0.046, 1.295, 0.064, 0.078)
      }
      rose(0, 0.754, 0.04, 0.342)
    })
    // Storage doors fold behind the side bars. The jewel sits in
    // an open retainer, with a clear sight line between the front gates.
    for (const s of sides) {
      place(0.674 * s, 0.374, -0.133, (s * PI) / 2, () => {
        for (const y of [0.154, 1.19]) box(wood, 0, y, 0, 1.207, 0.088, 0.095)
        line(9, 1.101, (u) => rod(brass, [u, 0.156, 0], [u, 1.189, 0], 0.016))
        box(paint, 0, 0.698, 0, 0.25, 0.25, 0.037, 0, 0, PI / 4)
        rock(jade, 0, 0.698, 0.055, 0.194, 0.221, 0.113)
      })
      place(0.657 * s, 0.374, 0.463, -s * 1.48, () => {
        box(paint, -s * 0.226, 0.59, 0, 0.45, 1.18, 0.052)
        for (const y of [0.212, 0.937]) box(brass, -s * 0.226, y, 0.035, 0.447, 0.046, 0.03)
        line(3, 0.347, (u) => box(bronze, -s * 0.226 + u, 0.587, 0.037, 0.035, 1.163, 0.019))
      })
      lamp(0.514 * s, 1.779, 0.512, 0.768)
    }
    cyl(stone, 0, 0.374, -0.179, 0.418, 0.137, 0.334, 8)
    cyl(paint, 0, 0.511, -0.179, 0.321, 0.169, 0.397, 8)
    cyl(brass, 0, 0.678, -0.179, 0.409, 0.064, 0.419, 8)
    lathe(
      jade,
      0,
      0.742,
      -0.179,
      [
        [0, 0],
        [0, 0.085],
        [0.203, 0.271],
        [0.519, 0.235],
        [0.775, 0],
      ],
      6,
    )
    cyl(lit, 0, 0.763, -0.179, 0.133, 0.041, 0.141, 12)
    hoop(brass, [0, 1.125, -0.179], axleX, axleY, 0.405, 0.025)
    for (const s of sides) beam(bronze, [s * 0.204, 0.726, -0.179], [s * 0.389, 1.14, -0.179], 0.047)
  }

  function firemouth(x, y, z, w, h) {
    place(x, y, z, 0, () => {
      const r = w / 2
      box(black, 0, h * 0.49, -0.117, w, h, 0.087)
      box(fire, 0, h * 0.39, -0.066, w * 0.887, h * 0.699, 0.036)
      vault(0, h, 0, r, r * 0.776, 0.094, 0.234, tone(sienna, 0.78), 1, 11)
      for (const s of sides) base((r + 0.045) * s, 0, 0, 0.096, h, 0.227, 3, tone(sienna, 0.744))
      box(iron, 0, h - 0.016, 0.093, w + 0.139, 0.035, 0.044)
      box(slate, 0, 0.02, 0.058, w + 0.218, 0.05, 0.269)
      line(6, w, (u) => box(iron, u, h * 0.478, 0.09, 0.018, h, 0.025))
      for (const s of sides) beam(woodDark, [s * 0.024, 0.07, 0.054], [s * 0.102, 0.066, 0.386], 0.077)
    })
  }
  function climbingKiln() {
    base(0, 0, 0, 2.363, 0.144, 2.187, 2)
    const brick = material('stone', 0xad5b41)
    const x = -0.289
    // Ascending firing chambers share a rear flue. The unfired stock
    // and the tiers of finished celadon have separate work surfaces.
    for (let j = 0; j < 3; j++) {
      const z = 0.483 - 0.491 * j,
        y = 0.515 + j * 0.269
      base(x, 0.144, z, 1.064, y - 0.144, 0.495, j + 2, brick)
      vault(x, y, z, 0.416, 0.377, 0.138, 0.491, brick, 3, 15)
      rod(slate, [x, y - 0.018, z - 0.215], [x, y - 0.018, z + 0.216], 0.426, 23)
      box(brick, x, y - 0.051, z, 0.991, 0.098, 0.497)
      for (const s of sides) {
        box(slate, x + 0.521 * s, (y + 0.148) / 2, z, 0.089, y - 0.144, 0.114)
        rod(iron, [x + 0.506 * s, y - 0.134, z], [x + 0.587 * s, y - 0.134, z], 0.054)
        rod(fire, [x + 0.582 * s, y - 0.134, z], [x + 0.59 * s, y - 0.134, z], 0.031)
      }
    }
    chimney(x, -0.907, 2.175)
    firemouth(x, 0.144, 0.853, 0.46, 0.347)
    place(0.767, 0.144, -0.05, PI / 2, () => {
      worktable(1.586, 0.524, 0.421)
      for (const s of sides) box(wood, s * 0.741, 0.871, -0.184, 0.044, 1.038, 0.048)
      for (let j = 0; j < 2; j++) {
        box(oak, 0, 0.894 + 0.44 * j, -0.106, 1.574, 0.036, 0.318)
        line(5, 1.409, (u, i) =>
          vessel(u, 0.912 + 0.44 * j, -0.11, 0.221 + (i % 3) * 0.054, i === j ? cream : blue),
        )
      }
      line(4, 1.317, (u) => vessel(u, 0.421, 0.021, 0.356, sienna))
    })
    woodpile(-1.002, 0.144, -0.066, 0.677, 0.259, -PI / 2, true)
    box(paint, 0.763, 0.59, 0.759, 0.438, 0.106, 0.038)
    for (const s of sides) box(brass, 0.763 + 0.161 * s, 0.591, 0.781, 0.044, 0.044, 0.02, 0, 0, 0.785)
  }
  function glassworks() {
    base(0, 0, 0, 2.399, 0.142, 2.139, 2)
    furnace(-0.411, 0.142, -0.271, 1.186, 1.326)
    dome(-0.411, 1.47, -0.271, 0.273)
    chimney(-0.876, -0.797, 1.803)
    // A brass hood with a clear blowing lane. Suspended gathers rest
    // against the upper forks rather than floating beside the annealer.
    place(0.68, 0.142, -0.211, 0, () => {
      worktable(0.721, 0.983, 0.437)
      corners((s, t) => box(woodDark, 0.316 * s, 0.651, t * 0.429, 0.054, 1.302, 0.049))
      box(trim, 0, 1.299, 0, 0.821, 0.072, 1.072)
      dome(0, 1.372, 0, 0.361)
      for (const y of [0.514, 0.942]) box(bronze, 0, y, -0.224, 0.673, 0.044, 0.064)
      line(4, 0.584, (u, i) => {
        rod(bronze, [u, 0.473, -0.188], [u, 1.18, -0.188], 0.018, 9)
        rock(i % 2 ? jade : blue, u, 0.498, -0.188, 0.127, 0.149, 0.112)
        rod(iron, [u, 0.898, -0.235], [u, 0.898, -0.153], 0.016)
        rod(iron, [u, 0.898, -0.149], [u, 0.957, -0.149], 0.015)
      })
      line(3, 0.617, (x, i) => vessel(x, 0.437, 0.209, 0.199 + 0.036 * i, i === 0 ? glass : jade))
    })
    place(0.427, 0.142, 0.772, 0, () => {
      worktable(1.264, 0.384, 0.321)
      for (let j = 0; j < 5; j++) {
        const x = -0.483 + 0.242 * j
        vessel(x, 0.321, 0.004, 0.237 + 0.093 * (j % 2), j % 2 ? jade : blue)
      }
    })
    crate(-0.903, 0.142, 0.787, 0.391)
    basket(-0.897, 0.544, 0.79, 0.255, cream)
  }
  function charcoalKiln() {
    base(0, 0, -0.074, 2.376, 0.151, 2.07, 2)
    const x = -0.23,
      z = -0.199
    const ash = material('stone', 0x695949)
    lathe(
      ash,
      x,
      0.15,
      z,
      [
        [0, 0.73],
        [0.368, 0.746],
        [0.631, 0.66],
        [0.855, 0.509],
        [0.992, 0.296],
        [1.04, 0.061],
        [1.047, 0],
      ],
      26,
    )
    // Turf and charcoal dust seal an earth clamp. The low vents remain
    // open beneath the snow line at its foot and the cap is removable.
    for (let j = 0; j < 6; j++) {
      const y = 0.241 + 0.151 * j
      const r = 0.717 - 0.415 * (j / 5) ** 2
      circle(22, (a, i) => {
        if (j < 3 && abs(sin(a)) < 0.413 && cos(a) > 0) return
        const b = a + 0.073 * (j % 2)
        rock(
          vary(j === 5 ? stone : ash, 0.282),
          x + r * sin(b),
          y,
          z + r * cos(b),
          0.131 + 0.226 * r,
          0.243,
          0.203,
          i,
        )
      })
    }
    // A side smoke duct connects the clamp to the cold chimney.
    chimney(-0.873, -0.802, 1.617)
    rod(iron, [-0.873, 0.644, -0.802], [x, 0.739, z], 0.136, 14)
    cyl(slate, x, 1.165, z, 0.201, 0.195, 0.154, 13)
    cyl(black, x, 1.358, z, 0.101, 0.015)
    circle(9, (a) => round(ice, x + 0.322 * cos(a), 1.107, z + 0.322 * sin(a), 0.313, 0.167, 0.321))
    for (let j = 0; j < 5; j++) {
      const a = 1.075 + j * 1.035
      const pt = (r, y) => [x + r * sin(a), y, z + r * cos(a)]
      rod(iron, pt(0.592, 0.286), pt(0.949, 0.332), 0.066)
      rod(black, pt(0.947, 0.332), pt(0.957, 0.332), 0.047)
    }
    firemouth(x, 0.151, 0.658, 0.446, 0.328)
    woodpile(0.885, 0.151, -0.249, 0.979, 0.424, PI / 2, true)
    crate(0.834, 0.151, 0.622, 0.452)
    for (let j = 0; j < 24; j++)
      rock(
        vary(black, 0.44),
        0.834 + rand() * 0.361 - 0.18,
        0.621 + 0.091 * rand(),
        0.622 + rand() * 0.312 - 0.157,
        0.144,
        0.145,
        0.122,
        j,
      )
    beam(oak, [0.711, 0.278, 0.779], [0.535, 1.247, 0.484], 0.034)
    box(iron, 0.719, 0.273, 0.792, 0.224, 0.251, 0.041, -0.334, 0, 0.185)
    box(paint, 0.544, 1.253, 0.497, 0.196, 0.057, 0.056, 0, 0, 0.178)
  }
  function elixirCrucible() {
    terrace(0.263, 1.169)
    // A tripod, a seam at the removable lid and paired cast handles
    // distinguish the alchemist's vessel from a masonry furnace.
    circle(3, (a) =>
      place(0, 0.263, 0, a, () => {
        cyl(bronze, 0, 0, 0.587, 0.116, 0.093, 0.09, 8)
        beam(bronze, [0, 0.062, 0.588], [0, 0.594, 0.391], 0.117)
        beam(brass, [0, 0.08, 0.649], [0, 0.536, 0.489], 0.041)
        rock(jade, 0, 0.153, 0.623, 0.098, 0.119, 0.081)
      }),
    )
    cyl(slate, 0, 0.263, 0, 0.394, 0.086, 0.417, 12)
    circle(12, (a) => rock(black, 0.281 * cos(a), 0.364, 0.278 * sin(a), 0.157, 0.151, 0.144))
    circle(8, (a) =>
      cyl(fire, 0.193 * cos(a), 0.331, 0.194 * sin(a), 0.094, 0.221 + 0.131 * rand(), 0, 7),
    )
    lathe(
      bronze,
      0,
      0.574,
      0,
      [
        [0, 0],
        [0, 0.265],
        [0.134, 0.483],
        [0.347, 0.671],
        [0.526, 0.732],
        [0.76, 0.707],
        [0.902, 0.594],
        [1.039, 0.452],
        [1.147, 0.449],
        [1.2, 0.573],
        [1.252, 0.578],
        [1.252, 0],
      ],
      36,
    )
    for (const y of [1.067, 1.292]) cyl(brass, 0, y, 0, 0.744, 0.045, 0.744, 36)
    circle(16, (a, i) =>
      place(0, 1.2, 0, a, () => {
        box(paint, 0, 0, 0.733, 0.141, 0.141, 0.034, 0, 0, PI / 4)
        box(i % 2 ? jade : fire, 0, 0, 0.752, 0.075, 0.075, 0.02, 0, 0, PI / 4)
        rod(brass, [0, -0.121, 0.732], [0, -0.448, 0.511], 0.022)
      }),
    )
    for (const s of sides) {
      hoop(brass, [s * 0.81, 1.515, 0], axleX, axleY, 0.281, 0.045, 24)
      beam(bronze, [s * 0.472, 1.66, 0], [s * 0.665, 1.727, 0], 0.101)
      rock(jade, s * 1.067, 1.571, 0, 0.119, 0.171, 0.169)
    }
    cyl(brass, 0, 1.821, 0, 0.611, 0.059, 0.605, 24)
    dome(0, 1.926, 0, 0.48)
    rock(jade, 0, 2.704, 0, 0.113, 0.192, 0.11)
    for (const s of sides) {
      vessel(0.617 * s, 0.263, 0.614, 0.334, blue)
      vessel(0.612 * s, 0.263, -0.539, 0.33, sienna)
    }
  }

  function waterside() {
    base(0, 0, -0.05, 2.43, 0.074, 2.255, 1)
    box(water, 0, 0.101, -0.05, 2.389, 0.055, 2.21)
    corners((s, t) => {
      const x = 0.679 * s,
        z = 0.641 * t - 0.118
      cyl(stone, x, 0.064, z, 0.129, 0.245, 0.09, 9)
      if (t === 1) box(wood, x, 0.301, -0.119, 0.108, 0.119, 1.825)
      if (s === 1) box(woodDark, 0, 0.325, z, 1.916, 0.074, 0.151)
    })
    line(15, 1.8, (z) => box(vary(oak), 0, 0.382, z - 0.119, 1.922, 0.052, 0.117))
    portico(0, 0.408, -0.119, 1.36, 1.28, 1.211, 0.622)
    stairs(0, 0.756, 0.405, 0.734, 4)
    for (const s of sides) {
      place(s * 0.758, 0.408, -0.119, (s * PI) / 2, () => rail(1.536, 0.286))
      lamp(s * 0.526, 1.518, 0.529, 0.914)
      place(s * 0.526, 0.408, -0.176, (s * PI) / 2, () => worktable(0.91, 0.218, 0.225))
      round(cloth, s * 0.526, 0.675, -0.224, 0.229, 0.093, 0.401)
      // Bronze rain cups lead the eaves into the two water basins.
      const x = s * 0.894
      rod(iron, [x, 0.424, 0.371], [x, 1.681, 0.371], 0.009)
      for (let j = 0; j < 9; j++) cyl(bronze, x, 0.483 + 0.126 * j, 0.371, 0.021, 0.054, 0.056, 8)
      cyl(stone, x, 0.408, 0.371, 0.066, 0.045, 0.082, 9)
      rod(bronze, [x, 0.434, 0.371], [1.052 * s, 0.423, 0.371], 0.022)
      rod(water, [1.052 * s, 0.423, 0.371], [1.054 * s, 0.126, 0.371], 0.013)
    }
    place(0, 0.408, -0.864, PI, () => rail(1.51, 0.31))
    cyl(woodDark, 0, 0.408, -0.206, 0.128, 0.28, 0.075)
    cyl(oak, 0, 0.688, -0.206, 0.297, 0.052, 0.299, 14)
    kettle(0, 0.74, -0.229, 0.784)
    for (const s of sides) cyl(blue, s * 0.196, 0.74, -0.126, 0.034, 0.063, 0.05)
    for (const s of sides) {
      for (let j = 0; j < 4; j++) {
        const x = s * (1.041 + rand() * 0.087),
          z = -0.834 + j * 0.401 + rand() * 0.159
        cyl(vary(leaf), x, 0.126, z, 0.076, 0.014, 0.079, 9)
        if (j === 2) {
          rod(leaf, [x, 0.103, z], [x, 0.342, z], 0.018)
          circle(6, (a) =>
            rock(linen, x + 0.027 * cos(a), 0.323, z + 0.027 * sin(a), 0.052, 0.084, 0.053),
          )
        }
      }
    }
  }
  function desertCourt() {
    base(0, 0, -0.107, 2.276, 0.191, 1.964, 2)
    stairs(0, 0.855, 0.19, 0.914)
    // Four arcades support a lantern dome. The front opening runs all
    // the way down to the rug, without the infill of a decorative arch.
    corners((s, t) => {
      const x = 0.788 * s,
        z = 0.763 * t - 0.111
      base(x, 0.191, z, 0.317, 0.191, 0.322, 1, cream)
      cyl(wall, x, 0.351, z, 0.126, 0.649, 0.106, 12)
      cyl(trim, x, 0.891, z, 0.131, 0.034, 0.131, 12)
      box(cream, x, 1, z, 0.301, 0.13, 0.308)
    })
    cardinal(0, 1.065, -0.111, 1.574, 1.525, (span) => {
      vault(0, 0, 0, span / 2 - 0.121, 0.506, 0.143, 0.221, wall)
      box(woodDark, 0, 0.655, 0, span + 0.283, 0.072, 0.246)
      for (const k of sides)
        beam(wood, [k * (span / 2 - 0.018), -0.065, 0], [k * 0.457, 0.643, 0], 0.074, 0.084)
    })
    box(cream, 0, 1.799, -0.111, 2.128, 0.109, 2.036)
    box(roof, 0, 1.855, -0.111, 2.164, 0.043, 2.074)
    dome(0, 1.92, -0.111, 0.717)
    cyl(brass, 0, 2.726, -0.111, 0.09, 0.057, 0.048)
    cardinal(0, 1.802, -0.111, 2.118, 2.036, (w) => {
      box(trim, 0, -0.009, 0, w, 0.103, 0.035)
      line(17, w, (u, i) =>
        box(i % 2 ? cream : brass, u, -0.009, 0.017, 0.064, 0.064, 0.019, 0, 0, PI / 4),
      )
      line(6, w, (u) => box(wall, u, 0.102, -0.072, 0.153, 0.115, 0.146))
    })
    cyl(trim, 0, 1.876, -0.111, 0.817, 0.048, 0.813, 36)
    circle(24, (a, i) =>
      box(
        i % 2 ? brass : trim,
        0.791 * sin(a),
        1.976,
        -0.111 + 0.791 * cos(a),
        0.063,
        0.064,
        0.029,
        0,
        a,
        0.785,
      ),
    )
    for (const s of sides) lamp(s * 0.602, 1.471, 0.659, 0.873)
    lamp(0, 1.754, -0.111, 1.251)
    rug(0, 0.191, 0.015, 1.239, 1.374)
    for (const s of sides)
      place(0.569 * s, 0.212, -0.176, PI / 2, () => {
        box(cloth, 0, 0.074, 0, 0.988, 0.154, 0.281)
        line(3, 0.928, (u, i) => round(i % 2 ? linen : hemp, u, 0.191, 0, 0.328, 0.14, 0.294))
      })
    cyl(woodDark, 0, 0.212, -0.24, 0.142, 0.16, 0.116, 8)
    cyl(brass, 0, 0.372, -0.24, 0.293, 0.043, 0.313, 8)
    vessel(0, 0.415, -0.254, 0.213, blue)
    for (const s of sides) cyl(jade, 0.161 * s, 0.415, -0.144, 0.038, 0.091, 0.046)
    vessel(-0.971, 0.191, 0.29, 0.451, roof)
  }
  function warmingHut() {
    base(0, 0, -0.051, 2.143, 0.205, 1.801, 2)
    stairs(0, 0.846, 0.205, 0.693)
    portico(0, 0.205, -0.135, 1.783, 1.353, 1.209, 0.521)
    // Split-log windbreak, with a high opening below the eaves.
    for (let i = 0; i < 11; i++) {
      const y = 0.26 + 0.102 * i,
        w = 0.973 + 0.062 * (i % 2)
      rod(vary(wood), [-w, y, -0.814], [w, y, -0.814], 0.055, 9)
      for (const s of sides) {
        const end = i < 7 ? 0.519 : -0.206
        rod(vary(oak), [0.895 * s, y, -0.933], [0.895 * s, y, end], 0.055, 9)
        rod(woodDark, [0.895 * s, y, end - 0.005], [0.895 * s, y, end + 0.005], 0.028)
      }
    }
    place(0, 0, -0.868, PI, () => louvre(0, 1.074, 0, 0.66, 0.255))
    woodpile(0.225, 0, -1.072, 0.957, 0.339, PI, true)
    for (const s of sides) {
      place(0.641 * s, 0.205, -0.084, PI / 2, () => worktable(1.157, 0.296, 0.261))
      lamp(0.757 * s, 1.319, 0.543, 0.849)
    }
    // A closed stove with a guarded flue and brass damper. One end of
    // each footplate remains visible beyond the barrel.
    box(slate, 0, 0.239, -0.296, 0.694, 0.071, 0.762)
    for (const i of sides) box(iron, 0.13 * i, 0.319, -0.302, 0.059, 0.093, 0.485)
    cyl(iron, 0, 0.361, -0.302, 0.239, 0.381, 0.225, 18)
    for (const y of [0.367, 0.718]) cyl(black, 0, y, -0.302, 0.255, 0.04, 0.256, 18)
    box(iron, 0, 0.543, -0.078, 0.331, 0.248, 0.079)
    box(fire, 0, 0.536, -0.036, 0.252, 0.151, 0.021)
    line(6, 0.247, (x) => box(black, x, 0.542, -0.022, 0.016, 0.179, 0.019))
    rod(brass, [0.137, 0.633, -0.046], [0.137, 0.633, 0.034], 0.018)
    cyl(iron, 0, 0.74, -0.438, 0.071, 1.672, 0.069)
    for (const y of [1.133, 2.208, 2.351]) cyl(bronze, 0, y, -0.438, 0.087, 0.033)
    cyl(slate, 0, 2.412, -0.438, 0.154, 0.081, 0.035)
    kettle(0, 0.758, -0.201, 0.801)
  }
  function chimePavilion() {
    terrace(0.39, 1.25, 4)
    portico(0, 0.39, 0, 1.326, 1.271, 1.477, 0.62)
    // A pierced bronze spire keeps the wind crown open above the roof.
    cyl(brass, 0, 2.55, 0, 0.098, 0.232, 0.043, 12)
    for (const s of sides) hoop(brass, [0, 2.954, 0], [0.707, 0, s * 0.707], axleY, 0.219, 0.014, 24)
    lathe(
      jade,
      0,
      2.865,
      0,
      [
        [0, 0],
        [0.117, 0.078],
        [0.196, 0],
      ],
      6,
    )
    cyl(hemp, 0, 3.022, 0, 0.008, 0.162)
    cyl(brass, 0, 3.158, 0, 0.061, 0.13, 0)
    for (const s of sides) {
      place(s * 0.721, 0.39, 0, (s * PI) / 2, () => rail(1.403, 0.308))
      // Hollow bells hang at different lengths on a shared rail.
      place(s * 0.667, 0.39, 0, (s * PI) / 2, () => {
        box(wood, 0, 1.248, 0, 1.295, 0.049, 0.052)
        line(7, 1.064, (u, i) => {
          const len = 0.254 + i * 0.061
          rod(hemp, [u, 1.247, 0], [u, 1.049 - len, 0], 0.008)
          lathe(
            i % 2 ? bronze : brass,
            u,
            1.114,
            0,
            [
              [0, 0],
              [0, 0.037],
              [-0.041, 0.048],
              [-len, 0.048],
              [-len - 0.029, 0.061],
              [-len - 0.029, 0.05],
              [-len, 0.036],
              [-0.061, 0.036],
              [-0.057, 0],
            ],
            10,
          )
          rock(jade, u, 1.055 - len, 0, 0.055, 0.091, 0.053)
        })
      })
      lamp(0.517 * s, 1.777, 0.635, 0.882)
      box(oak, s * 0.66, 1.586, 0.712, 0.049, 0.042, 0.381)
      rod(hemp, [s * 0.66, 1.588, 0.887], [s * 0.66, 0.895, 0.887], 0.009)
      lathe(
        brass,
        s * 0.66,
        1.337,
        0.887,
        [
          [0, 0],
          [0, 0.047],
          [-0.082, 0.082],
          [-0.176, 0.092],
          [-0.21, 0.126],
          [-0.21, 0.096],
          [-0.14, 0.071],
          [-0.1, 0],
        ],
        12,
      )
      rock(jade, s * 0.66, 1.088, 0.887, 0.061, 0.108, 0.059)
      box(cloth, s * 0.66, 0.84, 0.887, 0.071, 0.385, 0.017, 0, 0, -s * 0.095)
      box(blue, s * 0.66, 0.747, 0.897, 0.049, 0.057, 0.014, 0, 0, 0.785)
    }
    place(0, 0.39, -0.669, PI, () => rail(1.45, 0.224))
    stairs(0, 0.841, 0.39, 0.637)
    place(0, 0.39, 0.054, 0, () => worktable(0.975, 0.344, 0.261))
    box(woodDark, 0, 0.691, 0.05, 0.915, 0.083, 0.216)
    for (const s of sides) box(brass, 0.385 * s, 0.74, 0.05, 0.03, 0.038, 0.204)
    line(7, 0.177, (z) => rod(linen, [-0.413, 0.754, z + 0.05], [0.413, 0.754, z + 0.05], 0.004, 5))
    round(cloth, 0, 0.462, -0.343, 0.498, 0.172, 0.346)
  }

  // The frame is built around the glass. Light reaches both sides of the
  // partition without clipping a second pane onto a solid wall.
  function lightFrame(w, h, panels = 2) {
    const low = 0.218,
      top = h - 0.167,
      center = (low + top) / 2
    box(snow ? wood : wall, 0, low / 2, 0, w, low, 0.069)
    box(snow ? oak : wall, 0, h - 0.068, 0, w, 0.136, 0.067)
    for (const y of [low, top]) box(woodDark, 0, y, 0, w + 0.024, 0.06, 0.112)
    line(panels, w, (x) => {
      const span = w / panels
      box(pane, x, center, 0, span - 0.03, top - low, 0.023)
      line(3, span, (u) => box(oak, x + u, center, 0, 0.013, top - low, 0.049))
      for (const s of sides) box(wood, x, center + s * (top - low) * 0.239, 0, span, 0.026, 0.062)
      if (dune)
        for (const s of sides)
          beam(
            trim,
            [x - span * 0.48, center - s * (top - low) * 0.236, 0.03],
            [x + span * 0.48, center + s * (top - low) * 0.236, 0.03],
            0.017,
          )
      else if (sky || river) box(trim, x, center, 0.025, 0.117, 0.117, 0.022, 0, 0, PI / 4)
    })
    for (let i = 0; i <= panels; i++) box(wood, w * (i / panels - 0.5), h / 2, 0, 0.048, h, 0.09)
    if (snow) box(ice, 0, low + 0.036, 0.067, w, 0.019, 0.069)
  }
  function doorway(w, h, angle = 1.33) {
    for (const s of sides) {
      const x = s * w * 0.5
      box(woodDark, x, h / 2, 0, 0.064, h, 0.105)
      place(x, 0, 0.025, -s * angle, () => {
        const u = -s * w * 0.24
        box(sky ? paint : wood, u, h * 0.494, 0, w * 0.48, h * 0.977, 0.041)
        line(5, w * 0.46, (a) =>
          box(vary(sky ? paint : oak), u + a, h * 0.49, 0.026, w * 0.086, h * 0.939, 0.017),
        )
        for (const y of [0.137, 0.756, 0.917]) {
          box(woodDark, u, y * h, 0.035, w * 0.496, 0.043, 0.027)
          for (const i of sides) box(brass, u + i * w * 0.197, y * h, 0.057, 0.023, 0.022, 0.017)
        }
        rod(bronze, [u * 1.59, h * 0.463, 0.03], [u * 1.59, h * 0.463, 0.089], 0.029, 11)
        hoop(brass, [u * 1.59, h * 0.423, 0.082], axleX, axleY, 0.039, 0.007, 12)
      })
    }
    box(wood, 0, h + 0.018, 0, w + 0.161, 0.067, 0.136)
  }
  // A row of framed glazing on each face of a solid rear bay, with
  // an interior shelf below the window and a deep exterior drip sill.
  function rearBay(w, h, windows = 2) {
    lightFrame(w, h, windows)
    box(woodDark, 0, 0.196, -0.094, w - 0.041, 0.039, 0.184)
    box(wood, 0, h - 0.103, 0.093, w + 0.067, 0.045, 0.198, 0.196)
    for (const s of sides)
      beam(oak, [s * w * 0.376, h - 0.287, 0], [s * w * 0.376, h - 0.127, 0.157], 0.033)
  }
  function clothPanel(tint, p, q, r, s) {
    quad(tint, p, q, r, s)
    quad(tint, s, r, q, p)
  }
  function drapes(x, y, z, half, h, width) {
    for (const s of sides) {
      const p = (u, t) => {
        const pinch = Math.sin(t * PI)
        const a = half - width * u * (1 - 0.714 * pinch)
        return [x + s * a, y + h * (1 - t), z + 0.031 * cos(u * PI * 10) + 0.027 * pinch]
      }
      for (let i = 0; i < 14; i++)
        for (let j = 0; j < 6; j++) {
          const a = p(i / 14, j / 6),
            b = p((i + 1) / 14, j / 6),
            c = p((i + 1) / 14, (j + 1) / 6),
            d = p(i / 14, (j + 1) / 6)
          clothPanel(tone(cloth, 0.94 + 0.176 * cos(i * 2.167)), a, b, c, d)
          if (j === 5) beam(brass, d, c, 0.011)
          if (i === 13) beam(linen, b, c, 0.009)
        }
      box(brass, x + s * (half - width * 0.143), y + 0.5 * h, z + 0.025, width * 0.317, 0.037, 0.079)
    }
  }
  function bed(x, y, z, w, d) {
    place(x, y, z, 0, () => {
      worktable(w, d, 0.181)
      box(linen, 0, 0.217, 0, w - 0.038, 0.086, d - 0.012)
      round(cream, 0, 0.292, -0.347 * d, w * 0.814, 0.123, d * 0.211)
      box(cloth, 0, 0.269, 0.117 * d, w + 0.019, 0.054, d * 0.639)
      for (const s of sides) {
        box(cloth, s * w * 0.498, 0.209, 0.117 * d, 0.035, 0.148, d * 0.638)
        box(linen, 0, 0.297, d * (0.117 + 0.241 * s), w + 0.032, 0.012, 0.039)
      }
    })
  }
  function incense(x, y, z, r = 0.132) {
    cyl(bronze, x, y, z, r * 0.618, 0.04, r * 0.44)
    cyl(brass, x, y + 0.039, z, r * 0.508, 0.079, r)
    cyl(slate, x, y + 0.118, z, 0.856 * r, 0.009)
    for (const i of [-1, 0, 1]) {
      const q = [x + i * 0.049, y + 0.383, z]
      rod(sienna, [x + i * 0.021, y + 0.122, z], q, 0.008, 6)
      rod(fire, q, plus(q, 0.02), 0.009, 6)
    }
  }

  function canalHouse() {
    // The service door opens on the laundry landing. The back room sits
    // on a masonry bank while the front edge of the deck stands on piles.
    base(0, 0, -0.336, 2.082, 0.273, 1.589, 3)
    box(water, 0, 0.067, 0.828, 2.391, 0.133, 0.808)
    for (const s of sides) {
      box(stone, 1.139 * s, 0.091, 0.807, 0.114, 0.183, 0.898)
      box(woodDark, 0, 0.227, 0.603 + s * 0.148, 2.106, 0.083, 0.089)
      for (const t of sides) cyl(woodDark, t * 0.872, 0.057, 0.603 + s * 0.148, 0.062, 0.181)
    }
    line(16, 2.086, (x) => box(vary(oak), x, 0.285, 0.598, 0.126, 0.041, 0.668))
    const h = 1.166 + v * 0.031
    portico(0, 0.273, -0.314, 1.741, 1.201, h, 0.475)
    place(0, 0.273, -0.9, PI, () => rearBay(1.702, h - 0.105, 4))
    for (const s of sides) {
      place(s * 0.866, 0.273, -0.309, (s * PI) / 2, () => {
        // Stepped fire walls and individually capped courses.
        box(wall, 0, h * 0.455, 0, 1.191, h * 0.91, 0.098)
        for (let i = -2; i <= 2; i++) {
          const level = h + 0.519 - abs(i) * 0.131
          box(wall, i * 0.244, level * 0.5, 0, 0.246, level, 0.136)
          box(roof, i * 0.244, level, 0, 0.288, 0.053, 0.193)
          line(4, 0.239, (x) =>
            rod(
              trim,
              [i * 0.244 + x, level + 0.031, -0.093],
              [i * 0.244 + x, level + 0.031, 0.093],
              0.015,
            ),
          )
        }
        shutters(0, 0.562, 0.073, 0.415, 0.432)
        plantingBox(0, 0.249, 0.075, 0.55)
      })
      place(0.602 * s, 0.273, 0.28, 0, () => lightFrame(0.505, h - 0.104, 1))
      lamp(0.433 * s, h + 0.179, 0.331, 0.71)
      place(0.921 * s, 0.304, 0.609, (s * PI) / 2, () => rail(0.553, 0.198))
    }
    place(0, 0.305, 0.28, 0, () => doorway(0.688, 0.916))
    place(0, 0.273, -0.67, 0, () => worktable(0.922, 0.354, 0.341))
    kettle(-0.136, 0.614, -0.668, 0.881)
    vessel(0.192, 0.614, -0.657, 0.224, blue)
    // Bamboo drying poles and wash tub are offset from the stair.
    for (const s of sides) box(wood, -0.539 + 0.275 * s, 0.755, 0.741, 0.034, 0.901, 0.034)
    rod(oak, [-0.898, 1.178, 0.737], [-0.192, 1.178, 0.737], 0.021)
    for (let i = 0; i < 3; i++) {
      const x = -0.691 + i * 0.162
      box(i === 1 ? cloth : linen, x, 0.954, 0.749, 0.137, 0.458, 0.022)
      box(hemp, x, 0.752, 0.761, 0.139, 0.024, 0.012)
      box(wood, x, 1.168, 0.754, 0.019, 0.069, 0.043)
    }
    lathe(
      oak,
      0.648,
      0.305,
      0.723,
      [
        [0, 0],
        [0, 0.139],
        [0.175, 0.162],
        [0.175, 0.142],
        [0.067, 0.117],
        [0.067, 0],
      ],
      15,
    )
    cyl(water, 0.648, 0.414, 0.723, 0.134, 0.021)
    for (const h of [0.334, 0.449])
      hoop(bronze, [0.648, h, 0.723], axleX, axleZ, 0.135 + 0.118 * (h - 0.305), 0.009, 16)
    base(0.033, 0, 1.021, 0.526, 0.234, 0.214, 2)
    base(0.033, 0, 1.171, 0.565, 0.174, 0.12, 1)
    for (const s of sides) {
      const x = 0.866 * s
      cyl(woodDark, x, 0, 0.906, 0.045, 0.462)
      cyl(oak, x, 0.454, 0.906, 0.059, 0.037)
      for (const y of [0.334, 0.357, 0.38]) cyl(hemp, x, y, 0.906, 0.058, 0.019)
    }
  }
  function guestHouse() {
    base(0, 0, 0, 2.294, 0.128, 2.218, 1)
    // The exterior stair serves a guest room above the shaded porch.
    const cx = -0.262
    box(wall, cx, 0.673, -0.208, 1.441, 1.098, 1.393)
    place(cx, 0.128, -0.906, PI, () => rearBay(1.374, 1.068, 3))
    place(-0.984, 0.128, -0.203, -PI / 2, () => screen(0, 0.596, 0, 0.626, 0.438))
    arch(cx, 0.132, 0.492, 0.469, 0.876)
    for (const s of sides) {
      const x = cx + s * 0.586
      box(cream, x, 0.457, 0.763, 0.186, 0.659, 0.204)
      box(blue, x, 0.752, 0.763, 0.237, 0.057, 0.245)
      box(wall, x, 0.615, 0.595, 0.192, 0.974, 0.216)
      screen(cx + 0.476 * s, 0.693, 0.493, 0.23, 0.343)
    }
    vault(cx, 0.785, 0.74, 0.492, 0.32, 0.118, 0.257, wall, 1, 13)
    box(wall, cx, 1.203, -0.034, 1.489, 0.118, 1.796)
    box(trim, cx, 1.238, -0.034, 1.537, 0.041, 1.854)
    lamp(cx, 1.129, 0.78, 0.561)
    rug(cx, 0.128, 0.788, 0.769, 0.582)
    box(cloth, cx, 0.146, 0.788, 0.651, 0.011, 0.146)
    // The parapet stops short of the stair landing.
    for (let j = 0; j < 11; j++) {
      const h = (1.134 * (j + 1)) / 11,
        z = 0.864 - j * 0.139
      box(wall, 0.752, 0.128 + h / 2, z, 0.566, h, 0.143)
      box(cream, 0.756, 0.124 + h, z, 0.593, 0.026, 0.163)
      if (j % 2 === 0) box(wood, 1.011, 0.317 + h, z, 0.045, 0.411, 0.047)
    }
    beam(wood, [1.011, 0.617, 0.913], [1.011, 1.665, -0.51], 0.039)
    box(wall, 0.754, 0.692, -0.739, 0.572, 1.138, 0.437)
    for (const y of [0.184, 0.716, 1.212]) box(trim, 0.759, y, -0.945, 0.563, 0.041, 0.041)
    place(0.76, 0.583, -0.963, PI, () => louvre(0, 0.188, 0, 0.322, 0.278))
    place(cx, 1.261, -0.432, 0, () => {
      box(wall, 0, 0.361, -0.156, 1.259, 0.722, 0.641)
      place(0, 0, -0.477, PI, () => screen(0, 0.389, 0, 0.525, 0.331))
      screen(0.219, 0.381, 0.164, 0.519, 0.531, true)
      for (const s of sides)
        place(0.632 * s, 0, -0.156, (s * PI) / 2, () => louvre(0, 0.399, 0, 0.277, 0.269))
      box(cream, 0, 0.74, -0.157, 1.378, 0.079, 0.714)
      dome(0, 0.839, -0.153, 0.329)
      windcatcher(-0.445, -0.167, 1.025)
    })
    place(cx, 1.262, 0.749, 0, () => rail(1.375, 0.192))
    place(-0.957, 1.262, 0.218, -PI / 2, () => rail(1.029, 0.191))
    place(0.414, 1.262, 0.511, PI / 2, () => rail(0.501, 0.191))
    bed(-0.613, 1.262, 0.211, 0.396, 0.842)
    // A removable woven sun screen over the terrace bed.
    for (const x of [-0.917, -0.311]) {
      rod(wood, [x, 1.27, 0.672], [x, 1.986, 0.672], 0.024)
      rod(hemp, [x, 1.983, 0.672], [x, 2.013, -0.242], 0.014)
    }
    canopy(
      7,
      8,
      (u, t) => [-0.92 + 0.615 * u, 2.013 - 0.029 * t - 0.074 * sin(PI * t), -0.234 + 0.909 * t],
      (i, j) => (j === 6 ? blue : i % 2 ? linen : hemp),
    )
    vessel(0.249, 1.262, 0.541, 0.257, blue)
    vessel(-0.943, 0.128, 0.969, 0.311, sienna)
  }
  function mountainHouse() {
    const h = 1.014 + v * 0.047
    room(0, 0, -0.108, 1.748, 1.54, h, 0.616)
    chimney(-0.477, -0.489, 2.028)
    cover(0, h - 0.104, 0.862, 0.92, 0.454, 0.173)
    for (const s of sides) {
      box(wood, s * 0.331, h / 2 + 0.017, 0.984, 0.056, h - 0.211, 0.063)
      cyl(stone, s * 0.331, 0, 0.984, 0.068, 0.163, 0.054, 8)
      beam(oak, [s * 0.331, h - 0.363, 0.992], [s * 0.142, h - 0.123, 0.989], 0.044)
      lamp(0.338 * s, h - 0.163, 0.957, 0.577)
    }
    box(woodDark, 0, h - 0.142, 0.981, 0.856, 0.073, 0.089)
    stairs(0, 0.782, 0.184, 0.566)
    woodpile(-0.729, 0, 0.932, 0.521, 0.326, 0, true)
    // A single-piece sill laps several courses, even when a variant
    // changes the pitch between logs.
    for (const side of sides)
      place(0.843 * side, h * 0.355, -0.108, (side * PI) / 2, () => {
        box(woodDark, 0, -0.025, 0.026, 0.483, 0.078, 0.161)
        box(ice, 0, 0.022, 0.092, 0.508, 0.029, 0.056)
        for (const s of sides) beam(iron, [0.164 * s, -0.119, -0.024], [0.164 * s, -0.053, 0.084], 0.026)
      })
    // The skis are tied to the rack and the tips stop under the eave.
    for (const i of sides) {
      const x = 0.62 + i * 0.054
      const end = [x + 0.164, 0.936, 0.772]
      beam(oak, [x, 0.025, 1.126], end, 0.073, 0.029)
      beam(oak, end, [x + 0.181, 1.041, 0.783], 0.068, 0.031)
      for (const t of [0.263, 0.405, 0.804])
        box(
          i === 1 ? paint : iron,
          x + t * 0.164,
          t,
          0.773 + 0.388 * (1 - t),
          0.082,
          0.05,
          0.062,
          -0.377,
          0,
          -0.182,
        )
    }
    box(woodDark, 0.646, 0.044, 1.112, 0.379, 0.086, 0.145)
    box(wood, 0.763, 0.825, 0.739, 0.278, 0.049, 0.187)
    // Rear fuel hatch, a rack of seasoned timber and a narrow wall eave.
    woodpile(0.003, 0, -1.107, 0.967, 0.264, PI, true)
    box(wood, -0.007, 0.438, -1.091, 1.237, 0.053, 0.363, -0.117)
    box(ice, -0.007, 0.483, -1.091, 1.241, 0.047, 0.359, -0.117)
    for (const s of sides) box(wood, s * 0.558, 0.218, -1.151, 0.046, 0.434, 0.049)
  }
  function cloudHouse() {
    // A balcony wraps around the reading room and a projecting rock spur.
    base(-0.246, 0, -0.255, 1.379, 0.583, 1.213, 4)
    for (const s of sides) {
      const x = s * 0.843
      cyl(stone, x, 0, 0.628, 0.128, 0.604, 0.087, 8)
      beam(wood, [x, 0.213, 0.609], [x, 0.654, 0.022], 0.078)
      beam(wood, [x, 0.213, 0.636], [x, 0.673, 0.876], 0.054)
      box(woodDark, x, 0.61, -0.047, 0.11, 0.123, 1.882)
    }
    for (const x of [-0.683, 0.547]) box(wood, x, 0.604, -0.05, 0.114, 0.125, 1.868)
    line(14, 1.851, (z, i) => {
      if (i < 9) box(vary(oak), 0, 0.692, z - 0.047, 1.92, 0.063, 0.129)
      else {
        box(vary(oak), -0.777, 0.692, z - 0.047, 0.366, 0.063, 0.129)
        box(vary(oak), 0.62, 0.692, z - 0.047, 0.68, 0.063, 0.129)
      }
    })
    portico(-0.156, 0.724, -0.318, 1.287, 1.066, 1.179, 0.623)
    place(-0.156, 0.724, -0.849, PI, () => rearBay(1.281, 1.071, 3))
    for (const s of sides) {
      place(-0.156 + 0.643 * s, 0.724, -0.316, (s * PI) / 2, () => {
        box(wall, 0, 0.53, 0, 1.029, 1.063, 0.073)
        rose(0, 0.562, 0.036, 0.271)
      })
      place(0.919 * s, 0.721, -0.042, (s * PI) / 2, () => rail(1.776, 0.258))
      lamp(-0.156 + 0.49 * s, 1.823, 0.224, 0.887)
      place(-0.156 + 0.479 * s, 0.724, 0.197, 0, () => lightFrame(0.292, 1.074, 1))
    }
    place(-0.156, 0.724, 0.206, 0, () => doorway(0.641, 0.918))
    bed(-0.407, 0.724, -0.396, 0.398, 0.707)
    stairs(-0.157, 0.239, 0.729, 0.601, 8)
    // Timber landing splits at the top of the steps.
    place(0.573, 0.721, 0.832, 0, () => rail(0.691, 0.214))
    place(-0.777, 0.721, 0.832, 0, () => rail(0.318, 0.214))
    vessel(0.704, 0.721, 0.46, 0.28, blue)
    // Exposed strata carry the outer balcony. The pine branches rise
    // alongside the open return, clear of the floorboards.
    for (const [x, z, h] of [
      [0.894, -0.796, 0.578],
      [0.73, -0.325, 0.446],
      [-0.934, -0.694, 0.327],
    ]) {
      cyl(stone, x, 0, z, 0.204, h, 0.173, 7)
      rock(mortar, x, h * 0.58, z, 0.434, h * 0.922, 0.371)
    }
    const branch = [
      [0.941, 0.489, -0.846],
      [1.07, 0.675, -0.957],
      [1.123, 1.05, -1.028],
      [1.021, 1.639, -0.873],
    ]
    for (let j = 1; j < branch.length; j++) rod(woodDark, branch[j - 1], branch[j], 0.058 - 0.009 * j)
    // Layered fans of needles hang from crooked lateral branches.
    for (const [x, y, z, r] of [
      [1.097, 1.648, -0.834, 0.189],
      [1.139, 1.349, -0.607, 0.199],
      [0.939, 1.186, -1.052, 0.164],
      [1.192, 1.029, -0.61, 0.164],
    ]) {
      const fork = [x, y - 0.076, z]
      rod(woodDark, branch[2], fork, 0.026)
      circle(7, (a) => {
        const tip = [x + 0.56 * r * cos(a), y + 0.022 * sin(3 * a), z + 0.76 * r * sin(a)]
        rod(wood, fork, tip, 0.012, 6)
        round(vary(leaf, 0.324), ...tip, r * 0.888, 0.119, r * 1.114, a)
      })
      round(tone(leaf, 1.124), x, y + 0.063, z, r * 1.278, 0.113, r * 1.627)
    }
  }

  // Two sided woven cloth must remain readable from the entrance and
  // from the rear. Sew adjacent strips to shared points on the tension line.
  function canopy(cols, rows, point, color) {
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const p = (u, v) => point((i + u) / cols, (j + v) / rows)
        clothPanel(color(i, j), p(0, 0), p(1, 0), p(1, 1), p(0, 1))
        if (i === 0) beam(hemp, p(0, 0), p(0, 1), 0.014)
        if (i === cols - 1) beam(hemp, p(1, 0), p(1, 1), 0.014)
        if (j === 0) beam(hemp, p(0, 0), p(1, 0), 0.012)
        if (j === rows - 1) beam(hemp, p(0, 1), p(1, 1), 0.012)
      }
    }
  }
  function peg(point, x, z) {
    const hook = [x, 0.12, z]
    rod(woodDark, [x, 0, z], plus(hook, 0.044), 0.028)
    rod(brass, plus(hook, 0.016), plus(hook, 0.031), 0.036)
    rod(hemp, hook, point, 0.009, 6)
  }
  function operaTent() {
    base(0, 0, -0.103, 2.048, 0.229, 1.719, 2)
    line(17, 2.091, (x) => box(vary(oak), x, 0.247, -0.099, 0.119, 0.048, 1.795))
    stairs(0, 0.809, 0.261, 0.896)
    const summit = 1.947 + 0.032 * v
    for (const s of sides) {
      box(woodDark, 0, 1.455, s * 0.741 - 0.114, 1.972, 0.083, 0.073)
      cyl(wood, 0, 1.432, s * 0.741 - 0.114, 0.041, summit - 1.42)
      box(wood, 0.91 * s, 1.451, -0.109, 0.068, 0.081, 1.653)
      for (const t of sides) {
        const x = 0.913 * s,
          z = 0.74 * t - 0.113
        cyl(paint, x, 0.264, z, 0.047, 1.194)
        beam(oak, [x, 1.219, z], [x - s * 0.224, 1.464, z], 0.036)
        beam(wood, [x, 1.443, z], [0, summit - 0.047, z], 0.036)
        peg([x, 1.414, z], 1.236 * s, 1.017 * t - 0.111)
      }
      const clothPt = (u, t) => [
        s * 1.073 * t,
        summit + (1.438 - summit) * t - 0.081 * sin(PI * t) * sin(PI * u) - 0.022 * sin(PI * u),
        1.802 * u - 1.006,
      ]
      canopy(12, 9, clothPt, (i) => (i % 2 ? cloth : linen))
      for (let j = 0; j < 12; j++) {
        const a = clothPt(j / 12, 1),
          b = clothPt((j + 1) / 12, 1)
        clothPanel(j % 2 ? cloth : linen, a, b, plus(b, -0.109), plus(a, -0.109))
      }
      const a = [0, summit, s * 0.901 - 0.105]
      const wing = [1.072, 1.438, a[2]],
        other = [-1.072, 1.438, a[2]]
      tri(cloth, a, wing, other)
      tri(cloth, a, other, wing)
      box(wood, 0, 1.429, a[2], 2.156, 0.083, 0.062)
    }
    for (const s of sides) {
      box(paint, s * 0.859, 0.876, 0.73, 0.076, 1.228, 0.102)
      beam(oak, [s * 0.859, 1.206, 0.728], [s * 0.609, 1.436, 0.719], 0.044)
      lamp(s * 0.711, 1.366, 0.837, 0.864)
    }
    box(woodDark, 0, 1.427, 0.747, 2.123, 0.105, 0.239)
    box(paint, 0, 1.432, 0.891, 1.46, 0.173, 0.056)
    for (let j = -2; j <= 2; j++) box(brass, 0.243 * j, 1.443, 0.924, 0.078, 0.078, 0.017, 0, 0, PI / 4)
    drapes(0, 0.295, 0.697, 0.841, 1.105, 0.423)
    canopy(
      15,
      4,
      (u, t) => [(u - 0.5) * 1.816, 0.27 + 1.173 * t, -0.843 - 0.039 * sin(u * 6 * PI)],
      (i) => (i % 2 ? cloth : tone(cloth, 0.851)),
    )
    rod(brass, [0, summit, -0.967], [0, summit, 0.863], 0.034)
    pennant(0, summit, -0.766, 0.521, true)
    gongStand(-0.539, 0.271, -0.337)
    cyl(woodDark, 0.536, 0.271, -0.354, 0.221, 0.12, 0.131)
    cyl(paint, 0.536, 0.391, -0.354, 0.223, 0.306, 0.239, 18)
    cyl(linen, 0.536, 0.697, -0.354, 0.239, 0.033, 0.239, 18)
    for (const y of [0.408, 0.666]) cyl(brass, 0.536, y, -0.354, 0.241, 0.023, 0.241, 18)
    for (const i of sides)
      rod(oak, [0.417, 0.744, -0.354 + i * 0.149], [0.674, 0.745, -0.354 - i * 0.149], 0.016)
    box(wood, 0, 0.795, -0.838, 0.157, 0.635, 0.099)
    round(linen, 0, 0.791, -0.783, 0.633, 0.638, 0.048)
    hoop(brass, [0, 0.789, -0.762], axleX, axleY, 0.279, 0.018)
    // High stage valance and suspended side curtains leave the playing
    // area open and conceal costume changes from the back.
    for (const s of sides) {
      canopy(
        9,
        5,
        (u, t) => [s * (0.893 + 0.025 * cos(u * TAU * 3)), 0.267 + t * 1.179, -0.859 + 0.925 * u],
        (i, j) => (j === 0 ? hemp : cloth),
      )
      rod(oak, [0.893 * s, 1.426, -0.859], [0.893 * s, 1.426, 0.083], 0.022)
      box(woodDark, 0.917 * s, 0.623, -0.824, 0.051, 0.686, 0.074)
    }
    box(linen, 0, 0.28, 0.189, 0.811, 0.022, 0.483)
    box(cloth, 0, 0.295, 0.189, 0.748, 0.014, 0.436)
    hoop(brass, [0, 0.307, 0.187], axleX, axleZ, 0.148, 0.008)
    box(paint, 0, 0.788, -0.756, 0.321, 0.318, 0.044, 0, 0, PI / 4)
    // A pair of spare costume poles and the robe drying below them.
    // This rail hides the central backing plate of the drum-shaped emblem.
    for (const s of sides) {
      beam(wood, [0.754 * s, 1.454, -0.87], [0.754 * s, 1.244, -1.077], 0.032)
      beam(oak, [0.754 * s, 1.255, -0.878], [0.754 * s, 1.244, -1.077], 0.032)
    }
    rod(oak, [-0.845, 1.239, -1.078], [0.845, 1.239, -1.078], 0.023)
    for (const [x, color] of [
      [-0.335, cloth],
      [0.018, linen],
      [0.376, material('fabric', 0x186c6c)],
    ]) {
      // A gathered skirt hangs freely below the sash.
      canopy(
        12,
        4,
        (u, t) => [
          x + (0.312 - 0.119 * t) * (u - 0.5),
          0.572 + 0.362 * t - 0.014 * cos(u * PI * 8) * (1 - t),
          -1.082 + 0.031 * cos(u * PI * 8) * (1 - 0.62 * t),
        ],
        (i, j) => (j === 0 ? hemp : tone(color, 0.932 + 0.143 * cos(i * PI * 0.667))),
      )
      box(color, x, 1.072, -1.083, 0.226, 0.328, 0.036)
      box(hemp, x, 0.933, -1.096, 0.238, 0.053, 0.058)
      for (const s of sides) {
        beam(color, [x + s * 0.066, 1.198, -1.083], [x + s * 0.142, 1.033, -1.083], 0.081, 0.057)
        beam(s === 1 ? hemp : oak, [x + s * 0.073, 1.222, -1.099], [x, 0.946, -1.109], 0.021)
      }
    }
    // The travelling trunk remains accessible to the troupe backstage.
    for (const s of sides) crate(0.593 * s, 0, -1.092, 0.31)
  }
  function traderTent() {
    base(0, 0, -0.041, 2.313, 0.105, 1.953, 1)
    const shade = material('fabric', 0x51312e)
    const sail = (u, t) => {
      const px = u * 2 - 1
      return [
        px * 1.091,
        1.709 - 0.535 * abs(px) - 0.132 * sin(abs(px) * PI) - 0.136 * sin(t * PI),
        1.875 * t - 1.022,
      ]
    }
    canopy(20, 12, sail, (i) => (i % 5 === 0 ? linen : i % 5 === 1 ? cloth : shade))
    for (const u of [0, 0.5, 1]) {
      for (const t of [0, 1]) {
        const a = sail(u, t)
        rod(wood, [a[0], 0, a[2]], a, u === 0.5 ? 0.044 : 0.031)
        cyl(brass, a[0], a[1], a[2], 0.041, 0.084, 0.018)
        if (u !== 0.5) peg(a, 1.232 * (u * 2 - 1), t ? 1.208 : -1.208)
      }
      for (let j = 0; j < 12; j++) rod(hemp, sail(u, j / 12), sail(u, (j + 1) / 12), 0.013)
    }
    const stripes = (_, j) => (j === 3 || j === 9 ? linen : j % 4 === 0 ? cloth : shade)
    // Bright edge binding is laced to the front rope under the ridge.
    for (let j = 0; j < 20; j++) {
      const a = sail(j / 20, 1),
        b = sail((j + 1) / 20, 1)
      clothPanel(j % 2 ? cloth : hemp, a, b, plus(b, -0.083), plus(a, -0.083))
      beam(brass, plus(a, -0.073), plus(b, -0.073), 0.009)
    }
    canopy(
      20,
      12,
      (u, t) => [sail(u, 0)[0], mix(0.101, sail(u, 0)[1], t), -1.022 + 0.037 * sin(PI * u)],
      stripes,
    )
    for (const s of sides) {
      const back = (u, t) => {
        const x = sail(1, u * 0.681)
        return [s * (x[0] - 0.087 * sin(t * PI)), mix(0.102, x[1], t), x[2]]
      }
      canopy(10, 12, back, stripes)
      const end = back(1, 1)
      rod(wood, [end[0], 0, end[2]], end, 0.023)
      lamp(0.458 * s, 1.327, 0.849, 0.86)
      beam(wood, [0, 1.681, 0.854], [s * 0.454, 1.316, 0.854], 0.026)
      box(cloth, s * 0.847, 0.195, -0.292, 0.308, 0.182, 0.957)
      line(3, 0.839, (z) => round(linen, s * 0.852, 0.321, z - 0.285, 0.337, 0.157, 0.283))
      crate(s * 0.83, 0.105, 0.612, 0.353)
      for (const i of sides) {
        const x = s * 0.829 + i * 0.082
        rod(i > 0 ? hemp : cloth, [x, 0.55, 0.462], [x, 0.55, 0.762], 0.089, 9)
        rod(trim, [x, 0.55, 0.577], [x, 0.55, 0.627], 0.092, 9)
      }
    }
    rug(0, 0.105, -0.293, 1.458, 1.251)
    box(cloth, 0, 0.123, -0.293, 1.123, 0.009, 0.223)
    cyl(wood, 0, 0.12, -0.243, 0.176, 0.199, 0.1, 8)
    cyl(brass, 0, 0.319, -0.243, 0.349, 0.036, 0.349, 12)
    vessel(0, 0.355, -0.246, 0.228, trim)
    for (const s of sides) cyl(jade, s * 0.201, 0.355, -0.225, 0.033, 0.081, 0.047)
    basket(-0.397, 0.105, -0.685, 0.294, straw)
    vessel(0.418, 0.105, -0.696, 0.403, sienna)
    for (const s of sides) {
      const x = s * 0.591
      rod(hemp, [x, 1.321, -0.935], [x, 1.181, -1.07], 0.019)
      rod(wood, [x, 1.153, -1.053], [x, 1.153, -1.122], 0.026)
      rod(oak, [x, 1.181, -1.067], [x, 1.081, -1.152], 0.019)
      box(tone(hemp, 0.573), x, 0.856, -1.097, 0.258, 0.442, 0.161)
      box(hemp, x, 0.956, -1.183, 0.242, 0.08, 0.025)
      box(brass, x, 0.919, -1.188, 0.051, 0.054, 0.031)
    }
  }
  function prospectTent() {
    base(-0.133, 0, -0.068, 1.94, 0.135, 2.093, 1)
    const cx = -0.146
    const roofPt = (s, u, t) => [
      cx + s * 0.898 * t,
      1.546 - 1.179 * t - 0.036 * sin(PI * t) * sin(2 * PI * u) ** 2 - 0.011 * sin(PI * u),
      1.913 * u - 1.047,
    ]
    const canvas = material('fabric', 0xdfcea1)
    for (const s of sides) {
      canopy(
        9,
        9,
        (u, t) => roofPt(s, u, t),
        (i, j) => (j > 6 ? cloth : i % 2 ? canvas : linen),
      )
      for (const row of [0, 0.5, 1]) {
        const ridge = roofPt(s, row, 0),
          foot = roofPt(s, row, 1)
        beam(oak, ridge, foot, 0.04)
        beam(wood, foot, [foot[0], 0.119, foot[2]], 0.039)
        peg(foot, s > 0 ? 0.956 : -1.234, foot[2] + (s > 0 ? 0.108 : -0.087))
      }
      box(cloth, cx + 0.892 * s, 0.245, -0.09, 0.043, 0.24, 1.924)
      // Buckled ridge tarp and the windward roll of snow.
      line(11, 1.929, (u, j) =>
        round(ice, cx + s * 0.877, 0.207 + 0.017 * (j % 3), u - 0.081, 0.163, 0.202, 0.218),
      )
      const edge = cx + s * 0.329
      const corner = roofPt(s, 1, 0.329 / 0.898)
      box(wood, edge, 0.626, 0.833, 0.047, 0.993, 0.047)
      clothPanel(canvas, [edge, 0.133, 0.859], corner, roofPt(s, 1, 1), [cx + s * 0.898, 0.133, 0.859])
      beam(wood, [edge, 1.086, 0.836], [cx, 1.542, 0.836], 0.049)
      clothPanel(cloth, corner, roofPt(s, 1, 0), [cx, 1.021, 0.849], [edge, 1.021, 0.849])
    }
    beam(woodDark, [cx, 1.551, -1.131], [cx, 1.55, 0.947], 0.062)
    box(wood, cx, 1.021, 0.843, 0.717, 0.051, 0.052)
    lamp(cx - 0.224, 1.016, 0.86, 0.791)
    drapes(cx, 0.145, 0.854, 0.315, 0.831, 0.196)
    place(cx, 0.135, -1.042, PI, () => {
      box(canvas, 0, 0.107, 0, 1.799, 0.221, 0.039)
      tri(canvas, [0, 1.411, 0], [0.898, 0.216, 0], [-0.898, 0.216, 0])
      tri(canvas, [0, 1.411, 0], [-0.898, 0.216, 0], [0.898, 0.216, 0])
      for (const s of sides) {
        beam(wood, [0, 1.422, 0.028], [s * 0.859, 0.264, 0.028], 0.042)
      }
      screen(0, 0.493, 0.021, 0.459, 0.358)
    })
    bed(-0.532, 0.135, -0.128, 0.418, 1.416)
    cyl(iron, 0.027, 0.135, -0.473, 0.181, 0.344, 0.163)
    rod(iron, [0.011, 0.45, -0.527], [0.182, 0.676, -0.526], 0.041)
    cyl(iron, 0.011, 0.447, -0.527, 0.063, 0.061)
    cyl(iron, 0.182, 0.655, -0.526, 0.038, 1.086)
    cyl(black, 0.182, 1.722, -0.526, 0.069, 0.045)
    cyl(iron, 0.182, 1.758, -0.526, 0.113, 0.053, 0)
    box(iron, 0.182, 1.104, -0.526, 0.203, 0.039, 0.219, 0, 0, -0.916)
    box(fire, 0.025, 0.305, -0.303, 0.169, 0.086, 0.024)
    line(4, 0.14, (x) => box(iron, 0.025 + x, 0.305, -0.29, 0.011, 0.108, 0.022))
    // Reinforcement patches on the seam and a survey pennon.
    for (const s of sides) {
      for (const t of [0.176, 0.714]) {
        for (let j = 0; j < 9; j++) beam(hemp, roofPt(s, t, j / 9), roofPt(s, t, (j + 1) / 9), 0.025)
      }
    }
    pennant(cx, 1.505, -0.881, 0.436)
    kettle(0.027, 0.479, -0.409, 0.585)
    // Field case, assay pan and pick on the sheltered side of the fly.
    crate(0.967, 0, 0.42, 0.462)
    lathe(
      iron,
      0.962,
      0.471,
      0.416,
      [
        [0, 0],
        [0, 0.106],
        [0.082, 0.194],
        [0.093, 0.19],
        [0.012, 0.101],
        [0.012, 0],
      ],
      18,
    )
    beam(wood, [0.962, 0.008, 0.744], [1.078, 0.875, 0.648], 0.041)
    beam(iron, [0.816, 0.897, 0.597], [1.227, 0.855, 0.725], 0.057)
    beam(iron, [0.816, 0.897, 0.597], [0.746, 0.796, 0.558], 0.046)
    woodpile(1.009, 0, -0.432, 0.613, 0.352, PI / 2, true)
  }
  function cloudTent() {
    const n = 18
    // The conical lantern pitches higher on the taller tents. The
    // entrance and all vertical wall panels stay at walking height.
    const lift = 0.041 * v
    const profile = [
      [0.21, 0.914],
      [0.963, 0.914],
      [1.034, 1.079],
      [1.239, 0.736],
      [1.551 + lift * 0.39, 0.414],
      [1.893 + lift * 0.75, 0.225],
      [2.246 + lift, 0.057],
    ]
    const knot = (i, j) => {
      const a = (TAU * i) / n
      const [y, r] = profile[j]
      return [sin(a) * r, y - (i % 2) * 0.031, cos(a) * r]
    }
    terrace(0.223, 1.19, 2)
    for (let i = 0; i < n; i++) {
      const left = knot(i, 0),
        right = knot(i + 1, 0)
      for (let j = 0; j < 6; j++) {
        if (!j && (i < 2 || i > n - 3)) continue
        const a = knot(i, j),
          b = knot(i + 1, j),
          c = knot(i + 1, j + 1),
          d = knot(i, j + 1)
        const tint = j === 0 ? linen : j === 1 ? blue : i % 2 ? cloth : linen
        clothPanel(tint, a, b, c, d)
        rod(j ? brass : wood, a, d, j ? 0.011 : 0.028)
        if (j === 2) {
          const mid = a.map((v, k) => (v + b[k]) * 0.5)
          const low = plus(mid, -0.109)
          tri(blue, a, low, b)
          tri(blue, b, low, a)
          rock(brass, ...low, 0.044)
        }
      }
      if (i >= 2 && i <= n - 3) {
        const center = left.map((v, j) => (v + right[j]) * 0.5)
        place(center[0], 0.211, center[2], (TAU * (i + 0.5)) / n, () => {
          for (const y of [0.133, 0.615]) box(blue, 0, y, 0, 0.325, 0.052, 0.029)
          if (i % 3 === 0) screen(0, 0.371, 0.014, 0.196, 0.229)
          else box(paint, 0, 0.366, 0.02, 0.138, 0.138, 0.047, 0, 0, PI / 4)
        })
      }
      if (i % 3 === 2) {
        const a = knot(i, 2)
        peg(a, a[0] * 1.168, a[2] * 1.155)
        lamp(...a, 0.563)
      }
    }
    const front = knot(2, 1)
    const span = front[0] * 2
    for (const s of sides)
      rod(paint, [s * front[0], 0.222, front[2]], [s * front[0], 0.961, front[2]], 0.039)
    rod(wood, [-front[0], 0.939, front[2]], [front[0], 0.939, front[2]], 0.033)
    drapes(0, 0.238, front[2], span * 0.5, 0.709, 0.316)
    stairs(0, 1.007, 0.223, 0.631, 2)
    bed(-0.392, 0.223, -0.184, 0.415, 0.862)
    cyl(woodDark, 0, 0.224, -0.059, 0.302, 0.035, 0.302, 18)
    cyl(cloth, 0, 0.251, -0.059, 0.276, 0.025, 0.276, 18)
    for (let j = 0; j < 18; j++) {
      const a = knot(j, 4),
        b = knot(j + 1, 4)
      beam(brass, a, b, 0.023)
    }
    for (const s of sides) {
      lamp(0.372 * s, 0.952, 0.718, 0.601)
      rod(wood, [0.372 * s, 0.936, 0.665], [0.372 * s, 0.936, 0.757], 0.016)
    }
    place(0.322, 0.223, -0.136, 0, () => worktable(0.428, 0.315, 0.241))
    vessel(0.324, 0.464, -0.155, 0.215, jade)
    rod(wood, [0, 0.223, -0.519], [0, 2.136, 0], 0.036)
    cyl(brass, 0, 2.065, 0, 0.058, 0.33 + lift, 0.033)
    hoop(brass, [0, 2.439 + lift, 0], axleX, axleY, 0.147, 0.018)
    rock(jade, 0, 2.431 + lift, 0, 0.112, 0.267, 0.105)
  }

  function riverSanctuary() {
    base(0, 0, -0.396, 2.187, 0.37, 1.466, 3)
    box(water, 0, 0.069, 0.769, 2.391, 0.137, 0.883)
    // The bridge leaves a continuous channel beneath the sanctuary steps.
    place(0, 0.129, 0.693, PI / 2, () => vault(0, 0, 0, 0.406, 0.148, 0.089, 0.773, stone, 1, 15))
    for (const s of sides) {
      // Low stone cheeks follow the crown of the bridge. Their clear
      // opening admits a person between the lamp bases and the doors.
      let last
      for (let i = 0; i <= 8; i++) {
        const a = 0.216 + (2.712 * i) / 8
        const pt = [0.346 * s, 0.158 + 0.237 * sin(a), 0.693 + 0.491 * cos(a)]
        if (last) beam(stone, last, pt, 0.043, 0.074)
        if (i % 4 === 0) {
          cyl(stone, pt[0], pt[1] - 0.092, pt[2], 0.046, 0.186, 0.042, 8)
          rock(trim, pt[0], pt[1] + 0.119, pt[2], 0.094, 0.106, 0.089)
        }
        last = pt
      }
      base(0.808 * s, 0, 0.855, 0.343, 0.246, 0.331, 2)
      cyl(stone, 0.808 * s, 0.244, 0.855, 0.149, 0.399, 0.124, 8)
      cyl(woodDark, 0.808 * s, 0.633, 0.855, 0.163, 0.063, 0.16, 8)
      cyl(lit, 0.808 * s, 0.69, 0.855, 0.105, 0.202, 0.105, 8)
      circle(5, (a) =>
        rod(
          bronze,
          [0.808 * s + 0.115 * cos(a), 0.686, 0.855 + 0.115 * sin(a)],
          [0.808 * s + 0.115 * cos(a), 0.92, 0.855 + 0.115 * sin(a)],
          0.013,
        ),
      )
      cyl(roof, 0.808 * s, 0.89, 0.855, 0.198, 0.168, 0.029, 8)
      rock(brass, 0.808 * s, 1.072, 0.855, 0.068, 0.089, 0.071)
    }
    base(0, 0, 1.127, 0.938, 0.157, 0.23, 2)
    portico(0, 0.37, -0.338, 1.632, 1.136, 1.292, 0.616)
    place(0, 0.37, -0.909, PI, () => {
      box(wall, 0, 0.591, 0, 1.615, 1.176, 0.076)
      rose(0, 0.634, 0.034, 0.35)
      for (const s of sides) {
        screen(0.581 * s, 0.629, 0.045, 0.198, 0.698)
        box(wood, 0.396 * s, 0.597, 0.047, 0.044, 1.189, 0.043)
      }
    })
    for (const s of sides) {
      place(0.815 * s, 0.37, -0.338, (s * PI) / 2, () => lightFrame(1.102, 1.185, 3))
      place(0.623 * s, 0.37, 0.242, 0, () => lightFrame(0.312, 1.166, 1))
      lamp(0.587 * s, 1.567, 0.354, 0.818)
      beam(wood, [0.587 * s, 1.571, 0.22], [0.587 * s, 1.571, 0.39], 0.032)
    }
    place(0, 0.37, 0.229, 0, () => doorway(0.912, 1.083))
    place(0, 0.37, -0.486, 0, () => worktable(0.972, 0.357, 0.429))
    incense(0, 0.799, -0.466)
    for (const s of sides) vessel(s * 0.335, 0.799, -0.49, 0.258, blue)
    // Twin cast carp are fixed to opposite ends of the roof ridge.
    for (const s of sides)
      place(s * 0.464, 2.201, -0.338, s < 0 ? 0 : PI, () => {
        box(trim, 0, 0.084, 0, 0.368, 0.094, 0.152)
        round(bronze, -0.026, 0.176, 0, 0.397, 0.191, 0.128, -0.353)
        for (const t of sides) {
          round(brass, -0.127, 0.236, 0.051 * t, 0.043, 0.046, 0.031)
          beam(brass, [0.087, 0.152, 0], [0.213, 0.142 + 0.079 * t, 0], 0.063, 0.047)
          beam(bronze, [-0.064, 0.213, 0], [0.066, 0.125, t * 0.093], 0.053)
        }
        rock(brass, -0.029, 0.261, 0, 0.157, 0.084, 0.052)
      })
  }
  function moonTemple() {
    terrace(0.291, 1.252, 3)
    stairs(0, 0.893, 0.29, 0.751)
    // Each arc meets a pair of columns. The low return and
    // the tall open bays share the same eight-sided drum.
    const count = 8,
      r = 0.917,
      span = 2 * r * sin(PI / count),
      reach = r * cos(PI / count)
    circle(count, (a, j) => {
      place(0, 0.291, 0, a + PI / count, () => {
        cyl(cream, 0, 0, r, 0.154, 0.131, 0.142, 8)
        cyl(wall, 0, 0.13, r, 0.091, 0.864, 0.083, 12)
        for (const h of [0.139, 0.841]) cyl(trim, 0, h, r, 0.113, 0.042, 0.116, 12)
        cyl(cream, 0, 0.911, r, 0.11, 0.107, 0.143, 8)
      })
      place(0, 0.291, 0, a, () => {
        vault(0, 1.016, reach, span * 0.5 - 0.071, 0.343, 0.097, 0.186, j % 2 ? cream : wall, 1, 11)
        if (j !== 0 && j !== 1 && j !== 7) {
          box(blue, 0, 0.151, reach, span, 0.301, 0.104)
          line(5, span * 0.854, (u) =>
            box(cream, u, 0.139, reach + 0.057, 0.081, 0.081, 0.029, 0, 0, PI / 4),
          )
          box(cream, 0, 0.306, reach, span, 0.035, 0.137)
        }
        if (j % 2 === 0) lamp(0, 1.361, reach, 0.813)
      })
    })
    cyl(cream, 0, 1.729, 0, 1.087, 0.113, 1.087, 8)
    cyl(trim, 0, 1.838, 0, 1.122, 0.041, 1.122, 8)
    dome(0, 1.938, 0, 0.819)
    circle(24, (a, i) =>
      box(i % 2 ? trim : brass, 0.888 * sin(a), 1.971, 0.888 * cos(a), 0.083, 0.083, 0.023, 0, a, 0.785),
    )
    cyl(brass, 0, 2.849, 0, 0.103, 0.073, 0.062, 12)
    cyl(brass, 0, 2.933, 0, 0.027, 0.228)
    // The two tapered arcs meet at the horns of the crescent.
    const point = (t, inner, z) => {
      const a = (0.35 + 1.3 * t) * PI
      return [0.248 * cos(a) + (inner ? 0.136 * sin(t * PI) : 0), 3.25 + 0.248 * sin(a), z]
    }
    for (let i = 0; i < 24; i++) {
      const a = i / 24,
        b = (i + 1) / 24
      for (const s of sides) {
        const z = s * 0.035
        const A = point(a, false, z),
          B = point(b, false, z),
          C = point(b, true, z),
          D = point(a, true, z)
        if (i < 23) tri(brass, A, s > 0 ? B : C, s > 0 ? C : B)
        if (i > 0) tri(brass, A, s > 0 ? C : D, s > 0 ? D : C)
      }
      quad(
        bronze,
        point(a, false, -0.035),
        point(b, false, -0.035),
        point(b, false, 0.035),
        point(a, false, 0.035),
      )
      quad(
        bronze,
        point(b, true, -0.035),
        point(a, true, -0.035),
        point(a, true, 0.035),
        point(b, true, 0.035),
      )
    }
    cyl(stone, 0, 0.29, 0, 0.567, 0.089, 0.522, 16)
    cyl(blue, 0, 0.375, 0, 0.426, 0.179, 0.566, 16)
    cyl(cream, 0, 0.551, 0, 0.57, 0.051, 0.568, 16)
    cyl(water, 0, 0.597, 0, 0.484, 0.023, 0.476, 24)
    cyl(brass, 0, 0.611, 0, 0.103, 0.227, 0.048, 12)
    cyl(jade, 0, 0.82, 0, 0.048, 0.135, 0.081, 12)
    rock(lit, 0, 0.985, 0, 0.124, 0.153, 0.122)
    circle(6, (a) => {
      const x = 0.367 * sin(a),
        z = 0.367 * cos(a)
      let p = [0, 0.854, 0]
      for (let j = 1; j <= 8; j++) {
        const t = j / 8,
          q = [x * t, 0.854 + 0.374 * t - 0.618 * t * t, z * t]
        rod(water, p, q, 0.013, 6)
        p = q
      }
    })
  }
  function mountainShrine() {
    base(0, 0, -0.181, 1.87, 0.291, 1.684, 3)
    stairs(0, 0.648, 0.286, 0.824, 4)
    // High stave walls with a lower, open narthex under the eaves.
    const width = 1.188,
      height = 1.802
    portico(0, 0.291, -0.213, width, 1.424, height, 0.686)
    for (const s of sides) {
      place(s * 0.584, 0.291, -0.352, (s * PI) / 2, () => {
        box(woodDark, 0, 0.818, 0, 1.153, 1.645, 0.09)
        line(13, 1.134, (x, i) => box(vary(i % 3 ? wood : oak), x, 0.835, 0.054, 0.081, 1.642, 0.052))
        for (const y of [0.122, 0.872, 1.568]) box(iron, 0, y, 0.084, 1.254, 0.049, 0.034)
        screen(0, 1.196, 0.082, 0.441, 0.397)
        for (const a of sides) beam(oak, [a * 0.541, 0.202, 0.068], [0, 0.849, 0.069], 0.057)
      })
      // A side brace terminates on a separate stone shoe.
      for (const z of [-0.776, 0.133]) {
        cyl(stone, 0.83 * s, 0.291, z, 0.103, 0.134, 0.096, 8)
        beam(woodDark, [0.83 * s, 0.362, z], [0.625 * s, 1.517, z], 0.091)
      }
      place(0.447 * s, 0.291, 0.219, 0, () => lightFrame(0.247, 1.317, 1))
      lamp(0.468 * s, 2.01, 0.546, 1.021)
    }
    place(0, 0.29, -0.92, PI, () => {
      box(wood, 0, 0.839, 0, 1.183, 1.672, 0.077)
      rose(0, 1.004, 0.033, 0.296)
      line(14, 1.125, (x) => box(vary(oak), x, 0.284, 0.046, 0.076, 0.533, 0.024))
      box(woodDark, 0, 0.562, 0.057, 1.158, 0.068, 0.074)
      for (const s of sides) beam(woodDark, [0.549 * s, 0.187, 0.049], [0, 0.674, 0.05], 0.081)
    })
    place(0, 0.291, 0.228, 0, () => doorway(0.655, 1.241, 1.191))
    // The carved antlers attach to the front of the gable beam.
    box(woodDark, 0, 1.874, 0.233, 1.074, 0.376, 0.105)
    box(oak, 0, 1.907, 0.402, 1.19, 0.091, 0.332)
    // Fore-stays transfer the weight of the gable beam to the porch
    // columns. The iron strap passes over both ends of the joint.
    for (const s of sides) {
      beam(wood, [s * 0.57, 1.5, 0.487], [s * 0.252, 1.862, 0.487], 0.062)
      box(iron, s * 0.492, 1.909, 0.471, 0.07, 0.117, 0.21)
      rod(brass, [s * 0.492, 1.905, 0.548], [s * 0.492, 1.905, 0.597], 0.025)
    }
    rock(cream, 0, 1.812, 0.56, 0.179, 0.32, 0.138)
    for (const s of sides) {
      const pt = (t) => [s * (0.061 + 0.49 * t), 1.873 + 0.429 * t * t + 0.095 * t, 0.553 + 0.037 * t]
      for (let j = 0; j < 6; j++) rod(oak, pt(j / 6), pt((j + 1) / 6), 0.048 - 0.005 * j, 8)
      for (const a of [0.207, 0.488, 0.691]) {
        const p = pt(a)
        rod(cream, p, [p[0] - 0.037 * s, p[1] + 0.197, p[2] - 0.012], 0.021)
        rock(brass, ...p, 0.094, 0.081, 0.083)
      }
    }
    base(0, 0.291, -0.431, 0.734, 0.29, 0.479, 2)
    rock(stone, 0, 0.781, -0.425, 0.398, 0.566, 0.323)
    for (const s of sides) {
      cyl(brass, 0.238 * s, 0.577, -0.267, 0.067, 0.091, 0.074, 8)
      rock(lit, 0.238 * s, 0.706, -0.267, 0.072, 0.123, 0.077)
      cyl(stone, s * 0.653, 0, 0.856, 0.164, 0.242, 0.132, 8)
      cyl(iron, s * 0.653, 0.214, 0.856, 0.078, 0.155, 0.192)
      circle(5, (a) =>
        cyl(
          fire,
          0.653 * s + 0.086 * sin(a),
          0.347,
          0.856 + 0.086 * cos(a),
          0.074,
          0.134 + rand() * 0.142,
          0,
          7,
        ),
      )
    }
  }
  function starShrine() {
    terrace(0.429, 1.241, 4)
    stairs(0, 0.72, 0.429, 0.692, 5)
    // An open court with a star atlas, supported brass meridians
    // and a roof over the rear screen only.
    place(0, 0.429, -0.636, 0, () => {
      for (const s of sides) {
        cyl(stone, 0.699 * s, 0, 0, 0.131, 0.153, 0.111, 8)
        cyl(paint, 0.699 * s, 0.15, 0, 0.071, 1.731, 0.062)
        bracket(0.699 * s, 1.752, 0, 0)
        bracket(0.699 * s, 1.752, 0, PI)
      }
      box(woodDark, 0, 1.858, 0, 1.699, 0.094, 0.271)
      box(roof, 0, 1.037, 0, 1.347, 1.619, 0.106)
      box(brass, 0, 0.221, 0, 1.436, 0.074, 0.156)
      cover(0, 1.892, 0, 2.006, 0.908, 0.466, true)
      place(0, 0, -0.056, PI, () => {
        rose(0, 1.033, 0, 0.446)
        for (const s of sides) box(brass, 0.541 * s, 1.019, 0, 0.028, 1.497, 0.062)
      })
      let last
      for (const [x, y] of [
        [-0.591, 1.512],
        [-0.452, 1.653],
        [-0.319, 1.492],
        [-0.108, 1.421],
        [0.161, 1.507],
        [0.402, 1.321],
        [0.592, 1.574],
      ]) {
        const p = [x, y, 0.065]
        if (last) rod(brass, last, p, 0.011)
        rock(lit, ...p, 0.079)
        last = p
      }
    })
    cyl(stone, 0, 0.429, -0.092, 0.346, 0.155, 0.293, 8)
    cyl(paint, 0, 0.574, -0.092, 0.273, 0.27, 0.184, 8)
    cyl(brass, 0, 0.832, -0.092, 0.263, 0.081, 0.39, 12)
    const center = [0, 1.411, -0.092]
    hoop(brass, center, axleX, axleY, 0.526, 0.035, 36)
    hoop(bronze, center, [0.732, 0.31, 0.607], [-0.391, 0.92, 0], 0.504, 0.022, 32)
    rod(brass, [-0.206, 0.926, -0.092], [0.201, 1.912, -0.092], 0.016)
    rock(jade, ...center, 0.441, 0.453, 0.423)
    hoop(lit, center, axleX, axleY, 0.258, 0.014)
    for (const s of sides) {
      cyl(paint, 0.796 * s, 0.366, 0.429, 0.047, 1.191)
      cyl(brass, 0.796 * s, 1.543, 0.429, 0.057, 0.081)
      box(wood, 0.796 * s, 1.564, 0.429, 0.402, 0.035, 0.038)
      box(cloth, 0.796 * s, 1.092, 0.429, 0.314, 0.921, 0.025)
      box(brass, 0.796 * s, 0.652, 0.426, 0.338, 0.054, 0.051)
      box(blue, 0.796 * s, 1.123, 0.444, 0.191, 0.191, 0.015, 0, 0, PI / 4)
      rock(lit, 0.796 * s, 1.127, 0.452, 0.075, 0.109, 0.041)
    }
    incense(0, 0.429, 0.543)
  }

  function silkGuild() {
    // Textile bolts remain visible between the two demonstration racks.
    // The wide central bay is a loading and inspection aisle.
    base(0, 0, -0.156, 2.284, 0.243, 1.756, 2)
    portico(0, 0.243, -0.184, 1.856, 1.356, 1.472, 0.679)
    stairs(0, 0.732, 0.239, 0.847, 4)
    place(0, 0.243, -0.871, PI, () => {
      rearBay(1.832, 1.366, 4)
      // Glazed dye jars on the delivery hatch face the rear lane.
      hatch(1.246, 1.274, 0.036)
    })
    place(0, 0.243, -0.539, 0, () => worktable(1.318, 0.408, 0.379))
    for (const s of sides) {
      place(0.919 * s, 0.243, -0.179, (s * PI) / 2, () => lightFrame(1.327, 1.367, 3))
      cyl(stone, 0.425 * s, 0.243, 0.497, 0.089, 0.123, 0.082, 9)
      cyl(paint, 0.425 * s, 0.359, 0.497, 0.046, 1.284)
      bracket(0.425 * s, 1.539, 0.49, 0)
      box(woodDark, 0.673 * s, 1.444, 0.55, 0.489, 0.069, 0.088)
      const silk = s > 0 ? cloth : material('fabric', 0x19605f)
      // Cloth passes over the crossbar and falls back to the low roller.
      const bolt = (u, t) => [
        0.673 * s + 0.369 * (u - 0.5),
        1.451 - 0.891 * t,
        0.586 + 0.027 * cos(u * TAU * 2) + 0.046 * sin(t * PI),
      ]
      // The contrasting weave follows the folds exactly, including
      // the narrow selvedge, so no flat badge cuts through the cloth.
      // Split each woven square along the diagonal of the nearest motif.
      // The light and dark halves share vertices all the way to the edges.
      const patch = (i, j) => bolt(i / 10, j / 20)
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 20; j++) {
          const u = i - 4.5,
            t = ((j + 5) % 6) - 2.5
          const a = patch(i, j),
            b = patch(i + 1, j),
            c = patch(i + 1, j + 1),
            d = patch(i, j + 1)
          const edge = i === 0 || i === 9
          const ground = tone(silk, edge ? 0.63 : 0.968 + 0.092 * cos(i * PI * 0.4))
          const pair = (p, q, r, inside) => {
            const color = abs(u) + abs(t) < (inside ? 2.5 : 1.5) ? linen : ground
            tri(color, p, q, r)
            tri(color, r, q, p)
          }
          if (u * t > 0) {
            pair(a, b, d, u > 0)
            pair(b, c, d, u < 0)
          } else {
            pair(a, b, c, u < 0)
            pair(a, c, d, u > 0)
          }
          if (i === 0) beam(hemp, a, d, 0.014)
          if (i === 9) beam(hemp, b, c, 0.014)
        }
      rod(oak, [0.673 * s - 0.248, 0.559, 0.59], [0.673 * s + 0.248, 0.559, 0.59], 0.026)
      lamp(0.327 * s, 1.611, 0.572, 0.782)
      place(0.657 * s, 0.243, -0.061, (s * PI) / 2, () => {
        worktable(0.81, 0.311, 0.236)
        for (let i = 0; i < 4; i++) {
          const x = -0.299 + 0.2 * i
          const color = [material('fabric', 0x186c6c), linen, cloth, hemp][(i + v) % 4]
          rod(color, [x, 0.337, -0.17], [x, 0.337, 0.171], 0.096, 12)
          rod(woodDark, [x, 0.337, -0.18], [x, 0.337, 0.179], 0.049)
          rod(brass, [x, 0.337, -0.076], [x, 0.337, -0.031], 0.101, 12)
        }
      })
      for (const [y, x] of [
        [0.681, 0.409],
        [0.799, 0.367],
      ])
        rod(s === 1 ? cloth : linen, [x * s, y, -0.683], [x * s, y, -0.327], 0.065, 10)
    }
    box(woodDark, 0, 1.611, 0.634, 0.799, 0.198, 0.061)
    box(paint, 0, 1.609, 0.665, 0.746, 0.159, 0.021)
    line(3, 0.628, (x) => box(brass, x, 1.613, 0.688, 0.084, 0.084, 0.031, 0, 0, PI / 4))
    box(linen, 0, 0.629, -0.539, 0.398, 0.021, 0.28)
    line(5, 0.355, (x) => box(woodDark, x, 0.64, -0.539, 0.012, 0.006, 0.199))
  }
  function exchange() {
    base(0, 0, -0.163, 2.371, 0.256, 1.862, 2)
    stairs(0, 0.774, 0.256, 0.779)
    const bay = (x, z, angle, span, spring, rise) => {
      place(x, 0.256, z, angle, () => {
        vault(0, spring, 0, span * 0.5 - 0.059, rise, 0.109, 0.186, cream, 1, 13)
        for (const t of sides)
          box(woodDark, t * span * 0.382, spring + 0.163, 0, 0.061, 0.422, 0.081, 0, 0, t * 0.347)
      })
    }
    // A deep entrance arch between two galleries. The side arcades
    // are lower, so the central wind scoop can draw from the whole hall.
    for (const s of sides) {
      for (const x of [0.474, 1.016])
        for (const z of [0.611, -0.793]) {
          const h = x < 0.6 ? 1.092 : 0.894
          cyl(stone, x * s, 0.256, z, 0.129, 0.172, 0.127, 8)
          // A fluted limestone shaft, cobalt glazed lower collar and a
          // double moulding under each arch. Clear the sightline to the scale.
          const shaft = x * s
          cyl(wall, shaft, 0.401, z, 0.088, h - 0.116, 0.078, 24)
          circle(12, (a, j) => {
            const dx = sin(a),
              dz = cos(a)
            rod(
              j % 2 ? wall : cream,
              [shaft + dx * 0.079, 0.49, z + dz * 0.079],
              [shaft + dx * 0.071, h + 0.103, z + dz * 0.071],
              0.014,
              7,
              false,
            )
            const b = a + PI / 12
            const point = (angle, y) => [shaft + 0.101 * sin(angle), y, z + 0.101 * cos(angle)]
            const high = point(b, 0.512),
              low = point(b, 0.445)
            const left = point(a, 0.478),
              right = point(a + PI / 6, 0.478)
            quad(j % 2 ? brass : cream, left, low, right, high)
          })
          cyl(blue, shaft, 0.433, z, 0.096, 0.093, 0.096, 24)
          for (const y of [0.429, 0.519, h + 0.076, h + 0.138])
            cyl(y < 0.6 ? brass : blue, shaft, y, z, 0.099, 0.012, 0.099, 24)
          lathe(
            cream,
            shaft,
            h + 0.084,
            z,
            [
              [0, 0.083],
              [0.017, 0.093],
              [0.023, 0.102],
              [0.042, 0.106],
              [0.053, 0.095],
              [0.077, 0.117],
            ],
            24,
          )
          cyl(blue, x * s, h + 0.152, z, 0.116, 0.052, 0.116, 12)
          box(cream, x * s, h + 0.226, z, 0.217, 0.089, 0.231)
        }
      for (const z of [0.612, -0.792]) bay(0.748 * s, z, 0, 0.542, 0.907, 0.321)
      for (const t of sides) {
        const z = -0.091 + t * 0.348
        bay(1.013 * s, z, PI / 2, 0.711, 0.898, 0.331)
      }
      box(wall, 1.01 * s, 0.701, -0.091, 0.144, 0.89, 0.152)
      box(cream, 0.831 * s, 1.587, -0.09, 0.682, 0.127, 1.689)
      box(trim, 0.831 * s, 1.654, -0.09, 0.704, 0.044, 1.704)
      dome(0.803 * s, 1.724, -0.343, 0.268)
      place(0.78 * s, 0.256, -0.124, PI / 2, () => {
        worktable(1.102, 0.265, 0.198)
        line(3, 1.04, (u) => {
          round(cloth, u, 0.245, 0, 0.317, 0.105, 0.261)
          // Rolled piping and a fabric-covered button on each cushion.
          hoop(tone(linen, 0.87), [u, 0.25, 0], axleX, [0, 0, 0.826], 0.155, 0.006, 24)
          cyl(brass, u, 0.294, 0, 0.016, 0.008, 0.013, 8)
        })
      })
      lamp(s * 0.744, 1.486, 0.673, 0.803)
    }
    for (const z of [0.611, -0.793]) bay(0, z, 0, 0.958, 1.085, 0.507)
    for (const s of sides) {
      // Timber vents face the terraces over the low galleries.
      // Leave actual gaps between the blades for cross ventilation.
      box(wall, 0.488 * s, 1.555, -0.094, 0.155, 0.236, 1.407)
      box(wood, 0.488 * s, 1.483, -0.094, 0.182, 0.107, 1.544)
      place(0.488 * s, 1.672, -0.094, (s * PI) / 2, () => {
        for (const i of [-1, 0, 1]) {
          for (const t of sides) box(cream, 0.447 * i + 0.185 * t, 0.123, 0, 0.085, 0.252, 0.155)
          for (let j = 0; j < 4; j++)
            box(oak, i * 0.447, 0.037 + j * 0.054, 0, 0.298, 0.021, 0.111, 0.332)
        }
      })
    }
    box(cream, 0, 1.962, -0.098, 1.258, 0.116, 1.713)
    box(trim, 0, 2.017, -0.098, 1.282, 0.052, 1.747)
    place(0, 1.91, -0.409, 0, () => windcatcher(0, 0, 0.644))
    for (const s of sides) {
      line(5, 0.913, (x) => box(wall, x, 2.084, -0.101 + s * 0.731, 0.119, 0.124, 0.177))
      line(7, 1.418, (t) => box(cream, 0.543 * s, 2.074, t - 0.1, 0.124, 0.122, 0.115))
      box(blue, 0.813 * s, 1.571, 0.749, 0.696, 0.092, 0.038)
      line(6, 0.666, (x) => box(brass, 0.813 * s + x, 1.571, 0.773, 0.059, 0.059, 0.022, 0, 0, PI / 4))
      place(1.168 * s, 1.585, -0.091, (PI / 2) * s, () => {
        box(blue, 0, 0, 0, 1.655, 0.085, 0.027)
        line(14, 1.618, (x) => box(cream, x, 0, 0.018, 0.054, 0.054, 0.022, 0, 0, PI / 4))
      })
    }
    place(0, 0.256, -0.806, PI, () => rearBay(0.869, 1.089, 2))
    place(0, 0.256, -0.216, 0, () => {
      worktable(0.788, 0.348, 0.369)
      cyl(bronze, 0, 0.367, 0, 0.091, 0.065, 0.064)
      cyl(brass, 0, 0.416, 0, 0.016, 0.567)
      beam(iron, [-0.346, 0.908, 0], [0.346, 0.978, 0], 0.025)
      for (const s of sides) {
        const h = 0.686 + s * 0.031
        cyl(brass, s * 0.288, h, 0, 0.061, 0.043, 0.124)
        circle(3, (a) =>
          rod(
            hemp,
            [s * 0.288, h + 0.255, 0],
            [s * 0.288 + 0.118 * sin(a), h + 0.04, 0.118 * cos(a)],
            0.006,
          ),
        )
        cyl(s === 1 ? jade : bronze, s * 0.288, h + 0.041, 0, 0.046, 0.064, 0.034)
      }
    })
    rug(0, 0.256, 0.332, 0.736, 0.615)
    box(cloth, 0, 0.274, 0.332, 0.625, 0.009, 0.163)
  }
  function messHall() {
    // Long plank tables are arranged either side of the hearth, with
    // wood fuel outside the kitchen and a continuous service aisle.
    base(0, 0, -0.159, 2.311, 0.24, 1.873, 2)
    stairs(0, 0.772, 0.24, 0.85, 4)
    portico(0, 0.24, -0.106, 1.829, 1.431, 1.289, 0.573)
    place(0, 0.24, -0.817, PI, () => {
      for (const s of sides) place(0.558 * s, 0, 0, 0, () => rearBay(0.664, 1.188, 2))
      base(0, 0, 0, 0.455, 1.202, 0.147, 8)
    })
    for (const s of sides) {
      place(0.906 * s, 0.24, -0.107, (s * PI) / 2, () => {
        lightFrame(1.413, 1.181, 3)
        for (const y of [0.054, 0.151, 1.131])
          rod(wood, [-0.777, y, 0.064], [0.777, y, 0.064], 0.059, 10)
      })
      place(0.418 * s, 0.24, -0.001, PI / 2, () => {
        worktable(1.072, 0.301, 0.385)
        line(v === 2 ? 2 : 3, 0.972, (u, i) => {
          lathe(
            i === 1 ? blue : cream,
            u,
            0.385,
            0.016,
            [
              [0, 0],
              [0, 0.047],
              [0.061, 0.096],
              [0.076, 0.098],
              [0.073, 0.084],
              [0.023, 0.039],
              [0.023, 0],
            ],
            12,
          )
          cyl(sienna, u, 0.437, 0.016, 0.077, 0.01)
          cyl(iron, u + 0.115, 0.385, -0.079, 0.032, 0.081)
        })
      })
      place(0.686 * s, 0.24, 0, PI / 2, () => worktable(1.076, 0.162, 0.217))
      lamp(0.71 * s, 1.442, 0.607, 0.853)
      // Heavy braces and axe-head gussets under the front tie.
      beam(oak, [s * 0.865, 0.794, 0.605], [s * 0.385, 1.431, 0.609], 0.068)
      box(iron, 0.56 * s, 1.208, 0.645, 0.121, 0.12, 0.037, 0, 0, 0.79)
    }
    box(slate, 0, 0.336, -0.443, 0.496, 0.189, 0.451)
    box(fire, 0, 0.333, -0.213, 0.289, 0.109, 0.033)
    line(6, 0.271, (x) => box(iron, x, 0.335, -0.192, 0.019, 0.136, 0.021))
    cyl(iron, 0, 0.43, -0.423, 0.171, 0.209, 0.216, 18)
    cyl(sienna, 0, 0.633, -0.423, 0.196, 0.013)
    hoop(brass, [0, 0.637, -0.423], axleX, axleY, 0.211, 0.015)
    // A sheet-metal hood feeds a double-wall flue. The weather cap
    // stands clear of the snow-covered ridge and sheds to both sides.
    rod(iron, [0, 0.322, -0.619], [0, 0.321, -0.728], 0.069)
    cyl(iron, 0, 0.31, -0.717, 0.059, 1.291)
    lathe(
      iron,
      0,
      1.022,
      -0.419,
      [
        [0, 0.269],
        [0.035, 0.276],
        [0.318, 0.066],
        [0.359, 0.062],
        [0.359, 0],
      ],
      12,
    )
    rod(iron, [0, 1.345, -0.423], [0, 1.503, -0.717], 0.061)
    for (const s of sides) rod(bronze, [s * 0.218, 1.058, -0.455], [s * 0.218, 1.482, -0.455], 0.012)
    box(woodDark, 0, 1.475, -0.455, 1.874, 0.082, 0.081)
    cyl(iron, 0, 1.477, -0.717, 0.094, 1.252)
    for (const y of [2.436, 2.653, 2.722]) cyl(slate, 0, y, -0.717, 0.134, 0.042, 0.134, 12)
    cyl(black, 0, 2.722, -0.717, 0.116, 0.021)
    circle(4, (a) => cyl(iron, 0.101 * cos(a), 2.735, -0.717 + 0.101 * sin(a), 0.014, 0.125))
    cyl(slate, 0, 2.837, -0.717, 0.192, 0.108, 0.033, 12)
    cyl(ice, 0, 2.874, -0.717, 0.181, 0.097, 0.032, 12)
    woodpile(0, 0, -1.095, 0.856, 0.267, PI, true)
  }
  function school() {
    // The teacher sits above two ranks of low desks. A row of individual
    // windows lights the scroll from behind without filling the entry.
    base(0, 0, -0.094, 2.299, 0.234, 1.997, 2)
    stairs(0, 0.907, 0.231, 0.73, 3)
    portico(0, 0.234, -0.414, 1.847, 1.063, 1.539, 0.638)
    base(0, 0.234, -0.568, 1.944, 0.221, 0.718, 2)
    place(0, 0.455, -0.947, PI, () => rearBay(1.816, 1.209, 5))
    place(0, 0.455, -0.434, 0, () => worktable(1.055, 0.352, 0.278))
    // A silk-mounted teaching chart, with a mountain ridge in two inks.
    box(linen, 0, 1.284, -0.822, 0.676, 0.917, 0.024)
    for (const y of [0.828, 1.733]) rod(bronze, [-0.402, y, -0.823], [0.402, y, -0.823], 0.026)
    for (const s of sides) {
      beam(hemp, [s * 0.272, 1.733, -0.823], [s * 0.309, 1.712, -0.941], 0.022)
      box(blue, s * 0.306, 1.259, -0.808, 0.038, 0.801, 0.014)
      for (let j = 0; j < 3; j++) {
        const x = s * (0.064 + 0.071 * j),
          y = 1.484 - 0.118 * j
        tri(
          j % 2 ? blue : leaf,
          [x - 0.069, 0.989, -0.808 + 0.002 * j],
          [x + 0.079, 0.989, -0.808 + 0.002 * j],
          [x, y, -0.808 + 0.002 * j],
        )
      }
      box(linen, 0.128 * s, 0.749, -0.397, 0.234, 0.024, 0.228, 0, 0, -s * 0.066)
      place(0.946 * s, 0.234, 0.336, (s * PI) / 2, () => rail(1.064, 0.269))
      lamp(s * 0.726, 1.687, 0.122, 0.883)
      for (const z of [-0.018, 0.435]) {
        const x = 0.503 * s
        place(x, 0.234, z, 0, () => worktable(0.536, 0.231, 0.21))
        box(linen, x, 0.454, z, 0.27, 0.021, 0.151)
        round(cloth, x, 0.287, z + 0.195, 0.323, 0.121, 0.166)
        rod(wood, [x - 0.114, 0.477, z - 0.067], [x + 0.143, 0.468, z + 0.063], 0.011)
      }
    }
    box(wood, 0, 0.991, -0.805, 0.554, 0.019, 0.017)
    for (const s of sides)
      place(s * 0.922, 0.454, -0.517, (s * PI) / 2, () => lightFrame(0.767, 1.204, 2))
  }

  // Posted timetables and tolls share a shallow, rainproof timber frame.
  function board(w, h) {
    box(woodDark, 0, 0, 0, w, h, 0.043)
    box(oak, 0, 0.5 * h, 0.008, w + 0.067, 0.033, 0.093, 0.213)
    box(wood, 0, -0.5 * h, 0.002, w + 0.032, 0.033, 0.052)
    for (const s of sides) box(wood, s * w * 0.462, 0, 0.021, 0.034, h, 0.033)
    line(5, w * 0.75, (x, i) => {
      box(linen, x, 0.018, 0.023, w * 0.128, h * (0.68 - (i % 2) * 0.081), 0.014)
      for (let j = 0; j < 3; j++) box(woodDark, x, h * 0.19 - 0.049 * j, 0.03, w * 0.091, 0.013, 0.008)
    })
  }
  function suspendedBell(y, r, drop) {
    // The clapper projects below the flared mouth. A returned inner
    // lip lets the casting read as hollow even from the foot of a tower.
    const h = 1.88 * r
    lathe(
      bronze,
      0,
      y - drop,
      0,
      [
        [0, r],
        [0.18 * h, 0.848 * r],
        [0.27 * h, 0.696 * r],
        [0.74 * h, 0.641 * r],
        [0.86 * h, 0.573 * r],
        [0.97 * h, 0.373 * r],
        [h, 0],
      ],
      20,
    )
    lathe(
      brass,
      0,
      y - drop,
      0,
      [
        [0.253 * r, r * 0.79],
        [0, r * 0.901],
        [0, r * 1.034],
        [0.162 * r, r * 0.95],
      ],
      20,
    )
    cyl(brass, 0, y - drop + 0.684 * h, 0, 0.671 * r, 0.119 * r, 0.663 * r, 16)
    cyl(iron, 0, y - drop - 0.041 * r, 0, 0.093 * r, drop + 0.046 * r)
    round(brass, 0, y - drop - 0.038 * r, 0, 0.383 * r, 0.447 * r, 0.383 * r)
    hoop(bronze, [0, y - drop + h, 0], axleX, axleY, 0.209 * r, 0.052 * r, 12)
  }
  function rope(a, b, sag = 0.078, r = 0.012) {
    const p = (t) => [mix(a[0], b[0], t), mix(a[1], b[1], t) - 4 * sag * t * (1 - t), mix(a[2], b[2], t)]
    for (let i = 0; i < 9; i++) rod(hemp, p(i / 9), p((i + 1) / 9), r, 6, false)
  }
  // Short access ladders attach to a wall or a frame with pairs of
  // transverse standoffs, leaving enough room behind each rung.
  function ladder(h, w = 0.218, reach = 0.124) {
    for (const s of sides) {
      cyl(iron, s * w * 0.5, 0, 0, 0.016, h)
      for (const y of [0.068, h - 0.174])
        rod(iron, [s * w * 0.5, y, 0.012], [s * w * 0.5, y, -reach], 0.016)
    }
    const n = Math.floor(h / 0.163)
    for (let i = 0; i < n; i++) {
      const y = 0.125 + (i * (h - 0.215)) / max(1, n - 1)
      rod(oak, [-w * 0.536, y, 0], [w * 0.536, y, 0], 0.017)
    }
  }

  function pier() {
    if (river || dune) box(water, 0, 0.041, 0.159, 2.445, 0.082, 2.136)
    // Knee braces sit below the floor. Extended piles serve as bollards.
    for (const z of [-0.947, 0.003]) {
      box(woodDark, 0, 0.172, z, 2.13, 0.096, 0.087)
      for (const t of sides) beam(wood, [0.98 * t, snow ? 0.014 : 0.037, z], [0.63 * t, 0.171, z], 0.069)
    }
    line(15, 2.115, (u) => box(vary(oak), u, 0.249, -0.48, 0.131, 0.082, 1.189))
    for (const s of sides) {
      for (const z of [-0.947, 0.003]) {
        const x = s * 0.975
        cyl(woodDark, x, 0, z, 0.068, 0.485, 0.065, 9)
        for (let j = 0; j < 3; j++) cyl(hemp, x, 0.366 + 0.019 * j, z, 0.074, 0.014, 0.074, 9)
        cyl(snow ? ice : trim, x, 0.471, z, 0.069, 0.031, 0.069, 9)
      }
      place(0.977 * s, 0.202, -0.474, (s * PI) / 2, () => rail(0.968, 0.317))
    }
  }
  function hull(x, y, z, len, beamWidth, rise, finish) {
    // Closed transoms, a swept sheer and a deck that follows the gunwale.
    // Each successive strake splays a little more towards the bow.
    const point = (s, u, t) => {
      const end = abs(u) ** (dune ? 3 : 2)
      const kick = rise * end * (u > 0 ? 1 : dune ? 0.38 : 0.68)
      return [
        x + len * u * (0.434 + t * 0.066),
        y + 0.213 * t + kick,
        z + s * beamWidth * 0.5 * (0.549 + t * 0.451) * (1 - 0.74 * end),
      ]
    }
    for (let i = -12; i < 12; i++) {
      const a = i / 12,
        b = (i + 1) / 12
      for (const s of sides) {
        for (let j = 0; j < 5; j++) {
          const p = point(s, a, j / 5),
            q = point(s, b, j / 5),
            r = point(s, b, (j + 1) / 5),
            t = point(s, a, (j + 1) / 5)
          const c = vary(j === 4 ? finish : woodDark, 0.112)
          if (s > 0) quad(c, p, q, r, t)
          else quad(c, t, r, q, p)
        }
        const p = point(s, a, 1),
          q = point(s, b, 1)
        beam(sky ? brass : finish, p, q, 0.035)
        beam(sky ? paint : oak, point(s, a, 0.396), point(s, b, 0.396), 0.018)
      }
      for (const side of sides) {
        const t = side > 0 ? 1 : 0
        const p = point(side, a, t),
          q = point(side, b, t),
          r = point(-side, b, t),
          m = point(-side, a, t)
        quad(side > 0 ? vary(oak) : woodDark, p, q, r, m)
        if (side > 0) beam(wood, plus(p, 0.003), plus(m, 0.003), 0.009)
      }
    }
    for (const s of sides) {
      for (let i = 0; i < 5; i++) {
        const p = point(s, s, i / 5),
          q = point(-s, s, i / 5)
        quad(wood, p, q, point(-s, s, (i + 1) / 5), point(s, s, (i + 1) / 5))
      }
      beam(finish, point(s, s, 1), point(-s, s, 1), 0.039)
    }
  }
  function ferry() {
    pier()
    portico(-0.266, 0.29, -0.52, 1.132, 0.612, 0.931, 0.381)
    place(-0.266, 0.291, -0.825, PI, () => {
      place(-0.351, 0, 0, 0, () => lightFrame(0.402, 0.827, 1))
      box(wood, -0.106, 0.51, 0.031, 0.064, 0.745, 0.077)
      place(-0.353, 0.429, 0.064, 0, () => board(0.388, 0.457))
    })

    place(-0.734, 0.29, -0.529, PI / 2, () => worktable(0.532, 0.17, 0.214))
    place(-0.266, 0, 0, PI, () => stairs(0, 1.004, 0.294, 0.633, 2))
    lamp(-0.653, 1.172, -0.204, 0.76)
    lamp(0.151, 1.172, -0.204, 0.76)
    crate(0.677, 0.29, -0.601, 0.399)
    basket(0.676, 0.69, -0.601, 0.251, straw)
    coil(0.736, 0.29, -0.127, 0.137)
    // Three cleats span the inclined loading plank ahead of the canopy.
    box(oak, 0.473, 0.314, 0.273, 0.216, 0.043, 0.452, -0.047)
    for (const z of [0.12, 0.251, 0.37])
      box(wood, 0.477, 0.336 + (z - 0.273) * 0.047, z, 0.226, 0.015, 0.023)
    // The throw ring hangs on the riverward face of the shelter.
    rod(iron, [0.294, 0.917, -0.233], [0.294, 0.917, -0.071], 0.021)
    hoop(linen, [0.294, 0.78, -0.116], axleX, axleY, 0.154, 0.034)
    circle(4, (a) => {
      const p = (t) => [0.294 + 0.154 * cos(t), 0.78 + 0.154 * sin(t), -0.116]
      rod(cloth, p(a - 0.227), p(a + 0.227), 0.041, 9)
    })
    hull(0, 0.058, 0.731, 2.181, 0.738, 0.167, roof)
    // A woven bamboo cover under four sprung ribs. The two seats and
    // the grating at the bow remain visible through either end.
    const arch = (u, t) => [-0.634 + u * 0.971, 0.288 + 0.371 * sin(t * PI), 0.731 + 0.286 * cos(t * PI)]
    canopy(10, 16, arch, (i, j) => tone(woodDark, 0.68 + 0.112 * (j % 2)))
    for (const u of [0, 0.331, 0.664, 1]) {
      for (let j = 0; j < 16; j++) rod(oak, arch(u, j / 16), arch(u, (j + 1) / 16), 0.014, 6, false)
      beam(wood, arch(u, 0), arch(u, 1), 0.049)
    }
    for (const s of sides) {
      const x = s * 0.846
      box(woodDark, x, 0.361, 0.732, 0.072, 0.156, 0.081)
      box(oak, x, 0.439, 0.73, 0.132, 0.034, 0.048)
      rope([x, 0.427, 0.724], [0.975 * s, 0.401, 0.014], 0.058)
      box(oak, -0.136, 0.323, 0.731 + 0.178 * s, 0.886, 0.043, 0.121)
      beam(woodDark, arch(0, s > 0 ? 0 : 1), arch(1, s > 0 ? 0 : 1), 0.041)
    }
    const a = [0.612, 0.391, 0.657]
    box(woodDark, 0.613, 0.34, 0.661, 0.042, 0.128, 0.081)
    rod(oak, a, [0.338, 0.478, 1.042], 0.014)
    beam(wood, [0.348, 0.481, 1.029], [0.185, 0.54, 1.214], 0.044, 0.083)
  }
  function saltLanding() {
    pier()
    place(-0.51, 0, 0, PI, () => stairs(0, 1.009, 0.289, 0.602, 2))
    const x = 0.684
    // A stayed derrick reaches past the quay, with the lowering tackle
    // aligned over the hold. A timber heel transfers load onto the piles.
    box(wood, x, 0.349, -0.607, 0.495, 0.121, 0.561)
    cyl(stone, x, 0.381, -0.609, 0.186, 0.177, 0.153, 8)
    cyl(woodDark, x, 0.479, -0.609, 0.066, 1.456, 0.049, 12)
    for (const h of [0.603, 1.58, 1.844]) cyl(brass, x, h, -0.609, 0.076, 0.044)
    for (const s of sides) beam(wood, [x + s * 0.207, 0.413, -0.417], [x, 0.915, -0.609], 0.052)
    beam(oak, [x, 1.59, -0.873], [x, 1.597, 0.714], 0.086)
    beam(wood, [x, 0.827, -0.613], [x, 1.581, 0.256], 0.059)
    rod(iron, [x, 1.901, -0.61], [x, 1.626, 0.677], 0.018)
    rod(iron, [x, 1.894, -0.608], [x, 1.616, -0.854], 0.018)
    for (const h of [1.494, 0.955]) {
      rod(brass, [x - 0.057, h, 0.63], [x + 0.057, h, 0.63], 0.069, 16)
      for (const s of sides) box(iron, x + s * 0.047, h, 0.632, 0.019, 0.172, 0.111)
    }
    for (const s of sides) {
      rod(hemp, [x, 0.938, 0.63 + 0.067 * s], [x, 1.49, 0.63 + 0.067 * s], 0.011)
      rod(hemp, [x, 0.897, 0.63], [x + s * 0.121, 0.626, 0.63], 0.011)
    }
    rod(hemp, [x, 1.53, 0.567], [x, 0.827, -0.623], 0.012)
    box(wood, x, 0.559, 0.633, 0.268, 0.13, 0.236)
    for (const s of sides) box(brass, x + s * 0.105, 0.557, 0.632, 0.018, 0.145, 0.248)
    salt(0.684, 0.62, 0.636, 0.099)
    // Woven awning over the weighing bay.
    const sail = (u, t) => [
      -0.934 + 1.082 * u,
      1.455 - 0.245 * t - 0.069 * sin(PI * u),
      -0.932 + 0.973 * t,
    ]
    canopy(11, 6, sail, (i, j) => (j === 5 ? blue : i % 3 === 1 ? cloth : linen))
    for (const u of [0, 1]) {
      for (const t of [0, 1]) {
        const p = sail(u, t)
        cyl(wood, p[0], 0.283, p[2], 0.038, p[1] - 0.209)
        cyl(brass, p[0], p[1] + 0.029, p[2], 0.048, 0.051, 0.024)
      }
      beam(oak, sail(u, 0), sail(u, 1), 0.051)
    }
    box(wood, -0.383, 1.388, -0.933, 1.117, 0.064, 0.052)
    // A vertical scoreboard is visible from the outer side of the pier.
    place(-0.932, 0.816, -0.687, -PI / 2, () => board(0.517, 0.429))
    rod(woodDark, [-0.93, 1.277, -0.831], [-0.93, 1.277, -0.078], 0.021)
    rope([-0.93, 1.259, -0.84], [-0.93, 1.015, -0.857], 0.001)
    rope([-0.93, 1.259, -0.498], [-0.93, 1.015, -0.483], 0.001)
    lamp(-0.871, 1.193, 0.046, 0.834)
    place(0.06, 0.917, -0.914, PI, () => board(0.34, 0.396))
    for (const s of sides) {
      crate(-0.33 + s * 0.213, 0.29, -0.166, 0.394)
      basket(-0.33 + s * 0.213, 0.686, -0.177, 0.247, cream)
    }
    hull(-0.078, 0.061, 0.733, 2.211, 0.846, 0.133, blue)
    for (let i = 0; i < 3; i++) {
      const x = -0.613 + i * 0.377
      box(wood, x, 0.314, 0.721, 0.355, 0.08, 0.53)
      for (const t of sides) salt(x, 0.342, 0.719 + t * 0.117, 0.118)
      salt(x, 0.391, 0.716, 0.153)
    }
    for (const s of sides) {
      const p = [-0.076 + s * 0.845, 0.37, 0.733]
      box(wood, ...p, 0.067, 0.161, 0.063)
      rope(p, [0.975 * s, 0.381, 0.017])
    }
    function salt(x, y, z, r) {
      cyl(cream, x, y, z, r, 0.928 * r, 0.041, 11)
      circle(13, (a, i) => {
        const extent = r * (0.36 + (0.42 * ((i * 3) % 7)) / 6)
        rock(
          vary(cream, 0.187),
          x + extent * cos(a),
          y + 0.92 * (r - extent),
          z + extent * sin(a),
          r * 0.386,
          r * 0.552,
          r * 0.437,
          a,
        )
      })
    }
  }
  function tram() {
    pier()
    for (const s of sides) {
      for (const t of sides)
        beam(wood, [s * 0.874, 0.28, -0.562 + t * 0.563], [s * 0.796, 1.989, -0.174], 0.124)
      beam(iron, [s * 0.834, 0.92, -0.097], [s * 0.834, 0.92, -0.713], 0.059)
    }
    box(wood, 0, 1.946, -0.143, 2.056, 0.114, 0.176)
    place(0, 0.29, -0.783, PI, () => {
      box(wood, 0, 0.437, 0, 1.706, 0.108, 0.089)
      for (const i of sides) beam(wood, [0.827 * i, 0, 0.119], [0, 0.431, 0], 0.047)
      box(iron, 0, 0.237, 0, 0.521, 0.476, 0.289)
      rod(iron, [0, 0.285, 0.081], [0, 0.285, 0.308], 0.072)
      spin([0, 0.285, 0.274], axleZ, -9, () => {
        hoop(paint, [0, 0.285, 0.274], [1, 0, 0], [0, 1, 0], 0.211, 0.021, 20)
        circle(6, (a) =>
          beam(oak, [0, 0.285, 0.274], [0.211 * cos(a), 0.285 + 0.211 * sin(a), 0.274], 0.019),
        )
        rod(bronze, [0, 0.285, 0.243], [0, 0.285, 0.326], 0.093, 14)
        rod(oak, [0, 0.496, 0.257], [0, 0.496, 0.376], 0.022, 9)
      })
      box(wood, 0, 0.503, 0.032, 0.626, 0.056, 0.389)
      for (const x of [-0.149, 0.149]) {
        box(brass, x, 0.536, 0.05, 0.116, 0.026, 0.099)
        rod(iron, [x, 0.542, 0.049], [x - 0.061, 0.721, 0.105], 0.018)
        round(paint, x - 0.061, 0.723, 0.109, 0.072, 0.069, 0.074)
      }
    })
    cover(0, 1.999, -0.156, 2.267, 0.899, 0.328)
    sheave(0.851, 1.753, 0.439, 0.202, 12)
    rod(iron, [0.851, 1.753, -0.18], [0.851, 1.753, 0.429], 0.048, 12)
    beam(wood, [0.834, 1.96, -0.17], [0.851, 1.753, 0.337], 0.068)
    beam(iron, [0.824, 1.106, -0.101], [0.851, 1.753, 0.315], 0.043)
    rod(iron, [0.091, 1.952, -0.144], [0.091, 1.971, 1.174], 0.032)
    box(iron, 0, 1.748, 0.384, 0.047, 0.419, 0.048)
    box(iron, 0.044, 1.968, 0.384, 0.171, 0.079, 0.207)
    for (const z of [0.331, 0.433]) rod(brass, [-0.031, 2.009, z], [0.17, 2.009, z], 0.054, 16)
    box(paint, 0, 0.94, 0.396, 1.157, 1.057, 0.813)
    cardinal(0, 0.936, 0.396, 1.156, 0.814, (w) => screen(0, 0.194, 0, w * 0.774, 0.382))
    box(ice, 0, 1.508, 0.393, 1.253, 0.102, 0.879)
    box(iron, 0, 0.434, 0.397, 1.169, 0.084, 0.844)
    stairs(0, 0.906, 0.383, 1)
    for (const sign of sides) {
      const x = sign * 0.431
      box(wood, x, 0.191, 0.868, 0.077, 0.382, 0.131)
      box(iron, sign * 0.504, 0.867, 0.805, 0.039, 0.796, 0.044)
      box(iron, sign * 0.289, 0.721, 0.821, 0.019, 0.562, 0.028)
      box(brass, sign * 0.234, 0.691, 0.833, 0.073, 0.025, 0.027)
    }
    box(oak, 0, 0.367, 0.881, 1.042, 0.046, 0.148)
    box(iron, 0, 0.717, 0.828, 0.024, 0.588, 0.029)
    box(iron, 0, 0.917, 0.832, 0.639, 0.027, 0.028)
    box(roof, 0, 0.686, 0.816, 0.539, 0.331, 0.029)
    box(iron, 0, 0.567, 0.813, 0.922, 0.042, 0.051)
    line(9, 0.801, (u) => box(oak, u, 0.562, 0.841, 0.057, 0.023, 0.019))
    // Iron ribs tie the glazed door panels into a separate car frame.
    for (const s of sides) {
      box(iron, s * 0.541, 1.024, 0.793, 0.052, 0.982, 0.058)
      box(iron, s * 0.314, 1.17, 0.853, 0.031, 0.413, 0.034)
      box(iron, s * 0.19, 0.684, 0.851, 0.021, 0.183, 0.029)
      box(iron, s * 0.557, 1.38, 0.407, 0.063, 0.067, 0.896)
    }
    box(iron, 0, 1.166, 0.858, 0.024, 0.444, 0.039)
    box(iron, 0, 1.379, 0.86, 1.135, 0.058, 0.057)
    box(ice, 0, 1.423, 0.885, 1.162, 0.047, 0.075)
    // A separate gangway meets the sliding doors. Its rails stop
    // at the sill, clear of the return cable.
    for (const s of sides) {
      beam(wood, [s * 0.465, 0.091, 0.871], [s * 0.938, 0.208, 0.007], 0.066)
      box(iron, s * 0.573, 0.432, 0.958, 0.038, 0.497, 0.052)
      rod(iron, [s * 0.573, 0.671, 0.954], [s * 0.573, 0.491, 1.231], 0.021)
      box(wood, s * 0.573, 0.241, 1.221, 0.051, 0.482, 0.049)
      box(iron, s * 0.419, 1.384, 0.816, 0.175, 0.136, 0.051)
      rod(lit, [s * 0.419, 1.367, 0.84], [s * 0.419, 1.367, 0.903], 0.043, 12)
      rod(brass, [s * 0.441, 1.28, 0.821], [s * 0.441, 1.278, 0.853], 0.022)
      place(s * 0.578, 0.769, 0.398, (s * PI) / 2, () => {
        line(7, 0.749, (u) => box(iron, u, 0, 0.024, 0.013, 0.386, 0.029))
        box(brass, 0, 0.098, 0.032, 0.754, 0.033, 0.023)
      })
      box(woodDark, s * 0.806, 1.969, -0.407, 0.08, 0.076, 0.514)
      box(iron, s * 0.552, 1.681, -0.793, 0.048, 0.546, 0.032)
      beam(woodDark, [s * 0.807, 1.971, -0.4], [s * 0.53, 1.669, -0.794], 0.041)
    }
    box(wood, 0, 1.787, -0.79, 1.155, 0.067, 0.074)
    place(0, 1.56, -0.827, PI, () => board(0.599, 0.352))
    box(woodDark, 0, 1.669, -0.794, 1.161, 0.053, 0.053)
    lamp(0.51, 1.767, -0.783, 0.767)
    // Roof sling, return shoes and snow-shedding guard over the cable.
    for (const s of sides) {
      beam(iron, [0, 1.73, 0.384], [s * 0.459, 1.502, 0.386], 0.036)
      box(iron, s * 0.463, 1.528, 0.385, 0.043, 0.074, 0.789)
      box(bronze, s * 0.46, 1.559, 0.072, 0.077, 0.052, 0.117)
      rod(
        iron,
        [0.788, 1.69 + 0.265 * (s > 0 ? 1 : 0), -0.193],
        [0.788, 1.69 + 0.265 * (s > 0 ? 1 : 0), -0.746],
        0.016,
      )
    }
    box(woodDark, 0.788, 1.817, -0.703, 0.064, 0.334, 0.098)
    beam(wood, [0.776, 1.731, -0.697], [0.813, 1.763, -0.19], 0.051)
  }
  function skyport() {
    // The craft rests in two padded stone saddles below the high quay.
    // A cut in the rear retaining wall admits the boarding stair.
    base(0, 0, -0.277, 2.29, 0.547, 0.581, 4)
    base(0.529, 0, -0.851, 1.211, 0.547, 0.571, 4)
    base(-1.013, 0, -0.851, 0.264, 0.547, 0.571, 4)
    line(15, 2.206, (u) => {
      const full = u < -0.894 || u > -0.021
      box(vary(oak), u, 0.559, full ? -0.569 : -0.282, 0.137, 0.043, full ? 1.147 : 0.58)
    })
    for (const s of sides) {
      const x = 0.651 * s
      base(x, 0, 0.453, 0.332, 0.141, 1.202, 1)
      box(stone, x, 0.258, 0.608, 0.233, 0.256, 0.434)
      for (const t of sides) {
        beam(wood, [x, 0.178, 0.627 + t * 0.156], [x, 0.547, 0.627 + t * 0.317], 0.088)
        beam(brass, [x, 0.466, 0.618 + t * 0.289], [x, 0.493, 0.618 + t * 0.204], 0.066)
      }
      place(0.926 * s, 0.576, -0.581, (s * PI) / 2, () => rail(0.977, 0.259))
      box(paint, 0.921 * s, 0.845, -0.185, 0.069, 0.543, 0.067)
      rope([x, 0.672, 0.558], [0.921 * s, 1.047, -0.186], 0.079)
    }
    hull(-0.016, 0.343, 0.611, 2.262, 0.62, 0.337, paint)
    // A gilded dorsal mast and tapered sail stand above the
    // keel. A curved lateen sail replaces a houseboat's barrel cover.
    const mast = -0.214
    cyl(woodDark, mast, 0.541, 0.612, 0.038, 1.796, 0.026)
    rock(jade, mast, 2.343, 0.612, 0.086, 0.173, 0.09)
    const sail = (u, t) => [
      mast + 0.932 * t * (1 - u * 0.883),
      0.867 + 1.331 * u + 0.121 * t,
      0.612 + (0.153 * sin(t * PI) + 0.018 * sin(6 * t * PI)) * sin(u * PI),
    ]
    canopy(22, 18, sail, (i, j) =>
      i === 18 || i === 19 || i < 2 ? roof : j === 4 || j === 5 ? cloth : linen,
    )
    // Reefing ties, hand sewn panel seams and mast hoops follow the
    // actual bowed canvas. The upper grommets get closer as the sail tapers.
    for (const u of [2 / 11, 5 / 11, 8 / 11]) {
      for (let j = 0; j < 18; j++) {
        const pt = (t) => {
          const [x, y, z] = sail(u, t)
          return [x, y, z + 0.003]
        }
        rod(tone(hemp, 0.89), pt(j / 18), pt((j + 1) / 18), 0.0034, 5, false)
        if (j % 6 !== 3) continue
        const [x, y, z] = pt(j / 18)
        rod(hemp, [x, y, z], [x + 0.006, y - 0.065, z + 0.014], 0.004, 5)
        rod(hemp, [x, y, z], [x - 0.011, y - 0.05, z + 0.017], 0.004, 5)
        rod(brass, [x, y, z - 0.005], [x, y, z + 0.01], 0.011, 9)
      }
    }
    for (let j = 0; j <= 8; j++) {
      const [, y] = sail(j / 8, 0)
      hoop(bronze, [mast, y, 0.612], axleX, axleZ, 0.04, 0.006, 14)
    }
    for (const j of [0, 3, 6, 9]) {
      for (let i = 0; i < 11; i++)
        rod(brass, sail(i / 11, j / 9), sail((i + 1) / 11, j / 9), 0.011, 6, false)
    }
    // Two taut stays connect the masthead to the raised stems.
    for (const s of sides) {
      box(paint, s * 0.874, 0.731, 0.608, 0.068, 0.232, 0.068)
      rod(brass, [s * 0.874, 0.822, 0.61], [mast, 2.271, 0.612], 0.011)
      place(0.924 * s, 0.98, -0.178, 0, () => lamp(0, 0.174, 0, 0.747))
      for (const t of sides) {
        const p = (u, w) => [
          s * (0.166 + 0.536 * u + 0.294 * w),
          0.492 + 0.136 * u + 0.398 * w - 0.099 * sin(PI * w),
          0.611 + t * (0.248 + 0.27 * w - 0.023 * u),
        ]
        canopy(6, 5, p, (i, j) => (j === 4 ? brass : roof))
        for (const u of [0, 0.5, 1]) beam(brass, p(u, 0), p(u, 1), 0.024)
      }
    }
    // Thwarts and rudder remain aboard while the sails are set.
    for (const x of [0.139, 0.427]) {
      box(oak, x, 0.648, 0.611, 0.099, 0.051, 0.482)
      for (const s of sides) box(woodDark, x, 0.59, 0.611 + s * 0.163, 0.047, 0.137, 0.048)
    }
    rod(brass, [-1.062, 0.755, 0.613], [-1.168, 0.548, 0.613], 0.026)
    box(paint, -1.173, 0.471, 0.613, 0.139, 0.316, 0.076, 0, 0, -0.398)
    box(wood, -0.386, 0.576, 0.122, 0.452, 0.052, 0.384)
    for (const s of sides) box(brass, -0.386 + s * 0.203, 0.607, 0.118, 0.019, 0.037, 0.405)
    place(0.399, 0.58, -0.849, PI, () => {
      for (const s of sides) cyl(paint, 0.331 * s, 0, 0, 0.044, 0.819)
      box(woodDark, 0, 0.794, 0, 0.915, 0.092, 0.101)
      cover(0, 0.838, 0, 1.061, 0.491, 0.211)
      place(0, 0.459, 0, 0, () => board(0.634, 0.466))
      // A star chart faces the crew on the inner side.
      box(roof, 0, 0.456, -0.026, 0.59, 0.397, 0.031)
      const points = [
        [-0.243, 0.392, -0.048],
        [-0.138, 0.524, -0.049],
        [0.025, 0.421, -0.05],
        [0.174, 0.588, -0.05],
        [0.21, 0.381, -0.05],
      ]
      for (const [j, p] of points.entries()) {
        if (j) rod(brass, points[j - 1], p, 0.009, 6)
        rock(lit, ...p, 0.042)
      }
    })
    place(-0.462, 0, 0, PI, () => stairs(0, 0.547, 0.581, 0.573, 5))
  }

  function lockhouse() {
    box(water, 0, 0.048, 0, 2.489, 0.096, 2.481)
    for (const s of sides) {
      const x = 0.873 * s
      base(x, 0, 0, 0.623, 0.312, 2.433, 3)
      base(x, 0.311, 0, 0.571, 1.179, 1.187, 8)
      box(stone, x, 1.456, 0, 0.695, 0.164, 1.271)
      for (const sign of sides) {
        // Mooring posts and ogee kneebraces on both approach walls.
        const z = sign * 0.932
        cyl(woodDark, 0.891 * s, 0.306, z, 0.083, 0.275)
        cyl(oak, 0.891 * s, 0.568, z, 0.094, 0.039)
        for (const y of [0.441, 0.469, 0.497]) cyl(hemp, 0.891 * s, y, z, 0.098, 0.022)
        beam(oak, [x, 0.99, sign * 0.568], [x, 1.517, sign * 0.781], 0.089)
        box(woodDark, x, 1.444, 0.648 * sign, 0.144, 0.098, 0.268)
        box(iron, x, 1.431, 0.763 * sign, 0.177, 0.045, 0.038)
        place(x, 0.349, 0.594 * sign, sign > 0 ? 0 : PI, () => {
          box(woodDark, 0.126, 0.508, 0.034, 0.128, 0.94, 0.064)
          line(10, 0.849, (u, i) =>
            box(i % 5 ? linen : paint, 0.112, 0.521 + u, 0.069, i % 5 ? 0.079 : 0.126, 0.031, 0.013),
          )
          for (const t of sides) box(wood, t * 0.246, 0.543, 0.021, 0.047, 1.101, 0.065)
          hoop(bronze, [-0.111, 0.46, 0.092], axleX, axleY, 0.088, 0.014, 18)
          rod(iron, [-0.111, 0.548, -0.011], [-0.111, 0.548, 0.118], 0.022)
        })
      }
      place(1.159 * s, 0.682, 0, (s * PI) / 2, () => board(0.547, 0.409))
      // The sluice travels in paired guides, clear of both quays.
      for (const t of sides) box(woodDark, s * 0.529, 0.827, -0.318 + t * 0.102, 0.116, 1.612, 0.097)
      box(iron, s * 0.534, 0.916, -0.318, 0.038, 1.248, 0.147)
      place(x, 1.534, 0, (s * PI) / 2, () => rail(1.425, 0.244, 0.029))
    }
    // The keeper's room straddles the channel. A covered upstream
    // balcony leaves space to service the exposed winch on the rear.
    box(wood, 0, 1.542, 0, 2.301, 0.106, 1.638)
    portico(0, 1.592, 0.167, 1.973, 0.893, 0.861, 0.451)
    place(0, 1.589, 0.609, 0, () => lightFrame(1.862, 0.751, 5))
    place(0, 1.587, -0.291, PI, () => lightFrame(1.823, 0.757, 4))
    // A low return protects either end of the winch gallery.
    for (const s of sides) place(s * 0.758, 1.592, -0.755, PI, () => rail(0.471, 0.196, 0.065))
    for (const s of sides) {
      place(0.977 * s, 1.591, 0.154, (s * PI) / 2, () => lightFrame(0.839, 0.763, 2))
      lamp(0.738 * s, 1.497, 0.696, 0.94)
      box(oak, s * 0.413, 1.758, -0.638, 0.083, 0.344, 0.106)
      beam(wood, [s * 0.411, 1.601, -0.421], [s * 0.411, 1.862, -0.649], 0.056)
      rod(iron, [s * 0.359, 1.848, -0.653], [s * 0.359, 1.598, -0.326], 0.024)
      rod(hemp, [s * 0.359, 1.553, -0.324], [s * 0.359, 1.234, -0.324], 0.019)
      for (let j = 0; j < 5; j++) cyl(iron, s * 0.359, 1.253 + 0.057 * j, -0.324, 0.029, 0.018)
      box(woodDark, s * 0.394, 1.314, -0.318, 0.068, 0.406, 0.167)
    }
    rod(woodDark, [-0.627, 1.877, -0.646], [0.598, 1.877, -0.646], 0.065, 14)
    for (const s of sides) {
      rod(brass, [s * 0.289, 1.877, -0.646], [s * 0.39, 1.877, -0.646], 0.087, 12)
      beam(iron, [s * 0.577, 2.047, -0.651], [s * 0.577, 1.708, -0.65], 0.027)
      rod(oak, [s * 0.577, 1.727, -0.658], [s * 0.577, 1.727, -0.814], 0.023)
    }
    for (let j = 0; j < 4; j++) box(vary(wood), 0, 1.187 + 0.091 * j, -0.318, 1.046, 0.09, 0.113)
    box(iron, 0, 1.133, -0.318, 1.067, 0.046, 0.151)
    // Carved portal inscription hangs below the front tie.
    box(woodDark, 0, 1.492, 0.826, 0.709, 0.237, 0.082)
    box(paint, 0, 1.49, 0.873, 0.644, 0.188, 0.03)
    line(3, 0.575, (u) => box(brass, u, 1.49, 0.892, 0.089, 0.089, 0.016, 0, 0, 0.785))
  }
  function caravanGate() {
    // A paved wheel track runs right through the lower vault. Both
    // gate leaves are folded against the inside faces of the towers.
    line(8, 2.428, (z, i) => {
      for (const s of sides) box(vary(stone), 0.293 * s, 0.046, z, 0.581, 0.092, 0.298)
      for (const s of sides) box(mortar, 0.373 * s, 0.092, z, 0.025, 0.006, 0.301)
    })
    vault(0, 1.156, 0, 0.58, 0.614, 0.196, 1.329, wall, 4, 17)
    for (const s of sides) {
      const x = 0.926 * s
      base(x, 0, 0, 0.633, 0.346, 1.642, 3)
      base(x, 0.345, 0, 0.552, 1.839, 1.412, 8, wall)
      for (const t of sides) {
        box(cream, x + 0.185 * t, 1.113, 0, 0.142, 1.798, 1.51)
        box(blue, x, 1.967, 0.714 * t, 0.473, 0.094, 0.102)
        line(5, 0.426, (u) => box(brass, x + u, 1.966, 0.768 * t, 0.042, 0.042, 0.011, 0, 0, 0.785))
        place(x, 0.381, 0.731 * t, t > 0 ? 0 : PI, () => {
          if (t > 0) {
            box(cream, 0, 0.493, 0.034, 0.32, 0.657, 0.087)
            screen(0, 0.516, 0.091, 0.21, 0.517)
            vault(0, 0.772, 0.093, 0.107, 0.092, 0.049, 0.141, cream, 1, 8)
            box(blue, 0, 0.238, 0.089, 0.367, 0.051, 0.181)
            louvre(0, 1.191, 0.018, 0.259, 0.149)
          } else {
            box(wood, 0, 0.394, 0.029, 0.269, 0.802, 0.041)
            screen(0, 0.391, 0.042, 0.218, 0.734, true)
            screen(0, 1.14, 0.029, 0.219, 0.291)
          }
        })
        box(stone, x, 2.173, t * 0.664, 0.696, 0.132, 0.242)
        box(woodDark, x, 2.006, t * 0.785, 0.071, 0.061, 0.221)
        lamp(x, 2.027, 0.85 * t, 0.861)
      }
      place(s * 1.199, 0.367, 0, (s * PI) / 2, () => {
        for (const t of sides) {
          box(cream, 0.388 * t, 0.812, 0.018, 0.179, 0.828, 0.056)
          box(woodDark, 0.388 * t, 0.853, 0.048, 0.058, 0.442, 0.019)
          box(blue, 0.388 * t, 1.255, 0.045, 0.227, 0.061, 0.087)
        }
        louvre(0, 0.726, 0.021, 0.254, 0.223)
        box(woodDark, 0, 0.991, 0.024, 0.67, 0.059, 0.077)
        for (const t of sides) beam(oak, [0.292 * t, 0.989, 0.039], [0.144 * t, 0.756, 0.038], 0.024)
      })
      box(blue, x, 2.129, 0, 0.653, 0.069, 1.572)
      box(cream, x, 2.235, 0, 0.683, 0.098, 1.587)
      // Stepped merlons along the wall walk.
      for (const t of sides) {
        box(wall, x, 2.332, t * 0.713, 0.576, 0.202, 0.127)
        line(5, 1.421, (z) => {
          box(cream, x + 0.237 * t, 2.404, z, 0.135, 0.278, 0.14)
          box(roof, x + 0.237 * t, 2.548, z, 0.139, 0.047, 0.156)
        })
      }
      place(0.552 * s, 0.104, 0.069, (-s * PI) / 2, () => {
        line(7, 0.521, (u) => box(vary(wood), u, 0.507, 0, 0.072, 1.014, 0.064))
        for (const y of [0.139, 0.902]) box(iron, 0.18, y, -0.051, 0.078, 0.083, 0.157)
        for (const y of [0.137, 0.537, 0.903]) {
          box(iron, 0, y, 0.039, 0.542, 0.044, 0.037)
          line(4, 0.47, (u) => rod(brass, [u, y, 0.033], [u, y, 0.079], 0.019, 8))
        }
      })
      base(x, 0, -0.892, 0.456, 0.223, 0.233, 2)
      base(x, 0, -1.076, 0.493, 0.121, 0.168, 1)
      // A copper-capped roof shelters the inspection platform.
      box(cream, x, 2.348, -0.047, 0.434, 0.136, 0.516)
      dome(x, 2.405, -0.048, 0.202)
      cyl(brass, x, 2.565, -0.048, 0.099, 0.092, 0.047)
    }
    box(cream, 0, 1.961, 0, 1.32, 0.215, 1.365)
    box(blue, 0, 2.067, 0, 1.342, 0.049, 1.39)
    for (const s of sides) {
      place(0, 0, s * 0.676, s > 0 ? 0 : PI, () => {
        vault(0, 1.156, 0.014, 0.561, 0.587, 0.117, 0.121, cream, 1, 19)
        vault(0, 1.156, 0.077, 0.586, 0.622, 0.032, 0.032, blue, 1, 19)
        box(paint, 0, 1.943, 0.024, 0.799, 0.133, 0.103)
        line(7, 0.707, (u) => box(brass, u, 1.94, 0.079, 0.052, 0.052, 0.021, 0, 0, 0.785))
      })
      line(5, 1.365, (x) => box(wall, x, 2.161, s * 0.581, 0.138, 0.183, 0.121))
    }
    pennant(-0.935, 2.254, 0.416, 0.827, true)
  }
  function snowPass() {
    // A windproof patrol room sits over a track with recessed runners.
    base(0, 0, 0, 1.552, 0.136, 2.431, 1)
    for (const s of sides) {
      const x = 0.911 * s
      box(ice, 0.518 * s, 0.167, 0, 0.323, 0.067, 2.317)
      box(iron, 0.305 * s, 0.136, 0, 0.024, 0.009, 2.418)
      base(x, 0, -0.083, 0.574, 0.433, 1.467, 3)
      for (const t of sides) {
        const z = -0.093 + 0.51 * t
        cyl(woodDark, x, 0.411, z, 0.116, 1.097, 0.104, 12)
        for (const y of [0.509, 1.218]) cyl(iron, x, y, z, 0.128, 0.071, 0.131, 12)
        beam(oak, [x, 1.028, z], [s * 0.526, 1.461, z], 0.084)
        beam(wood, [x, 1.033, z], [x, 1.474, -0.092], 0.083)
        if (s > 0) box(woodDark, 0, 1.486, z, 2.32, 0.144, 0.152)
      }
      place(x, 0.411, -0.094, (s * PI) / 2, () => {
        line(8, 0.89, (z) => box(vary(wood), z, 0.414, 0, 0.109, 0.831, 0.077))
        box(iron, 0, 0.817, 0, 1.088, 0.074, 0.111)
        box(iron, 0, 0.137, 0, 1.063, 0.043, 0.106)
        beam(oak, [-0.423, 0.174, 0.062], [0.426, 0.795, 0.059], 0.043)
        box(ice, 0, 0.879, 0.011, 1.082, 0.047, 0.178)
      })
      box(woodDark, x, 1.525, -0.103, 0.206, 0.162, 1.667)
      for (const t of sides)
        beam(wood, [x, 0.905, t * 0.504 - 0.096], [x, 1.532, t * 0.798 - 0.096], 0.088)
      box(iron, s * 0.638, 1.427, 0.596, 0.054, 0.046, 0.436)
      lamp(s * 0.638, 1.428, 0.723, 0.954)
      // Pole spacing gives the travellers a line to follow under snow.
      cyl(paint, s * 0.731, 0.108, 1.053, 0.036, 0.825)
      for (const y of [0.328, 0.558, 0.788]) cyl(cream, s * 0.731, y, 1.053, 0.039, 0.096)
      rock(ice, s * 0.731, 0.976, 1.053, 0.112, 0.127, 0.112)
    }
    box(woodDark, 0, 1.589, -0.093, 2.284, 0.106, 1.742)
    line(17, 2.256, (u) => box(vary(oak), u, 1.647, -0.093, 0.126, 0.033, 1.745))
    portico(0, 1.661, -0.244, 1.673, 0.946, 0.842, 0.544)
    for (const s of sides) {
      place(s * 0.847, 1.649, -0.243, (s * PI) / 2, () => {
        box(woodDark, 0, 0.384, 0, 0.969, 0.793, 0.072)
        screen(0, 0.421, 0.046, 0.389, 0.376)
      })
      place(0, 1.658, -0.235 + 0.476 * s, s > 0 ? 0 : PI, () => lightFrame(1.658, 0.787, 4))
    }
    place(0, 1.658, 0.697, 0, () => rail(2.097, 0.227, 0.061))
    box(ice, 0, 1.987, 0.693, 2.147, 0.039, 0.093)
    place(-0.808, 0.058, -1.113, PI, () => ladder(1.921, 0.216, 0.341))
    box(stone, -0.806, 0.069, -1.073, 0.291, 0.139, 0.328)
    place(0.925, 0.859, -0.674, PI, () => board(0.363, 0.471))
    place(-0.921, 0.823, 0.551, 0, () => board(0.383, 0.492))
    place(0.906, 1.013, 0.568, 0, () => suspendedBell(0.161, 0.143, 0.351))
    box(wood, 0.911, 1.174, 0.548, 0.088, 0.061, 0.387)
    // Shutters and a loaded rack face the windward approach.
    for (const s of sides) {
      box(paint, 0.69 * s, 1.864, 0.307, 0.168, 0.415, 0.031)
      for (const y of [1.798, 1.979]) box(iron, 0.69 * s, y, 0.329, 0.199, 0.029, 0.033)
      cyl(iron, s * 0.798, 0.424, 0.568, 0.058, 0.069)
    }
    place(0.891, 0.43, -0.119, PI / 2, () => {
      for (const i of sides) beam(wood, [i * 0.341, 0.174, 0.178], [i * 0.341, 0.344, 0.039], 0.043)
      box(wood, 0, 0.19, 0.142, 0.817, 0.066, 0.193)
      for (const h of [0.258, 0.365]) rod(oak, [-0.42, h, 0.159], [0.42, h, 0.159], 0.061, 9)
      box(ice, 0, 0.456, 0.154, 0.827, 0.078, 0.171)
    })
  }
  function heavenGate() {
    // The circular opening rests on stone shoes between carved posts.
    terrace(0.207, 1.249, 2)
    for (const s of sides) place(0, 0, 0, s > 0 ? 0 : PI, () => stairs(0, 0.804, 0.211, 1.012, 3))
    const center = 1.106
    for (const s of sides) {
      const x = 0.988 * s
      base(x, 0, 0, 0.411, 0.312, 0.877, 3)
      cyl(stone, x, 0.286, 0, 0.178, 0.203, 0.122, 8)
      cyl(paint, x, 0.431, 0, 0.097, 1.698, 0.079, 16)
      for (const y of [0.503, 1.407, 1.981]) cyl(brass, x, y, 0, 0.109, 0.054, 0.107, 12)
      bracket(x, 1.981, 0, 0)
      bracket(x, 1.981, 0, PI)
      for (const t of sides) {
        const z = 0.49 * t
        cyl(stone, x, 0.237, z, 0.126, 0.189, 0.108, 8)
        beam(wood, [x, 0.304, z], [x, 1.358, 0], 0.068)
      }
    }
    // Concentric mouldings on either face follow the same spring line.
    const arc = (a, r, z) => [r * cos(a), center + r * sin(a), z]
    circle(48, (a, j) => {
      const b = a + TAU / 48
      const p = (r, z) => arc(a, r, z),
        q = (r, z) => arc(b, r, z)
      const core = j % 4 ? wall : cream
      quad(core, p(0.819, 0.129), q(0.819, 0.129), q(0.819, -0.129), p(0.819, -0.129))
      quad(core, p(0.974, 0.129), p(0.974, -0.129), q(0.974, -0.129), q(0.974, 0.129))
      for (const s of sides) {
        const A = p(0.819, s * 0.129),
          B = q(0.819, s * 0.129),
          C = q(0.974, s * 0.129),
          D = p(0.974, s * 0.129)
        if (s > 0) quad(core, A, D, C, B)
        else quad(core, A, B, C, D)
        for (const r of [0.831, 0.949])
          rod(r < 0.9 ? paint : brass, p(r, s * 0.136), q(r, s * 0.136), 0.024, 7, false)
        if (j % 3 === 0) rock(jade, ...p(0.893, s * 0.133), 0.063, 0.066, 0.082)
      }
    })
    // The ring passes into the footing. Four radial shoes anchor
    // its bronze mouldings to the stone path.
    box(cream, 0, 0.253, 0, 0.989, 0.152, 1.529)
    for (const s of sides) {
      box(stone, s * 0.59, 0.292, 0, 0.271, 0.224, 0.471)
      box(brass, s * 0.59, 0.405, 0, 0.287, 0.034, 0.49)
      rod(bronze, [s * 0.565, 0.348, -0.241], [s * 0.565, 0.348, 0.241], 0.069)
      rod(brass, [s * 0.565, 0.348, -0.257], [s * 0.565, 0.348, 0.257], 0.034)
      // Short lengths of stone balustrade follow the stepped axis.
      for (const t of sides)
        place(0.521 * s, 0.206, t * 0.627, (PI / 2) * s, () => {
          for (const u of sides) cyl(stone, 0.174 * u, 0, 0, 0.057, 0.296, 0.047, 8)
          box(cream, 0, 0.209, 0, 0.419, 0.055, 0.077)
          box(cream, 0, 0.061, 0, 0.417, 0.057, 0.076)
          line(3, 0.302, (x) => box(stone, x, 0.148, 0, 0.025, 0.149, 0.028))
        })
    }
    for (const t of sides) {
      box(woodDark, 0, 2.134, 0.136 * t, 2.243, 0.151, 0.107)
      box(brass, 0, 2.142, 0.197 * t, 2.298, 0.025, 0.027)
      beam(paint, [-0.972, 1.544, 0], [-0.539, 2.092, 0.138 * t], 0.053)
      beam(paint, [0.972, 1.544, 0], [0.539, 2.092, 0.138 * t], 0.053)
    }
    cover(0, 2.197, 0, 2.431, 1.085, 0.533, true)
    for (const s of sides) {
      const x = 1.148 * s
      box(brass, x, 2.061, 0, 0.053, 0.043, 0.765)
      for (const t of sides) {
        place(x, 0, 0.367 * t, 0, () => suspendedBell(2.062, 0.082, 0.223))
        rod(hemp, [x, 1.881, t * 0.369], [x, 1.462, t * 0.369], 0.011, 6)
        rock(lit, x, 1.582, 0.371 * t, 0.074, 0.128, 0.074)
        box(cloth, x, 1.351, t * 0.367, 0.077, 0.252, 0.024)
      }
    }
  }

  function floodPagoda() {
    // A short stone approach crosses the datum channel. The red gauge
    // boards and flood drum remain visible above the normal waterline.
    box(water, 0, 0.037, 0, 2.493, 0.074, 2.502)
    base(0, 0, 0, 1.931, 0.225, 1.796, 2)
    for (let j = 0; j < 3; j++) {
      const w = 1.597 - 0.318 * j,
        h = 0.907 - 0.071 * j,
        y = 0.215 + 1.228 * j
      room(0, y, 0, w, w * 0.937, h, 0.429 + 0.068 * j, j === 2 ? 'open' : 'tower')
      if (j) {
        box(woodDark, 0, y + 0.004, 0, w + 0.376, 0.062, w + 0.289)
        cardinal(0, y, 0, w + 0.323, w + 0.241, (width) => rail(width, 0.207, 0.034))
        cardinal(0, y - 0.17, 0, w + 0.021, w - 0.043, (width) => {
          line(6, width, (u) => beam(oak, [u, -0.091, -0.059], [u, 0.143, 0.161], 0.044))
          box(paint, 0, 0.067, 0, width, 0.048, 0.07)
          box(brass, 0, 0.108, 0, width, 0.017, 0.076)
        })
      }
      if (j !== 2) box(woodDark, 0, y + 1.036, 0, w - 0.27, 0.401, w - 0.314)
      for (const s of sides) lamp(s * w * 0.47, y + h + 0.016, w * 0.48 + 0.078, 0.68)
    }
    stairs(0, 0.916, 0.233, 0.842)
    box(stone, 0, 0.113, 0.976, 0.826, 0.225, 0.339)
    for (const s of sides) {
      place(1.023 * s, 0, 0.732, 0, () => {
        box(woodDark, 0, 0.54, 0, 0.109, 1.079, 0.127)
        box(cream, 0, 0.556, 0.062, 0.091, 0.932, 0.021)
        for (let i = 0; i < 15; i++)
          box(i % 5 ? iron : paint, -0.009, 0.13 + 0.06 * i, 0.074, i % 5 ? 0.044 : 0.081, 0.022, 0.014)
        box(wood, 0, 0.623, -0.118, 0.212, 0.072, 0.203)
        rod(bronze, [0, 1.022, -0.086], [0, 1.022, 0.087], 0.023)
      })
    }
    // An end-on drum sits on a pair of racks under the upper tie.
    const y = 3.119
    for (const s of sides) {
      const x = 0.39 * s
      beam(wood, [x, 3.398, 0.391], [x, 3.398, 0.589], 0.031)
      cyl(lit, x, 3.197, 0.545, 0.035, 0.194, 0.035, 9)
      for (const h of [3.181, 3.371]) cyl(brass, x, h, 0.545, 0.054, 0.032, 0.053, 9)
    }
    for (const s of sides) {
      const x = 0.312 * s
      box(woodDark, x, y - 0.067, 0, 0.062, 0.533, 0.074)
      box(wood, x, y - 0.302, 0, 0.111, 0.066, 0.494)
      for (const t of sides) beam(oak, [x, y - 0.296, t * 0.207], [x, y - 0.036, 0], 0.041)
      rod(iron, [s * 0.183, y, 0], [s * 0.367, y, 0], 0.033, 12)
      rod(linen, [0, y, 0.166 * s], [0, y, 0.189 * s], 0.199, 22)
      hoop(brass, [0, y, 0.196 * s], axleX, axleY, 0.199, 0.017, 21)
    }
    rod(paint, [0, y, -0.173], [0, y, 0.173], 0.219, 20)
    box(wood, 0, 3.397, 0, 1.022, 0.099, 0.117)
    lathe(brass, 0, 3.891, 0, [
      [0, 0.128],
      [0.132, 0.046],
      [0.205, 0.099],
      [0.329, 0.045],
      [0.399, 0.068],
      [0.485, 0],
    ])
  }
  function camelWatch() {
    // The battered octagonal shaft carries a ring of corbelled oriels.
    // Its apothem is used for every vent, landing and lintel location.
    const n = 8,
      angle = PI / n
    const facet = (t, fn) => place(0, 0, 0, t, fn)
    const radius = (y) => 0.852 - 0.109 * y
    const band = (color, y, h, r, top = r) =>
      facet(angle, () => cyl(color, 0, y, 0, r / cos(angle), h, top / cos(angle), 8))
    band(stone, 0, 0.213, 0.925, 0.903)
    stairs(0, 0.899, 0.215, 0.638)
    for (let j = 0; j < 15; j++) {
      const y = 0.21 + j * 0.152
      band(vary(wall, 0.076), y, 0.154, radius(y), radius(y + 0.154))
    }
    band(cream, 0.244, 0.145, 0.88, 0.866)
    band(blue, 0.381, 0.061, 0.874, 0.87)
    for (const y of [1.298, 2.192]) {
      band(cream, y, 0.147, radius(y) + 0.037, radius(y) + 0.023)
      band(blue, y + 0.12, 0.044, radius(y) + 0.057, radius(y) + 0.045)
    }
    band(cream, 2.47, 0.234, 0.631, 0.891)
    band(roof, 2.695, 0.067, 0.929)
    band(wall, 2.757, 0.056, 0.901)
    circle(8, (a, j) =>
      facet(a, () => {
        const z = radius(0.887)
        if (j === 0) {
          box(cream, 0, 0.687, z - 0.014, 0.562, 0.968, 0.199)
          arch(0, 0.222, z + 0.069, 0.421, 0.805)
        } else {
          // Vent and shutter sit in a deep reveal. The planted sill
          // returns into the wall even at the narrower upper courses.
          box(cream, 0, 0.87, z - 0.009, 0.348, 0.672, 0.117)
          if (j % 2) louvre(0, 0.849, z + 0.056, 0.177, 0.345)
          else screen(0, 0.863, z + 0.059, 0.22, 0.467)
        }
        box(woodDark, 0, 1.533, 0.703, 0.407, 0.057, 0.329)
        for (const s of sides) {
          beam(oak, [s * 0.153, 1.276, 0.653], [s * 0.158, 1.537, 0.813], 0.037)
          box(woodDark, s * 0.175, 1.804, 0.806, 0.041, 0.497, 0.052)
        }
        box(wood, 0, 1.798, 0.697, 0.379, 0.453, 0.241)
        screen(0, 1.803, 0.812, 0.311, 0.342)
        box(woodDark, 0, 2.054, 0.703, 0.449, 0.079, 0.396, 0.177)
        box(roof, 0, 2.087, 0.719, 0.477, 0.056, 0.417, 0.177)
        for (const s of sides) {
          box(woodDark, 0.213 * s, 2.497, 0.684, 0.071, 0.064, 0.49)
          beam(oak, [0.215 * s, 2.274, 0.536], [0.208 * s, 2.485, 0.872], 0.041)
        }
        const r = 0.748
        cyl(cream, 0, 2.814, r, 0.094, 0.077)
        cyl(wall, 0, 2.879, r, 0.053, 0.551)
        cyl(blue, 0, 3.387, r, 0.085, 0.072, 0.099)
        box(wall, 0, 2.843, r, 0.139, 0.132, 0.126)
        facet(angle, () => {
          const outer = r * cos(angle)
          box(wall, 0, 2.902, outer, 0.489, 0.179, 0.071)
          box(cream, 0, 2.993, outer, 0.502, 0.031, 0.094)
          vault(0, 3.423, outer, 0.234, 0.198, 0.076, 0.158, wall, 1, 9)
          if (j % 2 === 0 || j === 7) place(0, 0, outer, 0, () => suspendedBell(3.63, 0.092, 0.337))
        })
      }),
    )
    band(woodDark, 3.678, 0.066, 0.934)
    band(cream, 3.733, 0.082, 0.892)
    // A shallow segmented copper cap leaves the bell gallery open.
    facet(angle, () =>
      lathe(
        roof,
        0,
        3.79,
        0,
        [
          [0, 0.884],
          [0.116, 0.715],
          [0.194, 0.542],
          [0.324, 0.087],
          [0.332, 0],
        ],
        8,
      ),
    )
    circle(8, (a) => {
      const p = (r, h) => [r * sin(a + angle), h, r * cos(a + angle)]
      rod(brass, p(0.885, 3.795), p(0.702, 3.923), 0.017)
      rod(brass, p(0.702, 3.923), p(0.079, 4.122), 0.017)
    })
    cyl(brass, 0, 4.094, 0, 0.075, 0.157, 0.022)
    rock(blue, 0, 4.263, 0, 0.145, 0.169, 0.145)
    lamp(0, 3.698, 0.912, 0.798)
    // Wind direction can be read from the open lookout.
    cyl(woodDark, 0, 4.13, 0, 0.023, 0.264)
    rod(brass, [-0.327, 4.375, 0], [0.319, 4.375, 0], 0.013, 7)
    clothPanel(cloth, [-0.316, 4.316, 0], [-0.116, 4.35, 0], [-0.116, 4.398, 0], [-0.316, 4.439, 0])
    for (const s of sides) rod(brass, [0.317, 4.375, 0], [0.193, 4.375 + 0.061 * s, 0], 0.019)
    place(0, 0, -1.043, PI, () => ladder(2.855, 0.247, 0.476))
    box(stone, 0, 0.113, -0.934, 0.535, 0.226, 0.377)
    box(wood, 0, 2.694, -0.898, 0.456, 0.064, 0.46)
    for (const s of sides) beam(woodDark, [0.19 * s, 2.29, -0.564], [0.19 * s, 2.694, -1.067], 0.057)
  }
  function headframe() {
    base(0, 0, -0.184, 1.966, 0.245, 1.642, 2)
    // The two suspended loads have their own shaft collars. Leaving a
    // clear mouth in front of the timber bents avoids lifting through
    // a succession of solid plank floors.
    for (const s of sides) {
      const x = 0.346 * s
      box(iron, x, 0.108, 0.951, 0.59, 0.215, 0.632)
      box(black, x, 0.219, 0.971, 0.482, 0.021, 0.473)
      for (const sign of sides) {
        box(woodDark, x + sign * 0.259, 0.245, 0.968, 0.061, 0.118, 0.541)
        box(iron, x, 0.234, 0.967 + sign * 0.251, 0.562, 0.076, 0.062)
      }
      for (const t of sides) {
        const x = 0.855 * s,
          z = t * 0.79
        box(stone, x, 0.127, z, 0.281, 0.254, 0.284)
        box(iron, x, 0.244, z, 0.254, 0.116, 0.246)
      }
    }
    corners((s, t) => {
      beam(wood, [s * 0.853, 0.211, t * 0.803], [s * 0.434, 3.121, t * 0.422], 0.143)
      for (let i = 0; i < 3; i++) {
        const q = 0.783 - 0.11 * i,
          y = 0.294 + 0.828 * i
        beam(oak, [s * q, y, t * (q - 0.015)], [-s * (q - 0.107), y + 0.738, t * (q - 0.157)], 0.069)
        beam(woodDark, [s * q, y, t * q], [s * (q - 0.129), y + 0.726, -t * (q - 0.107)], 0.058)
        box(iron, s * q, y + 0.134, t * q, 0.173, 0.107, 0.186)
      }
    })
    for (let i = 0; i < 4; i++) {
      const y = 0.285 + 0.827 * i,
        w = 1.81 - 0.22 * i
      const front = 0.697 - 0.051 * i,
        back = -0.905 + 0.112 * i
      for (const z of [front, back]) box(woodDark, 0, y, z, w, 0.086, 0.091)
      for (const s of sides) {
        const x = s * w * 0.456
        box(woodDark, x, y, (front + back) / 2, 0.101, 0.092, front - back + 0.088)
        place(x, y, (front + back) / 2, (s * PI) / 2, () => rail(front - back, 0.238, 0.031))
        for (const z of [front, back]) {
          box(iron, x, y, z, 0.155, 0.151, 0.149)
          rod(brass, [x, y, z - 0.081], [x, y, z + 0.081], 0.031)
        }
      }
      line(13, w, (t) =>
        box(vary(wood), t, y + 0.043, (front + back) / 2, w / 13 - 0.006, 0.044, front - back + 0.033),
      )
      if (i) place(0, y + 0.048, front, 0, () => rail(w - 0.081, 0.204, 0.047))
    }
    portico(0, 2.807, 0, 1.103, 1.046, 0.81, 0.399)
    sheave(0, 3.303, 0.993, 0.351, -9, true)
    box(wood, 0, 3.301, 0.571, 1.171, 0.161, 0.139)
    rod(iron, [0, 3.303, 0.429], [0, 3.303, 0.976], 0.063, 16)
    for (const s of sides) {
      beam(iron, [s * 0.487, 3.307, 0.601], [0, 3.303, 0.872], 0.057)
      box(iron, 0.346 * s, 0.899, 0.993, 0.167, 0.072, 0.121)
      for (const t of sides)
        rod(iron, [0.346 * s, 0.909, 0.993], [0.346 * s + 0.126 * t, 0.764, 0.993], 0.014)
    }
    crate(0.346, 0.428, 0.993, 0.342)
    // The bucket is held on its two trunnions. Its upper rim and the ore
    // are separate from the end of the cable.
    const x = -0.346
    cyl(iron, x, 0.41, 0.993, 0.121, 0.336, 0.159, 16)
    cyl(bronze, x, 0.715, 0.993, 0.167, 0.045, 0.172, 16)
    cyl(black, x, 0.757, 0.993, 0.148, 0.016)
    circle(9, (a, j) =>
      rock(
        vary(slate, 0.237),
        x + 0.084 * sin(a),
        0.769 + 0.021 * sin(j),
        0.993 + 0.077 * cos(a),
        0.104,
        0.104,
        0.119,
        a,
      ),
    )
    for (const s of sides) {
      rod(bronze, [x + 0.134 * s, 0.73, 0.967], [x + 0.134 * s, 0.786, 1.015], 0.029)
      box(iron, 0.346 + 0.189 * s, 0.59, 0.993, 0.022, 0.296, 0.384)
      box(iron, 0.346, 0.714, 0.993 + 0.175 * s, 0.37, 0.107, 0.028)
      for (const y of [0.474, 0.695]) box(iron, 0.346 + 0.176 * s, y, 0.993, 0.032, 0.047, 0.378)
    }
    // Lower the guide rails outboard of both vertical ropes.
    for (const s of sides) {
      beam(iron, [s * 0.631, 0.211, 1.159], [s * 0.62, 2.587, 1.159], 0.049)
      for (const y of [0.44, 1.23, 2.057, 2.577]) {
        beam(iron, [s * 0.623, y, 1.159], [s * 0.612, y, 0.532], 0.042)
        beam(wood, [s * 0.623, y, 1.074], [s * 0.671, y + 0.196, 0.534], 0.046)
      }
      lamp(s * 0.492, 3.274, 0.616, 0.739)
      box(iron, 0.346 * s, 2.702, 0.834, 0.071, 0.054, 0.363)
      box(iron, 0.346 * s, 2.704, 0.965, 0.114, 0.067, 0.065)
      beam(iron, [0.346 * s, 2.699, 0.674], [0.391 * s, 2.809, 0.535], 0.047)
    }
    // Lamps illuminate the loading mouths. The horizontal safety
    // bars are kept outside the vertical ropes and suspended loads.
    for (const s of sides) {
      const x = s * 0.623
      box(iron, x, 1.217, 1.156, 0.153, 0.153, 0.063)
      rod(brass, [x, 1.217, 1.166], [x, 1.217, 1.208], 0.072, 10)
      rod(s > 0 ? fire : lit, [x, 1.217, 1.195], [x, 1.217, 1.226], 0.053, 12)
      for (const y of [0.69, 1.829, 2.37]) {
        for (const t of sides) box(t > 0 ? paint : linen, x, y + t * 0.03, 1.158, 0.054, 0.061, 0.054)
      }
      box(woodDark, x, 2.113, 1.179, 0.076, 0.055, 0.114)
      lamp(x, 2.117, 1.209, 0.614)
    }
    // Access at the rear keeps the ladder out of the travel path.
    place(0, 0.181, -1.029, PI, () => ladder(2.831, 0.291, 0.493))
    box(stone, 0, 0.124, -1.065, 0.487, 0.248, 0.321)
    box(wood, 0, 0.44, -0.839, 1.677, 0.062, 0.073)
    box(iron, 0, 2.591, -0.804, 1.208, 0.078, 0.49)
    place(0.481, 1.531, -0.738, PI, () => board(0.334, 0.379))
    box(iron, 0.483, 1.524, -0.674, 0.051, 0.361, 0.179)
    place(0, 2.805, -0.497, PI, () => lightFrame(1.097, 0.729, 3))
  }
  function chimeTower() {
    // A tall open belfry carried by four lacquered timber posts.
    terrace(0.264, 1.257, 3)
    stairs(0, 0.888, 0.264, 0.741)
    const floor = 0.263,
      tie = 2.14
    for (const s of sides) {
      place(0.853 * s, floor, 0, (PI / 2) * s, () => rail(1.503, 0.32))
      for (const t of sides) {
        const x = s * 0.792,
          z = t * 0.713
        cyl(stone, x, floor, z, 0.151, 0.234, 0.127, 8)
        cyl(brass, x, 0.454, z, 0.136, 0.078, 0.117, 12)
        cyl(paint, x, 0.498, z, 0.089, 1.611, 0.071, 14)
        bracket(x, 1.904, z, t > 0 ? 0 : PI)
        for (const y of [0.557, 1.789]) cyl(brass, x, y, z, 0.099, 0.048, 0.103)
        beam(oak, [x, 1.452, z], [x * 0.527, 2.069, z], 0.059)
        beam(wood, [x, 1.568, z], [x, 2.069, z * 0.533], 0.054)
        lamp(x, 1.945, z + t * 0.088, 0.863)
      }
      box(woodDark, 0, 2.066, s * 0.711, 1.982, 0.152, 0.173)
      box(paint, s * 0.793, 2.067, 0, 0.136, 0.142, 1.674)
      box(brass, 0, 2.053, s * 0.801, 1.936, 0.031, 0.027)
    }
    // The upper ties carry both the bell and its hanging striker.
    box(woodDark, 0, 2.074, 0, 0.178, 0.136, 1.522)
    box(wood, -0.074, 2.063, 0, 1.605, 0.143, 0.116)
    place(-0.149, 0, 0, 0, () => suspendedBell(tie - 0.086, 0.477, 1.344))
    for (const y of [1.067, 1.236, 1.309]) {
      const radius = y < 1.1 ? 0.327 : 0.316
      hoop(brass, [-0.149, y, 0], axleX, axleZ, radius, 0.018, 32)
    }
    circle(12, (a) => {
      place(-0.149, 0, 0, a, () => {
        box(brass, 0, 1.184, 0.326, 0.058, 0.062, 0.026, 0, 0, 0.785)
        rod(brass, [0, 1.344, 0.223], [0, 1.344, 0.331], 0.034, 9)
      })
    })
    const z = 0.049
    rod(woodDark, [0.247, 1.094, z], [1.174, 1.094, z], 0.08, 14)
    for (const x of [0.321, 0.979]) {
      rod(bronze, [x - 0.031, 1.094, z], [x + 0.03, 1.094, z], 0.091, 14)
      rod(hemp, [x, 1.165, z], [x * 0.797, 2.095, 0], 0.018)
    }
    cover(0, tie, 0, 2.27, 1.974, 0.658, false, true)
    box(woodDark, 0, 2.44, 0, 1.211, 0.654, 1.114)
    box(brass, 0, 2.763, 0, 1.361, 0.066, 1.255)
    // Chevron-shaped supports take the weight of the upper lantern.
    cardinal(0, 2.49, 0, 1.205, 1.11, (w) => {
      line(7, w, (u) => box(vary(paint), u, 0.009, 0.008, w / 7 - 0.012, 0.369, 0.049))
      line(6, w * 0.957, (u) => beam(oak, [u, -0.108, 0.013], [u, 0.228, 0.092], 0.057))
      box(brass, 0, 0.101, 0.036, w, 0.025, 0.044)
      box(wood, 0, 0.201, 0.057, w + 0.099, 0.064, 0.073)
    })
    // The upper lantern has an octagonal drum and its own cutwork screens.
    place(0, 2.793, 0, PI / 8, () => cyl(paint, 0, 0, 0, 0.549, 0.763, 0.482, 8))
    circle(8, (a) =>
      place(0, 2.794, 0, a, () => {
        box(woodDark, 0, 0.352, 0.466, 0.368, 0.644, 0.081)
        screen(0, 0.361, 0.512, 0.264, 0.521)
        box(brass, 0, 0.684, 0.497, 0.382, 0.058, 0.053)
        if (cos(2 * a) > 0.99) place(0, 0, 0.622, 0, () => suspendedBell(0.703, 0.074, 0.295))
        box(wood, 0, 0.695, 0.563, 0.054, 0.045, 0.209)
      }),
    )
    box(wood, 0, 3.51, 0, 1.183, 0.081, 1.179)
    cover(0, 3.538, 0, 1.751, 1.677, 0.464, true)
    place(0, 0.263, -0.884, PI, () => rail(1.526, 0.271, 0.108))
  }

  function beaconLens() {
    // Four different day marks share a rotating optic.
    // Keep the roller bed, axis and guard clearances in one coordinate
    // system, independent of the masonry or framing that carries it.
    const signal = material('glow', river ? 0xffb545 : dune ? 0xff440e : snow ? 0x269dff : 0x2bff9f)
    cyl(iron, 0, 2.631, 0, 0.741, 0.079, 0.74, 18)
    circle(18, (a) => {
      const p = (t) => [0.695 * sin(t), 2.934, 0.695 * cos(t)]
      rod(brass, p(a), p(a + TAU / 18), 0.014)
      rod(iron, p(a), plus(p(a), -0.253), 0.018)
    })
    // Concentric stepped prisms form the keeper's optic.
    cyl(bronze, 0, 2.698, 0, 0.395, 0.084, 0.391, 28)
    // The flame is fixed. A stepped lens with paired opaque sectors and
    // four narrow mullions turns on the brass roller bed around it.
    cyl(signal, 0, 2.778, 0, 0.227, 0.474, 0.227, 28)
    circle(12, (a) => {
      const p = (r) => [r * sin(a), 2.768, r * cos(a)]
      // One chord of the five-sided rim faces down. The lowest two
      // vertices are 72 degrees round from the horizontal.
      const rollerRadius = 0.039 - 0.016 * sin((2 * PI) / 5)
      rod(brass, p(0.319), p(0.362), rollerRadius, 12)
    })
    spin([0, 3.012, 0], axleY, dune ? 9 : sky ? -6 : 6, () => {
      for (let i = 0; i < 9; i++) {
        const y = 2.792 + i * 0.049,
          r = 0.316 - 0.009 * abs(i - 4)
        lathe(
          i % 3 ? signal : brass,
          0,
          y,
          0,
          [
            [0, 0.237],
            [0.011, r],
            [0.024, r],
            [0.048, 0.237],
          ],
          32,
        )
      }
      for (const y of [2.807, 3.218]) hoop(brass, [0, y, 0], axleX, axleZ, 0.333, 0.016, 36)
      circle(4, (a) => {
        const p = (r, y) => [r * sin(a), y, r * cos(a)]
        for (const r of [0.257, 0.333]) rod(bronze, p(r, 2.796), p(r, 3.232), r > 0.3 ? 0.013 : 0.008, 8)
        for (const y of [2.807, 3.218]) rod(brass, p(0.257, y), p(0.333, y), 0.011)
      })
      circle(2, (a) => {
        // Louvred blanking plates flanking the central beam.
        const p = (u, y) => [0.331 * sin(a + u), y, 0.331 * cos(a + u)]
        for (let i = -4; i < 4; i++) {
          const t = i * 0.144,
            u = t + 0.144
          const A = p(t, 2.813),
            B = p(u, 2.813),
            C = p(u, 3.218),
            D = p(t, 3.218)
          quad(i % 2 ? bronze : iron, A, B, C, D)
          quad(black, D, C, B, A)
        }
        for (const sign of sides) rod(brass, p(sign * 0.576, 2.798), p(sign * 0.576, 3.232), 0.014, 7)
      })
    })
    cyl(iron, 0, 3.246, 0, 0.428, 0.137, 0.469, 30)
    for (const y of [2.816, 3.232]) hoop(brass, [0, y, 0], [1, 0, 0], [0, 0, 1], 0.412, 0.018, 24)
    circle(9, (a) => cyl(iron, 0.407 * sin(a), 2.676, 0.407 * cos(a), 0.033, 0.741, 0.03, 8))
    // Identification lenses under the main light are fixed to the
    // outer fascia. They can still be seen with the shutters closed.
    const groups = river ? 2 : dune ? 3 : snow ? 4 : 6
    circle(groups, (a) =>
      place(0, 0, 0, a, () => {
        box(iron, 0, 2.654, 0.707, 0.181, 0.083, 0.059)
        box(signal, 0, 2.652, 0.742, 0.128, 0.043, 0.027)
      }),
    )
    // The signal roof is fixed to the posts outside the swept lens.
    if (dune) dome(0, 3.389, 0, 0.548)
    else cover(0, 3.381, 0, 1.123, 1.121, 0.483)
    if (snow)
      circle(12, (a, j) => {
        const y = 2.528 + 0.041 * sin(j)
        cyl(ice, 0.714 * sin(a), y, 0.714 * cos(a), 0.007, 2.655 - y, 0.032, 8)
      })
  }
  function riverLight() {
    // Staggered masonry with broad painted horizontal bands. Every row
    // returns to the shaft at the reveal so the pointing is recessed.
    terrace(0.263, 1.024)
    cyl(stone, 0, 0.247, 0, 0.703, 0.224, 0.689, 24)
    const rad = (y) => 0.634 - (y - 0.443) * 0.127
    const pt = (a, y, d = 0) => [(rad(y) + d) * sin(a), y, (rad(y) + d) * cos(a)]
    cyl(mortar, 0, 0.443, 0, 0.626, 1.96, rad(2.403) - 0.008, 32)
    for (let i = 0; i < 15; i++) {
      const y = 0.449 + i * 0.13
      circle(18, (a) => {
        const b = a + ((i % 2) * PI) / 18,
          c = b + TAU / 18 - 0.008
        const p = pt(b, y),
          q = pt(c, y),
          r = pt(c, y + 0.126),
          s = pt(b, y + 0.126)
        const color = vary(i % 6 < 3 ? paint : wall, 0.072)
        quad(color, p, q, r, s)
        quad(color, s, r, pt(c, y + 0.126, -0.022), pt(b, y + 0.126, -0.022))
        quad(color, p, s, pt(b, y + 0.126, -0.022), pt(b, y, -0.022))
      })
    }
    for (let i = 0; i < 5; i++) {
      const y = 0.817 + 0.317 * i,
        a = 1.164 + i * 1.219
      place(0, 0, 0, a, () => {
        const z = rad(y)
        box(cream, 0, y, z, 0.224, 0.293, 0.111)
        screen(0, y, z + 0.052, 0.128, 0.194)
        box(woodDark, 0, y + 0.141, z + 0.052, 0.24, 0.04, 0.166, 0.21)
      })
    }
    box(stone, 0, 0.641, 0.604, 0.518, 0.802, 0.201)
    screen(0, 0.599, 0.697, 0.347, 0.613, true)
    box(roof, 0, 1.064, 0.617, 0.617, 0.068, 0.361, 0.26)
    stairs(0, 0.772, 0.264, 0.574)
    lathe(
      stone,
      0,
      2.367,
      0,
      [
        [0, 0.408],
        [0.063, 0.427],
        [0.178, 0.609],
        [0.266, 0.678],
        [0.313, 0.669],
        [0.313, 0],
      ],
      24,
    )
    circle(12, (a) => {
      const p = (r, y) => [r * sin(a), y, r * cos(a)]
      beam(wood, p(0.378, 2.177), p(0.696, 2.651), 0.058)
      beam(oak, p(0.406, 2.411), p(0.602, 2.548), 0.064)
    })
    // Bell posts on either side of the landing warn boats in fog.
    for (const s of sides) {
      const x = 0.814 * s
      box(stone, x, 0.169, 0.37, 0.193, 0.338, 0.197)
      cyl(woodDark, x, 0.252, 0.37, 0.047, 0.979)
      beam(oak, [x, 1.137, 0.387], [s * 0.412, 0.892, 0.248], 0.061)
      box(wood, x, 1.197, 0.485, 0.071, 0.071, 0.489)
      place(x, 0, 0.638, 0, () => suspendedBell(1.201, 0.136, 0.354))
    }
    coil(-0.829, 0, 0.829, 0.207)
    // Short landing with fender piles at the base of the tower.
    for (const s of sides) {
      box(woodDark, s * 0.427, 0.107, 1.052, 0.135, 0.211, 0.374)
      cyl(wood, s * 0.464, 0.126, 1.185, 0.058, 0.248)
      for (const y of [0.27, 0.291, 0.312]) cyl(hemp, s * 0.464, y, 1.185, 0.064, 0.018)
    }
    line(4, 0.402, (z) => box(vary(oak), 0, 0.205, 1.038 + z, 1.033, 0.036, 0.094))
  }
  function desertLight() {
    // A tapered mud-brick fire tower with square projecting buttresses.
    // The parapet broaches the square base into a round signal gallery.
    base(0, 0, 0, 1.771, 0.257, 1.651, 2)
    const width = (y) => 0.651 - 0.109 * (y - 0.226)
    for (let j = 0; j < 12; j++) {
      const y = 0.236 + j * 0.171,
        w = 2 * width(y)
      box(vary(wall, 0.067), 0, y + 0.085, 0, w, 0.173, w)
      if (j === 1 || j === 8) box(cream, 0, y + 0.172, 0, w + 0.045, 0.06, w + 0.045)
    }
    corners((s, t) => {
      const p = (y) => [s * width(y), y, t * width(y)]
      beam(cream, p(0.215), p(2.423), 0.177)
      for (const y of [0.393, 1.751, 2.245]) box(blue, ...p(y), 0.211, 0.072, 0.208)
    })
    stairs(0, 0.835, 0.261, 0.743)
    cardinal(0, 0, 0, 0, 0, (_, side) => {
      if (side === 1) {
        box(cream, 0, 0.675, 0.598, 0.602, 0.871, 0.168)
        arch(0, 0.261, 0.675, 0.46, 0.637)
      } else {
        screen(0, 0.691, 0.608, 0.214, 0.332)
        louvre(0, 1.197, 0.575, 0.232, 0.241)
      }
      for (const s of sides) {
        const x = 0.211 * s
        box(cream, x, 1.86, 0.471, 0.202, 0.49, 0.164)
        box(woodDark, x, 1.879, 0.547, 0.131, 0.361, 0.042)
        box(black, x, 1.898, 0.569, 0.071, 0.281, 0.014)
        box(blue, x, 2.087, 0.502, 0.244, 0.059, 0.243)
      }
      const z = width(1.394)
      box(blue, 0, 1.394, z, 0.971, 0.164, 0.071)
      line(8, 0.944, (x) => box(brass, x, 1.395, z + 0.042, 0.069, 0.069, 0.032, 0, 0, 0.785))
      box(woodDark, 0, 2.209, 0.475, 1.084, 0.091, 0.156)
      line(5, 0.877, (u) => beam(oak, [u, 2.175, 0.482], [u, 2.427, 0.684], 0.081))
    })
    box(wall, 0, 2.357, 0, 1.326, 0.193, 1.332)
    box(cream, 0, 2.461, 0, 1.42, 0.088, 1.415)
    cyl(blue, 0, 2.489, 0, 0.753, 0.16, 0.709, 12)
    // Oil lamps provide a second, lower bearing on the approach.
    for (const s of sides) {
      const x = s * 0.717
      cyl(stone, x, 0, 0.942, 0.154, 0.149, 0.12, 8)
      cyl(cream, x, 0.115, 0.942, 0.097, 0.641, 0.063, 8)
      cyl(brass, x, 0.716, 0.942, 0.071, 0.115, 0.153, 9)
      cyl(iron, x, 0.823, 0.942, 0.153, 0.03, 0.153, 9)
      circle(6, (a, i) =>
        cyl(fire, x + 0.06 * cos(a), 0.845, 0.942 + 0.06 * sin(a), 0.046, 0.113 + 0.083 * (i % 3), 0, 7),
      )
      cyl(lit, x, 0.848, 0.942, 0.071, 0.227, 0, 9)
    }
    place(0, 0.08, -0.971, PI, () => ladder(2.679, 0.252, 0.548))
    box(wood, 0, 2.574, -0.751, 0.479, 0.095, 0.511)
    box(stone, 0, 0.102, -0.987, 0.51, 0.201, 0.346)
  }
  function mountainLight() {
    // An enclosed emergency hut and an open steel lattice form one
    // structure. Four battered stanchions flank the cabin, with gussets
    // at the points where the slender diagonal braces meet.
    base(0, 0, 0, 1.786, 0.216, 1.662, 2)
    stairs(0, 0.829, 0.217, 0.579)
    corners((s, t) => {
      box(stone, s * 0.785, 0.159, t * 0.722, 0.314, 0.314, 0.303)
      box(iron, s * 0.779, 0.336, t * 0.707, 0.292, 0.089, 0.279)
      beam(iron, [s * 0.779, 0.336, t * 0.707], [s * 0.392, 2.657, t * 0.369], 0.105)
      for (const u of sides)
        rod(
          brass,
          [s * 0.781 + u * 0.092, 0.363, t * 0.709],
          [s * 0.781 + u * 0.092, 0.404, t * 0.709],
          0.021,
        )
    })
    box(woodDark, 0, 0.61, 0, 1.109, 0.799, 1.058)
    cardinal(0, 0.212, 0, 1.108, 1.054, (w, side) => {
      line(10, w, (u) => box(vary(wood), u, 0.412, 0.011, w / 10 - 0.007, 0.79, 0.036))
      if (side === 1) {
        screen(0, 0.365, 0.029, 0.412, 0.699, true)
        lamp(0.349, 0.823, 0.099, 0.727)
      } else {
        screen(0, 0.478, 0.032, 0.444, 0.354)
        box(ice, 0, 0.272, 0.097, 0.543, 0.039, 0.109)
      }
      box(roof, 0, 0.829, 0.021, w + 0.167, 0.076, 0.245)
    })
    box(ice, 0, 1.091, 0, 1.309, 0.074, 1.227)
    const w = (y) => 0.83 - 0.166 * y,
      d = (y) => 0.754 - 0.145 * y
    for (let i = 0; i < 3; i++) {
      const lo = 1.147 + 0.483 * i,
        hi = lo + 0.48
      for (const sign of sides) {
        const x = w(lo) * sign,
          z = d(lo) * sign
        box(i % 2 ? iron : paint, 0, lo, z, 2 * w(lo) + 0.073, 0.071, 0.069)
        box(i % 2 ? iron : paint, x, lo, 0, 0.069, 0.073, 2 * d(lo) + 0.097)
        for (const s of sides) {
          beam(iron, [s * w(lo), lo, z], [-s * w(hi), hi, sign * d(hi)], 0.037)
          beam(iron, [x, lo, s * d(lo)], [sign * w(hi), hi, -s * d(hi)], 0.038)
          box(paint, s * w(lo), lo, z, 0.147, 0.137, 0.127)
          rod(brass, [s * w(lo), lo, z - 0.092], [s * w(lo), lo, z + 0.093], 0.027)
          if (i === 2) beam(iron, [s * w(lo), lo, z], [s * 0.495, 2.639, sign * 0.488], 0.065)
        }
      }
    }
    box(slate, 0, 2.613, 0, 1.19, 0.093, 1.129)
    for (const s of sides) {
      beam(iron, [s * 0.466, 2.115, 0.422], [s * 0.114, 2.624, 0.656], 0.047)
      hazardLamp(s * 0.673, 1.16, s * 0.192)
    }
    function hazardLamp(x, y, z) {
      rod(iron, [x * 0.873, y, z], [x * 1.17, y, z], 0.027)
      cyl(iron, x * 1.123, y, z, 0.064, 0.089)
      cyl(fire, x * 1.123, y + 0.073, z, 0.048, 0.094, 0.044)
      cyl(iron, x * 1.123, y + 0.15, z, 0.058, 0.027)
    }
    place(0, 0.076, -0.957, PI, () => ladder(2.776, 0.243, 0.52))
    box(stone, 0, 0.139, -0.946, 0.487, 0.278, 0.431)
    box(iron, 0, 2.607, -0.729, 0.468, 0.073, 0.523)
    woodpile(-0.955, 0, 0.079, 0.911, 0.346, PI / 2, true)
  }
  function astralLight() {
    // The crystalline day mark rests in a lattice of curving bronze
    // lotus leaves. Their tips carry the underside of the lantern deck.
    terrace(0.371, 1.147, 3)
    stairs(0, 0.886, 0.37, 0.736)
    cyl(stone, 0, 0.361, 0, 0.72, 0.128, 0.651, 12)
    cyl(blue, 0, 0.475, 0, 0.591, 0.144, 0.554, 12)
    cyl(brass, 0, 0.61, 0, 0.58, 0.101, 0.48, 12)
    cyl(paint, 0, 0.684, 0, 0.192, 1.958, 0.164, 12)
    const pulse = material('glow', 0x4edab4)
    // The faceted collector transfers light from the star to a ring
    // of small guide stones below the rotating optic.
    circle(8, (a) =>
      place(0, 0, 0, a, () => {
        rod(brass, [0, 1.451, 0.343], [0, 1.451, 0.431], 0.034)
        rock(pulse, 0, 1.451, 0.433, 0.069, 0.163, 0.067)
        rod(brass, [0, 0.718, 0.178], [0, 1.307, 0.394], 0.019)
        rod(brass, [0, 1.584, 0.394], [0, 2.367, 0.143], 0.019)
      }),
    )
    lathe(
      jade,
      0,
      0.691,
      0,
      [
        [0, 0.18],
        [0.625, 0.394],
        [0.898, 0.394],
        [1.672, 0.143],
      ],
      8,
    )
    for (const h of [1.308, 1.584]) {
      hoop(brass, [0, h, 0], axleX, axleZ, 0.397, 0.019)
      circle(8, (a) =>
        rod(brass, [0.347 * sin(a), h, 0.347 * cos(a)], [0.457 * sin(a), h, 0.457 * cos(a)], 0.017),
      )
    }
    const p = (a, t, r) => [r * sin(a), 0.54 + 2.121 * t, r * cos(a)]
    circle(8, (a, i) => {
      const radius = (t) => 0.453 + 0.314 * sin(PI * t) + 0.197 * t - 0.233 * sin(2 * PI * t)
      for (let j = 0; j < 13; j++) {
        const t = j / 13,
          u = (j + 1) / 13
        const b = p(a, t, radius(t)),
          c = p(a, u, radius(u))
        beam(j % 2 ? brass : bronze, b, c, 0.048)
        if (j === 5 || j === 10) rock(jade, ...b, 0.105, 0.121, 0.111)
      }
      // Each convex petal curves out of the drum, stopping below
      // the open arc of the cage.
      const tip = (u, t) => {
        const d = 0.352 * (1 - t * 0.955) * (u - 0.5) * 2
        const r = 0.429 + 0.368 * t + 0.107 * sin(t * PI) - d * d
        return [r * sin(a + d), 0.588 + 0.579 * t * t + 0.174 * t, r * cos(a + d)]
      }
      for (let j = 0; j < 9; j++) {
        const lo = j / 9,
          hi = (j + 1) / 9
        for (let k = 0; k < 4; k++) {
          const l = k / 4,
            m = (k + 1) / 4
          clothPanel(i % 2 ? roof : paint, tip(l, lo), tip(m, lo), tip(m, hi), tip(l, hi))
        }
        for (const s of [0, 1]) rod(brass, tip(s, lo), tip(s, hi), 0.013, 6, false)
      }
      rock(jade, ...tip(0.5, 1), 0.087, 0.124, 0.093)
      rod(brass, p(a, 0.668, radius(0.668)), p(a, 0.668, 0.157), 0.018)
    })
    cyl(brass, 0, 2.423, 0, 0.281, 0.214, 0.634, 16)
    cyl(roof, 0, 2.368, 0, 0.248, 0.069, 0.292, 16)
    circle(6, (a) => {
      const r = 0.889,
        x = r * sin(a),
        z = r * cos(a)
      box(cream, x, 0.299, z, 0.141, 0.232, 0.139, 0, a)
      cyl(brass, x, 0.412, z, 0.064, 0.102, 0.079)
      rock(pulse, x, 0.562, z, 0.094, 0.135, 0.096)
    })
  }

  switch (form) {
    case 'house':
      if (river) canalHouse()
      else if (dune) guestHouse()
      else if (snow) mountainHouse()
      else cloudHouse()
      break
    case 'hall':
      if (river) silkGuild()
      else if (dune) exchange()
      else if (snow) messHall()
      else school()
      break
    case 'archive': {
      room(0, 0, -0.075, 1.796, 1.482, 1.068, 0.287)
      box(woodDark, 0, 1.277, -0.084, 1.416, 0.292, 1.25)
      room(0, 1.394, -0.088, 1.316, 1.124, 1.088, 0.489, 'grand')
      box(wood, 0, 1.432, 0.737, 1.911, 0.072, 0.439)
      line(12, 1.84, (x) => box(vary(oak), x, 1.493, 0.765, 0.147, 0.046, 0.421))
      place(0, 1.386, 0.954, 0, () => rail(1.826, 0.347))
      for (const s of sides) {
        box(wood, s * 0.887, 0.745, 0.826, 0.071, 1.398, 0.077)
        cyl(stone, s * 0.887, 0, 0.826, 0.087, 0.154, 0.064)
        beam(oak, [s * 0.905, 0.914, 0.834], [s * 0.562, 1.399, 0.864], 0.066)
        place(0.908 * s, 1.386, 0.702, (s * PI) / 2, () => rail(0.451, 0.343))
        lamp(s * 0.529, 2.412, 0.616, 0.852)
      }
      if (snow) chimney(-0.798, -0.621, 2.339)
      // Archive display case with scrolls and bound volumes.
      box(woodDark, 0.523, 0.34, 0.882, 0.429, 0.68, 0.261)
      for (let row = 0; row < 3; row++) {
        const y = 0.053 + row * 0.206
        box(oak, 0.523, y, 1.032, 0.438, 0.037, 0.09)
        line(7, 0.394, (x, j) => {
          const h = 0.113 + 0.065 * rand()
          if (row)
            box(
              [cloth, hemp, blue, linen, wood][(row + j) % 5],
              x + 0.523,
              y + 0.018 + h * 0.5,
              1.025,
              0.048,
              h,
              0.081,
            )
          else
            rod(
              j % 2 ? linen : hemp,
              [x + 0.523, y + 0.064, 0.995],
              [x + 0.523, y + 0.064, 1.091],
              0.027,
              9,
            )
          if (row) box(brass, x + 0.523, y + 0.06, 1.068, 0.045, 0.009, 0.012)
        })
      }
      box(wood, 0.523, 0.692, 0.917, 0.482, 0.046, 0.342)
      for (let j = 0; j < 3; j++)
        rod(linen, [0.368, 0.759, 0.837 + 0.083 * j], [0.689, 0.759, 0.837 + 0.083 * j], 0.046, 10)
      if (dune) pennant(0.496, 2.584, -0.538, 0.79)
      stairs(0, 0.671, 0.143, 0.73, 2)
      break
    }
    case 'tower':
      if (river) floodPagoda()
      else if (dune) camelWatch()
      else if (snow) headframe()
      else chimeTower()
      break
    case 'gate':
      if (river) lockhouse()
      else if (dune) caravanGate()
      else if (snow) snowPass()
      else heavenGate()
      break
    case 'shrine':
      if (river) riverSanctuary()
      else if (dune) moonTemple()
      else if (snow) mountainShrine()
      else starShrine()
      break
    case 'pavilion':
      if (river) waterside()
      else if (dune) desertCourt()
      else if (snow) warmingHut()
      else chimePavilion()
      break
    case 'shop':
      streetShop()
      break
    case 'mill':
      if (dune) {
        room(0, 0, -0.733, 1.791, 0.604, 1.263, 0.282, 'open')
        for (const side of sides) {
          basket(side * 0.523, 0.131, -0.814, 0.349, straw)
          vessel(side * 0.181, 0.131, -0.851, 0.418, sienna)
        }
        place(-0.218, 0, 0.319, 0, () => {
          terrace(0.24, 0.743)
          cyl(mortar, 0, 0.232, 0, 0.48, 0.207)
          spin([0, 0.537, 0], axleY, 3, () => {
            cyl(stone, 0, 0.446, 0, 0.419, 0.18, 0.411, 32)
            circle(16, (a, j) => {
              beam(
                slate,
                [sin(a) * 0.139, 0.627, cos(a) * 0.139],
                [sin(a + 0.201) * 0.396, 0.627, cos(a + 0.201) * 0.396],
                0.013,
              )
              if (j % 2 === 0) box(oak, 0.419 * sin(a), 0.532, 0.419 * cos(a), 0.055, 0.081, 0.027, 0, a)
            })
            cyl(bronze, 0, 0.622, 0, 0.146, 0.043, 0.117, 16)
            circle(6, (a) => cyl(iron, 0.093 * sin(a), 0.663, 0.093 * cos(a), 0.011, 0.017, 0.011, 6))
          })
          cyl(iron, 0, 0.439, 0, 0.061, 0.564)
          cyl(iron, 0, 0.688, 0, 0.096, 0.048, 0.088, 12)
          // The animal is harnessed to the stationary sweep. The runner
          // stone is free on the spindle until the drive dog engages.
          const hitch = [0.723, 0.753, 0.151]
          beam(wood, [0, 0.859, 0], hitch, 0.088)
          rod(bronze, [0.721, 0.706, 0.151], [0.721, 0.799, 0.151], 0.035, 10)
          for (const s of sides) rod(hemp, hitch, [0.842 - 0.034 * s, 0.723, 0.174 + s * 0.158], 0.014)
        })
        place(0.73, 0, 0.49, -1.441, () => animal(0, 0, 0.949))
        for (const s of sides) vessel(-0.894, 0, s * 0.44, 0.52, sienna)
      } else {
        room(-0.19, 0, -0.317, 1.551, 1.087, 1.235, 0.503)
        base(0.11, 0, 0.733, 1.949, 0.147, 0.677, 1)
        box(snow ? oak : water, 0.134, 0.16, 0.692, 1.814, 0.039, 0.559)
        millWheel(0.252, 0.956, 0.723, snow ? 0.738 : 0.792)
        // Timber rack sits clear of the race.
        for (const z of [0.441, 0.953]) {
          box(woodDark, -0.77, 0.207, z, 0.312, 0.066, 0.065)
          for (const s of sides) box(wood, -0.77 + s * 0.11, 0.347, z, 0.047, 0.428, 0.048)
        }
        for (let i = 0; i < 3; i++) {
          const x = -0.77,
            y = 0.319 + i * 0.163
          rod(vary(oak), [x, y, 0.338], [x, y, 1.033], 0.082, 16)
          // End grain, a radial split and iron dogs on the log rack.
          rod(tone(oak, 1.35), [x, y, 1.031], [x, y, 1.037], 0.073, 16)
          for (const r of [0.024, 0.041, 0.062])
            hoop(
              tone(wood, 0.88),
              [x + 0.005 * sin(i), y + 0.004, 1.037],
              axleX,
              [0, 0.92, 0],
              r,
              0.0019,
              16,
            )
          const a = 0.45 + i * 1.976
          beam(woodDark, [x, y, 1.039], [x + 0.071 * cos(a), y + 0.071 * sin(a), 1.039], 0.004)
          for (const z of [0.441, 0.953]) hoop(iron, [x, y, z], axleX, axleY, 0.081, 0.006, 16)
        }

        if (snow) {
          chimney(-0.779, -0.635, 1.931)
          // Snow retained between the two straps. Keep ice well away
          // from the rotating teeth to the right of the rack.
          for (let i = 0; i < 8; i++) {
            const z = 0.499 + i * 0.055
            round(ice, -0.77, 0.719 + 0.006 * cos(i * 3.1), z, 0.134 + 0.012 * sin(i), 0.053, 0.119)
          }
          for (const s of sides) {
            const x = -0.77 + 0.066 * s
            for (let j = 0; j < 4; j++) {
              const z = 0.552 + 0.099 * j
              const len = 0.048 + 0.047 * (1 + sin(j * 11 + s))
              cyl(ice, x, 0.711 - len, z, 0.002, len, 0.014, 7)
            }
          }
        }
        lamp(-0.79, 1.214, 0.328, 0.869)
      }
      break
    case 'yard':
      room(0, 0, -0.497, 1.854, 0.924, 1.235, 0.469, 'open')
      workshop()
      for (const s of sides) {
        crate(0.826 * s, 0, 0.769, 0.379)
        vessel(0.867 * s, 0.389, 0.732, 0.222, blue)
      }
      if (snow) {
        base(0, 0, 0.514, 1.197, 0.232, 1.263)
        box(water, 0, 0.253, 0.513, 1.011, 0.055, 1.19)
        for (let i = 0; i < 7; i++) {
          box(oak, 0, 0.299, 0.121 + i * 0.147, 0.994, 0.032, 0.031)
          for (let j = 0; j < 4; j++)
            rock(
              vary(j === 2 ? brass : slate, 0.417),
              rand() * 0.879 - 0.431,
              0.304,
              0.179 + i * 0.141,
              0.121,
              0.089,
              0.083,
              rand() * PI,
            )
        }
        chimney(0.693, -0.824, 1.906)
        // Gold-washing spout, sluice sidewalls and ore pan.
        for (const side of sides) {
          box(wood, side * 0.51, 0.316, 0.514, 0.058, 0.162, 1.22)
          box(oak, side * 0.147, 0.582, -0.218, 0.047, 0.138, 0.614, 0.486)
          box(iron, side * 0.154, 0.341, -0.064, 0.046, 0.408, 0.062)
          beam(oak, [side * 0.506, 0.165, 0.997], [side * 0.494, 0.416, 0.994], 0.07)
        }
        box(wood, 0, 0.54, -0.241, 0.304, 0.054, 0.619, 0.486)
        box(water, 0, 0.574, -0.241, 0.236, 0.027, 0.62, 0.486)
        line(5, 0.171, (x) => rod(water, [x, 0.449, 0.021], [x, 0.261, 0.159], 0.013, 5))
        lathe(
          iron,
          -0.586,
          0.132,
          -0.446,
          [
            [0, 0.146],
            [0.123, 0.262],
            [0.154, 0.271],
            [0.163, 0.241],
            [0.033, 0.123],
            [0.031, 0],
          ],
          24,
        )
        circle(15, (a) =>
          rock(vary(stone, 0.395), -0.586 + 0.153 * sin(a), 0.206, -0.446 + 0.16 * cos(a), 0.122),
        )
        basket(0.511, 0.131, -0.464, 0.309, slate)
      } else {
        for (const s of sides) {
          box(oak, s * 0.632, 0.72, 0.462, 0.086, 1.44, 0.086)
          beam(woodDark, [s * 0.642, 0.061, 1.049], [s * 0.642, 0.759, 0.472], 0.048)
          rod(woodDark, [-0.764, 0.757 + 0.53 * s, 0.461], [0.764, 0.757 + 0.53 * s, 0.461], 0.055)
        }
        for (let j = 0; j < 25; j++) {
          const x = (j - 12) * 0.042
          box(j % 6 === 0 ? cloth : hemp, x, 0.761, 0.453, 0.015, 0.994, 0.026)
          if (dune)
            for (let k = 0; k < 9; k++)
              box(
                [cloth, trim, linen, sienna][(abs(j - 12) + abs(k - 3)) % 4],
                x,
                0.286 + k * 0.089,
                0.471,
                0.041,
                0.088,
                0.024,
              )
        }
        if (sky)
          for (let i = -2; i <= 2; i++) {
            box(straw, 0.191 * i, 0.81, 0.479, 0.133, 0.529, 0.029)
            for (let j = 0; j < 3; j++)
              box(paint, 0.191 * i, 0.892 - j * 0.093, 0.496, 0.061, 0.058, 0.012, 0, 0, 0.786)
          }
        if (river)
          for (let i = -2; i <= 2; i++) {
            cyl(wood, i * 0.216, 0, 0.858, 0.105, 0.061)
            cyl(linen, i * 0.216, 0.06, 0.858, 0.076, 0.229)
            cyl(oak, i * 0.216, 0.282, 0.858, 0.104, 0.034)
            rod(hemp, [i * 0.216, 0.298, 0.858], [i * 0.196, 0.762, 0.468], 0.007)
          }
      }
      break
    case 'forge':
      room(-0.258, 0, -0.574, 1.42, 0.688, 1.247, 0.579, 'open')
      forgeBay()
      chimney(0.699, -0.491, 2.284)
      furnace(0.522, 0, 0.078, 0.847, 1.303)
      base(-0.555, 0, 0.54, 0.429, 0.451, 0.432, 3)
      box(iron, -0.55, 0.53, 0.538, 0.279, 0.212, 0.212)
      box(iron, -0.55, 0.649, 0.542, 0.491, 0.094, 0.236)
      beam(iron, [-0.77, 0.651, 0.54], [-0.901, 0.68, 0.544], 0.101)
      beam(oak, [-0.41, 0.686, 0.538], [-0.627, 0.706, 0.886], 0.039)
      box(slate, -0.432, 0.729, 0.56, 0.147, 0.083, 0.078, 0, -0.42)
      for (const s of sides) box(wood, s * 0.337 + 0.47, 0.365, 0.895, 0.046, 0.764, 0.063)
      box(wood, 0.473, 0.617, 0.912, 0.731, 0.052, 0.067)
      box(woodDark, 0.473, 0.074, 0.925, 0.741, 0.082, 0.146)
      for (let j = 0; j < 6; j++) {
        const x = 0.211 + j * 0.104,
          y = (j % 3) * 0.099
        box(slate, x, 0.584 + y, 0.944, 0.026, 1.04, 0.031)
        if (sky) box(cream, x, 0.321, 0.951, 0.042, 0.611, 0.021)
        box(iron, x, 0.921 + y, 0.948, 0.065, 0.237, 0.033)
        box(brass, x, 0.803 + y, 0.956, 0.115, 0.031, 0.036)
        rock(bronze, x, 1.05 + y, 0.948, 0.061)
      }
      if (dune) vessel(-0.986, 0, 0.897, 0.442, bronze)
      else woodpile(-0.945, 0, -0.004, 0.528, 0.358, -PI * 0.5)
      // Forging tongs, pivot pin and brass collars on the tool rack.
      for (const side of sides) {
        const c = [-0.214, 0.063, 0.826]
        beam(iron, [c[0] + 0.041 * side, 0.024, 0.972], [-0.203, 0.391, 0.629], 0.022)
        beam(iron, [-0.203, 0.391, 0.629], [-0.204 - side * 0.041, 0.46, 0.602], 0.024)
        rod(iron, [-0.204 - side * 0.041, 0.46, 0.602], [-0.204 - side * 0.022, 0.519, 0.572], 0.014)
      }
      rod(brass, [-0.202, 0.391, 0.602], [-0.202, 0.391, 0.649], 0.025)
      for (let j = 0; j < 6; j++) {
        const x = 0.211 + j * 0.104
        for (const y of [0.331, 0.644]) box(bronze, x, y, 0.945, 0.048, 0.029, 0.045)
        for (let k = 0; k < 5; k++)
          box(oak, x, 0.832 + (j % 3) * 0.099 + k * 0.043, 0.954, 0.081, 0.013, 0.046, 0, 0, 0.162)
      }
      break
    case 'kiln':
      if (river) climbingKiln()
      else if (dune) glassworks()
      else if (snow) charcoalKiln()
      else elixirCrucible()
      break
    case 'store':
      if (river) granary()
      else if (dune) grainCellar()
      else if (snow) iceCellar()
      else jadeTreasury()
      break
    case 'farm':
      base(0, 0, 0, 2.369, 0.108, 2.267, 1)
      box(river ? water : woodDark, 0, 0.114, 0, 2.287, 0.041, 2.149)
      for (let i = -2; i <= 2; i++) {
        box(vary(wood), i * 0.399, 0.161, 0, 0.268, 0.083, 2)
        for (let j = -3; j <= 3; j++) {
          const x = i * 0.403,
            z = j * 0.282
          const color = vary(leaf, 0.362)
          if (river || sky)
            circle(5, (a) => {
              const tip = [x + 0.095 * sin(a), 0.481 + rand() * 0.139, z + 0.095 * cos(a)]
              const root = [x, 0.149, z]
              const elbow = [x + 0.029 * sin(a), 0.395, z + 0.029 * cos(a)]
              beam(color, root, elbow, 0.013)
              beam(color, elbow, tip, 0.009)
              blade(vary(color), x, 0.2, z, a, 0.059, 0.19, 0.127 + rand() * 0.08)
              blade(vary(color), x, 0.337, z, a + 0.396, 0.036, 0.114, 0.113)
              if (river) rock(straw, ...tip, 0.054, 0.113, 0.061)
              else {
                const bloom = j % 2 ? cloth : cream
                circle(5, (t) => blade(vary(bloom), ...tip, t, 0.023, 0.052, 0.021))
                rock(straw, ...tip, 0.038)
              }
            })
          else
            for (let k = 0; k < 4; k++)
              rock(
                color,
                x + 0.068 * sin(k),
                0.25 + rand() * 0.065,
                z + 0.054 * cos(k),
                0.157,
                0.154,
                0.169,
                k,
              )
        }
      }
      if (dune || snow) {
        place(0, 0.111, 1.11, 0, () => rail(2.253, 0.231, 0.013))
        for (const s of sides) box(paint, s * 0.605, 0.285, 1.149, 0.317, 0.145, 0.036)
        vessel(0.954, 0.127, -0.797, 0.324)
      }
      if (snow) {
        for (let i = -3; i <= 3; i++) {
          for (const s of sides) {
            const a = [s * 1.076, 0.176, i * 0.335],
              b = [s * 0.818, 0.895, i * 0.335],
              c = [0, 1.211, i * 0.335]
            beam(oak, a, b, 0.042)
            beam(oak, b, c, 0.043)
            if (i % 2 === 0) box(ice, s * 0.404, 1.078, i * 0.335, 0.91, 0.043, 0.126, 0, 0, -s * 0.377)
          }
        }
        for (const s of sides) box(wood, s * 1.076, 0.139, 0, 0.064, 0.113, 2.096)
        // Frosted rear glazing with opening upper vents; the front
        // bays and door are folded back to expose the vegetable trays.
        const frost = material('glass', 0xa1bec2)
        for (const sign of sides) {
          for (let i = 0; i < 6; i++) {
            const z = -0.8375 + 0.335 * i
            if (i < 4) box(frost, sign * 0.945, 0.544, z, 0.018, 0.768, 0.316, 0, 0, 0.348 * sign)
            if (i < 3) box(frost, sign * 0.405, 1.053, z, 0.889, 0.021, 0.311, 0, 0, -0.37 * sign)
            if (i < 5) box(iron, sign * 0.946, 0.521, z, 0.027, 0.022, 0.336)
            if (i === 4 || i === 5) {
              beam(iron, [sign * 0.819, 0.893, z], [sign * 0.766, 1.368, z], 0.018)
              box(frost, sign * 0.379, 1.286, z, 0.786, 0.021, 0.317, 0, 0, 0.195 * sign)
              box(wood, sign * 0.769, 1.367, z, 0.044, 0.053, 0.335)
            }
          }
          box(woodDark, 0.346 * sign, 0.586, 1.007, 0.041, 0.964, 0.058)
          box(oak, 0.539 * sign, 0.947, 1.006, 0.451, 0.047, 0.059)
          for (const u of [0.418, 0.649, 0.791]) box(frost, sign * u, 0.594, 0.996, 0.191, 0.629, 0.015)
          box(wood, sign * 0.344, 0.59, -0.994, 0.055, 0.933, 0.059)
        }
        box(wood, 0, 1.021, 1.009, 0.769, 0.046, 0.061)
        box(frost, 0, 0.534, -0.989, 1.636, 0.734, 0.019)
        for (let j = 0; j < 4; j++)
          box(oak, 0, 0.156 + 0.041 * j, 0.826 + 0.047 * j, 0.617, 0.036, 0.139)
        for (const s of sides) box(wood, s * 0.819, 0.894, 0, 0.046, 0.074, 2.147)
        box(ice, 0, 1.211, 0, 0.119, 0.107, 2.121)
      } else {
        tree(-0.639, 0.13, -0.61, 1.576)
        if (dune) {
          tree(0.522, 0.137, 0.337, 1.907)
          tree(0.744, 0.121, -0.705, 1.471)
        } else {
          place(0, 0, -1.013, 0, () => rail(2.217, 0.344, 0.09))
          pennant(0.807, 0.121, 0.859, 1.059)
          if (sky) {
            for (const s of sides) {
              cyl(paint, 0.872 * s, 0.116, -0.237, 0.027, 1.042)
              rock(jade, 0.872 * s, 1.221, -0.237, 0.138, 0.19, 0.138)
            }
            for (let i = 0; i < 16; i++) {
              const pt = (j) => [0.872 * (j / 8 - 1), 1.156 - 0.258 * sin((PI * j) / 16), -0.237]
              beam(brass, pt(i), pt(i + 1), 0.019)
              if (i % 3 === 1) lamp(...pt(i), 0.495)
            }
          }
          for (const s of sides) vessel(0.882, 0.145, s * 0.652, 0.357)
        }
      }
      break
    case 'stable':
      room(0, 0, -0.577, 1.861, 0.821, 1.157, 0.515, 'open')
      place(0, 0.131, -0.961, PI, () => {
        rail(1.806, 0.426, 0)
        box(wood, 0, 0.816, 0, 1.819, 0.062, 0.041)
        line(3, 1.472, (x) => {
          // Saddlery pegs, padded blankets and a coiled bridle.
          rod(bronze, [x, 0.816, -0.015], [x, 0.817, 0.157], 0.023)
          if (abs(x) < 0.1) {
            for (let k = 0; k < 3; k++)
              hoop(hemp, [x, 0.637, 0.081 + 0.019 * k], [1, 0, 0], [0, 1, 0], 0.159, 0.012, 18)
          } else {
            box(oak, x, 0.807, 0.105, 0.379, 0.028, 0.028)
            for (let j = 0; j < 6; j++) {
              const u = x + (j - 2.5) * 0.051,
                z = 0.119 + 0.008 * cos(j * PI)
              box(x > 0 ? cloth : linen, u, 0.629, z, 0.051, 0.376, 0.022)
              box(x > 0 ? linen : cloth, u, 0.486, z + 0.012, 0.049, 0.032, 0.014)
            }
          }
        })
      })
      for (const s of sides) {
        place(s * 0.987, 0, 0.402, (s * PI) / 2, () => rail(1.383, 0.441, 0.07))
        animal(
          s * 0.443,
          s < 0 ? 0.29 : 0.441,
          (snow ? 0.687 : 0.883) * (s < 0 ? 0.855 : 1),
          s < 0 ? -0.583 : -1.092,
        )
        for (let j = 0; j < 9; j++)
          rock(
            vary(straw),
            s * 0.616 + 0.195 * sin(j),
            0.173 + 0.168 * rand(),
            -0.572 + 0.138 * cos(j),
            0.231,
            0.136,
            0.134,
            j,
          )
        lamp(s * 0.81, 1.129, -0.105, 0.817)
      }
      place(0, 0, 1.033, 0, () => rail(2.057, 0.367, 0.084))
      if (snow) for (const i of sides) box(ice, 0.485 * i, 0.464, 1.027, 0.86, 0.051, 0.084)
      // A low trough and a few scattered wisps of straw inside the fence.
      box(wood, 0, 0.084, 0.812, 0.592, 0.168, 0.163)
      box(water, 0, 0.168, 0.812, 0.547, 0.012, 0.117)
      for (let j = 0; j < 31; j++) {
        const x = rand() * 1.761 - 0.866,
          z = 0.034 + rand() * 0.927
        beam(vary(straw), [x, 0.005, z], [x + 0.083 * rand(), 0.009, z - 0.097 * rand()], 0.008)
      }
      break
    case 'well':
      terrace(0.203, 1.036)
      cyl(mortar, 0, 0.183, 0, 0.586, 0.443, 0.586, 24)
      for (let j = 0; j < 3; j++)
        circle(14, (a, k) => {
          const u = a + j * 0.302
          box(vary(stone), 0.549 * sin(u), 0.271 + 0.148 * j, 0.549 * cos(u), 0.249, 0.141, 0.141, 0, u)
        })
      // Open coping with radial joints. The water lies below the lip.
      lathe(
        trim,
        0,
        0.621,
        0,
        [
          [0, 0.456],
          [0, 0.659],
          [0.041, 0.678],
          [0.071, 0.66],
          [0.071, 0.453],
          [0, 0.456],
        ],
        40,
      )
      circle(20, (a, j) => {
        const p = (t, r) => [r * sin(t), 0.697, r * cos(t)]
        const b = a + PI / 10 - 0.01
        const A = p(a, 0.451),
          B = p(b, 0.451),
          C = p(b, 0.667),
          D = p(a, 0.667)
        const c = vary(j % 5 === 0 ? trim : stone)
        quad(c, D, C, B, A)
        for (const [m, n] of [
          [A, B],
          [B, C],
          [C, D],
          [D, A],
        ])
          quad(c, n, plus(n, -0.017), plus(m, -0.017), m)
      })
      cyl(water, 0, 0.624, 0, 0.472, 0.019, 0.472, 40)
      for (const s of sides) {
        base(s * 0.721, 0, 0, 0.244, 0.477, 0.225)
        box(wood, s * 0.726, 1.081, 0, 0.109, 1.34, 0.122)
        beam(wood, [s * 0.721, 1.088, 0], [s * 0.721, 1.704, s * 0.379], 0.068)
      }
      rod(oak, [-0.968, 1.384, 0], [0.922, 1.384, 0], 0.056)
      // The crank turns on a journal clear of the braces and hanging cord.
      rod(iron, [0.846, 1.384, 0], [1.019, 1.384, 0], 0.042, 16)
      for (const s of sides) rod(bronze, [s * 0.761, 1.384, 0], [s * 0.819, 1.384, 0], 0.087, 16)
      place(1.058, 1.384, 0, PI / 2, () =>
        spin([0, 0, 0], axleZ, 6, () => {
          hoop(wood, [0, 0, 0], [1, 0, 0], [0, 1, 0], 0.254, 0.026)
          hoop(iron, [0, 0, 0], [1, 0, 0], [0, 1, 0], 0.275, 0.012)
          circle(8, (a) => rod(oak, [0, 0, 0], [0.253 * cos(a), 0.253 * sin(a), 0], 0.016))
          rod(bronze, [0, 0, -0.065], [0, 0, 0.042], 0.077, 16)
          rod(iron, [0, -0.248, -0.023], [0, -0.248, 0.148], 0.019)
          rod(wood, [0, -0.248, 0.047], [0, -0.248, 0.15], 0.028)
          circle(8, (a) =>
            rod(
              brass,
              [0.254 * sin(a), 0.254 * cos(a), 0.011],
              [0.254 * sin(a), 0.254 * cos(a), 0.034],
              0.012,
              6,
            ),
          )
        }),
      )
      box(woodDark, 0, 1.694, 0, 1.661, 0.086, 0.103)
      for (const t of sides) box(oak, 0.721 * t, 1.702, 0, 0.087, 0.062, 0.824)
      spin([1.058, 1.384, 0], axleX, 6, () => {
        for (const side of sides) {
          rod(iron, [0.186 * side, 1.384, 0], [0.218 * side, 1.384, 0], 0.109, 16)
          circle(8, (a) => {
            const y = 1.384 + 0.081 * cos(a),
              z = 0.081 * sin(a)
            rod(brass, [0.212 * side, y, z], [0.224 * side, y, z], 0.009, 6)
          })
        }
        rod(wood, [0.217, 1.384, 0], [0.511, 1.384, 0], 0.068, 14)
        circle(6, (a) =>
          rod(
            oak,
            [0.219, 1.384 + 0.067 * cos(a), 0.067 * sin(a)],
            [0.504, 1.384 + 0.067 * cos(a), 0.067 * sin(a)],
            0.008,
            5,
          ),
        )
        for (let j = -4; j <= 4; j++)
          rod(hemp, [j * 0.036 - 0.017, 1.384, 0], [j * 0.036 + 0.014, 1.384, 0], 0.074, 14)
      })
      rod(hemp, [0, 1.362, 0.068], [0, 1.136, 0.068], 0.013)
      hoop(iron, [0, 1.039, 0.069], [1, 0, 0], [0, 1, 0], 0.106, 0.009, 16)
      vessel(0, 0.774, 0.069, 0.315, bronze)
      if (dune) {
        tree(-0.734, 0, -0.75, 1.936)
        pennant(0.719, 1.683, 0.022, 0.631)
      } else cover(0, 1.728, 0, 1.871, 1.317, 0.403)
      vessel(0.741, 0, 0.81, 0.413, roof)
      coil(-0.724, 0, 0.968, 0.144)
      if (snow) woodpile(-0.256, 0, -1.025, 0.739, 0.319)
      else if (!dune) planter(-0.131, 1.131, 0.284)
      break
    case 'wind': {
      terrace(0.234, 0.916)
      lathe(
        wall,
        0,
        0.224,
        -0.204,
        [
          [0, 0.697],
          [0.631, 0.549],
          [1.477, 0.414],
          [1.724, 0.399],
          [1.724, 0],
        ],
        22,
      )
      for (let j = 0; j < 4; j++) {
        const t = j / 3,
          y = 0.349 + t * 1.387
        cyl(j % 2 ? wood : trim, 0, y, -0.204, 0.713 - 0.296 * t, 0.074, 0.702 - 0.296 * t, 22)
      }
      box(wall, 0, 0.494, 0.425, 0.54, 0.571, 0.227)
      screen(0, 0.47, 0.549, 0.29, 0.457, true)
      for (const s of sides)
        place(0.534 * s, 0.954, -0.204, (s * PI) / 2, () => screen(0, 0.181, 0, 0.213, 0.236))
      // Iron shoes on the vertical staves, and a short platform for
      // inspecting the bearing. Keep every strut behind the plane of the sails.
      circle(14, (a, j) => {
        const p = (r, y) => [r * sin(a), y, -0.204 + r * cos(a)]
        if (j !== 0) {
          beam(snow ? wood : trim, p(0.692, 0.314), p(0.541, 0.868), 0.049)
          beam(snow ? wood : trim, p(0.541, 0.868), p(0.404, 1.775), 0.042)
          for (const [r, y] of [
            [0.706, 0.396],
            [0.558, 0.831],
            [0.482, 1.296],
          ])
            rock(brass, ...p(r, y), 0.046)
        }
      })
      if (snow) {
        // A timber gantry redirects the windlass cable to the ore bucket.
        const x = 0.782,
          z = -0.289
        for (const sign of sides) {
          const v = z + sign * 0.218
          beam(wood, [x, 0.011, v], [x, 1.567, z], 0.078)
          beam(woodDark, [0.391, 1.234, v], [x, 1.48, z], 0.06)
          box(stone, x, 0.086, v, 0.164, 0.172, 0.169)
          box(iron, x, 0.989, z + sign * 0.079, 0.104, 0.079, 0.096)
        }
        box(oak, 0.769, 1.529, z, 0.718, 0.067, 0.188)
        box(ice, 0.796, 1.586, z, 0.733, 0.053, 0.199)
        // Separate the winding drum from its return sheave. The
        // smaller drum runs at 3:2 so the two pitch lines travel together.
        const cableX = 1.076,
          lower = 0.862,
          upper = 1.331
        const run = (x1, x2, y) => [
          [x1, y, z],
          [x2, y, z],
        ]
        rod(iron, ...run(0.381, 1.177, lower), 0.043, 16)
        rod(iron, ...run(0.744, 1.156, upper), 0.031, 14)
        for (const y of [lower, upper]) {
          box(iron, x, y, z, 0.089, 0.134, 0.201)
          rod(bronze, ...run(0.806, 0.849, y), 0.058, 12)
        }
        // Grooved cheeks are keyed to the shafts. Neither the cable
        // connecting them nor the suspended ore joins either moving part.
        function cheek(ax, y, r) {
          rod(iron, ...run(ax - 0.01, ax + 0.01, y), r, 20)
          circle(8, (a) =>
            rod(
              brass,
              [ax + 0.007, y + 0.822 * r * cos(a), z + 0.822 * r * sin(a)],
              [ax + 0.018, y + 0.822 * r * cos(a), z + 0.822 * r * sin(a)],
              0.009,
              6,
            ),
          )
        }
        spin([cableX, lower, z], axleX, -9, () => {
          rod(wood, ...run(0.862, 1.129, lower), 0.056, 18)
          for (let i = 0; i < 9; i++) {
            const u = 0.892 + i * 0.023
            rod(hemp, ...run(u, u + 0.021, lower), 0.065, 16)
          }
          cheek(0.874, lower, 0.103)
          cheek(1.126, lower, 0.103)
          rod(bronze, ...run(1.121, 1.159, lower), 0.059, 12)
        })
        spin([cableX, upper, z], axleX, -6, () => {
          rod(wood, ...run(1.022, 1.13, upper), 0.049, 16)
          rod(bronze, ...run(1.043, 1.109, upper), 0.101, 24)
          for (const side of sides) cheek(cableX + 0.038 * side, upper, 0.123)
        })
        rod(hemp, [cableX, lower, z + 0.075], [cableX, upper, z + 0.1125], 0.01)
        const bend = (t) => [cableX, upper + 0.1125 * sin(t), z + 0.1125 * cos(t)]
        for (let i = 0; i < 16; i++)
          rod(hemp, bend((PI * i) / 16), bend((PI * (i + 1)) / 16), 0.01, 7, false)
        rod(hemp, bend(PI), [cableX, 0.629, z - 0.094], 0.01)
        cyl(iron, 1.076, 0.239, z - 0.094, 0.119, 0.308, 0.159, 14)
        hoop(iron, [1.076, 0.485, z - 0.094], [1, 0, 0], [0, 1, 0], 0.15, 0.012, 16)
        circle(8, (a) =>
          rock(vary(stone), 1.076 + 0.086 * sin(a), 0.544, z - 0.094 + 0.093 * cos(a), 0.123),
        )
        woodpile(-0.913, 0, -0.316, 0.587, 0.36, -PI * 0.5)
      } else if (river) {
        // Raised bamboo irrigation sluice and chain of lifting cups.
        base(0.861, 0, -0.134, 0.478, 0.285, 1.672)
        box(water, 0.866, 0.282, -0.108, 0.412, 0.038, 1.516)
        place(0.868, 0.852, -0.154, PI * 0.5, () => {
          rod(bronze, [0, 0, -0.601], [0, 0, 0.241], 0.068, 16)
          for (const i of sides) beam(woodDark, [i * 0.39, -0.585, 0.192], [0, 0.063, 0.192], 0.052)
          box(wood, 0, -0.043, 0.197, 0.241, 0.124, 0.071)
          spin([0, 0, 0], axleZ, -6, () => {
            hoop(wood, [0, 0, 0], axleX, axleY, 0.482, 0.026, 28)
            hoop(iron, [0, 0, 0.116], axleX, axleY, 0.482, 0.019, 28)
            rod(oak, [0, 0, -0.047], [0, 0, 0.136], 0.108, 16)
            circle(14, (a) => {
              const x = 0.482 * cos(a),
                y = 0.482 * sin(a)
              beam(oak, [0, 0, 0.02], [x, y, 0.031], 0.027)
              box(wood, x, y, 0.044, 0.139, 0.078, 0.204, 0, 0, a - 0.22)
              box(iron, x, y, 0.134, 0.148, 0.081, 0.022, 0, 0, a - 0.22)
              rock(brass, x, y, 0.143, 0.033)
            })
          })
        })
        for (const i of sides)
          rod(oak, [-1.062, 0.31, 0.327 + i * 0.072], [-0.695, 1.388, 0.093 + i * 0.072], 0.076)
        rod(wood, [-0.88, 1.014, 0.24], [-0.398, 0.862, 0.07], 0.05)
        box(stone, -1.042, 0.153, 0.332, 0.261, 0.306, 0.381)
      } else if (dune) {
        basket(0.681, 0, 0.553, 0.379, straw)
        basket(-0.874, 0, 0.442, 0.348, straw)
        for (const sign of sides) {
          box(woodDark, sign * 0.77, 0.43, -0.814, 0.07, 0.863, 0.07)
          beam(oak, [sign * 0.77, 0.744, -0.814], [sign * 0.417, 0.935, -0.281], 0.047)
        }
        place(0, 0, 0, PI, () => awning(0, 0.857, 0.773, 1.59, 0.372))
        vessel(0.971, 0, 0.202, 0.472)
      }
      if (dune) dome(0, 1.935, -0.204, 0.568)
      else cover(0, 1.883, -0.204, 1.073, 1.081, 0.416)

      // The windshaft runs in a stationary bronze journal. The axle flares
      // into a keyed hub ahead of the bearing and carries every moving rib.
      rod(woodDark, [0, 1.667, 0.161], [0, 1.667, 0.837], 0.092, 16)
      for (const u of [0.297, 0.463, 0.591]) rod(bronze, [0, 1.667, u], [0, 1.667, u + 0.048], 0.124, 18)
      for (const side of sides) {
        beam(wood, [0.301 * side, 1.124, 0.139], [0.082 * side, 1.614, 0.527], 0.051)
        box(iron, 0.114 * side, 1.649, 0.518, 0.046, 0.166, 0.105)
      }
      place(0, 0, 0.135, 0, () =>
        spin([0, 1.667, 0.781], axleZ, sky ? -12 : river ? 9 : snow ? 15 : 12, () => {
          rod(wood, [0, 1.667, 0.556], [0, 1.667, 0.825], 0.143, 16)
          rod(iron, [0, 1.667, 0.698], [0, 1.667, 0.737], 0.164, 18)
          if (sky) {
            // Balanced halo fixed to the spindle by six radial ties.
            hoop(brass, [0, 1.667, 0.715], [1, 0, 0], [0, 1, 0], 1.171, 0.019, 56)
            hoop(brass, [0, 1.667, 0.718], [1, 0, 0], [0, 1, 0], 0.329, 0.026, 34)
            circle(6, (a) => {
              const t = a + 0.326 + v * 0.111
              const p = (r) => [r * cos(t), 1.667 + r * sin(t), 0.719]
              round(jade, ...p(1.171), 0.111, 0.111, 0.137)
              rod(bronze, p(0.319), p(1.173), 0.012)
            })
          }
          circle(sky ? 6 : 4, (angle, j) => {
            const a = angle + 0.326 + v * 0.111
            // Pitch the leading and trailing edges around the spar. The
            // cloth bows between the battens, with less belly in reefed sails.
            const pitch = sky ? -0.205 : snow ? 0.333 : river ? 0.282 : 0.382
            const p = (r, offset, billow = 0) => {
              const y = offset * (sky ? 1.215 - 0.362 * r : dune ? 0.858 + 0.178 * r : 1)
              return [
                r * cos(a) - y * sin(a),
                1.667 + r * sin(a) + y * cos(a),
                0.781 + pitch * y + billow,
              ]
            }
            beam(oak, p(0.081, 0), p(1.19, 0), 0.056)
            beam(wood, p(0.312, 0.262), p(1.193, 0.262), 0.028)
            beam(iron, p(0.181, 0), p(0.218, 0), 0.066)
            rod(brass, p(0.199, 0, 0.026), p(0.199, 0, 0.044), 0.013, 7)
            rod(hemp, p(0.165, 0.009), p(0.32, 0.267), 0.009)
            const sail = j % 2 ? cloth : tone(linen, 0.78)
            for (let i = 0; i < 10; i++) {
              const t = i * 0.094 + 0.32
              beam(woodDark, p(t, -0.027), p(t, 0.296), 0.021)
              if (i % 3 === 0) rod(bronze, p(t, 0.262, 0.005), p(t, 0.262, 0.025), 0.012, 6)
              if (i === 9) continue
              if (snow && i % 3 === 0) {
                rod(sail, p(t, 0.053), p(t + 0.094, 0.053), 0.024, 8)
                continue
              }
              const belly = sky ? -0.017 : snow ? 0.014 : 0.023
              const cross = (z) => [
                p(z, 0.019),
                p(z, 0.141, belly),
                p(z, 0.214, belly * 0.38),
                p(z, 0.258),
              ]
              const near = cross(t),
                far = cross(t + 0.094)
              const hem = j % 2 ? linen : cloth
              for (let k = 0; k < 3; k++) {
                const panel = k === 2 || (dune && i === 7) ? hem : sail
                quad(panel, near[k], far[k], far[k + 1], near[k + 1])
                quad(panel, near[k + 1], far[k + 1], far[k], near[k])
              }
            }
          })
          rod(brass, [0, 1.667, 0.813], [0, 1.667, 0.939], 0.111, 16)
          circle(8, (a) =>
            rod(
              iron,
              [0.094 * cos(a), 1.667 + 0.094 * sin(a), 0.924],
              [0.094 * cos(a), 1.667 + 0.094 * sin(a), 0.953],
              0.013,
              6,
            ),
          )
          rock(iron, 0, 1.667, 0.942, 0.119)
        }),
      )
      stairs(0, 0.617, 0.217, 0.53)
      break
    }
    case 'dock':
      if (river) ferry()
      else if (dune) saltLanding()
      else if (snow) tram()
      else skyport()
      break
    case 'garden':
      pool()
      for (const [x, z, h] of [
        [-0.544, -0.323, 1.823],
        [0.542, -0.469, 1.247],
        [-0.598, 0.612, 0.832],
      ]) {
        rock(stone, x, 0.231, z, 0.882, 0.358, 0.911)
        rock(leaf, x, 0.325, z, 0.786, 0.281, 0.788)
        tree(x, 0.384, z, h)
        circle(8, (a) =>
          rock(vary(leaf), x + 0.34 * sin(a), 0.424, z + 0.301 * cos(a), 0.173, 0.185, 0.192),
        )
      }
      for (let i = 0; i < 8; i++)
        rock(
          vary(stone),
          0.241 + 0.139 * cos(i),
          0.226,
          0.972 - i * 0.22,
          0.335,
          0.129,
          0.236,
          i * 0.403,
        )
      if (sky) {
        round(linen, 0.731, 0.749, 0.393, 0.445, 0.245, 0.236)
        round(black, 0.568, 0.718, 0.389, 0.229, 0.132, 0.211)
        rod(linen, [0.875, 0.811, 0.371], [0.91, 0.906, 0.361], 0.043)
        rod(linen, [0.91, 0.906, 0.361], [0.871, 1.008, 0.367], 0.032)
        rod(linen, [0.871, 1.008, 0.367], [0.941, 1.138, 0.368], 0.028)
        round(linen, 0.936, 1.136, 0.368, 0.126, 0.102, 0.114)
        round(sienna, 0.929, 1.171, 0.369, 0.079, 0.047, 0.082)
        for (const side of sides) {
          rock(black, 0.965, 1.146, 0.369 + side * 0.045, 0.021)
          for (let j = 0; j < 5; j++)
            round(
              j < 2 ? black : cream,
              0.569 + j * 0.035,
              0.715 + j * 0.024,
              0.393 + 0.084 * side,
              0.231,
              0.069,
              0.062,
              0.21 + j * 0.029,
            )
        }
        beam(brass, [0.958, 1.123, 0.364], [1.126, 1.082, 0.367], 0.026)
        for (const s of sides)
          rod(iron, [0.73, 0.686, 0.391 + s * 0.062], [0.73, 0.193, 0.384 + s * 0.079], 0.011)
      } else {
        place(0.571, 0.184, 0.687, 0, () => {
          corners((x, z) => cyl(woodDark, 0.447 * x, 0, 0.304 * z, 0.029, 0.146))
          for (const z of sides) box(wood, 0, 0.129, 0.287 * z, 0.991, 0.039, 0.076)
          line(9, 0.994, (x) => box(vary(oak), x, 0.169, 0, 0.106, 0.044, 0.787))
          place(0, 0.19, 0.332, 0, () => rail(0.928, 0.181, 0))
        })
        place(0.571, 0.375, 0.627, 0, () => {
          box(woodDark, 0, 0.194, 0, 0.586, 0.052, 0.259)
          for (const s of sides) box(oak, s * 0.208, 0.088, 0, 0.045, 0.182, 0.222)
          vessel(0.212, 0.222, 0, 0.19)
        })
        if (river)
          for (let j = 0; j < 63; j++) {
            const x = rand() * 1.794 - 0.877,
              z = rand() * 1.708 - 0.867
            if ((x > 0.029 && z > 0.096) || x < -0.298) continue
            rock(material('leaf', 0xd68f96), x, 0.208, z, 0.048, 0.016, 0.067, j)
          }
        if (dune) {
          awning(0.566, 1.27, 0.231, 1.098, 0.732)
          for (const s of sides) cyl(wood, 0.566 + 0.49 * s, 0.174, 0.231, 0.027, 1.083)
        }
      }
      break
    case 'bath':
      if (river) fishpond()
      else if (dune) cistern()
      else if (snow) hotSpring()
      else swordPool()
      break
    case 'observatory':
      terrace(0.283, 1.145)
      cyl(mortar, 0, 0.242, 0, 0.689, 0.862, 0.537, 12)
      circle(12, (a, i) => {
        place(0.591 * sin(a), 0.249, 0.591 * cos(a), a, () => {
          box(i % 2 ? wall : stone, 0, 0.43, 0, 0.311, 0.836, 0.079, -0.159)
          box(wood, 0, 0.424, 0.041, 0.118, 0.526, 0.026, -0.159)
        })
      })
      cyl(roof, 0, 1.043, 0, 0.609, 0.174, 0.932, 16)
      cyl(trim, 0, 1.189, 0, 0.943, 0.048, 0.943, 16)
      cyl(oak, 0, 1.232, 0, 0.917, 0.066, 0.913, 16)
      circle(16, (a) => {
        const pt = (t) => [0.884 * cos(t), 1.623, 0.884 * sin(t)]
        rod(brass, pt(a), pt(a + TAU / 16), 0.019)
        beam(iron, pt(a), plus(pt(a), -0.36), 0.039)
      })
      // Compass rose on the platform, braces under the ledge, and a
      // separately framed access stair in front.
      circle(12, (a, j) => {
        const p = (r, y) => [r * sin(a), y, r * cos(a)]
        for (const t of [-0.118, 0.118]) {
          const b = a + t
          beam(
            trim,
            [0.616 * sin(b), 0.474, 0.616 * cos(b)],
            [0.516 * sin(b), 1.089, 0.516 * cos(b)],
            0.028,
          )
        }
        if (j !== 0) {
          beam(iron, p(0.543, 0.865), p(0.914, 1.192), 0.042)
          rock(brass, ...p(0.555, 0.947), 0.088)
        }
        box(j % 3 ? oak : brass, ...p(0.582, 1.3), 0.016, 0.015, 0.169, 0, a)
      })
      hoop(brass, [0, 1.302, 0], [1, 0, 0], [0, 0, 1], 0.72, 0.016, 40)
      hoop(trim, [0, 1.303, 0], [1, 0, 0], [0, 0, 1], 0.678, 0.012, 40)
      stairs(0, 0.864, 0.286, 0.562)
      box(stone, 0, 0.653, 0.631, 0.438, 0.773, 0.161)
      if (dune) arch(0, 0.282, 0.72, 0.326, 0.644)
      else screen(0, 0.592, 0.72, 0.328, 0.616, true)
      for (const sign of sides) box(trim, sign * 0.203, 0.632, 0.695, 0.047, 0.736, 0.067)
      cyl(brass, 0, 1.309, 0, 0.184, 0.053, 0.176, 20)
      cyl(iron, 0, 1.293, 0, 0.141, 0.089, 0.12, 16)
      if (river || snow) {
        circle(36, (a, i) => {
          const u = [0.798 * sin(a), 1.306, 0.798 * cos(a)]
          const t = i % 3 ? 0.747 : 0.707
          beam(snow ? ice : brass, u, [t * sin(a), 1.306, t * cos(a)], 0.016, 0.014)
        })
        function telescope() {
          cyl(iron, 0, 1.369, 0, 0.137, 0.505, 0.076, 16)
          for (const y of [1.488, 1.811])
            cyl(bronze, 0, y, 0, y < 1.5 ? 0.131 : 0.107, 0.039, undefined, 20)
          const pt = (t) => [-0.506 + 0.957 * t, 1.773 + 0.531 * t, 0.466 - 0.886 * t]
          for (let i = 0; i < 4; i++) {
            rod(i % 2 ? iron : bronze, pt(i / 4), pt(i / 4 + 0.25), 0.057 + 0.029 * i, 16)
            rod(brass, pt(i / 4 + 0.214), pt(i / 4 + 0.254), 0.069 + 0.029 * i, 16)
          }
          rod(glass, pt(0.96), pt(1.012), 0.113, 28)
          for (const t of [-0.053, -0.024, 0.591, 0.619, 0.649])
            rod(brass, pt(t), pt(t + 0.019), t < 0 ? 0.057 : 0.121, 20)
          rod(iron, pt(-0.084), pt(0.093), 0.036, 16)
          rod(glass, pt(-0.088), pt(-0.081), 0.031, 16)
          for (const sign of sides) {
            const a = [sign * 0.131, 2.067, sign * 0.139]
            beam(iron, [sign * 0.064, 1.731, sign * 0.065], a, 0.036)
            rod(brass, [0, 2.033, 0.003], a, 0.051, 15)
          }
          hoop(bronze, [0, 2.037, 0], [0.734, 0, -0.678], [0, 1, 0], 0.212, 0.021)
          for (let i = 0; i < 17; i++) {
            const a = (PI * i) / 16
            const pt = (r) => [r * cos(a) * 0.734, 2.037 - r * sin(a), -r * cos(a) * 0.678]
            beam(cream, pt(0.2), pt(i % 2 ? 0.236 : 0.251), 0.013)
          }
        }
        // The staff is outside the telescope's maximum horizontal throw.
        place(-0.649, 1.296, -0.584, PI, () => pennant(0, 0, 0, 1.344, true))
        if (snow) {
          telescope()
          cyl(iron, 0.683, 1.29, -0.215, 0.027, 1.455)
          for (const sign of sides) {
            beam(iron, [0.683, 2.141, -0.215], [0.613, 1.293, -0.188 + 0.348 * sign], 0.018)
          }
          for (const i of sides) {
            place(0.805 * i, 0, 0, 0, () => {
              box(woodDark, 0, 0.193, 0.111, 0.116, 0.321, 0.117)
              box(ice, 0, 0.391, 0.112, 0.151, 0.103, 0.151)
            })
          }
          for (let i = 0; i < 11; i++)
            box(i % 2 ? paint : ice, 0.716, 1.411 + 0.093 * i, -0.175, 0.17, 0.043, 0.032)

          // Hollow, consistently handed cups, with rolled rims tangent to
          // the air stream. The mast and the scale below are stationary.
          cyl(bronze, 0.683, 2.71, -0.215, 0.047, 0.066, 0.037, 12)
          place(0.683, 2.814, -0.215, 0, () =>
            spin([0, 0, 0], axleY, -24, () => {
              cyl(iron, 0, -0.045, 0, 0.057, 0.087, 0.041, 12)
              cyl(brass, 0, 0.035, 0, 0.042, 0.029, 0.027, 10)
              circle(3, (a) =>
                place(0, 0, 0, a, () => {
                  rod(iron, [0, 0, 0], [0.259, 0, 0], 0.014)
                  const p = (t, u) => [
                    0.311 + 0.079 * sin(t) * cos(u),
                    0.079 * cos(t) * cos(u),
                    -0.078 * sin(u),
                  ]
                  circle(12, (t) => {
                    const b = t + TAU / 12
                    for (let j = 0; j < 4; j++) {
                      const u = (j * PI) / 10,
                        v = ((j + 1) * PI) / 10
                      const A = p(t, u),
                        B = p(b, u),
                        C = p(b, v),
                        D = p(t, v)
                      quad(iron, A, D, C, B)
                      quad(black, A, B, C, D)
                    }
                    const last = p(t, PI * 0.4),
                      next = p(b, PI * 0.4),
                      tip = [0.311, 0, -0.078]
                    tri(iron, last, tip, next)
                    tri(black, last, next, tip)
                    rod(brass, p(t, 0), p(b, 0), 0.006, 5, false)
                  })
                }),
              )
            }),
          )
        } else {
          spin([0, 1.383, 0], axleY, 3, () => {
            telescope()
            cyl(woodDark, 0, 1.368, 0, 0.291, 0.064, 0.291, 32)
            circle(24, (a) => box(brass, 0.29 * sin(a), 1.397, 0.29 * cos(a), 0.035, 0.038, 0.053, 0, a))
            for (const k of sides) beam(oak, [k * 0.201, 1.383, 0], [k * 0.055, 1.898, 0], 0.038)
          })
        }
      } else {
        // The meridians turn around a polar shaft. The ecliptic and
        // outer supports remain fixed outside the moving sphere.
        const cy = 2.276
        const ctr = [0, cy, 0]
        cyl(bronze, 0, 1.366, 0, 0.14, 0.143, 0.075, 16)
        cyl(iron, 0, 1.487, 0, 0.067, 0.033, 0.057, 16)
        spin(ctr, axleY, sky ? -6 : 3, () => {
          rod(iron, [0, 1.512, 0], [0, cy + 0.814, 0], 0.027, 13)
          for (let i = 0; i < 4; i++) {
            const a = (PI * i) / 4 + 0.241
            const r = 0.498 + 0.071 * i
            hoop(i % 2 ? brass : bronze, ctr, [cos(a), 0, sin(a)], axleY, r, 0.021, 40)
            for (const k of sides) cyl(brass, 0, cy + k * r - 0.017, 0, 0.043, 0.034, 0.043, 12)
            circle(8, (t) => {
              const h = t + 0.19 * i
              if (abs(cos(h)) > 0.21)
                rock(
                  i % 2 ? jade : cream,
                  r * cos(a) * cos(h),
                  cy + r * sin(h),
                  r * sin(a) * cos(h),
                  0.051,
                )
            })
          }
          round(jade, 0, cy, 0, 0.404, 0.398, 0.404)
          hoop(brass, ctr, axleX, axleZ, 0.206, 0.012)
          hoop(brass, ctr, axleX, [0, 0.929, 0.37], 0.205, 0.013)
          rock(brass, 0, cy + 0.812, 0, 0.111)
        })
        hoop(roof, ctr, axleX, [0, 0.367, 0.93], 0.873, 0.036, 40)
        circle(24, (a) => rock(brass, 0.876 * cos(a), cy + 0.32 * sin(a), 0.815 * sin(a), 0.061))
        for (const side of sides) {
          const x = 0.803 * side
          cyl(brass, x, 1.29, 0, 0.031, cy - 1.284, 0.023)
          rod(bronze, [x, cy, 0], [0.921 * side, cy, 0], 0.032)
          round(brass, 0.886 * side, cy, 0, 0.109, 0.109, 0.109)
          if (dune)
            lathe(blue, x, cy - 0.016, 0, [
              [0, 0.047],
              [0.089, 0.054],
              [0.156, 0.015],
              [0.223, 0],
            ])
          else {
            const t = side * 0.697
            // Support the tilted ring from its east-west trunnions.
            rod(brass, [0.886 * side, cy, 0], [t, cy + t, 0], 0.015)
          }
        }
        if (sky) {
          hoop(jade, ctr, [0.71, 0.707, 0], axleZ, 0.981, 0.021, 44)
          circle(9, (a) => rock(lit, 0.698 * cos(a), cy + 0.69 * cos(a), 0.981 * sin(a), 0.067))
        }
      }
      break
    case 'beacon':
      if (river) riverLight()
      else if (dune) desertLight()
      else if (snow) mountainLight()
      else astralLight()
      beaconLens()
      break
    case 'tent':
      if (river) operaTent()
      else if (dune) traderTent()
      else if (snow) prospectTent()
      else cloudTent()
      break
    case 'arena':
      if (river) fairground()
      else if (dune) auction()
      else if (snow) iceRink()
      else dojo()
      break
    default:
      throw new Error('无法识别写实建筑形制。')
  }
  return finish(name, v)
}
