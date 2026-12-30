import * as T from 'three'
import { generator, wall, strongholds } from './pass-plan.js'
import { damageMeshes } from './pass-damage-parts.js'

const { abs, min, max, sqrt, hypot, sin, cos } = Math
const up = new T.Vector3(0, 1, 0)
const clamp = (x) => min(1, max(0, x))

// Flood adaptation of the pavilion model in 爆破空间. Each support has its
// own seat, tributary weight and reserve. The frame has no loops: first
// establish live seats from the ground up, then return load from the roof.
// Resistance is in game units of accumulated momentum flux, not SI design
// strength. Low-density pieces may float, tile and masonry normally sink.
const properties = {
  //               density, resistance, reserve over initial load
  base: [2.4, Infinity, Infinity],
  canopy: [0.9, 0.29, 1.3],
  counter: [1.15, 0.42, 1.4],
  cart: [0.86, 0.14, 1.7],
  mast: [0.74, 0.87, 1.8],
  arm: [1.12, 0.41, 1.5],
  post: [1.28, 12.5, 1.88],
  wall: [1.58, 4.3, 1.6],
  deck: [1.11, 15, 2.25],
  door: [0.67, 0.51, 2],
  window: [1.08, 0.93, 2],
  lantern: [1.14, 0.47, 2],
  sign: [0.69, 0.52, 2],
  balcony: [0.86, 2.65, 2],
  awning: [0.87, 1.28, 2],
  gable: [1.65, 14, 2],
  roof: [1.5, 14, 2],
  ridge: [1.36, 10, 2],
  frame: [1.09, 15.4, 1.85],
  lime: [1.67, 5, 1.7],
  tiles: [1.5, 14, 2],
  trim: [1.25, 3.8, 2],
  glass: [1.5, 0.6, 2],
  leaf: [0.65, 1, 2],
  bolt: [1.35, 1, 2],
  rail: [0.73, 1, 2],
  arch: [2.1, 56, 1.7],
  sill: [2.2, 82, 2],
  guard: [1.42, 24, 2],
  parapet: [1.43, 5.6, 2],
  eave: [1.43, 25, 2],
  turret: [1.36, 30, 2],
  crown: [1.43, 25, 2],
}

function seats(name, parts) {
  const [tag, side, bay] = name.split(':')
  const floor = tag.endsWith('1') ? 1 : 0
  const top = parts.has('deck1') ? 'deck1' : 'deck0'
  const kind = tag.replace(/[01]$/, '')
  switch (kind) {
    case 'canopy':
      return ['counter']
    case 'arm':
      return ['mast']
    case 'post':
    case 'wall':
      return floor ? ['deck0'] : ['base']
    case 'window':
    case 'door':
      return ['wall' + floor + ':' + side]
    case 'deck':
      return [
        'post' + floor + ':1',
        'post' + floor + ':-1',
        'wall' + floor + ':1',
        'wall' + floor + ':-1',
      ]
    case 'gable':
    case 'roof':
      return [top]
    case 'lantern':
    case 'balcony':
    case 'sign':
      return ['wall0:1', 'deck0']
    case 'awning':
      return parts.has('frame') ? ['frame'] : ['wall0:1']
    case 'ridge':
      return ['roof:1', 'roof:-1']
    case 'tiles':
    case 'glass':
    case 'trim':
      return ['frame', 'lime']
    case 'arch':
      return ['base']
    case 'sill':
      return ['arch:2']
    case 'guard':
      return ['sill']
    case 'parapet':
      return bay === undefined || bay === 'span' ? ['sill'] : ['arch:' + bay]
    case 'eave':
      return ['guard']
    case 'turret':
      return ['guard']
    case 'crown':
      return ['turret']
    case 'base':
      return []
    default:
      return ['base']
  }
}
function distribute(site) {
  const list = site.order
  for (const p of list) {
    p.load = p.mass
    p.live = 0
    for (const q of p.seats) if (!q.free) p.live += q.weight
  }
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]
    if (p.free || !p.live) continue
    for (const q of p.seats) if (!q.free) q.load += (p.load * q.weight) / p.live
  }
}
function assemble(site, main, details) {
  const parts = site.parts
  const order = (site.order = [])
  function visit(p) {
    if (p.seats) return
    p.seats = seats(p.name, parts)
      .map((name) => parts.get(name))
      .filter(Boolean)
    for (const q of p.seats) visit(q)
    p.kind = p.name.split(':')[0].replace(/[01]$/, '')
    const [density, resistance, reserve] = properties[p.kind]
    const secondary =
      site.type === 'gate' && !['rail', 'bolt'].includes(p.kind) && p.name.split(':').length > 2
    const rnd = secondary ? details : main
    p.density = density
    p.weight = p.kind === 'post' ? 2.4 : 1
    p.reserve = reserve
    const { x, y, z } = p.half
    p.mass = max(0.024, density * 8 * x * y * z)
    p.bend = new T.Vector3()
    p.bendRate = new T.Vector3()
    p.previous = new T.Vector3()
    p.axes = [new T.Vector3(), new T.Vector3(), new T.Vector3()]
    const shape = p.shape
    p.bounds = shape.length()
    p.inertia = max(0.017, (p.bounds * p.bounds) / 3)
    p.long = shape.x > shape.y && shape.x > shape.z ? 0 : shape.y > shape.z ? 1 : 2
    p.short = shape.x < shape.y && shape.x < shape.z ? 0 : shape.y < shape.z ? 1 : 2
    p.radius = min(0.52, max(0.08, 0.72 * Math.cbrt(x * y * z)))
    p.leaf = ['leaf', 'rail', 'bolt'].includes(p.kind)
    p.resistance = resistance * site.strength * (0.8 + 0.4 * rnd())
    p.bias = rnd() * 2 - 1
    p.lag = (0.086 + 0.123 * rnd()) * (site.type === 'gate' ? 1.44 : 1)
    p.low = p.home.y - p.half.y
    order.push(p)
  }
  for (const p of parts.values()) visit(p)
  distribute(site)
  for (const p of order) p.capacity = p.load * p.reserve
}

function restore(site) {
  site.damaged = site.collapsed = false
  for (const p of site.order) {
    p.position.copy(p.home)
    p.rotation.copy(site.orientation)
    p.spin.set(0, 0, 0)
    p.bend.set(0, 0, 0)
    p.bendRate.set(0, 0, 0)
    p.velocity.set(0, 0, 0)
    p.stain = p.stress = p.delay = p.age = p.soak = 0
    p.contacts = 0
    p.contact = false
    p.next = null
    p.free = p.entered = p.sleep = false
    p.dirty = true
  }
  distribute(site)
}

// Each surviving seat transports its share of a child's original pose.
// The tilted floor rotates about the remaining support line. Once its
// last connection is lost it keeps that angular momentum during the
// short joint-release interval. A roof never waits in its original pose
// while its bearings are already falling away.
function frameMotion() {
  const pivot = new T.Vector3(),
    arm = pivot.clone(),
    target = pivot.clone()
  const angle = pivot.clone(),
    axis = pivot.clone(),
    movement = pivot.clone()
  const tilt = new T.Quaternion(),
    inherited = tilt.clone(),
    joint = tilt.clone()
  return function flex(p, water, yielding, dt) {
    const { site, position, rotation } = p
    if (!p.seats.length) return
    let live = 0
    target.set(0, 0, 0)
    pivot.set(0, 0, 0)
    for (const q of p.seats) {
      if (q.free) continue
      joint.multiplyQuaternions(q.rotation, site.inverse)
      arm.subVectors(p.home, q.home).applyQuaternion(joint).add(q.position)
      target.addScaledVector(arm, q.weight)
      pivot.addScaledVector(q.home, q.weight)
      live += q.weight
      if (live === q.weight) inherited.copy(joint)
      else inherited.slerp(joint, q.weight / live)
    }
    if (!live) {
      p.velocity.y -= 9.81 * dt
      position.addScaledVector(p.velocity, dt)
      const rate = p.spin.length()
      if (rate > 1e-6) {
        axis.copy(p.spin).multiplyScalar(1 / rate)
        rotation.premultiply(joint.setFromAxisAngle(axis, rate * dt)).normalize()
      }
      p.dirty = true
      return
    }
    target.multiplyScalar(1 / live)
    pivot.multiplyScalar(1 / live)
    angle.set(0, 0, 0)
    if (p.kind === 'deck' && p.seats.some((q) => q.free)) {
      // Torque from self-weight acts toward the lost bearing. Balanced
      // front and back damage, for example, causes no sideways roll.
      pivot.y = p.low
      arm.subVectors(p.home, pivot)
      angle
        .set(arm.z, 0, -arm.x)
        .multiplyScalar(0.41 / site.scale.x)
        .clampLength(0, 0.42)
    } else {
      pivot.copy(p.home)
      pivot.y = p.low
    }
    const strain = min(1, p.stress) ** 2
    if (strain || yielding) {
      axis.set(water.vz, 0, -water.vx).normalize()
      angle.addScaledVector(axis, 0.17 * strain + 0.21 * yielding)
    }
    // Bending has inertia. A change of bearing must not instantly reverse
    // the angular velocity of the two stories above it.
    p.bendRate.addScaledVector(angle.sub(p.bend), 68 * dt).multiplyScalar(1 / (1 + 12 * dt))
    p.bend.addScaledVector(p.bendRate, dt)
    const radians = p.bend.length()
    if (radians > 1e-6) {
      tilt.setFromAxisAngle(axis.copy(p.bend).multiplyScalar(1 / radians), radians)
      arm.subVectors(p.home, pivot)
      movement.copy(arm).applyQuaternion(tilt).sub(arm).applyQuaternion(inherited)
      target.add(movement)
      inherited.multiply(tilt)
    }
    inherited.multiply(site.orientation).normalize()
    if (p.kind === 'deck' && p.seats.some((q) => q.free && q.kind === 'post'))
      target.y = min(target.y, position.y)
    // Damp short transients when several supports disappear on one tick.
    const k = min(1, 26 * dt)
    p.velocity
      .subVectors(target, position)
      .multiplyScalar(k / dt)
      .clampLength(0, 4.5)
    joint.copy(rotation).invert().premultiply(inherited)
    p.spin
      .set(joint.x, joint.y, joint.z)
      .multiplyScalar((2 * k) / dt)
      .clampLength(0, 3.6)
    if (p.velocity.lengthSq() + p.spin.lengthSq() < 1e-10) return
    position.addScaledVector(p.velocity, dt)
    rotation.slerp(inherited, k)
    p.dirty = true
  }
}

// Gravity and buoyancy act through the centre and submerged part of the
// oriented bounds. A spatial hash limits contacts to nearby fragments.
function debrisWorld(sim, api) {
  const turn = new T.Quaternion(),
    identity = new T.Quaternion(),
    axis = new T.Vector3()
  const sample = {},
    eddy = {}
  const homes = new Map()
  let largest = 0
  function register(site, turn) {
    const { x, y, z } = site.origin
    const roof = Math.max(...site.order.map((p) => p.home.y + p.half.y))
    const box = {
      site,
      x,
      y,
      z,
      roof,
      // A workshop may batch all decorative stonework with the plinth.
      // Only the actual low pedestal remains as a continuous surface.
      foundation: y + min(site.parts.get('base')?.half.y * 2 || 0, 0.16 * site.scale.y),
      c: cos(turn),
      s: sin(turn),
      a: site.scale.x,
      b: 0.94 * site.scale.z,
    }
    for (let i = Math.floor((x - 2.3) / 4); i <= Math.floor((x + 2.3) / 4); i++)
      for (let j = Math.floor((z - 2.3) / 4); j <= Math.floor((z + 2.3) / 4); j++) {
        const k = i + 128 * j
        if (!homes.has(k)) homes.set(k, [])
        homes.get(k).push(box)
      }
  }
  // Contacts with the next parcel are resolved in the original lot's
  // rotated frame. A failed ground floor opens that route for flotsam.
  function hitHouse(p) {
    const { position: r, velocity: v, radius } = p
    p.floor = -Infinity
    const near = homes.get(Math.floor(r.x / 4) + 128 * Math.floor(r.z / 4))
    if (!near) return
    for (const { site, x, y, z, c, s, a, b, roof, foundation } of near) {
      const u = c * (r.x - x) - s * (r.z - z),
        w = s * (r.x - x) + c * (r.z - z)
      if (abs(u) < a && abs(w) < b) p.floor = max(p.floor, foundation)
      if (p.site === site || site.collapsed || r.y < y || r.y - radius > roof) continue
      const dx = a + radius - abs(u),
        dz = b + radius - abs(w)
      if (dx <= 0 || dz <= 0) continue
      const i = dx <= dz ? (u > 0 ? 1 : -1) : 0,
        j = dx > dz ? (w > 0 ? 1 : -1) : 0
      const nx = i * c + j * s,
        nz = -i * s + j * c
      const closing = max(0, -(v.x * nx + v.z * nz))
      const shift = min(dx, dz)
      r.x += shift * nx
      r.z += shift * nz
      v.x += closing * 1.16 * nx
      v.z += closing * 1.16 * nz
      p.spin.y += (v.z * nx - v.x * nz) * 0.14
    }
  }
  const moving = []
  const hash = new Map(),
    beds = new Map()
  const barriers = wall.map(([x, z], i) => {
    const [u, v] = wall[(i + 1) % wall.length]
    const length = hypot(u - x, v - z)
    return {
      x,
      z,
      length,
      dx: (u - x) / length,
      dz: (v - z) / length,
      gates: strongholds.filter((g) => g.edge === i),
    }
  })
  // Pieces must thread a real opening while the wall is above water.
  function confine(p, radius) {
    const { position: a, velocity: v } = p
    if (a.y > 3.8 || (abs(a.x) < 18 && a.z < 19 && a.z > -24)) return
    for (const b of barriers) {
      const r = a.x - b.x,
        s = a.z - b.z
      const distance = b.dx * s - b.dz * r
      if (abs(distance) >= radius) continue
      const along = b.dx * r + b.dz * s
      if (along < 0 || along > b.length) continue
      if (
        b.gates.some(
          (g) =>
            g.edge === 8 &&
            sim.gates[g.type === 'gate' ? 0 : 1].broken &&
            hypot(a.x - g.x, a.z - g.z) < (g.type === 'gate' ? 1.32 : 2.67),
        )
      )
        continue
      const sign = distance < 0 ? -1 : 1,
        nx = -b.dz * sign,
        nz = b.dx * sign
      const impulse = max(0, -(v.x * nx + v.z * nz)) * 1.15
      // A piece from the top of a gate may already straddle the wall
      // when its seat fails. Do not eject it an entire wall width at once.
      const penetration = min(0.16, radius - abs(distance))
      a.x += penetration * nx
      a.z += penetration * nz
      v.x += impulse * nx
      v.z += impulse * nz
      p.spin.multiplyScalar(0.79)
    }
  }
  // Keep the local axes of the contact box in world space. The bounds
  // of a thin board change significantly even during a single tick.
  const orientation = new T.Quaternion()
  function bounds(p) {
    if (p.pitch) orientation.multiplyQuaternions(p.rotation, p.pitch)
    else orientation.copy(p.rotation)
    const a = p.axes
    a[0].set(1, 0, 0).applyQuaternion(orientation)
    a[1].set(0, 1, 0).applyQuaternion(orientation)
    a[2].set(0, 0, 1).applyQuaternion(orientation)
    p.extent = reach(p, up)
  }
  function reach(p, n) {
    const a = p.axes,
      h = p.shape
    return abs(n.dot(a[0])) * h.x + abs(n.dot(a[1])) * h.y + abs(n.dot(a[2])) * h.z
  }

  // Separating axes of two oriented boxes. The nine edge-cross-edge
  // axes keep narrow falling beams from snagging on empty corners.
  const delta = new T.Vector3(),
    normal = delta.clone(),
    cross = delta.clone()
  const rp = delta.clone(),
    rq = delta.clone(),
    tangent = delta.clone()
  const rewind = delta.clone(),
    entry = delta.clone()
  let penetration, first, last, swept
  function overlap(p, q, n) {
    const distance = n.dot(delta)
    const width = reach(p, n) + reach(q, n)
    const depth = width - abs(distance)
    // Reverse-time interval of overlap along this axis. The last time
    // shared by all axes is the first contact during forward motion.
    const travel = swept ? rewind.dot(n) : 0
    if (abs(travel) < 1e-7) {
      if (depth <= 0) return false
    } else {
      const start = (-width - distance) / travel,
        end = (width - distance) / travel
      first = max(first, min(start, end))
      if (max(start, end) < last) {
        last = max(start, end)
        entry.copy(n).multiplyScalar(travel > 0 ? 1 : -1)
      }
      if (first >= last) return false
    }
    if (depth < penetration) {
      penetration = depth
      normal.copy(n)
      if (distance < 0) normal.negate()
    }
    return true
  }
  function collide(p, q) {
    const a = p.position,
      b = q.position
    if (abs(a.y - b.y) > p.extent + q.extent + 0.48) return
    const size = p.bounds + q.bounds
    delta.subVectors(a, b)
    if (delta.lengthSq() > (size + 0.48) ** 2) return
    rewind.subVectors(p.previous, a)
    if (!q.sleep) rewind.add(b).sub(q.previous)
    swept = rewind.lengthSq() > 0.000064
    if (delta.lengthSq() > size * size && (!swept || delta.length() > size + rewind.length()))
      return
    penetration = Infinity
    first = 0
    last = 1
    for (let i = 0; i < 3; i++) if (!overlap(p, q, p.axes[i]) || !overlap(p, q, q.axes[i])) return
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        cross.crossVectors(p.axes[i], q.axes[j])
        if (cross.lengthSq() > 0.00001 && !overlap(p, q, cross.normalize())) return
      }
    // Rewind just the normal component. Sliding and rolling continue,
    // while a thin shutter cannot cross a resting slab in one step.
    if (last < 1) {
      normal.copy(entry)
      penetration = last * normal.dot(rewind)
    }
    // Use an estimated contact point along the segment between the two
    // centres, weighted by their relative thickness along the normal.
    const u = p.velocity,
      v = q.velocity
    const d = reach(p, normal),
      mix = d / (d + reach(q, normal))
    rp.crossVectors(delta, normal).multiplyScalar(-mix)
    rq.crossVectors(delta, normal).multiplyScalar(1 - mix)
    const approach = tangent.subVectors(u, v).dot(normal)
    const speed = approach + rp.dot(p.spin) - rq.dot(q.spin)
    const invA = 1 / p.mass,
      invB = q.sleep ? 0 : 1 / q.mass
    const shift = (last < 1 ? penetration : min(0.09, 0.79 * penetration)) / (invA + invB)
    a.addScaledVector(normal, shift * invA)
    b.addScaledVector(normal, -shift * invB)
    if (q.sleep && normal.y > 0.55) p.contact = true
    if (speed >= 0) return
    // Angular leverage reduces the translational impulse off-centre.
    const ia = invA / p.inertia,
      ib = invB / q.inertia
    const impulse = (-1.08 * speed) / (invA + invB + ia * rp.lengthSq() + ib * rq.lengthSq())
    u.addScaledVector(normal, impulse * invA)
    v.addScaledVector(normal, -impulse * invB)
    p.spin.addScaledVector(rp, impulse * ia)
    q.spin.addScaledVector(rq, -impulse * ib)
    tangent.addScaledVector(normal, -approach)
    const friction = min(0.5 / (invA + invB), (0.41 * impulse) / max(0.001, tangent.length()))
    u.addScaledVector(tangent, -friction * invA)
    v.addScaledVector(tangent, friction * invB)
  }

  // Two force samples locate the centre of buoyancy and let a door bob
  // in a wave instead of rotating around its centre at a prescribed rate.
  function wetForces(p, dt) {
    const a = p.position,
      v = p.velocity,
      h = p.shape
    const beam = p.axes[p.long],
      face = p.axes[p.short]
    const span = h.getComponent(p.long) * 0.57
    const dx = beam.x * span,
      dy = beam.y * span,
      dz = beam.z * span
    const extent = max(0.025, p.extent - abs(dy) * 0.88)
    const f = sim.sample(a.x + dx, a.z + dz, sample)
    const g = sim.sample(a.x - dx, a.z - dz, eddy)
    const u = f.depth > 0.012 ? clamp((f.surface - a.y - dy + extent) / (2 * extent)) : 0
    const w = g.depth > 0.012 ? clamp((g.surface - a.y + dy + extent) / (2 * extent)) : 0
    const immersion = (u + w) / 2
    if (immersion && !p.entered) {
      p.entered = true
      const side = u > w ? 1 : -1
      const surface = side > 0 ? f.surface : g.surface
      const impact = -v.y + side * (p.spin.x * dz - p.spin.z * dx)
      if (impact > 0.55 && a.y + p.extent > surface) {
        const power = clamp(0.36 * impact * p.radius)
        api.onSplash?.(a.x + side * dx, surface, a.z + side * dz, v.x, v.z, power)
      }
    }
    if (!immersion) p.entered = false
    if (immersion) {
      const relativeX = u * (f.vx - v.x) - w * (g.vx - v.x)
      const relativeZ = u * (f.vz - v.z) - w * (g.vz - v.z)
      const torque = dt / (2 * p.inertia * p.density)
      const lift = 9.81 * (u - w)
      p.spin.x += (2.8 * dy * relativeZ - dz * lift) * torque
      p.spin.z += (dx * lift - 2.8 * dy * relativeX) * torque
      p.spin.y += 2.8 * (dz * relativeX - dx * relativeZ) * torque
      const drag = 1 - Math.exp((-dt * 2.8 * immersion) / p.density)
      v.x += ((u * f.vx + w * g.vx) / (u + w) - v.x) * drag
      v.z += ((u * f.vz + w * g.vz) / (u + w) - v.z) * drag
      if (p.density < 1) {
        const righting = (face.y < 0 ? -1 : 1) * immersion * dt * 4.4
        p.spin.x -= face.z * righting
        p.spin.z += face.x * righting
      }
    }
    v.x /= 1 + 0.14 * dt
    v.z /= 1 + 0.14 * dt
    v.y += 9.81 * dt * (immersion / p.density - 1)
    v.y /= 1 + dt * (0.18 + 3.72 * immersion)
    p.spin.multiplyScalar(1 / (1 + dt * (0.23 + 2.6 * immersion))).clampLength(0, 6)
  }
  function ground(p, dt) {
    const a = p.position,
      v = p.velocity
    const bed = max(p.floor, sim.sample(a.x, a.z, sample).bed)
    if (a.y - p.extent > bed + 0.001) return
    p.contact = true
    // The first edge strike dissipates energy and topples a tile toward
    // its resting face. Recompute the support height *after* rotating.
    if (p.density >= 1) {
      axis.copy(p.axes[p.short])
      if (axis.y < 0) axis.negate()
      const angle = Math.acos(clamp(axis.y))
      if (angle > 0.001) {
        turn.setFromUnitVectors(axis, up).slerp(identity, 1 - min(1, (dt * 3) / angle))
        p.rotation.premultiply(turn).normalize()
        bounds(p)
      }
    }
    a.y = bed + p.extent
    if (v.y < 0) v.y = v.y < -0.72 ? -v.y * 0.14 : 0
    v.x *= 0.64
    v.z *= 0.64
    p.spin.multiplyScalar(0.52)
  }
  const cell = 3.5
  function key(a) {
    return Math.floor(a.x / cell) + 256 * Math.floor(a.z / cell)
  }
  function tick(dt) {
    hash.clear()
    for (const p of moving) {
      const a = p.position
      p.contact = false
      if (!p.age) bounds(p)
      // Non-leaf members already advanced with their supports this tick.
      // Keep that swept segment for contacts without applying gravity twice.
      if (p.age || p.leaf) {
        wetForces(p, dt)
        const speed = p.spin.length()
        if (speed > 1e-5) {
          axis.copy(p.spin).multiplyScalar(1 / speed)
          p.rotation.premultiply(turn.setFromAxisAngle(axis, speed * dt)).normalize()
          bounds(p)
        }
        p.previous.copy(a)
        a.addScaledVector(p.velocity, dt)
      } else {
        wetForces(p, 0)
      }
      p.age += dt
      hitHouse(p)
      const pier = abutment(p)
      // Members already below the cap leave through the side. Snapping
      // those back onto it would catapult the walls through the roof.
      if (pier > -Infinity && p.previous.y - p.extent >= pier - 0.08) p.floor = max(p.floor, pier)
      else confine(p, p.radius + 0.68)
      const bucket = key(a)
      // Sleeping rubble retains its final orientation as static support.
      // Neighbouring fragments touch actual boxes, not a raised grid cell.
      const radius = Math.ceil((p.bounds + largest) / cell)
      for (let ix = -radius; ix <= radius; ix++)
        for (let iz = -radius; iz <= radius; iz++) {
          const k = bucket + ix + iz * 256
          for (let q = hash.get(k); q; q = q.next) collide(p, q)
          for (let q = beds.get(k); q; q = q.next) collide(p, q)
        }
      p.next = hash.get(bucket)
      hash.set(bucket, p)
      p.dirty = true
    }
    // Final terrain projection after all pair impulses, so a neighbouring
    // collision cannot drive an earlier body beneath the ground.
    for (let i = moving.length - 1; i >= 0; i--) {
      const p = moving[i]
      ground(p, dt)
      if (!p.contact) {
        p.contacts = 0
        continue
      }
      p.contacts++
      if (p.density < 1 || p.contacts * dt < 0.53) continue
      if (p.velocity.lengthSq() > 0.04 || p.spin.lengthSq() > 0.16) continue
      p.velocity.set(0, 0, 0)
      p.spin.set(0, 0, 0)
      p.sleep = true
      const k = key(p.position)
      p.next = beds.get(k)
      beds.set(k, p)
      moving[i] = moving.at(-1)
      moving.pop()
    }
  }
  // The two piers remain after the centre span is lost. A gate roof
  // can come to rest on the stonework instead of falling through it.
  function abutment(p) {
    if (p.site.type !== 'gate' || p.leaf) return -Infinity
    const { origin, index } = p.site
    const x = abs(p.position.x - origin.x)
    return abs(p.position.z - origin.z) < 1.46 && x > (index ? 2.6 : 1.2) && x < (index ? 5 : 4)
      ? origin.y + 2.52
      : -Infinity
  }
  return {
    tick,
    register,
    touching(p) {
      const a = p.position
      bounds(p)
      const floor = max(p.site.origin.y, sim.sample(a.x, a.z, sample).bed) + 0.18
      return a.y - p.extent < floor
    },
    release(p) {
      largest = max(largest, p.bounds)
      moving.push(p)
    },
    reset() {
      largest = moving.length = 0
      hash.clear()
      beds.clear()
    },
  }
}

export function createDamage(world, sim, lots) {
  const meshes = damageMeshes(world),
    sites = [],
    bodies = [],
    rnd = generator(17939),
    details = generator(973),
    furniture = generator(52313)
  const api = {
    lots,
    sites,
    damaged: 0,
    collapsed: 0,
    harbourTotal: 0,
    harbourDamaged: 0,
    harbourCollapsed: 0,
    detached: 0,
    place,
    bake,
    step,
    update,
    reset,
  }
  const debris = debrisWorld(sim, api),
    flow = {},
    local = {}
  const flex = frameMotion()
  function place(type, index, model, x, y, z, turn = 0, w = 1, h = w, d = w, tint = 0xffffff) {
    const site = {
      type,
      index,
      origin: new T.Vector3(x, y, z),
      scale: new T.Vector3(w, h, d),
      orientation: new T.Quaternion().setFromAxisAngle(up, turn),
      tint: new T.Color(tint),
      strength:
        type === 'house' ? 0.68 + 0.77 * rnd() : type === 'harbour' ? 0.47 + 0.36 * rnd() : 1,
    }
    site.inverse = site.orientation.clone().invert()
    if (type === 'harbour') api.harbourTotal++
    site.parts = meshes.bind(model, site)
    // The visual sluice planks extend below the irregular canal bed.
    // Only their exposed length can tear off. Retain the top joint and
    // shorten the buried toe before fitting its mass and contact body.
    if (type === 'gate')
      for (const p of site.parts.values()) {
        if (!p.name.endsWith(':toe')) continue
        const bed = sim.sample(p.home.x, p.home.z, local).bed
        const top = p.home.y + p.half.y
        const half = max(0.006, min(p.half.y, 0.5 * (top - bed)))
        p.offset.premultiply(new T.Matrix4().makeScale(1, half / p.half.y, 1))
        p.home.y = max(bed + half, top - half)
        p.half.y = half
      }
    assemble(site, type === 'fixture' ? furniture : rnd, details)
    if (type === 'house' || type === 'harbour') debris.register(site, turn)
    bodies.push(...site.order)
    sites.push(site)
  }
  function bake() {
    meshes.bake(bodies)
    reset()
  }
  function reset() {
    api.damaged = api.collapsed = api.harbourDamaged = api.harbourCollapsed = api.detached = 0
    debris.reset()
    for (const site of sites) restore(site)
    update()
  }
  function update() {
    for (const p of bodies) if (p.dirty) meshes.pose(p)
  }
  function detach(p, water) {
    const site = p.site
    p.free = p.dirty = true
    p.stain = max(p.stain, 0.22)
    debris.release(p)
    api.detached++
    const home = site.type === 'house',
      dock = site.type === 'harbour'
    if (!site.damaged) {
      site.damaged = true
      if (home) api.damaged++
      if (dock) api.harbourDamaged++
    }
    if (!site.collapsed && ['deck0', 'frame', 'guard', 'arch:1'].includes(p.name)) {
      site.collapsed = true
      if (home) {
        api.collapsed++
        sim.collapse(site.index)
      }
      if (dock) api.harbourCollapsed++
    }
    // Only immersed members receive a direct horizontal impulse. Dry
    // upper stories inherit the displacement and spin of their supports.
    if (!p.leaf) {
      const sample = sim.sample(p.position.x, p.position.z, local)
      const immersion =
        sample.depth > 0.01
          ? clamp((sample.surface - p.position.y + p.half.y) / max(0.08, 2 * p.half.y))
          : 0
      const transfer = (0.42 * immersion) / (0.7 + sqrt(p.mass) * 0.5)
      p.velocity.x += (sample.vx - p.velocity.x) * transfer
      p.velocity.z += (sample.vz - p.velocity.z) * transfer
      p.spin.x += sample.vz * transfer * 0.62
      p.spin.z -= sample.vx * transfer * 0.62
      p.spin.y += p.bias * transfer * 0.9
      return
    }
    const { vx, vz } = water
    const speed = hypot(vx, vz)
    const impulse = min(1, 0.84 / (0.65 + sqrt(p.mass) * 0.23))
    const vx0 = vx * impulse + p.bias * 1.8
    const vz0 = min(vz * impulse, -3.45)
    p.velocity.set(vx0, 0.42 + abs(p.bias) * 0.44, vz0)
    p.spin
      .set(vz0, 0.4 * p.bias, -vx0)
      .normalize()
      .multiplyScalar(min(3.5, 0.7 + abs(p.bias) * 1.4 + speed * 0.28) * impulse)
    p.spin.y += p.bias * 4.2
    p.spin.z += 1.22 * cos(7 * p.bias)
    api.onSplash?.(p.home.x, water.surface, p.home.z, vx0, vz0, 0.56)
  }

  function gateLoad(p, gate, water, dt) {
    if (p.leaf) {
      // At high differential pressure the centre bends first. Let the
      // latch tear loose and the shock reach the jambs across the span.
      const arc = clamp(1 - abs(p.center.x) / (p.site.index ? 2.6 : 1.2))
      const flex = gate.damage ** 2 * (0.95 + 0.05 * sin(sim.time * 48 + p.bias))
      p.position.z = p.home.z - (0.06 + arc * 0.27) * flex
      p.rotation.setFromAxisAngle(up, flex * p.center.x * 0.041)
      p.stain = 0.2 * gate.damage
      p.dirty = true
      if (gate.broken) {
        const lag = (p.kind === 'bolt' ? 0 : 0.36 * (1 - arc)) + (p.bias + 1) * 0.04
        if (sim.time - gate.brokenAt >= lag) detach(p, water)
      }
    } else if (gate.broken && p.kind === 'arch') {
      const distance = abs(Number(p.name.split(':')[1]) - 2)
      const erode = min(2, max(0, water.surface - p.site.origin.y)) * water.vz ** 2
      const seam = p.name.split(':').length > 2 ? 1 + 0.26 * p.bias : 1
      p.stress += (dt * erode * seam) / ((p.site.index ? 14 : 23) * (1 + distance * 0.64))
    }
  }
  function hydraulicLoad(p, dt) {
    const f = sim.sample(p.home.x, p.home.z, local)
    if (f.depth < 0.018 || f.surface < p.low) return
    const wet = clamp((f.surface - p.low) / max(0.08, p.half.y * 2))
    const speed2 = min(36, f.vx * f.vx + f.vz * f.vz)
    p.soak = min(1, p.soak + wet * dt * 0.135)
    // Dynamic pressure is proportional to speed squared. Saturation
    // weakens joints slowly; receding or still water cannot add impact.
    p.stress += (dt * wet * (speed2 + 0.036 * p.soak) * (1 + 0.58 * p.soak)) / p.resistance
  }
  function step(dt) {
    if (!(dt > 0)) return
    for (const site of sites) {
      const { type, origin, order, index } = site
      const g = type === 'gate' ? sim.gates[index] : null
      const water = sim.sample(origin.x, origin.z, flow)
      if (!site.damaged && (g ? !g.damage : water.depth < 0.01 || water.surface < origin.y - 0.18))
        continue
      let recalc = false
      for (const p of order) {
        if (p.kind === 'base' || p.free) continue
        p.previous.copy(p.position)
        if (g) gateLoad(p, g, water, dt)
        else hydraulicLoad(p, dt)
        if (p.free) {
          recalc = true
          continue
        }
        const quality = 1 - 0.53 * min(1, p.stress)
        const overload = p.load / (quality * p.capacity)
        const unsupported = p.seats.length > 0 && !p.live
        if (unsupported || overload > 1) p.delay += dt * (unsupported ? 1 : min(1.5, overload - 1))
        const yielding = clamp(p.delay / p.lag)
        if (!p.leaf) flex(p, water, yielding, dt)
        // A tumbling story can reach the pavement before the last joint's
        // delay expires. Hand it to contact resolution on that same tick.
        const impact = (unsupported || site.collapsed) && p.velocity.y < -0.32 && debris.touching(p)
        if (p.stress >= 1 || yielding >= 1 || impact) {
          detach(p, water)
          recalc = true
        } else if (!p.leaf) {
          const stain = min(0.47, p.soak * 0.22 + p.stress * 0.32)
          if (abs(stain - p.stain) > 0.031) {
            p.stain = stain
            p.dirty = true
          }
        }
      }
      if (recalc) distribute(site)
    }
    debris.tick(dt)
  }
  return api
}
