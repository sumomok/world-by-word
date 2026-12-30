// A continuous coast. x increases eastward, +z faces the sea, y=0 is low tide.
// Keep the bed and the water surface separate so the same map can accept a flow solver.
const { abs, sin, cos, min, max, exp, hypot, PI } = Math
export function generator(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
export function smooth(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export const wall = [
  [-36, -16],
  [-29, -23],
  [-17, -27],
  [19, -27],
  [31, -21],
  [37, -10],
  [37, 5],
  [31, 16],
  [22, 22],
  [-20, 22],
  [-32, 16],
  [-36, 8],
]
export const strongholds = [
  { type: 'gate', x: -9, z: 22, turn: 0, edge: 8, gap: 7.9 },
  { type: 'watergate', x: 8, z: 22, turn: 0, edge: 8, gap: 9.9 },
  { type: 'watergate', x: 4, z: -27, turn: PI, edge: 2, gap: 9.9 },
  { type: 'watergate', x: -36, z: -3, turn: -PI / 2, edge: 11, gap: 9.9 },
  { type: 'gate', x: 37, z: -2, turn: PI / 2, edge: 5, gap: 7.9 },
]
export const manor = { x: -9, z: -16.5 },
  pagoda = { x: 23, z: -12 }
export function river(z) {
  return (
    4 +
    smooth(-23, -13, z) * 6.8 -
    smooth(-15, 1, z) * 8.6 +
    smooth(1, 14, z) * 8.5 -
    smooth(14, 20, z) * 2.7 +
    smooth(22, 38, z) * 5 -
    smooth(-27, -65, z) * 15
  )
}
export function canal(x) {
  return -3 + sin((x + 36) * 0.247) * 1.47 * smooth(-36, -30, x) - smooth(-36, -57, x) * 10
}
export const coast = (x) =>
  29.3 +
  1.65 * sin(x * 0.22) +
  1.3 * cos(x * 0.37) -
  smooth(23, 43, abs(x)) * 14 +
  6 * smooth(42, 64, abs(x)) * cos(x * 0.24)
export function width(z) {
  return (
    1.98 + 0.45 * sin((z + 27) * 0.196) ** 2 + smooth(22, 32, z) * 2.6 + 0.7 * exp(-((z + 1) ** 2) / 14)
  )
}
export function shore(x, z) {
  return min(abs(x - river(z)) - width(z), x <= 2.5 ? abs(z - canal(x)) - 1.36 : 50, coast(x) - z)
}
function landGrade(x, z) {
  // The north courts and the pagoda form two high islands above the floodplain.
  return (
    0.54 +
    1.04 * smooth(26, -25, z) +
    2.76 * smooth(15, 5, Math.hypot((x - manor.x) * 0.77, z - manor.z)) +
    2.24 * smooth(10, 3, hypot(x - pagoda.x, z - pagoda.z)) +
    0.12 * sin(x * 0.28 + z * 0.11) * sin(z * 0.24)
  )
}
// Grade the two approaches with the deck. The manor hill would otherwise
// bury the north end of the bridge and leave a step on the opposite bank.
export function streetLevel(x, z) {
  const y = landGrade(x, z)
  for (const b of bridges) {
    const along = abs(b.turn ? z - b.z : x - b.x)
    const across = abs(b.turn ? x - b.x : z - b.z)
    if (across > 2.45 || along > b.span / 2 + 2.68) continue
    const f = smooth(2.45, 0.83, across) * smooth(b.span / 2 + 2.68, b.span / 2, along)
    return y + (landGrade(b.x, b.z) - y) * f
  }
  return y
}

export function elevation(x, z) {
  const dry = shore(x, z)
  if (dry < -0.62) return -1.1
  const upland =
    smooth(36, 61, max(abs(x), -z)) *
    (2.1 + 1.2 * sin(x * 0.24) * cos(z * 0.36) + 0.6 * sin(z * 0.47 + x * 0.44))
  return -1.1 + smooth(-0.62, 0.6, dry) * (1.1 + streetLevel(x, z) + upland)
}
export function segmentDistance(x, z, [x1, z1], [x2, z2]) {
  const a = x2 - x1,
    b = z2 - z1
  const f = max(0, min(1, ((x - x1) * a + (z - z1) * b) / (a * a + b * b || 1)))
  return hypot(x - x1 - f * a, z - z1 - f * b)
}
export function inside(x, z) {
  return wall.every(([a, b], i) => {
    const [c, d] = wall[(i + 1) % wall.length]
    return (c - a) * (z - b) - (d - b) * (x - a) >= 0
  })
}
export function wallDistance(x, z) {
  let d = 100
  for (let i = 0; i < wall.length; i++)
    d = min(d, segmentDistance(x, z, wall[i], wall[(i + 1) % wall.length]))
  return d
}
const atZ = (z) => ({ x: river(z), z, turn: 0, span: 2 * width(z) + 2.08 })
const atX = (x) => ({ x, z: canal(x), turn: PI / 2, span: 5.02 })
export const bridges = [atZ(13), atZ(2), atZ(-14), atX(-9), atX(-24)]
export const roads = [
  [
    2.5,
    [
      [-9, 30],
      [-9, 16],
      [-8.3, 10],
      [-9, 3],
      [-9, -11.8],
    ],
  ],
  [
    1.65,
    [
      [-26, 8],
      [-19, 10],
      [-9, 9.5],
      [-3, 11],
      [3, 13],
      [16, 13],
      [24, 11],
      [30, 6],
    ],
  ],
  [
    1.55,
    [
      [-31, 1],
      [-23, 2],
      [-16, 1],
      [-9, 2],
      [8, 2],
      [20, -1],
      [32, -2],
      [46, -2],
    ],
  ],
  [
    1.68,
    [
      [-24, -14],
      [-20, -10],
      [-9, -10.5],
      [1, -13],
      [6, -14],
      [16, -14],
      [20, -12],
      [26, -13],
      [30, -17],
    ],
  ],
  [
    1.28,
    [
      [-20, 15],
      [-24, 9],
      [-24, 0],
      [-24, -10],
      [-26, -17],
      [-20, -21],
    ],
  ],
  [
    1.22,
    [
      [18, 17],
      [20, 7],
      [19, 0],
      [21, -5],
      [23, -9],
    ],
  ],
  [
    1.1,
    [
      [30, -14],
      [28, -7],
      [27, -3],
      [30, 6],
    ],
  ],
  [
    1.04,
    [
      [-3, 18],
      [0.4, 12],
      [-2.6, 6],
      [-3, 1],
    ],
  ],
  [
    1.03,
    [
      [-20, -20],
      [-12, -22.7],
      [-5, -23],
      [-0.8, -21],
      [2, -14],
    ],
  ],
  [
    1.1,
    [
      [-29, 18],
      [-17, 24],
      [-9, 25],
      [-4, 25],
      [3, 26],
    ],
  ],
  [
    1.1,
    [
      [14, 25],
      [21, 23],
      [31, 18],
    ],
  ],
]
for (const side of [-1, 1]) {
  roads.push([
    0.95,
    Array.from({ length: 43 }, (_, i) => {
      const z = i - 23
      return [river(z) + side * (width(z) + 1.32), z]
    }),
  ])
  roads.push([0.94, Array.from({ length: 34 }, (_, i) => [i - 33, canal(i - 33) + side * 2.53])])
}
export function roadDistance(x, z) {
  let best = 100,
    turn = 0
  for (const [width, points] of roads) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [c, d] = points[i]
      if (
        x < min(a, c) - best - width ||
        x > max(a, c) + best + width ||
        z < min(b, d) - best - width ||
        z > max(b, d) + best + width
      )
        continue
      const dist = segmentDistance(x, z, [a, b], [c, d]) - width / 2
      if (dist < best) {
        best = dist
        turn = Math.atan2(d - b, a - c)
        if ((x - a) * sin(turn) + (z - b) * cos(turn) > 0) turn += PI
      }
    }
  }
  return { distance: best, turn }
}
export function historicLots() {
  const r = generator(1917),
    lots = []
  // Prioritise street fronts, then fill inner courtyards. No board coordinates.
  const candidates = []
  for (let i = 0; i < 6800; i++) {
    const x = 70 * r() - 35,
      z = 46 * r() - 26
    if (!inside(x, z) || wallDistance(x, z) < 3 || shore(x, z) < 2.24) continue
    if ((abs(x - manor.x) < 8.55 && abs(z - manor.z) < 6.68) || hypot(x - pagoda.x, z - pagoda.z) < 4.3)
      continue
    const { distance, turn } = roadDistance(x, z)
    if (distance < 1.21) continue
    if (abs(x + 9) < 3.85 && (z > 15 || z < -5)) continue
    candidates.push({ x, z, turn, priority: distance + r() * 0.9 })
  }
  candidates.sort((a, b) => a.priority - b.priority)
  const real = [
    'shop',
    'house',
    'hall',
    'archive',
    'garden',
    'shrine',
    'pavilion',
    'yard',
    'mill',
    'store',
    'shop',
    'forge',
  ]
  let serial = 0
  for (const { x, z, turn } of candidates) {
    const size = 0.81 + 0.21 * r()
    if (lots.some((p) => hypot(p.x - x, p.z - z) < 1.53 * (p.size + size))) continue
    const form = serial % 6 === 0 ? real[(serial / 6) % real.length] : 'lane' + Math.floor(r() * 6)
    lots.push({ x, z, turn: turn + (r() - 0.5) * 0.16, size, form })
    serial++
  }
  return lots
}

export const shots = [
  ['海上全景', '山海长卷 · 九湾入海', [0, 1.85, 3], [22, 58, 92]],
  ['陈塘关楼', '关楼重檐 · 城南长街', [-9, 3.52, 21.9], [-2, 6.95, 34.1]],
  ['九湾河', '柳荫石桥 · 舟行水巷', [4.7, 1.35, 4], [13, 8.7, 15.9]],
  ['总兵府', '朱门深院 · 登阶望海', [-9, 6.56, -16.6], [-3.1, 12.6, 0.41]],
  ['镇海塔', '塔影入城 · 万家烟火', [20.6, 8.75, -11.9], [36.3, 14.4, -31.2]],
  ['东海口', '商舶归帆 · 出关望潮', [9, 2, 28], [25, 8.3, 44]],
]

// A footpath crossing a canal follows the crown of the matching arch.
export function walkLevel(x, z) {
  for (const b of bridges) {
    const u = b.turn ? z - b.z : x - b.x
    const v = b.turn ? x - b.x : z - b.z
    if (abs(u) <= b.span / 2 && abs(v) < 0.776)
      return streetLevel(b.x, b.z) - 0.012 + 1 - 0.94 * ((abs(u) * 2) / b.span) ** 1.82
  }
  return streetLevel(x, z)
}
