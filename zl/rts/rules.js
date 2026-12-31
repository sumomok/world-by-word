// Crossroads. All distances use ground cells. Times are integral 100 ms steps.
export const W = 80,
  H = 46,
  HZ = 10,
  LIMIT = HZ * 240,
  VERSION = 'rift-1'
export const BRIDGES = [12, 34]
export const SPAWNS = [
  { x: 12.5, y: 25.5 },
  { x: 67.5, y: 20.5 },
]
export const CHANNEL = (y) => 40 + 2.25 * Math.sin((y - 23) * 0.197) + 1.04 * Math.sin((y - 23) * 0.36)
export const bridgeAt = (y) => BRIDGES.some((v) => Math.abs(y - v) < 3.01)
export const ROCKS = [
  [21, 8, 2.6],
  [13, 37, 2.4],
  [30, 23, 3],
  [7, 7, 2.1],
  [33, 40, 1.8],
  [24, 32, 1.65],
].flatMap(([x, y, r]) => [
  { x, y, r },
  { x: W - x, y: H - y, r },
])
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const at = (x, y) => Math.floor(x) + Math.floor(y) * W
export const inside = (x, y) => x >= 0.5 && x <= W - 0.5 && y >= 0.5 && y <= H - 0.5
export function ground(x, y) {
  if (!inside(x, y)) return false
  if (Math.abs(x - CHANNEL(y)) < 3.25 && !bridgeAt(y)) return false
  return !ROCKS.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 < p.r * p.r)
}
export const TERRAIN = Uint8Array.from(
  { length: W * H },
  (_, i) => +ground((i % W) + 0.5, Math.floor(i / W) + 0.5),
)
export const oreFields = [
  [5.5, 22.5],
  [6.5, 29.5],
  [26.5, 13.5],
  [30.5, 34.5],
]
  .flatMap(([x, y], i) => [
    { x, y, amount: i < 2 ? 990 : 2493 },
    { x: W - x, y: H - y, amount: i < 2 ? 990 : 2493 },
  ])
  .map((p, i) => ({ ...p, id: -1 - i }))
export const kinds = {
  core: {
    name: '指挥枢纽',
    hp: 1550,
    r: 2.25,
    sight: 14,
    building: true,
    cap: 14,
    produces: ['worker'],
    range: 7,
    power: 16,
    rate: 13,
    wind: 3,
  },
  camp: {
    name: '机兵营',
    hp: 620,
    r: 1.6,
    sight: 9,
    building: true,
    cost: 105,
    time: 72,
    produces: ['scout', 'rifle'],
  },
  relay: { name: '前线矿站', hp: 445, r: 1.35, sight: 10, building: true, cost: 90, time: 59 },
  grid: { name: '供能塔', hp: 360, r: 1.05, sight: 8, building: true, cost: 60, time: 47, cap: 12 },
  forge: {
    name: '重工厂',
    hp: 760,
    r: 1.75,
    sight: 10,
    building: true,
    cost: 155,
    time: 105,
    requires: 'camp',
    produces: ['tank', 'mortar'],
  },
  tower: {
    name: '哨戒炮',
    hp: 420,
    r: 1.15,
    sight: 12,
    building: true,
    cost: 95,
    time: 68,
    requires: 'camp',
    range: 8.25,
    power: 19,
    rate: 10,
    wind: 2,
  },
  worker: { name: '采集艇', hp: 54, r: 0.49, sight: 8, speed: 3.45, cost: 40, time: 44, pop: 1 },
  scout: {
    name: '追风车',
    hp: 62,
    r: 0.55,
    sight: 13,
    speed: 5.35,
    cost: 45,
    time: 42,
    pop: 1,
    range: 4.2,
    power: 9,
    rate: 7,
    wind: 1,
  },
  rifle: {
    name: '突击机兵',
    hp: 108,
    r: 0.51,
    sight: 9,
    speed: 3.05,
    cost: 55,
    time: 48,
    pop: 2,
    range: 5,
    power: 13,
    rate: 9,
    wind: 2,
  },
  tank: {
    name: '铁卫战车',
    hp: 275,
    r: 0.85,
    sight: 10,
    speed: 2.32,
    cost: 110,
    time: 78,
    pop: 4,
    range: 6.5,
    power: 35,
    rate: 16,
    wind: 4,
  },
  mortar: {
    name: '震地炮车',
    hp: 114,
    r: 0.73,
    sight: 10,
    speed: 2.2,
    cost: 115,
    time: 91,
    pop: 3,
    range: 9.5,
    power: 46,
    rate: 25,
    wind: 7,
  },
}
export const structures = ['camp', 'grid', 'forge', 'tower', 'relay']
export const army = (u) => !!kinds[u.type]?.speed && u.type !== 'worker'
export const time = (t) =>
  String(Math.floor(t / 600)).padStart(2, '0') + ':' + String(Math.floor(t / 10) % 60).padStart(2, '0')
export const teamName = (s) => (s === 0 ? '苍岚' : '赤焰')
export const capOf = (units) =>
  Math.min(
    62,
    units.reduce((v, u) => v + (u.done ? kinds[u.type].cap || 0 : 0), 0),
  )
export const popOf = (units) =>
  units.reduce(
    (v, u) =>
      v + (kinds[u.type].pop || 0) + (u.queue || []).reduce((z, item) => z + kinds[item.type].pop, 0),
    0,
  )
export const canSee = (units, target) =>
  units.some(
    (u) =>
      (u.done || u.progress > 0) &&
      (u.x - target.x) ** 2 + (u.y - target.y) ** 2 <= ((u.done ? kinds[u.type].sight : 3) + 0.05) ** 2,
  )
export function footprint(type, x, y, units, nodes) {
  const spec = kinds[type]
  if (!spec?.building || !Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y)) return false
  const r = spec.r
  if (x < r + 1 || y < r + 1 || x > W - r - 1 || y > H - r - 1 || Math.abs(x - CHANNEL(y)) < 6 + r)
    return false
  if (
    ROCKS.some((p) => distance(p, { x, y }) < r + p.r + 0.65) ||
    nodes.some((p) => distance(p, { x, y }) < r + 1.8)
  )
    return false
  return !units.some((u) => kinds[u.type].building && distance(u, { x, y }) < r + kinds[u.type].r + 1)
}
export const openings = ['突袭', '重装', '固守']
export const descriptions = [
  '轻装快速集结，优先袭扰采矿线。',
  '较早建造重工厂，编入重装和远程火力。',
  '架设哨戒炮稳住基地，侦察后组织反击。',
]
