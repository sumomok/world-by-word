import * as T from 'three'
import { cutBox } from './town-bevel.js'

// A plot is three metres across. Bake coloured facets into one draw call so
// even a full town has no per-window objects or textures to manage.
const { PI, cos, sin } = Math
const turn = 2 * PI
const palette = {
  river: {
    wall: 0xfff3d9,
    post: 0x8b452c,
    dark: 0x412e2c,
    trim: 0xdaa652,
    base: 0x9ba8a4,
    tile: [0x356068, 0x385470, 0x336e69, 0x454961],
    flags: [0xd4432d, 0x238c88, 0xd79d2f, 0xb74b43],
  },
  dune: {
    wall: 0xf3ba77,
    post: 0xb65f38,
    dark: 0x633331,
    trim: 0xf2d594,
    base: 0xcb8152,
    tile: [0x188b98, 0x2d6b91, 0x208377, 0xbc5236],
    flags: [0xcc3541, 0xe89a22, 0x4179ae, 0x1c9188],
  },
  snow: {
    wall: 0xab5b3b,
    post: 0x663e31,
    dark: 0x302e3a,
    trim: 0xe3a767,
    base: 0x727e89,
    tile: [0x315478, 0x314c59, 0x973c32, 0x4d546e],
    flags: [0xd04432, 0xe79929, 0x27758a, 0xc55324],
  },
  sky: {
    wall: 0xffeed5,
    post: 0xb84235,
    dark: 0x502749,
    trim: 0xffc555,
    base: 0xaaa3c7,
    tile: [0x327b89, 0x59528d, 0x208f87, 0x346497],
    flags: [0xef746b, 0x57d6cd, 0xe290eb, 0xfcb64b],
  },
}
const ivory = 0xfff4d7,
  frost = 0xecf9ff,
  gold = 0xffbc43,
  light = 0xffd779
const up = new T.Vector3(0, 1, 0)
const cube = new T.BoxGeometry().toNonIndexed().getAttribute('position')
const softened = cutBox(0.048).attributes.position
const gem = new T.IcosahedronGeometry(0.5).getAttribute('position')

function sculpt() {
  const apertures = [],
    rotors = []
  const coords = [],
    colors = []
  const paint = new T.Color(),
    v = new T.Vector3(),
    q = new T.Quaternion()
  function solid(shape, c, x, y, z, w, h, d, rot) {
    paint.set(c)
    for (let i = 0; i < shape.count; i++) {
      v.fromBufferAttribute(shape, i)
      v.set(v.x * w, v.y * h, v.z * d)
      if (rot) v.applyQuaternion(rot)
      coords.push(v.x + x, v.y + y, v.z + z)
      colors.push(paint.r, paint.g, paint.b)
    }
  }
  function box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const rot = rx || ry || rz ? q.setFromEuler(new T.Euler(rx, ry, rz)) : null
    // Facet only the larger timbers, plinths and walls. A thin strip
    // keeps a crisp silhouette instead of looking like a pointed wedge.
    const small = Math.min(w, h, d)
    solid(small > 0.068 && Math.max(w, h, d) < small * 13 ? softened : cube, c, x, y, z, w, h, d, rot)
  }
  function beam(c, a, b, w, d = w) {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const length = v.length()
    q.setFromUnitVectors(up, v.normalize())
    solid(cube, c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, length, d, q)
  }
  function orb(c, x, y, z, w, h = w, d = w) {
    solid(gem, c, x, y, z, w, h, d)
  }
  function tri(c, a, b, d) {
    paint.set(c)
    coords.push(...a, ...b, ...d)
    for (let i = 0; i < 3; i++) colors.push(paint.r, paint.g, paint.b)
  }
  function quad(c, a, b, d, e) {
    tri(c, a, b, d)
    tri(c, d, e, a)
  }
  // Rings go clockwise in x/z, starting on the front of the structure.
  function ring(c, x, y, z, r, h, top = r, n = 10) {
    const at = (i, s, t) => [x + s * sin((i * turn) / n), y + t, z + s * cos((i * turn) / n)]
    for (let i = 0; i < n; i++) {
      const a = at(i, r, 0),
        b = at(i + 1, r, 0),
        d = at(i + 1, top, h),
        e = at(i, top, h)
      if (r) {
        tri(c, a, b, d)
        tri(c, b, a, [x, y, z])
      }
      if (top) {
        tri(c, d, e, a)
        tri(c, e, d, [x, y + h, z])
      }
    }
  }
  function opening(draw, ...args) {
    const start = coords.length / 3
    draw(...args)
    apertures.push([start, coords.length / 3, draw === ring])
  }
  function rotor(pivot, axis, rpm, draw) {
    const start = coords.length / 3
    draw()
    rotors.push({ start, end: coords.length / 3, pivot, axis, rpm })
  }
  function finish(name) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    if (rotors.length) g.userData.rotors = rotors
    if (apertures.length) g.userData.apertures = apertures
    // Soft contact tint at plinth level and a warmer edge on top faces.
    g.computeVertexNormals()
    const normals = g.attributes.normal
    const albedo = g.attributes.color
    for (let i = 0; i < albedo.count; i++) {
      const t = Math.max(0, 1 - coords[i * 3 + 1] * 3.6)
      const downward = Math.min(0, normals.getY(i))
      const gain = 1 - 0.27 * t * t + downward * 0.13
      if (gain < 1) albedo.setXYZ(i, albedo.getX(i) * gain, albedo.getY(i) * gain, albedo.getZ(i) * gain)
    }
    const m = new T.Mesh(
      g,
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }),
    )
    m.castShadow = m.receiveShadow = true
    const group = new T.Group()
    group.name = name
    group.add(m)
    return group
  }
  return { box, beam, orb, quad, tri, ring, opening, rotor, finish }
}

export function buildModel(theme, building) {
  const { box, beam, orb, quad, tri, ring, opening, rotor, finish } = sculpt()
  const { form, name, variant = 0, accent } = building
  const river = theme === 'river',
    snow = theme === 'snow',
    dune = theme === 'dune',
    sky = theme === 'sky'
  const { wall, post, dark, trim, base, tile, flags } = palette[theme]
  const v = variant & 3,
    roofColor = accent ?? tile[v],
    flag = accent ?? flags[v]
  const leaf = sky ? 0x279985 : snow ? 0x236562 : 0x649549
  const edgePaint = accent ?? trim
  const water = sky ? 0x50dee3 : snow ? 0x82c4e0 : 0x37abab
  const sides = [-1, 1]
  const corners = (fn) => {
    for (const i of sides) for (const j of sides) fn(i, j)
  }
  function cap(x, y, z, r, c = roofColor) {
    if (dune) {
      ring(trim, x, y, z, r * 1.04, r * 0.18)
      ring(c, x, y + r * 0.18, z, r, r * 0.38, r * 0.88, 12)
      ring(c, x, y + r * 0.56, z, r * 0.88, r * 0.36, r * 0.51, 12)
      ring(c, x, y + r * 0.92, z, r * 0.51, r * 0.21, 0, 12)
      if (r > 0.22)
        for (let j = 0; j < 12; j++) {
          const a = (turn * j) / 12
          const mark = (f, k) => [x + cos(a) * f * r, y + k * r, z + sin(a) * f * r]
          beam(gold, mark(1, 0.18), mark(0.89, 0.56), 0.024)
          beam(gold, mark(0.89, 0.56), mark(0.52, 0.92), 0.024)
          beam(gold, mark(0.52, 0.92), mark(0, 1.13), 0.024)
        }
    } else {
      ring(snow ? frost : c, x, y, z, r, r * (sky ? 0.65 : 1), r * 0.24, 8)
      ring(trim, x, y - 0.023, z, r * 0.987, 0.068, r * 1.033, 8)
      for (let i = 0; i < 8; i++) {
        const angle = (i * turn) / 8
        const mark = (radius, h) => [x + sin(angle) * radius * r, y + h * r, z + cos(angle) * radius * r]
        beam(snow ? ivory : trim, mark(0.986, 0.02), mark(0.241, sky ? 0.65 : 1), 0.029)
      }
    }
    const h = y + r * (dune ? 1.09 : sky ? 0.65 : 1)
    ring(gold, x, h, z, 0.06, 0.23, 0, 6)
    orb(gold, x, h + 0.07, z, 0.12)
  }
  function roof(x, y, z, w, d, h, open = false) {
    if (dune) {
      box(post, x, y, z, w, 0.1, d)
      box(wall, x, y + 0.08, z, w + 0.035, 0.095, d + 0.035)
      corners((a, b) =>
        box(trim, x + a * (w / 2 - 0.09), y + 0.19, z + b * (d / 2 - 0.09), 0.16, 0.2, 0.16),
      )
      for (const i of sides) {
        box(wall, x + i * (w / 2 - 0.05), y + 0.15, z, 0.11, 0.105, d)
        box(wall, x, y + 0.15, z + i * (d / 2 - 0.05), w, 0.105, 0.11)
      }
      if (open || h > 0.49) cap(x, y + 0.13, z, Math.min(d * 0.41, w * 0.41, h * 0.83))
      else {
        for (let i = -2; i <= 2; i++)
          box(dark, x + i * w * 0.16, y - 0.045, z + d * 0.49, 0.07, 0.08, 0.22)
        box(flag, x, y + 0.136, z, w * 0.58, 0.018, d * 0.65)
      }
      return
    }
    if (snow) {
      const rise = h * 1.24
      const pitch = Math.atan2(rise, w * 0.5)
      const span = Math.hypot(rise, w * 0.5)
      if (!open)
        for (const s of sides) {
          const front = z + s * (d / 2 - 0.15)
          tri(post, [x - s * w * 0.44, y, front], [x + s * w * 0.44, y, front], [x, y + rise, front])
          box(trim, x, y + rise * 0.36, front, 0.075, rise * 0.69, 0.065)
        }
      for (const s of sides) {
        box(roofColor, x + s * w * 0.25, y + rise * 0.5, z, span + 0.085, 0.13, d, 0, 0, -s * pitch)
        box(
          frost,
          x + s * (w * 0.25 + 0.063 * sin(pitch)),
          y + rise * 0.5 + 0.072 * cos(pitch),
          z,
          span + 0.08,
          0.108,
          d + 0.036,
          0,
          0,
          -s * pitch,
        )
        for (const end of sides)
          box(
            trim,
            x + s * w * 0.25,
            y + rise * 0.5 - 0.025,
            z + end * d * 0.5,
            span + 0.07,
            0.08,
            0.045,
            0,
            0,
            -s * pitch,
          )
      }
      // Icicles in small groups with uneven lengths.
      for (const side of sides)
        for (let j = 0; j < 6; j++) {
          const drop = (0.09 + 0.092 * (1 + sin(j * 9 + side))) * Math.min(1, w * 0.64)
          ring(
            j % 2 ? frost : 0xbde3f1,
            x + side * (w / 2 + 0.085),
            y - drop + 0.037,
            z + d * (0.45 - j * 0.163),
            0,
            drop,
            0.039,
            5,
          )
        }
      box(frost, x, y + rise + 0.066, z, 0.155, 0.15, d + 0.04)
      return
    }
    // Tiled hips bend gently up at the corners. The raised ribs follow the
    // actual surface instead of intersecting a straight cone.
    const sweep = Math.min(w, d) * (sky ? 0.155 : 0.074)
    const edge = (t, i, j) => [
      x + i * w * 0.5 * (1 - t * (sky ? 0.91 : 0.56)),
      y + h * (0.56 * t + 0.44 * t * t) + sweep * Math.abs(i * j) * (1 - t) ** 3,
      z + j * d * 0.5 * (1 - t * 0.95),
    ]
    const outline = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]
    for (let i = 0; i < 4; i++) {
      const [a, b] = outline[i],
        [c, e] = outline[(i + 1) % 4]
      const pt = (t, f) => edge(t, a + (c - a) * f, b + (e - b) * f)
      const tiles = Math.max(4, 2 * Math.round((i % 2 ? d : w) * 2.65))
      for (let k = 1; k < tiles; k++) {
        const f = k / tiles
        const p = pt(0, f),
          mid = pt(0.5, f),
          end = pt(1, f)
        const colour = new T.Color(roofColor).multiplyScalar(k % 2 === 0 ? 1.23 : 1.12)
        beam(colour, p, mid, 0.026)
        beam(colour, mid, end, 0.022)
        orb(sky ? trim : dark, p[0], p[1] - 0.024, p[2], 0.055, 0.063, 0.055)
      }
      for (let k = 0; k < 4; k++) {
        const left = k / 4,
          right = (k + 1) / 4
        for (const t of [0, 0.5]) {
          const p = pt(t, left),
            q = pt(t, right),
            r = pt(t + 0.5, right),
            s = pt(t + 0.5, left)
          quad(roofColor, p, q, r, s)
          const down = ([u, v, w]) => [u, v - 0.071, w]
          quad(dark, down(s), down(r), down(q), down(p))
          if (t === 0) beam(sky ? gold : post, down(p), down(q), 0.073)
          if (!k) beam(sky ? trim : dark, p, s, 0.076)
        }
      }
    }
    const ridge = w * (sky ? 0.09 : 0.44)
    box(sky ? trim : dark, x, y + h, z, ridge + 0.115, 0.1, d * 0.058 + 0.04)
    for (const s of sides) orb(sky ? gold : trim, x + (s * ridge) / 2, y + h + 0.05, z, 0.12, 0.17, 0.12)
    if (sky) ring(gold, x, y + h, z, 0.085, 0.28, 0, 6)
  }

  function pennant(x, y, z, h = 0.89) {
    box(post, x, y + h / 2, z, 0.043, h, 0.043)
    orb(gold, x, y + h, z, 0.092)
    box(flag, x + 0.17, y + h - 0.2, z, 0.34, 0.29, 0.036)
    box(trim, x + 0.17, y + h - 0.315, z, 0.342, 0.035, 0.039)
    box(ivory, x + 0.17, y + h - 0.183, z, 0.123, 0.123, 0.042, 0, 0, PI / 4)
    box(flag, x + 0.17, y + h - 0.183, z, 0.062, 0.062, 0.046, 0, 0, PI / 4)
  }
  function lamp(x, y, z) {
    ring(dark, x, y - 0.16, z, 0.09, 0.32, 0.09, 8)
    opening(ring, snow ? light : flag, x, y - 0.112, z, 0.118, 0.23, 0.118, 8)
    for (const s of sides) ring(gold, x, y + s * 0.1 - 0.009, z, 0.122, 0.018, 0.122, 8)
    ring(gold, x, y - 0.25, z, 0.026, 0.11, 0.026, 5)
    ring(flag, x, y - 0.3, z, 0.034, 0.083, 0.016, 6)
  }
  function doorway(x, y, z, h, w) {
    box(dark, x, y + h * 0.49, z, w, h, 0.063)
    if (dune || sky) {
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 8,
          b = ((i + 1) * PI) / 8
        const point = (t) => [x + cos(t) * w * 0.5, y + h + sin(t) * w * 0.51, z + 0.03]
        tri(dark, [x, y + h - 0.02, z + 0.03], point(a), point(b))
        beam(trim, point(a), point(b), 0.065)
      }
    } else box(trim, x, y + h, z, w + 0.13, 0.07, 0.085)
    for (const s of sides) {
      box(trim, x + s * w * 0.51, y + h * 0.5, z + 0.03, 0.052, h, 0.059)
      box(post, x + s * w * 0.21, y + h * 0.445, z + 0.034, w * 0.38, h * 0.85, 0.031)
      for (const level of [0.15, 0.73]) {
        box(trim, x + s * w * 0.21, y + h * level, z + 0.053, w * 0.38, 0.026, 0.019)
        orb(gold, x + s * w * 0.36, y + h * level, z + 0.071, 0.032)
      }
      box(dark, x + s * w * 0.08, y + h * 0.48, z + 0.059, 0.061, 0.061, 0.018, 0, 0, PI / 4)
      orb(gold, x + s * w * 0.08, y + h * 0.48, z + 0.07, 0.046)
    }
  }
  function backWall(x, y, z, w, h) {
    const bottom = y + h * 0.32,
      middle = y + h * 0.54
    const width = Math.min(0.53, w * 0.43)
    const height = Math.min(h * 0.39, width * 0.86)
    if (w < 0.8 || h < 0.63) return
    if (sky || river) {
      // A rear moon window with a separate muntin and a relief sill.
      const r = Math.min(height * 0.56, width * 0.49)
      const point = (i, d) => [x + r * sin((i * turn) / 12), middle + r * cos((i * turn) / 12), z - d]
      for (let i = 0; i < 12; i++) {
        opening(
          tri,
          sky ? 0x48a29d : 0x405966,
          [x, middle, z - 0.012],
          point(i, 0.012),
          point(i + 1, 0.012),
        )
        beam(post, point(i, 0.025), point(i + 1, 0.025), 0.052)
        if (i % 3 === 0) orb(gold, ...point(i, 0.057), 0.033)
      }
      for (let i = 0; i < 4; i++) {
        beam(trim, point(3 * i, 0.036), point(3 * i + 3, 0.036), 0.026)
        beam(trim, point(3 * i, 0.036), [x, middle, z - 0.036], 0.024)
      }
      if (w > 1.1)
        for (const f of sides) {
          box(post, x + w * f * 0.324, middle, z, 0.045, h * 0.8, 0.049)
          box(trim, x + w * f * 0.324, bottom, z - 0.012, 0.08, 0.061, 0.051)
        }
    } else {
      box(post, x, middle, z - 0.016, width + 0.076, height + 0.092, 0.064)
      opening(box, snow ? light : 0x397381, x, middle, z - 0.051, width, height, 0.032)
      for (const side of sides) {
        box(trim, x + side * width * 0.185, middle, z - 0.073, 0.025, height, 0.022)
        if (snow) {
          box(flag, x + side * width * 0.711, middle, z - 0.057, width * 0.216, height, 0.066)
          for (const f of sides)
            box(
              dark,
              x + side * width * 0.711,
              middle + f * height * 0.297,
              z - 0.088,
              width * 0.21,
              0.032,
              0.028,
            )
        } else {
          beam(
            trim,
            [x + side * width * 0.46, middle, z - 0.068],
            [x, middle + height * 0.41, z - 0.068],
            0.023,
          )
        }
      }
      box(trim, x, middle - height * 0.5 - 0.04, z - 0.048, width + 0.153, 0.061, 0.152)
      box(
        snow ? frost : post,
        x,
        middle + height * 0.5 + 0.049,
        z - 0.042,
        width + 0.17,
        0.057,
        0.17,
        -0.09,
      )
    }
  }
  function room(x, y, z, w, d, h, top = 0.55, open = false) {
    box(base, x, y + 0.068, z, w + 0.14, 0.136, d + 0.14)
    if (!open) {
      box(wall, x, y + h * 0.5, z, w, h, d)
      box(post, x, y + 0.18, z, w + 0.05, 0.085, d + 0.05)
      if (snow)
        for (let i = 1; i < 5; i++) box(post, x, y + h * i * 0.19, z, w + 0.018, 0.024, d + 0.018)
      backWall(x, y, z - d * 0.5, w, h)
      doorway(x, y + 0.13, z + d * 0.5, h * (dune || sky ? 0.51 : 0.64), Math.min(0.48, w * 0.39))
      for (const s of sides) {
        const u = x + s * w * 0.337
        const win = snow ? light : dune ? roofColor : 0x455461
        if (w > 1.14) {
          box(dark, u, y + h * 0.55, z + d * 0.5, w * 0.175, h * 0.39, 0.05)
          opening(box, win, u, y + h * 0.55, z + d * 0.5 + 0.029, w * 0.132, h * 0.307, 0.019)
          box(trim, u, y + h * 0.55, z + d * 0.5 + 0.043, 0.025, h * 0.31, 0.023)
          for (const i of sides)
            box(trim, u, y + h * (0.55 + i * 0.064), z + d * 0.5 + 0.043, w * 0.138, 0.018, 0.023)
          box(post, u, y + h * 0.35, z + d * 0.5 + 0.049, w * 0.213, 0.048, 0.082)
        }
        box(dark, x + s * w * 0.5, y + h * 0.55, z, 0.055, h * 0.39, d * 0.43)
        opening(box, win, x + s * (w * 0.5 + 0.03), y + h * 0.55, z, 0.02, h * 0.303, d * 0.35)
        box(trim, x + s * (w * 0.5 + 0.049), y + h * 0.567, z, 0.023, 0.021, d * 0.352)
        for (const i of sides)
          box(trim, x + s * (w * 0.5 + 0.049), y + h * 0.55, z + i * d * 0.079, 0.027, h * 0.31, 0.025)
      }
    }
    corners((a, b) => {
      const u = x + a * w * 0.49,
        t = z + b * d * 0.49
      box(post, u, y + h * 0.5, t, 0.111, h, 0.111)
      box(trim, u, y + h - 0.141, t, 0.15, 0.073, 0.15)
      if (river || sky) {
        box(post, u, y + h - 0.077, t, 0.238, 0.081, 0.118)
        box(trim, u, y + h - 0.086, t, 0.121, 0.06, 0.227)
        box(dark, u, y + 0.242, t, 0.136, 0.044, 0.136)
      }
      if (open) {
        box(base, u, y + 0.16, t, 0.17, 0.26, 0.17)
        const brace = Math.min(w * 0.19, h * 0.245)
        beam(post, [u, y + h - brace - 0.074, t], [u - a * brace, y + h - 0.044, t], 0.062)
        beam(trim, [u, y + h - brace - 0.074, t], [u, y + h - 0.044, t - b * brace], 0.049)
      }
    })
    box(dark, x, y + h - 0.065, z, w + 0.21, 0.106, d + 0.21)
    box(flag, x, y + h - 0.185, z + d * 0.5 + 0.061, Math.min(0.48, w * 0.6), 0.115, 0.038)
    if (top) roof(x, y + h, z, w + 0.34, d + 0.34, top, open)
  }
  function tree(x, z, h) {
    ring(post, x, 0, z, h * 0.064, 0.76 * h, h * 0.034, 6)
    if (dune) {
      for (let i = 0; i < 7; i++) {
        const a = (i * turn) / 7,
          u = cos(a) * h * 0.27,
          t = sin(a) * h * 0.27
        const peak = [x + u * 0.6, h * (0.9 + 0.04 * (i % 2)), z + t * 0.6]
        const root = [x, h * 0.75, z],
          tip = [x + u, h * 0.647, z + t]
        const flank = [x + u * 0.6 - t * 0.24, h * 0.83, z + t * 0.6 + u * 0.24]
        const tint = i % 2 ? leaf : 0x91b653
        beam(tint, root, peak, 0.089)
        beam(tint, tip, peak, 0.1)
        tri(tint, peak, flank, tip)
        tri(tint, tip, flank, peak)
      }
      for (const f of [-1, 1]) orb(flag, x + f * 0.08, h * 0.73, z + 0.06, 0.13, 0.26, 0.13)
    } else if (snow) {
      for (let i = 0; i < 3; i++) {
        const y = h * (0.2 + i * 0.17),
          r = h * (0.245 - i * 0.042)
        ring(leaf, x, y, z, r, h * 0.46, 0, 7)
        ring(frost, x, y + h * 0.084, z, r * 0.89, h * 0.4, 0, 7)
      }
    } else {
      const bloom = river && form === 'garden'
      for (const s of sides) {
        beam(post, [x, h * 0.39, z], [x + s * h * 0.17, h * (0.72 + s * 0.05), z], 0.08)
        orb(
          bloom ? 0xff99ad : leaf,
          x + s * h * 0.17,
          h * (0.72 + s * 0.05),
          z,
          h * 0.42,
          h * 0.34,
          h * 0.42,
        )
      }
      orb(bloom ? 0xffcecb : sky ? 0x6dc7a2 : 0x93bb55, x, h * 0.91, z, h * 0.5, h * 0.36, h * 0.45)
    }
  }
  function crate(x, y, z, size = 0.38) {
    box(trim, x, y + size / 2, z, size, size, size)
    for (const s of sides) {
      box(post, x + s * size * 0.31, y + size / 2, z, 0.038, size + 0.009, size + 0.018)
      box(dark, x, y + size * 0.5, z + (s * size) / 2, size * 0.92, 0.039, 0.03)
      box(post, x, y + size * 0.5, z + s * (size / 2 + 0.014), size * 1.13, 0.034, 0.016, 0, 0, s * 0.83)
      for (const t of sides)
        orb(gold, x + s * size * 0.31, y + size * (0.5 + t * 0.34), z + size * 0.5 + 0.017, 0.027)
    }
  }
  function chimney(x, z, h) {
    box(base, x, h * 0.5, z, 0.36, h, 0.36)
    for (let j = 0; j < 4; j++)
      box(post, x - 0.06 + 0.11 * (j % 2), h - j * 0.26 - 0.22, z + 0.18, 0.16, 0.083, 0.022)
    box(dark, x, h, z, 0.46, 0.15, 0.46)
    box(snow ? frost : trim, x, h + 0.1, z, 0.46, 0.067, 0.46)
    box(dark, x, h + 0.14, z, 0.27, 0.027, 0.27)
  }
  function fence(z, w = 2.1) {
    for (let i = -2; i <= 2; i++) {
      box(post, i * w * 0.25, 0.31, z, 0.095, 0.62, 0.095)
      ring(snow ? frost : trim, i * w * 0.25, 0.61, z, 0.082, 0.071, 0.046, 6)
    }
    for (const y of [0.24, 0.46]) box(trim, 0, y, z, w, 0.088, 0.065)
  }
  function awning(y, z, w, d) {
    for (let i = 0; i < 7; i++) {
      const c = i % 2 ? ivory : flag,
        x = ((i - 3) * w) / 7
      box(c, x, y, z, w / 7, 0.081, d, 0.19)
      box(c, x, y - 0.094 * d - 0.06, z + d * 0.48, w / 7, 0.19, 0.066)
      orb(c, x, y - 0.094 * d - 0.139, z + d * 0.48, w / 6.84, 0.153, 0.065)
      box(trim, x, y - 0.094 * d - 0.118, z + d * 0.48, w / 7, 0.018, 0.073)
    }
    for (const s of sides) box(post, s * w * 0.45, y * 0.46, z + d * 0.39, 0.063, y * 0.91, 0.063)
  }
  function wheel(x, y, z, r, c, n = 12) {
    for (let i = 0; i < n; i++) {
      const point = (a) => [x + r * cos(a), y + r * sin(a), z]
      const p = point((i * turn) / n),
        b = point(((i + 1) * turn) / n)
      beam(c, p, b, 0.095, 0.095)
      if (i % 2 === 0) beam(trim, [x, y, z], p, 0.072)
      orb(gold, p[0], p[1], z + 0.061, 0.049)
    }
    box(dark, x, y, z, 0.22, 0.22, 0.34)
    orb(gold, x, y, z + 0.19, 0.16)
  }
  function stepped(x, z, r, steps = 2) {
    for (let i = 0; i < steps; i++)
      ring(i % 2 ? trim : base, x, i * 0.13, z, r - i * 0.104, 0.13, r - i * 0.104, 8)
  }
  function pool() {
    box(base, 0, 0.1, 0, 2.31, 0.2, 2.25)
    box(water, 0, 0.214, 0, 2.1, 0.07, 2.07)
    for (const s of sides) {
      box(edgePaint, 0, 0.242, s * 1.085, 2.31, 0.19, 0.137)
      box(edgePaint, s * 1.085, 0.242, 0, 0.137, 0.19, 2.08)
    }
    for (const s of sides)
      for (let i = -3; i <= 3; i++) {
        box(base, i * 0.318, 0.334, s * 1.085, 0.303, 0.057, 0.158)
        box(base, s * 1.085, 0.334, i * 0.295, 0.158, 0.057, 0.28)
      }
    for (let i = 0; i < 5; i++)
      box(ivory, -0.68 + ((i * 0.67) % 1.35), 0.253, -0.19 + i * 0.23, 0.18 + i * 0.026, 0.012, 0.034)
  }
  function animal(x, z) {
    const body = snow ? 0x56616c : sky ? ivory : dune ? 0xc78b54 : 0x615456
    for (const s of sides)
      for (const t of sides) box(dark, x + s * 0.22, 0.243, z + t * 0.1, 0.068, 0.33, 0.073)
    orb(body, x, 0.448, z, 0.77, 0.37, 0.39)
    if (dune) orb(body, x - 0.08, 0.565, z, 0.32, 0.345, 0.35)
    const top = dune ? 0.89 : snow ? 0.585 : 0.727
    beam(body, [x + 0.23, 0.46, z], [x + 0.309, top, z], 0.175)
    orb(body, x + 0.365, top, z, 0.316, 0.24, 0.254)
    for (const s of sides) {
      orb(dark, x + 0.397, top + 0.045, z + s * 0.108, 0.049)
      beam(
        river || sky ? gold : body,
        [x + 0.27, top + 0.036, z + s * 0.06],
        [x + 0.21, top + 0.181, z + s * 0.15],
        0.049,
      )
    }
    for (const s of sides)
      for (const t of sides) {
        box(dark, x + s * 0.22, 0.061, z + t * 0.1, 0.088, 0.122, 0.081)
        if (sky && s === 1)
          beam(
            gold,
            [x + 0.241, top + 0.117, z + t * 0.107],
            [x + 0.341, top + 0.211, z + t * 0.119],
            0.036,
          )
      }
    const nose = river ? 0xbd9285 : sky ? 0xffd9b1 : dune ? 0xffd7a9 : ivory
    orb(nose, x + 0.477, top - 0.037, z, 0.166, 0.151, 0.194)
    for (const t of sides) orb(dark, x + 0.546, top - 0.025, z + t * 0.041, 0.029)
    const tail = [x - 0.443, snow ? 0.687 : 0.334, z + 0.049]
    beam(body, [x - 0.302, 0.473, z], tail, 0.056)
    orb(snow ? ivory : dark, ...tail, 0.098)
    if (dune)
      for (const t of sides) {
        box(flag, x - 0.061, 0.498, z + t * 0.208, 0.274, 0.22, 0.123)
        box(trim, x - 0.061, 0.516, z + t * 0.275, 0.265, 0.046, 0.025)
      }
    box(flag, x + 0.15, 0.484, z, 0.076, 0.309, 0.376)
    ring(gold, x + 0.261, 0.253, z, 0.053, 0.104, 0.034, 6)
  }

  switch (form) {
    case 'house':
      room(-0.234, 0, -0.059, 1.28, 1.45, 1.105 + v * 0.05, 0.595)
      room(0.674, 0, 0.187, 0.665, 0.92, 0.734, 0.416)
      if (snow) chimney(-0.695, -0.48, 2.13)
      else tree(0.714, -0.674, 1.61)
      lamp(-0.78, 0.878, 0.849)
      break
    case 'hall':
      room(0, 0.185, -0.128, 1.975, 1.56, 1.396, 0.703)
      box(base, 0, 0.12, -0.043, 2.318, 0.24, 1.935)
      for (const s of sides) {
        box(post, s * 0.79, 0.884, 0.868, 0.117, 1.306, 0.116)
        lamp(s * 0.486, 1.188, 0.923)
      }
      box(roofColor, 0, 1.414, 0.868, 1.987, 0.112, 0.646, 0.174)
      box(trim, 0, 1.348, 1.17, 1.991, 0.077, 0.066)
      box(trim, 0, 0.075, 1.002, 1.22, 0.15, 0.365)
      if (dune) for (const s of sides) cap(s * 0.775, 1.676, -0.118, 0.227)
      break
    case 'tower':
      if (snow) {
        box(base, 0, 0.158, 0, 1.86, 0.316, 1.79)
        corners((a, b) => {
          beam(post, [a * 0.807, 0.191, b * 0.76], [a * 0.419, 3.2, b * 0.398], 0.171)
          beam(trim, [a * 0.763, 0.335, b * 0.691], [-a * 0.457, 2.617, b * 0.46], 0.104)
        })
        for (let i = 0; i < 4; i++)
          box(dark, 0, 0.405 + i * 0.732, 0, 1.79 - i * 0.181, 0.125, 1.71 - i * 0.18)
        room(0, 2.655, 0, 1.033, 1, 0.863, 0.482, true)
        wheel(0, 3.1, 0.606, 0.406, flag)
        box(dark, 0.42, 1.68, 0.73, 0.038, 2.9, 0.038)
        crate(0.422, 1.1, 0.75, 0.386)
      } else if (dune) {
        box(base, 0, 0.122, 0, 1.848, 0.244, 1.813)
        room(0, 0.2, 0, 1.438, 1.372, 1.609, 0.339)
        room(0, 1.974, 0, 0.958, 0.913, 1.183, 0.535, true)
        for (const s of sides) lamp(s * 0.368, 2.827, 0.508)
      } else {
        room(0, 0, 0, 1.63, 1.56, 1.01, 0.522)
        box(post, 0, 1.312, 0, 1.242, 0.212, 1.228)
        room(0, 1.406, 0, 1.277, 1.224, 0.82, 0.51)
        box(post, 0, 2.49, 0, 0.94, 0.239, 0.939)
        room(0, 2.597, 0, 0.903, 0.897, 0.741, 0.542, true)
        for (const s of sides) {
          lamp(0.706 * s, 2.059, 0.658)
          box(dark, 0.706 * s, 2.295, 0.658, 0.034, 0.259, 0.034)
        }
        // The bell is visible through the open top storey from all four sides.
        ring(dark, 0, 3.053, 0, 0.041, 0.308)
        ring(trim, 0, 2.913, 0, 0.172, 0.209, 0.087)
        ring(gold, 0, 2.896, 0, 0.2, 0.048, 0.179)
        orb(dark, 0, 2.878, 0, 0.084)
        for (const s of sides) {
          box(post, 0, 2.946, s * 0.451, 0.905, 0.058, 0.061)
          box(post, s * 0.45, 2.946, 0, 0.064, 0.058, 0.916)
          for (let k = -2; k <= 2; k++) {
            box(trim, k * 0.141, 2.824, s * 0.451, 0.035, 0.236, 0.035)
            box(trim, s * 0.45, 2.824, k * 0.141, 0.034, 0.236, 0.034)
          }
        }
        ring(gold, 0, 3.827, 0, 0.096, 0.561, 0, 7)
      }
      break
    case 'gate':
      for (const s of sides) {
        const x = s * 0.796
        box(base, x, 0.197, 0, 0.718, 0.393, 1.257)
        box(wall, x, 0.975, 0, 0.607, 1.36, 1.127)
        for (const a of sides) box(post, x + a * 0.211, 0.951, 0.552, 0.105, 1.461, 0.127)
        box(flag, x, 1.1, 0.636, 0.213, 0.662, 0.06)
        if (!sky && !river) cap(x, 1.805, 0, 0.39)
      }
      box(dark, 0, 1.601, 0, 2.29, 0.262, 1.146)
      box(trim, 0, 1.698, 0, 2.366, 0.089, 1.293)
      if (river || sky) room(0, 1.691, 0, 1.862, 1, 0.579, 0.536, true)
      else roof(0, 1.74, 0, 1.094, 1.482, 0.454)
      box(flag, 0, 1.579, 0.619, 0.684, 0.203, 0.064)
      orb(gold, 0, 1.576, 0.657, 0.147)
      break
    case 'shop':
      room(0, 0, -0.46, 1.63, 0.954, 1.28, 0.403)
      awning(1.157, 0.479, 1.936, 1.186)
      box(post, 0, 0.307, 0.673, 1.666, 0.61, 0.511)
      for (let i = -2; i <= 2; i++) box(i % 2 ? wall : trim, i * 0.313, 0.327, 0.937, 0.26, 0.432, 0.042)
      box(flag, 0, 0.527, 0.964, 1.631, 0.069, 0.043)
      box(trim, 0, 0.626, 0.644, 1.822, 0.104, 0.605)
      for (let i = -2; i <= 2; i++) {
        const x = i * 0.318
        ring(dark, x, 0.675, 0.628, 0.101, 0.09, 0.15, 8)
        orb([flag, leaf, light][(i + 2) % 3], x, 0.788, 0.628, 0.272, 0.203, 0.269)
      }
      pennant(0.899, 0.32, -0.713, 1.639)
      break
    case 'mill':
      if (dune) {
        room(0, 0, -0.704, 1.629, 0.523, 1.452, 0.438, true)
        stepped(-0.22, 0.319, 0.714)
        ring(base, -0.22, 0.26, 0.319, 0.417, 0.354)
        ring(dark, -0.22, 0.608, 0.319, 0.084, 0.336)
        beam(post, [-0.223, 0.853, 0.319], [0.683, 0.697, 0.628], 0.109)
        animal(0.57, 0.618)
      } else {
        room(-0.256, 0, -0.258, 1.393, 1.253, 1.523, 0.664)
        if (river) box(water, 0.287, 0.047, 0.737, 1.673, 0.088, 0.92)
        else {
          box(base, 0.283, 0.01, 0.73, 1.683, 0.02, 0.916)
          for (const z of [0.435, 1.132]) box(trim, 0.283, 0.049, z, 1.684, 0.061, 0.068)
        }
        // Shaft seats in the wall, the paddles just dip into the channel.
        box(dark, 0.261, 0.906, 0.574, 0.201, 0.201, 0.629)
        box(trim, 0.261, 0.906, 0.614, 0.248, 0.248, 0.106)
        rotor([0.261, 0.906, 0.881], [0, 0, 1], snow ? -12 : sky ? 9 : -6, () => {
          wheel(0.261, 0.906, 0.881, 0.794, sky ? gold : post)
          for (let i = 0; i < 12; i++) {
            const a = (i * PI) / 6
            const at = (radius, z) => [0.261 + radius * cos(a), 0.906 + radius * sin(a), z]
            if (river) {
              box(roofColor, ...at(0.803, 0.881), 0.112, 0.225, 0.342, 0, 0, a)
              box(trim, ...at(0.826, 1.056), 0.071, 0.204, 0.027, 0, 0, a)
              box(dark, ...at(0.676, 0.881), 0.148, 0.047, 0.155, 0, 0, a)
            } else if (snow) {
              // Alternating chisel edges on the mill's circular saw.
              box(base, ...at(0.791, 0.949), 0.12, 0.162, 0.042, 0, 0, a + 0.364)
              box(ivory, ...at(0.803, 0.972), 0.056, 0.153, 0.018, 0, 0, a + 0.364)
            } else {
              orb(i % 2 ? flag : gold, ...at(0.791, 0.97), 0.129)
              beam(trim, at(0.312, 0.881), at(0.787, 0.905), 0.038)
            }
          }
          if (sky) orb(flag, 0.261, 0.906, 1.077, 0.332)
        })
        if (snow) {
          box(post, -0.866, 0.064, 0.699, 0.715, 0.128, 0.389)
          for (let i = 0; i < 3; i++) box(trim, -0.886, 0.181 + i * 0.133, 0.711, 0.739, 0.12, 0.361)
        }
      }
      break
    case 'farm':
      box(base, 0, 0.055, 0, 2.323, 0.11, 2.227)
      box(river ? water : dark, 0, 0.125, 0, 2.205, 0.068, 2.114)
      for (let i = -2; i <= 2; i++) {
        box(post, i * 0.402, 0.182, 0, 0.289, 0.086, 1.939)
        for (let j = -2; j <= 2; j++) {
          const x = i * 0.403,
            z = j * 0.372
          if (river) {
            ring(leaf, x, 0.201, z, 0.034, 0.316, 0.123, 5)
            orb(gold, x + 0.05, 0.548, z, 0.165, 0.224, 0.156)
          } else orb((i + j) % 2 ? leaf : sky ? flag : 0x9ab658, x, 0.31, z, 0.318, 0.314, 0.318)
        }
      }
      if (dune) {
        tree(-0.6, -0.59, 2)
        tree(0.675, 0.353, 1.621)
      } else if (snow) {
        for (let j = -1; j <= 1; j++) {
          for (const s of sides)
            beam(edgePaint, [s * 1.027, 0.157, j * 0.91], [0, 1.617, j * 0.91], 0.08)
        }
        box(frost, 0, 1.557, 0, 0.27, 0.128, 2.082)
      } else {
        tree(-0.611, -0.669, 1.627)
        pennant(0.838, 0.158, 0.869, 1.067)
      }
      break
    case 'yard':
      room(0, 0, -0.542, 1.847, 0.876, 1.231, 0.532, true)
      box(base, 0, 0.038, 0.526, 2.333, 0.076, 1.171)
      if (snow) {
        box(water, 0, 0.097, 0.523, 1.987, 0.136, 0.937)
        for (let i = -3; i <= 3; i++) {
          box(post, i * 0.281, 0.211, 0.479, 0.061, 0.106, 0.949)
          orb(i % 2 ? base : roofColor, i * 0.27, 0.286, 0.57 + 0.287 * sin(i * 3), 0.239)
        }
      } else
        for (const s of sides) {
          box(post, s * 0.737, 0.652, 0.516, 0.088, 1.262, 0.086)
          box(trim, 0, s < 0 ? 0.227 : 1.175, 0.516, 1.54, 0.088, 0.099)
          for (let i = 0; i < 5; i++)
            box(i % 2 ? ivory : flag, s * (i * 0.122 + 0.061), 0.727, 0.517, 0.124, 0.856, 0.073)
          box(gold, s * 0.361, 0.707, 0.566, 0.215, 0.215, 0.024, 0, 0, PI / 4)
        }
      crate(-0.974, 0.06, 0.884, 0.37)
      break
    case 'shrine':
      stepped(0, 0, 1.198, 3)
      room(0, 0.36, -0.118, 1.271, 1.287, 1.197, 0.795)
      if (sky || river) roof(0, 2.051, -0.118, 1.04, 1.165, 0.442)
      for (const s of sides) {
        ring(post, s * 0.784, 0.165, 0.615, 0.087, 0.979)
        lamp(s * 0.784, 1.155, 0.615)
        ring(trim, s * 0.784, 1.292, 0.615, 0.177, 0.178, 0, 6)
      }
      if (dune)
        for (let i = -3; i <= 3; i++)
          orb(gold, 0.245 * sin(i * 0.475), 2.732 - 0.205 * cos(i * 0.475), -0.121, 0.108)
      break
    case 'well':
      stepped(0, 0.083, 1.04)
      ring(base, 0, 0.26, 0.083, 0.675, 0.437, 0.694, 12)
      ring(trim, 0, 0.69, 0.083, 0.757, 0.099, 0.757, 12)
      for (let i = 0; i < 12; i++) {
        const a = (i * turn) / 12
        box(base, 0.66 * sin(a), 0.797, 0.083 + 0.66 * cos(a), 0.305, 0.062, 0.138, 0, a)
      }
      ring(water, 0, 0.783, 0.083, 0.586, 0.013, 0.586, 12)
      for (const i of sides) box(post, i * 0.72, 1.012, 0.061, 0.131, 1.627, 0.151)
      box(roofColor, 0, 1.621, 0.062, 1.889, 0.146, 0.19)
      for (let i = -3; i <= 3; i++) box(trim, i * 0.043, 1.618, 0.066, 0.034, 0.213, 0.227)
      box(dark, 0, 1.369, 0.157, 0.037, 0.603, 0.045)
      ring(flag, 0, 0.931, 0.152, 0.159, 0.218, 0.19, 8)
      if (sky) orb(0xc6ffed, 0, 1.232, 0.223, 0.254)
      if (!dune) roof(0, 1.864, 0.044, 1.831, 1.365, 0.444, true)
      else {
        tree(-0.643, -0.702, 1.963)
        pennant(0.697, 1.653, 0.057, 0.488)
      }
      break
    case 'store':
      box(base, 0, 0.157, 0, 2.066, 0.314, 2.021)
      for (const s of sides) {
        const x = s * 0.458
        ring(wall, x, 0.314, -0.261, 0.44, 0.941, 0.436, 10)
        for (const y of [0.387, 0.812, 1.214]) ring(post, x, y, -0.261, 0.456, 0.078, 0.456, 10)
        cap(x, 1.29, -0.261, 0.529)
        box(flag, x, 0.913, 0.19, 0.146, 0.23, 0.043)
        crate(x, 0.308, 0.598)
      }
      crate(0.454, 0.686, 0.597)
      break
    case 'kiln':
      chimney(-0.645, -0.576, 2.45)
      ring(base, 0.111, 0, 0.04, 1, 0.223, 0.963, 12)
      ring(post, 0.111, 0.22, 0.04, 0.928, 0.79, 0.769, 12)
      ring(trim, 0.111, 0.984, 0.04, 0.796, 0.096, 0.798, 12)
      ring(wall, 0.111, 1.071, 0.04, 0.779, 0.664, 0.344, 12)
      ring(roofColor, 0.111, 1.719, 0.04, 0.38, 0.162, 0.408, 12)
      ring(dark, 0.111, 1.876, 0.04, 0.309, 0.018, 0.309, 12)
      box(dark, 0.111, 0.554, 0.892, 0.635, 0.615, 0.135)
      box(0xf74623, 0.111, 0.49, 0.961, 0.534, 0.482, 0.029)
      for (let i = -1; i <= 1; i++)
        opening(ring, light, 0.11 + i * 0.143, 0.249, 1, 0.086, 0.33 - 0.125 * Math.abs(i), 0, 6)
      for (const s of sides) {
        ring(flag, s * 0.787, 0.068, 0.754, 0.144, 0.286, 0.217, 8)
        ring(roofColor, s * 0.787, 0.349, 0.754, 0.212, 0.133, 0.124, 8)
      }
      if (sky) cap(0.111, 1.898, 0.04, 0.563, gold)
      break
    case 'garden':
      pool()
      for (const [x, z, h] of [
        [-0.49, -0.475, 1.861],
        [0.636, -0.457, 1.33],
        [-0.59, 0.56, 0.957],
      ]) {
        orb(leaf, x, 0.291, z, 0.912, 0.403, 0.906)
        tree(x, z, h)
      }
      for (let i = 0; i < 5; i++)
        orb(base, 0.41 + 0.122 * sin(i * 1.5), 0.279, 0.948 - 0.269 * i, 0.304, 0.126, 0.292)
      if (sky) {
        orb(ivory, 0.639, 0.59, 0.687, 0.472, 0.237, 0.235)
        beam(ivory, [0.813, 0.568, 0.696], [0.836, 1.07, 0.703], 0.073)
        orb(flag, 0.836, 1.09, 0.696, 0.134)
        box(gold, 0.978, 1.057, 0.696, 0.249, 0.043, 0.036)
        for (const s of sides) box(dark, 0.663, 0.441, 0.687 + s * 0.066, 0.026, 0.261, 0.028)
      }
      break
    case 'observatory':
      stepped(0, 0, 1.19, 3)
      for (let i = 0; i < 32; i++) {
        const a = (i * turn) / 32
        box(
          i % 4 ? ivory : gold,
          0.864 * sin(a),
          1.517,
          0.864 * cos(a),
          0.027,
          0.02,
          i % 4 ? 0.059 : 0.117,
          0,
          a,
        )
      }
      ring(post, 0, 0.39, 0, 0.709, 0.869, 0.558, 8)
      box(wall, 0, 0.752, 0.598, 0.503, 0.756, 0.233)
      doorway(0, 0.388, 0.726, dune || sky ? 0.459 : 0.622, 0.409)
      for (let j = 0; j < 3; j++)
        box(base, 0, 0.0675 + j * 0.065, 1.123 - 0.125 * j, 0.683 - 0.053 * j, 0.135 + j * 0.13, 0.214)
      for (let j = 1; j < 8; j++) {
        const a = (j * turn) / 8
        const at = (r, y) => [sin(a) * r, y, cos(a) * r]
        box(dark, ...at(0.641, 0.86), 0.238, 0.361, 0.108, 0, a)
        opening(box, river ? light : flag, ...at(0.698, 0.857), 0.161, 0.271, 0.024, 0, a)
        box(trim, ...at(0.711, 0.857), 0.021, 0.272, 0.022, 0, a)
        box(trim, ...at(0.683, 0.66), 0.289, 0.054, 0.114, 0, a)
      }
      ring(roofColor, 0, 1.24, 0, 0.823, 0.211, 0.916, 8)
      ring(gold, 0, 1.442, 0, 0.921, 0.076, 0.936, 8)
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) * turn) / 8,
          p = (r, y) => [r * sin(a), y, r * cos(a)]
        beam(trim, p(0.643, 0.397), p(0.516, 1.234), 0.063)
        orb(gold, ...p(0.601, 0.859), 0.083)
        box(flag, ...p(0.826, 1.389), 0.182, 0.08, 0.075, 0, a)
      }
      ring(dark, 0, 1.509, 0, 0.373, 0.094, 0.341, 12)
      if (snow || river) {
        // Altazimuth mount. The eyepiece clears the graduated circle over a
        // full revolution. A polished lens sits inside the objective hood.
        ring(trim, 0, 1.591, 0, 0.266, 0.093, 0.237, 12)
        rotor([0, 1.683, 0], [0, 1, 0], snow ? 3 : -3, () => {
          ring(post, 0, 1.678, 0, 0.223, 0.159, 0.172, 12)
          const at = (u, v = 0, q = 0) => [
            u * 0.842 + v * 0.538,
            2.103 + 0.393 * u + q,
            -u * 0.538 + v * 0.842,
          ]
          for (const side of sides) {
            beam(gold, at(0, 0.116 * side, -0.303), at(0, 0.184 * side), 0.067)
            orb(roofColor, ...at(0, 0.201 * side), 0.146)
          }
          beam(dark, at(0, -0.177), at(0, 0.177), 0.083)
          beam(trim, at(-0.712), at(0.486), 0.214)
          beam(roofColor, at(-0.867), at(-0.613), 0.138)
          beam(dark, at(-0.904), at(-0.855), 0.177)
          beam(flag, at(0.208), at(0.751), 0.323)
          for (const i of [-0.535, -0.417, 0.092, 0.264, 0.701]) {
            beam(gold, at(i), at(i + 0.054), i > 0.1 ? 0.348 : 0.234)
          }
          beam(dark, at(0.742), at(0.841), 0.365)
          beam(snow ? 0x73c9ed : 0x54b3ac, at(0.831), at(0.86), 0.283)
          orb(ivory, ...at(0.865, -0.06, 0.073), 0.058)
          // Secondary finder scope.
          for (const u of [-0.226, 0.066]) beam(post, at(u, 0, 0.1), at(u, 0, 0.229), 0.045)
          beam(base, at(-0.318, 0, 0.215), at(0.147, 0, 0.215), 0.088)
        })
      } else {
        // The three polar rings share bearings but run at distinct rates.
        ring(trim, 0, 1.602, 0, 0.049, 1.766, 0.049, 8)
        const y = 2.483
        for (let j = 0; j < 3; j++) {
          const tilt = (j * PI) / 3,
            r = 0.516 + j * 0.155
          const pt = (a) => [r * cos(a) * cos(tilt), y + r * sin(a), r * cos(a) * sin(tilt)]
          rotor([0, y, 0], [0, 1, 0], [9, -6, 3][j], () => {
            for (let i = 0; i < 24; i++) {
              const a = (i * turn) / 24
              beam(j === 1 ? flag : gold, pt(a), pt(a + turn / 24), 0.047)
              if (i % 3 === 0) orb(i % 6 ? ivory : trim, ...pt(a), 0.083)
            }
            orb(j === 2 ? flag : gold, ...pt(PI / 6), 0.143)
          })
        }
        orb(sky ? 0x51f5e2 : flag, 0, y, 0, 0.501)
        orb(gold, 0, 3.387, 0, 0.134)
      }
      break
    case 'stable':
      room(0, 0, -0.527, 1.85, 0.934, 1.137, 0.57, true)
      box(base, 0, 0.039, 0.462, 2.181, 0.077, 1.187)
      for (let i = -3; i <= 3; i++) box(trim, i * 0.269, 0.085, 0.796, 0.196, 0.022, 0.045)
      fence(1.007)
      for (const s of sides) {
        for (const y of [0.267, 0.471]) box(post, 1.044 * s, y, 0.519, 0.093, 0.083, 0.949)
        animal(s * 0.487, 0.461)
        for (const i of [0, 1]) {
          const x = s * (0.451 + 0.246 * i)
          orb(gold, x, 0.239, -0.629, 0.382, 0.274, 0.447)
          box(trim, x, 0.229, -0.629, 0.25, 0.129, 0.403)
        }
        box(post, s * 0.944, 0.363, -0.565, 0.071, 0.06, 0.962)
        box(trim, s * 0.944, 0.634, -0.565, 0.087, 0.069, 0.962)
      }
      break
    case 'pavilion':
      box(base, 0, 0.119, 0, 2.047, 0.237, 2.048)
      room(0, 0.202, 0, 1.486, 1.46, 1.296, 0.771, true)
      for (const s of sides) {
        box(post, s * 0.72, 0.676, 0, 0.105, 0.074, 1.475)
        for (let i = -2; i <= 2; i++) box(trim, s * 0.722, 0.486, i * 0.221, 0.043, 0.291, 0.043)
        lamp(s * 0.735, 1.127, 0.883)
      }
      ring(dark, 0, 0.304, 0, 0.14, 0.377)
      ring(trim, 0, 0.675, 0, 0.403, 0.09)
      break
    case 'dock':
      if (!snow) box(water, 0, 0.034, 0.239, 2.384, 0.067, 1.901)
      for (const z of [-0.93, 0.121]) box(dark, 0, 0.137, z, 2.196, 0.106, 0.108)
      for (let i = -5; i <= 5; i++) {
        box(i % 2 ? post : trim, i * 0.201, 0.235, -0.464, 0.19, 0.124, 1.218)
        if (i > -5 && i < 5)
          for (const z of [-0.93, 0.078]) ring(dark, i * 0.201, 0.294, z, 0.019, 0.01, 0.019, 5)
      }
      for (const s of sides)
        for (const a of [-0.933, 0.122]) ring(dark, s * 0.956, 0, a, 0.079, 0.501, 0.079, 7)
      if (snow) {
        corners((s, t) =>
          beam(post, [s * 0.835, 0.211, -0.601 + t * 0.318], [s * 0.799, 2.058, 0.049], 0.129),
        )
        box(dark, 0, 2.076, 0.062, 2.153, 0.125, 0.196)
        roof(0, 2.167, 0, 2.04, 0.765, 0.357, true)
        box(base, 0, 1.731, 0.038, 0.117, 0.649, 0.122)
        box(flag, 0, 0.944, 0.071, 1.01, 0.972, 0.738)
        box(dark, 0, 1.132, 0.065, 1.025, 0.398, 0.765)
        box(frost, 0, 1.463, 0.067, 1.134, 0.106, 0.882)
        for (const side of sides) {
          for (const i of [-1, 0, 1]) {
            opening(box, 0x51819a, i * 0.322, 1.13, 0.065 + side * 0.387, 0.262, 0.296, 0.021)
          }
          opening(box, 0x51819a, side * 0.52, 1.13, 0.065, 0.02, 0.3, 0.607)
          box(trim, side * 0.52, 1.13, 0.065, 0.025, 0.31, 0.035)
          for (const i of sides) orb(light, side * 0.39, 0.621, 0.07 + i * 0.37, 0.082)
          beam(trim, [0, 1.861, 0.067], [side * 0.433, 1.48, 0.067], 0.078)
        }
        box(roofColor, 0, 0.575, 0.071, 1.034, 0.063, 0.756)
        for (const side of sides) {
          box(dark, side * 0.244, 0.78, 0.447, 0.028, 0.279, 0.028)
          box(post, side * 0.119, 0.776, 0.451, 0.197, 0.066, 0.033)
          beam(trim, [side * 0.84, 0.276, -0.901], [side * 0.835, 1.145, -0.319], 0.057)
          box(roofColor, side * 0.92, 0.623, -0.577, 0.068, 0.058, 1.163)
          box(dark, side * 0.92, 0.428, -0.105, 0.074, 0.437, 0.093)
        }
        box(dark, 0, 0.787, 0.457, 0.028, 0.285, 0.031)
        for (let i = 0; i < 3; i++)
          box(base, 0, 0.086 + i * 0.089, 0.877 - i * 0.162, 0.823, 0.173, 0.264)
      } else {
        room(-0.33, 0.26, -0.562, 1.108, 0.623, 0.946, 0.397, true)
        crate(0.689, 0.294, -0.519)
        if (!dune) {
          box(dark, 0, 0.112, 0.724, 1.474, 0.151, 0.454)
          box(post, 0, 0.264, 0.724, 1.726, 0.203, 0.557)
          for (const s of sides) {
            beam(dark, [s * 0.52, 0.147, 0.724], [s * 1.002, 0.381, 0.724], 0.184, 0.447)
            for (let i = 0; i < 3; i++)
              box(trim, s * 0.69, 0.382, 0.724 + i * 0.085 - 0.09, 0.269, 0.055, 0.054)
            for (const t of sides)
              box(dark, -0.17 + s * 0.371, 0.531, 0.724 + t * 0.244, 0.051, 0.312, 0.045)
            if (sky) {
              beam(gold, [s * 0.422, 0.273, 0.93], [s * 0.936, 0.464, 1.169], 0.081)
              orb(flag, s * 0.936, 0.464, 1.169, 0.149)
            }
          }
          for (const s of sides) {
            box(trim, 0, 0.381, 0.727 + s * 0.249, 1.854, 0.144, 0.093)
            box(post, s * 0.866, 0.357, 0.724, 0.476, 0.159, 0.553, 0, 0, s * 0.458)
          }
          for (let i = -2; i <= 2; i++)
            box(
              roofColor,
              -0.171,
              0.516 + 0.213 * cos(i * 0.619),
              0.726 + 0.277 * sin(i * 0.619),
              0.874,
              0.083,
              0.225,
              i * 0.619,
            )
          if (sky) pennant(0.461, 0.358, 0.735, 1.432)
        } else {
          for (const s of sides) ring(ivory, s * 0.606, 0.068, 0.741, 0.458, 0.464, 0, 7)
          pennant(0.776, 0.254, -0.066, 1.331)
        }
      }
      break
    case 'forge':
      room(-0.314, 0, -0.556, 1.248, 0.896, 1.221, 0.459, true)
      chimney(0.724, -0.576, 2.321)
      box(base, 0.524, 0.4155, 0.026, 1.026, 0.831, 0.961)
      box(dark, 0.508, 0.46, 0.518, 0.645, 0.525, 0.044)
      opening(box, 0xf44b21, 0.503, 0.4, 0.549, 0.496, 0.395, 0.043)
      ring(post, -0.57, 0, 0.611, 0.226, 0.427)
      box(dark, -0.578, 0.556, 0.603, 0.351, 0.263, 0.253)
      box(base, -0.558, 0.683, 0.614, 0.717, 0.12, 0.324)
      for (let i = 0; i < 3; i++) {
        const x = 0.254 + i * 0.332
        box(dark, x, 0.714, 0.862, 0.067, 1.228, 0.079)
        box(snow ? frost : gold, x, 1.014, 0.862, 0.165, 0.603, 0.151)
        box(flag, x, 0.686, 0.862, 0.293, 0.069, 0.092)
      }
      break
    case 'tent': {
      // Keep the entry clear. A sewn waist band follows the twelve canvas
      // panels while the poles bracket the door instead of crossing it.
      const ribs = 12,
        radius = 1.024
      const to = (i, r, y) => [sin((turn * i) / ribs) * r, y, cos((turn * i) / ribs) * r]
      ring(post, 0, 0, 0, radius, 0.114, radius, ribs)
      ring(wall, 0, 0.097, 0, 1, 0.827, 0.907, ribs)
      ring(trim, 0, 0.158, 0, 1.006, 0.048, 0.996, ribs)
      ring(roofColor, 0, 0.841, 0, 0.94, 0.077, 0.934, ribs)
      const apex = sky ? 2.22 : river ? 1.789 : snow ? 1.666 : 2.012
      for (let i = 0; i < ribs; i++) {
        const tint = i % 2 ? flag : snow ? frost : ivory
        const base = to(i, 1.141, 0.913),
          next = to(i + 1, 1.141, 0.913)
        const knee = to(i, 0.642, 0.913 + (apex - 0.913) * 0.328)
        const far = to(i + 1, 0.642, 0.913 + (apex - 0.913) * 0.328)
        quad(tint, base, next, far, knee)
        tri(tint, knee, far, [0, apex, 0])
        beam(trim, base, knee, 0.023)
        beam(trim, knee, [0, apex, 0], 0.021)
        beam(post, base, next, 0.052)
        if (i !== 0) {
          const mid = to(i, 1.037, 0.072)
          beam(trim, mid, base, 0.046)
          if (i % 3 === 0) {
            beam(roofColor, base, to(i, 1.232, 0.02), 0.021)
            ring(post, (mid[0] / 1.037) * 1.232, 0, (mid[2] / 1.037) * 1.232, 0.04, 0.142, 0.04, 6)
          }
        }
        if (i === 2 || i === 5 || i === 8 || i === 9) {
          const [x, y, z] = to(i + 0.5, 0.947, 0.533),
            angle = (turn * (i + 0.5)) / ribs
          box(post, x, y, z, 0.334, 0.303, 0.066, 0, angle)
          opening(
            box,
            snow ? light : roofColor,
            x + sin(angle) * 0.032,
            y,
            z + cos(angle) * 0.032,
            0.261,
            0.244,
            0.034,
            0,
            angle,
          )
          box(trim, x + sin(angle) * 0.055, y, z + cos(angle) * 0.055, 0.025, 0.249, 0.023, 0, angle)
        }
      }
      ring(gold, 0, apex - 0.078, 0, 0.153, 0.094, 0.106, 8)
      pennant(0, apex, 0, 0.629)
      box(flag, 0, 0.069, 1.06, 0.74, 0.138, 0.422)
      for (const z of [1.152, 1.218]) box(trim, 0, 0.139, z, 0.684, 0.014, 0.027)
      if (river) {
        // A tiny proscenium with draped curtains and a pair of stage lights.
        box(dark, 0, 0.506, 0.979, 0.786, 0.726, 0.078)
        box(trim, 0, 0.853, 1.045, 0.926, 0.079, 0.08)
        for (const side of sides) {
          beam(flag, [side * 0.338, 0.836, 1.071], [side * 0.269, 0.426, 1.098], 0.164, 0.088)
          beam(flag, [side * 0.269, 0.449, 1.098], [side * 0.356, 0.15, 1.081], 0.154, 0.086)
          box(gold, side * 0.27, 0.441, 1.11, 0.19, 0.051, 0.085)
          lamp(side * 0.49, 0.655, 0.984)
        }
        for (let i = -2; i <= 2; i++) orb(flag, i * 0.171, 0.773, 1.088, 0.252, 0.181, 0.109)
      } else {
        box(dark, 0, 0.471, 0.978, 0.561, 0.69, 0.098)
        doorway(0, 0.133, 1.023, 0.571, 0.538)
        for (const side of sides) {
          box(post, side * 0.37, 0.472, 1.037, 0.055, 0.944, 0.058)
          beam(post, [side * 0.37, 0.904, 1.036], [side * 0.258, 1.012, 0.941], 0.052)
          if (sky) lamp(side * 0.734, 0.664, 0.734)
        }
        box(snow ? frost : flag, 0, 0.921, 1.054, 0.873, 0.077, 0.371, 0.124)
        if (snow) {
          crate(0.699, 0.0045, 0.853, 0.317)
          for (let i = 0; i < 2; i++) {
            const x = -0.84 + 0.141 * i
            box(dark, x, 0.03, 0.94, 0.098, 0.06, 0.113)
            beam(roofColor, [x, 0.04, 0.94], [x + 0.111, 1.057, 0.663], 0.073)
            beam(ivory, [x + 0.073, 0.731, 0.744], [x + 0.134, 0.846, 0.697], 0.081)
          }
        } else if (dune)
          for (const side of sides) {
            ring(trim, side * 0.665, 0, 0.86, 0.119, 0.247, 0.176, 8)
            ring(roofColor, side * 0.665, 0.228, 0.86, 0.181, 0.128, 0.079, 8)
            ring(gold, side * 0.665, 0.34, 0.86, 0.093, 0.044, 0.106, 8)
          }
      }
      break
    }
    case 'beacon':
      stepped(0, 0, 0.872)
      for (let i = 0; i < 5; i++) {
        const r = 0.638 - 0.053 * i
        ring(i % 2 ? flag : snow ? ivory : wall, 0, 0.26 + 0.444 * i, 0, r, 0.444, r - 0.053, 8)
        box(dark, 0, 0.415 + i * 0.445, r - 0.023, 0.131, 0.219, 0.056)
      }
      ring(dark, 0, 2.446, 0, 0.657, 0.189, 0.717, 8)
      for (let i = 0; i < 12; i++) {
        const a = (i * turn) / 12,
          b = a + turn / 12
        const point = (k) => [sin(k) * 0.678, 2.856, cos(k) * 0.678]
        beam(trim, point(a), point(b), 0.04)
        ring(post, sin(a) * 0.678, 2.614, cos(a) * 0.678, 0.02, 0.246, 0.02, 5)
      }
      // Rotating drum lens with two open faces and brass shutters.
      opening(ring, light, 0, 2.657, 0, 0.281, 0.647, 0.28, 12)
      for (const y of [2.615, 3.284]) ring(trim, 0, y, 0, 0.434, 0.061, 0.437, 12)
      rotor([0, 2.988, 0], [0, 1, 0], sky ? 6 : 3, () => {
        for (const side of sides) {
          for (let i = -1; i <= 1; i++) {
            const a = 0.406 * i
            box(
              i === 0 ? flag : roofColor,
              side * 0.345 * cos(a),
              2.982,
              -side * 0.345 * sin(a),
              0.064,
              0.621,
              0.151,
              0,
              a,
            )
          }
          box(gold, side * 0.383, 2.982, 0, 0.026, 0.583, 0.054)
          for (let i = 0; i < 6; i++) box(ivory, 0, 2.724 + i * 0.102, side * 0.296, 0.317, 0.039, 0.078)
          for (const k of sides) box(trim, side * 0.151, 2.982, k * 0.312, 0.032, 0.619, 0.06)
        }
      })
      corners((s, t) => box(post, s * 0.354, 2.987, t * 0.354, 0.063, 0.722, 0.061))
      cap(0, 3.331, 0, 0.657)
      break
    case 'bath':
      pool()
      if (dune) {
        stepped(0, 0, 0.699, 3)
        ring(trim, 0, 0.384, 0, 0.274, 0.919, 0.124)
        ring(roofColor, 0, 1.294, 0, 0.221, 0.209, 0.58)
        ring(water, 0, 1.503, 0, 0.556, 0.045)
        ring(water, 0, 1.519, 0, 0.117, 0.392, 0)
        for (const s of sides) beam(water, [s * 0.492, 1.461, 0], [s * 0.647, 0.211, 0], 0.05)
      } else {
        tree(-0.58, -0.619, 1.799)
        for (let i = 0; i < 6; i++)
          orb(base, -0.814 + i * 0.305, 0.39, -0.782 + 0.11 * sin(i * 2), 0.405, 0.381, 0.437)
        if (river)
          for (let i = 0; i < 5; i++)
            orb(
              i % 2 ? flag : gold,
              -0.674 + i * 0.311,
              0.275,
              0.16 + 0.49 * cos(i * 4),
              0.297,
              0.101,
              0.128,
            )
        if (snow)
          for (let i = 0; i < 4; i++)
            orb(frost, 0.37 + 0.133 * cos(i * 4), 0.585 + i * 0.245, -0.13, 0.28 - i * 0.023)
        if (sky)
          for (const s of sides) {
            box(frost, s * 0.531, 0.935, 0.161, 0.104, 1.278, 0.081, 0, 0, -s * 0.189)
            box(gold, s * 0.615, 1.44, 0.163, 0.381, 0.079, 0.069)
            box(dark, s * 0.658, 1.581, 0.159, 0.074, 0.317, 0.061)
          }
      }
      break
    case 'arena':
      stepped(0, 0, 1.223, 2)
      ring(snow ? water : wall, 0, 0.256, 0, 0.954, 0.031, 0.951, 12)
      ring(flag, 0, 0.284, 0, 0.361, 0.028, 0.361, 8)
      ring(roofColor, 0, 0.31, 0, 0.264, 0.019, 0.264, 8)
      for (let i = 0; i < 8; i++) {
        const a = (turn * i) / 8
        box(
          snow ? frost : trim,
          sin(a) * 0.663,
          0.293,
          cos(a) * 0.663,
          0.119,
          0.024,
          0.113,
          0,
          a + PI / 4,
        )
      }
      for (const s of sides) {
        for (let i = 0; i < 3; i++)
          box(post, s * (0.874 + i * 0.121), 0.187 + i * 0.12, 0, 0.146, 0.294, 1.151)
        pennant(s * 0.939 - 0.13, 0.234, 0.649, 1.405)
      }
      if (!snow) room(0, 0.127, -0.838, 1.24, 0.471, 0.928, 0.37, true)
      else box(post, 0, 0.257, -0.948, 1.361, 0.431, 0.173)
      break
    case 'wind':
      for (let i = 0; i < 12; i++) {
        const a = (i * turn) / 12
        if (i !== 0) box(base, 0.789 * sin(a), 0.115, 0.789 * cos(a) - 0.181, 0.385, 0.23, 0.297, 0, a)
        if (i !== 0) box(trim, 0.796 * sin(a), 0.225, 0.796 * cos(a) - 0.181, 0.392, 0.035, 0.31, 0, a)
      }
      for (let i = 0; i < 3; i++)
        box(base, 0, 0.039 + i * 0.0295, 1.075 - i * 0.099, 0.826 - i * 0.093, 0.078 + i * 0.059, 0.219)
      ring(dark, 0, 0.324, -0.181, 0.726, 0.076, 0.718, 8)
      ring(trim, 0, 1.731, -0.181, 0.458, 0.093, 0.445, 8)
      ring(post, 0, 1.814, -0.181, 0.493, 0.084, 0.503, 8)
      for (let i = 1; i < 8; i++) {
        const a = ((i + 0.5) * turn) / 8
        const at = (r, y) => [r * sin(a), y, r * cos(a) - 0.181]
        beam(i % 2 ? trim : post, at(0.65, 0.39), at(0.405, 1.779), 0.051)
        orb(gold, ...at(0.62, 0.633), 0.066)
      }
      if (snow) tree(-0.854, -0.71, 1.048)
      else if (river) {
        for (const i of sides) {
          box(base, i * 0.955, 0.057, 0.227, 0.367, 0.114, 0.963)
          box(water, i * 0.955, 0.116, 0.226, 0.291, 0.027, 0.891)
          for (const j of [-1, 1]) box(post, i * 0.955 + j * 0.155, 0.119, 0.224, 0.032, 0.079, 0.955)
          for (const j of [-1, 0, 1]) box(ivory, i * 0.947, 0.129, 0.225 + j * 0.26, 0.206, 0.013, 0.046)
        }
      } else if (dune) {
        crate(-0.916, 0.006, 0.314, 0.332)
        crate(-0.817, 0.006, 0.611, 0.254)
        for (const i of sides) ring(trim, i * 0.752, 0, -0.661, 0.084, 0.735, 0.066, 8)
      } else {
        for (const s of sides) {
          ring(trim, s * 0.852, 0, -0.443, 0.134, 0.717, 0.063, 8)
          lamp(s * 0.852, 0.821, -0.443)
        }
      }
      ring(base, 0, 0, -0.181, 0.782, 0.278, 0.74, 8)
      ring(wall, 0, 0.276, -0.181, 0.717, 1.62, 0.399, 8)
      for (let i = 0; i < 8; i++) {
        const a = (turn * i) / 8
        box(post, 0.502 * sin(a), 1.476, 0.502 * cos(a) - 0.18, 0.155, 0.277, 0.094, 0, a)
        opening(
          box,
          snow ? light : roofColor,
          0.553 * sin(a),
          1.476,
          0.553 * cos(a) - 0.18,
          0.093,
          0.201,
          0.038,
          0,
          a,
        )
      }
      box(wall, 0, 0.401, 0.656, 0.531, 0.589, 0.241)
      doorway(0, 0.191, 0.793, 0.429, 0.362)
      cap(0, 1.892, -0.181, 0.643)
      // The sails sweep in front of the entry as well as the cap.
      // Two braces carry the projecting shaft bearing.
      box(post, 0, 1.697, 0.563, 0.176, 0.18, 0.859)
      box(dark, 0, 1.697, 0.813, 0.235, 0.235, 0.169)
      for (const side of sides) {
        beam(trim, [side * 0.292, 1.417, 0.143], [0, 1.676, 0.814], 0.076)
        box(gold, side * 0.122, 1.697, 0.813, 0.027, 0.075, 0.079)
      }
      rotor([0, 1.697, 1.005], [0, 0, 1], sky ? -12 : dune ? 6 : 9, () => {
        const blades = sky ? 6 : 4
        for (let i = 0; i < blades; i++) {
          const a = (i * turn) / blades + 0.362 + 0.087 * v
          const point = (r, t = 0, z = 1.005) => [
            cos(a) * r - sin(a) * t,
            sin(a) * r + cos(a) * t + 1.697,
            z,
          ]
          const sail = i % 2 ? flag : ivory
          beam(post, point(0), point(1.158), 0.077)
          if (sky) {
            for (let j = 0; j < 4; j++)
              box(
                j === 3 ? gold : sail,
                ...point(0.526 + j * 0.167, 0.055 - j * 0.018),
                0.187,
                0.256 - j * 0.033,
                0.048,
                0,
                0,
                a + 0.23,
              )
          } else if (snow) {
            for (let j = 0; j < 6; j++)
              box(
                j === 5 ? flag : ivory,
                ...point(0.465 + j * 0.124, 0.022, 1.042),
                0.105,
                0.288,
                0.043,
                0,
                0,
                a,
              )
          } else {
            box(sail, ...point(0.789, 0.021), 0.768, 0.244, 0.054, 0, 0, a)
            for (const f of [0.485, 0.646, 0.808, 0.97, 1.136])
              box(trim, ...point(f, 0.021), 0.026, 0.264, 0.067, 0, 0, a)
            if (dune)
              for (const j of sides)
                box(roofColor, ...point(0.786, 0.021 + j * 0.111, 1.041), 0.754, 0.026, 0.023, 0, 0, a)
          }
          beam(trim, point(0.306), point(0.951, -0.111), 0.03)
          orb(gold, ...point(0.279, 0, 1.049), 0.064)
        }
        orb(gold, 0, 1.697, 1.026, 0.314)
        orb(roofColor, 0, 1.697, 1.159, 0.143)
      })
      break
    case 'archive':
      room(0, 0, -0.082, 1.851, 1.446, 1.261, 0.327)
      box(post, 0, 1.48, -0.082, 1.354, 0.205, 1.259)
      room(0, 1.572, -0.08, 1.335, 1.236, 0.982, 0.645)
      box(post, 0, 1.427, 0.746, 1.802, 0.102, 0.388)
      for (let i = -4; i <= 4; i++) box(trim, i * 0.198, 1.641, 0.894, 0.056, 0.386, 0.053)
      box(flag, 0, 1.841, 0.895, 1.779, 0.078, 0.091)
      break
    default:
      throw new Error('无法识别建筑形制')
  }
  // Vary proportions and roofline in addition to the theme's colours. Use
  // the mesh transform so exported geometry and picking stay in sync.
  const result = finish(name)
  const mesh = result.children[0]
  const high = form === 'tower' || form === 'beacon'
  mesh.scale.set([1, 0.954, 1, 0.969][v], [1, 1.074, 0.943, 1.123][v], [1, 1, 0.936, 0.923][v])
  // Keep the swept planes circular at each variation.
  if (mesh.geometry.userData.rotors?.length) {
    if (form === 'beacon' || form === 'observatory') mesh.scale.z = mesh.scale.x
    else mesh.scale.x = mesh.scale.y = [1, 0.954, 0.943, 1.023][v]
  }
  mesh.geometry.computeBoundingBox()
  const maxY = mesh.geometry.boundingBox.max.y
  mesh.scale.y = Math.min(mesh.scale.y, (high ? 4.45 : 3.55) / maxY)
  return result
}
