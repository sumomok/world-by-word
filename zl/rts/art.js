import {
  W,
  H,
  CHANNEL,
  ROCKS,
  BRIDGES,
  SPAWNS,
  bridgeAt,
  oreFields,
  distance,
  kinds,
  canSee,
} from './rules.js'
export const tilt = 0.789
export const color = ['#39edd2', '#ff795b']
const armour = [
  ['#77f9e9', '#21b6a5', '#0c6b65', '#0a393e'],
  ['#ffbf87', '#ef6947', '#a63829', '#612530'],
]
const TAU = 2 * Math.PI
function poly(c, points, fill, edge, width = 0.05) {
  c.beginPath()
  for (const p of points) c.lineTo(...p)
  c.closePath()
  c.fillStyle = fill
  c.fill()
  if (edge) {
    c.strokeStyle = edge
    c.lineWidth = width
    c.stroke()
  }
}
function oval(c, x, y, r, h, fill) {
  c.fillStyle = fill
  c.beginPath()
  c.ellipse(x, y, r, h, 0, 0, TAU)
  c.fill()
}
export function line(c, p, stroke, width) {
  c.strokeStyle = stroke
  c.lineWidth = width
  c.beginPath()
  for (const v of p) c.lineTo(...v)
  c.stroke()
}
function ring(c, x, y, r, stroke, width = 0.07, aspect = 0.79) {
  c.strokeStyle = stroke
  c.lineWidth = width
  c.beginPath()
  c.ellipse(x, y, r, r * aspect, 0, 0, TAU)
  c.stroke()
}
function aura(c, x, y, r, col) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, col)
  g.addColorStop(1, col.slice(0, 7) + '00')
  oval(c, x, y, r, r, g)
}
function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
function surface(w, h) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  return cv
}
const green = ['#234c46', '#266654', '#346a4d', '#477657', '#59814d', '#64934c', '#759a5f', '#8da85c']
function pine(c, x, y, r, R) {
  const h = r * (1.85 + R() * 0.9)
  poly(
    c,
    [
      [x - r * 0.54, y],
      [x + r * 1.3, y + h * 0.18],
      [x + r * 0.32, y - r * 0.8],
    ],
    '#15272967',
  )
  oval(c, x, y, r * 0.81, r * 0.34, '#14272380')
  c.fillStyle = '#423c27'
  c.fillRect(x - r * 0.1, y - h * 0.57, r * 0.2, h * 0.58)
  const shift = Math.floor(R() * 3)
  for (let i = 0; i < 3; i++) {
    const b = y - h * 0.12 - i * h * 0.225,
      w = r * (0.88 - i * 0.19),
      tip = b - h * 0.53
    poly(
      c,
      [
        [x - w, b],
        [x - w * 0.42, b - w * 0.04],
        [x, b + w * 0.22],
        [x + w * 0.74, b],
        [x, tip],
      ],
      green[shift + 1 + i],
    )
    poly(
      c,
      [
        [x + w * 0.74, b],
        [x, b + w * 0.22],
        [x, tip],
      ],
      '#0a353ddd',
    )
    poly(
      c,
      [
        [x - w, b],
        [x - w * 0.34, b - w * 0.37],
        [x, tip],
      ],
      green[shift + 3 + i],
    )
    line(
      c,
      [
        [x - 0.2 * w, b - 0.4 * w],
        [x - 0.03 * w, b - 0.19 * w],
      ],
      '#a2b27474',
      r * 0.07,
    )
  }
}
function stone(c, x, y, r, R) {
  const h = 0.54 + R() * 0.45
  oval(c, x + 0.16 * r, y + 0.35 * r, r * 1.25, r * 0.68, '#1d2b2c89')
  poly(
    c,
    [
      [x - r, y],
      [x - 0.6 * r, y - r * h],
      [x + 0.24 * r, y - 1.1 * r * h],
      [x + r, y - r * 0.39],
      [x + 0.88 * r, y + 0.38 * r],
      [x, y + 0.64 * r],
      [x - 0.86 * r, y + 0.46 * r],
    ],
    '#354849',
  )
  poly(
    c,
    [
      [x - r, y],
      [x - 0.6 * r, y - r * h],
      [x + 0.24 * r, y - 1.1 * r * h],
      [x + r, y - r * 0.39],
      [x + 0.47 * r, y - 0.14 * r],
      [x - 0.36 * r, y + 0.06 * r],
    ],
    R() > 0.49 ? '#879483' : '#728278',
  )
  poly(
    c,
    [
      [x - r, y],
      [x - 0.36 * r, y + 0.06 * r],
      [x, y + 0.64 * r],
      [x - 0.86 * r, y + 0.46 * r],
    ],
    '#52625c',
  )
  line(
    c,
    [
      [x - r, y],
      [x - 0.6 * r, y - r * h],
      [x + 0.24 * r, y - 1.1 * r * h],
    ],
    '#b0b69c',
    0.06 * r,
  )
}
const bridgeX = (y) => CHANNEL(y)
function bridge(c, y) {
  const x = bridgeX(y)
  c.save()
  c.translate(x, y)
  c.fillStyle = '#0f243d99'
  c.fillRect(-5.55, -2.2, 11.7, 6.2)
  c.fillStyle = '#283e40'
  c.fillRect(-5.85, -3.15, 11.7, 6.35)
  for (let i = 0; i < 16; i++) {
    const l = -5.8 + i * 0.73
    c.fillStyle = i % 2 ? '#8c8b78' : '#868675'
    c.fillRect(l, -2.9, 0.69, 5.8)
    c.fillStyle = '#bdb69f'
    c.fillRect(l, -2.9, 0.06, 5.8)
    for (const z of [-2.45, 2.36]) {
      c.fillStyle = '#383e39'
      c.fillRect(l + 0.25, z, 0.1, 0.1)
    }
    if (i % 2 === 0) {
      c.fillStyle = '#d6bc77'
      c.fillRect(l, 0, 0.72, 0.1)
    }
  }
  for (const d of [-1, 1]) {
    c.fillStyle = '#404944'
    c.fillRect(-5.86, d * 2.95, 11.72, 0.43)
    c.fillStyle = '#c5c6a4'
    c.fillRect(-5.86, d * 2.95 - 0.16, 11.72, 0.24)
    for (const x of [-5, -2, 2, 5]) {
      c.fillStyle = '#304243'
      c.fillRect(x - 0.32, d * 3 - 0.56, 0.64, 0.87)
      c.fillStyle = '#e4b563'
      c.fillRect(x - 0.2, d * 3 - 0.59, 0.38, 0.23)
    }
    for (const i of [-4, 0, 4])
      line(
        c,
        [
          [i - d * 0.23, d * 1.65],
          [i, d * 1.9],
          [i + d * 0.23, d * 1.65],
        ],
        '#e1c796',
        0.12,
      )
  }
  c.restore()
}
const padX = 13,
  padY = 13,
  PPU = 24
// A single cached painted landscape. Ground, cliffs and crossing geometry
// derive from the same map as the referee. Decorative grass isn't collision.
export function paintGround() {
  const R = random(3351),
    w = W + padX * 2,
    h = H + padY * 2
  const cv = surface(w * PPU, h * PPU * tilt),
    c = cv.getContext('2d')
  c.scale(PPU, PPU * tilt)
  c.translate(padX, padY)
  c.fillStyle = '#688550'
  c.fillRect(-padX, -padY, w, h)
  for (const b of [5, 2.1, 0.9, 0.27]) {
    for (let i = 0; i < ((w * h) / (b * b)) * 3; i++) {
      const x = R() * w - padX,
        y = R() * h - padY
      oval(
        c,
        x,
        y,
        b * (0.5 + R()),
        b * (0.27 + R() * 0.52),
        ['#98ac6533', '#b1b3632e', '#2e635030', '#49774646', '#a1ad7039', '#244e4838'][Math.floor(R() * 6)],
      )
    }
  }
  // Merge the different scales into one textured surface.
  const pixels = c.getImageData(0, 0, cv.width, cv.height),
    a = pixels.data
  for (let i = 0; i < a.length; i += 4) {
    const noise = (R() - 0.5) * 25
    a[i] += noise
    a[i + 1] += noise
    a[i + 2] += noise * 0.85
  }
  c.putImageData(pixels, 0, 0)
  const roads = []
  for (const b of BRIDGES) {
    const x = bridgeX(b)
    roads.push([
      [-1, 22],
      [9, 25],
      [18, 22],
      [24, b + (23 - b) * 0.5],
      [32, b],
      [x, b],
      [49, b],
      [56, b + (23 - b) * 0.5],
      [63, 22],
      [70, 20],
      [82, 25],
    ])
  }
  for (const road of roads) {
    c.lineJoin = 'round'
    c.lineCap = 'round'
    for (const [size, col] of [
      [4.1, '#b5a35d25'],
      [3.45, '#c6ae7552'],
      [2.5, '#b29d68a3'],
    ])
      line(c, road, col, size)
    for (let i = 1; i < road.length; i++) {
      const [x0, y0] = road[i - 1],
        [x1, y1] = road[i]
      for (let j = 0; j < 350; j++) {
        const f = R(),
          x = x0 + (x1 - x0) * f,
          y = y0 + (y1 - y0) * f + (R() - 0.5) * 3.9
        oval(c, x, y, R() * 0.38, R() * 0.14, R() < 0.52 ? '#8a784743' : '#d8c5893d')
      }
    }
  }
  for (const base of SPAWNS) {
    const { x, y } = base
    for (let i = 0; i < 400; i++) {
      const a = R() * TAU,
        r = Math.sqrt(R()) * 8.6
      oval(c, x + Math.sin(a) * r, y + Math.cos(a) * r, 0.4 + R(), 0.27 + R() * 0.46, '#9e976b5e')
    }
    for (const d of [4.35, 5.15]) {
      c.setLineDash([0.6, 0.35])
      ring(c, x, y, d, '#d5cca875', 0.11, 1)
      c.setLineDash([])
    }
    poly(
      c,
      [
        [x - 4.15, y - 1.6],
        [x - 2, y - 3.8],
        [x + 2, y - 3.8],
        [x + 4.15, y - 1.6],
        [x + 4.15, y + 1.6],
        [x + 2, y + 3.8],
        [x - 2, y + 3.8],
        [x - 4.15, y + 1.6],
      ],
      '#4e5b5582',
      '#dcdaa99e',
      0.12,
    )
  }
  for (let i = 0; i < 26000; i++) {
    const x = R() * W,
      y = R() * H,
      l = R() * 0.18
    if (R() < 0.25) oval(c, x, y, l, 0.055, R() < 0.45 ? '#e0cc88a0' : '#2d473b85')
    else
      line(
        c,
        [
          [x, y],
          [x + 0.05, y - l],
        ],
        R() < 0.5 ? '#153b2e85' : '#d7df7d90',
        0.045,
      )
  }
  // Carved tidal channel with layered shallows, moving glints are drawn in the frame pass.
  const river = []
  for (let y = -padY; y <= H + padY; y += 0.2) river.push([CHANNEL(y), y])
  for (const [r, col] of [
    [9.1, '#5f704e'],
    [8.4, '#afaa73'],
    [7.65, '#b9bd9a'],
    [7.05, '#385c58'],
    [6.65, '#419d94'],
    [5.9, '#2a948d'],
    [5, '#227f83'],
    [3.7, '#216f7b'],
    [2.2, '#226b79'],
  ]) {
    line(c, river, col, r)
  }
  for (let i = 0; i < 2500; i++) {
    const y = R() * (H + 7) - 3,
      x = CHANNEL(y) + (R() - 0.5) * 6.8
    line(
      c,
      [
        [x, y],
        [x + CHANNEL(y + 0.45) - CHANNEL(y), y + 0.15 + R() * 0.5],
      ],
      R() < 0.55 ? '#acebd941' : '#0838541f',
      0.04 + R() * 0.08,
    )
  }
  for (let y = -4; y < H + 5; y += 0.19) {
    for (const d of [-1, 1])
      if (!bridgeAt(y)) {
        const x = CHANNEL(y) + d * (3.55 + R() * 0.7)
        stone(c, x, y, 0.14 + R() * 0.53, R)
        if (R() < 0.25) oval(c, x - d * 0.8, y + 0.16, 0.28, 0.07, '#dbfff8a1')
      }
  }
  for (const p of ROCKS) {
    for (let j = 0; j < 40; j++) {
      const a = R() * TAU,
        r = p.r * Math.sqrt(R())
      stone(c, p.x + Math.sin(a) * r, p.y + Math.cos(a) * r, 0.4 + R() * 0.73, R)
    }
    for (let k = 0; k < 6; k++)
      pine(c, p.x + (R() - 0.5) * p.r * 1.6, p.y + (R() - 0.5) * p.r * 1.5, 0.5 + R() * 0.55, R)
  }
  // The forest encloses the playable ground and extends into letterboxed margins.
  for (let y = -padY; y < H + padY; y += 0.76) {
    for (let x = -padX; x < W + padX; x += 0.88) {
      const X = x + R(),
        Y = y + R(),
        border = Math.min(X, W - X, Y, H - Y)
      if (Math.abs(X - CHANNEL(Y)) < 4.25 || border > 1.8 || (border > 0 && R() * 2 < border)) continue
      if (R() < 0.26) stone(c, X, Y, 0.5 + R() * 0.76, R)
      else pine(c, X, Y, 0.53 + R() * 0.93, R)
    }
  }
  for (let k = 0; k < 280; k++) {
    const x = R() * W,
      y = R() * H
    if (
      !ROCKS.some((p) => distance(p, { x, y }) < p.r + 1.3) &&
      Math.abs(Math.abs(x - CHANNEL(y)) - 4.6) > 0.8
    )
      continue
    if (!bridgeAt(y)) pine(c, x, y, 0.38 + R() * 0.46, R)
  }
  BRIDGES.forEach((y) => bridge(c, y))
  for (const n of oreFields) {
    oval(c, n.x, n.y, 1.8, 1.5, '#344e49a6')
    for (let i = 0; i < 25; i++) stone(c, n.x + R() * 2.8 - 1.4, n.y + R() * 2.1 - 1, 0.2 + R() * 0.4, R)
  }
  return { image: cv, w, h, padX, padY }
}

// Geometry projected into a small atlas. Local X is forward, Z is height.
// Faces are ordered per primitive so every turret and wheel turns with its owner.
const steel = ['#e2e6d8', '#b4c2bf', '#70868c', '#344953']
const dark = ['#72838d', '#3a525b', '#233642', '#142433']
const bronze = ['#ffdb96', '#dcaa58', '#956037', '#513823']
const outline = '#10242d'
const sprites = new Map()
function model(c, type, team, angle, anim) {
  const body = armour[team],
    light = color[team],
    co = Math.cos(angle),
    si = Math.sin(angle)
  const project = (x, y, z) => [x * co - y * si, (x * si + y * co) * tilt - z * 0.87]
  const edge = kinds[type].building ? 0.041 : 0.028
  const prism = (coords, z, h, pal) => {
    const top = coords.map(([x, y]) => project(x, y, z + h)),
      base = coords.map(([x, y]) => project(x, y, z))
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length,
        dx = top[j][0] - top[i][0],
        dy = top[j][1] - top[i][1]
      if (dx > 0.001) continue
      poly(c, [top[i], base[i], base[j], top[j]], dy < -0.12 ? pal[2] : pal[3], outline, edge)
    }
    poly(c, top, pal[1], outline, edge)
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length
      if (top[i][1] > top[j][1] || top[i][0] < top[j][0]) line(c, [top[i], top[j]], pal[0], edge)
    }
  }
  function box(x, y, z, w, d, h, pal = dark, b = 0.05) {
    const a = x - w / 2,
      e = x + w / 2,
      m = y - d / 2,
      n = y + d / 2
    const k = Math.min(b, d * 0.35, w * 0.35)
    prism(
      [
        [a + k, m],
        [e - k, m],
        [e, m + k],
        [e, n - k],
        [e - k, n],
        [a + k, n],
        [a, n - k],
        [a, m + k],
      ],
      z,
      h,
      pal,
    )
  }
  function disk(x, y, z, r, h, pal, count = 10) {
    prism(
      Array.from({ length: count }, (_, i) => [
        x + r * Math.cos((TAU * i) / count),
        y + r * Math.sin((TAU * i) / count),
      ]),
      z,
      h,
      pal,
    )
  }
  function rod(a, b, col, w = 0.07) {
    line(c, [project(...a), project(...b)], outline, w + 0.055)
    line(c, [project(...a), project(...b)], col, w)
  }
  function lamp(x, y, z, s, col = light) {
    const a = project(x, y, z)
    aura(c, ...a, s * 2.9, col + '77')
    oval(c, ...a, s, s * 0.77, col)
    oval(c, ...a, s * 0.51, s * 0.4, '#f6ffff')
  }
  function panel(x, y, z, w, d) {
    box(x, y, z, w, d, 0.055, dark)
    for (let k = -2; k <= 2; k++)
      rod(
        [x + w * 0.16 * k, y - d * 0.29, z + 0.062],
        [x + w * 0.16 * k, y + d * 0.29, z + 0.062],
        steel[2],
        0.034,
      )
  }
  function antenna(x, y, z, h) {
    rod([x, y, z], [x, y, z + h], steel[1], 0.065)
    lamp(x, y, z + h, 0.078, '#ffbe5c')
  }
  if (type === 'core') {
    disk(0, 0, 0, 2.77, 0.23, dark, 8)
    disk(0, 0, 0.23, 2.4, 0.29, steel, 8)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const x = 2.13 * Math.cos(a),
        y = 2.13 * Math.sin(a)
      box(x, y, 0.28, 0.92, 0.86, 0.75, dark, 0.22)
      box(x, y, 1.03, 0.78, 0.72, 0.16, body, 0.15)
      lamp(x, y, 1.2, 0.11)
    }
    box(0, 0, 0.52, 3.8, 3.2, 0.94, steel, 0.65)
    box(0, 0, 1.46, 3.55, 3.1, 0.3, body, 0.7)
    box(0, 0, 1.77, 2.8, 2.28, 0.24, dark, 0.44)
    for (const d of [-1, 1]) {
      panel(d * 1.38, 0, 1.8, 0.42, 1.7)
      box(d * 1.6, 1.33, 0.65, 0.94, 1.3, 0.74, dark, 0.13)
      box(d * 1.6, 1.33, 1.39, 0.84, 1.16, 0.16, body, 0.09)
      box(d * 1.6, 1.2, 1.55, 0.49, 0.34, 0.09, steel)
      lamp(d * 1.6, 1.82, 1.6, 0.11)
      antenna(d * 1.3, -1.03, 1.8, d > 0 ? 1.84 : 1)
    }
    disk(0, 0, 2.02, 1.13, 0.37, body)
    disk(0, 0, 2.39, 0.92, 0.39, steel)
    disk(0, 0, 2.78, 0.64, 0.17, dark)
    disk(0, 0, 2.96, 0.41, 0.29, body)
    lamp(0, 0, 3.3, 0.28)
    box(0, 1.82, 0.3, 1.56, 0.38, 0.83, dark)
    for (let j = -1; j <= 1; j++) lamp(0.34 * j, 1.98, 1.13, 0.075)
  } else if (type === 'forge' || type === 'camp') {
    const f = type === 'forge'
    box(0, 0, 0, 3.6, 3.1, 0.32, dark, 0.4)
    box(0, 0, 0.3, 3.26, 2.8, 1.04, steel, 0.32)
    box(0, 0, 1.32, 3.4, 2.8, 0.35, body, 0.38)
    box(-0.38, -0.1, 1.7, 1.84, 2.2, 0.25, steel, 0.23)
    panel(-0.38, -0.2, 1.95, 1.43, 1.14)
    for (const d of [-1, 1]) {
      box(d * 1.29, 1.25, 0.3, 0.6, 0.64, 1.2, dark)
      box(d * 1.29, 1.25, 1.5, 0.57, 0.64, 0.17, body)
      lamp(d * 1.29, 1.44, 1.7, 0.072)
    }
    box(0, 1.44, 0.22, 1.93, 0.32, 0.94, dark)
    for (let i = 0; i < 3; i++)
      rod([-0.86, 1.64, 0.35 + i * 0.26], [0.86, 1.64, 0.35 + i * 0.26], steel[2], 0.056)
    if (f) {
      for (const d of [-1, 1]) {
        disk(0.99, d * 0.56, 1.7, 0.39, 1.05, dark)
        disk(0.99, d * 0.56, 2.74, 0.37, 0.16, bronze)
        disk(0.99, d * 0.56, 2.9, 0.23, 0.04, dark)
      }
      rod([-1, -1, 1.9], [-1, -1, 3.1], bronze[1], 0.11)
      rod([-1, -1, 3.1], [0.56, -1, 3.1], bronze[1], 0.11)
    } else {
      box(1, -0.38, 1.66, 0.51, 1.21, 0.35, body)
      antenna(1, -0.71, 2, 1.12)
      lamp(1, 0.03, 2, 0.12)
    }
  } else if (type === 'tower') {
    disk(0, 0, 0, 1.26, 0.27, dark, 8)
    disk(0, 0, 0.28, 0.84, 0.98, steel, 8)
    disk(0, 0, 1.27, 0.95, 0.35, body, 8)
    box(0, 0, 1.62, 1.55, 1.3, 0.44, dark, 0.25)
    box(-0.23, 0, 2.06, 0.97, 1.1, 0.2, body)
    for (const d of [-1, 1]) rod([0.25, d * 0.35, 1.9], [1.77, d * 0.35, 1.9], steel[1], 0.13)
    lamp(0.31, 0, 2.18, 0.13)
  } else if (type === 'grid' || type === 'relay') {
    const grid = type === 'grid'
    disk(0, 0, 0, grid ? 1.21 : 1.56, 0.4, dark, 8)
    disk(0, 0, 0.4, grid ? 0.86 : 1.22, 0.65, body, 8)
    if (grid) {
      disk(0, 0, 1.05, 0.64, 1.18, steel, 6)
      for (let i = 0; i < 3; i++) disk(0, 0, 1.1 + i * 0.36, 0.72, 0.16, dark, 8)
      disk(0, 0, 2.24, 0.47, 0.32, body, 8)
      lamp(0, 0, 2.69, 0.22)
    } else {
      for (let i = -1; i <= 1; i++) {
        box(0.67 * i, 0, 1, 0.55, 1.33, 0.32, bronze)
        panel(0.67 * i, 0, 1.34, 0.38, 0.95)
      }
      antenna(1, 0, 1.29, 1.25)
    }
  } else if (type === 'rifle') {
    for (const d of [-1, 1]) {
      const x = d * anim * 0.13
      box(x, d * 0.23, 0, 0.48, 0.29, 0.19, dark)
      box(x - 0.07, d * 0.23, 0.19, 0.28, 0.24, 0.29, steel)
    }
    box(0, 0, 0.42, 0.61, 0.76, 0.45, body, 0.15)
    box(-0.24, 0, 0.55, 0.38, 0.64, 0.46, dark)
    for (const d of [-1, 1]) box(0.05, d * 0.42, 0.55, 0.48, 0.33, 0.28, body)
    disk(0.08, 0, 0.89, 0.28, 0.27, steel, 7)
    rod([0.13, 0.26, 0.7], [0.93, 0.26, 0.7], dark[2], 0.16)
    lamp(0.31, 0, 1.08, 0.077)
  } else if (type === 'worker') {
    for (const d of [-1, 1]) box(0.03, d * 0.42, 0.17, 0.91, 0.28, 0.22, body)
    box(0, 0, 0.22, 0.9, 0.74, 0.3, steel, 0.16)
    box(-0.12, 0, 0.51, 0.55, 0.58, 0.14, bronze)
    lamp(0.36, 0, 0.55, 0.1)
    lamp(-0.45, -0.39, 0.32, 0.1)
  } else {
    const tank = type === 'tank',
      gun = type === 'mortar',
      s = tank ? 1 : gun ? 0.93 : 0.72
    c.scale(s, s)
    for (const d of [-1, 1]) {
      box(0, d * 0.59, 0.02, 1.74, 0.44, 0.37, dark, 0.14)
      for (let j = -2; j <= 2; j++) box(j * 0.31, d * 0.64, 0.38, 0.18, 0.23, 0.09, steel)
    }
    box(0, 0, 0.32, 1.59, 1.2, 0.37, body, 0.31)
    box(-0.17, 0, 0.65, 1.17, 0.96, 0.18, steel, 0.16)
    disk(0, 0, 0.8, 0.53, 0.32, body, 7)
    if (gun) {
      for (const d of [-1, 1]) rod([0, d * 0.25, 1], [0.89, d * 0.25, 1.92], bronze[1], 0.27)
    } else {
      rod([0.18, 0, 0.97], [tank ? 1.66 : 1.13, 0, 0.97], dark[1], tank ? 0.2 : 0.13)
      if (tank) box(1.51, 0, 0.92, 0.36, 0.32, 0.14, steel)
    }
    lamp(-0.25, 0, 1.14, 0.1)
  }
}
export function sprite(type, s, angle = 0, anim = 0) {
  const k = kinds[type],
    size = k.building ? 9 : 4.4
  const rot = k.building && type !== 'tower' ? -1 : (Math.round((angle / TAU) * 24) + 24) % 24
  const id = type + '/' + s + '/' + rot + '/' + anim
  if (!sprites.has(id)) {
    const px = k.building ? 288 : 134,
      cv = surface(px, px),
      c = cv.getContext('2d')
    c.translate(px / 2, px / 2)
    c.scale(px / size, px / size)
    c.lineJoin = 'round'
    c.lineCap = 'round'
    const f = k.building ? 1 : 1.18
    c.scale(f, f)
    model(c, type, s, rot < 0 ? -0.21 : (rot * TAU) / 24, anim)
    sprites.set(id, { cv, size })
  }
  return sprites.get(id)
}
export function crystal(c, n) {
  const R = random(25 - n.id)
  for (let i = 0; i < 9; i++) {
    const x = n.x + (R() - 0.5) * 2.36,
      y = n.y * tilt + (R() - 0.5) * 1.7
    const h = 0.8 + R() * 1.2,
      w = 0.24 + R() * 0.24,
      dx = R() * 0.82 - 0.4
    const a = [x + dx, y - h],
      b = [x - w, y - h * 0.26],
      d = [x + w, y - h * 0.32],
      e = [x + 0.14, y]
    poly(c, [a, b, e, d], '#99590d', '#52331d', 0.075)
    poly(c, [a, b, e], '#f9ae2c')
    poly(c, [a, [x + dx * 0.36, y - h * 0.25], d], '#ffdb52')
    line(c, [b, a, d], '#fff4ad', 0.065)
  }
}
export function entity(c, u, now, select, showHealth) {
  const k = kinds[u.type],
    x = u.x,
    y = u.y * tilt
  const anim = u.type === 'rifle' && u.moving ? (Math.sin(now * 0.019 + u.id) > 0 ? 1 : -1) : 0
  const { cv, size } = sprite(u.type, u.team, u.heading, anim)
  const r = k.r
  if (select) ring(c, x, y, r + 0.28, '#e7ff98', 0.11)
  c.save()
  if (!u.done) c.globalAlpha = 0.34
  c.drawImage(cv, x - size / 2, y - size / 2, size, size)
  c.restore()
  if (!u.done) {
    const h = u.progress / k.time
    if (h > 0)
      c.drawImage(
        cv,
        0,
        cv.height * (0.5 - h * 0.45),
        cv.width,
        cv.height * h * 0.55,
        x - size / 2,
        y - size * h * 0.45,
        size,
        size * h * 0.55,
      )
    const yy = y + 1.2 - 3.9 * ((now % 1470) / 1470)
    line(
      c,
      [
        [x - r, yy],
        [x + r, yy],
      ],
      color[u.team],
      0.1,
    )
    for (let i = -1; i <= 1; i += 2)
      line(
        c,
        [
          [x + r * i, y + 0.9],
          [x + r * i, y - 2.72],
        ],
        '#fff4a1',
        0.06,
      )
  }
  if (u.cargo > 0) oval(c, x - 0.1, y - 0.75, 0.29, 0.19, '#ffdc63')
  if (u.firing) aura(c, x, y - 1, 0.75, '#ffcb55d0')
  if (showHealth || u.hp < k.hp || !u.done || select) {
    const w = k.building ? r * 1.76 : 1.28,
      h = k.building ? 0.21 : 0.14
    const top =
      y - ({ core: 3.47, grid: 2.9, forge: 3.27, camp: 2.76, relay: 1.98, tower: 2.39 }[u.type] || 1.63)
    c.fillStyle = '#0a151b'
    c.fillRect(x - w / 2 - 0.07, top - 0.06, w + 0.14, h + 0.12)
    c.fillStyle = !u.done ? '#ffd974' : u.hp < k.hp * 0.25 ? '#ff4755' : color[u.team]
    c.fillRect(x - w / 2, top, w * (u.done ? u.hp / k.hp : u.progress / k.time), h)
  }
}
export function fx(c, world, now) {
  for (let i = 0; i < 35; i++) {
    const y = (i * 1.6 + now * 0.0014) % H,
      x = CHANNEL(y) + Math.sin(i * 16) * 2.4
    if (!bridgeAt(y))
      line(
        c,
        [
          [x, y * tilt],
          [x + 0.09, (y + 0.39) * tilt],
        ],
        '#ceecdf91',
        0.062,
      )
  }
  for (const u of world.units) {
    if (u.mining > 0) {
      const n = world.nodes[-u.order?.target - 1]
      if (n)
        line(
          c,
          [
            [u.x, u.y * tilt - 0.44],
            [n.x, n.y * tilt - 0.36],
          ],
          '#ffd53a',
          0.11,
        )
    }
    if (u.type === 'core' && u.done)
      ring(c, u.x, u.y * tilt, 2.96 + Math.sin(now * 0.002) * 0.11, color[u.team] + '77', 0.06)
  }
  for (const q of world.shots) {
    const f = (q.span - q.left + 0.3) / q.span,
      arc = q.type === 'mortar',
      x = q.x + f * (q.tx - q.x),
      y = (q.y + f * (q.ty - q.y)) * tilt - 1 - (arc ? 3 * Math.sin(f * Math.PI) : 0)
    if (arc) ring(c, q.tx, q.ty * tilt, 1.85, '#ff9c74', 0.1)
    else
      line(
        c,
        [
          [q.x, q.y * tilt - 0.9],
          [x, y],
        ],
        color[q.team],
        0.09,
      )
    aura(c, x, y, 0.57, '#ffdd65dc')
    oval(c, x, y, 0.15, 0.15, '#fff6b2')
  }
  for (const e of world.effects) {
    const r = { ruin: 2.4, blast: 1.65, wreck: 1, spark: 0.43 }[e.kind],
      x = e.x,
      y = e.y * tilt - 0.31
    const z = (world.tick - e.tick) / 8
    if (e.kind === 'ruin' || e.kind === 'wreck') oval(c, x, y + 0.3, r, r * 0.64, '#2832329f')
    if (z < 1) {
      aura(c, x, y, r * 1.6, '#fc7917eb')
      oval(c, x, y, r * 0.7 * (1 - z), r * 0.55 * (1 - z), '#fff4a6')
      ring(c, x, y, (0.5 + z) * r, '#ffca5b', 0.11)
    }
    if (e.kind !== 'spark' && z < 3) {
      c.globalAlpha = 1 - z / 3
      for (let j = 0; j < 5; j++)
        oval(
          c,
          x + Math.sin(j * 15) * r * z * 0.4,
          y - r * z * 0.7 + Math.cos(j * 8) * r * 0.42,
          r * 0.37,
          r * 0.43,
          '#333c41ab',
        )
      c.globalAlpha = 1
    }
  }
}
export function shadow(c, u) {
  const r = kinds[u.type].r * 1.18
  oval(c, u.x + 0.25 * r, u.y * tilt + 0.26 * r, r * 1.25, r * 0.78, '#0a1c2c70')
  if (kinds[u.type].building)
    oval(c, u.x + 0.43 * r, u.y * tilt + 0.16 * r, r * 1.32, r * 0.85, '#0b252d3b')
}
