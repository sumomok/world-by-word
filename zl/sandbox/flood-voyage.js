// Dynamics for the original fleet. One pose per hull, shared with its lamp
// and sail meshes. Integrate in simulation time, even when seeking or paused.
import * as T from 'three'
import { bridges, river, canal, coast, smooth } from './pass-plan.js'

const { sin, cos, abs, max, min, atan2, hypot, PI } = Math
const clamp = (x, lo, hi) => max(lo, min(hi, x))
const angle = (r) => atan2(sin(r), cos(r))
function hulls(fleet) {
  const map = new Map()
  const pose = new T.Object3D()
  for (const mesh of fleet.children) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, pose.matrix)
      pose.matrix.decompose(pose.position, pose.quaternion, pose.scale)
      const { x, z } = pose.position
      const yaw = new T.Euler().setFromQuaternion(pose.quaternion, 'YXZ').y
      const key = x + ',' + z
      if (!map.has(key)) {
        const along = z < 22 && abs(x - river(z)) < 1.75
        const cross = z < 10 && !along
        const bank = along ? 'river' : cross ? 'canal' : 'sea'
        const s = pose.scale.x
        // River craft stay within their original reach. A bridge deck, masonry
        // abutment or closed gate blocks an unchecked downstream translation.
        const axis = cross ? x : z
        const stops = (cross ? [-34, 1] : [-25, 21.9]).concat(
          bridges.filter((b) => !!b.turn === cross).map((b) => (cross ? b.x : b.z)),
        )
        const lo = min(axis, max(...stops.filter((p) => p < axis)) + s * 2.3)
        const hi = max(axis, min(...stops.filter((p) => p >= axis)) - s * 2.3)
        map.set(key, {
          s,
          bank,
          lo,
          hi,
          meshIds: [],
          // Deep harbour anchors and light lines offer different reserves.
          holding: 0.89 + 0.39 * sin(x * 53.9 + z * 0.42),
          offshore: z - coast(x) > 9,
          junk: mesh.name === '海舶',
          initial: {
            x,
            z,
            yaw,
            y: 0,
            vx: 0,
            vz: 0,
            vy: 0,
            pitch: 0,
            roll: 0,
            spin: 0,
            load: 0,
            list: 0,
            breach: 0,
            inland: false,
          },
        })
      }
      map.get(key).meshIds.push([mesh, i])
    }
  }
  return Array.from(map.values())
}

export function createVoyage(fleet, sim) {
  const boats = hulls(fleet)
  const pose = new T.Object3D(),
    probe = {},
    face = {},
    fore = {},
    aft = {}
  const level = (x, z) => sim.sample(x, z, probe).surface
  function step(dt) {
    const time = sim.time
    for (const boat of boats) {
      const { x, z, s, bank, initial: mooring, yaw } = boat
      const { vx, vz, depth, surface } = sim.sample(x, z, face)
      const phase = x * 0.48 + z * 0.84 + time * 2.4
      const v = hypot(vx, vz)
      const sY = sin(yaw),
        cY = cos(yaw)
      const swell = sin(phase) * 0.023 + sin(phase * 1.8 + 1.9) * 0.011
      sim.sample(x + sY * s, z + cY * s, fore)
      sim.sample(x - sY * s, z - cY * s, aft)
      const bow = fore.surface,
        stern = aft.surface
      const left = level(x - cY * s * 0.48, z + sY * s * 0.48)
      const right = level(x + cY * s * 0.48, z - sY * s * 0.48)
      // Damped heave, pitch and heel derived from the four local samples.
      const waterline = 0.5 * surface + (bow + stern + left + right) * 0.125
      const draft = waterline + swell - 0.018 * s - boat.list * 0.28 * s
      const restoring = 10 / Math.sqrt(s)
      boat.vy += dt * (restoring ** 2 * (draft - boat.y) - 1.45 * restoring * boat.vy)
      boat.y = max(surface - (0.18 + boat.list * 0.28) * s, boat.y + dt * boat.vy)
      const slope = atan2(stern - bow, 2 * s)
      const broadside = (vx - boat.vx) * cY - (vz - boat.vz) * sY
      const heel = atan2(right - left, 0.96 * s) - broadside * 0.095
      const rocking = min(1, dt * 4.7)
      boat.pitch += (clamp(slope, -0.51, 0.51) + sin(phase) * 0.027 - boat.pitch) * rocking
      const lee = (mooring.x < 0 ? -1 : 1) * boat.list * 1.46
      boat.roll += (clamp(heel, -0.72, 0.72) + lee + cos(phase) * 0.044 - boat.roll) * rocking

      // A mooring parts under sustained surge. Small craft then track the current
      // faster than the deep-draft coastal junks.
      const advance = max(0, v * v - 0.19)
      const resistance = (boat.offshore ? 26 : 5) * boat.holding * s * s
      boat.load = min(1, boat.load + (dt * advance) / resistance)
      const drag = min(1, (dt * (0.93 + abs(broadside) * 0.42)) / s)
      const free = 0.06 + (boat.offshore ? 0.43 : 0.79) * smooth(0.18, 1, boat.load)
      boat.vx += (vx * free - boat.vx) * drag
      boat.vz += (vz * free - boat.vz) * drag
      const spring = 1 - boat.load
      boat.vx -= (x - mooring.x) * dt * spring
      boat.vz -= (z - mooring.z) * dt * spring
      const afloat = smooth(0.025, 0.22 * s, depth)
      boat.x += boat.vx * dt * afloat
      boat.z += boat.vz * dt * afloat
      let heading = mooring.yaw
      if (bank === 'sea') {
        const berth = min(mooring.z, max(23.4 + s * 1.85, coast(boat.x) - 1.7 + s * 0.54))
        if (boat.z < berth && !boat.inland) {
          // A loaded hull hitting the seawall can heel over. Only lighter
          // craft clear the parapet once both sides are deeply flooded.
          if (abs(boat.x) < 22 && s < 1.14 && surface > 3.8 + s && level(boat.x, 19) > 3.6) {
            boat.inland = true
          } else {
            const impact = max(0, -boat.vz)
            if (boat.junk) {
              boat.breach += (impact * impact + dt * v * v * 0.13) / (2.8 * s * boat.holding)
            }
            boat.z = berth
            boat.vz *= -0.17
            boat.spin += min(0.21, 0.34 * impact) * Math.sign(sY || 1)
          }
        }
        if (boat.breach > 1) boat.list = min(1, boat.list + dt * (0.29 + boat.list * 0.41))
        if (boat.inland) {
          boat.x = clamp(boat.x, -28, 28)
          boat.z = max(-23, boat.z)
          if (sim.sample(boat.x, boat.z, probe).depth < 2.65) {
            boat.z = z
            boat.x = x
            boat.vz *= -0.32
            boat.vx *= -0.32
          }
        }
        // A diagonal bore pushes the two ends in succession. Opposite
        // lateral flows can yaw the hull even with no current at midships.
        const shear = (fore.vx - aft.vx) * cY - (fore.vz - aft.vz) * sY
        const coupling = (0.31 + 0.81 * boat.load) * afloat
        boat.spin += dt * coupling * clamp(shear / s, -1.54, 1.54)
        const held = sin(phase * 0.37) * 0.056 + clamp(broadside * 0.19, -0.65, 0.65)
        // After the line parts the current, rather than the old berth,
        // tends to align the hull's long axis. Either end can lead.
        const angleToFlow = atan2(vx, vz) - yaw
        const turn = 0.5 * sin(2 * angleToFlow) * smooth(0.1, 1.22, v)
        heading = yaw + angle(heading + held - yaw) * spring + turn * boat.load
      } else if (bank === 'river') {
        boat.z = clamp(boat.z, boat.lo, boat.hi)
        boat.x = clamp(boat.x, river(boat.z) - 0.94, river(boat.z) + 0.94)
        heading = atan2(river(boat.z + 1) - river(boat.z - 1), 2)
      } else {
        boat.x = clamp(boat.x, boat.lo, boat.hi)
        boat.z = clamp(boat.z, canal(boat.x) - 0.46, canal(boat.x) + 0.46)
        heading = PI / 2 - atan2(canal(boat.x + 1) - canal(boat.x - 1), 2)
      }
      boat.spin += dt * (angle(heading - yaw) * 2.7 - boat.spin * 2)
      boat.yaw += dt * boat.spin
    }
    // Horizontal contact prevents drifting ships from stacking on each other.
    for (let i = 0; i < boats.length; i++) {
      const a = boats[i]
      if (a.bank !== 'sea') continue
      for (let j = 0; j < i; j++) {
        const b = boats[j]
        if (b.bank !== 'sea') continue
        const dx = a.x - b.x,
          dz = a.z - b.z,
          spacing = 1.06 * (a.s + b.s)
        if (abs(dx) >= spacing || abs(dz) >= spacing) continue
        const len = hypot(dx, dz) || 1
        if (len >= spacing) continue
        const correction = 0.5 * (spacing / len - 1)
        a.x += dx * correction
        b.x -= dx * correction
        a.z += dz * correction
        b.z -= dz * correction
      }
    }
  }
  function update() {
    for (const { x, y, z, pitch, yaw, roll, s, meshIds } of boats) {
      pose.position.set(x, y, z)
      pose.rotation.set(pitch, yaw, roll, 'YXZ')
      pose.scale.setScalar(s)
      pose.updateMatrix()
      for (const [mesh, i] of meshIds) mesh.setMatrixAt(i, pose.matrix)
    }
    for (const mesh of fleet.children) mesh.instanceMatrix.needsUpdate = true
  }
  function reset() {
    for (const b of boats) Object.assign(b, b.initial)
    update()
  }
  reset()
  return { reset, step, update, boats }
}
