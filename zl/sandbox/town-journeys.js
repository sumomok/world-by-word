import * as T from 'three'

const { abs, sin, cos, hypot, PI, min, max } = Math
const tau = PI * 2
const step = 0.1
function resample(points) {
  const spline = new T.CatmullRomCurve3(points.map(([x, z]) => new T.Vector3(x, 0, z)))
  spline.arcLengthDivisions = 400
  return spline.getSpacedPoints(Math.ceil(spline.getLength() / step)).map(({ x, z }) => [x, z])
}
function longest(points, passable) {
  let best = [],
    run = []
  for (const p of points) {
    if (!passable(...p)) {
      run = []
      continue
    }
    run.push(p)
    if (run.length > best.length) best = run
  }
  return best
}

// A road, navigable reach or air lane has to fit an entire vehicle. Rebuild
// these corridors after construction, never drive through a newly occupied lot.
export function passage(plan, bridges, piers = []) {
  const { theme, shore, clearance } = plan
  const dry = theme === 'snow' || theme === 'dune'
  const main = plan.roads.filter((r) => r.width > 0.8).flatMap(({ line }, i) => (i ? line.slice(1) : line))
  const lanes = dry
    ? [main]
    : theme === 'river'
      ? [
          [
            [-4.5, -10.2],
            [-2.1, -7.6],
            [-0.65, -6.23],
            [1, -3.75],
            [0.13, -1.76],
            [-1.6, -0.7],
            [-2.7, 2.2],
            [-4.5, 6],
            [-4.5, 9],
          ],
          [
            [-9.5, 5.2],
            [-6, 4.5],
            [-2.7, 2.2],
            [0.7, 3.6],
            [3.5, 4.4],
            [6, 4.5],
            [10, 4.5],
          ],
        ]
      : [
          [
            [-9, 8.2],
            [-6.7, 4.35],
            [-3.46, 2.52],
            [-1.4, 0.4],
            [1.1, -1],
            [2.7, -2.93],
            [4.4, -3.9],
          ],
          [
            [2.5, 10],
            [5.9, 8.24],
            [7.4, 5.6],
            [8.66, 3.7],
          ],
        ]
  const legal = (x, z) => {
    if (max(abs(x), abs(z)) > 10.36 || clearance(x, z) < 0.54) return false
    if (plan.props.some((p) => hypot(x - p.x, z - p.z) < p.scale * 1.01 + 0.42)) return false
    if (bridges.some((b) => hypot(x - b.x, z - b.z) < 0.58 + b.length * 0.46)) return false
    if (piers.some((p) => hypot(x - p.x, z - p.z) < 0.93)) return false
    if (!dry) return shore(x, z) < (theme === 'sky' ? -0.18 : -0.362)
    return shore(x, z) > 0.38
  }
  let best = []
  for (const line of lanes) {
    if (line.length < 2) continue
    const run = longest(resample(line), legal)
    if (run.length > best.length) best = run
  }
  return best
}

function track(path, { box, peg, light }, tech) {
  const iron = tech ? '#80e9fa' : '#3b434d'
  for (let i = 0; i < path.length - 1; i++) {
    const [x, z] = path[i],
      [u, v] = path[i + 1],
      yaw = -Math.atan2(v - z, u - x)
    if (i % 3 === 0) {
      box(tech ? '#394353' : '#906345', x, 0.028, z, 0.133, 0.065, 0.85, yaw)
      for (const d of [-0.316, 0.316])
        peg(iron, x + sin(yaw) * d, 0.064, z + cos(yaw) * d, 0.047, 0.026, 0.048)
    }
    for (const d of [-0.24, 0.24]) {
      box(iron, (x + u) / 2 + sin(yaw) * d, 0.083, (z + v) / 2 + cos(yaw) * d, 0.128, 0.064, 0.062, yaw)
    }
    if (i === 1 || i === path.length - 3) {
      box(iron, x, 0.16, z, 0.126, 0.24, 0.63, yaw)
      light('#ff7334', x, 0.28, z, 0.135, 0.034, 0.64, yaw)
    }
  }
}

export function journeys(plan, style, group, kit, decorate, bridges, level, sites, piers) {
  const { theme } = plan
  if (!plan.buildings.length) return
  const path = passage(plan, bridges, piers)
  const snow = theme === 'snow',
    sky = theme === 'sky',
    dune = theme === 'dune'
  const tracks = []
  const glints = ripples(plan, group, level)
  if (glints) tracks.push(glints)
  const lanes = walks(plan, sites, path, bridges, piers)
  group.userData.walkers = lanes.length
  if (lanes.length) tracks.push(pedestrians(plan, style, group, lanes))
  if (path.length > 25) {
    const vehicle = decorate(theme, style, [{ kind: 'boat', x: 0, z: 0, scale: snow ? 1 : 0.93 }])
    vehicle.name = { river: '乌篷摇渡', dune: '驼队入市', snow: '山谷矿车', sky: '玉舟巡游' }[theme]
    if (snow) track(path, kit, style === 'tech')
    group.add(vehicle)
    const travel = path.length - 1 - 24
    const point = (s) => {
      const i = Math.floor(s),
        f = s - i
      return path[i].map((value, axis) => value + (path[i + 1][axis] - value) * f)
    }
    tracks.push((t) => {
      const progress = 0.5 + 0.5 * sin(tau * (t - 0.024)),
        s = 12 + travel * progress,
        i = Math.floor(s)
      const [x, z] = path[i],
        [a, b] = path[i + 1]
      // Support the car at the two axles, not at the tangent midpoint.
      const [u, v] = point(s - 5.58),
        [r, h] = point(s + 5.58)
      if (snow) vehicle.position.set((u + r) / 2, 0.114, (v + h) / 2)
      else
        vehicle.position.set(
          x + (a - x) * (s - i),
          dune ? 0.006 : sky ? 0.72 + 0.132 * cos(tau * t * 2) : level + 0.013 * sin(tau * t * 4),
          z + (b - z) * (s - i),
        )
      const turn = dune || sky ? (Math.PI * (1 + Math.tanh(-9 * cos(tau * (t - 0.024))))) / 2 : 0
      vehicle.rotation.y = -Math.atan2(h - v, r - u) + turn
      if (!snow && !dune) vehicle.rotation.z = 0.023 * sin(4 * tau * t)
    })
  }
  const pose = (time) => {
    for (const fn of tracks) fn((time % 20) / 20)
  }
  pose(0)
  return tracks.length ? pose : undefined
}

// Reserve short walks between stalls, away from wheels, piers and landings.
// Busy corners receive a stationary visitor if there is no room to walk.
export function walks(plan, sites, passage, bridges, piers = []) {
  if (!plan.buildings.length) return []
  const { theme } = plan
  const fixtures = sites.flatMap(({ x, z, along }) =>
    along === 'corner'
      ? [[x, z]]
      : [-0.8, 0.8].map((k) => [x + (along === 'x' ? k : 0), z + (along === 'z' ? k : 0)]),
  )
  const clear = (x, z) =>
    plan.clearance(x, z) > 0.24 &&
    plan.shore(x, z) > 0.136 &&
    max(abs(x), abs(z)) < 10.26 &&
    !fixtures.some(([a, b]) => hypot(x - a, z - b) < 0.51) &&
    !bridges.some((p) => hypot(x - p.x, z - p.z) < 0.22 + 0.52 * p.length) &&
    !piers.some((p) => hypot(x - p.x, z - p.z) < 0.37) &&
    !plan.props.some((p) => hypot(x - p.x, z - p.z) < p.scale + 0.156) &&
    ((theme !== 'dune' && theme !== 'snow') || !passage.some(([a, b]) => hypot(x - a, z - b) < 0.68))
  const candidates = []
  for (const { line } of plan.roads) {
    if (line.length < 4) continue
    let run = []
    for (const p of line) {
      if (clear(...p)) {
        if (!run.length) candidates.push(run)
        run.push(p)
      } else run = []
    }
  }
  const chosen = []
  for (const run of candidates.sort((a, b) => b.length - a.length)) {
    if (run.length < 2 || chosen.length >= min(plan.buildings.length, 10)) break
    const route = resample(run)
    if (
      !route.every(
        ([x, z]) => clear(x, z) && chosen.every((lane) => lane.every(([a, b]) => hypot(a - x, b - z) > 0.73)),
      )
    )
      continue
    chosen.push(route)
  }
  return chosen
}

const wardrobe = {
  river: ['#285777', '#b73721', '#587346', '#e19941'],
  dune: ['#953237', '#0e716c', '#6b46a2', '#a93f17'],
  snow: ['#cb422c', '#da8527', '#2e5263', '#496854'],
  sky: ['#29796d', '#bd5347', '#8f577d', '#e9c365'],
}
function pedestrians(plan, style, group, lanes) {
  const { theme } = plan,
    tech = style === 'tech',
    skin = theme === 'dune' ? '#ad663f' : '#ebaf7f'
  const colors = wardrobe[theme]
  const fill = (geometry, capacity) => {
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({ roughness: 0.77, flatShading: true }),
      capacity * lanes.length,
    )
    mesh.name = '街坊'
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  }
  const box = fill(new T.BoxGeometry(), 12),
    round = fill(new T.IcosahedronGeometry(0.5, 1), 4),
    hat = fill(new T.CylinderGeometry(0.17, 0.5, 1, 9), 2)
  const frame = new T.Matrix4(),
    transform = new T.Matrix4(),
    v = new T.Vector3(),
    scale = new T.Vector3(),
    angle = new T.Quaternion(),
    axis = new T.Vector3(0, 0, 1)
  const meshes = [box, round, hat]
  function stamp(mesh, color, x, y, z, w, h, d, roll = 0) {
    const i = mesh.count++
    transform
      .compose(v.set(x, y, z), angle.setFromAxisAngle(axis, roll), scale.set(w, h, d))
      .premultiply(frame)
    mesh.setMatrixAt(i, transform)
    if (first) mesh.setColorAt(i, new T.Color(color))
  }
  let first = true
  return (t) => {
    for (const mesh of meshes) mesh.count = 0
    for (const [k, path] of lanes.entries()) {
      const travel = path.length - 1
      const moving = travel > 10
      const phase = tau * (t * min(3, Math.max(1, Math.round(48 / travel))) + k * 0.382)
      const s = travel * (moving ? 0.5 + 0.5 * sin(phase) : 0.5)
      const i = min(travel - 1, Math.floor(s)),
        [x, z] = path[i],
        [a, b] = path[i + 1]
      const [p, q] = path[max(0, i - 2)],
        [r, h] = path[min(travel, i + 3)]
      const yaw = -Math.atan2(h - q, r - p) + (moving ? (PI * (1 + Math.tanh(-11 * cos(phase)))) / 2 : 0.51)
      const gait = moving ? sin((s * step * PI) / 0.145) * Math.tanh(cos(phase) * 6) : 0
      const body = 0.01 * abs(gait)
      const jacket = colors[k % 4],
        hem = tech ? '#bddfea' : k % 2 ? '#52362f' : '#263447',
        band = tech ? '#64e4eb' : '#ffde83'
      frame.makeRotationY(yaw).setPosition(x + (a - x) * (s - i), 0.005, z + (b - z) * (s - i))
      for (const sign of [-1, 1]) {
        const stride = 0.049 * gait * sign
        stamp(box, hem, stride * 0.5, 0.088 + body, sign * 0.032, 0.048, 0.155, 0.049, stride * 6.8)
        stamp(box, '#352c30', stride + 0.01, 0.026 + body, sign * 0.032, 0.079, 0.04, 0.052)
        stamp(box, jacket, -stride * 0.53, 0.225 + body, sign * 0.08, 0.046, 0.136, 0.048, -stride * 8.2)
        stamp(round, skin, -stride, 0.154 + body, sign * 0.08, 0.047, 0.049, 0.048)
      }
      stamp(box, jacket, 0, 0.223 + body, 0, 0.099, 0.168, 0.128)
      stamp(box, band, 0, 0.207 + body, 0, 0.106, 0.024, 0.139)
      stamp(round, skin, 0.008, 0.357 + body, 0, 0.125, 0.13, 0.127)
      stamp(round, hem, -0.009, 0.39 + body, 0, 0.138, 0.089, 0.136)
      if (theme === 'snow' || tech) {
        stamp(hat, band, 0.006, 0.418 + body, 0, 0.169, 0.092, 0.16)
        stamp(box, '#233d4d', 0.069, 0.376 + body, 0, 0.028, 0.039, 0.104)
      } else {
        stamp(
          hat,
          theme === 'dune' ? '#fff1c8' : k % 2 ? '#eab761' : '#a55b37',
          0,
          0.432 + body,
          0,
          0.211,
          0.072,
          0.211,
        )
      }
      if (k % 2 === 0) {
        stamp(box, '#8e4e30', -0.094, 0.239 + body, 0, 0.097, 0.149, 0.141)
        stamp(box, band, -0.094, 0.264 + body, 0, 0.102, 0.029, 0.148)
      }
    }
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true
      if (first) m.instanceColor.needsUpdate = true
    }
    first = false
  }
}

// The travelling highlights stay on open water. Each ripple is instanced
// once and runs on the same 20 second clock as the workshop mechanisms.
function ripples(plan, group, level) {
  const seeds = []
  for (let i = 0; i < 700; i++) {
    const x = 19.95 * (((i * 0.75487766) % 1) - 0.5),
      z = 19.95 * (((i * 0.5698403) % 1) - 0.5)
    if (plan.shore(x, z) < -0.32 && plan.road(x, z) > 0.2) seeds.push([x, z])
  }
  if (!seeds.length) return
  const m = new T.InstancedMesh(
    new T.RingGeometry(0.78, 1, 23, 1, 0, PI * 0.82).rotateX(-PI / 2),
    new T.MeshBasicMaterial({
      color: '#d9ffff',
      transparent: true,
      depthWrite: false,
      opacity: 0.54,
      side: T.DoubleSide,
      toneMapped: false,
    }),
    seeds.length,
  )
  m.name = '粼光'
  m.frustumCulled = false
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(m)
  const matrix = new T.Matrix4()
  return (t) => {
    seeds.forEach(([x, z], i) => {
      const f = tau * (t * (2 + (i % 4)) + i * 0.9135),
        w = 0.025 + 0.129 * (1 + sin(f)) * 0.5
      matrix.makeScale(w, 1, 0.036).setPosition(x + 0.092 * cos(f), level + 0.009, z + 0.038 * sin(f))
      m.setMatrixAt(i, matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }
}
