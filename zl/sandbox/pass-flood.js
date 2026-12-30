// Local-inertial shallow water in scene units. Depth is cell-centred and
// signed discharges are staggered on the +X and +Z faces. The model keeps
// gravity, inertia and drag but omits momentum advection and vertical flow.
// Coefficients are tuned for the miniature city.
import {
  elevation,
  historicLots,
  inside,
  roadDistance,
  smooth,
  streetLevel,
  strongholds,
} from './pass-plan.js'

const { max, min, abs, sin, cos } = Math
const dx = 0.5,
  nx = 217,
  nz = 199,
  x0 = -54,
  z0 = -45
const count = nx * nz,
  edge = count - nx
const field = () => new Float32Array(count)
const step = 1 / 30,
  gravity = 9.81
const wallHeight = 3.05 // Height of the crenellations above street grade.

// Only the offshore edge is driven. The bore, reflections and inundation
// inside the domain all result from face fluxes, including the gate jets.
function offshore(x, t) {
  t -= 0.0009 * (x - 5) ** 2
  if (t < 0) return 0
  return (
    1.62 * smooth(0, 1.6, t) +
    0.78 * smooth(5, 20, t) +
    2.78 * smooth(20, 41, t) +
    0.53 * (smooth(0.2, 1.25, t) - smooth(1.25, 4, t))
  )
}

// max(eta)-max(bed) reconstructs the part of a face which can convey
// water. Adjacent wet cells at rest preserve their common free surface.
function discharge(q, a, b, sill, friction, dt) {
  const h = max(a, b) - sill
  if (h <= 0) return 0
  const head = max(a, sill) - max(b, sill)
  q += ((gravity * dt) / dx) * h * head
  // Implicit quadratic bed drag, using the updated unconstrained flux.
  q /= 1 + (dt * friction * abs(q)) / (h * h + 0.0005)
  // Each donor can drain at most a quarter of its volume per neighbour.
  // This also stops residual momentum crossing an exposed bed step.
  const limit = (dx * 0.25) / dt
  return q > 0 ? min(q, limit * max(0, a - sill)) : max(q, -limit * max(0, b - sill))
}

function bilerp(arr, i, u, v) {
  return (
    (arr[i] * (1 - u) + arr[i + 1] * u) * (1 - v) +
    (arr[i + nx] * (1 - u) + arr[i + nx + 1] * u) * v
  )
}

// Upwind transport on the four signed faces. Both suspended sediment and
// entrained air follow the same donor-cell rule, including flow reversal.
function tracer(a, i, h, left, right, back, front, ratio) {
  const c = a[i]
  return max(
    0,
    c * h +
      ratio *
        (left * (left > 0 ? a[i - 1] : c) -
          right * (right < 0 ? a[i + 1] : c) +
          back * (back > 0 ? a[i - nx] : c) -
          front * (front < 0 ? a[i + nx] : c)),
  )
}

// Oriented, porous footprints follow the building foundations. Collapse
// removes most of the resistance while keeping some drag from the debris.
function footprint({ x, z, turn, size }, town, bed) {
  const cells = [],
    c = cos(turn),
    s = sin(turn)
  const radius = Math.hypot(1.1, 1.04) * size
  const left = max(0, Math.ceil((x - x0 - radius) / dx))
  const right = min(nx - 1, Math.floor((x - x0 + radius) / dx))
  const bottom = max(0, Math.ceil((z - z0 - radius) / dx))
  const top = min(nz - 1, Math.floor((z - z0 + radius) / dx))
  for (let j = bottom; j <= top; j++) {
    for (let k = left; k <= right; k++) {
      const i = k + j * nx
      if (!town[i] || bed[i] <= 0) continue
      const a = x0 + k * dx - x,
        b = z0 + j * dx - z
      if (abs(c * a - s * b) < 1.1 * size && abs(s * a + c * b) < 1.04 * size) cells.push(i)
    }
  }
  return cells
}

export function createFlood(lots = historicLots()) {
  const bed = field(),
    depth = field(),
    vx = field(),
    vz = field()
  const eta = field()
  // A passive, finite supply of fines. Stock and suspended load (h * silt)
  // use the same arbitrary mass per plan area. The bed elevation stays put.
  const stock = field(),
    deposit = field()
  const foundations = new Uint8Array(count)
  let silt = field(),
    mixed = field(),
    air = field(),
    nextAir = field()
  let qx = field(),
    qz = field(),
    nextX = field(),
    nextZ = field()
  const crestX = field(),
    crestZ = field(),
    drag = field(),
    natural = field()
  const town = new Uint8Array(count)
  let dryCells = 0
  const gates = strongholds.slice(0, 2).map(({ x, z }) => ({
    x,
    z,
    damage: 0,
    broken: false,
    brokenAt: null,
    aperture: 0,
    discharge: 0,
  }))
  const openings = gates.map(() => [])
  for (let i = 0; i < count; i++) {
    const x = x0 + (i % nx) * dx,
      z = z0 + Math.floor(i / nx) * dx
    bed[i] = elevation(x, z)
    town[i] = Number(inside(x, z))
    if (town[i] && bed[i] > 0.2) dryCells++
    // Smooth pavement and river beds route the first wave into the alleys.
    const paved = bed[i] >= 0 && town[i] && roadDistance(x, z).distance < 0.12
    natural[i] = bed[i] < 0 ? (town[i] ? 0.023 : 0.006) : paved ? 0.043 : 0.22
    // Clean offshore reservoir, fine sand along the beach, loose earth on
    // the banks and alleys. Stone pavement has much less to wash away.
    stock[i] = bed[i] < -1 ? (town[i] ? 0.16 : 0) : paved ? 0.22 : 0.71
  }
  const homes = lots.map((lot) => footprint(lot, town, bed))

  // The wall is an overtoppable weir on faces crossing the polygon.
  // This keeps the original terrain and its interpolated surface intact.
  for (let i = 0; i < count; i++) {
    const x = x0 + (i % nx) * dx,
      z = z0 + Math.floor(i / nx) * dx
    const right = i % nx < nx - 1,
      next = i < edge
    crestX[i] = right ? max(bed[i], bed[i + 1]) : Infinity
    crestZ[i] = next ? max(bed[i], bed[i + nx]) : Infinity
    if (right && town[i] !== town[i + 1]) crestX[i] = streetLevel(x + dx / 2, z) + wallHeight
    if (next && town[i] !== town[i + nx]) {
      crestZ[i] = streetLevel(x, z + dx / 2) + wallHeight
      for (let k = 0; k < gates.length; k++) {
        const g = gates[k]
        if (abs(z - g.z) < dx && abs(x - g.x) < (k === 0 ? 1.2 : 2.6)) openings[k].push(i)
      }
    }
  }
  function reset() {
    sim.time = sim.inundation = sim.siltExport = 0
    for (const a of [vx, vz, qx, qz, nextX, nextZ, silt, mixed, air, nextAir]) a.fill(0)
    for (let i = 0; i < count; i++) {
      eta[i] = max(0, bed[i])
      depth[i] = eta[i] - bed[i]
    }
    drag.set(natural)
    deposit.set(stock)
    for (const home of homes)
      for (const i of home) {
        drag[i] = 2.8
        deposit[i] = 0
        foundations[i] = 1
      }
    for (let k = 0; k < gates.length; k++) {
      Object.assign(gates[k], {
        damage: 0,
        broken: false,
        brokenAt: null,
        aperture: 0,
        discharge: 0,
      })
      for (const i of openings[k]) crestZ[i] = Infinity
    }
  }
  function collapse(index) {
    if (!homes[index]) return
    for (const i of homes[index]) {
      if (!foundations[i]) continue
      foundations[i] = 0
      drag[i] = 0.41
      deposit[i] += 0.89
    }
  }
  function breach(dt) {
    for (let k = 0; k < gates.length; k++) {
      const g = gates[k]
      if (g.broken) continue
      let load = 0
      for (const i of openings[k]) {
        const sill = max(bed[i], bed[i + nx])
        const outer = max(0, eta[i + nx] - sill),
          inner = max(0, eta[i] - sill)
        load += outer * outer - inner * inner
      }
      // Integrate excess hydrostatic thrust on timber above its bearing
      // capacity. The two gates differ in span, sill and bracing.
      const capacity = k === 0 ? 0.35 : 1.1
      const rate = (load / openings[k].length - capacity) / 12
      g.damage = min(1, g.damage + dt * max(0, rate))
      if (g.damage < 1) continue
      g.broken = true
      g.brokenAt = sim.time
      for (const i of openings[k]) crestZ[i] = max(bed[i], bed[i + nx])
    }
  }
  // Releasing the latch starts a breach. Planks in the centre are swept out
  // first. Restrict the signed face flux itself, so both cells see exactly
  // the same quantity of water and sediment crossing the opening.
  function openGates(dt) {
    for (let k = 0; k < gates.length; k++) {
      const gate = gates[k]
      if (!gate.broken) continue
      const age = sim.time - gate.brokenAt + dt
      const faces = openings[k]
      const middle = (faces.length - 1) / 2
      let open = 0,
        flow = 0
      for (let j = 0; j < faces.length; j++) {
        const i = faces[j]
        const delay = (abs(j - middle) / middle) * (k ? 0.19 : 0.13)
        const fraction = smooth(delay, delay + 0.18, age)
        open += fraction
        nextZ[i] *= fraction
        flow -= nextZ[i] * dx
      }
      gate.aperture = open / faces.length
      gate.discharge = flow
    }
  }
  function integrate(dt) {
    sim.time += dt
    for (let i = edge; i < count; i++) {
      eta[i] = offshore(x0 + (i - edge) * dx, sim.time)
      depth[i] = eta[i] - bed[i]
    }
    breach(dt)
    // A small, symmetric diffusion of momentum along each axis damps grid
    // oscillations at the front without leaking mass across a closed gate.
    // The outer X faces have infinite crests so qx is zero at row breaks.
    const e = 4 * dt
    for (let i = 0; i < edge; i++) {
      const a = eta[i]
      const q1 = qx[i] * (1 - 2 * e) + e * ((i === 0 ? 0 : qx[i - 1]) + qx[i + 1])
      const q2 =
        qz[i] * (1 - 2 * e) +
        e * ((i < nx ? 0 : qz[i - nx]) + (i + nx >= edge ? qz[i] : qz[i + nx]))
      nextX[i] = discharge(q1, a, eta[i + 1], crestX[i], (drag[i] + drag[i + 1]) / 2, dt)
      nextZ[i] = discharge(q2, a, eta[i + nx], crestZ[i], (drag[i] + drag[i + nx]) / 2, dt)
    }
    openGates(dt)
    ;[nextX, qx] = [qx, nextX]
    ;[nextZ, qz] = [qz, nextZ]
    // The last row is an offshore reservoir. Its inward velocity gives
    // the flux entering the simulated domain, including any reflected wave.
    for (let i = edge; i < count; i++) {
      vz[i] = qz[i - nx] / depth[i]
      sim.siltExport += max(0, qz[i - nx]) * silt[i - nx] * dt * dx
    }
    let wet = 0
    const vent = Math.exp(-dt * 1.12)
    for (let i = 0; i < edge; i++) {
      const left = i === 0 ? 0 : qx[i - 1],
        back = i < nx ? 0 : qz[i - nx]
      const h = max(0, depth[i] + ((left - qx[i] + back - qz[i]) * dt) / dx)
      const water = max(h, depth[i], 0.08)
      vx[i] = (left + qx[i]) * (0.5 / water)
      vz[i] = (back + qz[i]) * (0.5 / water)
      // Upwind tracer flux on the same four staggered faces as water. A
      // closed gate is impermeable even when its opposite bank is muddy.
      // A thin retreating film leaves its load behind for the next surge.
      if (h > 0 || depth[i] > 0) {
        const load = tracer(silt, i, depth[i], left, qx[i], back, qz[i], dt / dx)
        const speed2 = vx[i] * vx[i] + vz[i] * vz[i]
        // Bounded pickup by bed shear and settling in slack water. Keep
        // both terms local; erosion cannot exceed the remaining supply.
        const up = min(deposit[i], dt * 0.099 * max(0, speed2 - 0.26))
        const down = load * min(1, (dt * 0.047) / max(0.0001, h * (1 + 2 * speed2)))
        const carried = h < 0.002 ? 0 : min(h, load + up - down)
        deposit[i] = max(0, deposit[i] + load - carried)
        mixed[i] = carried ? carried / h : 0
        // A compressing bore and drag against a drowned obstacle entrain
        // air. Track the proxy on simulation ticks so a seek to a breach
        // preserves its downstream plume, regardless of display frame rate.
        const churn = tracer(air, i, depth[i], left, qx[i], back, qz[i], dt / dx)
        const impact = max(0, h - depth[i] - dt * 0.13) * min(1, speed2 * 0.55)
        const dragAir = dt * min(0.8, drag[i] * max(0, speed2 - 0.43)) * 0.51
        nextAir[i] = h > 0.026 ? min(1, (vent * churn + impact * 1.47 + dragAir) / h) : 0
      } else mixed[i] = nextAir[i] = 0
      depth[i] = h
      eta[i] = bed[i] + h
      if (town[i] && bed[i] > 0.2 && h > 0.12) wet++
    }
    ;[silt, mixed] = [mixed, silt]
    ;[air, nextAir] = [nextAir, air]
    sim.inundation = wet / dryCells
  }
  function advance(dt = step) {
    dt = min(dt, sim.duration - sim.time)
    if (!(dt > 0)) return
    const n = max(1, Math.ceil(dt / step - 1e-10))
    for (let i = 0; i < n; i++) integrate(dt / n)
    if (sim.time > sim.duration - 1e-9) sim.time = sim.duration
  }
  function sample(x, z, out = {}) {
    const a = max(0, min(nx - 1, (x - x0) / dx)),
      b = max(0, min(nz - 1, (z - z0) / dx))
    const j = min(nx - 2, Math.floor(a)),
      k = min(nz - 2, Math.floor(b))
    const u = a - j,
      v = b - k,
      i = j + k * nx
    out.bed = bilerp(bed, i, u, v)
    out.depth = bilerp(depth, i, u, v)
    out.vx = bilerp(vx, i, u, v)
    out.vz = bilerp(vz, i, u, v)
    out.surface = out.bed + out.depth
    return out
  }
  const sim = {
    nx,
    nz,
    x0,
    z0,
    dx,
    bed,
    depth,
    vx,
    vz,
    deposit,
    foundations,
    get silt() {
      return silt
    },
    get air() {
      return air
    },
    siltExport: 0,
    gates,
    time: 0,
    duration: 60,
    inundation: 0,
    step: advance,
    reset,
    collapse,
    sample,
  }
  reset()
  return sim
}
