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
    p.velocity.set(0, 0, 0)
    p.stain = p.stress = p.delay = p.age = p.soak = 0
    p.contacts = 0
    p.next = null
    p.free = p.entered = p.sleep = false
    p.dirty = true
  }
  distribute(site)
}

// Gravity and buoyancy act through the centre and submerged part of the
// oriented bounds. Rigid contact uses the actual projected vertical extent,
// with small horizontal contact proxies for broad-phase rubble separation.
function debrisWorld(sim, api) {
  const matrix = new T.Matrix4(),
    turn = new T.Quaternion(),
    identity = new T.Quaternion(),
    axis = new T.Vector3()
  const sample = {},
    eddy = {}
  const homes = new Map()
  function register(site, turn) {
    const { x, y, z } = site.origin
    const roof = Math.max(...site.order.map((p) => p.home.y + p.half.y))
    const box = {
      site,
      x,
      y,
      z,
      roof,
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
    const near = homes.get(Math.floor(r.x / 4) + 128 * Math.floor(r.z / 4))
    if (!near) return
    for (const { site, x, y, z, c, s, a, b, roof } of near) {
      if (p.site === site || site.collapsed || r.y < y || r.y - radius > roof) continue
      const u = c * (r.x - x) - s * (r.z - z),
        w = s * (r.x - x) + c * (r.z - z)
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
      const penetration = radius - abs(distance)
      a.x += penetration * nx
      a.z += penetration * nz
      v.x += impulse * nx
      v.z += impulse * nz
      p.spin.multiplyScalar(0.79)
    }
  }
  function collide(p, q) {
    const a = p.position,
      b = q.position
    const dx = a.x - b.x,
      dy = a.y - b.y,
      dz = a.z - b.z
    const r = p.radius + q.radius,
      sq = dx * dx + dy * dy + dz * dz
    if (sq >= r * r || sq < 1e-9) return
    const d = sqrt(sq),
      nx = dx / d,
      ny = dy / d,
      nz = dz / d
    const u = p.velocity,
      v = q.velocity
    const approaching = min(0, (u.x - v.x) * nx + (u.y - v.y) * ny + (u.z - v.z) * nz)
    const ratio = p.mass / (p.mass + q.mass)
    const shift = min(0.059, (r - d) * 0.43)
    axis.set(nx, ny, nz)
    a.addScaledVector(axis, shift * (1 - ratio))
    b.addScaledVector(axis, -shift * ratio)
    u.addScaledVector(axis, -approaching * 1.1 * (1 - ratio))
    v.addScaledVector(axis, approaching * 1.1 * ratio)
    if (approaching < -0.3) {
      p.spin.multiplyScalar(0.82)
      q.spin.multiplyScalar(0.82)
    }
  }
  function tick(dt) {
    hash.clear()
    for (let i = moving.length - 1; i >= 0; i--) {
      const p = moving[i],
        a = p.position,
        v = p.velocity
      const h = p.half
      const f = sim.sample(a.x, a.z, sample)
      p.age += dt
      const m = matrix.makeRotationFromQuaternion(p.rotation).elements
      const extent = max(0.03, abs(m[1]) * h.x + abs(m[5]) * h.y + abs(m[9]) * h.z)
      const immersion = f.depth > 0.012 ? clamp((f.surface - a.y + extent) / (2 * extent)) : 0
      if (immersion && !p.entered) {
        p.entered = true
        if (v.y < -0.6 && a.y + extent > f.surface) {
          api.onSplash?.(a.x, f.surface, a.z, v.x, v.z, clamp(-0.3 * v.y * p.radius))
        }
      }
      const drag = 1 - Math.exp(-dt * (0.17 + (2.8 * immersion) / p.density))
      v.x += ((immersion ? f.vx : 0) - v.x) * drag
      v.z += ((immersion ? f.vz : 0) - v.z) * drag
      v.y += 9.81 * dt * (immersion / p.density - 1)
      v.y /= 1 + dt * (0.18 + 3.72 * immersion)
      // A loose board tends to present its broad face to the waterline.
      if (immersion && p.density < 1) {
        const k = h.x < h.y && h.x < h.z ? 0 : h.y < h.z ? 4 : 8
        const torque = (m[k + 1] < 0 ? -1 : 1) * immersion * dt * 5.2
        p.spin.x -= m[k + 2] * torque
        p.spin.z += m[k] * torque
        // Velocity shear across the ends spins the drifting beam.
        const long = h.x > h.y && h.x > h.z ? 0 : h.y > h.z ? 4 : 8
        const dx = m[long] * 0.55,
          dz = m[long + 2] * 0.55
        sim.sample(a.x + dx, a.z + dz, eddy)
        const moment = dz * eddy.vx - dx * eddy.vz
        sim.sample(a.x - dx, a.z - dz, eddy)
        p.spin.y += 2.34 * dt * immersion * (moment - dz * eddy.vx + dx * eddy.vz)
      }
      p.spin.multiplyScalar(1 / (1 + dt * (0.23 + 2.1 * immersion)))
      const speed = p.spin.length()
      if (speed > 1e-5) {
        axis.copy(p.spin).multiplyScalar(1 / speed)
        p.rotation.premultiply(turn.setFromAxisAngle(axis, speed * dt)).normalize()
      }
      a.addScaledVector(v, dt)
      confine(p, p.radius + 0.68)
      hitHouse(p)
      // Horizontal grid bins bound work even during simultaneous failures.
      const key = Math.floor(a.x / 1.1) + 256 * Math.floor(a.z / 1.1)
      const bed = f.bed + (beds.get(key) ?? 0)
      if (a.y - extent <= bed) {
        a.y = bed + extent
        v.y = max(0, -0.18 * v.y)
        v.x *= 0.61
        v.z *= 0.61
        p.spin.multiplyScalar(0.56)
        // A tile resting on one corner still has a gravity moment. Let it
        // tip onto a broad face before it joins the settled rubble bed.
        p.contacts++
        if (p.density >= 1) {
          const k = h.x < h.y && h.x < h.z ? 0 : h.y < h.z ? 4 : 8
          axis.set(m[k], m[k + 1], m[k + 2]).multiplyScalar(m[k + 1] < 0 ? -1 : 1)
          turn.setFromUnitVectors(axis, up)
          const angle = 2 * Math.acos(clamp(turn.w))
          if (angle > 0.02) {
            turn.slerp(identity, 1 - min(1, (dt * 3) / angle))
            p.rotation.premultiply(turn).normalize()
          }
        }
        if (p.density >= 1 && p.contacts * dt > 0.53 && (v.lengthSq() < 0.032 || p.age > 4.5)) {
          beds.set(key, min(0.52, (beds.get(key) ?? 0) + extent * 0.37))
          p.sleep = p.dirty = true
          p.velocity.set(0, 0, 0)
          p.spin.set(0, 0, 0)
          moving[i] = moving.at(-1)
          moving.pop()
          continue
        }
      }
      for (let ix = -1; ix <= 1; ix++)
        for (let iz = -1; iz <= 1; iz++)
          for (let q = hash.get(key + ix + iz * 256); q; q = q.next) collide(p, q)
      p.next = hash.get(key)
      hash.set(key, p)
      p.dirty = true
    }
  }
  return {
    moving,
    tick,
    register,
    reset() {
      moving.length = 0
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
  const rotation = new T.Quaternion(),
    axis = new T.Vector3()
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
    if (type === 'harbour') api.harbourTotal++
    site.parts = meshes.bind(model, site)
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
    debris.moving.push(p)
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
    const gate = site.type === 'gate'
    const { vx, vz } = water
    const speed = hypot(vx, vz)
    const impulse = min(1, 0.84 / (0.65 + sqrt(p.mass) * 0.23))
    const transfer = gate && !p.leaf ? 0.32 : 1
    const vx0 = vx * impulse * transfer + p.bias * (p.leaf ? 1.8 : 0.47)
    const vz0 = gate
      ? min(vz * impulse * transfer, p.leaf ? -3.45 : -0.68)
      : vz * impulse + sin(p.bias * 9) * 0.38
    // The floor above a failing beam already shares part of its descent.
    let drop = -0.26
    if (!p.live) for (const q of p.seats) drop = min(drop, max(-2.5, q.velocity.y * 0.74))
    p.velocity.set(vx0, p.leaf ? 0.42 + abs(p.bias) * 0.44 : drop, vz0)
    p.spin
      .set(vz0, 0.4 * p.bias, -vx0)
      .normalize()
      .multiplyScalar(min(3.5, 0.7 + abs(p.bias) * 1.4 + speed * 0.28) * impulse)
    p.spin.y += p.bias * (p.leaf ? 4.2 : 1.63)
    if (gate) p.spin.z += 1.22 * cos(7 * p.bias)
    if (gate && p.leaf) api.onSplash?.(p.home.x, water.surface, p.home.z, vx0, vz0, 0.56)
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
        if (yielding) {
          // A failed seat tips before releasing the rigid member above it.
          axis.set(water.vz - 0.16, 0, -water.vx + p.bias * 0.24).normalize()
          rotation.setFromAxisAngle(axis, 0.136 * yielding)
          p.rotation.multiplyQuaternions(rotation, site.orientation)
          p.position.y = p.home.y - 0.078 * yielding
          p.dirty = true
        }
        if (p.stress >= 1 || yielding >= 1) {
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
