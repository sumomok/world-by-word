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
      if (open || h > 0.49) cap(x, y + 0.125, z, Math.min(d * 0.41, w * 0.41, h * 0.83))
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
      // Leave room for the mill wheel and the pagoda’s extra storeys.
      const density = form === 'tower' || form === 'mill' ? 1.74 : 2.65
      const tiles = Math.max(4, 2 * Math.round((i % 2 ? d : w) * density))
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
    box(
      flag,
      x,
      y + h - (open ? 0.163 : 0.185),
      z + d * 0.5 + 0.061,
      Math.min(0.48, w * 0.6),
      0.115,
      0.038,
    )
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
  // Each stall has a clear working bay. Merchandise sits beyond the eaves
  // so it is visible both at street level and from the usual aerial angle.
  function counter(x, y, z, w, d) {
    box(post, x, y + 0.229, z, w, 0.458, d)
    for (let i = -2; i <= 2; i++) {
      const a = x + i * w * 0.19
      box(i % 2 ? wall : trim, a, y + 0.258, z + d / 2, w * 0.16, 0.323, 0.045)
    }
    box(dark, x, y + 0.052, z, w + 0.055, 0.081, d + 0.043)
    box(trim, x, y + 0.494, z, w + 0.084, 0.091, d + 0.078)
    box(roofColor, x, y + 0.445, z + d / 2 + 0.024, w + 0.029, 0.069, 0.037)
    for (const s of sides) box(dark, x + s * w * 0.47, y + 0.251, z + d / 2 + 0.014, 0.051, 0.396, 0.048)
  }
  function rug(x, y, z, w, d) {
    box(flag, x, y + 0.02, z, w, 0.04, d)
    for (const s of sides) {
      box(trim, x, y + 0.042, z + s * d * 0.404, w * 0.922, 0.017, 0.047)
      for (let i = -3; i <= 3; i++)
        box(ivory, x + i * w * 0.121, y + 0.019, z + s * d * 0.512, w * 0.058, 0.028, 0.092)
    }
    for (let i = -1; i <= 1; i++) {
      const u = x + i * w * 0.286
      const r = Math.min(w * 0.166, d * 0.312)
      box(ivory, u, y + 0.043, z, r, 0.021, r, 0, PI / 4)
      box(roofColor, u, y + 0.055, z, r * 0.57, 0.017, r * 0.57, 0, PI / 4)
    }
  }
  function oilLight(x, y, z) {
    ring(dark, x, y, z, 0.122, 0.066, 0.094, 6)
    opening(ring, light, x, y + 0.062, z, 0.089, 0.178, 0.071, 6)
    for (const s of sides) box(post, x + s * 0.084, y + 0.153, z, 0.024, 0.206, 0.027)
    ring(dark, x, y + 0.232, z, 0.12, 0.093, 0.041, 6)
    orb(trim, x, y + 0.328, z, 0.067)
  }
  function teaPot(x, y, z, r, c) {
    const at = (u, h) => [x + r * u, y + r * h, z]
    ring(c, x, y, z, r * 0.69, r * 0.736, r, 10)
    ring(c, x, y + r * 0.727, z, r, r * 0.709, r * 0.646, 10)
    ring(trim, x, y + r * 1.428, z, r * 0.716, r * 0.119, r * 0.652, 10)
    ring(c, x, y + r * 1.523, z, r * 0.66, r * 0.228, r * 0.245, 10)
    orb(gold, ...at(0, 1.815), r * 0.423)
    beam(c, at(-0.738, 0.682), at(-1.34, 1.348), r * 0.416)
    beam(c, at(-1.3, 1.274), at(-1.638, 1.451), r * 0.317)
    const arc = (a) => at(0.837 + cos(a) * 0.693, 0.802 + sin(a) * 0.547)
    for (let i = -3; i < 3; i++) beam(c, arc(i * 0.534), arc((i + 1) * 0.534), r * 0.214)
  }
  function cup(x, y, z, r) {
    ring(ivory, x, y, z, r * 0.733, r * 1.048, r, 8)
    ring(0x98501c, x, y + r * 1.043, z, r * 0.831, 0.008, r * 0.832, 8)
  }
  function terrace(x, y, z, w) {
    for (const i of [-2, -1, 0, 1, 2]) {
      const a = x + (i * w) / 4
      box(post, a, y + 0.189, z, 0.066, 0.389, 0.066)
      orb(trim, a, y + 0.41, z, 0.098)
    }
    for (const h of [0.113, 0.327]) box(post, x, y + h, z, w, 0.056, 0.064)
  }
  // Lifebuoy for the pontoon, flood gauge and lightkeeper's house.
  function buoy(x, y, z, r) {
    const at = (i) => [x + cos((i * PI) / 6) * r, y + sin((i * PI) / 6) * r, z]
    for (let i = 0; i < 12; i++) beam(i % 3 ? 0xe54d2a : ivory, at(i), at(i + 1), r * 0.371, r * 0.394)
  }
  function latch(x, y, z) {
    box(trim, x, y, z + 0.046, 0.149, 0.042, 0.025)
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
  // Six faces per folded leaf: the raised midrib makes each plant legible
  // from the side as well as from the overhead map.
  function blade(shade, tint, foot, rib, left, right, end) {
    tri(tint, foot, left, rib)
    tri(tint, left, end, rib)
    tri(tint, end, right, rib)
    tri(tint, right, foot, rib)
    quad(shade, foot, right, end, left)
  }
  function tuft(x, y, z, r, h, n, shade = leaf, tip = 0xa6cb57) {
    for (let i = 0; i < n; i++) {
      const a = (turn * i) / n + x + z
      const u = r * cos(a),
        v = r * sin(a)
      const foot = [x, y, z]
      const end = [x + u, y + h * (i % 2 ? 0.74 : 1), z + v]
      const rib = [x + u * 0.41, y + h * 0.76, z + v * 0.41]
      const left = [x + u * 0.5 - v * 0.24, y + h * 0.4, z + v * 0.5 + u * 0.24]
      const right = [x + u * 0.5 + v * 0.24, y + h * 0.4, z + v * 0.5 - u * 0.24]
      blade(shade, i % 2 ? shade : tip, foot, rib, left, right, end)
    }
  }
  function blossom(x, y, z, r, color) {
    for (let i = 0; i < 5; i++) {
      const a = (i * turn) / 5
      orb(color, x + r * cos(a), y, z + r * sin(a), r * 1.94, r * 1.6, r * 1.94)
    }
    orb(gold, x, y + r * 0.46, z, r * 1.57)
  }
  function pathLight(x, y, z, h) {
    ring(base, x, y, z, 0.122, 0.094, 0.103, 6)
    ring(post, x, y + 0.086, z, 0.059, h - 0.086, 0.047, 6)
    ring(dark, x, y + h, z, 0.128, 0.048, 0.123, 6)
    opening(box, light, x, y + h + 0.131, z, 0.151, 0.178, 0.151)
    ring(snow ? frost : roofColor, x, y + h + 0.215, z, 0.164, 0.104, 0.036, 6)
    orb(gold, x, y + h + 0.324, z, 0.085)
  }
  function palm(x, z, h) {
    // Leaf fans, packed dates and climbing notches on the harvest trees.
    ring(post, x, 0.14, z, 0.101, h - 0.14, 0.063, 7)
    for (let i = 0; i < 5; i++) ring(trim, x, h * (0.48 + 0.096 * i), z, 0.087, 0.044, 0.101, 7)
    for (let i = 0; i < 9; i++) {
      const a = (i * turn) / 9 + h
      const u = 0.55 * cos(a),
        v = 0.55 * sin(a)
      const root = [x, h - 0.05, z]
      const rib = [x + u * 0.56, h + 0.185 - 0.096 * (i % 3), z + v * 0.56]
      const end = [x + u, rib[1] - 0.26, z + v]
      const tint = i % 2 ? 0x398957 : 0x8fb744
      const left = [rib[0] - v * 0.224, rib[1] - 0.095, rib[2] + u * 0.224]
      const right = [rib[0] + v * 0.224, rib[1] - 0.095, rib[2] - u * 0.224]
      blade(leaf, tint, root, rib, left, right, end)
    }
    tuft(x, h - 0.07, z, 0.32, 0.45, 5)
    for (let i = 0; i < 4; i++) {
      const u = 0.164 * cos((i * PI) / 2),
        v = 0.164 * sin((i * PI) / 2)
      beam(leaf, [x, h - 0.024, z], [x + u, h - 0.183, z + v], 0.046)
      orb(i % 2 ? 0xda5822 : gold, x + u, h - 0.242, z + v, 0.165, 0.284, 0.165)
    }
  }
  function ripple(x, z, r) {
    for (const s of sides) {
      const arc = (i) => [x + r * sin(i * 0.38), 0.252, z + s * r * cos(i * 0.38)]
      for (let i = -2; i < 2; i++) beam(frost, arc(i), arc(i + 1), 0.015)
    }
  }
  function crane(x, z, s, drinking) {
    for (const t of sides) {
      const foot = [x + t * 0.052, 0.328, z + 0.065 * t]
      const knee = [foot[0] - s * 0.052, 0.587, foot[2]]
      beam(dark, foot, knee, 0.033)
      beam(dark, knee, [x, 0.773, foot[2]], 0.038)
      beam(dark, foot, [foot[0] + s * 0.103, 0.328, foot[2]], 0.035)
      orb(dark, x - 0.096 * s, 0.749, z + t * 0.116, 0.416, 0.196, 0.106)
      orb(frost, x + 0.011 * s, 0.79, z + t * 0.138, 0.327, 0.207, 0.085)
    }
    orb(dark, x - 0.231 * s, 0.751, z, 0.231, 0.167, 0.222)
    orb(ivory, x, 0.784, z, 0.594, 0.302, 0.346)
    const shoulder = [x + 0.174 * s, 0.815, z]
    const bend = [x + (drinking ? 0.339 : 0.112) * s, drinking ? 0.829 : 1.154, z]
    const head = [x + (drinking ? 0.51 : 0.25) * s, drinking ? 0.516 : 1.416, z]
    beam(ivory, shoulder, bend, 0.103)
    orb(ivory, ...bend, 0.158)
    beam(ivory, bend, head, 0.083)
    orb(ivory, ...head, 0.237, 0.198, 0.201)
    orb(0xe34128, head[0], head[1] + 0.072, z, 0.143, 0.11, 0.146)
    for (const t of sides) orb(dark, head[0] + s * 0.034, head[1], z + t * 0.078, 0.047)
    const beak = [head[0] + s * (drinking ? 0.171 : 0.338), head[1] - (drinking ? 0.261 : 0.055), z]
    beam(gold, head, beak, 0.052)
    if (drinking) ripple(beak[0], z, 0.151)
  }
  function koi(x, z, s, color) {
    orb(color, x, 0.266, z, 0.428, 0.145, 0.192)
    orb(ivory, x + s * 0.026, 0.277, z, 0.156, 0.161, 0.197)
    for (const t of sides) {
      beam(color, [x - s * 0.133, 0.265, z], [x - s * 0.258, 0.289, z + t * 0.082], 0.053)
      orb(dark, x + s * 0.122, 0.305, z + 0.044 * t, 0.032)
      orb(color, x, 0.264, z + 0.093 * t, 0.087, 0.043, 0.119)
    }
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
  // A mirrored pair at the fence. Hooves start at the yard surface and
  // the ears, horns, saddlebags and harnesses are legible in silhouette.
  function herd(x, z, dir) {
    const p = (u, y, v = 0) => [x + dir * u, y, z + v]
    const body = snow ? 0x555d71 : dune ? 0xc58548 : river ? 0x544c53 : ivory
    const shoulder = snow ? 0.426 : river ? 0.501 : 0.547
    const head = snow ? 0.607 : dune ? 0.921 : river ? 0.536 : 0.854
    for (const s of sides) {
      for (const t of sides) {
        const foot = p(s * 0.163, 0.11, t * 0.089)
        beam(body, foot, p(s * 0.136, shoulder, t * 0.075), river ? 0.092 : 0.065)
        box(snow ? frost : dark, ...foot, 0.089, 0.068, 0.084)
      }
    }
    orb(body, ...p(0, shoulder), 0.654, river ? 0.431 : 0.354, 0.382)
    beam(body, p(0.132, shoulder), p(0.224, head), 0.148)
    orb(body, ...p(0.237, head), 0.336, river ? 0.342 : 0.279, 0.296)
    orb(snow ? frost : river ? 0xc99681 : 0xffdab1, ...p(0.356, head - 0.055), 0.194, 0.156, 0.224)
    orb(dark, ...p(0.423, head - 0.034), 0.073, 0.074, 0.105)
    for (const s of sides) {
      orb(0x281928, ...p(0.289, head + 0.032, s * 0.099), 0.073)
      if (sky) {
        const fork = p(0.112, head + 0.229, s * 0.134)
        beam(gold, p(0.193, head + 0.049, s * 0.069), fork, 0.048)
        beam(gold, fork, p(0.026, head + 0.342, s * 0.156), 0.038)
        beam(gold, fork, p(0.204, head + 0.361, s * 0.143), 0.039)
        orb(body, ...p(0.136, head + 0.064, 0.156 * s), 0.143, 0.074, 0.194)
        for (let i = -1; i <= 1; i++) orb(gold, ...p(-0.082 + i * 0.083, 0.583, 0.138 * s), 0.068)
      } else if (river) {
        const bend = p(0.154, head + 0.157, 0.243 * s)
        beam(ivory, p(0.179, head + 0.074, s * 0.055), bend, 0.075)
        beam(ivory, bend, p(0.054, head + 0.297, 0.279 * s), 0.048)
        orb(body, ...p(0.145, head + 0.053, 0.134 * s), 0.105, 0.069, 0.152)
      } else if (snow) {
        ring(body, ...p(0.205, head + 0.062, s * 0.081), 0.079, 0.192, 0, 5)
        orb(frost, ...p(0.224, head - 0.042, 0.096 * s), 0.183, 0.111, 0.112)
        beam(flag, p(-0.113, shoulder + 0.13), p(0.038, shoulder - 0.065, 0.175 * s), 0.061)
      } else {
        orb(body, ...p(0.161, head + 0.101, s * 0.077), 0.086, 0.151, 0.076)
        box(flag, ...p(-0.054, 0.561, s * 0.195), 0.291, 0.221, 0.121)
        box(trim, ...p(-0.054, 0.551, s * 0.259), 0.286, 0.055, 0.031)
        box(post, ...p(-0.054, 0.667, s * 0.195), 0.295, 0.051, 0.132)
      }
    }
    if (dune) orb(body, ...p(-0.063, 0.68), 0.327, 0.359, 0.323)
    if (snow) orb(frost, ...p(0.154, 0.432), 0.198, 0.271, 0.298)
    const tail = p(-0.348, snow ? 0.66 : sky ? 0.652 : 0.302, 0.031)
    beam(body, p(-0.204, shoulder), tail, snow ? 0.094 : 0.049)
    orb(snow || sky ? ivory : dark, ...tail, 0.119)
    box(flag, ...p(0.109, shoulder), 0.067, 0.328, 0.351)
    if (!snow) ring(gold, ...p(0.163, shoulder - 0.232), 0.064, 0.114, 0.041, 6)
  }
  // Staggered fetlocks and a curved neck keep all four feet on the
  // track. The yoke bears on the padded collar, well ahead of the hump.
  function millCamel(x, z) {
    const body = 0xd08c4c,
      muzzle = 0xffd09b
    const p = (dx, h, dz = 0) => [x + dx, h, z + dz]
    orb(body, ...p(0, 0.496), 0.924, 0.477, 0.465)
    orb(body, ...p(-0.086, 0.691), 0.449, 0.445, 0.382)
    orb(0x995436, ...p(-0.11, 0.854), 0.259, 0.116, 0.248)
    for (const s of sides) {
      for (const t of sides) {
        const thigh = p(s * 0.248, 0.451, t * 0.104)
        const knee = p(s * 0.237 + t * 0.034, 0.25, t * 0.107)
        const foot = p(s * (0.219 + t * 0.071), 0.068, t * 0.126)
        beam(body, thigh, knee, 0.113)
        orb(body, ...knee, 0.144)
        beam(0x89422a, knee, foot, 0.072)
        box(dark, ...foot, 0.136, 0.136, 0.106)
      }
      // A patterned saddle blanket and a pair of small tassels.
      box(flag, ...p(-0.034, 0.533, s * 0.19), 0.392, 0.271, 0.098)
      box(trim, ...p(-0.034, 0.439, s * 0.244), 0.392, 0.045, 0.026)
      box(ivory, ...p(-0.034, 0.559, s * 0.247), 0.107, 0.107, 0.029, 0, 0, PI / 4)
      for (const a of sides)
        ring(post, x - 0.034 + a * 0.14, 0.325, z + s * 0.221, 0.048, 0.108, 0.021, 6)
    }
    const neck = p(0.361, 0.717),
      crown = p(0.327, 1.097)
    beam(body, p(0.209, 0.454), neck, 0.202)
    orb(body, ...neck, 0.264, 0.353, 0.248)
    beam(body, neck, crown, 0.174)
    beam(0x995436, p(0.262, 0.726), p(0.227, 1.052), 0.061)
    orb(body, ...p(0.421, 1.11), 0.412, 0.309, 0.333)
    orb(muzzle, ...p(0.551, 1.074), 0.221, 0.188, 0.272)
    for (const s of sides) {
      orb(dark, ...p(0.623, 1.095, s * 0.051), 0.041)
      orb(0x301d24, ...p(0.444, 1.147, s * 0.124), 0.067)
      beam(body, p(0.326, 1.164, s * 0.057), p(0.268, 1.281, s * 0.161), 0.068)
      beam(post, p(0.531, 1.069, s * 0.114), p(0.289, 0.637, s * 0.169), 0.039)
      orb(gold, ...p(0.312, 0.646, s * 0.139), 0.091)
    }
    beam(flag, p(0.245, 0.659), p(0.412, 0.541), 0.096, 0.328)
    ring(gold, x + 0.406, 0.384, z, 0.09, 0.143, 0.041, 7)
    beam(body, p(-0.316, 0.53), p(-0.495, 0.329, 0.049), 0.072)
    orb(dark, ...p(-0.507, 0.316, 0.049), 0.131)
  }

  // Shared workshop fittings. These are baked with the building, so even
  // the hand tools, handles and little pieces of inventory cost no draws.
  function vessel(x, y, z, r, c, neck = 0.56) {
    ring(c, x, y, z, r * 0.65, r * 1.13, r, 8)
    ring(c, x, y + r * 1.13, z, r, r * 0.68, r * neck, 8)
    ring(trim, x, y + r * 1.8, z, r * neck, r * 0.25, r * (neck + 0.14), 8)
    ring(dark, x, y + r * 2.046, z, r * neck * 0.76, 0.006, r * neck * 0.76, 8)
  }
  function stockpile(x, y, z, width, material = post) {
    for (const [dy, dz] of [
      [0.105, -0.107],
      [0.105, 0.107],
      [0.282, 0],
    ]) {
      box(material, x, y + dy, z + dz, width, 0.21, 0.211)
      for (const s of sides) box(trim, x + (s * width) / 2, y + dy, z + dz, 0.021, 0.145, 0.141)
    }
    for (const s of sides) box(dark, x + s * width * 0.28, y + 0.195, z, 0.041, 0.389, 0.448)
  }
  function bench(x, y, z, w, d) {
    for (const s of sides) box(dark, x + s * w * 0.39, y + 0.171, z, 0.061, 0.342, d * 0.77)
    box(post, x, y + 0.342, z, w, 0.084, d)
    box(trim, x, y + 0.369, z, w + 0.012, 0.024, d + 0.016)
  }
  function ladder(x, y, z, h) {
    for (const s of sides) box(dark, x + s * 0.139, y + h / 2, z, 0.048, h, 0.068)
    const n = Math.floor(h / 0.187)
    for (let i = 0; i < n; i++) box(trim, x, y + ((i + 0.5) * h) / n, z, 0.281, 0.046, 0.043)
  }

  // The well is open below the parapet. Each course is built from
  // individual wedge stones; the water is lower than the inner lip.
  function waterWorks() {
    const z = 0.083
    const point = (r, y, a) => [r * sin(a), y, z + r * cos(a)]
    const blocks = (n, inner, outer, low, high, phase, paint) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + phase) * turn) / n + 0.009,
          b = ((i + 1 + phase) * turn) / n - 0.009
        const p = point(outer, low, a),
          q = point(outer, low, b),
          r = point(inner, low, b),
          s = point(inner, low, a)
        const u = point(outer, high, a),
          t = point(outer, high, b),
          w = point(inner, high, b),
          v = point(inner, high, a)
        const c = paint(i)
        quad(c, p, q, t, u)
        quad(c, r, s, v, w)
        quad(c, p, u, v, s)
        quad(c, q, r, w, t)
        quad(c, u, t, w, v)
        quad(c, s, r, q, p)
      }
    }
    stepped(0, z, 1.04)
    ring(dark, 0, 0.254, z, 0.66, 0.396, 0.66, 16)
    for (let row = 0; row < 3; row++)
      blocks(12, 0.634, 0.7, 0.26 + row * 0.139, 0.394 + row * 0.139, (row % 2) * 0.5, (i) =>
        (i + row * 3) % 5 ? base : dune ? wall : snow ? 0x98a2ad : 0xbfc0b1,
      )
    blocks(16, 0.566, 0.737, 0.672, 0.728, 0, (i) => (sky && i % 2 ? roofColor : trim))
    blocks(16, 0.564, 0.766, 0.726, 0.814, 0.5, (i) =>
      snow ? frost : dune ? (i % 2 ? trim : roofColor) : sky ? ivory : 0x8fa9af,
    )
    ring(water, 0, 0.644, z, 0.651, 0.048, 0.651, 24)
    for (let i = 0; i < 24; i++) {
      const a = (turn * i) / 24
      const r = i < 12 ? 0.41 : 0.34
      if (i % 6 < 3) beam(sky ? ivory : 0x9df4eb, point(r, 0.696, a), point(r, 0.696, a + 0.212), 0.014)
    }
    // Side crank, counterweight, rope coils and a banded wooden pail.
    for (const side of sides) {
      const x = side * 0.72
      box(post, x, 1.052, 0.061, 0.131, 1.602, 0.151)
      for (const y of [0.858, 1.512, 1.755]) box(roofColor, x, y, 0.061, 0.17, 0.064, 0.184)
      for (const sign of sides) beam(trim, [x, 1.238, 0.06], [x, 1.824, 0.05 + sign * 0.386], 0.049)
      box(dark, x, 1.814, 0.053, 0.118, 0.082, 0.862)
      if (!dune) box(post, x, 1.83, 0.042, 0.155, 0.094, 1.148)
      else box(roofColor, x, 1.866, 0.06, 0.185, 0.076, 0.868)
    }
    box(dark, 0, 1.615, 0.064, 1.827, 0.108, 0.116)
    for (let i = -4; i <= 4; i++) box(trim, i * 0.044, 1.615, 0.064, 0.037, 0.19, 0.193, 0.285 * i)
    for (const s of sides) box(post, 0.223 * s, 1.615, 0.064, 0.054, 0.263, 0.254)
    box(gold, 0.948, 1.479, 0.063, 0.067, 0.344, 0.066)
    box(post, 1.04, 1.317, 0.063, 0.201, 0.074, 0.075)
    orb(gold, 1.147, 1.317, 0.063, 0.091)
    box(trim, 0, 1.402, 0.164, 0.025, 0.455, 0.026)
    ring(flag, 0, 0.886, 0.164, 0.14, 0.189, 0.173, 10)
    for (const y of [0.904, 1.059])
      ring(dark, 0, y, 0.164, y < 1 ? 0.149 : 0.178, 0.025, y < 1 ? 0.149 : 0.178, 10)
    ring(water, 0, 1.073, 0.164, 0.153, 0.012, 0.153, 10)
    for (const s of sides) beam(trim, [0, 1.185, 0.164], [s * 0.169, 1.058, 0.164], 0.027)
    if (!dune) roof(0, 1.864, 0.044, 1.831, 1.365, 0.444, true)
    if (river) {
      // The dipper rests on the stone lip. A pair of jars stands
      // on a separate plank so a player can see it from downstream.
      box(post, -0.16, 0.192, 0.976, 0.927, 0.122, 0.321)
      for (const s of sides) box(dark, -0.16 + s * 0.315, 0.09, 0.976, 0.077, 0.18, 0.229)
      for (const s of sides) {
        const x = -0.16 + s * 0.199
        ring(roofColor, x, 0.251, 0.976, 0.114, 0.149, 0.153, 10)
        ring(roofColor, x, 0.398, 0.976, 0.153, 0.101, 0.084, 10)
        ring(trim, x, 0.493, 0.976, 0.097, 0.046, 0.094, 10)
        ring(dark, x, 0.533, 0.976, 0.072, 0.012, 0.072, 10)
      }
      ring(trim, 0.31, 0.81, 0.601, 0.09, 0.117, 0.115, 8)
      ring(dark, 0.31, 0.923, 0.601, 0.091, 0.011, 0.099, 8)
      beam(post, [0.355, 0.87, 0.644], [0.721, 0.93, 0.906], 0.042)
      lamp(-0.645, 1.531, 0.487)
    } else if (dune) {
      tree(-0.611, -0.635, 2.289)
      pennant(0.697, 1.83, 0.057, 0.53)
      // A shallow awning billows over the winding shaft.
      for (let i = 0; i < 10; i++) {
        const x = (i - 4.5) * 0.181
        box(i % 2 ? ivory : flag, x, 1.952 - 0.048 * cos(x * 3.44), 0.057, 0.18, 0.066, 0.93)
        box(i % 2 ? ivory : flag, x, 1.841 - 0.048 * cos(x * 3.44), 0.509, 0.18, 0.197, 0.047)
        orb(i % 2 ? ivory : flag, x, 1.73 - 0.048 * cos(x * 3.44), 0.51, 0.197, 0.139, 0.058)
      }
      for (const s of sides) {
        const x = s * 0.902
        ring(base, x, 0, 0.672, 0.157, 0.081, 0.139, 8)
        ring(roofColor, x, 0.076, 0.672, 0.137, 0.249, 0.168, 8)
        ring(trim, x, 0.32, 0.672, 0.168, 0.117, 0.071, 8)
        ring(roofColor, x, 0.425, 0.672, 0.083, 0.099, 0.092, 8)
        ring(dark, x, 0.518, 0.672, 0.068, 0.013, 0.068, 8)
      }
    } else if (snow) {
      for (const s of sides) {
        // Gutters at the eaves converge into a pipe and a short spout.
        const x = s * 0.903
        box(dark, x, 1.859, 0.027, 0.1, 0.087, 1.388)
        for (const v of sides) box(trim, x + v * 0.058, 1.911, 0.027, 0.025, 0.117, 1.387)
        box(roofColor, x, 1.409, -0.454, 0.127, 0.889, 0.127)
        for (const y of [1.75, 1.1]) box(trim, x, y, -0.454, 0.157, 0.066, 0.164)
        beam(roofColor, [x, 1.009, -0.454], [s * 0.35, 0.975, -0.218], 0.115)
        ring(water, s * 0.35, 0.686, -0.218, 0.026, 0.29, 0.039, 7)
        for (let j = 0; j < 4; j++) {
          const u = 0.113 * j
          const h = 0.098 + 0.149 * cos(j * 3) ** 2
          ring(0xb5e9ff, x, 1.832 - h, u, 0.007, h, 0.041, 5)
        }
      }
      lamp(0.682, 1.522, 0.581)
    } else {
      // Jade dishes collect beads of dew along the two front petals.
      for (const s of sides) {
        const x = s * 0.691
        ring(post, x, 0, 0.731, 0.114, 0.706, 0.046, 8)
        ring(trim, x, 0.686, 0.731, 0.095, 0.197, 0.241, 10)
        ring(0x4aa99e, x, 0.866, 0.731, 0.248, 0.075, 0.286, 10)
        ring(0x91f5ef, x, 0.93, 0.731, 0.251, 0.015, 0.25, 10)
        for (let i = 0; i < 8; i++) {
          const a = (turn * i) / 8
          orb(
            i % 2 ? 0x67d6bc : 0xb1f2d6,
            x + 0.24 * sin(a),
            0.946,
            0.731 + 0.24 * cos(a),
            0.127,
            0.139,
            0.127,
          )
        }
        opening(orb, 0xd9fff4, x, 0.987, 0.731, 0.157, 0.16, 0.157)
        ring(0x89fff1, x, 1.044, 0.731, 0.066, 0.108, 0.002, 7)
      }
      orb(0xc6ffed, 0, 1.122, 0.212, 0.132)
    }
  }

  function gathering() {
    if (snow) {
      // The lighting rail, ropes and runners turn the plain ice
      // into a training rink. Keep the centre open for the sled.
      for (const s of sides) {
        const x = s * 0.64
        box(post, x, 0.878, -0.952, 0.099, 1.417, 0.104)
        box(frost, x, 1.614, -0.952, 0.151, 0.092, 0.152)
        lamp(x, 1.255, -0.823)
        box(dark, x, 0.423, -0.78, 0.088, 0.112, 0.332)
        for (let i = 0; i < 3; i++) {
          const u = s * (0.874 + i * 0.121)
          box(frost, u, 0.337 + i * 0.12, 0, 0.145, 0.034, 1.152)
        }
      }
      box(post, 0, 1.524, -0.95, 1.421, 0.061, 0.074)
      box(dark, 0, 1.155, -0.955, 0.885, 0.604, 0.095)
      box(roofColor, 0, 1.165, -0.89, 0.805, 0.509, 0.043)
      for (let i = -1; i <= 1; i++) {
        box(i === 0 ? ivory : flag, i * 0.247, 1.174, -0.848, 0.141, 0.141, 0.04, 0, 0, PI / 4)
        orb(gold, i * 0.247, 1.174, -0.814, 0.082)
      }
      for (const s of sides) {
        const x = s * 0.173
        box(dark, x, 0.349, 0.061, 0.047, 0.042, 0.729)
        beam(dark, [x, 0.349, 0.411], [x, 0.439, 0.573], 0.051)
        for (const z of [-0.203, 0.301]) box(post, x, 0.419, z, 0.062, 0.12, 0.053)
        beam(trim, [x, 0.429, 0.56], [0, 0.369, 0.831], 0.021)
        beam(post, [x, 0.441, -0.237], [x, 0.861, -0.389], 0.042)
      }
      box(flag, 0, 0.85, -0.391, 0.411, 0.058, 0.059)
      for (let i = -2; i <= 2; i++)
        box(i % 2 ? trim : post, 0, 0.483, 0.043 + 0.118 * i, 0.47, 0.062, 0.107)
      crate(0.01, 0.514, -0.018, 0.247)
      for (let i = -2; i <= 2; i++) {
        const x = 0.228 * i
        box(i % 2 ? flag : ivory, x, 0.419, -0.849, 0.206, 0.191, 0.047)
        box(frost, x, 0.482, -0.945, 0.224, 0.05, 0.213)
      }
    } else if (river) {
      // A separate string spans the market in front of the roof.
      // Each paper lantern hangs from the catenary at its own anchor.
      const tie = (i) => [i * 0.273, 1.333 + 0.078 * i * i, 0.079]
      for (let i = -2; i <= 2; i++) {
        const [x, y, z] = tie(i)
        lamp(x, y - 0.154, z)
        if (i < 2) beam(post, tie(i), tie(i + 1), 0.024)
        if (Math.abs(i) === 2) {
          box(post, x, 1.207, z, 0.048, 0.931, 0.057)
          orb(gold, x, 1.697, z, 0.097)
        }
      }
      for (const s of sides) {
        box(post, s * 0.62, 0.513, -0.133, 0.337, 0.461, 0.714)
        box(roofColor, s * 0.62, 0.754, -0.133, 0.367, 0.071, 0.746)
        for (let i = -1; i <= 1; i++) {
          ring(trim, s * 0.62, 0.789, -0.132 + i * 0.22, 0.101, 0.106, 0.113, 8)
          orb(i === 1 ? flag : leaf, s * 0.62, 0.923, -0.132 + i * 0.22, 0.174, 0.145, 0.18)
        }
      }
      rug(0, 0.29, 0.401, 0.706, 0.288)
    } else if (dune) {
      // Auctioneer's podium and freestanding scales.
      counter(0, 0.272, -0.437, 0.694, 0.237)
      box(dark, 0, 0.834, -0.426, 0.321, 0.051, 0.221)
      beam(post, [0.087, 0.834, -0.404], [0.173, 0.935, -0.397], 0.036)
      box(gold, 0.17, 0.945, -0.397, 0.052, 0.051, 0.139)
      for (const s of sides) {
        const x = s * 0.648
        ring(post, x, 0.269, 0.041, 0.132, 0.471, 0.079, 8)
        ring(trim, x, 0.728, 0.041, 0.141, 0.063, 0.115, 8)
        if (s === 1) teaPot(x, 0.781, 0.041, 0.154, roofColor)
        else {
          beam(dark, [x, 0.779, 0.041], [x, 1.313, 0.041], 0.038)
          beam(trim, [x - 0.239, 1.26, 0.041], [x + 0.239, 1.26, 0.041], 0.036)
          for (const t of sides) {
            const c = x + t * 0.211
            ring(gold, c, 0.966, 0.041, 0.048, 0.077, 0.112, 9)
            for (const h of sides) beam(dark, [c, 1.25, 0.041], [c + h * 0.089, 1.037, 0.041], 0.019)
          }
        }
      }
    } else {
      // Drum and blade stands flank the practice circle.
      for (const s of sides) {
        const x = 0.626 * s
        for (const t of sides) box(dark, x, 0.538, 0.275 * t, 0.085, 0.548, 0.076)
        for (const y of [0.451, 0.762]) box(trim, x, y, 0, 0.075, 0.069, 0.667)
        for (let i = -1; i <= 1; i++) {
          box(ivory, x, 0.734, i * 0.175, 0.056, 0.726, 0.071)
          box(gold, x, 0.984, i * 0.175, 0.105, 0.05, 0.124)
          box(flag, x, 1.089, i * 0.175, 0.057, 0.184, 0.064)
        }
      }
      for (const s of sides) beam(post, [s * 0.218, 0.264, -0.578], [-s * 0.142, 0.675, -0.578], 0.069)
      ring(flag, 0, 0.597, -0.578, 0.25, 0.31, 0.25, 12)
      for (const y of [0.614, 0.877]) ring(trim, 0, y, -0.578, 0.267, 0.043, 0.267, 12)
      ring(ivory, 0, 0.912, -0.578, 0.242, 0.026, 0.244, 12)
      for (const s of sides) beam(dark, [0.037 * s, 0.943, -0.723], [0.16 * s, 1.036, -0.404], 0.033)
    }
    if (!snow) {
      for (const s of sides)
        for (let j = 0; j < 3; j++)
          for (const t of sides)
            box(
              j % 2 ? flag : roofColor,
              s * (0.874 + j * 0.121),
              0.343 + j * 0.12,
              0.251 * t,
              0.141,
              0.038,
              0.366,
            )
    }
  }

  switch (form) {
    case 'house': {
      if (river) {
        // A laundry line and a narrow waterside landing beside the door.
        box(water, 0, 0.036, -0.034, 2.365, 0.072, 2.43)
        for (const s of sides) {
          box(frost, s * 0.347, 0.074, -1.181, 0.362, 0.012, 0.024)
          box(frost, s * 1.114, 0.074, -0.601, 0.023, 0.012, 0.433)
        }
        box(base, -0.185, 0.132, -0.293, 1.893, 0.264, 1.574)
        room(-0.185, 0.251, -0.298, 1.508, 1.274, 1.27, 0.593)
        latch(-0.185, 0.771, 0.339)
        for (let i = -4; i <= 4; i++)
          box(i % 2 ? post : 0xb46538, -0.19 + i * 0.204, 0.231, 0.655, 0.194, 0.089, 0.796)
        for (const x of [-1.063, 0.677]) {
          ring(dark, x, 0, 0.979, 0.064, 0.546, 0.062, 8)
          ring(trim, x, 0.45, 0.979, 0.075, 0.052, 0.076, 8)
        }
        for (const s of sides) box(post, -0.185 + s * 0.294, 0.334, 0.514, 0.054, 0.138, 0.191)
        box(base, -0.185, 0.338, 0.508, 0.584, 0.115, 0.224)
        box(post, -0.185, 1.316, 0.372, 0.45, 0.114, 0.083)
        // Laundry poles are rooted in the landing, away from the steps.
        for (const z of [-0.848, 0.863]) {
          ring(dark, 0.87, 0, z, 0.083, 0.247, 0.083, 6)
          box(post, 0.87, 0.884, z, 0.062, 1.412, 0.062)
          orb(gold, 0.87, 1.592, z, 0.084)
        }
        box(trim, 0.873, 1.49, 0, 0.048, 0.045, 1.884)
        for (let i = -1; i <= 1; i++) {
          const h = i ? 0.548 : 0.744
          const z = i * 0.504
          box(i ? ivory : flag, 0.893, 1.51 - h / 2, z, 0.049, h, 0.433)
          for (const s of sides) box(dark, 0.905, 1.49, z + s * 0.149, 0.073, 0.107, 0.036)
          box(i ? flag : trim, 0.893, 1.593 - h, z, 0.057, 0.044, 0.439)
        }
        vessel(0.424, 0.273, 0.729, 0.154, 0x2b8886)
        ring(post, -0.812, 0.269, 0.748, 0.137, 0.177, 0.183, 8)
        tuft(-0.812, 0.438, 0.748, 0.239, 0.287, 7)
        box(dark, -0.822, 1.467, 0.467, 0.042, 0.36, 0.043)
        lamp(-0.822, 1.186, 0.467)
        for (const s of sides) {
          box(post, -0.185 + s * 0.622, 0.436, -1.024, 0.137, 0.541, 0.117)
          ring(dark, -0.185 + s * 0.622, 0.696, -1.024, 0.11, 0.046, 0.112, 6)
        }
        terrace(-0.185, 0.253, -1.094, 1.294)
      } else if (dune) {
        // Windcatcher house. A ladder leads to the rug on the roof.
        room(-0.145, 0, -0.266, 1.543, 1.306, 1.291, 0.355)
        latch(-0.145, 0.446, 0.387)
        const x = -0.612,
          z = -0.572
        box(wall, x, 1.935, z, 0.593, 1.288, 0.638)
        box(post, x, 1.965, z, 0.649, 0.093, 0.686)
        for (const s of sides) {
          box(dark, x + s * 0.292, 2.261, z, 0.034, 0.422, 0.465)
          box(dark, x, 2.261, z + s * 0.319, 0.424, 0.422, 0.032)
          for (const t of sides) {
            box(trim, x + s * 0.318, 2.261, z + t * 0.088, 0.039, 0.46, 0.036)
            box(trim, x + t * 0.082, 2.261, z + s * 0.342, 0.043, 0.46, 0.042)
          }
        }
        box(roofColor, x, 2.538, z, 0.741, 0.089, 0.763)
        box(trim, x, 2.611, z, 0.661, 0.067, 0.697)
        corners((s, t) => box(post, x + s * 0.284, 2.644, z + t * 0.29, 0.106, 0.175, 0.101))
        rug(0.161, 1.436, 0.091, 0.793, 0.465)
        for (const s of sides) box(flag, 0.21 + s * 0.186, 1.513, -0.32, 0.318, 0.156, 0.258)
        for (const s of sides) box(post, 0.817, 0.751, -0.522 + s * 0.164, 0.061, 1.502, 0.064)
        for (let i = 0; i < 7; i++) box(trim, 0.811, 0.142 + i * 0.19, -0.522, 0.059, 0.049, 0.388)
        // Slung cloth above the entrance and a low-walled courtyard.
        for (let i = -3; i <= 3; i++)
          box(i % 2 ? ivory : flag, -0.145 + i * 0.207, 1.113, 0.691, 0.206, 0.055, 0.727, 0.168)
        for (const s of sides) {
          box(post, -0.145 + s * 0.632, 0.529, 0.954, 0.064, 1.058, 0.064)
          box(wall, -0.145 + s * 0.721, 0.162, 0.785, 0.116, 0.324, 0.841)
          box(trim, -0.145 + s * 0.721, 0.347, 0.785, 0.141, 0.051, 0.889)
        }
        box(base, -0.145, 0.066, 0.722, 0.633, 0.132, 0.686)
        for (const s of sides) {
          box(trim, -0.145 + s * 0.536, 0.817, -0.951, 0.045, 1.106, 0.073)
          for (let j = 0; j < 3; j++)
            box(
              roofColor,
              -0.145 + s * 0.536,
              0.586 + j * 0.205,
              -0.997,
              0.094,
              0.094,
              0.042,
              0,
              0,
              PI / 4,
            )
        }
        vessel(0.873, 0, 0.761, 0.219, roofColor)
        tuft(0.87, 0.439, 0.764, 0.309, 0.424, 8)
        oilLight(-0.865, 0.369, 1.069)
      } else if (snow) {
        // Split logs, a chopping stump and a pair of skis at a deep porch.
        room(0, 0, -0.253, 1.624, 1.522, 1.384, 0.786)
        latch(0, 0.555, 0.508)
        chimney(-0.568, -0.663, 2.659)
        for (const s of sides) {
          box(post, s * 0.667, 0.498, -1.077, 0.078, 0.991, 0.061)
          for (let i = 0; i < 3; i++)
            beam(
              trim,
              [s * 0.664, 0.424 + i * 0.158, -1.079],
              [s * 0.799, 0.538 + i * 0.158, -1.108],
              0.047,
            )
        }
        box(post, 0, 0.254, -1.111, 1.209, 0.142, 0.195)
        box(frost, 0, 0.343, -1.109, 1.213, 0.068, 0.206)
        for (const s of sides) {
          box(post, s * 0.361, 0.756, -1.047, 0.166, 0.502, 0.081)
          for (let i = 0; i < 5; i++)
            ring(trim, s * 0.809, 0.258 + i * 0.218, 0.502, 0.083, 0.091, 0.084, 6)
          box(post, s * 0.421, 0.613, 1.007, 0.085, 1.216, 0.085)
          beam(trim, [s * 0.426, 0.843, 1.006], [s * 0.431, 1.217, 0.572], 0.064)
        }
        box(post, 0, 1.203, 0.811, 1.198, 0.125, 0.719, 0.152)
        box(frost, 0, 1.269, 0.821, 1.244, 0.089, 0.753, 0.152)
        box(post, 0, 0.073, 0.819, 0.968, 0.146, 0.617)
        box(base, 0, 0.047, 1.124, 0.749, 0.094, 0.291)
        stockpile(0.838, 0, 0.818, 0.491)
        ring(post, -0.808, 0, 0.902, 0.222, 0.339, 0.191, 8)
        ring(trim, -0.808, 0.335, 0.902, 0.184, 0.033, 0.191, 8)
        beam(dark, [-0.835, 0.366, 0.898], [-0.726, 0.527, 0.882], 0.169, 0.064)
        beam(trim, [-0.701, 0.515, 0.885], [-1.081, 0.796, 0.911], 0.049)
        box(post, 0.864, 1.156, -0.212, 0.121, 0.064, 0.607)
        box(base, 1.011, 0.044, -0.429, 0.301, 0.088, 0.542)
        box(frost, 1.023, 0.092, -0.429, 0.289, 0.063, 0.536)
        for (const i of [-1, 1]) {
          const z = -0.438 + i * 0.116
          beam(flag, [1.059, 0.098, z], [0.863, 1.234, z + 0.229], 0.085)
          beam(trim, [0.911, 0.825, z + 0.15], [0.946, 0.953, z + 0.201], 0.109)
          beam(flag, [0.867, 1.213, z + 0.229], [0.966, 1.315, z + 0.268], 0.083)
        }
        box(dark, 0, 1.614, 0.572, 0.347, 0.246, 0.102)
        opening(box, light, 0, 1.621, 0.628, 0.276, 0.171, 0.032)
        box(post, 0, 1.615, 0.653, 0.032, 0.184, 0.033)
        lamp(0.444, 0.923, 1.087)
      } else {
        // A cliff-side dwelling, with a high verandah on a terraced crag.
        ring(base, 0, 0, -0.366, 0.894, 0.655, 0.731, 8)
        for (const s of sides) {
          ring(base, s * 0.783, 0, -0.532, 0.368, 0.616, 0.236, 6)
          ring(leaf, s * 0.783, 0.586, -0.532, 0.251, 0.094, 0.259, 6)
          box(post, s * 0.792, 0.339, 0.486, 0.132, 0.678, 0.139)
        }
        box(post, 0, 0.673, -0.27, 2.023, 0.157, 1.633)
        box(trim, 0, 0.757, -0.27, 2.082, 0.068, 1.655)
        room(0, 0.763, -0.327, 1.547, 1.224, 1.237, 0.679)
        latch(0, 1.196, 0.285)
        for (let i = 0; i < 5; i++) {
          const h = 0.171 * (i + 1)
          box(i % 2 ? base : 0xe0d3c7, 0, h / 2, 1.179 - i * 0.151, 0.676, h, 0.151)
        }
        for (const s of sides) {
          terrace(s * 0.676, 0.786, 0.489, 0.543)
          box(post, s * 0.806, 1.345, 0.442, 0.079, 1.134, 0.074)
          beam(trim, [s * 0.801, 1.693, 0.446], [s * 0.743, 2.021, 0.22], 0.066)
          lamp(s * 0.804, 1.746, 0.538)
          beam(trim, [s * 0.58, 0.359, -0.763], [s * 0.774, 0.651, -1.006], 0.071)
          ring(0x77bf9c, s * 0.721, 0.049, -0.902, 0.195, 0.396, 0.034, 6)
          orb(leaf, s * 0.813, 0.171, 0.923, 0.562, 0.402, 0.544)
          blossom(s * 0.811, 0.345, 0.925, 0.092, 0xff9ca8)
        }
      }
      break
    }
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
        box(post, 0.621, 2.591, 0.682, 0.062, 0.118, 0.432)
        lamp(0.621, 2.379, 0.843)
        // The ore skip travels outside the floors. Cable and counterweight
        // meet the sheave on opposite tangents; its hub rests on the crossbar.
        box(post, 0, 3.074, 0.58, 1.243, 0.181, 0.133)
        box(dark, 0, 3.067, 0.756, 0.147, 0.151, 0.351)
        wheel(0, 3.067, 0.936, 0.388, flag)
        box(dark, -0.398, 2.665, 0.935, 0.04, 0.83, 0.042)
        box(base, -0.398, 2.107, 0.935, 0.222, 0.448, 0.168)
        for (const s of sides) box(flag, -0.398, 2.107 + s * 0.118, 0.935, 0.228, 0.057, 0.178)
        box(dark, 0.397, 2.366, 0.935, 0.041, 1.434, 0.041)
        for (const s of sides) {
          beam(base, [0.398, 1.677, 0.935], [0.398 + s * 0.22, 1.287, 0.935], 0.043)
          box(dark, 0.398 + s * 0.314, 1.476, 0.917, 0.046, 2.441, 0.051)
          box(base, 0.398 + s * 0.314, 2.625, 0.714, 0.073, 0.087, 0.536)
          box(post, 0.398 + s * 0.314, 0.342, 0.906, 0.144, 0.146, 0.201)
          box(base, 0.398 + s * 0.289, 1.047, 0.933, 0.073, 0.37, 0.156)
        }
        box(base, 0.398, 0.851, 0.955, 0.547, 0.099, 0.463)
        for (let j = 0; j < 4; j++)
          box(j % 2 ? post : wall, 0.398, 0.936 + 0.092 * j, 0.955, 0.517, 0.091, 0.424)
        for (const y of [0.923, 1.251]) box(dark, 0.398, y, 0.955, 0.551, 0.058, 0.453)
        for (let i = -1; i <= 1; i++) {
          orb(i ? base : 0x657397, 0.398 + 0.15 * i, 1.297, 0.956, 0.237, i ? 0.183 : 0.323, 0.291)
          orb(0x67dfed, 0.403 + i * 0.141, 1.294, 1.06, 0.144, 0.216, 0.131)
        }
        ladder(0, 0.304, -0.887, 2.547)
        for (let i = 0; i < 3; i++) {
          box(base, 0, 0.396 + 0.732 * i, -0.741, 0.396, 0.084, 0.372)
          box(frost, 0.493, 0.476 + 0.732 * i, -0.644 + i * 0.08, 0.469, 0.072, 0.211)
        }
        box(dark, -0.434, 0.357, 0.867, 0.858, 0.116, 0.24)
        box(post, -0.434, 1.151, 0.907, 0.829, 0.098, 0.098)
        for (const s of sides) box(base, -0.414 + s * 0.27, 0.773, 0.906, 0.056, 0.721, 0.056)
        for (let i = 0; i < 4; i++)
          box(gold, -0.684 + i * 0.175, 1.149, 0.965, 0.058, 0.144, 0.024, 0, 0, -0.62)
        oilLight(-0.736, 1.198, 0.905)
        box(post, 0, 3.092, -0.514, 0.945, 0.084, 0.083)
        opening(box, light, 0, 3.131, -0.502, 0.735, 0.434, 0.048)
        for (let i = -1; i <= 1; i++) box(dark, 0.192 * i, 3.129, -0.54, 0.034, 0.438, 0.036)
      } else if (dune) {
        box(base, 0, 0.122, 0, 1.848, 0.244, 1.813)
        room(0, 0.2, 0, 1.438, 1.372, 1.609, 0.339)
        room(0, 1.974, 0, 0.958, 0.913, 1.183, 0.535, true)
        // Shaded lookout with a brass spyglass, a warning flag and bell.
        latch(0, 0.724, 0.686)
        box(post, 0, 1.624, 0.716, 0.514, 0.136, 0.086)
        box(trim, 0, 0.091, 1.114, 0.817, 0.182, 0.253)
        box(base, 0, 0.196, 0.91, 0.769, 0.268, 0.219)
        box(dark, 0, 3.033, 0.483, 0.962, 0.085, 0.125)
        for (const s of sides) {
          lamp(s * 0.434, 2.845, 0.554)
          box(post, 0.608 * s, 2.202, 0, 0.06, 0.446, 1.004)
          box(trim, 0.608 * s, 2.426, 0, 0.106, 0.062, 1.091)
          box(roofColor, 0.646 * s, 2.192, 0, 0.034, 0.586, 0.516)
          box(trim, 0.67 * s, 2.191, 0, 0.024, 0.211, 0.211, PI / 4)
          for (const t of sides) box(dark, 0.594 * s, 2.233, t * 0.465, 0.108, 0.507, 0.082)
        }
        const scope = (t) => [0.181 * t, 2.603 + t * 0.176, 0.468 + t]
        box(post, 0, 2.364, 0.466, 0.093, 0.546, 0.086)
        for (const s of sides) beam(post, [s * 0.254, 2.063, 0.462], scope(0), 0.056)
        beam(dark, scope(-0.398), scope(0.304), 0.143)
        beam(gold, scope(-0.203), scope(0.566), 0.213)
        beam(dark, scope(0.44), scope(0.608), 0.25)
        beam(0x52cdd2, scope(0.592), scope(0.626), 0.167)
        pennant(0.657, 1.961, -0.641, 1.836)
        box(roofColor, 0.843, 3.222, -0.64, 0.388, 0.158, 0.045)
        box(dark, 0, 3.012, -0.445, 0.051, 0.297, 0.051)
        ring(gold, 0, 2.578, -0.445, 0.281, 0.355, 0.127, 8)
        ring(post, 0, 2.552, -0.445, 0.287, 0.066, 0.263, 8)
        orb(gold, 0, 2.525, -0.445, 0.194)
        for (const s of sides) box(post, 0.298 * s, 2.246, -0.517, 0.06, 0.364, 0.084)
        box(trim, 0, 2.401, -0.515, 0.976, 0.058, 0.079)
      } else {
        room(0, 0, 0, 1.63, 1.56, 1.01, 0.522)
        box(post, 0, 1.312, 0, 1.242, 0.212, 1.228)
        room(0, 1.406, 0, 1.277, 1.224, 0.82, 0.51)
        box(post, 0, 2.49, 0, 0.94, 0.239, 0.939)
        room(0, 2.597, 0, 0.903, 0.897, sky ? 1.064 : 0.741, 0.542, true)
        if (river)
          for (const s of sides) {
            lamp(0.706 * s, 2.059, 0.658)
            box(dark, 0.706 * s, 2.295, 0.658, 0.034, 0.259, 0.034)
          }
        latch(0, sky ? 0.377 : 0.44, 0.78)
        latch(0, sky ? 1.737 : 1.788, 0.612)
        if (river) {
          // Flood gauge with alternating reading marks and a red float.
          box(water, 0, 0.034, 0, 2.455, 0.068, 2.382)
          box(base, 0, 0.068, 0, 1.903, 0.133, 1.817)
          box(post, 0, 0.092, 1.017, 0.697, 0.162, 0.314)
          for (const s of sides) ring(dark, s * 0.358, 0, 1.116, 0.047, 0.342, 0.047, 6)
          box(dark, 0.913, 1.079, 1.014, 0.244, 2.158, 0.091)
          box(ivory, 0.91, 1.153, 1.058, 0.19, 1.814, 0.021)
          for (let i = 0; i < 17; i++)
            box(
              i % 4 ? dark : 0xe03627,
              0.879,
              0.318 + i * 0.105,
              1.077,
              i % 4 ? 0.093 : 0.163,
              0.038,
              0.021,
            )
          box(0xe03627, 0.918, 0.341, 1.009, 0.321, 0.167, 0.187)
          box(trim, 0.924, 2.166, 1.021, 0.32, 0.109, 0.213)
          beam(dark, [0.907, 1.087, 1.004], [0.689, 0.991, 0.629], 0.071)
          beam(dark, [0.897, 2.126, 1.011], [0.633, 2.153, 0.588], 0.065)
          // Storm flags above the eaves and a spare life ring facing the quay.
          pennant(0.683, 2.231, 0.354, 1.478)
          box(roofColor, 0.893, 3.295, 0.354, 0.414, 0.129, 0.036)
          buoy(0, 0.502, -0.852, 0.317)
        } else {
          // Bells at the corners of two roofs, their streamers fully clear of
          // the walls. A larger suspended bronze bell occupies the belfry.
          for (const [u, y] of [
            [0.934, 1.176],
            [0.765, 2.398],
          ]) {
            corners((s, t) => {
              const x = s * u,
                z = t * (u - 0.044)
              box(dark, x, y - 0.079, z, 0.031, 0.31, 0.034)
              ring(trim, x, y - 0.381, z, 0.138, 0.205, 0.064, 7)
              ring(gold, x, y - 0.402, z, 0.156, 0.049, 0.137, 7)
              orb(post, x, y - 0.428, z, 0.081)
              beam(flag, [x, y - 0.449, z], [x + s * 0.145, y - 0.678, z + t * 0.114], 0.088, 0.041)
            })
          }
          ring(base, 0, 4.367, 0, 0.139, 0.042, 0.137, 8)
          orb(gold, 0, 4.496, 0, 0.283)
        }
        // The bell is visible through the open top storey from all four sides.
        ring(dark, 0, 3.053, 0, 0.058, sky ? 0.571 : 0.308)
        ring(trim, 0, 2.913, 0, sky ? 0.333 : 0.172, sky ? 0.442 : 0.308, sky ? 0.135 : 0.087)
        ring(gold, 0, 2.896, 0, sky ? 0.346 : 0.2, 0.048, sky ? 0.336 : 0.179)
        orb(dark, 0, 2.878, 0, 0.119)
        if (sky) {
          for (const [y, r] of [
            [2.961, 0.327],
            [3.173, 0.232],
          ])
            ring(post, 0, y, 0, r, 0.032, r, 10)
          for (let i = 0; i < 8; i++) {
            const a = (i * PI) / 4
            opening(orb, light, 0.265 * sin(a), 3.067, 0.265 * cos(a), 0.082)
          }
        }
        if (river)
          for (const s of sides) {
            box(post, 0, 2.946, s * 0.451, 0.905, 0.058, 0.061)
            box(post, s * 0.45, 2.946, 0, 0.064, 0.058, 0.916)
            for (let k = -2; k <= 2; k++) {
              box(trim, k * 0.141, 2.824, s * 0.451, 0.035, 0.236, 0.035)
              box(trim, s * 0.45, 2.824, k * 0.141, 0.034, 0.236, 0.034)
            }
          }
        ring(gold, 0, sky ? 4.15 : 3.827, 0, 0.096, 0.561, 0, 7)
      }
      break
    case 'gate':
      for (const s of sides) {
        const x = s * 0.796
        box(base, x, 0.197, 0, 0.718, 0.393, 1.257)
        box(wall, x, 0.975, 0, 0.607, 1.36, 1.127)
        for (const a of sides) {
          for (const end of sides) box(post, x + a * 0.247, 0.951, end * 0.555, 0.104, 1.461, 0.104)
          box(trim, x, 0.444, a * 0.598, 0.682, 0.089, 0.064)
        }
        // Glazed guard slits look along the wall. The inner face of each
        // pier stays flush to keep the way through the arch open.
        box(post, x, 1.408, 0, 0.656, 0.086, 1.22)
        box(dark, s * 1.097, 0.976, 0, 0.062, 0.607, 0.436)
        opening(box, snow ? light : roofColor, s * 1.129, 0.98, 0, 0.022, 0.507, 0.347)
        for (const a of sides) box(trim, s * 1.15, 0.98, a * 0.073, 0.041, 0.538, 0.029)
        box(trim, s * 1.149, 0.654, 0, 0.137, 0.083, 0.538)
        box(roofColor, s * 1.142, 1.318, 0, 0.223, 0.066, 0.588, 0, 0, -s * 0.26)
        box(flag, x, 1.054, 0.603, 0.328, 0.722, 0.057)
        box(trim, x, 1.041, 0.637, 0.193, 0.193, 0.021, 0, 0, PI / 4)
        box(roofColor, x, 1.041, 0.654, 0.106, 0.106, 0.022, 0, 0, PI / 4)
        if (dune) {
          box(post, x, 1.768, 0, 0.691, 0.1, 0.687)
          cap(x, 1.805, 0, 0.39)
        }
        box(dark, x, 0.781, -0.569, 0.348, 0.809, 0.065)
        for (const a of sides) {
          box(roofColor, x + a * 0.071, 0.779, -0.611, 0.122, 0.717, 0.027)
          box(trim, x, 0.799 + a * 0.24, -0.629, 0.306, 0.038, 0.024)
          orb(gold, x + a * 0.044, 0.766, -0.644, 0.055)
        }
        for (let i = 0; i < 2; i++)
          box(base, x, 0.069 * (1 + i), -1.017 + i * 0.241, 0.585, 0.138 * (1 + i), 0.249)
        box(base, x, 0.193, -0.702, 0.594, 0.386, 0.16)
      }
      box(dark, 0, 1.601, 0, 2.29, 0.262, 1.146)
      box(trim, 0, 1.698, 0, 2.366, 0.089, 1.293)
      if (river || sky) room(0, 1.691, 0, 1.862, 1, 0.579, 0.536, true)
      else roof(0, 1.74, 0, 1.094, 1.482, 0.454)
      box(flag, 0, 1.579, 0.619, 0.684, 0.203, 0.064)
      orb(gold, 0, 1.576, 0.657, 0.147)
      if (river) {
        // The raised sluice and its winding drum are seen from either bank.
        box(water, 0, 0.056, 0, 0.893, 0.112, 2.49)
        for (let i = 0; i < 5; i++)
          box(ivory, 0.151 * sin(i * 2), 0.115, (i - 2) * 0.48, 0.213, 0.011, 0.037)
        for (const s of sides) {
          box(base, s * 0.509, 0.117, 0, 0.161, 0.234, 2.444)
          box(dark, s * 0.425, 0.91, 0, 0.058, 1.187, 0.195)
          box(trim, s * 0.281, 1.516, 0.096, 0.046, 0.875, 0.041)
        }
        for (let i = 0; i < 3; i++)
          box(i % 2 ? post : roofColor, 0, 1.124 + i * 0.138, 0, 0.868, 0.122, 0.173)
        box(post, 0, 1.963, 0, 1.846, 0.132, 0.142)
        for (const s of sides) box(trim, s * 0.274, 1.969, 0, 0.151, 0.214, 0.211)
        box(dark, 0.796, 0.976, 0.678, 0.157, 0.168, 0.241)
        wheel(0.796, 0.976, 0.787, 0.279, post, 8)
        for (const s of sides) box(dark, 0.796 + s * 0.176, 1.189, 0.673, 0.033, 0.764, 0.037)
        box(post, 0.796, 1.538, 0.619, 0.541, 0.085, 0.171)
      } else if (dune) {
        // Two-sided carved arch, with a striped canvas awning over the road.
        for (const end of sides) {
          for (let i = 0; i < 9; i++) {
            const a = (PI * (i + 0.5)) / 9
            box(
              i % 2 ? post : trim,
              0.485 * cos(a),
              1.032 + 0.485 * sin(a),
              end * 0.516,
              0.174,
              0.157,
              0.186,
              0,
              0,
              a,
            )
          }
        }
        for (let i = -3; i <= 3; i++)
          box(i % 2 ? flag : ivory, i * 0.131, 1.686, 0.88, 0.129, 0.056, 0.731, 0.25)
        for (const s of sides) {
          beam(post, [s * 0.472, 1.259, 0.579], [s * 0.444, 1.576, 1.19], 0.052)
          vessel(s * 0.887, 0, 0.912, 0.198, s > 0 ? roofColor : post)
        }
      } else if (snow) {
        for (const s of sides) {
          // The gabled guardhouse is flanked by two crenellated bastions.
          box(base, s * 0.8, 1.812, 0, 0.762, 0.184, 1.318)
          box(frost, s * 0.8, 1.911, 0, 0.767, 0.047, 1.322)
          for (const edge of sides)
            for (const z of [-0.503, 0, 0.503]) {
              const x = s * 0.795 + edge * 0.235
              box(base, x, 1.997, z, 0.23, 0.179, 0.252)
              box(frost, x, 2.108, z, 0.243, 0.069, 0.266)
            }
          if (s < 0) pennant(-0.81, 1.924, -0.221, 0.866)
          beam(post, [s * 0.809, 0.126, 1.085], [s * 0.809, 0.734, 0.523], 0.17)
          box(base, s * 0.809, 0.123, 1.046, 0.366, 0.246, 0.307)
          box(frost, s * 0.809, 0.258, 1.046, 0.371, 0.065, 0.299)
        }
        for (let i = -2; i <= 2; i++) {
          box(dark, i * 0.177, 1.331, 0, 0.068, 0.379, 0.099)
          ring(base, i * 0.177, 1.041, 0, 0, 0.146, 0.086, 5)
        }
        box(post, 0, 1.294, 0, 0.977, 0.087, 0.141)
        for (const s of sides) lamp(s * 0.413, 1.333, 0.628)
      } else {
        for (const s of sides) {
          // Rising side brackets carry the cloud gate’s lanterns.
          beam(post, [s * 0.87, 1.724, 0], [s * 1.138, 2.072, 0], 0.095)
          beam(gold, [s * 0.934, 1.86, 0], [s * 1.217, 2.414, 0], 0.091)
          box(trim, s * 1.134, 2.102, 0, 0.091, 0.087, 0.881)
          for (const e of sides) {
            lamp(s * 1.137, 1.931, e * 0.389)
            orb(water, s * 1.132, 2.164, e * 0.387, 0.149)
          }
          for (let j = 0; j < 3; j++) {
            const x = s * (0.882 - j * 0.144)
            orb(ivory, x, 0.265, 0.773, 0.438, 0.594 - j * 0.106, 0.441)
          }
          beam(gold, [s * 0.105, 1.475, 0], [s * 0.489, 1.108, 0], 0.085)
          box(leaf, s * 0.772, 1.263, -0.596, 0.159, 0.159, 0.052, 0, 0, PI / 4)
          box(leaf, s * 0.794, 0.639, 0.803, 0.245, 0.245, 0.17, 0, 0, PI / 4)
        }
      }
      break
    case 'shop': {
      box(base, 0, 0.073, -0.191, 1.998, 0.146, 1.798)
      box(wall, 0, 0.801, -0.892, 1.779, 1.523, 0.119)
      box(dark, 0, 1.578, -0.329, 1.984, 0.117, 1.431)
      corners((s, t) => {
        const x = s * 0.855,
          z = -0.336 + t * 0.573
        box(post, x, 0.847, z, 0.11, 1.46, 0.112)
        box(trim, x, 1.467, z, 0.157, 0.109, 0.156)
        beam(post, [x, 1.224, z], [x - s * 0.354, 1.553, z], 0.075)
      })
      // Rear serving hatch and side shelves, with clear space in the middle.
      if (sky) {
        box(post, 0, 1.384, -0.956, 1.502, 0.055, 0.069)
        for (let i = -1; i <= 1; i++) {
          const r = i ? 0.29 : 0.428
          box(post, i * 0.516, 0.993, -0.967, r, r, 0.053, 0, 0, PI / 4)
          opening(box, 0x48a29d, i * 0.516, 0.993, -0.997, r * 0.769, r * 0.769, 0.042, 0, 0, PI / 4)
        }
      } else if (dune) {
        for (let i = -1; i <= 1; i++) {
          const x = i * 0.492
          box(post, x, 0.733, -0.974, 0.418, 0.609, 0.068)
          opening(box, roofColor, x, 0.728, -1.017, 0.322, 0.518, 0.036)
          box(trim, x, 0.734, -1.045, 0.035, 0.577, 0.026)
          for (const s of sides) beam(trim, [x + s * 0.198, 1.007, -1.022], [x, 1.211, -1.027], 0.066)
        }
        box(trim, 0, 0.407, -1.003, 1.513, 0.073, 0.169)
        for (let j = -3; j <= 3; j++)
          box(j % 2 ? ivory : flag, j * 0.221, 1.249, -1.089, 0.217, 0.078, 0.327, -0.143)
      } else if (snow) {
        backWall(0, 0.081, -0.947, 1.588, 1.483)
        for (const s of sides) {
          box(dark, 0.369 * s, 0.865, -0.972, 0.151, 0.538, 0.062)
          box(post, 0.67 * s, 0.777, -0.957, 0.105, 1.275, 0.094)
        }
        box(base, 0, 0.188, -1.002, 1.544, 0.158, 0.197)
        box(frost, 0, 0.282, -1.012, 1.567, 0.072, 0.197)
      } else {
        box(post, 0, 0.954, -0.953, 1.359, 0.611, 0.087)
        opening(box, 0x545460, 0, 0.952, -1.001, 1.252, 0.488, 0.027)
        for (let i = -2; i <= 2; i++) box(trim, i * 0.245, 0.949, -1.022, 0.037, 0.538, 0.039)
        box(trim, 0, 0.957, -1.025, 1.264, 0.039, 0.033)
        box(post, 0, 0.641, -1.047, 1.534, 0.092, 0.305)
        for (let i = -1; i <= 1; i++) cup(i * 0.38, 0.686, -1.132, 0.087)
      }
      for (const s of sides) {
        box(post, s * 0.835, 0.414, -0.314, 0.076, 0.539, 1.126)
        box(trim, s * 0.835, 0.701, -0.314, 0.237, 0.083, 1.201)
        box(trim, s * 0.835, 1.381, -0.314, 0.137, 0.061, 1.201)
        box(post, s * 0.748, 1.485, 0.272, 0.064, 0.293, 0.068)
        box(post, s * 0.748, 1.217, 0.283, 0.144, 0.317, 0.127)
        opening(box, light, s * 0.748, 1.216, 0.303, 0.158, 0.214, 0.151)
        ring(gold, s * 0.748, 1.043, 0.285, 0.126, 0.053, 0.097, 6)
      }
      counter(0, 0, 0.846, 1.912, 0.549)
      if (river) {
        roof(0, 1.622, -0.32, 2.239, 1.613, 0.444)
        for (let i = -2; i <= 2; i++)
          box(i % 2 ? post : 0xb67243, i * 0.309, 0.167, -0.032, 0.297, 0.047, 1.218)
        // Steamed buns on the crest and in bamboo baskets at the counter.
        const bun = (x, y, z, r) => {
          orb(ivory, x, y + r * 0.681, z, r * 2.203, r * 1.689, r * 2.206)
          orb(0xffde98, x, y + r * 1.374, z, r * 0.477, r * 0.346, r * 0.474)
        }
        const steamer = (x, y, z, r) => {
          ring(0xd9883d, x, y, z, r, r * 0.648, r, 12)
          ring(trim, x, y + r * 0.539, z, r * 1.036, r * 0.169, r * 1.036, 12)
          ring(post, x, y + r * 0.699, z, r * 0.889, 0.013, r * 0.889, 12)
        }
        steamer(0, 2.007, -0.32, 0.416)
        bun(0, 2.302, -0.32, 0.36)
        for (let j = 0; j < 6; j++) {
          const a = (j * turn) / 6
          beam(
            0xffdfad,
            [cos(a) * 0.201, 2.701, -0.32 + sin(a) * 0.201],
            [cos(a) * 0.043, 2.807, -0.32 + sin(a) * 0.043],
            0.06,
          )
        }
        for (const s of sides) {
          orb(dark, s * 0.133, 2.551, -0.018, 0.075, 0.109, 0.081)
          orb(0xf59484, s * 0.193, 2.499, -0.053, 0.099, 0.059, 0.112)
        }
        for (const s of sides) {
          const x = 0.409 * s
          const h = s > 0 ? 0.539 : 0.721
          if (s < 0) steamer(x, 0.539, 0.854, 0.265)
          steamer(x, h, 0.854, 0.265)
          for (let i = 0; i < 3; i++)
            bun(x + 0.117 * sin((i * turn) / 3), h + 0.189, 0.854 + 0.115 * cos((i * turn) / 3), 0.109)
          for (let i = 0; i < 2; i++) cup(x + s * 0.394, 0.537, 0.75 + 0.201 * i, 0.094)
          vessel(s * 0.837, 0.741, -0.418, 0.159, roofColor)
          for (let i = 0; i < 3; i++)
            box(s < 0 ? flag : roofColor, s * 0.843, 1.186, -0.653 + i * 0.303, 0.044, 0.421, 0.289)
        }
        teaPot(0.051, 0.539, 0.769, 0.085, roofColor)
        for (const s of sides) beam(post, [0, 2.456, -0.034], [s * 0.042, 2.489, -0.011], 0.017)
        box(post, 0, 0.84, -0.721, 1.566, 0.081, 0.242)
        for (let i = -2; i <= 2; i++)
          ring(i % 2 ? flag : roofColor, i * 0.282, 0.873, -0.699, 0.107, 0.211, 0.101, 6)
      } else if (dune) {
        for (let i = -2; i <= 2; i++) {
          box(roofColor, i * 0.362, 0.253, 1.151, 0.143, 0.143, 0.044, 0, 0, PI / 4)
          box(gold, i * 0.362, 0.253, 1.181, 0.073, 0.073, 0.034, 0, 0, PI / 4)
        }
        // Sunshade and a brass scale suspended between its two masts.
        for (let i = -4; i <= 4; i++) {
          const x = i * 0.246,
            c = i % 2 ? ivory : flag
          box(c, x, 1.692, -0.298, 0.245, 0.077, 1.761, 0.089)
          box(c, x, 1.558, 0.572, 0.245, 0.141, 0.061)
          orb(c, x, 1.499, 0.573, 0.282, 0.135, 0.071)
        }
        for (const s of sides) {
          box(post, s * 0.852, 1.942, -0.258, 0.075, 0.739, 0.078)
          orb(gold, s * 0.852, 2.347, -0.258, 0.162)
          const x = s * 0.537
          for (const t of sides) beam(gold, [x, 2.309, -0.258], [x + 0.216 * t, 1.987, -0.258], 0.027)
          ring(gold, x, 1.883, -0.258, 0.089, 0.112, 0.234, 9)
          ring(0xc5783b, x, 1.995, -0.258, 0.19, 0.012, 0.19, 9)
          vessel(0.837 * s, 0.739, -0.421, 0.171, roofColor)
          box(post, s * 0.828, 1.113, -0.776, 0.083, 0.842, 0.083)
        }
        box(post, 0, 2.308, -0.259, 1.756, 0.066, 0.07)
        box(trim, 0, 2.132, -0.259, 0.114, 0.939, 0.114)
        opening(orb, roofColor, 0, 2.59, -0.259, 0.308)
        const powders = [0xd94725, 0x7c493d, 0xffb92b, 0x9ca535, 0xcf4427]
        for (let i = 0; i < 5; i++) {
          const x = (i - 2) * 0.378
          ring(dark, x, 0.536, 0.873, 0.119, 0.169, 0.184, 8)
          ring(trim, x, 0.686, 0.873, 0.183, 0.041, 0.183, 8)
          ring(powders[i], x, 0.724, 0.873, 0.171, 0.294 - (i % 2) * 0.101, 0.027, 9)
          ring(roofColor, x * 0.836, 0.138, -0.621, 0.121, 0.462, 0.147, 8)
          ring(trim, x * 0.836, 0.598, -0.621, 0.157, 0.071, 0.157, 8)
          ring(powders[4 - i], x * 0.836, 0.663, -0.621, 0.133, 0.123, 0.046, 8)
        }
      } else if (snow) {
        roof(0, 1.625, -0.312, 2.078, 1.649, 0.659)
        for (let i = -3; i <= 3; i++)
          box(i % 2 ? post : 0x9d644b, 0, 0.176, -0.128 + i * 0.199, 1.635, 0.066, 0.194)
        // Cuffed mittens hang on the sales board and on the side rail.
        for (const s of sides) {
          const x = s * 0.141
          box(dark, x, 0.377, 1.191, 0.142, 0.073, 0.055)
          orb(0xcb4036, x, 0.278, 1.205, 0.173, 0.233, 0.105)
          orb(0xcb4036, x - s * 0.077, 0.297, 1.211, 0.092, 0.134, 0.087)
          box(ivory, x, 0.382, 1.218, 0.166, 0.059, 0.057)
          for (const t of sides) {
            const z = -0.319 + t * 0.154
            box(post, s * 0.842, 1.314, z, 0.054, 0.157, 0.047)
            box(frost, s * 0.848, 1.233, z, 0.138, 0.079, 0.236)
            orb(0xbf392f, s * 0.842, 1.088, z, 0.19, 0.353, 0.224)
            orb(0xbf392f, s * 0.856, 1.112, z - t * 0.107, 0.158, 0.203, 0.122)
          }
        }
        // The paired antlers above the door mark the furrier.
        ring(post, 0, 2.459, -0.282, 0.171, 0.209, 0.143, 8)
        for (const s of sides) {
          const root = [0, 2.592, -0.282],
            fork = [s * 0.415, 2.696, -0.282]
          beam(trim, root, fork, 0.098)
          beam(trim, fork, [0.763 * s, 2.943, -0.282], 0.077)
          beam(trim, fork, [0.331 * s, 3.031, -0.282], 0.068)
          beam(trim, [0.599 * s, 2.818, -0.282], [0.599 * s, 3.046, -0.282], 0.059)
          beam(trim, [0.189 * s, 2.638, -0.282], [0.168 * s, 2.847, -0.282], 0.064)
          for (let i = 0; i < 3; i++) {
            box([ivory, flag, dark][i], s * 0.672, 0.588 + i * 0.104, 0.86, 0.449, 0.112, 0.446)
            orb(i % 2 ? base : 0xc99762, s * 0.672, 0.597 + i * 0.104, 1.081, 0.447, 0.133, 0.082)
          }
          for (let j = 0; j < 2; j++) {
            const x = s * (j ? 0.578 : 0.204),
              c = j ? 0x996446 : flag
            box(dark, x, 1.313, -0.388, 0.041, 0.26, 0.039)
            box(c, x, 0.913, -0.389, 0.251, 0.59, 0.172)
            box(ivory, x, 0.697, -0.389, 0.263, 0.086, 0.182)
            for (const t of sides) {
              beam(c, [x + t * 0.087, 1.149, -0.39], [x + t * 0.141, 0.892, -0.363], 0.104)
              orb(frost, x + t * 0.062, 1.184, -0.313, 0.158, 0.166, 0.163)
            }
          }
        }
        box(post, 0, 1.403, -0.388, 1.785, 0.062, 0.065)
        // One cape is on display, hanging over the counter edge.
        box(flag, 0, 0.589, 0.955, 0.683, 0.115, 0.42)
        box(flag, 0, 0.412, 1.147, 0.659, 0.412, 0.071)
        for (let i = -2; i <= 2; i++) orb(ivory, i * 0.129, 0.212, 1.151, 0.188, 0.12, 0.119)
        orb(dark, 0, 0.711, 0.888, 0.547, 0.284, 0.431)
        for (let i = -3; i <= 3; i++)
          orb(ivory, 0.225 * sin(i * 0.56), 0.674, 0.888 + 0.185 * cos(i * 0.56), 0.153)
      } else {
        roof(0, 1.622, -0.32, 2.146, 1.519, 0.465)
        for (const s of sides) {
          box(post, s * 0.514, 0.735, -0.975, 0.041, 0.481, 0.053)
          ring(trim, s * 0.514, 0.458, -0.989, 0.087, 0.188, 0.029, 6)
          orb(flag, s * 0.514, 0.418, -0.991, 0.117)
        }
        // Curled spout over the ridge; herb bundles on the drying rail.
        ring(trim, 0, 2.022, -0.314, 0.226, 0.208, 0.307, 8)
        teaPot(0, 2.229, -0.314, 0.416, 0x48b697)
        teaPot(-0.437, 0.538, 0.868, 0.232, roofColor)
        for (let j = 0; j < 2; j++) cup(0.096, 0.539, 0.714 + j * 0.234, 0.106)
        for (let i = 0; i < 2; i++) {
          const x = 0.441 + 0.323 * i
          ring(post, x, 0.534, 0.859, 0.119, 0.207, 0.151, 8)
          tuft(x, 0.738, 0.858, 0.155, 0.25, 6, leaf, 0x9bed9c)
          blossom(x, 0.887, 0.859, 0.071, i ? 0xff9a9a : flag)
        }
        for (const s of sides) {
          for (let j = -1; j <= 1; j++) {
            const z = -0.323 + j * 0.314
            ring(trim, s * 0.837, 1.162, z, 0.024, 0.22, 0.024, 5)
            ring(j ? leaf : 0xbc78be, s * 0.837, 0.892, z, 0.124, 0.308, 0.041, 6)
            ring(gold, s * 0.837, 1.112, z, 0.073, 0.06, 0.055, 6)
          }
        }
        box(dark, 0, 0.623, -0.707, 1.569, 0.972, 0.329)
        for (let i = 0; i < 4; i++) box(post, 0, 0.261 + i * 0.243, -0.533, 1.539, 0.219, 0.048)
        for (let i = -2; i <= 2; i++)
          for (let j = 0; j < 4; j++) {
            const x = i * 0.309,
              y = 0.261 + j * 0.243
            box(trim, x, y, -0.516, 0.226, 0.136, 0.037)
            box(dark, x, y, -0.484, 0.065, 0.041, 0.046)
          }
      }
      break
    }
    case 'mill':
      if (dune) {
        room(0, 0, -0.704, 1.629, 0.523, 1.452, 0.438, true)
        // Grain drops into the hopper above the running stone. The white
        // flour in the catch tray is visible from the side of the track.
        stepped(-0.22, 0.319, 0.588)
        ring(base, -0.22, 0.259, 0.319, 0.426, 0.186, 0.424, 12)
        ring(dark, -0.22, 0.44, 0.319, 0.432, 0.039, 0.432, 12)
        ring(0xb27952, -0.22, 0.476, 0.319, 0.423, 0.217, 0.406, 12)
        for (let i = 0; i < 12; i++) {
          const a = (i * PI) / 6
          box(trim, -0.22 + sin(a) * 0.412, 0.581, 0.319 + cos(a) * 0.412, 0.034, 0.153, 0.029, 0, a)
        }
        ring(dark, -0.22, 0.681, 0.319, 0.09, 0.488, 0.084, 8)
        beam(post, [-0.223, 1.018, 0.319], [0.66, 0.665, 0.923], 0.113)
        box(trim, 0.67, 0.666, 0.954, 0.147, 0.085, 0.406)
        ring(gold, -0.22, 1.113, 0.319, 0.126, 0.092, 0.123, 8)
        millCamel(0.354, 0.972)
        box(base, -0.886, 0.099, 0.336, 0.445, 0.198, 0.516)
        for (const s of sides) box(post, -0.882, 0.229, 0.336 + s * 0.234, 0.456, 0.132, 0.045)
        ring(ivory, -0.87, 0.192, 0.344, 0.209, 0.18, 0.044, 7)
        beam(post, [-0.868, 0.347, 0.305], [-0.593, 0.479, 0.305], 0.092, 0.162)
        ring(post, -0.468, 0.699, 0.225, 0.068, 0.266, 0.206, 6)
        ring(gold, -0.468, 0.962, 0.225, 0.181, 0.069, 0.012, 6)
        box(post, 0, 0.441, -0.831, 1.439, 0.604, 0.145)
        for (let i = -1; i <= 1; i++) {
          ring(i % 2 ? trim : ivory, 0.335 * i, 0.134, -0.532, 0.15, 0.37, 0.133, 7)
          ring(gold, 0.335 * i, 0.502, -0.532, 0.134, 0.11, 0, 7)
          box(roofColor, i * 0.312, 0.426, -0.91, 0.154, 0.152, 0.031, 0, 0, PI / 4)
        }
        box(post, -0.779, 1.337, -0.252, 0.085, 0.089, 0.574)
        lamp(-0.779, 1.154, 0.003)
      } else {
        // Offset the doors into the clear strip left of the swept wheel.
        room(-0.256, 0, -0.258, 1.393, 1.253, 1.523, 0.664, true)
        box(wall, -0.256, 0.763, -0.258, 1.393, 1.519, 1.253)
        box(post, -0.256, 0.157, -0.258, 1.413, 0.08, 1.272)
        doorway(-0.67, 0.133, 0.37, sky ? 0.752 : 0.934, 0.356)
        latch(-0.67, sky ? 0.494 : 0.581, 0.37)
        box(base, -0.754, 0.072, 0.477, 0.527, 0.144, 0.197)
        backWall(-0.256, 0, -0.884, 1.393, 1.523)
        for (const s of sides) {
          const x = -0.256 + s * 0.696
          box(post, x, 0.866, -0.237, 0.079, 0.691, 0.683)
          opening(box, sky ? 0x52bea3 : 0x485867, x + s * 0.041, 0.866, -0.237, 0.04, 0.537, 0.576)
          for (let j = -1; j <= 1; j++)
            box(trim, x + s * 0.063, 0.866, -0.237 + j * 0.137, 0.029, 0.535, 0.03)
          box(trim, x + s * 0.068, 0.892, -0.237, 0.029, 0.048, 0.587)
          box(post, x + s * 0.04, 0.559, -0.237, 0.147, 0.081, 0.748)
          if (snow) box(post, -0.256 + s * 0.377, 0.822, -0.912, 0.158, 0.467, 0.072)
        }
        opening(box, 0x375668, -0.18, 0.804, 0.371, 0.393, 0.526, 0.037)
        for (let i = -1; i <= 1; i++) box(trim, -0.18 + i * 0.144, 0.805, 0.39, 0.034, 0.553, 0.025)
        box(post, -0.176, 0.834, 0.397, 0.419, 0.038, 0.027)
        if (river) box(water, 0.287, 0.047, 0.737, 1.673, 0.088, 0.92)
        else {
          box(base, 0.283, 0.01, 0.73, 1.683, 0.02, 0.916)
          for (const z of [0.435, 1.132]) box(trim, 0.283, 0.049, z, 1.684, 0.061, 0.068)
        }
        // Shaft seats in the wall, the paddles just dip into the channel.
        box(dark, 0.261, 0.906, 0.515, 0.201, 0.201, 0.392)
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
              // A continuous annulus with 24 raked teeth, open at its centre
              // so the timber spokes are still visible on either side.
              for (let j = 0; j < 2; j++) {
                const rim = (r, k, z) => {
                  const t = a + ((j + k) * PI) / 12
                  return [0.261 + r * cos(t), 0.906 + r * sin(t), z]
                }
                const section = (z) => [
                  rim(0.478, 0, z),
                  rim(0.752, 0, z),
                  rim(0.874, 0.942, z),
                  rim(0.752, 1, z),
                  rim(0.478, 1, z),
                ]
                const front = section(0.96),
                  back = section(0.911)
                const [p, q, r, s, t] = front,
                  [u, v, w, x, y] = back
                quad(i % 2 ? base : 0x8996a2, p, q, s, t)
                tri(frost, q, r, s)
                quad(base, u, y, x, v)
                tri(ivory, v, x, w)
                for (const k of [1, 2, 4]) {
                  const n = (k + 1) % 5
                  quad(k === 4 ? dark : trim, front[k], back[k], back[n], front[n])
                }
              }
            } else {
              if (i % 2) {
                const shoulder = (t) => [0.261 + 0.468 * cos(a + t), 0.906 + 0.468 * sin(a + t), 0.937]
                blade(
                  roofColor,
                  0x64ddc2,
                  at(0.137, 0.931),
                  at(0.469, 1.027),
                  shoulder(-0.344),
                  shoulder(0.344),
                  at(0.8, 0.933),
                )
              }
              orb(i % 2 ? flag : gold, ...at(0.791, 0.97), 0.129)
              beam(trim, at(0.312, 0.881), at(0.787, 0.905), 0.038)
            }
          }
          if (sky) opening(orb, flag, 0.261, 0.906, 1.077, 0.332)
        })
        if (snow) {
          for (const s of sides) {
            const z = -0.258 + s * 0.65
            tri(post, [-0.256 - s * 0.783, 1.508, z], [-0.256 + s * 0.783, 1.508, z], [-0.256, 2.349, z])
            box(trim, -0.256, 1.879, z, 0.079, 0.741, 0.073)
            for (const t of sides) beam(trim, [-0.256, 1.523, z], [-0.256 + t * 0.414, 1.874, z], 0.07)
          }
          // A slotted feed bed behind the circular teeth and three fresh-cut
          // logs on a low sled. Leave a clear path up to the workshop door.
          box(dark, 0.714, 0.174, 0.603, 0.951, 0.34, 0.341)
          for (let i = 0; i < 3; i++) box(trim, 0.739, 0.396, 0.467 + i * 0.127, 0.958, 0.114, 0.117)
          for (const s of sides) {
            box(post, -0.911 + s * 0.189, 0.081, 0.906, 0.092, 0.162, 0.619)
            box(dark, -0.912, 0.182, 0.903 + s * 0.19, 0.626, 0.072, 0.08)
          }
          for (let i = -1; i <= 1; i++) {
            const x = -0.918 + 0.132 * i,
              y = i ? 0.339 : 0.554
            const end = (k, z, r) => [x + cos((k * PI) / 4) * r, y + sin((k * PI) / 4) * r, z]
            for (let k = 0; k < 8; k++) {
              const a = end(k, 0.614, 0.135),
                b = end(k + 1, 0.614, 0.135)
              const c = end(k, 1.19, 0.135),
                d = end(k + 1, 1.19, 0.135)
              quad(k % 2 ? post : wall, a, b, d, c)
              tri(trim, c, d, [x, y, 1.19])
              tri(post, b, a, [x, y, 0.614])
              beam(wall, end(k, 1.191, 0.071), end(k + 1, 1.191, 0.071), 0.014)
            }
          }
          for (const s of sides) {
            box(dark, -0.913 + s * 0.269, 0.328, 0.879, 0.043, 0.358, 0.059)
            box(post, -0.256, 0.442, -0.251 + s * 0.636, 1.389, 0.051, 0.037)
          }
          box(post, -0.816, 1.285, 0.477, 0.098, 0.118, 0.243)
          lamp(-0.841, 1.115, 0.55)
        } else if (river) {
          // Inlet race, splashes and a rice pestle beside its mortar.
          for (let i = 0; i < 5; i++) {
            box(frost, -0.408 + i * 0.317, 0.093, 1.13 + 0.042 * (i % 2), 0.171, 0.017, 0.036)
            orb(
              frost,
              0.659 + i * 0.078,
              0.104,
              1.117 + 0.042 * sin(2 * i),
              0.11,
              0.144 + 0.072 * sin(i * 2.48),
              0.103,
            )
          }
          box(base, 0.912, 0.182, 0.092, 0.408, 0.364, 0.923)
          box(water, 0.912, 0.351, 0.092, 0.323, 0.081, 0.949)
          for (const s of sides) box(post, 0.923 + s * 0.181, 0.407, 0.091, 0.061, 0.177, 0.938)
          box(water, 0.912, 0.237, 0.569, 0.31, 0.324, 0.041)
          ring(base, -0.964, 0, 0.957, 0.201, 0.263, 0.242, 8)
          ring(ivory, -0.964, 0.258, 0.957, 0.204, 0.072, 0.071, 8)
          box(post, -0.964, 0.676, 0.957, 0.097, 0.899, 0.097)
          beam(trim, [-0.964, 1.097, 0.955], [-0.946, 1.285, 0.343], 0.102)
          box(dark, -0.961, 0.766, 0.599, 0.078, 0.902, 0.074)
          box(post, -0.964, 0.408, 0.756, 0.084, 0.066, 0.379)
        } else {
          // Faceted raw jade on a tray, and ground pigment in the bowls.
          box(post, -0.91, 0.103, 0.931, 0.592, 0.206, 0.521)
          for (let i = -1; i <= 1; i++) {
            const x = -0.919 + i * 0.157
            const h = i ? 0.276 : 0.481
            ring(i ? 0x28a7a2 : 0x62e2d1, x, 0.199, 0.948, 0.113, h, 0.107, 5)
            opening(ring, i ? 0x4deed3 : 0xbcfff6, x, 0.197 + h, 0.948, 0.108, 0.159, 0, 5)
            const z = -0.18 + i * 0.421
            ring(base, 0.851, 0, z, 0.116, 0.246, 0.198, 8)
            ring(i ? flag : 0x47e6cd, 0.851, 0.24, z, 0.181, 0.139, 0.039, 8)
          }
          for (const s of sides) box(trim, -0.911 + s * 0.235, 0.141, 0.937, 0.061, 0.139, 0.544)
        }
      }
      break
    case 'farm':
      box(base, 0, 0.055, 0, 2.323, 0.11, 2.227)
      box(river ? water : dark, 0, 0.125, 0, 2.205, 0.068, 2.114)
      if (river) {
        // Mulberries grow on the dyke. Leave the flooded furrows open.
        box(post, 0, 0.207, -0.817, 2.137, 0.178, 0.451)
        tree(-0.58, -0.8, 1.728)
        for (let j = -2; j <= 2; j++)
          orb(0x894470, -0.58 + j * 0.167, 1.193 + j * 0.03, -0.559, 0.13, 0.204, 0.13)
        for (let i = -2; i <= 2; i++) {
          const x = i * 0.413
          box(0x88613b, x, 0.165, 0.229, 0.254, 0.055, 1.492)
          for (let j = 0; j < 4; j++) {
            const z = j * 0.376 - 0.34
            const h = 0.52 + sin(i - 2 * j) * 0.055
            tuft(x, 0.183, z, 0.169, h - 0.211, 6)
            beam(leaf, [x, 0.18, z], [x + 0.029, h, z], 0.034)
            for (const s of sides)
              orb(s > 0 ? gold : 0xffdc60, x + 0.029 + s * 0.042, h, z + 0.031 * s, 0.124, 0.215, 0.119)
          }
        }
        // A straw-hatted scarecrow with an old red coat.
        box(post, 0.384, 0.793, -0.701, 0.071, 1.037, 0.075)
        beam(trim, [-0.065, 1.098, -0.694], [0.835, 1.16, -0.694], 0.064)
        ring(flag, 0.384, 0.826, -0.695, 0.221, 0.369, 0.109, 7)
        for (const s of sides) {
          box(flag, 0.384 + s * 0.225, 1.122 + s * 0.02, -0.692, 0.262, 0.146, 0.175, 0, 0, 0.094)
          box(ivory, 0.384 + s * 0.332, 1.13 + s * 0.02, -0.692, 0.036, 0.154, 0.181)
          orb(dark, 0.384 + s * 0.063, 1.321, -0.529, 0.065)
        }
        orb(ivory, 0.384, 1.327, -0.697, 0.417)
        orb(0xea7025, 0.384, 1.276, -0.535, 0.091, 0.079, 0.138)
        ring(gold, 0.384, 1.47, -0.697, 0.315, 0.211, 0.058)
        pathLight(0.998, 0.154, 0.997, 0.511)
      } else if (dune) {
        // Two irrigated beds either side of a stone-lined qanat.
        box(water, 0, 0.173, 0, 0.359, 0.079, 2.106)
        for (const s of sides) {
          box(trim, s * 0.213, 0.196, 0, 0.083, 0.143, 2.084)
          box(0xc5854f, s * 0.665, 0.216, 0, 0.812, 0.135, 2.056)
          for (let i = -2; i <= 2; i++) tuft(s * 0.84, 0.277, i * 0.404, 0.196, 0.245, 7)
        }
        palm(-0.582, -0.544, 1.848)
        palm(0.579, 0.25, 1.462)
        for (const z of [-0.82, -0.661, -0.502]) box(post, 0, 0.294, z, 0.794, 0.065, 0.145)
        for (const x of [-0.524, 0.526]) {
          const z = x > 0 ? -0.575 : 0.517
          ring(trim, x, 0.279, z, 0.145, 0.222, 0.217, 8)
          ring(post, x, 0.479, z, 0.23, 0.044, 0.226, 8)
          for (let i = 0; i < 7; i++)
            orb(i % 2 ? 0xd75524 : gold, x + 0.124 * sin(i), 0.538, z + 0.119 * cos(i), 0.139)
        }
        pathLight(0.495, 0.281, 0.887, 0.455)
      } else if (snow) {
        for (const s of sides) {
          const x = 0.533 * s
          box(post, x, 0.225, 0, 0.746, 0.162, 1.84)
          box(dark, x, 0.305, 0, 0.679, 0.027, 1.745)
          for (let i = -2; i <= 2; i++) {
            const z = i * 0.321
            for (const t of sides) {
              tuft(x + t * 0.156, 0.312, z, 0.168, 0.185, 6, 0x419e64)
              orb(s > 0 ? 0xf48735 : 0xaad562, x + t * 0.156, 0.392, z, 0.218)
            }
          }
          for (let j = -1; j <= 1; j++)
            beam(edgePaint, [s * 1.027, 0.157, j * 0.927], [0, 1.657, j * 0.927], 0.086)
          for (let j = 0; j < 5; j++) {
            const t = 0.31 + j * 0.154
            const y = 0.157 + t * 1.5
            const x = s * (1 - t)
            box(j === 4 ? frost : 0x579eaa, x, y, 0, 0.073, 0.157, 1.931, 0, 0, s * 0.6)
            if (j < 4) {
              for (const z of [-0.411, 0.502]) {
                const shine = (u) => [
                  x + s * (0.031 - u * 0.035),
                  y + 0.021 + u * 0.055,
                  z + j * 0.068 + u * 0.135,
                ]
                beam(0xbceef1, shine(-1), shine(1), 0.023)
              }
            }
          }
          box(post, s * 0.968, 0.221, 0, 0.12, 0.15, 1.996)
          for (const z of [-0.924, 0.924]) box(post, 0.263 * s, 0.655, z, 0.055, 1.006, 0.063)
        }
        box(frost, 0, 1.641, 0, 0.263, 0.131, 2.121)
        for (const z of [-0.927, 0.927]) box(trim, 0, 1.132, z, 0.725, 0.081, 0.069)
        box(post, 0, 1.194, 0.992, 0.34, 0.223, 0.096)
        opening(box, light, 0, 1.193, 1.046, 0.279, 0.133, 0.023)
        box(frost, 0, 1.315, 0.989, 0.41, 0.054, 0.185)
        for (const z of [-0.53, 0.53]) {
          box(dark, 0, 1.43, z, 0.04, 0.353, 0.04)
          ring(post, 0, 1.189, z, 0.192, 0.136, 0.065, 8)
          opening(ring, light, 0, 1.063, z, 0.115, 0.132, 0.138, 8)
        }
      } else {
        // Apothecary: raised herb beds and bunches hung up to dry.
        box(trim, 0, 0.174, 0.001, 0.469, 0.053, 2.094)
        for (const s of sides) {
          for (let i = -1; i <= 1; i++) {
            const z = 0.628 * i + 0.081
            const x = s * 0.634
            ring(post, x, 0.155, z, 0.31, 0.171, 0.33, 8)
            ring(trim, x, 0.311, z, 0.343, 0.039, 0.352, 8)
            ring(dark, x, 0.341, z, 0.297, 0.014, 0.297, 8)
            tuft(x, 0.35, z, 0.32, 0.291, 7, leaf, 0x72dbad)
            const h = 0.706 - 0.105 * i + s * 0.03
            beam(leaf, [x, 0.351, z], [x, h, z], 0.053)
            blossom(x, h, z, 0.136, i ? flag : 0xff9fc7)
          }
          box(post, s * 0.828, 0.816, -0.94, 0.097, 1.34, 0.111)
          ring(gold, s * 0.828, 1.457, -0.94, 0.105, 0.185, 0, 6)
          pathLight(s * 0.997, 0.152, 0.941, 0.312)
        }
        box(post, 0, 1.373, -0.934, 2.088, 0.11, 0.113)
        box(trim, 0, 1.425, -0.934, 2.096, 0.037, 0.126)
        for (let j = -2; j <= 2; j++) {
          const x = j * 0.289
          ring(trim, x, 1.195, -0.937, 0.021, 0.181, 0.021, 5)
          ring(j % 2 ? 0xb27fd2 : leaf, x, 0.936, -0.935, 0.117, 0.302, 0.029, 6)
          ring(gold, x, 1.171, -0.935, 0.061, 0.04, 0.048, 6)
        }
      }
      break
    case 'yard':
      room(0, 0, -0.542, 1.847, 0.876, 1.231, 0.532, true)
      box(base, 0, 0.038, 0.526, 2.333, 0.076, 1.171)
      if (!sky) {
        box(dark, -0.658, 1.059, -0.179, 0.041, 0.217, 0.044)
        lamp(-0.658, 0.891, -0.177)
      }
      if (snow) {
        // The hopper feeds an inclined sluice. Rocks collect behind
        // transverse riffles; the runoff goes into a separate basin.
        box(dark, 0, 0.164, 0.773, 1.492, 0.179, 0.593)
        box(water, 0, 0.247, 0.773, 1.346, 0.047, 0.485)
        box(post, 0, 0.45, -0.691, 1.427, 0.638, 0.451)
        box(trim, 0, 0.801, -0.695, 1.492, 0.082, 0.511)
        box(dark, 0, 0.841, -0.694, 1.268, 0.034, 0.387)
        for (let i = -3; i <= 3; i++)
          orb(i % 2 ? base : 0x474b60, i * 0.172, 0.891, -0.711 + 0.068 * sin(i * 4), 0.268)
        const slope = 0.349
        for (const s of sides) {
          box(post, s * 0.497, 0.279, 0.232, 0.095, 0.411, 0.106)
          box(trim, s * 0.551, 0.518, 0.164, 0.074, 0.136, 1.507, slope)
          box(dark, s * 0.63, 0.467, -0.947, 0.087, 0.691, 0.084)
          beam(trim, [s * 0.629, 0.179, -0.979], [0, 0.765, -0.979], 0.049)
        }
        box(base, 0, 0.466, 0.159, 1.126, 0.072, 1.413, slope)
        box(water, 0, 0.506, 0.174, 1.063, 0.038, 1.412, slope)
        for (let i = -2; i <= 2; i++) {
          const z = 0.244 + i * 0.232,
            y = 0.567 - (z - 0.168) * Math.tan(slope)
          box(post, 0, y, z, 1.073, 0.052, 0.053, slope)
          for (const s of sides)
            orb(
              i === 0 && s === 1 ? gold : 0x727787,
              s * (0.279 + 0.124 * sin(i + s)),
              y + 0.047,
              z - 0.091,
              0.166,
            )
        }
        for (const s of sides) {
          ring(post, s * 0.933, 0.076, 0.58, 0.161, 0.283, 0.211, 8)
          ring(dark, s * 0.933, 0.334, 0.58, 0.218, 0.051, 0.218, 8)
          for (let i = 0; i < 5; i++)
            orb(
              s === 1 ? gold : base,
              s * 0.929 + 0.092 * cos(i * 1.25),
              0.423,
              0.58 + 0.095 * sin(i * 1.25),
              0.158,
            )
        }
      } else if (river) {
        // Cords from the bobbins run to the hub of the winding wheel.
        const spool = (x, y, z, r, c) => {
          ring(c, x, y + 0.028, z, r, r * 1.67, r, 8)
          for (const h of [0, 1.78]) ring(post, x, y + r * h, z, r * 1.13, 0.041, r * 1.13, 8)
          ring(trim, x, y, z, r * 0.236, r * 2.3, r * 0.236, 6)
        }
        bench(0, 0.136, -0.731, 1.542, 0.389)
        bench(-0.569, 0.076, 0.514, 0.837, 0.464)
        for (let n = -2; n <= 2; n++) spool(n * 0.271, 0.52, -0.712, 0.115, n % 2 ? ivory : 0x74bda8)
        for (let n = -1; n <= 1; n++) {
          const x = -0.573 + n * 0.249
          spool(x, 0.46, 0.533, 0.108, n === 0 ? flag : ivory)
          beam(ivory, [x, 0.694, 0.533], [0.498, 0.722 + n * 0.045, 0.493], 0.021)
        }
        for (const s of sides) {
          beam(post, [0.492, 0.712, 0.402], [0.492 + s * 0.427, 0.082, 0.404], 0.078)
          box(post, 0.492 + s * 0.427, 0.113, 0.517, 0.128, 0.076, 0.617)
        }
        box(post, 0.493, 0.712, 0.502, 0.124, 0.13, 0.308)
        rotor([0.492, 0.716, 0.676], [0, 0, 1], 9, () => {
          wheel(0.492, 0.716, 0.676, 0.497, post)
          for (let n = 0; n < 6; n++) {
            const a = (n * turn) / 6
            box(
              flag,
              0.492 + 0.445 * cos(a),
              0.716 + 0.445 * sin(a),
              0.752,
              0.106,
              0.073,
              0.099,
              0,
              0,
              a,
            )
          }
        })
        ring(dark, -0.566, 0.076, 0.933, 0.109, 0.209)
        ring(flag, -0.566, 0.283, 0.933, 0.161, 0.061)
      } else if (dune) {
        // A fringe, double border and woven medallion distinguish the
        // finished carpet from the unfurled stock on the back bench.
        bench(0, 0.136, -0.713, 1.487, 0.436)
        for (let n = -2; n <= 2; n++) {
          const x = n * 0.276,
            h = 0.354 + 0.136 * cos(n * 2)
          ring(n % 2 ? roofColor : flag, x, 0.518, -0.71, 0.126, h, 0.126, 8)
          ring(trim, x, 0.518 + h, -0.71, 0.069, 0.02, 0.069, 8)
        }
        for (const s of sides) {
          box(post, s * 0.741, 0.73, 0.564, 0.108, 1.307, 0.099)
          box(dark, 0, 0.804 + s * 0.503, 0.564, 1.706, 0.109, 0.116)
          box(trim, s * 0.617, 0.798, 0.612, 0.061, 0.986, 0.051)
          box(trim, 0, 0.803 + s * 0.389, 0.616, 1.226, 0.047, 0.046)
          box(post, s * 0.733, 0.118, 0.569, 0.185, 0.091, 0.694)
          for (let n = -1; n <= 1; n++)
            box(ivory, s * 0.481, 0.806 + n * 0.254, 0.608, 0.113, 0.113, 0.039, 0, 0, PI / 4)
        }
        box(0xb12e3b, 0, 0.803, 0.559, 1.307, 1.022, 0.068)
        for (let i = 0; i < 3; i++) {
          const dia = 0.494 - i * 0.146
          box([gold, roofColor, ivory][i], 0, 0.804, 0.604 + i * 0.032, dia, dia, 0.039, 0, 0, PI / 4)
        }
        for (let i = -6; i <= 6; i++)
          box(i % 2 ? ivory : gold, i * 0.091, 0.239, 0.586, 0.037, 0.162, 0.037)
        vessel(-0.967, 0.077, 0.84, 0.165, roofColor)
      } else {
        // Distinct paper seals dry above an inkstone, writing brush and
        // a stack of unused sheets, with scrolls stored under the eaves.
        bench(0, 0.136, -0.694, 1.528, 0.463)
        for (let i = -3; i <= 3; i++) {
          const h = 0.219 + ((i + 4) % 3) * 0.074
          ring(i % 2 ? ivory : 0xffd881, i * 0.191, 0.52, -0.698, 0.088, h, 0.088, 8)
          ring(post, i * 0.191, 0.515 + h, -0.698, 0.059, 0.036, 0.059, 8)
        }
        for (const s of sides) {
          box(post, s * 0.833, 0.737, 0.269, 0.08, 1.324, 0.084)
          box(trim, s * 0.833, 0.138, 0.316, 0.218, 0.123, 0.277)
          lamp(s * 0.836, 1.117, 0.399)
          box(trim, s * 0.836, 1.296, 0.331, 0.061, 0.056, 0.228)
        }
        box(dark, 0, 1.337, 0.257, 1.987, 0.074, 0.081)
        for (let i = -1; i <= 1; i++) {
          const x = i * 0.431
          box(trim, x, 1.28, 0.273, 0.058, 0.121, 0.048)
          box(i ? 0xffd64c : ivory, x, 0.91, 0.291, 0.346, 0.684, 0.034)
          for (const s of sides) box(post, x, 0.909 + s * 0.329, 0.299, 0.409, 0.045, 0.046)
          for (const s of sides)
            box(0xb32a36, x, 0.901 + s * 0.091, 0.314, 0.147, 0.147, 0.021, 0, 0, PI / 4)
          box(0xb32a36, x + 0.05 * i, 0.92, 0.326, 0.033, 0.473, 0.019, 0, 0, 0.16 * i)
        }
        bench(0, 0.077, 0.826, 1.514, 0.443)
        box(ivory, -0.434, 0.524, 0.799, 0.403, 0.137, 0.285)
        ring(dark, 0.061, 0.459, 0.791, 0.147, 0.07)
        vessel(0.5, 0.461, 0.817, 0.124, leaf)
        for (const s of sides)
          beam(trim, [0.488, 0.682, 0.818], [0.501 + s * 0.113, 1.006, 0.817], 0.035)
      }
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
      waterWorks()
      break
    case 'store':
      box(base, 0, 0.139, 0, 2.21, 0.278, 2.16)
      box(trim, 0, 0.074, 1.147, 0.836, 0.148, 0.218)
      if (river) {
        // Paired rice hoppers, a covered delivery chute and a hand hoist.
        for (const s of sides) {
          const x = s * 0.491,
            h = s < 0 ? 1.481 : 1.151
          ring(dark, x, 0.278, -0.361, 0.364, 0.168, 0.427)
          ring(wall, x, 0.44, -0.361, 0.435, h - 0.44, 0.442)
          for (const y of [0.448, 0.757, h - 0.058]) ring(post, x, y, -0.361, 0.456, 0.067, 0.456)
          cap(x, h, -0.361, 0.528)
          for (let i = 0; i < 10; i++) {
            const a = (i * turn) / 10
            box(
              post,
              x + 0.438 * sin(a),
              (h + 0.411) / 2,
              -0.361 + 0.438 * cos(a),
              0.037,
              h - 0.411,
              0.036,
              0,
              a,
            )
          }
          box(dark, x, 0.628, 0.066, 0.242, 0.28, 0.082)
          box(trim, x, 0.521, 0.153, 0.258, 0.055, 0.226, 0.38)
          box(flag, x, 0.937, 0.09, 0.174, 0.187, 0.04, 0, 0, PI / 4)
        }
        ladder(-0.492, 0.278, -0.824, 1.266)
        for (const s of sides) box(post, 0.69 + s * 0.155, 0.969, 0.383, 0.081, 1.39, 0.082)
        box(post, 0.69, 1.64, 0.694, 0.399, 0.104, 0.842)
        beam(trim, [0.849, 1.072, 0.389], [0.849, 1.604, 0.91], 0.065)
        wheel(0.695, 1.454, 0.437, 0.167, roofColor, 8)
        box(post, -0.845, 1.244, 0.049, 0.359, 0.052, 0.358)
        lamp(-0.874, 1.081, 0.126)
        box(dark, 0.69, 1.261, 1.006, 0.034, 0.737, 0.042)
        for (const s of sides) beam(dark, [0.69, 0.937, 1.006], [0.69 + s * 0.163, 0.747, 1.006], 0.031)
        crate(0.69, 0.44, 1.006, 0.324)
        crate(-0.756, 0.28, 0.679, 0.431)
        for (const [x, y] of [
          [-0.293, 0.399],
          [0.095, 0.399],
          [-0.09, 0.626],
        ]) {
          orb(0xeab56b, x, y, 0.812, 0.527, 0.339, 0.433)
          orb(ivory, x, y + 0.023, 0.998, 0.121, 0.097, 0.127)
        }
      } else if (dune) {
        // The grain cellar is earth-covered; only the ventilators and
        // the shaded stair head project above its stepped retaining walls.
        for (let i = 0; i < 3; i++)
          box(
            i === 1 ? base : wall,
            0,
            0.398 + i * 0.232,
            -0.195,
            2.049 - i * 0.153,
            0.251,
            1.51 - i * 0.11,
          )
        for (const s of sides) {
          const x = s * 0.442
          ring(post, x, 0.958, -0.287, 0.35, 0.152, 0.321)
          opening(ring, roofColor, x, 1.097, -0.287, 0.294, 0.246)
          for (let i = 0; i < 8; i++)
            box(
              trim,
              x + 0.281 * sin((i * PI) / 4),
              1.225,
              -0.287 + 0.281 * cos((i * PI) / 4),
              0.056,
              0.288,
              0.062,
            )
          cap(x, 1.333, -0.287, 0.399)
          box(post, s * 0.296, 0.632, 0.651, 0.168, 0.711, 0.482)
          vessel(s * 0.754, 0.279, 0.793, 0.176, s < 0 ? roofColor : flag)
          box(dark, s * 0.438, 0.648, -0.884, 0.372, 0.169, 0.062)
          // High ventilation slots admit a breeze beneath the domes.
          for (let n = -1; n <= 1; n++) {
            box(post, s * 0.876, 0.861, -0.197 + n * 0.241, 0.049, 0.123, 0.132)
            box(dark, s * 0.897, 0.861, -0.197 + n * 0.241, 0.022, 0.093, 0.069)
          }
          for (let n = -1; n <= 1; n++)
            box(trim, s * 0.438 + n * 0.101, 0.648, -0.928, 0.045, 0.174, 0.032)
        }
        box(wall, 0, 0.641, 0.554, 0.724, 0.746, 0.464)
        doorway(0, 0.29, 0.799, 0.439, 0.412)
        box(trim, 0, 1.031, 0.643, 0.9, 0.102, 0.614)
        ladder(0, 0.276, -0.966, 0.795)
      } else if (snow) {
        // A thick insulated gable, ice blocks on runners and a back
        // loading hatch wide enough to slide a cut block through.
        box(post, 0, 0.719, -0.27, 1.784, 0.893, 1.305)
        for (let i = 0; i < 5; i++) box(wall, 0, 0.394 + i * 0.176, -0.27, 1.816, 0.159, 1.332)
        roof(0, 1.189, -0.27, 2.037, 1.716, 0.626)
        for (const s of sides) {
          box(base, s * 0.888, 0.747, -0.268, 0.078, 0.525, 1.239)
          for (let i = -1; i <= 1; i++)
            box(dark, s * 0.941, 0.704, -0.27 + i * 0.494, 0.085, 0.868, 0.086)
          box(frost, s * 0.937, 0.98, -0.27, 0.089, 0.107, 1.197)
          box(roofColor, s * 0.986, 0.725, -0.273, 0.047, 0.324, 0.324, PI / 4)
          for (let i = 0; i < 3; i++)
            box(frost, s * 1.017, 0.723, -0.273, 0.021, 0.315, 0.041, (i * PI) / 3)
          box(post, s * 0.226, 0.668, -0.949, 0.431, 0.694, 0.046)
          beam(trim, [s * 0.411, 0.373, -0.978], [s * 0.06, 0.976, -0.978], 0.057)
          box(dark, 0.314, 0.323, 0.773 + s * 0.175, 1.286, 0.093, 0.082)
        }
        doorway(-0.543, 0.297, 0.398, 0.676, 0.424)
        box(trim, 0.315, 0.409, 0.781, 1.268, 0.081, 0.513)
        for (const s of sides)
          beam(dark, [0.907, 0.319, 0.772 + s * 0.174], [1.049, 0.504, 0.772 + s * 0.174], 0.075)
        for (let n = 0; n < 3; n++) {
          const x = -0.086 + n * 0.403
          box(n % 2 ? 0x70c2de : 0x9ae4ee, x, 0.591, 0.756, 0.381, 0.298, 0.412)
          box(frost, x, 0.747, 0.756, 0.365, 0.042, 0.397)
        }
        lamp(0.644, 0.931, 0.484)
        box(dark, 0.644, 1.081, 0.425, 0.055, 0.077, 0.23)
      } else {
        // A sealed jade vault. Rings of gilded ribs protect a luminous
        // crystal; smaller freshly cut stones wait in matching sockets.
        ring(post, 0, 0.278, -0.146, 0.916, 0.26, 0.76, 8)
        ring(trim, 0, 0.531, -0.146, 0.87, 0.089, 0.87, 8)
        ring(dark, 0, 0.613, -0.146, 0.719, 0.073, 0.72, 8)
        ring(0x20ab9e, 0, 0.683, -0.146, 0.214, 0.408, 0.429, 6)
        ring(0x7ffdd9, 0, 1.082, -0.146, 0.429, 0.487, 0.038, 6)
        opening(ring, gold, 0, 0.643, -0.146, 0.406, 0.059, 0.367, 8)
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) * PI) / 4
          const at = (r, y) => [r * cos(a), y, -0.146 + r * sin(a)]
          beam(post, at(0.641, 0.621), at(0.761, 1.094), 0.094)
          beam(trim, at(0.761, 1.094), at(0.567, 1.543), 0.078)
          orb(gold, ...at(0.761, 1.094), 0.163)
        }
        ring(post, 0, 1.508, -0.146, 0.709, 0.169, 0.767, 8)
        roof(0, 1.667, -0.146, 1.923, 1.756, 0.481, true)
        for (const s of sides) {
          ring(dark, s * 0.764, 0.278, 0.724, 0.246, 0.165, 0.201, 8)
          ring(gold, s * 0.764, 0.435, 0.724, 0.222, 0.056, 0.196, 8)
          ring(leaf, s * 0.764, 0.482, 0.724, 0.166, 0.203, 0.158, 6)
          ring(water, s * 0.764, 0.681, 0.724, 0.158, 0.227, 0, 6)
        }
      }
      break
    case 'kiln':
      if (sky) {
        // Three bronze feet, paired open handles, a pierced lid and a
        // glowing hearth. The upper silhouette reads as a ritual vessel.
        stepped(0, 0, 1.096)
        for (let i = 0; i < 3; i++) {
          const a = (i * turn) / 3
          beam(
            dark,
            [0.651 * sin(a), 0.249, 0.651 * cos(a)],
            [0.498 * sin(a), 0.784, 0.498 * cos(a)],
            0.158,
          )
          orb(gold, 0.651 * sin(a), 0.32, 0.651 * cos(a), 0.264, 0.142, 0.281)
        }
        ring(post, 0, 0.26, 0, 0.391, 0.122, 0.426)
        opening(ring, 0xff621f, 0, 0.378, 0, 0.346, 0.343, 0.169)
        ring(roofColor, 0, 0.654, 0, 0.501, 0.411, 0.823, 12)
        ring(roofColor, 0, 1.058, 0, 0.823, 0.485, 0.618, 12)
        for (const y of [1.043, 1.481])
          ring(gold, 0, y, 0, y > 1.2 ? 0.696 : 0.854, 0.076, y > 1.2 ? 0.682 : 0.846, 12)
        for (let i = 0; i < 8; i++) {
          const a = (i * PI) / 4
          orb(trim, 0.773 * sin(a), 1.263, 0.773 * cos(a), 0.165, 0.264, 0.165)
        }
        for (const s of sides) {
          const path = [
            [0.774, 1.131],
            [1.026, 1.15],
            [1.122, 1.546],
            [0.899, 1.66],
            [0.691, 1.453],
          ]
          for (let j = 1; j < path.length; j++) {
            const p = (k) => [s * path[k][0], path[k][1], 0]
            beam(gold, p(j - 1), p(j), 0.114)
            orb(trim, ...p(j), 0.145)
          }
        }
        ring(dark, 0, 1.526, 0, 0.575, 0.194, 0.575, 12)
        for (let i = 0; i < 12; i++)
          box(gold, 0.56 * sin((i * PI) / 6), 1.627, 0.56 * cos((i * PI) / 6), 0.073, 0.208, 0.074)
        cap(0, 1.709, 0, 0.753, gold)
        orb(flag, 0, 2.287, 0, 0.274)
        break
      }
      chimney(-0.645, -0.576, snow ? 2.102 : 2.45)
      ring(base, 0.111, 0, 0.04, 1, 0.223, 0.963, 12)
      ring(post, 0.111, 0.22, 0.04, 0.928, 0.79, 0.769, 12)
      ring(trim, 0.111, 0.984, 0.04, 0.796, 0.096, 0.798, 12)
      ring(snow ? base : wall, 0.111, 1.071, 0.04, 0.779, snow ? 0.358 : 0.664, 0.344, 12)
      const vent = snow ? 1.423 : 1.719
      ring(roofColor, 0.111, vent, 0.04, 0.38, 0.162, 0.408, 12)
      ring(dark, 0.111, vent + 0.157, 0.04, 0.309, 0.018, 0.309, 12)
      box(dark, 0.111, 0.554, 0.892, 0.635, 0.615, 0.135)
      box(0xf74623, 0.111, 0.49, 0.961, 0.534, 0.482, 0.029)
      for (let i = -1; i <= 1; i++)
        opening(ring, light, 0.11 + i * 0.143, 0.249, 1, 0.086, 0.33 - 0.125 * Math.abs(i), 0, 6)
      // Firebrick voussoirs and the iron draught grate.
      for (let i = 0; i < 9; i++) {
        const a = (PI * (i + 0.5)) / 9
        box(
          i % 2 ? trim : base,
          0.111 + 0.362 * cos(a),
          0.581 + 0.329 * sin(a),
          0.877,
          0.157,
          0.114,
          0.223,
          0,
          0,
          a - PI / 2,
        )
      }
      for (let i = -2; i <= 2; i++) box(dark, 0.111 + 0.124 * i, 0.404, 1.057, 0.035, 0.313, 0.036)
      box(dark, 0.111, 0.297, 1.054, 0.643, 0.059, 0.048)
      box(base, 0.111, 0.134, 1.037, 0.815, 0.268, 0.374)
      for (let i = 1; i <= 7; i++) {
        const a = (i * turn) / 8
        box(dark, 0.111 + 0.864 * sin(a), 0.679, 0.04 + 0.864 * cos(a), 0.195, 0.211, 0.047, 0, a)
        opening(
          box,
          0xf5762e,
          0.111 + 0.885 * sin(a),
          0.669,
          0.04 + 0.885 * cos(a),
          0.098,
          0.122,
          0.019,
          0,
          a,
        )
      }
      if (snow) {
        stockpile(0.193, 0, -0.968, 1.154)
        stockpile(0.193, 0.385, -0.968, 0.836)
        for (const s of sides) {
          ring(dark, s * 0.882, 0, 0.827, 0.247, 0.327, 0.314, 8)
          ring(base, s * 0.882, 0.273, 0.827, 0.318, 0.065, 0.322, 8)
          for (let i = 0; i < 6; i++)
            orb(
              i % 2 ? dark : 0x544750,
              s * 0.882 + 0.16 * cos(i),
              0.358 + 0.046 * sin(i * 4),
              0.827 + 0.154 * sin(i),
              0.233,
            )
          orb(0x383341, s * 0.882, 0.471, 0.827, 0.292)
        }
      } else if (dune) {
        for (let i = 0; i < 10; i++) {
          const a = (i * turn) / 10
          beam(
            i % 2 ? roofColor : trim,
            [0.111 + 0.756 * sin(a), 1.03, 0.04 + 0.756 * cos(a)],
            [0.111 + 0.347 * sin(a), 1.739, 0.04 + 0.347 * cos(a)],
            0.068,
          )
        }
        // Glass vessels cool on the ends of the long blowpipes.
        for (const s of sides) {
          box(post, s * 1.055, 0.774, -0.159, 0.092, 1.548, 0.097)
          box(trim, s * 1.057, 1.505, 0.315, 0.117, 0.087, 1.105)
          beam(post, [s * 1.051, 1.016, -0.137], [s * 1.053, 1.481, 0.337], 0.079)
          for (let n = 0; n < 3; n++) {
            const z = 0.134 + n * 0.318,
              y = n === 1 ? 0.845 : 1.01
            const c = [0x22c4bf, 0xa94d94, 0x4389d3][n]
            box(dark, s * 1.054, (1.501 + y) / 2, z, 0.043, 1.501 - y, 0.042)
            ring(c, s * 1.054, y - 0.024, z, 0.057, 0.169, 0.044, 7)
            orb(c, s * 1.054, y - 0.06, z, 0.315, 0.364, 0.323)
            orb(ivory, s * 1.054 + 0.068, y - 0.019, z + 0.119, 0.052)
          }
        }
        vessel(-0.71, 0, 0.87, 0.252, roofColor)
        bench(0.343, 0, -0.973, 1.141, 0.381)
        for (let i = -1; i <= 1; i++)
          vessel(0.341 + i * 0.361, 0.381, -0.963, 0.169, i === 0 ? 0x299fbd : 0x923882, 0.349)
      } else {
        // A kiln-load of contrasting celadon shapes at three stages of firing.
        bench(0.306, 0, -0.985, 1.294, 0.394)
        for (let i = -1; i <= 1; i++) {
          vessel(0.304 + i * 0.417, 0.381, -0.986, 0.186, i ? 0x71caba : roofColor, i ? 0.72 : 0.33)
          vessel(-1.004, 0.381, 0.383 + i * 0.421, 0.193, i ? 0x386b89 : ivory, i ? 0.33 : 0.79)
        }
        box(post, -1.004, 0.19, 0.381, 0.373, 0.38, 1.315)
        box(trim, -1.004, 0.356, 0.381, 0.417, 0.059, 1.359)
        vessel(0.928, 0, 0.889, 0.276, 0x54afae)
      }
      break
    case 'garden':
      if (snow) {
        // Staggered nursery stock: mature windbreak, seedling trays, spare pots.
        box(base, 0, 0.081, 0, 2.32, 0.162, 2.25)
        box(frost, 0, 0.161, 0, 2.28, 0.071, 2.207)
        fence(-1.016)
        for (let i = -1; i <= 1; i++) {
          const x = i * 0.685
          tree(x, -0.571, 1.603 - i * 0.392)
          orb(frost, x, 0.211, -0.566, 0.741, 0.311, 0.757)
        }
        for (const s of sides) {
          const x = s * 0.591
          box(post, x, 0.288, 0.235, 0.891, 0.203, 0.773)
          box(dark, x, 0.386, 0.235, 0.809, 0.028, 0.704)
          for (const t of sides) {
            box(trim, x + 0.343 * t, 0.298, 0.235, 0.056, 0.207, 0.791)
            for (const u of sides) {
              const px = x + t * 0.198,
                z = 0.236 + u * 0.184
              const h = 0.449 + (0.121 * s - 0.064 * u + 0.055 * t)
              beam(post, [px, 0.393, z], [px, 0.591, z], 0.05)
              ring(leaf, px, 0.473, z, 0.188, h * 0.674, 0.013, 6)
              ring(0x53976d, px, 0.477 + h * 0.251, z, 0.146, h * 0.738, 0, 6)
            }
          }
          box(post, x, 0.434, 0.649, 0.039, 0.511, 0.041)
          box(s > 0 ? flag : trim, x, 0.611, 0.668, 0.266, 0.168, 0.039)
          box(ivory, x, 0.622, 0.694, 0.168, 0.021, 0.023)
        }
        for (let i = 0; i < 3; i++) vessel(-0.913 + 0.301 * i, 0.195, 0.922, 0.137, wall, 0.908)
        pathLight(0.88, 0.193, 0.884, 0.491)
      } else if (dune) {
        // A walkable shade arcade, with a channel between its two benches.
        box(base, 0, 0.081, 0, 2.331, 0.162, 2.256)
        box(trim, 0, 0.162, 0, 2.29, 0.081, 2.217)
        box(roofColor, 0, 0.219, 0, 0.469, 0.061, 2.192)
        box(water, 0, 0.254, 0, 0.352, 0.042, 2.151)
        for (const s of sides) {
          for (const z of [-0.881, -0.135, 0.613]) {
            const x = s * 0.933
            ring(post, x, 0.193, z, 0.126, 0.219, 0.109, 8)
            ring(wall, x, 0.391, z, 0.096, 1.089, 0.078, 8)
            ring(roofColor, x, 1.367, z, 0.108, 0.122, 0.135, 8)
            beam(post, [x, 1.177, z], [x - s * 0.343, 1.528, z], 0.076)
          }
          box(post, 0.933 * s, 1.527, -0.123, 0.162, 0.129, 1.948)
          bench(s * 0.59, 0.201, -0.589, 0.619, 0.337)
          ring(post, 0.609 * s, 0.201, 0.738, 0.202, 0.255, 0.273, 8)
          ring(roofColor, 0.609 * s, 0.418, 0.738, 0.277, 0.085, 0.269, 8)
          tuft(0.609 * s, 0.492, 0.738, 0.344, 0.427, 9)
          blossom(0.609 * s, 0.746, 0.738, 0.121, flag)
          box(post, 0.64 * s, 1.516, 0.603, 0.046, 0.21, 0.046)
          lamp(0.64 * s, 1.278, 0.603)
        }
        for (let j = -4; j <= 4; j++) {
          const z = -0.132 + j * 0.208
          box(j % 2 ? trim : post, 0, 1.612, z, 2.317, 0.097, 0.129)
          if (Math.abs(j) <= 3) box(j % 2 ? roofColor : ivory, 0, 1.676, z, 1.772, 0.056, 0.207)
        }
        for (const z of [-0.781, 0.023, 0.84]) box(post, 0, 0.294, z, 0.633, 0.069, 0.192)
      } else {
        pool()
        if (river) {
          for (const [x, z, h] of [
            [-0.572, -0.612, 1.967],
            [0.596, -0.65, 1.495],
          ]) {
            orb(leaf, x, 0.29, z, 0.886, 0.362, 0.871)
            tree(x, z, h)
            for (const s of sides) {
              blossom(x + s * h * 0.205, h * (0.704 + s * 0.051), z + 0.147 * h, 0.088, 0xef466a)
              blossom(x - s * h * 0.141, h * 0.87, z - 0.142 * h, 0.082, 0xff779a)
            }
          }
          // Vermilion hump bridge, each balustrade follows the crown.
          const deck = (i) => 0.632 - i * i * 0.014
          for (let i = -4; i <= 4; i++) {
            const x = 0.247 * i
            box(trim, x, deck(i), 0.316, 0.251, 0.081, 0.626, 0, 0, -i * 0.104)
            for (const s of sides) {
              const z = 0.316 + s * 0.279
              if (i % 2 === 0) {
                box(0xc5392c, x, deck(i) + 0.138, z, 0.064, 0.378, 0.063)
                orb(gold, x, deck(i) + 0.343, z, 0.119)
              }
              if (i < 4)
                for (const dy of [-0.048, 0.26])
                  beam(
                    0xc5392c,
                    [x, deck(i) + dy, z],
                    [x + 0.247, deck(i + 1) + dy, z],
                    dy < 0 ? 0.109 : 0.05,
                  )
            }
          }
          for (const s of sides) pathLight(0.996 * s, 0.324, 0.906, 0.476)
          koi(-0.321, 0.841, 1, flag)
          koi(0.327, 0.775, -1, gold)
        } else {
          for (const [x, z, h] of [
            [-0.609, -0.526, 1.861],
            [0.688, -0.638, 1.229],
          ]) {
            orb(leaf, x, 0.313, z, 0.873, 0.419, 0.871)
            tree(x, z, h)
          }
          for (const [x, z] of [
            [-0.543, 0.597],
            [0.531, 0.131],
          ]) {
            ring(base, x, 0.23, z, 0.255, 0.104, 0.214, 7)
            tuft(x - 0.195, 0.251, z - 0.094, 0.132, 0.311, 5, leaf, 0x72dbad)
          }
          crane(-0.543, 0.597, 1, false)
          crane(0.531, 0.131, -1, true)
          ring(leaf, -0.183, 0.244, 0.906, 0.166, 0.025, 0.169, 8)
          blossom(-0.182, 0.331, 0.917, 0.093, 0xff96c0)
          pathLight(0.898, 0.215, 0.826, 0.614)
        }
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
      fence(1.007)
      // An open front, a back wall of feed stalls, and a centre aisle.
      for (const s of sides) {
        for (const y of [0.267, 0.471]) box(post, 1.044 * s, y, 0.479, 0.093, 0.083, 1.079)
        box(post, s * 0.944, 0.363, -0.565, 0.071, 0.06, 0.962)
        box(trim, s * 0.944, 0.634, -0.565, 0.087, 0.069, 0.962)
        const x = s * 0.57
        box(post, x, 0.236, -0.692, 0.575, 0.202, 0.358)
        box(trim, x, 0.333, -0.692, 0.611, 0.048, 0.407)
        for (const t of sides) {
          if (sky) tuft(x + t * 0.134, 0.349, -0.694, 0.154, 0.266, 6)
          else orb(snow ? 0xba4b33 : gold, x + t * 0.114, 0.373, -0.674, 0.314, 0.198, 0.324)
        }
        herd(0.497 * s, 0.461 - 0.071 * s, -s)
      }
      for (const y of [0.416, 0.817]) box(post, 0, y, -0.977, 1.833, 0.068, 0.069)
      box(post, 0, 1.046, 0.058, 1.795, 0.079, 0.121)
      for (const s of sides) {
        const x = s * 0.846
        box(dark, x, 0.896, 0.094, 0.125, 0.263, 0.116)
        opening(box, light, x, 0.894, 0.115, 0.133, 0.164, 0.132)
        box(trim, x, 0.786, 0.1, 0.143, 0.055, 0.161)
      }
      if (snow) {
        // The empty sled is stored upright under the back eave.
        for (const s of sides) {
          box(post, 0, 0.457 + s * 0.171, -1.093, 1.216, 0.066, 0.065)
          beam(post, [0.6, 0.457 + s * 0.171, -1.093], [0.793, 0.457 + s * 0.171, -1.034], 0.064)
          box(flag, 0, 0.466 + s * 0.081, -1.04, 0.971, 0.104, 0.055)
          box(trim, s * 0.437, 0.511, -1.039, 0.093, 0.637, 0.056)
          box(frost, s * 0.346, 1.104, 0.094, 0.586, 0.074, 0.117)
        }
      } else if (dune) {
        for (let i = -3; i <= 3; i++) {
          const x = i * 0.217
          box(i % 2 ? trim : flag, x, 0.671, -1.034, 0.215, 0.405, 0.055)
          orb(gold, x, 0.466, -1.03, 0.074)
          box(i % 2 ? ivory : roofColor, x, 0.937, 0.104, 0.216, 0.171, 0.054)
        }
      } else if (river) {
        // Curved wooden yoke and two drop bars on the rear rack.
        for (const s of sides) {
          const centre = [0, 0.712, -1.055]
          const bow = [s * 0.381, 0.537, -1.055]
          beam(trim, centre, bow, 0.081)
          beam(trim, bow, [s * 0.751, 0.689, -1.055], 0.081)
          box(post, s * 0.369, 0.611, -1.061, 0.062, 0.512, 0.136)
        }
      } else {
        for (const s of sides) {
          box(trim, s * 0.496, 0.699, -1.026, 0.047, 0.484, 0.056)
          ring(gold, s * 0.496, 0.436, -1.032, 0.119, 0.207, 0.036, 6)
          orb(flag, s * 0.496, 0.388, -1.04, 0.147)
        }
      }
      break
    case 'pavilion': {
      if (river) {
        // A sheltered game of Go. A rain chain drains into a jar at the corner.
        box(water, 0, 0.049, 0, 2.36, 0.098, 2.318)
        box(base, -0.057, 0.124, -0.174, 1.954, 0.248, 1.791)
        room(-0.057, 0.221, -0.174, 1.539, 1.428, 1.469, 0.537, true)
        for (const s of sides) {
          const x = -0.057 + s * 0.531
          for (const t of sides) box(post, x, 0.483, -0.174 + t * 0.321, 0.191, 0.285, 0.08)
          box(trim, x, 0.605, -0.174, 0.281, 0.083, 0.983)
          box(post, x + s * 0.149, 0.873, -0.174, 0.066, 0.069, 1.391)
          for (let j = -2; j <= 2; j++)
            box(post, x + s * 0.149, 0.707, -0.174 + j * 0.214, 0.033, 0.38, 0.046)
        }
        box(post, -0.057, 0.521, -0.167, 0.36, 0.341, 0.371)
        box(trim, -0.057, 0.716, -0.167, 0.606, 0.069, 0.608)
        for (let i = -2; i <= 2; i++) {
          box(dark, -0.057 + i * 0.115, 0.753, -0.167, 0.009, 0.011, 0.483)
          box(dark, -0.057, 0.754, -0.167 + i * 0.115, 0.48, 0.009, 0.009)
        }
        for (const [x, z] of [
          [-1, 1],
          [1, 1],
          [0, 1],
          [1, -1],
          [0, 0],
          [0, -1],
          [-1, 0],
        ])
          orb(
            (x + z) % 2 ? ivory : dark,
            -0.057 + x * 0.115,
            0.772,
            -0.167 + z * 0.115,
            0.101,
            0.056,
            0.096,
          )
        for (let i = 0; i < 3; i++)
          box(
            i === 1 ? trim : post,
            -0.057,
            0.106 + i * 0.0415,
            1.069 - i * 0.191,
            0.734,
            0.125 + i * 0.083,
            0.192,
          )
        terrace(-0.057, 0.344, -0.867, 1.478)
        vessel(0.915, 0.081, 0.649, 0.234, roofColor, 0.776)
        box(trim, 0.91, 1.135, 0.651, 0.024, 1.406, 0.026)
        for (let i = 0; i < 6; i++)
          ring(i % 2 ? trim : post, 0.912, 0.648 + i * 0.192, 0.651, 0.045, 0.089, 0.083, 6)
        ring(leaf, -0.737, 0.094, 0.911, 0.219, 0.024, 0.219, 8)
        blossom(-0.737, 0.182, 0.911, 0.102, 0xff94a8)
        tuft(0.995, 0.091, -0.606, 0.196, 0.547, 7)
        box(post, -0.799, 1.512, 0.631, 0.047, 0.353, 0.046)
        lamp(-0.799, 1.237, 0.631)
      } else if (dune) {
        // Breezy central passage, cushioned daybeds and a tea service.
        box(base, 0, 0.123, 0, 2.132, 0.246, 1.986)
        box(trim, 0, 0.254, 0, 2.171, 0.072, 2.034)
        rug(0, 0.287, 0.056, 0.838, 1.849)
        for (const z of [-1.083, 1.083]) box(trim, 0, 0.071, z, 1.141, 0.142, 0.318)
        corners((s, t) => {
          const x = s * 0.835,
            z = t * 0.766
          ring(post, x, 0.284, z, 0.171, 0.223, 0.159, 8)
          ring(wall, x, 0.473, z, 0.121, 1.111, 0.091, 8)
          ring(roofColor, x, 1.424, z, 0.151, 0.163, 0.169, 8)
          ring(trim, x, 1.561, z, 0.158, 0.127, 0.244, 8)
        })
        for (const s of sides) {
          const x = s * 0.698
          box(post, x, 0.407, 0, 0.436, 0.256, 1.309)
          box(flag, x, 0.56, 0, 0.464, 0.156, 1.219)
          box(post, s * 0.887, 0.645, 0, 0.125, 0.654, 1.374)
          box(trim, s * 0.874, 0.964, 0, 0.114, 0.045, 1.401)
          for (let j = -1; j <= 1; j++)
            box(j ? ivory : roofColor, s * 0.781, 0.763, j * 0.38, 0.144, 0.309, 0.304, 0, 0, -s * 0.267)
          box(wall, x, 1.63, 0, 0.494, 0.124, 1.706)
          // A row of carved arch segments springs from each capital.
          for (let j = 0; j < 10; j++) {
            const at = (i) => [0.687 * cos((PI * i) / 10), 1.178 + 0.466 * sin((PI * i) / 10), s * 0.756]
            beam(trim, at(j), at(j + 1), 0.119, 0.166)
          }
          box(dark, s * 0.575, 1.515, 0.729, 0.037, 0.38, 0.034)
          lamp(s * 0.575, 1.168, 0.729)
          for (let i = -2; i <= 2; i++)
            box(i % 2 ? flag : ivory, s * 0.866, 1.489, i * 0.255, 0.063, 0.234, 0.248)
        }
        roof(0, 1.68, 0, 2.166, 2.021, 0.738, true)
        ring(roofColor, -0.684, 0.289, 0.952, 0.142, 0.166, 0.197, 8)
        teaPot(-0.698, 0.451, 0.955, 0.112, trim)
        vessel(0.714, 0.269, 0.991, 0.18, roofColor)
      } else if (snow) {
        // Timber screens stop the wind. A sheltered stove backs onto the chimney.
        box(base, 0, 0.122, 0, 2.17, 0.244, 2.031)
        box(post, 0, 0.253, 0, 2.137, 0.062, 2.022)
        for (let j = 0; j < 6; j++) {
          const y = 0.391 + j * 0.212
          box(j % 2 ? wall : 0x925137, 0, y, -0.823, 1.897, 0.221, 0.159)
          for (const s of sides) box(j % 2 ? wall : 0x925137, s * 0.871, y, -0.249, 0.161, 0.207, 1.283)
        }
        for (const s of sides) {
          const x = s * 0.856
          box(post, x, 0.954, 0.738, 0.136, 1.376, 0.139)
          box(post, x, 1.583, 0, 0.166, 0.144, 1.93)
          beam(trim, [x, 1.207, 0.74], [x, 1.587, 0.352], 0.095)
          beam(trim, [s * 0.735, 0.44, -0.909], [s * 0.125, 1.435, -0.914], 0.085)
          box(post, s * 0.626, 0.419, -0.092, 0.352, 0.283, 1.125)
          box(trim, s * 0.626, 0.574, -0.092, 0.384, 0.095, 1.198)
          for (let j = -1; j <= 1; j++) {
            box(j ? flag : ivory, s * 0.648, 0.706 + j * 0.057, -0.269, 0.301, 0.059, 0.399)
            box(trim, s * 0.882, 0.528 + j * 0.098, 0.393, 0.104, 0.078, 0.147)
          }
          // A hot rescue beacon and cross on each wind screen.
          box(dark, s * 0.958, 0.955, -0.294, 0.054, 0.589, 0.593)
          box(flag, s * 0.985, 0.955, -0.294, 0.035, 0.498, 0.509)
          opening(box, ivory, s * 1.008, 0.955, -0.294, 0.027, 0.122, 0.383)
          for (const t of sides)
            opening(box, ivory, s * 1.008, 0.955 + t * 0.128, -0.294, 0.027, 0.136, 0.121)
        }
        box(dark, 0, 1.604, 0.722, 1.944, 0.193, 0.166)
        roof(0, 1.679, 0, 2.157, 2.131, 0.591)
        box(dark, 0, 0.571, -0.529, 0.557, 0.574, 0.438)
        box(base, 0, 0.872, -0.529, 0.633, 0.099, 0.487)
        opening(box, 0xff7823, 0, 0.594, -0.294, 0.383, 0.321, 0.036)
        for (let i = -1; i <= 1; i++) box(post, i * 0.11, 0.589, -0.259, 0.034, 0.353, 0.047)
        ring(dark, 0, 0.898, -0.528, 0.129, 1.921, 0.129, 9)
        ring(base, 0, 2.764, -0.528, 0.193, 0.103, 0.207, 9)
        ring(frost, 0, 2.839, -0.528, 0.239, 0.151, 0.092, 9)
        box(base, 0, 0.071, 1.111, 1.164, 0.142, 0.287)
        box(post, 0, 1.72, -0.985, 0.817, 0.146, 0.158)
        for (const s of sides) {
          beam(trim, [0, 2.19, -0.961], [s * 0.459, 1.772, -0.961], 0.054)
          beam(trim, [s * 0.152, 1.166, -0.94], [s * 0.076, 1.509, -0.941], 0.046)
        }
        stockpile(0, 0.191, -1.051, 1.116)
        box(base, 0, 0.098, -1.051, 1.246, 0.196, 0.463)
        oilLight(-0.922, 0.277, 0.911)
      } else {
        // Chimes are tuned to different lengths along the rear and side eaves.
        stepped(0, 0, 1.199, 3)
        room(0, 0.361, 0, 1.633, 1.49, 1.437, 0.782, true)
        for (const s of sides) {
          const x = s * 0.804
          box(post, x, 0.863, 0, 0.056, 0.069, 1.505)
          for (let j = -2; j <= 2; j++) box(trim, x, 0.673, j * 0.255, 0.046, 0.374, 0.051)
          box(post, x, 1.668, 0, 0.127, 0.089, 1.413)
          for (let j = -1; j <= 1; j++) {
            const z = j * 0.378,
              h = 0.223 + 0.062 * j * s
            box(dark, x, 1.49, z, 0.017, 0.312, 0.019)
            ring(trim, x, 1.437 - h, z, 0.041, h, 0.047, 6)
          }
          box(post, s * 0.731, 1.685, 0.836, 0.05, 0.307, 0.058)
          ring(gold, s * 0.731, 1.338, 0.836, 0.147, 0.253, 0.062, 7)
          orb(gold, s * 0.731, 1.299, 0.836, 0.127)
          box(flag, s * 0.731, 1.071, 0.86, 0.096, 0.401, 0.036, -0.139)
          box(gold, s * 0.731, 0.941, 0.881, 0.103, 0.027, 0.04, -0.139)
          oilLight(s * 0.533, 0.379, 0.824)
        }
        // A short rank at each front corner remains visible in plan view.
        box(post, 0, 1.669, 0.766, 1.602, 0.081, 0.103)
        for (const s of sides) {
          for (let i = 0; i < 3; i++) {
            const x = s * (0.369 + 0.109 * i),
              h = 0.196 + i * 0.086
            box(dark, x, 1.579, 0.796, 0.017, 0.188, 0.027)
            ring(i === 1 ? gold : 0x49c7ae, x, 1.501 - h, 0.795, 0.041, h, 0.047, 6)
            orb(trim, x, 1.496 - h, 0.794, 0.076)
          }
        }
        box(post, 0, 1.653, -0.708, 1.653, 0.11, 0.117)
        for (let j = -3; j <= 3; j++) {
          const h = 0.24 + 0.113 * Math.abs(j)
          box(trim, j * 0.19, 1.556, -0.702, 0.023, 0.188, 0.028)
          ring(j % 2 ? gold : 0x43baa7, j * 0.19, 1.466 - h, -0.702, 0.062, h, 0.059, 6)
        }
        ring(dark, 0, 0.491, 0.135, 0.334, 0.046, 0.331, 12)
        ring(flag, 0, 0.533, 0.135, 0.302, 0.109, 0.284, 12)
        ring(trim, 0, 0.639, 0.135, 0.251, 0.012, 0.242, 12)
      }
      break
    }
    case 'dock':
      if (river || dune) box(water, 0, 0.034, 0.239, 2.384, 0.067, 1.901)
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
        box(dark, 0, 0.787, 0.451, 0.028, 0.285, 0.031)
        for (let i = 0; i < 3; i++)
          box(base, 0, 0.0865 + i * 0.089, 0.877 - i * 0.162, 0.823, 0.173, 0.264)
        // Painted sliding doors, headlamps and grab rails. The two sheaves
        // carry a visible suspension wire in front of the snow hood.
        box(dark, 0, 1.946, 0.216, 2.483, 0.049, 0.049)
        for (const s of sides) {
          wheel(0.806 * s, 1.833, 0.227, 0.148, roofColor, 8)
          box(post, 0.805 * s, 1.961, 0.202, 0.079, 0.326, 0.074)
          box(trim, 0.806 * s, 1.853, 0.338, 0.069, 0.088, 0.159)
          box(dark, s * 0.163, 0.94, 0.467, 0.041, 0.964, 0.031)
          box(roofColor, s * 0.343, 0.743, 0.451, 0.27, 0.26, 0.036)
          opening(orb, light, s * 0.352, 0.741, 0.478, 0.143)
          box(trim, s * 0.372, 0.669, -0.31, 0.172, 0.064, 0.037)
          box(post, s * 0.547, 0.28, 0.832, 0.071, 0.56, 0.074)
          box(base, s * 0.547, 0.044, 0.832, 0.132, 0.088, 0.136)
          beam(roofColor, [s * 0.546, 0.552, 0.87], [s * 0.614, 0.782, 0.099], 0.068)
          beam(dark, [s * 0.611, 0.789, 0.103], [s * 0.727, 0.266, 0.045], 0.065)
          for (let i = 0; i < 3; i++)
            box(trim, s * 0.213, 0.174 + i * 0.089, 0.968 - i * 0.162, 0.319, 0.024, 0.053)
          box(dark, s * 0.92, 0.447, -0.966, 0.058, 0.321, 0.064)
        }
        box(dark, 0, 0.961, 0.472, 0.34, 0.036, 0.039)
        box(roofColor, 0, 0.693, -0.319, 0.363, 0.241, 0.056)
        box(frost, 0, 0.694, -0.349, 0.161, 0.165, 0.034, 0, 0, PI / 4)
        box(dark, 0, 1.831, 0.178, 0.256, 0.082, 0.34)
        crate(-0.416, 0.296, -0.761, 0.334)
        crate(-0.045, 0.296, -0.765, 0.292)
        for (let i = 0; i < 3; i++)
          box(roofColor, 0.432 + 0.067 * i, 0.609, -0.751, 0.044, 0.639, 0.094, 0.317)
        box(dark, 0.499, 0.478, -0.698, 0.281, 0.066, 0.106)
      } else {
        room(-0.33, 0.26, -0.562, 1.108, 0.623, 0.946, 0.397, true)
        crate(0.689, 0.294, -0.519)
        if (river) {
          box(dark, 0, 0.112, 0.724, 1.474, 0.151, 0.454)
          box(post, 0, 0.264, 0.724, 1.726, 0.203, 0.557)
          for (const s of sides) {
            beam(dark, [s * 0.52, 0.147, 0.724], [s * 1.002, 0.381, 0.724], 0.184, 0.447)
            for (let i = 0; i < 3; i++)
              box(trim, s * 0.69, 0.382, 0.724 + i * 0.085 - 0.09, 0.269, 0.055, 0.054)
            for (const t of sides)
              box(dark, -0.17 + s * 0.371, 0.531, 0.724 + t * 0.244, 0.051, 0.312, 0.045)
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
          // Bamboo stays hold the curved cover; a sculling oar trails in
          // the water beyond it, pivoting on the pin at the raised stern.
          for (const x of [-0.538, -0.179, 0.184]) {
            const arch = (i) => [x, 0.516 + 0.271 * cos(i * 0.54), 0.726 + 0.342 * sin(i * 0.54)]
            for (let i = -3; i < 3; i++) beam(dark, arch(i), arch(i + 1), 0.035)
          }
          for (const s of sides) {
            beam(trim, [0.961 * s, 0.405, 0.121], [0.885 * s, 0.488, 0.506], 0.041)
            ring(trim, 0.956 * s, 0.376, 0.122, 0.098, 0.049, 0.09, 7)
            box(frost, 0.702 * s, 0.068, 1.123, 0.398, 0.012, 0.029)
          }
          box(post, -0.708, 0.557, 0.946, 0.067, 0.375, 0.067)
          beam(trim, [-0.421, 0.925, 0.853], [-1.017, 0.309, 1.097], 0.049)
          beam(dark, [-0.985, 0.346, 1.089], [-1.198, 0.092, 1.181], 0.089, 0.157)
          oilLight(0.72, 0.406, 0.718)
          box(post, -0.33, 0.644, -0.876, 1.097, 0.079, 0.081)
          buoy(-0.33, 0.646, -0.944, 0.216)
          box(dark, -0.853, 1.038, -0.085, 0.045, 0.231, 0.047)
          lamp(-0.853, 0.851, -0.085)
        } else if (sky) {
          // A cloud clipper in its twin lifting forks, with a fan of
          // rigid silk sails above an enamelled bird's-head prow.
          for (const s of sides) {
            box(base, s * 0.563, 0.135, 0.181, 0.241, 0.265, 1.544)
            box(trim, s * 0.563, 0.29, 0.582, 0.212, 0.098, 0.693)
            box(post, s * 0.563, 0.422, 0.622, 0.158, 0.22, 0.282)
            beam(trim, [0, 0.433, 0.641], [s * 0.953, 0.736, 0.641], 0.183, 0.262)
            box(gold, 0, 0.747, 0.64 + s * 0.231, 1.459, 0.081, 0.071)
            for (let i = 0; i < 5; i++) {
              const x = 0.49 - i * 0.178
              const a = [x, 0.667, 0.648 + s * 0.226],
                b = [x - 0.273, 0.787, 0.648 + s * 0.494]
              const tip = [x - 0.432, 1.121 - i * 0.092, 0.648 + s * 0.607]
              const edges = [
                [x - 0.224, 0.673, 0.648 + s * 0.327],
                [x + 0.101, 0.72, 0.648 + s * 0.35],
              ]
              if (s > 0) edges.reverse()
              blade(roofColor, i % 2 ? 0x84fff1 : frost, a, b, ...edges, tip)
              beam(trim, a, b, 0.03)
              beam(trim, b, tip, 0.029)
            }
          }
          box(dark, 0, 0.569, 0.64, 1.306, 0.141, 0.288)
          box(post, 0, 0.663, 0.64, 1.529, 0.181, 0.449)
          beam(post, [0.578, 0.659, 0.644], [0.879, 1.068, 0.644], 0.139, 0.178)
          orb(gold, 0.891, 1.085, 0.644, 0.357, 0.348, 0.323)
          beam(trim, [0.949, 1.074, 0.644], [1.185, 1.019, 0.644], 0.074, 0.128)
          for (const s of sides) {
            opening(orb, dark, 0.959, 1.117, 0.644 + s * 0.123, 0.065)
            beam(flag, [0.831, 1.145, 0.644 + s * 0.067], [0.683, 1.311, 0.644 + s * 0.116], 0.065)
          }
          oilLight(-0.802, 0.76, 0.641)
          const mast = [0.286, 0.759, 0.635]
          box(dark, 0.286, 1.52, 0.635, 0.054, 1.613, 0.054)
          orb(trim, 0.286, 2.34, 0.635, 0.126)
          for (let i = 0; i < 6; i++) {
            const edge = (j) => [0.262 - 0.945 * sin(j * 0.25), 2.293 - j * 0.204, 0.635]
            const p = edge(i),
              q = edge(i + 1)
            const fold = [(p[0] + q[0]) * 0.49, 1.592 - i * 0.071, 0.773]
            const tint = i % 2 ? flag : 0x4abee0
            tri(tint, mast, p, fold)
            tri(tint, mast, fold, q)
            tri(tint, p, q, fold)
            tri(tint, q, p, mast)
            beam(trim, mast, p, 0.027)
            beam(gold, p, q, 0.039)
          }
          beam(trim, mast, [-0.681, 1.064, 0.635], 0.042)
          box(post, -0.329, 0.624, -0.855, 1.106, 0.081, 0.056)
          for (let i = -1; i <= 1; i++) box(flag, -0.329 + i * 0.279, 0.752, -0.884, 0.153, 0.409, 0.024)
        } else {
          // Flat-bottomed salt lighter with a hoist. The next load is
          // already hanging over the open hold, clear of the stacked bags.
          box(dark, 0, 0.134, 0.731, 1.981, 0.148, 0.714)
          for (const s of sides) {
            box(post, 0, 0.25, 0.731 + s * 0.343, 2.117, 0.192, 0.061)
            box(trim, 0, 0.358, 0.731 + s * 0.343, 2.176, 0.056, 0.084)
            box(post, s * 0.986, 0.283, 0.731, 0.075, 0.248, 0.656, 0, 0, -s * 0.249)
            for (let i = -3; i <= 3; i++)
              box(dark, i * 0.279, 0.247, 0.731 + s * 0.379, 0.067, 0.176, 0.032)
            beam(trim, [s * 0.957, 0.482, 0.12], [s * 0.989, 0.392, 0.441], 0.033)
          }
          ring(ivory, -0.564, 0.206, 0.718, 0.392, 0.547, 0.124, 7)
          ring(frost, -0.564, 0.737, 0.718, 0.133, 0.122, 0, 7)
          for (let i = 0; i < 3; i++) {
            const x = i === 2 ? 0.042 : i * 0.275 - 0.106
            const y = i === 2 ? 0.522 : 0.31
            box(0xffe1b2, x, y, 0.713, 0.281, 0.225, 0.487)
            for (const s of sides) box(roofColor, x, y, 0.713 + s * 0.147, 0.288, 0.233, 0.044)
          }
          box(dark, 0.713, 1.032, -0.005, 0.105, 1.527, 0.107)
          box(post, 0.712, 1.703, 0.371, 0.103, 0.114, 1.042)
          beam(trim, [0.708, 1.069, 0], [0.708, 1.708, 0.576], 0.104)
          box(dark, 0.712, 1.392, 0.731, 0.035, 0.632, 0.035)
          wheel(0.711, 1.686, 0.818, 0.158, roofColor, 8)
          for (const s of sides)
            beam(post, [0.712, 1.099, 0.731], [0.712 + s * 0.175, 0.81, 0.731], 0.042)
          crate(0.71, 0.496, 0.729, 0.351)
          box(post, 0.707, 1.579, 0.793, 0.402, 0.064, 0.079)
          oilLight(-0.957, 0.49, 0.129)
          pennant(-0.931, 0.345, -0.943, 1.659)
          box(post, 0.925, 1.622, 0.127, 0.508, 0.089, 0.067)
          lamp(1.094, 1.437, 0.133)
          box(post, -0.333, 1.055, -0.847, 1.078, 0.092, 0.066)
          for (let i = 0; i < 3; i++)
            box(flag, -0.335 + (i - 1) * 0.24, 0.866, -0.847, 0.191, 0.472 - (i % 2) * 0.057, 0.034)
        }
      }
      break
    case 'forge':
      room(-0.314, 0, -0.556, 1.248, 0.896, 1.221, 0.459, true)
      chimney(0.724, -0.576, 2.321)
      box(base, 0.524, 0.4155, 0.026, 1.026, 0.831, 0.961)
      box(dark, 0.508, 0.46, 0.518, 0.645, 0.525, 0.044)
      opening(box, 0xf44b21, 0.503, 0.4, 0.549, 0.496, 0.395, 0.043)
      for (let i = -1; i <= 1; i++) {
        opening(ring, light, 0.505 + 0.125 * i, 0.221, 0.576, 0.094, i ? 0.242 : 0.374, 0, 6)
        box(dark, 0.507 + i * 0.147, 0.331, 0.665, 0.034, 0.324, 0.042)
      }
      box(dark, 0.506, 0.232, 0.663, 0.671, 0.065, 0.067)
      box(post, 0.51, 0.119, 0.563, 0.753, 0.238, 0.284)
      box(trim, 0.512, 0.789, 0.554, 0.867, 0.077, 0.148)
      for (const s of sides) {
        box(dark, 0.511 + s * 0.407, 0.706, 0.377, 0.087, 0.207, 0.401)
        box(post, 0.721, 1.942 + s * 0.111, -0.572, 0.407, 0.072, 0.414)
      }
      // Cast-iron register on the flue side, kept clear of the tools.
      box(dark, 1.036, 0.453, 0.021, 0.04, 0.522, 0.543)
      opening(box, 0xcf492d, 1.062, 0.429, 0.021, 0.023, 0.391, 0.452)
      for (let i = -1; i <= 1; i++) box(post, 1.077, 0.461, 0.024 + i * 0.141, 0.043, 0.481, 0.059)
      for (const s of sides) {
        box(trim, 1.041, 0.448 + s * 0.276, 0.029, 0.129, 0.062, 0.617)
        for (let n = 0; n < 4; n++)
          box(post, 0.724 + s * 0.18, 0.973 + n * 0.225, -0.579 + 0.063 * (n % 2), 0.024, 0.097, 0.161)
      }
      // Rear workbench with a wall rail and suspended shop tools.
      bench(-0.307, 0.136, -0.73, 1.054, 0.369)
      box(dark, -0.315, 1.026, -0.975, 1.268, 0.067, 0.069)
      for (let i = -1; i <= 1; i++) {
        const x = -0.312 + 0.328 * i
        box(trim, x, 0.844, -0.965, 0.047, 0.412, 0.057)
        box(i ? base : flag, x, 0.686, -0.965, 0.216, 0.106, 0.107)
      }
      if (dune) {
        // Copper kettle with a gooseneck spout and a bent bail handle.
        const copper = 0xd0763e
        ring(dark, -0.585, 0, 0.529, 0.449, 0.208, 0.385, 8)
        ring(copper, -0.585, 0.206, 0.529, 0.247, 0.329, 0.396)
        ring(copper, -0.585, 0.532, 0.529, 0.396, 0.23, 0.231)
        ring(trim, -0.585, 0.758, 0.529, 0.267, 0.081, 0.113)
        orb(copper, -0.585, 0.881, 0.529, 0.151)
        for (let i = 0; i < 8; i++) {
          const p = (a) => [-0.585 + 0.33 * cos(a), 0.63 + 0.596 * sin(a), 0.529]
          beam(dark, p((i * PI) / 8), p(((i + 1) * PI) / 8), 0.063)
        }
        beam(copper, [-0.815, 0.494, 0.61], [-1.11, 0.641, 0.741], 0.125)
        beam(copper, [-1.11, 0.641, 0.741], [-1.149, 0.873, 0.801], 0.106)
        ring(trim, -1.148, 0.871, 0.801, 0.098, 0.056, 0.119, 8)
        for (const x of [0.175, 0.741]) {
          for (let i = 0; i < (x < 0.5 ? 2 : 4); i++)
            ring(i % 2 ? trim : copper, x, 0.106 * i, 0.936, 0.147, 0.146, 0.244, 8)
          ring(dark, x, x < 0.5 ? 0.251 : 0.463, 0.936, 0.184, 0.009, 0.184, 8)
        }
      } else {
        ring(post, -0.593, 0, 0.494, 0.277, 0.439, 0.252, 8)
        ring(dark, -0.593, 0.263, 0.494, 0.272, 0.062, 0.272, 8)
        box(dark, -0.622, 0.546, 0.498, 0.327, 0.223, 0.263)
        box(base, -0.633, 0.679, 0.494, 0.662, 0.133, 0.341)
        box(dark, -0.635, 0.748, 0.492, 0.7, 0.045, 0.356)
        if (sky) {
          // Sword tangs sit in a two-rail rack. The centre blade rises
          // above the others, so the forge reads at thumbnail scale.
          for (const s of sides) {
            box(post, 0.479 + s * 0.526, 0.319, 0.923, 0.087, 0.631, 0.099)
            box(trim, 0.477 + s * 0.524, 0.069, 0.913, 0.148, 0.138, 0.459)
          }
          for (const y of [0.159, 0.564]) box(dark, 0.48, y, 0.914, 1.116, 0.082, 0.148)
          for (let i = -1; i <= 1; i++) {
            const x = 0.478 + i * 0.348,
              h = i ? 0.637 : 0.934
            box(flag, x, 0.396, 0.943, 0.092, 0.541, 0.081)
            box(gold, x, 0.686, 0.943, 0.294, 0.079, 0.127)
            box(i ? frost : 0x83f3e3, x, 0.704 + h / 2, 0.944, 0.146, h, 0.073)
            box(leaf, x, 0.682 + h / 2, 0.987, 0.033, h * 0.83, 0.026)
            ring(i ? frost : 0x83f3e3, x, 0.701 + h, 0.944, 0.079, 0.172, 0, 4)
          }
          vessel(-0.922, 0, 0.973, 0.187, leaf)
        } else if (snow) {
          // Split fuel at the hearth, hammer resting on the anvil.
          stockpile(0.767, 0, 0.933, 0.762)
          stockpile(0.681, 0, -0.985, 0.76)
          box(trim, -0.618, 0.839, 0.494, 0.125, 0.175, 0.133)
          beam(post, [-0.619, 0.843, 0.489], [-0.969, 1.329, 0.351], 0.084)
          box(base, -0.982, 1.364, 0.339, 0.437, 0.202, 0.241, 0, 0, 0.578)
          box(dark, -0.985, 1.366, 0.341, 0.148, 0.219, 0.255, 0, 0, 0.578)
          box(frost, 0.528, 0.844, 0.003, 1.022, 0.058, 0.927)
        } else {
          // Ship nails cooling in a jig and a rivet being headed.
          box(post, 0.411, 0.13, 0.978, 1.164, 0.26, 0.381)
          for (let i = 0; i < 6; i++) {
            const x = -0.044 + i * 0.183,
              h = 0.473 + 0.085 * (i % 3)
            box(dark, x, 0.202 + h / 2, 0.977, 0.057, h, 0.056)
            ring(i % 2 ? trim : base, x, 0.185 + h, 0.977, 0.083, 0.062, 0.083, 6)
          }
          box(0xe9602f, -0.549, 0.809, 0.506, 0.577, 0.084, 0.086)
          box(base, -0.713, 0.941, 0.504, 0.238, 0.184, 0.176)
          beam(post, [-0.714, 0.953, 0.506], [-1.078, 1.303, 0.29], 0.067)
        }
      }
      break
    case 'tent': {
      if (river || sky) {
        // Open bays: no solid cylinder behind the curtains. The theatre has
        // a steep striped canopy, while the traveller's yurt has a low crown.
        const n = river ? 12 : 8
        const at = (i, r, y) => [r * sin((turn * i) / n), y, r * cos((turn * i) / n) - 0.081]
        const apothem = 0.96 * cos(PI / n)
        const width = 1.92 * sin(PI / n)
        const high = river ? 1.357 : 1.214
        ring(post, 0, 0, -0.081, 1.051, 0.159, 1.051, n)
        ring(trim, 0, 0.156, -0.081, 1.077, 0.073, 1.068, n)
        for (let i = 0; i < n; i++) {
          const angle = (turn * (i + 0.5)) / n
          const rim = at(i, 1.141, high)
          const edge = at(i + 1, 1.141, high)
          const knee = at(i, 0.61, river ? 1.596 : 1.581)
          const next = at(i + 1, 0.61, river ? 1.596 : 1.581)
          const tint = river ? (i % 2 ? flag : ivory) : i % 2 ? roofColor : 0x88d6c1
          quad(tint, rim, edge, next, knee)
          quad(tint, knee, next, edge, rim)
          beam(trim, rim, knee, 0.032)
          beam(river ? post : gold, rim, edge, 0.069)
          if (river) {
            const peak = [0, 2.087, -0.081]
            tri(tint, knee, next, peak)
            tri(tint, peak, next, knee)
            beam(trim, knee, peak, 0.027)
          }
          if (i === 0 || i === n - 1) continue
          const point = (r, y) => at(i + 0.5, r, y)
          box(
            wall,
            ...point(apothem, 0.23 + (high - 0.194) / 2),
            width + 0.004,
            high - 0.194,
            0.057,
            0,
            angle,
          )
          for (const y of [0.363, high - 0.112])
            box(roofColor, ...point(apothem + 0.031, y), width, 0.073, 0.033, 0, angle)
          if (i % 2 === 1) {
            box(post, ...point(apothem + 0.032, 0.808), width * 0.72, 0.429, 0.056, 0, angle)
            opening(box, light, ...point(apothem + 0.063, 0.807), width * 0.562, 0.314, 0.028, 0, angle)
            for (const s of sides) {
              const [x, y, z] = point(apothem + 0.083, 0.813)
              box(
                trim,
                x + s * 0.068 * cos(angle),
                y,
                z - s * 0.068 * sin(angle),
                0.024,
                0.316,
                0.029,
                0,
                angle,
              )
            }
          } else {
            box(flag, ...point(apothem + 0.039, 0.822), 0.222, 0.222, 0.046, 0, angle, PI / 4)
            box(gold, ...point(apothem + 0.062, 0.822), 0.103, 0.103, 0.034, 0, angle, PI / 4)
          }
        }
        for (let i = 1; i < n; i++) {
          box(post, ...at(i, 0.961, high / 2), 0.067, high, 0.067)
          beam(post, at(i, 0.96, high - 0.09), at(i, 1.139, high), 0.064)
        }
        if (river) {
          ring(trim, 0, 2.012, -0.081, 0.158, 0.106, 0.088, 8)
          pennant(0, 2.093, -0.081, 0.636)
          box(post, 0, 0.118, 0.823, 1.913, 0.236, 0.662)
          box(trim, 0, 0.239, 0.823, 1.974, 0.067, 0.699)
          box(flag, 0, 0.088, 1.17, 1.058, 0.176, 0.206)
          // Two brightly painted rod puppets performing under the valance.
          box(dark, 0, 0.807, 0.514, 1.445, 1.134, 0.087)
          box(trim, 0, 1.299, 0.794, 1.922, 0.123, 0.413)
          for (const s of sides) {
            const x = s * 0.26,
              c = s > 0 ? 0x28a7a4 : 0xe94f43
            box(post, s * 0.786, 0.791, 0.871, 0.103, 1.072, 0.108)
            beam(flag, [s * 0.599, 1.267, 0.931], [s * 0.728, 0.707, 0.955], 0.238, 0.148)
            beam(flag, [s * 0.735, 0.761, 0.952], [s * 0.569, 0.284, 0.951], 0.223, 0.142)
            box(gold, 0.713 * s, 0.718, 0.968, 0.277, 0.069, 0.156)
            box(post, x, 0.396, 0.869, 0.045, 0.338, 0.054)
            ring(c, x, 0.368, 0.862, 0.173, 0.342, 0.081, 8)
            ring(trim, x, 0.392, 0.862, 0.173, 0.055, 0.153, 8)
            orb(ivory, x, 0.799, 0.863, 0.332, 0.341, 0.293)
            for (const t of sides) {
              const hand = [x + t * 0.176, 0.651 + s * t * 0.117, 0.936]
              beam(c, [x, 0.621, 0.877], hand, 0.086)
              orb(ivory, ...hand, 0.113)
              orb(dark, x + t * 0.051, 0.812, 0.971, 0.053, 0.069, 0.056)
              orb(gold, x + t * 0.143, 0.944, 0.871, 0.101)
            }
            ring(dark, x, 0.875, 0.862, 0.164, 0.131, 0.093, 8)
            orb(c, x, 1.016, 0.861, 0.134)
            ring(post, s * 0.984, 0, 0.506, 0.121, 0.376, 0.101, 8)
            ring(flag, s * 0.984, 0.363, 0.506, 0.18, 0.269, 0.187, 10)
            ring(ivory, s * 0.984, 0.624, 0.506, 0.196, 0.052, 0.196, 10)
            for (const y of [0.393, 0.601]) ring(gold, s * 0.984, y, 0.506, 0.19, 0.026, 0.191, 10)
            beam(trim, [s * 1.078, 0.674, 0.354], [s * 0.962, 0.684, 0.684], 0.032)
            orb(post, s * 0.96, 0.683, 0.678, 0.07)
            box(post, s * 0.902, 1.224, 0.864, 0.041, 0.191, 0.043)
            lamp(s * 0.902, 0.996, 0.859)
          }
          for (let j = -3; j <= 3; j++) orb(flag, j * 0.203, 1.226, 1.014, 0.299, 0.205, 0.131)
        } else {
          // A translucent clerestory, a map between paired floor cushions.
          ring(trim, 0, 1.537, -0.081, 0.642, 0.097, 0.612, n)
          opening(ring, light, 0, 1.613, -0.081, 0.461, 0.218, 0.433, n)
          for (let i = 0; i < n; i++) box(post, ...at(i, 0.457, 1.722), 0.054, 0.259, 0.054)
          ring(gold, 0, 1.806, -0.081, 0.638, 0.092, 0.632, n)
          ring(roofColor, 0, 1.881, -0.081, 0.63, 0.241, 0.221, n)
          ring(trim, 0, 2.094, -0.081, 0.233, 0.078, 0.134, n)
          orb(flag, 0, 2.241, -0.081, 0.326, 0.366, 0.326)
          ring(gold, 0, 2.337, -0.081, 0.118, 0.316, 0, 8)
          box(base, 0, 0.085, 0.943, 1.291, 0.17, 0.48)
          box(trim, 0, 0.189, 0.902, 1.293, 0.08, 0.426)
          rug(0, 0.227, 0.222, 1.012, 1.217)
          ring(dark, 0, 0.264, 0.378, 0.211, 0.21, 0.184, 8)
          ring(post, 0, 0.464, 0.378, 0.414, 0.063, 0.419, 10)
          box(ivory, 0, 0.54, 0.388, 0.599, 0.031, 0.307)
          for (const s of sides) {
            box(0x399d95, s * 0.121, 0.559, 0.389, 0.115, 0.014, 0.098, 0, 0.56)
            box(trim, s * 0.266, 0.566, 0.401, 0.054, 0.061, 0.343)
            box(flag, s * 0.544, 0.311, 0.239, 0.332, 0.177, 0.446)
            box(post, s * 0.683, 0.774, 0.628, 0.08, 1.146, 0.081)
            box(post, s * 0.779, 1.194, 0.709, 0.319, 0.068, 0.114)
            box(trim, s * 0.892, 1.059, 0.708, 0.048, 0.237, 0.053)
            lamp(s * 0.892, 0.829, 0.708)
            beam(flag, [s * 0.434, 1.177, 0.721], [s * 0.643, 0.68, 0.737], 0.144, 0.073)
            beam(flag, [s * 0.654, 0.72, 0.739], [s * 0.618, 0.254, 0.723], 0.122, 0.068)
            box(gold, s * 0.639, 0.695, 0.747, 0.171, 0.068, 0.067)
          }
          for (let i = -1; i <= 1; i++) {
            const x = i * 0.29
            ring(post, x, 0.226, -0.418, 0.093, 0.237, 0.124, 7)
            ring(trim, x, 0.444, -0.418, 0.135, 0.039, 0.142, 7)
            ring(leaf, x, 0.478, -0.418, 0.116, 0.051, 0.116, 7)
            ring(ivory, x, 0.528, -0.418, 0.041, 0.057, 0.04, 6)
          }
          box(roofColor, 0, 1.218, 0.765, 1.54, 0.095, 0.407)
          box(gold, 0, 1.176, 0.953, 1.584, 0.041, 0.061)
          opening(box, 0x49d6cc, 0, 1.221, 0.977, 0.203, 0.202, 0.041, 0, 0, PI / 4)
        }
      } else if (dune) {
        // Double-peaked caravan pavilion. Woven panels dip between the masts.
        rug(0, 0, 0, 2.167, 1.942)
        const sag = (i) => 1.987 - 0.37 * (1 - (i / 4) ** 2)
        for (let i = -4; i <= 4; i++) {
          for (const s of sides) {
            const side = (j, k) => [j * 0.264, sag(j) - k * 0.403, s * k * 0.998]
            beam(trim, side(i, 0), side(i, 1), 0.034)
            if (i === 4) continue
            const a = side(i, 0),
              b = side(i + 1, 0),
              c = side(i + 1, 1),
              d = side(i, 1)
            const tint = i % 2 ? flag : ivory
            quad(tint, a, b, c, d)
            quad(tint, d, c, b, a)
            beam(post, d, c, 0.059)
            const bottom = [(i + 0.5) * 0.264, (c[1] + d[1]) / 2 - 0.154, s * 0.998]
            tri(roofColor, d, c, bottom)
            tri(roofColor, bottom, c, d)
            orb(gold, ...bottom, 0.053)
          }
        }
        for (const s of sides) {
          box(post, s * 1.051, 1.022, 0, 0.096, 2.044, 0.093)
          ring(gold, s * 1.051, 2.018, 0, 0.115, 0.247, 0.017, 7)
          for (const t of sides) {
            const tip = [s * 1.055, 1.584, t * 0.998]
            box(post, s * 1.054, 0.813, t * 0.998, 0.079, 1.626, 0.081)
            beam(trim, tip, [s * 1.212, 0.063, t * 1.151], 0.026)
            ring(post, s * 1.212, 0, t * 1.151, 0.044, 0.151, 0.046, 6)
          }
          box(flag, s * 1.062, 0.644, 0, 0.053, 0.903, 1.945)
          for (let j = -2; j <= 2; j++)
            box(gold, s * 1.092, 0.641, j * 0.342, 0.03, 0.193, 0.193, PI / 4)
          box(roofColor, s * 1.05, 1.091, 0, 0.098, 0.082, 2.057)
          for (let i = -4; i <= 4; i++)
            box(i % 2 ? trim : ivory, s * 1.061, 0.176, i * 0.208, 0.05, 0.145, 0.113)
          box(post, s * 0.824, 1.384, 0.981, 0.045, 0.241, 0.042)
          lamp(s * 0.824, 1.12, 0.981)
          for (let i = 0; i < 3; i++) {
            const z = -0.662 + i * 0.355,
              h = 1.012 - i * 0.146
            ring([flag, roofColor, 0xe78224][i], s * 0.761, 0.033, z, 0.163, h, 0.165, 8)
            for (const v of [0.155, h - 0.134]) ring(trim, s * 0.761, v, z, 0.17, 0.058, 0.172, 8)
            ring(post, s * 0.761, h + 0.026, z, 0.069, 0.073, 0.065, 6)
          }
          vessel(s * 0.738, 0.029, 0.539, 0.207, roofColor)
        }
        counter(0, 0.038, 0.569, 0.858, 0.584)
        for (let i = -1; i <= 1; i++) {
          const x = i * 0.262
          ring(gold, x, 0.575, 0.563, 0.114, 0.053, 0.128, 7)
          orb([0x67dab3, 0xf25837, 0x637bcc][i + 1], x, 0.694, 0.563, 0.249, 0.246, 0.248)
        }
        box(trim, 0, 0.845, -0.96, 2.084, 0.089, 0.083)
        box(roofColor, 0, 0.554, -0.94, 1.116, 0.645, 0.059)
        for (let j = -2; j <= 2; j++)
          box(ivory, j * 0.207, 0.553, -0.944, 0.131, 0.131, 0.099, 0, 0, PI / 4)
      } else {
        // Ridge tent. Keep the flaps tied back to reveal the expedition cot.
        box(post, 0, 0.081, -0.221, 2.104, 0.162, 1.748)
        box(frost, 0, 0.161, -0.233, 2.123, 0.067, 1.747)
        const pitch = Math.atan2(1.469, 1.017)
        for (const s of sides) {
          box(flag, s * 0.508, 0.909, -0.241, 1.867, 0.078, 1.843, 0, 0, -s * pitch)
          box(frost, s * 0.247, 1.356, -0.238, 1.003, 0.069, 1.882, 0, 0, -s * pitch)
          for (const z of [-1.119, 0.632]) {
            beam(post, [s * 1.029, 0.163, z], [0, 1.676, z], 0.094)
            beam(trim, [s * 0.396, 1.158, z], [s * 1.163, 0.047, z], 0.023)
            box(post, s * 1.161, 0.077, z, 0.074, 0.154, 0.079)
          }
          beam(roofColor, [s * 0.058, 1.547, 0.635], [s * 0.719, 0.643, 0.65], 0.161, 0.114)
          beam(roofColor, [s * 0.715, 0.694, 0.649], [s * 0.534, 0.209, 0.652], 0.166, 0.101)
          box(trim, s * 0.708, 0.655, 0.683, 0.226, 0.077, 0.083)
        }
        box(frost, 0, 1.677, -0.221, 0.19, 0.159, 1.961)
        // Base band, light slits and belted canvas visible from the trail.
        for (const s of sides) {
          const side = (t, z) => [s * (1.061 - t * 1.017), 0.207 + t * 1.469, z]
          for (const z of [-0.824, 0.318]) {
            beam(trim, side(0.036, z), side(0.853, z), 0.044)
            box(post, ...side(0.216, z), 0.054, 0.154, 0.136, 0, 0, s * (PI / 2 - pitch))
          }
          box(roofColor, ...side(0.248, -0.278), 0.044, 0.38, 0.723, 0, 0, s * (PI / 2 - pitch))
          opening(box, light, ...side(0.25, -0.278), 0.058, 0.258, 0.599, 0, 0, s * (PI / 2 - pitch))
          for (const z of [-0.382, -0.184])
            box(post, ...side(0.251, z), 0.073, 0.312, 0.051, 0, 0, s * (PI / 2 - pitch))
        }
        // End canvas and a survey flag.
        const a = [-1.029, 0.184, -1.099],
          b = [1.029, 0.184, -1.099],
          c = [0, 1.672, -1.099]
        tri(roofColor, a, b, c)
        tri(roofColor, c, b, a)
        pennant(0, 1.718, -0.371, 0.628)
        box(post, 0, 0.779, -1.111, 0.827, 0.322, 0.038)
        opening(box, light, 0, 0.791, -1.137, 0.677, 0.211, 0.039)
        for (let j = -1; j <= 1; j++) box(trim, j * 0.178, 0.789, -1.166, 0.026, 0.217, 0.026)
        box(roofColor, -0.317, 0.274, -0.325, 0.608, 0.163, 1.338)
        box(ivory, -0.311, 0.399, -0.793, 0.487, 0.104, 0.302)
        box(flag, -0.311, 0.347, 0.088, 0.616, 0.107, 0.503)
        box(post, 0.365, 0.45, -0.654, 0.471, 0.533, 0.42)
        oilLight(0.337, 0.711, -0.587)
        // Open, divided sample case and pickaxe by the entrance.
        box(base, 0, 0.062, 0.929, 2.03, 0.124, 0.557)
        box(post, 0.561, 0.21, 0.942, 0.772, 0.185, 0.409)
        for (let i = -1; i <= 1; i++) {
          box(trim, 0.559 + i * 0.238, 0.299, 0.939, 0.228, 0.045, 0.386)
          box(ivory, 0.559 + i * 0.238, 0.243, 1.155, 0.13, 0.06, 0.019)
          for (let j = 0; j <= i + 1; j++)
            box(dark, 0.517 + i * 0.238 + j * 0.042, 0.243, 1.165, 0.017, 0.04, 0.016)
          orb(
            [0x8198a2, 0x4badb3, 0xd88838][i + 1],
            0.559 + i * 0.238,
            0.375,
            0.943,
            0.226,
            0.213,
            0.266,
          )
        }
        box(post, -0.683, 0.205, 0.967, 0.452, 0.177, 0.371)
        oilLight(-0.691, 0.291, 0.992)
        beam(post, [0.992, 0.114, 0.827], [0.612, 1.179, 0.686], 0.069)
        for (const s of sides) {
          const bend = [0.61 + s * 0.198, 1.168 + s * 0.068, 0.687]
          beam(dark, [0.612, 1.179, 0.686], bend, 0.082)
          beam(base, bend, [0.61 + s * 0.331, 1.078 + s * 0.122, 0.694], 0.054)
        }
        orb(trim, 0.61, 1.186, 0.696, 0.124)
      }
      break
    }
    case 'beacon': {
      // Four very different supports share one rotating optical assembly.
      if (river) {
        // Striped pilot light with a little keeper's house at the tide line.
        box(water, 0, 0.037, 0, 2.356, 0.074, 2.213)
        stepped(0, 0, 0.899)
        for (let i = 0; i < 5; i++) {
          const r = 0.65 - 0.056 * i,
            y = 0.26 + 0.444 * i
          ring(i % 2 ? 0xc83830 : wall, 0, y, 0, r, 0.444, r - 0.056, 8)
          for (const s of sides) {
            box(dark, 0, y + 0.231, s * (r - 0.034), 0.155, 0.254, 0.059)
            opening(box, 0x466068, 0, y + 0.231, s * (r - 0.002), 0.097, 0.18, 0.021)
            box(trim, 0, y + 0.231, s * (r + 0.009), 0.108, 0.028, 0.024)
          }
        }
        box(base, 0.447, 0.137, 0.531, 1.164, 0.274, 0.962)
        box(wall, 0.432, 0.636, 0.534, 1.032, 0.785, 0.813)
        doorway(0.235, 0.272, 0.937, 0.601, 0.326)
        latch(0.235, 0.56, 0.937)
        for (const s of sides) box(post, 0.432 + s * 0.49, 0.637, 0.933, 0.083, 0.819, 0.081)
        opening(box, 0x306674, 0.95, 0.651, 0.563, 0.035, 0.336, 0.341)
        for (const s of sides) box(trim, 0.973, 0.651, 0.563 + s * 0.074, 0.025, 0.331, 0.027)
        buoy(0.681, 0.678, 0.964, 0.175)
        box(dark, 0.427, 1.014, 0.531, 1.201, 0.124, 1.032)
        ring(post, 0.427, 1.046, 0.531, 0.278, 0.21, 0.128, 6)
        for (const s of sides) {
          box(roofColor, 0.427 + s * 0.305, 1.174, 0.531, 0.722, 0.105, 1.056, 0, 0, -s * 0.376)
          box(post, 0.427 + s * 0.305, 1.156, 1.061, 0.722, 0.068, 0.053, 0, 0, -s * 0.376)
          for (let i = 0; i < 6; i++)
            box(
              0x487984,
              0.427 + s * 0.305,
              1.221,
              0.073 + i * 0.183,
              0.718,
              0.039,
              0.03,
              0,
              0,
              -s * 0.376,
            )
        }
        box(dark, 0.427, 1.318, 0.531, 0.118, 0.106, 1.122)
        for (const s of sides) {
          ring(dark, -0.853, 0, s * 0.708, 0.085, 0.512, 0.066, 8)
          ring(trim, -0.853, 0.421, s * 0.708, 0.08, 0.048, 0.083, 8)
          box(frost, -0.622, 0.074, s * 0.962, 0.446, 0.014, 0.031)
        }
      } else if (dune) {
        // Crenellated watch fort carrying a copper fire basket.
        box(base, 0, 0.129, 0, 1.947, 0.258, 1.901)
        box(wall, 0, 0.802, 0, 1.601, 1.209, 1.505)
        doorway(0, 0.24, 0.752, 0.711, 0.548)
        latch(0, 0.581, 0.752)
        for (let i = 0; i < 2; i++)
          box(base, 0, 0.064 + i * 0.11, 1.069 - i * 0.191, 0.826, 0.127 + i * 0.22, 0.252)
        for (const s of sides) {
          for (const t of sides) {
            beam(base, [s * 0.839, 0.254, t * 0.747], [s * 0.669, 1.383, t * 0.621], 0.243, 0.249)
            box(dark, s * 0.798, 0.848, t * 0.227, 0.064, 0.391, 0.129)
            opening(box, 0x387492, s * 0.834, 0.848, t * 0.227, 0.023, 0.316, 0.072)
          }
          box(post, 0.514 * s, 1.261, 0.825, 0.089, 0.086, 0.304)
          lamp(0.514 * s, 1.064, 0.93)
          for (let i = -2; i <= 2; i++) {
            box(wall, i * 0.371, 1.503, s * 0.821, 0.211, 0.247, 0.173)
            if (Math.abs(i) < 2) box(wall, s * 0.789, 1.503, i * 0.402, 0.172, 0.247, 0.219)
          }
        }
        box(post, 0, 1.321, 0, 1.863, 0.145, 1.838)
        box(trim, 0, 1.394, 0, 1.882, 0.063, 1.862)
        ladder(0, 0.25, -0.93, 1.471)
        box(trim, 0, 0.717, -0.831, 0.352, 0.059, 0.187)
        ring(base, 0, 1.412, 0, 0.747, 0.998, 0.508, 8)
        for (let i = 0; i < 8; i++) {
          const a = (i * PI) / 4
          box(roofColor, 0.628 * sin(a), 1.901, 0.628 * cos(a), 0.169, 0.173, 0.067, 0, a, PI / 4)
        }
        ring(dark, 0, 2.275, 0, 0.567, 0.193, 0.706, 8)
        ring(trim, 0, 2.344, 0, 0.658, 0.052, 0.694, 8)
      } else if (snow) {
        // Open steel trestle, climbing ladder and a warm snow patrol hut.
        box(base, 0, 0.125, 0, 1.844, 0.25, 1.743)
        box(frost, 0, 0.253, 0, 1.919, 0.103, 1.804)
        box(wall, 0, 0.694, 0, 1.233, 0.843, 1.175)
        doorway(0, 0.302, 0.587, 0.681, 0.389)
        latch(0, 0.629, 0.587)
        for (let i = 0; i < 3; i++)
          box(base, 0, 0.056 + i * 0.049, 1.108 - i * 0.197, 0.661, 0.108 + i * 0.098, 0.221)
        box(roofColor, 0, 1.105, 0, 1.564, 0.139, 1.482)
        box(frost, 0, 1.211, 0, 1.613, 0.079, 1.541)
        corners((s, t) => {
          beam(0xb52c28, [s * 0.776, 0.247, t * 0.732], [s * 0.396, 2.494, t * 0.38], 0.123)
          for (const y of [0.457, 0.998, 1.834]) {
            const k = (y - 0.247) / 2.247
            box(ivory, s * (0.776 - 0.38 * k), y, t * (0.732 - 0.352 * k), 0.163, 0.141, 0.159)
          }
          const a = [s * 0.607, 1.245, t * 0.574]
          beam(base, a, [-s * 0.407, 2.473, t * 0.387], 0.069)
          beam(trim, a, [s * 0.403, 2.473, -t * 0.399], 0.051)
        })
        for (const s of sides) {
          opening(box, light, s * 0.614, 0.729, 0, 0.044, 0.404, 0.485)
          box(dark, s * 0.643, 0.729, 0, 0.039, 0.407, 0.044)
          box(post, s * 0.643, 0.729, 0, 0.043, 0.045, 0.491)
          box(frost, s * 0.636, 0.508, 0, 0.133, 0.075, 0.598)
          box(flag, -0.447, 0.736, 0.644, 0.067, 0.95, 0.054, 0, 0, 0.289 * s)
        }
        ladder(0, 0.287, -0.627, 2.272)
        box(post, 0, 1.844, 0, 1.125, 0.095, 1.101)
        box(dark, 0, 1.897, -0.568, 0.364, 0.085, 0.113)
        box(post, 0.394, 1.006, 0.645, 0.053, 0.229, 0.07)
        lamp(0.394, 0.842, 0.667)
      } else {
        // A lotus on a pierced stem. Golden ribs pick up the star above.
        stepped(0, 0, 0.936)
        ring(post, 0, 0.247, 0, 0.488, 0.465, 0.233, 8)
        ring(trim, 0, 0.655, 0, 0.304, 0.151, 0.294, 8)
        ring(roofColor, 0, 0.781, 0, 0.241, 1.468, 0.156, 8)
        for (const y of [0.946, 1.674, 2.025]) ring(gold, 0, y, 0, 0.253, 0.052, 0.276, 8)
        for (let i = 0; i < 8; i++) {
          const a = (i * PI) / 4
          const at = (r, h, d = 0) => [r * sin(a) + d * cos(a), h, r * cos(a) - d * sin(a)]
          for (const j of [0, 1]) {
            const y = j ? 1.754 : 0.247
            blade(
              j ? roofColor : post,
              j ? 0x58cfba : flag,
              at(j ? 0.135 : 0.412, y),
              at(j ? 0.644 : 0.726, y + 0.393),
              at(j ? 0.556 : 0.622, y + 0.443, 0.26),
              at(j ? 0.556 : 0.622, y + 0.443, -0.26),
              at(j ? 0.955 : 0.822, y + 0.862),
            )
            beam(gold, at(j ? 0.644 : 0.726, y + 0.393), at(j ? 0.955 : 0.822, y + 0.862), 0.035)
          }
          if (!(i % 2)) {
            beam(trim, at(0.203, 1.967), at(0.687, 1.269), 0.05)
            beam(trim, at(0.202, 0.663), at(0.687, 1.269), 0.05)
            opening(orb, light, ...at(0.677, 1.269), 0.214, 0.308, 0.214)
          }
        }
        ring(post, 0, 2.053, 0, 0.215, 0.462, 0.617, 8)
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
      opening(ring, light, 0, 2.657, 0, 0.242, 0.647, 0.239, 12)
      for (const y of [2.6105, 3.2925]) ring(trim, 0, y, 0, 0.434, 0.061, 0.437, 12)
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
          for (let i = 0; i < 6; i++)
            opening(box, ivory, 0, 2.724 + i * 0.102, side * 0.296, 0.317, 0.039, 0.078)
          for (const k of sides) box(trim, side * 0.151, 2.982, k * 0.312, 0.032, 0.621, 0.06)
        }
      })
      corners((s, t) => box(post, s * 0.354, 2.987, t * 0.354, 0.063, 0.722, 0.061))
      if (dune) {
        ring(trim, 0, 3.318, 0, 0.604, 0.11, 0.581, 8)
        ring(dark, 0, 3.406, 0, 0.298, 0.311, 0.519, 8)
        ring(gold, 0, 3.668, 0, 0.524, 0.061, 0.543, 8)
        for (let i = 0; i < 8; i++) {
          const a = (PI * i) / 4
          const p = (r, y) => [sin(a) * r, y, cos(a) * r]
          beam(post, p(0.311, 3.397), p(0.582, 3.873), 0.057)
          orb(trim, ...p(0.582, 3.861), 0.087)
          opening(
            ring,
            i % 2 ? 0xff581b : 0xff9d21,
            ...p(0.307, 3.721),
            0.167,
            i % 2 ? 0.417 : 0.59,
            0,
            6,
          )
        }
        opening(ring, 0xffdd56, 0, 3.726, 0, 0.285, 0.761, 0, 7)
      } else if (sky) {
        ring(trim, 0, 3.324, 0, 0.719, 0.064, 0.705, 8)
        ring(roofColor, 0, 3.381, 0, 0.742, 0.299, 0.123, 8)
        ring(gold, 0, 3.635, 0, 0.212, 0.112, 0.115, 8)
        for (let i = 0; i < 8; i++) {
          const a = (i * PI) / 4
          const p = (r, y) => [sin(a) * r, y, cos(a) * r]
          beam(gold, p(0.713, 3.361), p(0.891, 3.546), 0.064)
          beam(gold, p(0.735, 3.384), p(0.133, 3.684), 0.036)
        }
        for (const s of sides) {
          beam(gold, [0, 4.417, 0], [s * 0.384, 4.046, 0], 0.055)
          beam(gold, [0, 3.707, 0], [s * 0.384, 4.046, 0], 0.055)
        }
        opening(orb, light, 0, 4.054, 0, 0.462, 0.72, 0.456)
        box(trim, 0, 4.054, 0, 0.721, 0.054, 0.091)
      } else {
        cap(0, 3.331, 0, 0.657)
        if (snow) {
          ring(0xb52c28, 0, 3.646, 0, 0.464, 0.124, 0.377, 8)
          box(dark, 0, 4.141, 0, 0.061, 0.378, 0.062)
          for (const s of sides) box(flag, s * 0.229, 4.251, 0, 0.429, 0.128, 0.056)
          box(0xc53726, 0.447, 4.251, 0, 0.185, 0.185, 0.071, 0, 0, PI / 4)
        }
      }
      break
    }
    case 'bath':
      pool()
      if (dune) {
        // Four spouts feed the cistern. Each stream clears the central plinth.
        stepped(0, 0, 0.545, 3)
        ring(roofColor, 0, 0.374, 0, 0.328, 0.119, 0.254)
        ring(trim, 0, 0.48, 0, 0.211, 0.777, 0.135)
        for (let i = 0; i < 3; i++)
          ring(i % 2 ? gold : roofColor, 0, 1.126 + 0.078 * i, 0, 0.248, 0.079, 0.296)
        ring(roofColor, 0, 1.351, 0, 0.221, 0.213, 0.58, 12)
        ring(trim, 0, 1.54, 0, 0.613, 0.106, 0.639, 12)
        ring(water, 0, 1.645, 0, 0.574, 0.021, 0.575, 12)
        ring(gold, 0, 1.659, 0, 0.143, 0.134, 0.079)
        ring(water, 0, 1.79, 0, 0.066, 0.212, 0.041)
        orb(0xa3eafe, 0, 2.019, 0, 0.146)
        for (let i = 0; i < 4; i++) {
          const at = (r, y) => [r * sin((i * PI) / 2), y, r * cos((i * PI) / 2)]
          for (const [r, y, w] of [
            [0.546, 1.658, 0.087],
            [0.647, 1.639, 0.121],
          ]) {
            const [x, , z] = at(r, y)
            ring(gold, x, y - 0.082, z, w, 0.133, w, 6)
          }
          const points = [
            [0.544, 1.679],
            [0.744, 1.669],
            [0.81, 1.585],
            [0.836, 1.348],
            [0.837, 0.249],
          ]
          for (let j = 1; j < points.length; j++)
            beam(0x56d2de, at(...points[j - 1]), at(...points[j]), 0.073)
          const [x, y, z] = at(0.837, 0.253)
          orb(frost, x, y, z, 0.174, 0.091, 0.174)
          ripple(x, z, 0.136)
        }
        for (const s of sides) {
          pathLight(s * 0.934, 0.218, 0.93, 0.419)
          vessel(s * 0.847, 0.232, -0.816, 0.202, post)
        }
      } else if (river) {
        // Feeding jetty with a long-handled landing net and bait bucket.
        for (const x of [-0.954, -0.346]) {
          for (const z of [-0.92, 0.064]) ring(post, x, 0.163, z, 0.066, 0.474, 0.071, 6)
          box(dark, x, 0.395, -0.436, 0.078, 0.083, 1.321)
        }
        for (let i = 0; i < 7; i++)
          box(i % 2 ? trim : 0xc48748, -0.651, 0.464, -1.019 + 0.19 * i, 0.696, 0.086, 0.179)
        ring(post, -0.641, 0.503, -0.405, 0.141, 0.299, 0.185, 8)
        ring(trim, -0.641, 0.741, -0.405, 0.195, 0.046, 0.204, 8)
        for (let i = 0; i < 7; i++)
          orb(gold, -0.641 + 0.116 * cos(i), 0.804, -0.405 + 0.118 * sin(i), 0.114)
        const net = (a, b) => [-0.526 + 0.194 * a, 1.38 + 0.289 * b, -0.884]
        beam(post, [-0.928, 0.505, -0.896], net(-0.446, -0.902), 0.06)
        for (let i = 0; i < 12; i++) {
          const a = (i * turn) / 12,
            b = ((i + 1) * turn) / 12
          beam(trim, net(cos(a), sin(a)), net(cos(b), sin(b)), 0.045)
        }
        for (const s of [-0.58, 0, 0.58]) {
          const t = Math.sqrt(1 - s * s)
          beam(ivory, net(-t, s), net(t, s), 0.019)
          beam(ivory, net(s, -t), net(s, t), 0.019)
        }
        for (const [x, z, r] of [
          [0.68, -0.732, 0.271],
          [0.318, -0.541, 0.194],
          [-0.723, 0.776, 0.224],
        ]) {
          ring(leaf, x, 0.246, z, r, 0.025, r, 8)
          blossom(x, 0.327, z, 0.095, 0xff8f9e)
        }
        tuft(-0.003, 0.219, -0.894, 0.274, 0.733, 9)
        for (let i = 0; i < 3; i++) {
          const x = -0.125 + 0.152 * i
          const h = 1.076 - 0.116 * i
          beam(leaf, [x, 0.221, -0.944], [x, h, -0.951], 0.033)
          orb(post, x, h, -0.943, 0.097, 0.29, 0.097)
        }
        koi(-0.541, 0.412, 1, 0xe34c28)
        koi(0.177, 0.724, -1, gold)
        koi(0.54, 0.124, -1, 0xe34c28)
        koi(0.065, -0.162, 1, 0xff9523)
        pathLight(-0.932, 0.603, 0.057, 0.675)
      } else if (snow) {
        // Hot-water spout and separate dry bench, towels, bath pail.
        tree(-0.671, -0.625, 1.783)
        for (let i = 0; i < 7; i++) {
          const x = -0.819 + i * 0.274
          const z = -0.774 + 0.079 * sin(2 * i)
          const h = 0.593 + 0.146 * sin(i * 1.7)
          orb(base, x, 0.356, z, 0.493, h, 0.488)
          orb(frost, x, 0.336 + h * 0.399, z, 0.34, 0.193, 0.331)
        }
        for (let i = 0; i < 4; i++) box(post, -0.333 + i * 0.245, 0.936, -0.944, 0.227, 1.327, 0.084)
        for (const y of [0.708, 1.501]) box(trim, 0.034, y, -0.956, 1.05, 0.084, 0.117)
        box(frost, 0.033, 1.612, -0.941, 1.023, 0.095, 0.173)
        box(dark, 0.047, 0.652, -0.632, 0.204, 0.616, 0.21)
        box(trim, 0.047, 1.003, -0.484, 0.259, 0.216, 0.469)
        box(0x78d8eb, 0.047, 0.595, -0.227, 0.162, 0.703, 0.107)
        ripple(0.047, -0.227, 0.202)
        for (const s of sides) {
          for (const z of [-0.449, 0.624]) beam(post, [s * 0.87, 0.228, z], [s * 0.87, 0.454, z], 0.113)
          for (let j = -1; j <= 1; j++)
            box(trim, s * 0.829 + j * 0.151, 0.477, 0.142, 0.141, 0.084, 1.352)
        }
        for (let j = 0; j < 3; j++)
          box(j % 2 ? flag : ivory, 0.807, 0.559 + 0.081 * j, 0.392, 0.344, 0.084, 0.479)
        vessel(-0.828, 0.515, 0.431, 0.163, post, 0.932)
        pathLight(-0.834, 0.514, -0.166, 0.493)
        // Two rising curls of steam, rooted in the surface froth.
        for (const s of sides) {
          const x = 0.07 + s * 0.283
          const at = (j) => [x + 0.056 * sin(j), 0.247 + (0.081 + 0.013 * s) * j, 0.157]
          orb(frost, x, 0.245, 0.157, 0.243, 0.096, 0.138)
          for (let i = 0; i < 8; i++) beam(frost, at(i), at(i + 1), 0.067 - i * 0.005)
        }
      } else {
        // A pair of tempered blades rest in the stone slots of the bath.
        for (const s of sides) {
          const x = 0.427 * s
          ring(base, x, 0.221, 0.092, 0.221, 0.255, 0.134, 7)
          ring(trim, x, 0.424, 0.092, 0.163, 0.046, 0.147, 7)
          ripple(x, 0.084, 0.307)
          const at = (y) => [x + s * 0.134 * (y - 0.38), y, 0.092]
          const h = s > 0 ? 1.771 : 1.417
          beam(frost, at(0.402), at(h), 0.144, 0.072)
          for (const z of [0.047, 0.135])
            beam(0x4cafce, [at(0.655)[0], 0.655, z], [at(h)[0], h, z], 0.033, 0.024)
          box(gold, ...at(h), 0.507, 0.084, 0.127, 0, 0, -s * 0.134)
          for (const t of sides) {
            const p = at(h)
            beam(gold, [p[0] + 0.204 * t, h, p[2]], [p[0] + 0.293 * t, h + 0.105, p[2]], 0.063)
          }
          beam(post, at(h), at(h + 0.343), 0.106)
          for (let j = 1; j <= 3; j++)
            box(trim, ...at(h + 0.088 * j), 0.119, 0.022, 0.119, 0, 0, -s * 0.134)
          orb(gold, ...at(h + 0.374), 0.203)
          orb(flag, ...at(h + 0.379), 0.113, 0.111, 0.227)
          pathLight(0.884 * s, 0.226, 0.888, 0.481)
        }
        for (let j = -2; j <= 2; j++) {
          const x = j * 0.342,
            h = 0.743 + 0.305 * Math.abs(j)
          ring(base, x, 0.214, -0.719, 0.212, h - 0.22, 0.161, 6)
          ring(0x6eeadf, x, h - 0.035, -0.719, 0.146, 0.355, 0, 6)
          tuft(x, 0.237, -0.441, 0.177, 0.316, 6, leaf, 0x81e0ad)
        }
        ring(leaf, 0, 0.244, 0.771, 0.23, 0.026, 0.238, 8)
        blossom(0, 0.336, 0.771, 0.118, 0xff9ec8)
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
      gathering()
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
