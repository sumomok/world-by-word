import * as THREE from 'three'
import { finishModel } from './town-surfaces.js'

const { PI, sin, cos, ceil, abs, min, max } = Math
const sides = [-1, 1]
const paint = (color, surface = 'stone') => [surface, new THREE.Color(color)]
const shade = ([kind, color], brightness) => [kind, color.clone().multiplyScalar(brightness)]
const ashlar = paint(0x858a86),
  coping = paint(0xb4b6aa),
  ivory = paint(0xe2dcc7)
const grout = paint(0x555c5a),
  lime = paint(0xe7e4d6),
  timber = paint(0x643724)
const cinnabar = paint(0x94442a),
  red = paint(0xb83520),
  bronze = paint(0x926134)
const gold = paint(0xe6b45c, 'tile'),
  gilt = paint(0xffda8d, 'tile')
const glaze = paint(0x36575b, 'tile'),
  ridge = paint(0x537473, 'tile'),
  ink = paint(0x233134, 'tile')
const paper = paint(0xc3935b, 'window'),
  silk = paint(0xe9441c, 'window')
const lift = ([x, y, z], h) => [x, y + h, z]

// All positions are baked in the landmark frame. Reuse the town's world-scale
// stone and glaze textures and batch even the smallest mouldings by surface.
function workshop(separate) {
  let current = 'base'
  function section(name) {
    current = name
  }
  const batches = {}
  let X = 0,
    Y = 0,
    Z = 0,
    C = 1,
    S = 0
  function place(x, y, z, angle, draw) {
    const old = [X, Y, Z, C, S]
    X += C * x + S * z
    Y += y
    Z += C * z - S * x
    C = old[3] * cos(angle) - old[4] * sin(angle)
    S = old[4] * cos(angle) + old[3] * sin(angle)
    draw()
    ;[X, Y, Z, C, S] = old
  }
  function faces(w, d, draw) {
    for (const s of sides) {
      place(0, 0, (s * d) / 2, s > 0 ? 0 : PI, () => draw(w, s))
      place((s * w) / 2, 0, 0, (s * PI) / 2, () => draw(d, 2 * s))
    }
  }
  function polygon([kind, c], a, b, d, e) {
    const { positions, colors } = (batches[kind] ??= { positions: [], colors: [] })
    if (separate) {
      const spans = (batches[kind].spans ??= [])
      if (spans.at(-1)?.name !== current) spans.push({ name: current, start: positions.length / 3 })
    }
    const vertex = ([x, y, z]) => {
      const damp = kind === 'stone' ? min(1, 0.73 + 1.24 * max(0, y + Y)) : 1
      positions.push(X + C * x + S * z, Y + y, Z + C * z - S * x)
      colors.push(c.r * damp, c.g * damp, c.b * damp)
    }
    vertex(a)
    vertex(b)
    vertex(d)
    if (e) {
      vertex(d)
      vertex(e)
      vertex(a)
    }
  }
  function box(c, x, y, z, w, h, d) {
    const a = x - w / 2,
      b = x + w / 2,
      u = y - h / 2,
      v = y + h / 2,
      f = z + d / 2,
      g = z - d / 2
    const p = [a, u, f],
      q = [b, u, f],
      r = [b, u, g],
      s = [a, u, g]
    const P = [a, v, f],
      Q = [b, v, f],
      R = [b, v, g],
      U = [a, v, g]
    polygon(c, p, q, Q, P)
    polygon(c, q, r, R, Q)
    polygon(c, r, s, U, R)
    polygon(c, s, p, P, U)
    polygon(c, P, Q, R, U)
    polygon(c, s, r, q, p)
  }
  // A continuous series of beams can share open ends along a swept path.
  function beam(c, a, b, width) {
    const v = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)).normalize()
    const n = abs(v.y) < 0.98 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1)
    const u = n
      .cross(v)
      .normalize()
      .multiplyScalar(width / 2)
    const w = v.cross(u)
    const corner = (p, i, j) => [
      p[0] + i * u.x + j * w.x,
      p[1] + i * u.y + j * w.y,
      p[2] + i * u.z + j * w.z,
    ]
    const offset = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
    const bottom = offset.map(([i, j]) => corner(a, i, j)),
      top = offset.map(([i, j]) => corner(b, i, j))
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      polygon(c, bottom[i], bottom[j], top[j], top[i])
    }
  }
  function drum(c, x, y, z, r, h, t = r, n = 8, offset = PI / n) {
    const low = [x, y, z],
      high = [x, y + h, z]
    const rim = (i, r, y) => {
      const a = (2 * PI * i) / n + offset
      return [x + r * sin(a), y, z + r * cos(a)]
    }
    for (let i = 0; i < n; i++) {
      const a = rim(i, r, y),
        b = rim(i + 1, r, y),
        d = rim(i + 1, t, y + h),
        e = rim(i, t, y + h)
      polygon(c, low, b, a)
      polygon(c, a, b, d, e)
      polygon(c, high, e, d)
    }
  }
  function finish(type) {
    const group = finishModel(type, batches, 'real')
    if (separate)
      for (const mesh of group.children) mesh.geometry.userData.spans = batches[mesh.name].spans
    const glass = group.getObjectByName('window')
    if (glass) glass.material.userData.nightGlow = 0xffaf5a
    return group
  }
  return { place, faces, polygon, box, beam, drum, finish, section, separate }
}

// Original centreline drawings in a 10-unit square. The two plaques work
// offline and survive glTF export without a system font or a text texture.
const strokes = {
  镇: [
    '10 02',
    '12 32',
    '13 33',
    '05 35',
    '23 29 38',
    '41 91',
    '60 63',
    '43 83 87 47 43',
    '45 85',
    '46 86',
    '37 97',
    '58 39',
    '78 99',
  ],
  海: [
    '00 12',
    '03 14',
    '07 18',
    '40 24',
    '32 92',
    '43 83 89 79',
    '43 38 98',
    '25 95',
    '54 65',
    '56 67',
  ],
  陈: ['01 21 14 26 17', '01 09', '32 92', '60 35 95', '63 69 59', '47 38', '87 99'],
  塘: [
    '04 34',
    '21 26',
    '07 36',
    '61 72',
    '92 42 45 39',
    '44 84 86 56',
    '35 95',
    '62 66',
    '57 97 99 59 57',
  ],
  关: ['21 32', '71 62', '13 83', '53 55 47 19', '05 95', '55 77 99'],
  李: ['12 92', '50 54', '52 34 05', '52 74 95', '25 75 56 59 49', '07 97'],
  府: ['41 52', '92 22 26 19', '53 35', '45 49', '55 95', '73 79 69', '56 67'],
}

function plaque({ box, polygon }, text, y, z, h) {
  const w = h * (text.length * 0.97 + 0.56)
  box(timber, 0, y, z, w + 0.06, h + 0.06, 0.1)
  box(gold, 0, y, z + 0.048, w, h, 0.025)
  box(ink, 0, y, z + 0.065, w - 0.047, h - 0.042, 0.022)
  for (let i = 0; i < text.length; i++) {
    const x = (i - text.length / 2 + 0.5) * 0.97 * h
    for (const stroke of strokes[text[i]]) {
      let prev
      for (const p of stroke.split(' ')) {
        const a = x + (Number(p[0]) - 4.5) * h * 0.079,
          b = y + (4.5 - Number(p[1])) * h * 0.079
        if (prev) {
          const [u, v] = prev
          const t = (h * 0.027) / Math.hypot(a - u, b - v),
            dx = (a - u) * t,
            dy = (b - v) * t
          const f = z + 0.079
          polygon(
            gilt,
            [u - dx + dy, v - dy - dx, f],
            [a + dx + dy, b + dy - dx, f],
            [a + dx - dy, b + dy + dx, f],
            [u - dx - dy, v - dy + dx, f],
          )
        }
        prev = [a, b]
      }
    }
  }
}

function lantern({ drum }, x, y, z, s = 1) {
  drum(bronze, x, y - 0.14 * s, z, 0.014 * s, 0.15 * s, 0.014 * s, 5)
  drum(gold, x, y - 0.16 * s, z, 0.075 * s, 0.044 * s)
  drum(silk, x, y - 0.37 * s, z, 0.068 * s, 0.055 * s, 0.116 * s)
  drum(silk, x, y - 0.32 * s, z, 0.116 * s, 0.122 * s)
  drum(silk, x, y - 0.2 * s, z, 0.116 * s, 0.055 * s, 0.068 * s)
  drum(gold, x, y - 0.39 * s, z, 0.064 * s, 0.031 * s)
  drum(red, x, y - 0.49 * s, z, 0.025 * s, 0.1 * s, 0.014 * s, 5)
}

function pennant({ drum, polygon }, x, y, z, h, dir) {
  drum(timber, x, y, z, 0.036, h, 0.023)
  drum(gold, x, y + h - 0.055, z, 0.068, 0.15, 0.019)
  const p = (t, v) => [
    x + dir * t * h * 0.36,
    y + h - 0.1 - h * (0.048 * sin(t * PI) + v * (0.31 - 0.08 * t + 0.024 * cos(t * PI * 4))),
    z + 0.11 * sin(t * 6),
  ]
  for (let i = 0; i < 8; i++) {
    const start = i / 8,
      end = (i + 1) / 8
    for (const [a, b, c] of [
      [0, 0.1, gold],
      [0.1, 0.85, red],
      [0.85, 1, bronze],
    ]) {
      const face = [p(start, a), p(end, a), p(end, b), p(start, b)]
      polygon(c, ...face)
      polygon(c, ...face.reverse())
    }
  }
}

// Sweep the two long hipped faces and both returns through the same rings.
// Interleaved high and low ridges produce glazed tile fluting. The upward
// hook of an eave blends into the pitch without a seam at the hip.
function roof({ polygon, beam, box, drum, section, separate }, y, w, d, h, ornate = true, name) {
  const cap = max(0.16, (w - d * 0.81) * 0.5)
  const crown = 0.048
  function at(face, t, u, groove = 0) {
    const a = w / 2 + (cap - w / 2) * t,
      b = d / 2 + (crown - d / 2) * t
    const j = u * 2 - 1
    const up = (0.07 + 0.18 * h) * (1 - t) ** 3 * j ** 6
    const v = y + h * (0.48 * t + 0.52 * t * t) + up + groove * (1 - 0.83 * t)
    if (face === 0) return [a * j, v, b]
    if (face === 1) return [a, v, -b * j]
    if (face === 2) return [-a * j, v, -b]
    return [-a, v, b * j]
  }
  const pitch = ornate ? 0.18 : 0.25,
    steps = ornate ? 4 : 3
  for (let s = 0; s < 4; s++) {
    const split = name && separate
    const strip = (i) => section(name + ':' + s + (i ? ':' + i : ''))
    const n = 2 * ceil((s % 2 ? d : w) / pitch)
    const row = (t) => Array.from({ length: n + 1 }, (_, i) => at(s, t, i / n, i % 2 ? 0 : 0.027))
    let a = row(0)
    for (let j = 0; j < steps; j++) {
      const b = row((j + 1) / steps)
      for (let i = 0; i < n; i++) {
        if (split) {
          // A truss bay carries a continuous strip of tile. The underside
          // follows the same strip rather than a fan back to the roof centre.
          const band = Math.floor(i / 12)
          strip(band)
          const lo = lift(a[i], -0.106),
            hi = lift(a[i + 1], -0.106)
          const l = lift(b[i], -0.106),
            r = lift(b[i + 1], -0.106)
          polygon(timber, hi, lo, l, r)
          if (i % 12 === 0) polygon(timber, lo, a[i], b[i], l)
          if (i % 12 === 11 || i === n - 1) polygon(timber, hi, r, b[i + 1], a[i + 1])
          if (j === steps - 1) polygon(timber, l, b[i], b[i + 1], r)
        }
        const tone = 0.84 + 0.04 * ((j * 7 + (i >> 1) * 5 + s) % 9)
        polygon(shade(glaze, tone), a[i], a[i + 1], b[i + 1], b[i])
        if (j === 0) {
          const low = at(s, 0, i / n, -0.052),
            high = at(s, 0, (i + 1) / n, -0.052)
          polygon(ink, low, high, a[i + 1], a[i])
          const p = lift(low, -0.041),
            q = lift(high, -0.041)
          polygon(i % 2 ? bronze : gold, p, q, high, low)
          if (!split) polygon(timber, q, p, [0, y - 0.113, 0])
          if (name && i % 2 === 0) {
            // Round end caps alternate with the drip tiles. Each rosette is
            // stored in its own truss strip, including the return faces.
            const du = cos((PI * s) / 2)
            const dv = sin((PI * s) / 2)
            const radial = (k, distance, depth) => {
              const t = (k * PI) / 4
              const r = distance * cos(t)
              return [
                low[0] + r * du + depth * dv,
                low[1] + 0.021 + distance * sin(t),
                low[2] - r * dv + depth * du,
              ]
            }
            for (let k = 0; k < 8; k++)
              polygon(
                k % 2 ? ridge : glaze,
                radial(0, 0, 0.042),
                radial(k, 0.052, 0.006),
                radial(k + 1, 0.052, 0.006),
              )
          }
        }
      }
      if (split) strip(0)
      const r = a[0],
        t = b[0]
      beam(ridge, lift(r, 0.026), lift(t, 0.026), 0.088)
      a = b
    }
    const [x, v, z] = at(s, 0, 0)
    const tip = [x * 0.996, v + 0.18, z * 0.996]
    beam(gold, [x, v + 0.018, z], tip, 0.049)
    if (ornate) {
      drum(gold, x * 0.986, v - 0.176, z * 0.986, 0.048, 0.1, 0.023, 6)
      drum(bronze, x * 0.986, v - 0.107, z * 0.986, 0.012, 0.125, 0.012, 5)
    }
  }
  if (name) section(name + ':ridge')
  const high = y + h
  if (!name || !separate) {
    box(ink, 0, high, 0, cap * 2 + 0.1, 0.13, 0.146)
    box(ridge, 0, high + 0.078, 0, cap * 2 + 0.15, 0.055, 0.165)
  }
  for (const s of sides) {
    if (name && separate) {
      if (s === 1) section(name + ':ridge:end')
      box(ink, (s * (cap + 0.05)) / 2, high, 0, cap + 0.05, 0.13, 0.146)
      box(ridge, (s * (cap + 0.075)) / 2, high + 0.078, 0, cap + 0.075, 0.055, 0.165)
    }
    const end = [s * (cap + 0.16), high + 0.22, 0]
    beam(ridge, [s * cap, high + 0.05, 0], end, 0.12)
    beam(gold, end, [end[0] - s * 0.06, high + 0.31, 0], 0.064)
    if (ornate) drum(gold, s * (cap - 0.085), high + 0.095, 0, 0.087, 0.115, 0.036)
    if (name === 'crown') {
      const count = Math.floor(cap / 0.273)
      for (let i = 0; i < count; i++) {
        const x = (s * (i + 0.5) * cap) / count
        box(gold, x, high + 0.039, 0, 0.058, 0.078, 0.165)
        drum(ink, x, high + 0.087, 0, 0.069, 0.055, 0.059)
        drum(bronze, x, high + 0.142, 0, 0.061, 0.055, 0.02)
      }
    }
  }
}

function lattice({ box, polygon }, x, y, z, w, h, door = false) {
  box(timber, x, y, z, w + 0.052, h + 0.042, 0.053)
  if (door) {
    for (const s of sides) {
      box(cinnabar, x + s * w * 0.25, y, z + 0.033, w * 0.47, h, 0.028)
      for (const k of [-1, 0, 1])
        box(bronze, x + s * w * 0.25, y + k * h * 0.35, z + 0.055, w * 0.43, 0.025, 0.022)
      box(gold, x + s * 0.067, y + 0.025, z + 0.077, 0.044, 0.058, 0.031)
    }
    return
  }
  const a = x - w / 2,
    b = x + w / 2,
    f = z + 0.028
  polygon(paper, [a, y - h / 2, f], [b, y - h / 2, f], [b, y + h / 2, f], [a, y + h / 2, f])
  for (let i = -1; i <= 1; i++) box(timber, x + i * w * 0.25, y, f + 0.008, 0.024, h, 0.027)
  for (const i of sides) box(bronze, x, y + i * h * 0.24, f + 0.014, w, 0.023, 0.029)
}
// Mounted to one bay each, including their inclined arms. A fallen post
// takes its own carved corbel, not the surrounding row of brackets.
function gateBrackets({ box, beam }, x, y, span) {
  box(glaze, x, y - 0.26, 0.084, 0.132, 0.079, 0.193)
  for (const s of sides) {
    beam(cinnabar, [x, y - 0.264, 0.12], [x + 0.166 * s, y - 0.177, 0.206], 0.06)
    box(glaze, x + s * 0.165, y - 0.16, 0.187, 0.105, 0.081, 0.137)
    box(gold, x + s * 0.165, y - 0.144, 0.262, 0.069, 0.034, 0.015)
  }
  box(cinnabar, x, y - 0.117, 0.213, 0.551, 0.05, 0.098)
  beam(timber, [x, y - 0.144, 0.17], [x, y - 0.092, 0.47], 0.074)
  box(gilt, x, y - 0.09, 0.47, 0.074, 0.073, 0.034)
  box(glaze, x + span / 2, y - 0.118, 0.073, span - 0.36, 0.063, 0.072)
  box(gold, x + span / 2, y - 0.154, 0.094, span - 0.39, 0.015, 0.018)
}

// Head-on reliefs on the inside of the two piers help identify a gate
// through blowing spray. The silk hangs clear of the movable gate leaves.
function tideBanner({ box, beam, polygon, drum }, water) {
  box(timber, 0, 1.954, 0.067, 0.114, 0.365, 0.215)
  box(bronze, 0, 2.033, 0.158, 0.649, 0.041, 0.05)
  for (const s of sides) drum(gold, s * 0.32, 1.99, 0.158, 0.04, 0.086)
  const point = (u, t, lift = 0) => [
    u * 0.235,
    2.036 - 1.143 * t - 0.134 * max(0, t * 4 - 3) * (1 - abs(u)),
    0.169 + 0.058 * t + 0.042 * sin(9 * t + 1.7 * u) * t + lift,
  ]
  for (let i = 0; i < 6; i++) {
    const a = i / 6,
      b = (i + 1) / 6
    for (const [u, v] of [
      [-1, -0.88],
      [-0.88, 0],
      [0, 0.88],
      [0.88, 1],
    ]) {
      const colour = abs(u + v) > 1 ? gold : water ? shade(glaze, 0.79) : red
      const pts = [point(u, a), point(u, b), point(v, b), point(v, a)]
      polygon(colour, ...pts)
      polygon(colour, ...pts.reverse())
    }
  }
  for (const a of [0.26, 0.5, 0.74]) {
    for (const s of sides)
      for (const u of sides)
        beam(gilt, point(0, a + s * 0.098, 0.026), point(u * 0.49, a, 0.027), 0.023)
    const [, y, z] = point(0, a, 0.027)
    box(gold, 0, y, z, 0.042, 0.048, 0.022)
  }
}

// Raised wave crest above the south gate. The inscription is on its arch.
function waveRoundel({ polygon, beam }, y) {
  const at = (i, radius, z) => [radius * sin((i * PI) / 12), y + radius * cos((i * PI) / 12), z]
  for (let i = 0; i < 24; i++) {
    polygon(ink, [0, y, 0.211], at(i + 1, 0.201, 0.216), at(i, 0.201, 0.216))
    polygon(
      gold,
      at(i, 0.199, 0.216),
      at(i + 1, 0.199, 0.216),
      at(i + 1, 0.222, 0.217),
      at(i, 0.222, 0.217),
    )
    polygon(
      timber,
      at(i, 0.222, 0.217),
      at(i + 1, 0.222, 0.217),
      at(i + 1, 0.222, 0.175),
      at(i, 0.222, 0.175),
    )
    polygon(cinnabar, [0, y, 0.173], at(i, 0.222, 0.175), at(i + 1, 0.222, 0.175))
  }
  for (let j = -1; j <= 1; j++) {
    const p = (i) => [0.025 * i, y + j * 0.065 + 0.025 * sin(0.84 * i), 0.229]
    for (let i = -6; i < 6; i++) beam(gilt, p(i), p(i + 1), 0.021)
  }
}

function hall(c, y, w, d, h, bays, lights = true, name, water = false) {
  const { box, faces, drum } = c
  const split = name && c.separate
  if (split) {
    const size = (w + 0.14) / bays
    for (let i = 0; i < bays; i++) {
      c.section(i === (bays - 1) / 2 ? name : name + ':deck:' + i)
      box(timber, (i - (bays - 1) / 2) * size, y + 0.037, 0, size, 0.074, d + 0.14)
    }
  } else {
    box(lime, 0, y + h * 0.5, 0, w - 0.37, h, d - 0.37)
    box(timber, 0, y + 0.037, 0, w + 0.14, 0.074, d + 0.14)
    box(timber, 0, y + h - 0.02, 0, w + 0.22, 0.12, d + 0.22)
    box(glaze, 0, y + h - 0.111, 0, w + 0.16, 0.084, d + 0.16)
  }
  faces(w, d, (width, side) => {
    const n = abs(side) === 1 ? bays : max(1, Math.round(width / 1.1)),
      gap = width / n
    for (let i = 0; i < n; i++) {
      const x = gap * (i - n / 2)
      if (split) {
        c.section(name + ':' + side + ':' + i)
        box(lime, x + gap * 0.5, y + h * 0.5, -0.223, gap, h, 0.076)
        box(timber, x + gap * 0.5, y + h - 0.02, 0, gap, 0.12, 0.22)
        box(glaze, x + gap * 0.5, y + h - 0.111, 0, gap, 0.084, 0.16)
      }
      const isDoor = side === 1 && (i + 0.5) * 2 === n
      lattice(
        c,
        x + gap * 0.5,
        y + h * (isDoor ? 0.465 : 0.5),
        -0.171,
        gap * 0.69,
        h * (isDoor ? 0.75 : 0.53),
        isDoor,
      )
      drum(cinnabar, x, y + 0.072, 0, 0.072, h - 0.16, 0.063)
      box(coping, x, y + 0.105, 0, 0.182, 0.092, 0.182)
      box(bronze, x, y + h - 0.246, 0, 0.158, 0.059, 0.16)
      box(cinnabar, x, y + h - 0.17, 0, 0.32, 0.096, 0.225)
      box(gold, x, y + h - 0.116, 0.13, 0.133, 0.052, 0.102)
      if (name === 'guard' || name === 'turret') {
        gateBrackets(c, x, y + h, gap)
        const centre = x + gap * 0.5
        if (!isDoor) {
          // Darker lower apron, contrasting fretwork in the paper transom.
          const low = y + h * 0.214
          box(cinnabar, centre, low, -0.105, gap * 0.753, 0.071, 0.116)
          box(gold, centre, low, -0.041, gap * 0.716, 0.016, 0.018)
          for (const side of sides)
            for (const sign of sides)
              c.beam(
                bronze,
                [centre, y + h * (0.5 + side * 0.212), -0.108],
                [centre + sign * gap * 0.154, y + h / 2, -0.108],
                0.025,
              )
        }
        if (name === 'guard' && abs(side) === 1 && (i + 0.5) * 2 === n) {
          for (const s of sides)
            box(cinnabar, s * (water ? 0.306 : 0.093), y + h - 0.182, 0.154, 0.042, 0.273, 0.229)
          if (water) plaque(c, '镇海', y + h - 0.396, 0.224, 0.371)
          else waveRoundel(c, y + h - 0.423)
        }
      }
      if (lights && abs(side) === 1 && (i === 0 || i === n - 1)) {
        const hook = x + gap * 0.5
        box(timber, hook, y + h - 0.066, 0.12, 0.056, 0.064, 0.27)
        lantern(c, hook, y + h - 0.09, 0.24, min(1.35, h * 1.01))
      }
    }
  })
}
function balustrade({ box, section, separate }, w, y, stone = false, name) {
  const n = ceil(w / 0.53),
    gap = w / n
  const rail = stone ? coping : cinnabar
  const split = name && separate
  if (!split) for (const h of [0.105, 0.285]) box(rail, 0, y + h, 0, w, 0.046, 0.065)
  for (let i = 0; i <= n; i++) {
    const x = (i - n / 2) * gap
    if (split) {
      const band = Math.floor(min(i, n - 1) / 3)
      section(band ? name + ':span:' + band : name)
      if (i < n) for (const h of [0.105, 0.285]) box(rail, x + gap / 2, y + h, 0, gap, 0.046, 0.065)
    }
    box(rail, x, y + 0.17, 0, 0.071, 0.34, 0.071)
    box(stone ? ivory : gold, x, y + 0.35, 0, 0.081, 0.046, 0.081)
  }
}

// Recessed mortar and alternating courses wrap around the exposed returns.
function pier({ box, faces }, w, d) {
  box(grout, 0, 1.18, 0, w - 0.04, 2.36, d - 0.04)
  faces(w, d, (span) => {
    const n = ceil(span / 0.62),
      pitch = span / n
    for (let row = 0; row < 9; row++) {
      const offset = (row % 2) * 0.5
      for (let i = 0; i < n + offset; i++) {
        const a = max(0, i - offset),
          b = min(n, i + 1 - offset)
        const light = 0.81 + 0.039 * ((row * 7 + i * 3) % 10)
        box(
          shade(ashlar, light),
          ((a + b) / 2 - n / 2) * pitch,
          0.22 + row * 0.25,
          -0.014,
          (b - a) * pitch - 0.009,
          0.239,
          0.037,
        )
      }
    }
  })
  box(grout, 0, 0.069, 0, w + 0.04, 0.138, d + 0.086)
  box(coping, 0, 0.157, 0, w + 0.026, 0.047, d + 0.047)
}

// Cross-section extruded along +Z. The lower boundary is the intrados,
// so there is no solid box filling in either the arch or its cutwater.
function span({ polygon }, c, left, right, topLeft, topRight, depth, soffit = true) {
  const front = ([x, y]) => [x, y, depth / 2],
    back = ([x, y]) => [x, y, -depth / 2]
  const a = front(left),
    b = front(right),
    t = front(topLeft),
    u = front(topRight)
  const d = back(left),
    e = back(right),
    v = back(topLeft),
    w = back(topRight)
  polygon(c, a, b, u, t)
  polygon(c, e, d, v, w)
  if (soffit) polygon(shade(c, 0.63), a, d, e, b)
  polygon(c, t, u, w, v)
}

function gateArch(c) {
  const curve = (i, extra) => {
    const a = (i * PI) / 20
    return [(1.2 + extra) * sin(a), 1.035 + (1.045 + extra) * cos(a)]
  }
  for (let i = -10; i < 10; i++) {
    c.section('arch:' + Math.floor((i + 10) / 4))
    const a = curve(i, 0),
      b = curve(i + 1, 0)
    span(c, ashlar, a, b, [a[0], 2.36], [b[0], 2.36], 2.8, false)
    const color = i % 2 ? coping : ivory
    span(c, color, a, b, curve(i, 0.151), curve(i + 1, 0.151), 2.95)
  }
  for (const s of sides) {
    c.section('base')
    for (let i = 0; i < 5; i++)
      c.box(i % 2 ? coping : ivory, 1.274 * s, 0.105 + i * 0.207, 0, 0.153, 0.203, 2.95)
    c.box(coping, 1.304 * s, 1.04, 0, 0.217, 0.085, 3.0)
  }
}

function winch({ box, beam, place }, s) {
  // Mounted on the fixed pier, clear of the navigation channel.
  place(s * 3.21, 1.47, 1.51, 0, () => {
    box(timber, 0, 0, -0.066, 0.214, 1.82, 0.176)
    box(gold, 0, 0, 0.067, 0.154, 0.154, 0.236)
    function p(i, r) {
      return [r * cos((i * PI) / 8), r * sin((i * PI) / 8), 0.067]
    }
    for (let i = 0; i < 16; i++) {
      beam(timber, p(i, 0.43), p(i + 1, 0.43), 0.093)
      if (i % 2 === 0) {
        beam(bronze, p(i, 0), p(i, 0.524), 0.051)
        const [x, y] = p(i, 0.437)
        box(gold, x, y, 0.117, 0.054, 0.053, 0.028)
      }
    }
  })
}

// The touring model has open passages. Flood defences add a double timber
// leaf in the arch and stop-logs down to the bed of the navigation channel.
// Each crossbar, bolt group and stave can leave its own exposed opening.
function doors({ section, box, beam }, water) {
  const w = water ? 5.2 : 2.4,
    n = water ? 14 : 10,
    low = water ? -1.92 : -0.03,
    z = -0.29
  for (let i = 0; i < n; i++) {
    const pitch = w / n
    const x = pitch * (i - (n - 1) / 2)
    const high = water ? 2.17 : 1.05 + 1.07 * Math.sqrt(1 - (x / 1.2) ** 2)
    const paint = water ? (i % 2 ? timber : cinnabar) : i % 2 ? cinnabar : red
    const joint = -0.33 + 0.22 * sin(i * 1.76)
    for (const [a, b] of water
      ? [
          [joint, high],
          [low, joint],
        ]
      : [[low, high]]) {
      section('leaf:' + i + (b === high ? '' : ':toe'))
      box(paint, x, (a + b) / 2, z, pitch - 0.005, b - a, 0.17)
      for (const f of sides) {
        box(timber, x + pitch * 0.38, (a + b) / 2, z + f * 0.093, 0.024, b - a, 0.021)
        for (const h of [0.17, 0.51, 0.85]) {
          const y = low + h * (high - low)
          if (y >= a && y < b) box(gold, x, y, z + f * 0.105, 0.058, 0.058, 0.04)
        }
      }
    }
  }
  for (const s of sides) {
    const x = (s * w) / 4
    for (const [k, y] of (water ? [-1.46, -0.19, 0.92, 1.89] : [0.24, 1.24]).entries()) {
      section('rail:' + s + ':' + k)
      for (const f of sides) {
        box(timber, x, y, z + f * 0.149, w / 2 - 0.035, 0.126, 0.113)
        box(bronze, x, y, z + f * 0.207, w / 2 - 0.044, 0.031, 0.016)
        for (const u of sides) box(gold, x + u * w * 0.17, y, z + f * 0.225, 0.055, 0.067, 0.035)
      }
    }
    section('bolt:' + s)
    if (water) {
      beam(bronze, [s * 0.071, 1.81, z + 0.177], [s * 2.44, -1.38, z + 0.177], 0.12)
      // Braces on the protected side bear against the rails. Each leaves
      // with its own bolt group when the gate fails.
      beam(timber, [s * 0.078, 1.88, z - 0.247], [s * 2.47, -1.4, z - 0.247], 0.143)
      for (const [u, v] of [
        [0.109, 1.875],
        [0.781, 0.914],
        [1.581, -0.19],
        [2.452, -1.413],
      ]) {
        box(ink, u * s, v, z - 0.318, 0.188, 0.147, 0.05)
        box(gold, u * s, v, z - 0.352, 0.064, 0.064, 0.04)
      }
    } else {
      box(ink, s * 0.204, 0.87, z + 0.107, 0.212, 0.236, 0.043)
      const v = (i) => [
        s * 0.204 + 0.091 * sin((i * PI) / 6),
        0.817 + 0.091 * cos((i * PI) / 6),
        z + 0.178,
      ]
      for (let i = 0; i < 12; i++) beam(gold, v(i), v(i + 1), 0.029)
      box(gold, s * 0.204, 0.906, z + 0.146, 0.055, 0.061, 0.088)
      box(timber, x, 0.68, z - 0.18, w / 2, 0.099, 0.13)
      for (const dx of [0.134, 0.93]) {
        box(ink, s * dx, 0.68, z - 0.241, 0.106, 0.195, 0.053)
        box(gold, s * dx, 0.68, z - 0.28, 0.047, 0.047, 0.045)
      }
      box(ink, s * 0.204, 0.994, z - 0.101, 0.197, 0.172, 0.055)
      box(gold, s * 0.204, 1.028, z - 0.149, 0.056, 0.061, 0.092)
      const ring = (i) => [
        s * 0.204 + 0.089 * sin((i * PI) / 6),
        0.946 + 0.089 * cos((i * PI) / 6),
        z - 0.183,
      ]
      for (let i = 0; i < 12; i++) beam(gold, ring(i), ring(i + 1), 0.031)
    }
  }
}

function gate(c, water) {
  const { box, place } = c
  const w = water ? 10 : 8,
    gap = water ? 5.2 : 2.4,
    d = water ? 3.42 : 3.52
  for (const s of sides) {
    place((w + gap - 0.1) * 0.25 * s, 0, 0, 0, () => pier(c, (w - gap - 0.1) * 0.5, 2.8))
    place((w + gap) * 0.25 * s, 0, -1.391, PI, () => tideBanner(c, water))
    if (water) {
      winch(c, s)
      box(timber, s * 2.71, 1.142, 1.45, 0.133, 2.284, 0.143)
      box(bronze, s * 2.71, 1.142, 1.53, 0.058, 2.284, 0.033)
    }
  }
  if (c.separate) doors(c, water)
  if (water) {
    const segments = c.separate ? 5 : 1
    const size = 5.3 / segments
    for (let j = 0; j < segments; j++) {
      const offset = j - (segments - 1) / 2
      c.section(offset ? 'arch:2:' + offset : 'arch:2')
      box(timber, offset * size, 2.265, 0, size, 0.21, 2.74)
      for (const s of sides) {
        box(cinnabar, offset * size, 2.287, 1.395 * s, size, 0.164, 0.181)
        for (let i = -8; i <= 8; i++)
          if (Math.round((i * 0.301) / size) === offset)
            box(i % 4 ? bronze : gold, i * 0.301, 2.282, 1.483 * s, 0.058, 0.07, 0.046)
      }
    }
  } else gateArch(c)
  const span = c.separate ? gap : w
  if (c.separate) {
    c.section('base')
    for (const s of sides) {
      const x = (gap + w) * s * 0.25
      box(grout, x, 2.36, 0, (w - gap) / 2 - 0.04, 0.12, 2.924)
      box(coping, x, 2.461, 0, (w - gap) / 2, 0.121, 3.06)
    }
  }
  c.section('sill')
  const spans = c.separate && water ? 4 : 1
  for (let i = 0; i < spans; i++) {
    if (i) c.section('sill:span:' + i)
    const x = ((i - (spans - 1) / 2) * span) / spans
    box(grout, x, 2.36, 0, span / spans - (c.separate ? 0 : 0.08), 0.12, 2.924)
    box(coping, x, 2.461, 0, span / spans, 0.121, 3.06)
  }
  c.section('sill')
  if (!water) {
    for (const s of sides)
      place(0, 2.435, s * 1.53, s > 0 ? 0 : PI, () => plaque(c, '陈塘关', 0, 0, 0.363))
  }
  for (const s of sides) {
    c.section('base')
    for (const f of sides) {
      const x = (w / 2 - 0.58) * s,
        z = 1.376 * f
      box(ashlar, x, 2.635, z, 1.16, 0.241, 0.292)
      for (const j of sides) box(coping, x + 0.314 * j, 2.828, z, 0.422, 0.17, 0.316)
    }
    pennant(c, (w / 2 - 0.22) * s, 2.5, 1.096, water ? 1.815 : 2.18, -s)
  }
  const lowerW = water ? 6.46 : 5.03
  c.section('guard')
  hall(c, 2.51, lowerW, 2.05, 1.068, 5, true, 'guard', water)
  for (const s of sides) {
    c.section('parapet:' + s)
    place(0, 2.512, 1.365 * s, 0, () => balustrade(c, lowerW + 0.27, 0, false, 'parapet:' + s))
  }
  roof(c, 3.552, lowerW + 1.18, d, water ? 0.516 : 0.648, true, 'eave')
  const upperW = water ? 4.27 : 3.51
  const sill = water ? 3.8 : 3.886
  const top = water ? 4.518 : 4.79
  c.section('turret')
  hall(c, sill, upperW, 1.48, top - sill, 3, false, 'turret')
  roof(c, top - 0.042, upperW + 1.09, 2.59, water ? 0.698 : 0.919, true, 'crown')
}

function tower(c) {
  const { box, faces } = c
  pier(c, 2.885, 2.885)
  box(grout, 0, 2.33, 0, 3.05, 0.112, 3.05)
  box(coping, 0, 2.436, 0, 3.25, 0.162, 3.25)
  faces(2.881, 2.881, (w) => balustrade(c, w - 0.06, 2.517, true))
  hall(c, 2.489, 2.116, 2.116, 1.265, 3)
  roof(c, 3.735, 3.415, 3.415, 0.872)
  c.drum(gold, 0, 4.66, 0, 0.113, 0.332, 0.018)
}

function octagonalEaves(c, y, r, h, top) {
  const { polygon, beam, drum } = c
  const pitch = PI / 4,
    width = Math.sin(pitch / 2),
    apothem = cos(pitch / 2)
  const ribs = 2 * ceil(r * 4.4)
  const at = (angle, i, t) => {
    const u = (2 * i) / ribs - 1,
      radius = r * (1 - (top ? 0.946 : 0.58) * t)
    const x = width * u * radius,
      z = apothem * radius
    const tip = 0.166 * (1 - t) ** 2 * u ** 4
    return [
      sin(angle) * z + cos(angle) * x,
      y + tip + h * t * (0.54 + 0.46 * t) + (i % 2 ? 0 : 0.021) * (1 - t),
      cos(angle) * z - sin(angle) * x,
    ]
  }
  for (let side = 0; side < 8; side++) {
    const angle = side * pitch
    const row = (t) => Array.from({ length: ribs + 1 }, (_, i) => at(angle, i, t))
    let a = row(0)
    for (let j = 0; j < 3; j++) {
      const b = row((j + 1) / 3)
      for (let i = 0; i < ribs; i++) {
        polygon(j === 1 ? shade(glaze, 1.1) : glaze, a[i], a[i + 1], b[i + 1], b[i])
        if (j === 0) {
          const p = lift(a[i], -0.076),
            q = lift(a[i + 1], -0.076)
          polygon(i % 2 ? gold : bronze, p, q, a[i + 1], a[i])
          polygon(timber, q, p, [0, y - 0.128, 0])
        }
      }
      beam(ridge, a[0], b[0], 0.058)
      a = b
    }
    const [x, v, z] = at(angle, 0, 0)
    drum(gold, x, v - 0.035, z, 0.044, 0.103, 0.012, 5)
    drum(bronze, x, v - 0.144, z, 0.014, 0.082, 0.014, 5)
    drum(gold, x, v - 0.178, z, 0.041, 0.051, 0.021, 5)
  }
}
function pagoda(c) {
  const { place, drum, box } = c
  for (let j = 0; j < 4; j++) {
    const r = 2.12 - 0.136 * j
    drum(j % 2 ? coping : ashlar, 0, j * 0.129, 0, r, 0.134)
  }
  let y = 0.512
  for (let i = 0; i < 7; i++) {
    const h = 1.39 - i * 0.048
    const r = 1.21 - i * 0.099,
      w = 2 * r * sin(PI / 8),
      d = r * cos(PI / 8)
    const eave = 1.94 - i * 0.135
    drum(cinnabar, 0, y - 0.046, 0, r + 0.203, 0.15)
    drum(gold, 0, y + 0.103, 0, r + 0.158, 0.034)
    drum(lime, 0, y + 0.13, 0, r, h * 0.705)
    drum(ink, 0, y + h * 0.698, 0, r + 0.153, 0.116)
    for (let f = 0; f < 8; f++) {
      const angle = (f * PI) / 4
      place(d * sin(angle), y, d * cos(angle), angle, () => {
        drum(cinnabar, -w / 2, 0.129, 0, 0.053, h * 0.637, 0.049, 6)
        box(bronze, -w / 2, h * 0.653, 0, 0.18, 0.127, 0.142)
        lattice(c, 0, h * 0.406, 0.012, w * 0.62, h * 0.401, i === 0 && f === 0)
        if (i % 2 === 0 && f % 2 === 0) {
          box(timber, 0, h * 0.708, 0.222, 0.052, 0.058, 0.54)
          lantern(c, 0, h * 0.69, 0.476, 0.82)
        }
      })
    }
    octagonalEaves(c, y + h * 0.777, eave, i === 6 ? 0.753 : h * 0.361, i === 6)
    y += h
  }
  const top = y + 0.468
  drum(glaze, 0, top - 0.14, 0, 0.266, 0.306, 0.171)
  drum(bronze, 0, top + 0.12, 0, 0.073, 10.84 - top, 0.029)
  for (let j = 0; j < 6; j++) {
    const r = 0.237 - j * 0.027
    drum(gold, 0, top + 0.158 + j * 0.159, 0, r, 0.071, r * 0.49)
  }
  drum(gold, 0, 10.798, 0, 0.088, 0.202, 0.009)
}

// The approach, intrados and balusters share the same deck spline. X alone
// may be stretched to land both ends on banks of different channel widths.
function bridge(c) {
  const { beam, box, drum } = c
  const crown = (x) => 1 - 0.94 * (abs(x) / 3.5) ** 1.82
  const arch = (i, thickness = 0) => {
    const theta = (i * PI) / 32
    return [(2.33 + thickness) * sin(theta), (0.738 + thickness) * cos(theta)]
  }
  const stoneSection = (p, q, color) => {
    span(
      c,
      color,
      p,
      q,
      [p[0], crown(p[0]) - 0.035],
      [q[0], crown(q[0]) - 0.035],
      1.36,
      p[1] === 0 && q[1] === 0,
    )
  }
  for (let i = -16; i < 16; i++) {
    c.section('arch:' + Math.floor((i + 16) / 8))
    const p = arch(i),
      q = arch(i + 1)
    stoneSection(p, q, i % 2 ? ashlar : shade(ashlar, 1.04))
    span(c, i % 2 ? ivory : coping, p, q, arch(i, 0.128), arch(i + 1, 0.128), 1.46)
  }
  for (const s of sides) {
    c.section('base')
    for (let i = 0; i < 5; i++) {
      const a = 2.33 + (1.17 * i) / 5,
        b = 2.33 + (1.17 * (i + 1)) / 5
      stoneSection([s > 0 ? a : -b, 0], [s > 0 ? b : -a, 0], i % 2 ? coping : ashlar)
    }
    box(grout, 2.482 * s, 0.074, 0, 0.32, 0.148, 1.55)
    box(coping, 2.482 * s, 0.146, 0, 0.31, 0.059, 1.524)
  }
  for (let i = -15; i < 15; i++) {
    const a = (i * 7) / 30,
      b = ((i + 1) * 7) / 30
    const mid = (a + b) / 2
    c.section(abs(mid) > 2.33 ? 'base' : 'arch:' + Math.floor(2 + (Math.asin(mid / 2.33) * 4) / PI))
    span(
      c,
      i % 2 ? ivory : coping,
      [a, crown(a) - 0.051],
      [b, crown(b) - 0.051],
      [a, crown(a)],
      [b, crown(b)],
      1.49,
    )
  }
  for (const side of sides) {
    const z = side * 0.681
    for (let i = -8; i <= 8; i++) {
      c.section('parapet:' + side + ':' + Math.min(3, Math.floor((i + 8) / 4)))
      const x = i * 0.419,
        y = crown(x)
      const lamp = abs(i) === 7
      box(coping, x, y + 0.145, z, 0.118, 0.35, 0.128)
      box(ivory, x, y + 0.314, z, 0.156, 0.052, 0.152)
      drum(ashlar, x, y + 0.337, z, 0.069, 0.061, 0.031)
      if (lamp) {
        drum(bronze, x, y + 0.372, z, 0.022, 0.311)
        box(gold, x, y + 0.683, z, 0.172, 0.038, 0.168)
        box(paper, x, y + 0.79, z, 0.128, 0.19, 0.133)
        drum(glaze, x, y + 0.88, z, 0.119, 0.112, 0.027, 4)
      }
      if (i === 8) continue
      const b = x + 0.419
      for (const h of [0.075, 0.242]) beam(coping, [x, y + h, z], [b, crown(b) + h, z], 0.062)
      box(ivory, x + 0.207, crown(x + 0.207) + 0.15, z, 0.165, 0.176, 0.037)
    }
  }
}

function garden(c, side) {
  const { box, beam, drum } = c
  box(ashlar, 0, 0.184, 0, 1.89, 0.163, 1.875)
  box(coping, 0, 0.259, 0, 1.95, 0.076, 1.959)
  box(paint(0x5b8371), 0, 0.297, 0, 1.77, 0.039, 1.782)
  drum(grout, 0, 0.306, 0, 0.274, 0.178, 0.23)
  beam(timber, [0, 0.412, 0], [side * 0.185, 1.034, 0.124], 0.113)
  const foliage = side > 0 ? paint(0x6d853c) : paint(0xaf5243)
  for (let k = 0; k < 7; k++) {
    const a = k * 2.387,
      r = 0.525 - 0.064 * k
    const x = sin(a) * r,
      z = cos(a) * r,
      y = 1.066 + k * 0.115
    beam(timber, [side * 0.16, 0.947, 0.067], [x, y, z], 0.051)
    const shadeLeaf = shade(foliage, 0.83 + k * 0.062)
    drum(shadeLeaf, x, y - 0.091, z, 0.258, 0.155, 0.43, 7)
    drum(shadeLeaf, x, y + 0.062, z, 0.43, 0.231, 0.169, 7)
  }
}

function manor(c) {
  const { box, place, drum } = c
  box(ashlar, 0, 0.061, 0, 13, 0.122, 9)
  for (let row = 0; row < 7; row++)
    for (let k = -1; k <= 1; k++)
      box(
        (row + k) % 2 ? coping : ivory,
        0.601 * k,
        0.135,
        0.293 + row * 0.511,
        0.589,
        0.039,
        0.502,
      )
  function wall(w) {
    box(lime, 0, 0.629, 0, w, 1.05, 0.197)
    box(grout, 0, 0.256, 0, w + 0.015, 0.281, 0.252)
    box(ink, 0, 1.174, 0, w + 0.012, 0.075, 0.28)
    box(glaze, 0, 1.257, 0, w + 0.024, 0.096, 0.352)
    box(ridge, 0, 1.322, 0, w + 0.013, 0.061, 0.091)
    const count = ceil(w / 1.6)
    for (let i = 0; i <= count; i++) {
      const x = w * (i / count - 0.5)
      box(coping, x, 0.652, 0, 0.206, 1.093, 0.268)
      box(ink, x, 1.342, 0, 0.268, 0.085, 0.371)
    }
  }
  place(0, 0, -4.273, 0, () => wall(12.5))
  for (const s of sides) {
    place(6.234 * s, 0, 0, PI / 2, () => wall(8.521))
    place(3.804 * s, 0, 4.266, 0, () => wall(4.891))
    place(5.017 * s, 0, 0.161, (-s * PI) / 2, () => {
      box(coping, 0, 0.198, 0, 5.61, 0.167, 1.71)
      hall(c, 0.267, 5.207, 1.435, 1.293, 5)
      roof(c, 1.53, 6.119, 2.239, 0.704, false)
    })
    place(2.327 * s, 0, 1.267, 0, () => garden(c, s))
    place(2.475 * s, 0, 3.131, 0, () => pennant(c, 0, 0.131, 0, 2.811, s))
    for (const z of [-3.414, 3.745])
      place(5 * s, 0, z, 0, () => {
        box(coping, 0, 0.703, 0, 1.219, 1.173, 1.014)
        roof(c, 1.228, 1.813, 1.401, 0.497, false)
      })
  }
  // Raised central hall with a full returning gallery on the upper floor.
  place(0, 0, -2.21, 0, () => {
    box(grout, 0, 0.365, 0, 7.384, 0.52, 3.446)
    box(ivory, 0, 0.623, 0, 7.533, 0.126, 3.539)
    for (let i = 0; i < 5; i++) {
      box(coping, 0, 0.619 - 0.107 * i, 1.807 + 0.146 * i, 2.161 + 0.088 * i, 0.119, 0.162)
    }
    for (const s of sides) place(2.427 * s, 0.674, 1.644, 0, () => balustrade(c, 2.339, 0, true))
    hall(c, 0.666, 6.435, 2.749, 1.787, 5)
    roof(c, 2.428, 7.588, 3.884, 1.015)
    box(timber, 0, 3.008, 0, 5.377, 0.159, 2.845)
    for (const s of sides) place(0, 3.087, s * 1.337, 0, () => balustrade(c, 5.196, 0))
    hall(c, 3.057, 4.677, 2.129, 1.403, 5)
    roof(c, 4.419, 6.137, 3.427, 1.255)
  })
  place(0, 0, 3.368, 0, () => {
    for (const s of sides) {
      box(lime, 1.095 * s, 0.917, 0, 0.741, 1.605, 1.224)
      box(cinnabar, 0.753 * s, 0.957, 0, 0.118, 1.681, 1.389)
      box(cinnabar, 1.443 * s, 0.957, 0, 0.13, 1.681, 1.376)
      lantern(c, s * 1.089, 1.663, 0.804, 1.421)
      drum(ashlar, 1.581 * s, 0.151, 0.725, 0.195, 0.242)
      drum(coping, 1.581 * s, 0.385, 0.725, 0.154, 0.223, 0.122)
    }
    box(timber, 0, 1.705, 0, 3.151, 0.261, 1.719)
    roof(c, 1.814, 3.896, 2.106, 0.753)
    box(cinnabar, 0, 1.601, 0.913, 1.254, 0.145, 0.197)
    plaque(c, '李府', 1.503, 1.011, 0.379)
  })
}

// The X-Z origin is the footprint centre. The walking surface starts at
// local y=0. The arch bridge runs along X and all south fronts face +Z.
export function landmark(type, separate = false) {
  const c = workshop(separate)
  switch (type) {
    case 'gate':
      gate(c, false)
      break
    case 'watergate':
      gate(c, true)
      break
    case 'tower':
      tower(c)
      break
    case 'bridge':
      bridge(c)
      break
    case 'pagoda':
      pagoda(c)
      break
    case 'manor':
      manor(c)
      break
    default:
      throw new RangeError('未知地标 ' + type)
  }
  return c.finish(type)
}
