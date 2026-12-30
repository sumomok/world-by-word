import * as T from 'three'
import { villager, kit, ship } from './pass-kit.js'
import { generator, walkLevel, river } from './pass-plan.js'

// Pedestrians take fixed routes across the five bridge decks. The tide slider
// is a section preview. Stop drawing a route as soon as its deck is covered.
const routes = [
  [
    [-9, 25],
    [-9, 16],
    [-8.3, 10],
    [-9, 3],
    [-9, -10.3],
  ],
  [
    [-22, 2],
    [8, 2],
    [20, -1],
    [32, -2],
  ],
  [
    [-24, 7],
    [-24, -10],
  ],
  [
    [-6, 10],
    [-3, 11],
    [3, 13],
    [16, 13],
    [24, 11],
  ],
  [
    [-4, -11],
    [1, -13],
    [6, -14],
    [16, -14],
  ],
  [
    [18, 16],
    [20, 7],
    [19, 0],
    [21, -5],
    [23, -8.4],
  ],
]
function segment(path) {
  let length = 0
  const parts = []
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      [a, b] = path[i]
    const l = Math.hypot(a - x, b - z)
    parts.push({ x, z, start: length, dx: (a - x) / l, dz: (b - z) / l, end: length + l })
    length += l
  }
  return { parts, length }
}
export function life(world, flood = null) {
  const r = generator(8384)
  const group = new T.Group()
  group.name = '市井晨行'
  const walkers = [],
    gulls = []
  const outfits = Array.from({ length: 6 }, (_, i) => villager(i).children[0])
  for (const path of routes) {
    const { parts, length } = segment(path)
    const count = Math.floor(length * 0.24) + 1
    for (let i = 0; i < count; i++) {
      const actor = outfits[Math.floor(r() * 6)].clone()
      group.add(actor)
      walkers.push({
        parts,
        length,
        actor,
        speed: 0.34 + 0.25 * r(),
        offset: ((i + r() * 0.35) * length) / count + (i % 2) * length,
        lateral: 0.16 + r() * 0.11,
      })
    }
  }
  const bird = kit()
  for (const side of [-1, 1]) {
    bird.quad(
      0xfff8e4,
      [0, 0, -0.13],
      [0, 0, 0.11],
      [side * 0.38, 0.09, 0.031],
      [side * 0.32, 0.089, -0.1],
    )
    bird.quad(
      0xf4f0de,
      [side * 0.32, 0.089, -0.1],
      [side * 0.38, 0.09, 0.031],
      [side * 0.62, -0.023, -0.133],
      [side * 0.48, 0.027, -0.135],
    )
  }
  bird.leaf(0xfff5d3, 0, 0.007, 0, 0.118, 0.111, 0.37)
  const gull = bird.end('海鸥')
  for (let i = 0; i < 14; i++) {
    const obj = gull.clone()
    obj.scale.setScalar(0.51 + 0.48 * r())
    gulls.push({
      obj,
      radius: 5 + 7 * r(),
      height: 5 + r() * 4,
      phase: r() * 6.28,
      side: i % 2 ? 1 : -1,
    })
    group.add(obj)
  }
  const launch = ship(3)
  launch.scale.setScalar(0.46)
  group.add(launch)
  world.add(group)
  const sample = {}
  // On alarm, take each route towards higher ground. Use time and the
  // seeded starting positions so replaying a section restores the same crowd.
  return function move(time, tide) {
    for (const { parts, length, actor, speed, offset, lateral } of walkers) {
      const alarm = 1.2 + ((offset * 0.58) % 2.2)
      const hurry = flood && time > alarm
      const d = (offset + (hurry ? alarm : time) * speed) % (length * 2)
      let progress = d <= length ? d : 2 * length - d,
        s = d <= length ? 1 : -1
      if (hurry) {
        const first = parts[0]
        s = first.dz < -0.1 || progress >= length * 0.5 ? 1 : -1
        progress += (time - alarm) * (speed * 2 + 0.64) * s
        if (progress < 0 || progress > length) {
          actor.visible = false
          continue
        }
      }
      const { x, z, dx, dz, start } = parts.find((p) => p.end >= progress)
      const a = x + dx * (progress - start) + dz * lateral * s
      const b = z + dz * (progress - start) - dx * lateral * s
      const y = walkLevel(a, b)
      if (flood) {
        const { depth, surface } = flood.sample(a, b, sample)
        actor.visible = depth < 0.08 || surface < y + 0.02
      } else actor.visible = y > tide + 0.04
      actor.position.set(a, y + 0.011 + Math.abs(Math.sin((time + offset) * 4)) * 0.015, b)
      actor.rotation.y = Math.atan2(s * dx, s * dz)
      actor.rotation.z = 0.029 * Math.sin(time * 5 + offset)
    }
    for (const { obj, radius, height, phase, side } of gulls) {
      const lift = flood ? Math.max(0, time - 2) : 0
      const t = time * 0.22 + phase
      obj.position.set(
        11 * side + radius * Math.sin(t),
        height + Math.cos(t * 3) * 0.49 + lift * 1.37,
        29 + Math.cos(t) * radius * 0.68,
      )
      obj.rotation.set(0.11 * Math.sin(t * 3), t + Math.PI / 2, 0.27 + 0.23 * Math.sin(t * 2))
    }
    if (flood) {
      launch.visible = false
      return
    }
    const phase = time * 0.147
    const z = 21.2 + 4.6 * Math.sin(phase)
    const dir = river(z + 0.5) - river(z - 0.5)
    launch.visible = tide < 1.63
    launch.position.set(river(z) - 0.76, tide + 0.016 * Math.sin(time * 1.27), z)
    launch.rotation.y = Math.atan(dir) + Math.acos(Math.tanh(8 * Math.cos(phase)))
  }
}
