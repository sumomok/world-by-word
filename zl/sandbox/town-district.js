// The 7×7 plot addresses are stable game data. Routes and contours are a
// finer, derived landscape in metres. They never enter the player's JSON.
const { min, max, abs, sin, cos, hypot, round } = Math
const edge = 10.5
const resolution = 4,
  n = 2 * edge * resolution + 1,
  count = n * n
const index = (x, z) => round((z + edge) * resolution) * n + round((x + edge) * resolution)
const coordinate = (i) => i / resolution - edge
const points = Array.from({ length: count }, (_, i) => [coordinate(i % n), coordinate(Math.floor(i / n))])
const dirs = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
]
const steps = [...dirs, [1, 1], [1, -1], [-1, 1], [-1, -1]]
const neighbors = points.map(([x, z], i) =>
  steps.flatMap(([dx, dz]) =>
    abs(x + dx / resolution) <= edge && abs(z + dz / resolution) <= edge ? [i + dx + dz * n] : [],
  ),
)

export function lotKey(items, focus) {
  const lots = items.map(({ x, z, building }) => [x, z, building.turn ?? 0])
  if (focus?.preview) {
    const { x, z } = focus
    const row = lots.find(([a, b]) => a === x && b === z)
    if (row) row[2] = focus.preview.turn ?? 0
    else lots.push([x, z, focus.preview.turn ?? 0])
  }
  return lots.sort(([x, z], [u, v]) => z - v || x - u)
}

function cells(lots) {
  const buildings = lots.map(([x, z, turn]) => {
    const [dx, dz] = dirs[turn]
    x = 3 * x - 9
    z = 3 * z - 9
    return { x, z, dx, dz, door: [x + dx * 1.5, z + dz * 1.5] }
  })
  const clearance = (x, z) => {
    let nearest = 30
    for (const b of buildings) nearest = min(nearest, max(abs(x - b.x), abs(z - b.z)))
    return nearest - 1.25
  }
  return { buildings, clearance }
}

// A binary heap keeps re-routing local even with all 49 doors occupied.
function route(start, goal, cost) {
  const frontier = [],
    d = new Float64Array(count).fill(Infinity),
    parent = new Int32Array(count)
  function add(id, value) {
    let i = frontier.length
    while (i > 0) {
      const j = (i - 1) >> 1
      if (frontier[j][0] <= value) break
      frontier[i] = frontier[j]
      i = j
    }
    frontier[i] = [value, id]
  }
  d[start] = 0
  add(start, 0)
  while (frontier.length) {
    const [value, i] = frontier[0],
      last = frontier.pop()
    if (frontier.length) {
      let j = 0
      while (2 * j + 1 < frontier.length) {
        let k = 2 * j + 1
        if (k + 1 < frontier.length && frontier[k + 1][0] < frontier[k][0]) k++
        if (last[0] <= frontier[k][0]) break
        frontier[j] = frontier[k]
        j = k
      }
      frontier[j] = last
    }
    if (value !== d[i]) continue
    if (goal(i)) {
      const path = [i]
      while (path[0] !== start) path.unshift(parent[path[0]])
      return path
    }
    for (const j of neighbors[i]) {
      const diagonal = abs(j - i) !== 1 && abs(j - i) !== n
      if (
        diagonal &&
        (!Number.isFinite(cost[i + (j > i ? n : -n)]) || !Number.isFinite(cost[j + (j > i ? -n : n)]))
      )
        continue
      const next = value + (cost[i] + cost[j]) * (diagonal ? 0.70710678 : 0.5)
      if (next < d[j]) {
        d[j] = next
        parent[j] = i
        add(j, next)
      }
    }
  }
  throw Error('街巷无法连通')
}

function nearest([x, z], allowed) {
  let best = Infinity,
    id
  for (let i = 0; i < count; i++) {
    if (!allowed(i)) continue
    const p = points[i],
      r = (p[0] - x) ** 2 + (p[1] - z) ** 2
    if (r < best) {
      best = r
      id = i
    }
  }
  return id
}
function smooth(path) {
  for (let j = 0; j < 4; j++)
    path = path.map(([x, z], i) =>
      !i || i === path.length - 1
        ? [x, z]
        : [(path[i - 1][0] + 2 * x + path[i + 1][0]) / 4, (path[i - 1][1] + 2 * z + path[i + 1][1]) / 4],
    )
  return path
}

// Distance fields are stamped locally and then sampled at arbitrary resolution.
function field() {
  const grid = new Float32Array(count).fill(40)
  function mark(x, z, r, falloff = 1) {
    const w = (r + falloff) * resolution,
      a = (x + edge) * resolution,
      b = (z + edge) * resolution
    for (let j = max(0, Math.ceil(b - w)); j <= min(n - 1, b + w); j++)
      for (let i = max(0, Math.ceil(a - w)); i <= min(n - 1, a + w); i++) {
        const k = j * n + i
        grid[k] = min(grid[k], Math.sqrt((i - a) ** 2 + (j - b) ** 2) / resolution - r)
      }
  }
  function sample(x, z) {
    const a = min(n - 1, max(0, (x + edge) * resolution)),
      b = min(n - 1, max(0, (z + edge) * resolution))
    const u = min(n - 2, Math.floor(a)),
      v = min(n - 2, Math.floor(b))
    const i = v * n + u,
      s = a - u,
      t = b - v
    return (grid[i] * (1 - s) + grid[i + 1] * s) * (1 - t) + (grid[i + n] * (1 - s) + grid[i + n + 1] * s) * t
  }
  return { grid, mark, sample }
}

const spines = {
  river: [
    [-9, -7.5],
    [-4.3, -6.2],
    [-1.8, -5.3],
    [4.5, -4.5],
    [4.5, 0.35],
    [2, 2.5],
    [4.5, 5.4],
    [9, 7.5],
  ],
  dune: [
    [9, 9],
    [5, 7.9],
    [2, 5.8],
    [-2, 4.2],
    [-4.6, 1.2],
    [-4.5, -4.5],
    [0, -4.7],
    [4.5, -3.4],
    [4.7, 0.4],
    [2, 2.1],
  ],
  snow: [
    [-9, 6],
    [-6.4, 4],
    [-2, 0.7],
    [-0.6, -2.5],
    [2.6, -3.7],
    [4.5, -1.3],
    [7, 0],
    [10, 2],
  ],
  sky: [
    [-8, 9],
    [-6.3, 6],
    [-5.2, 3.9],
    [-3, 0.3],
    [0.6, -0.1],
    [3, -2.8],
    [6, -4.5],
    [8, -8.4],
  ],
}
// Natural channels are allowed to spread across vacant ground. The canal in
// the delta must always reach all four spillways, even in a fully built town.
function watershed(theme, clear) {
  const water = field()
  function pool(x, z, r) {
    const i = index(x, z)
    if (clear[i] > 0.35) water.mark(x, z, min(r, clear[i] + 0.28), 1.6)
  }
  function reach(samples) {
    for (let j = 1; j < samples.length; j++) {
      const [x, z, r] = samples[j - 1],
        [a, b, s] = samples[j]
      const m = Math.ceil(hypot(a - x, b - z) * 6)
      for (let k = 0; k <= m; k++) pool(x + ((a - x) * k) / m, z + ((b - z) * k) / m, r + ((s - r) * k) / m)
    }
  }
  if (theme === 'river') {
    const cost = clear.map((v, i) => (v < 0.2 ? Infinity : 1 + 1.05 / (0.2 + v) + 0.07 * cos(points[i][1])))
    function flow(from, to, via) {
      const path = [index(...from), ...via.map((p) => nearest(p, (i) => clear[i] > 0.2)), index(...to)]
      for (let j = 1; j < path.length; j++) {
        const section = route(path[j - 1], (i) => i === path[j], cost)
        for (const [x, z] of smooth(section.map((i) => points[i]))) {
          const width = 0.29 + min(1.03, max(0, clear[index(x, z)] - 0.25) * 0.6)
          water.mark(x, z, min(width, 0.31 + 0.68 * (edge - max(abs(x), abs(z)))))
        }
      }
    }
    flow(
      [-4.5, -10.5],
      [-4.5, 10.5],
      [
        [-0.6, -6.3],
        [1.1, -3.6],
        [-1.6, -0.7],
        [-2.7, 2.2],
        [-4.5, 6],
      ],
    )
    flow(
      [-10.5, 4.5],
      [10.5, 4.5],
      [
        [-6, 4.5],
        [-2.7, 2.2],
        [0.7, 3.6],
        [3.5, 4.4],
        [6, 4.5],
      ],
    )
    pool(-2.4, 1.5, 1.69)
  } else if (theme === 'dune') {
    reach([
      [-3.2, -2.4, 0.58],
      [-2.25, -0.75, 1.72],
      [-0.25, 0.3, 2.3],
      [1.6, -0.38, 1.93],
      [2.75, -2.2, 1.28],
      [2.21, -3.35, 0.42],
    ])
    reach([
      [-1.65, 1.05, 1.18],
      [-2.5, 2.4, 0.86],
      [-3.58, 2.84, 0.24],
    ])
  } else if (theme === 'snow') {
    reach([
      [8.9, -8.8, 0.6],
      [7.98, -6.5, 1.02],
      [8.9, -4, 1.06],
      [9, -1, 0.45],
      [8.3, 2.4, 1.08],
      [7.98, 5.17, 1.24],
      [6.63, 7.96, 1.78],
      [4.6, 8.8, 0.3],
    ])
  } else {
    reach([
      [-8.5, 7, 0.59],
      [-7.2, 4.5, 1.29],
      [-3.5, 2.6, 1.46],
      [-1.2, 0.4, 1.05],
      [2.74, -2.98, 1.19],
      [5.9, -4.8, 0.49],
      [7.48, -7.01, 1.55],
      [8.97, -9, 0.59],
    ])
    reach([
      [3.39, 10.5, 0.61],
      [4.58, 9.84, 0.6],
      [5.92, 8.24, 1.24],
      [7.09, 5.67, 0.48],
      [8.66, 3.7, 1.22],
    ])
    reach([
      [8.13, 10.5, 0.71],
      [7.31, 9.61, 0.82],
      [5.92, 8.24, 1.2],
    ])
    reach([
      [-5.47, 10.5, 0.67],
      [-5.85, 9.57, 0.55],
      [-6.66, 7.77, 0.53],
      [-7.24, 4.86, 1.11],
    ])
  }
  return water
}

export function districtPlan(theme, lots) {
  const { buildings, clearance } = cells(lots)
  const clear = points.map(([x, z]) => clearance(x, z)),
    water = watershed(theme, clear)
  const shore = (x, z) => {
    const raw = water.sample(x, z),
      free = clearance(x, z)
    const wave = 0.067 * sin(x * 3.12 + sin(z * 4.75)) + 0.048 * cos(z * 4.83 + x * 1.9)
    return max(raw + wave * min(1, max(0, free - 0.19)), 0.032 - free)
  }
  const land = points.map(([x, z]) => shore(x, z))
  const travel = clear.map((space, i) => {
    if (space < 0.2) return Infinity
    const [x, z] = points[i]
    return (
      1 +
      0.09 * sin(x * 1.1 + z) +
      0.12 * cos(z * 2.3 - x * 0.6) +
      (space < 0.34 ? 0.72 : 0) +
      (max(abs(x), abs(z)) > 10 ? 2 : 0) +
      (land[i] < 0 ? 4 : land[i] < 0.32 ? 0.95 : 0)
    )
  })
  const path = field(),
    roads = [],
    joined = new Set()
  function add(chain, width) {
    chain.forEach((i) => joined.add(i))
    const line = smooth(chain.map((i) => points[i]))
    for (const [x, z] of line) path.mark(x, z, width / 2, 1.7)
    if (line.length > 1) roads.push({ line, width })
  }
  const anchors = (buildings.length ? spines[theme] : []).map((p) =>
    nearest(p, (i) => clear[i] >= 0.2 && land[i] > 0.05),
  )
  for (let j = 1; j < anchors.length; j++) {
    const prev = anchors[j - 1],
      to = anchors[j]
    add(
      route(prev, (i) => i === to, travel),
      theme === 'dune' ? 1.14 : theme === 'sky' ? 0.86 : 1,
    )
  }
  for (const b of buildings) {
    const entry = index(...b.door)
    const branch = route(entry, (i) => joined.has(i), travel)
    add(branch, 0.54)
    // A worn fan connects the foot of each stair to the path. Entrances
    // are allowed to meet even if no recipe links the two buildings.
    const lip = [b.x + b.dx * 0.94, b.z + b.dz * 0.94]
    roads.push({ line: [lip, b.door], width: 0.69 })
    path.mark(...lip, 0.4)
  }
  const props = [],
    hills = []
  const vacant = (x, z) =>
    min(clearance(x, z), path.sample(x, z), shore(x, z), edge + 0.25 - max(abs(x), abs(z)))
  const near = (x, z) => props.some((p) => hypot(p.x - x, p.z - z) < 1.04 * p.scale + 1.02)
  // A free plot can hold several shrubs, a market pitch or a rock outcrop.
  // Offsets are tied to world coordinates rather than the construction order.
  const seed = { river: 13, dune: 47, snow: 67, sky: 89 }[theme]
  const roll = (x, z, s = 0) => {
    const v = sin(x * 43.417 + z * 299.75 + s + seed) * 1894.023
    return v - Math.floor(v)
  }
  let markets = 0
  for (const row of [0, 1])
    for (let z = -9; z <= 9; z += 3)
      for (let x = -9; x <= 9; x += 3) {
        if (clearance(x, z) < 0 || (!row && buildings.length === 0)) continue
        if (buildings.length < 18 && roll(x, z, 31) < (18 - buildings.length) / 25) continue
        let best = -Infinity,
          spot
        for (let k = 0; k < 26; k++) {
          const u = x + (roll(x, z, k) - 0.5) * 1.58,
            v = z + (roll(z, x, k + 41) - 0.5) * 1.58
          const space = vacant(u, v)
          const score = space - 0.32 * abs(min(3, path.sample(u, v)) - 1.25)
          if (space > 0.63 && score > best && !near(u, v)) {
            best = score
            spot = [u, v, space]
          }
        }
        if (!spot) continue
        const [u, v, free] = spot
        const roadside = path.sample(u, v)
        const market =
          buildings.length > 0 &&
          roadside < 1.96 &&
          free > 0.87 &&
          markets < 4 &&
          abs(u) < 9.05 &&
          abs(v) < 8.9
        if ((row === 0) !== market) continue
        const scale = min(1.04, free * 0.84)
        if (market) {
          markets++
          const yaw = Math.atan2(
            path.sample(u - 0.2, v) - path.sample(u + 0.2, v),
            path.sample(u, v - 0.2) - path.sample(u, v + 0.2),
          )
          props.push({ kind: 'market', x: u, z: v, yaw, scale })
        } else if (
          (z < -6 || abs(x) > 8 || theme === 'sky' || theme === 'snow') &&
          free > 1.05 &&
          roll(x, z) > 0.34
        ) {
          const height =
            (theme === 'snow' || theme === 'sky' ? 2.51 : 1.44) *
            (z < 0 ? 1 : 0.52) *
            (0.72 + roll(x, z, 3) * 0.55)
          hills.push({ x: u, z: v, r: min(free * 1.12, 2.25), h: height })
        } else if (props.length - markets < 12)
          props.push({ kind: 'grove', x: u, z: v, yaw: roll(u, v) * 6.28, scale })
      }
  return { theme, buildings, shore, clearance, roads, props, hills, road: path.sample }
}
