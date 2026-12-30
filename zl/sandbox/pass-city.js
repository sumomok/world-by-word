import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { modelFor } from './town-kit.js'
import { surface } from './town-surfaces.js'
import { landmark } from './pass-landmarks.js'
import {
  generator,
  wall,
  bridges,
  strongholds,
  manor,
  pagoda,
  historicLots,
  streetLevel,
  elevation,
  river,
  canal,
  width,
  coast,
  shore,
  roadDistance,
  inside,
  wallDistance,
} from './pass-plan.js'
import { instances, kit, lane, ship, thicket, villager, handcart } from './pass-kit.js'

const { abs, sin, cos, PI, min, max, hypot, floor, atan2 } = Math
const sides = [-1, 1]
const block = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({ roughness: 0.91 }))
const masonry = new T.Mesh(block.geometry, surface('stone'))
masonry.material.vertexColors = false
const stone = new T.Mesh(
  new T.IcosahedronGeometry(0.5),
  new T.MeshStandardMaterial({ roughness: 1, flatShading: true }),
)
const red = new T.Mesh(
  new T.SphereGeometry(0.5, 8, 5),
  new T.MeshStandardMaterial({
    color: 0xcc2d10,
    roughness: 0.6,
    emissive: 0xea3207,
    emissiveIntensity: 0.45,
  }),
)
function market(i, separate) {
  const { box, leaf, quad, end, section } = kit(separate),
    paints = [0xbb3820, 0x26766d, 0xd58b30]
  section('canopy')
  for (let j = 0; j < 7; j++) {
    const c = j % 2 === 0 ? paints[i] : 0xf2d8a1
    const x = j * 0.19 - 0.665
    quad(c, [x, 0.99, -0.52], [x + 0.19, 0.99, -0.52], [x + 0.19, 0.87, 0.49], [x, 0.87, 0.49])
    box(c, x + 0.095, 0.815, 0.485, 0.19, 0.115, 0.04)
  }
  section('counter')
  for (const s of sides)
    for (const t of sides) box(0x6e3d20, 0.57 * s, 0.48, 0.37 * t, 0.056, 0.96, 0.056)
  box(0x84462a, 0, 0.16, 0.17, 1.14, 0.31, 0.51)
  box(0xb48556, 0, 0.34, 0.17, 1.2, 0.05, 0.55)
  for (let n = 0; n < 12; n++)
    leaf(
      [0xc3481c, 0xd7ac4f, 0x87a136][n % 3],
      (n % 6) * 0.18 - 0.46,
      0.43,
      0.28 - floor(n / 6) * 0.21,
      0.16,
    )
  return end('沿街摊档')
}

// Use the same street furniture as the promenade, with detachable lamps
// and their crossbeam above the vulnerable foot of the timber post.
function streetLamp(tall) {
  const { box, rod, section, end } = kit(true)
  const offset = tall ? 0.368 : 0.29,
    top = tall ? 1.642 : 1.324,
    size = tall ? 0.289 : 0.237
  if (tall) box(0x73716a, 0, 0.15, 0, 0.267, 0.33, 0.28)
  section('mast')
  if (tall) box(0x513222, 0, 1.02, 0, 0.074, 2.04, 0.076)
  else box(0x563628, 0, 0.77, 0, 0.067, 1.54, 0.067)
  section('arm')
  if (tall) {
    box(0xa3582c, 0, 1.88, 0, 0.95, 0.067, 0.071)
    for (const s of sides) box(0xb98436, s * offset, 1.428, 0, 0.074, 0.13, 0.07)
  } else box(0x642c21, 0, 1.54, 0, 0.75, 0.063, 0.084)
  for (const s of sides) {
    const x = s * offset
    const beam = tall ? 1.88 : 1.54
    const r = size / 2
    rod(0x75452b, [0, beam - 0.22, 0], [x * 0.67, beam, 0], 0.042)
    box(0xe5ac52, x, beam - 0.045, 0, size * 0.58, 0.052, size * 0.53)
    box(0x6c3424, x, top - 0.171, 0, size * 0.55, 0.039, size * 0.54)
    box(0xd59638, x, top - 0.201, 0, size * 0.37, 0.03, size * 0.38)
    for (let j = -1; j <= 1; j++) box(0xb13620, x + 0.021 * j, top - 0.29, 0, 0.015, 0.157, 0.024)
    for (let j = 0; j < 8; j++) {
      const a = (j * PI) / 4
      const p = (k) => [
        x + (r + 0.003) * sin(a) * cos((k * PI) / 5),
        top + (tall ? 0.198 : 0.181) * sin((k * PI) / 5),
        (r + 0.003) * cos(a) * cos((k * PI) / 5),
      ]
      for (let k = -2; k < 2; k++) rod(0xa83318, p(k), p(k + 1), 0.009)
    }
  }
  const pole = end('街灯')
  for (const s of sides) {
    const geometry = red.geometry
      .toNonIndexed()
      .scale(size, tall ? 0.393 : 0.361, size)
      .translate(s * offset, top, 0)
    geometry.userData.spans = [{ name: 'arm', start: 0 }]
    const lantern = new T.Mesh(geometry, red.material)
    lantern.name = '红灯笼'
    pole.add(lantern)
  }
  return pole
}

export function buildCity(world, damage = null) {
  const bank = instances(world),
    { put } = bank,
    rnd = generator(48711)
  const pick = (a) => a[floor(rnd() * a.length)]
  const house = Array.from({ length: 6 }, (_, i) => lane(i, !!damage)),
    tree = house.map((_, i) => thicket(i))
  const closeTrees = []
  const treeAt = (type, x, z) =>
    z > 10 && z < 23 && abs(x) < 19 && type !== 5
      ? (closeTrees[type] ??= thicket(type, true))
      : tree[type]
  const markets = [0, 1, 2].map((i) => market(i, !!damage))
  const lamps = damage && [streetLamp(false), streetLamp(true)]
  const catalog = new Map()
  function sample(form) {
    if (form.startsWith('lane')) return house[Number(form.at(-1))]
    if (!catalog.has(form)) {
      const info =
        !['manor', 'pagoda', 'bridge', 'gate', 'watergate', 'tower'].includes(form) &&
        towns.find((t) => t.id === 'river').buildings.find((b) => b.form === form)
      catalog.set(
        form,
        info
          ? modelFor('river', { ...info, style: 'real' })
          : landmark(form, !!damage && ['bridge', 'gate', 'watergate'].includes(form)),
      )
    }
    return catalog.get(form)
  }
  // Flood mode owns individual component transforms. Keep the default
  // instancer and export path untouched when no structural solver is attached.
  const place = (type, index, ...args) => {
    if (damage) damage.place(type, index, ...args)
    else put(...args)
  }
  const lots = damage?.lots ?? historicLots()
  const contacts = []
  const box = (c, x, y, z, w, h, d, a = 0) => put(block, x, y, z, a, w, h, d, c)
  const foot = (x, y, z, w, d, turn = 0, h = 0.7) => {
    box(0x8c8777, x, y - h / 2, z, w, h, d, turn)
    box(0xc5bdab, x, y - 0.057, z, w + 0.08, 0.115, d + 0.08, turn)
    contacts.push([x, z, w, d, turn])
  }
  function terrace(origin, w, d, type) {
    const { x, z } = origin,
      y = streetLevel(x, z) + 0.104
    foot(x, y, z, w, d, 0, 1.34)
    put(sample(type), x, y, z)
    const count = type === 'manor' ? 16 : 7
    const opening = type === 'manor' ? 3.7 : 2.13
    for (let i = 0; i < count; i++) {
      const at = z + d / 2 + 0.22 * i
      const top = streetLevel(x, at + 0.18) + 0.105
      box(i % 2 === 0 ? 0xc1bbad : 0xafaca1, x, top - 0.38, at, opening, 0.76, 0.269)
      for (const side of sides)
        box(0x95998d, x + (side * opening) / 2, top - 0.27, at, 0.17, 0.76, 0.29)
    }
    for (const side of sides)
      for (let i = 0; i < 5; i++) {
        const over = z + d * (i / 5 - 0.4),
          a = x + side * (w / 2 + 0.55)
        put(
          tree[pick([1, 2, 3])],
          a,
          elevation(a, over) - 0.1,
          over,
          rnd() * 6,
          0.76 + rnd() * 0.57,
        )
      }
  }
  terrace(manor, 13.75, 9.62, 'manor')
  terrace(pagoda, 5.3, 5.3, 'pagoda')
  for (const [index, { x, z, turn, size, form }] of lots.entries()) {
    const a = streetLevel(x, z) + 0.053
    foot(x, a, z, 2.29 * size, 2.22 * size, turn)
    place(
      'house',
      index,
      sample(form),
      x,
      a,
      z,
      turn,
      size,
      size * (0.91 + rnd() * 0.27),
      size,
      pick([0xfff6e9, 0xfffefb, 0xe7efef, 0xfffdf8]),
    )
  }
  for (const [index, { x, z, turn, span }] of bridges.entries()) {
    const y = streetLevel(x, z) - 0.012
    place('bridge', index, sample('bridge'), x, y, z, turn, span / 7, 1, 1)
    for (const s of sides) {
      const along = (span / 2) * s
      const u = x + cos(turn) * along,
        v = z - sin(turn) * along
      foot(u, y, v, 0.52, 1.58, turn)
    }
  }
  // Each edge is clipped at the actual portal, including the three waterways.
  for (const [i, [x, z]] of wall.entries()) {
    const [a, b] = wall[(i + 1) % wall.length]
    const angle = atan2(z - b, a - x),
      ux = cos(angle),
      uz = -sin(angle),
      total = hypot(x - a, z - b)
    const doors = strongholds
      .filter((g) => g.edge === i)
      .map((g) => ({ ...g, at: hypot(g.x - x, g.z - z) }))
      .sort((m, n) => m.at - n.at)
    const cuts = [0, ...doors.flatMap((g) => [g.at - g.gap / 2, g.at + g.gap / 2]), total]
    put(sample('tower'), x, streetLevel(x, z) - 0.044, z, angle)
    for (let j = 0; j < cuts.length; j += 2) {
      const length = cuts[j + 1] - cuts[j],
        n = Math.ceil(length / 0.91),
        step = length / n
      for (let k = 0; k < n; k++) {
        const mid = cuts[j] + (k + 0.5) * step
        const cx = x + ux * mid,
          cz = z + uz * mid,
          y = streetLevel(cx, cz)
        const lay = (color, off, high, w, h, d) =>
          box(color, cx + uz * off, y + high, cz - ux * off, w, h, d, angle)
        lay(0x858a86, 0, 0.89, step + 0.035, 2.99, 1.655)
        lay(0x686e69, 0, 0.132, step + 0.04, 0.48, 1.92)
        lay(0xc1b4a2, 0, 0.43, step + 0.014, 0.11, 1.82)
        lay(0xb4b6aa, 0, 2.42, step + 0.026, 0.13, 1.84)
        for (const side of sides) {
          lay(0x97998f, 0.753 * side, 2.62, step + 0.02, 0.29, 0.245)
          lay(0x9c9f94, 0.753 * side, 2.898, 0.525, 0.34, 0.254)
          lay(0xc4bfb3, 0.753 * side, 3.07, 0.565, 0.064, 0.301)
          lay(0x575e56, 0.849 * side, 2.21, step + 0.03, 0.063, 0.052)
        }
        for (let m = 0; m < 5; m++) {
          // Stagger both faces, adjusting the bond at the ends of each
          // course so a protruding stone never clips a gate opening.
          const tint = pick([0x878c88, 0x989991, 0x777d7b, 0x919389])
          for (const side of sides) {
            const off = ((m % 2) - 0.5) * step * 0.5 * side
            const left = -step / 2 + (k === 0 ? 0 : off)
            const right = step / 2 + (k === n - 1 ? 0 : off)
            const delta = (left + right) / 2
            put(
              masonry,
              cx + side * uz * 0.839 + ux * delta,
              y + 0.65 + 0.338 * m,
              cz - side * ux * 0.839 + uz * delta,
              angle,
              right - left - 0.015,
              0.321,
              0.049,
              tint,
            )
          }
        }
        if (k % 7 === 4 && mid > 2.8 && mid < total - 2.8) {
          box(0x65452e, cx, y + 3.39, cz, 0.048, 2.1, 0.048)
          box(0xbf3b26, cx + 0.394, y + 4.06, cz, 0.824, 0.55, 0.041)
          box(0xf0b74d, cx + 0.394, y + 3.825, cz, 0.83, 0.037, 0.048)
        }
      }
    }
  }
  for (const [index, g] of strongholds.entries()) {
    const y = streetLevel(g.x, g.z)
    if (damage && g.edge === 8) damage.place('gate', index, sample(g.type), g.x, y - 0.025, g.z)
    else put(sample(g.type), g.x, y - 0.025, g.z, g.turn)
    if (g.type === 'watergate')
      for (const side of sides) {
        box(
          0x747873,
          g.x + cos(g.turn) * side * 3.84,
          (y - 1.3) / 2,
          g.z - sin(g.turn) * side * 3.84,
          2.47,
          y + 1.42,
          3.38,
          g.turn,
        )
      }
  }

  // Willow walks and the stone retaining course follow the banks, not a rectangle.
  for (const side of sides) {
    function quay(a, b, canalSide) {
      const [x, z] = a,
        [u, v] = b
      const y = streetLevel(x, z)
      const turn = atan2(z - v, u - x),
        len = hypot(u - x, v - z)
      box(
        pick([0x8c8d82, 0x9e9d8e, 0x7d8275]),
        (x + u) / 2,
        (y - 0.74) * 0.5,
        (z + v) / 2,
        len + 0.14,
        y + 0.68,
        0.81,
        turn,
      )
      box(0xc1beb1, (x + u) / 2, y - 0.018, (z + v) / 2, len + 0.109, 0.099, 0.924, turn)
      for (let k = 0; k < 4; k++) {
        const shade = k === 3 ? 0x5f6962 : k % 2 ? 0x888b80 : 0x949383
        box(shade, (x + u) / 2, y - 0.17 - 0.23 * k, (z + v) / 2, len - 0.018, 0.204, 0.863, turn)
      }
      if (bridges.some((b) => hypot(b.x - x, b.z - z) < b.span / 2 + 1.11) || rnd() > 0.19) return
      const xp = x + (canalSide ? 0 : 0.41 * side),
        zp = z + (canalSide ? 0.41 * side : 0)
      put(treeAt(pick([0, 3, 5, 5]), xp, zp), xp, y - 0.09, zp, side * 1.22, 0.59 + rnd() * 0.45)
    }
    const main = (z) => [river(z) + side * (width(z) + 0.39), z]
    const branch = (x) => [x, canal(x) + side * 1.74]
    for (let z = -25; z < 25; z += 0.68) {
      const a = main(z)
      if (side < 0 && abs(canal(a[0]) - z) < 2.21) continue
      quay(a, main(z + 0.68), false)
    }
    for (let x = -34; x <= 1; x += 0.68) {
      const a = branch(x)
      if (shore(...a) < 0.24) continue
      quay(a, branch(x + 0.68), true)
    }
  }
  // The tributary joins the main retaining wall on both sides.
  for (const side of sides) {
    const x = 0.04,
      z = canal(x) + side * 1.74,
      y = streetLevel(x, z)
    const turn = atan2(canal(x - 0.25) - canal(x + 0.25), 0.5)
    box(0x818276, x, (y - 0.62) / 2, z, 1.18, y + 0.57, 0.78, turn)
    box(0xc2bdae, x, y - 0.009, z, 1.2, 0.09, 0.862, turn)
  }
  const crowds = Array.from({ length: 6 }, (_, i) => villager(i)),
    cart = handcart()
  const stands = []
  for (let i = 0; i < 1450; i++) {
    const x = rnd() * 62 - 31,
      z = rnd() * 32 - 14
    if (!inside(x, z) || shore(x, z) < 1.88 || wallDistance(x, z) < 2.34) continue
    if ((z < -10 && abs(x + 9) < 8) || hypot(x - 23, z + 12) < 4.27) continue
    const { distance, turn } = roadDistance(x, z)
    if (
      distance < 0.39 ||
      distance > 0.89 ||
      lots.some((l) => hypot(x - l.x, z - l.z) < 1.92) ||
      stands.some((p) => hypot(x - p[0], z - p[1]) < 1.93)
    )
      continue
    stands.push([x, z])
    const y = streetLevel(x, z)
    if (stands.length % 3 === 0) {
      if (damage) {
        damage.place('fixture', -1, lamps[0], x, y, z, turn)
        continue
      }
      box(0x563628, x, y + 0.77, z, 0.067, 1.54, 0.067)
      box(0x642c21, x, y + 1.54, z, 0.75, 0.063, 0.084, turn)
      for (const s of sides)
        put(
          red,
          x + cos(turn) * s * 0.29,
          y + 1.324,
          z - sin(turn) * s * 0.29,
          turn,
          0.237,
          0.361,
          0.237,
        )
    } else {
      place('fixture', -1, pick(markets), x, y, z, turn, 1.1)
      contacts.push([x, z, 1.15, 0.92, turn])
      const u = x + 0.77 * sin(turn),
        v = z + 0.77 * cos(turn)
      put(crowds[stands.length % 6], u, streetLevel(u, v) + 0.014, v, turn + PI - 0.15)
      if (stands.length % 4 === 1)
        put(
          crowds[(stands.length + 1) % 6],
          u + cos(turn) * 0.41,
          streetLevel(u, v),
          v - sin(turn) * 0.41,
          turn + PI + 0.25,
        )
    }
  }

  for (const [x, z, turn] of [
    [-10, 14, 0.1],
    [-8, 19, PI],
    [-7, 2, 1.63],
    [-21, 1.44, 1.5],
    [18, 13, -1.39],
    [-6, -10.65, 1.67],
    [30, -2.22, 1.44],
    [-14, 24.05, 1.77],
  ]) {
    place('fixture', -1, cart, x, streetLevel(x, z), z, turn)
    put(crowds[0], x + 0.81 * sin(turn), streetLevel(x, z) + 0.02, z + 0.81 * cos(turn), turn)
  }
  // Paired red lanterns and guards flanking the main procession.
  for (const side of sides)
    for (const z of [-10, -7, 14, 17, 19, 23.95]) {
      const x = -9 + side * (z > 19 ? 2.14 : 1.76),
        y = streetLevel(x, z)
      if (damage) damage.place('fixture', -1, lamps[1], x, y, z)
      else {
        box(0x513222, x, y + 1.02, z, 0.074, 2.04, 0.076)
        box(0xa3582c, x, y + 1.88, z, 0.95, 0.067, 0.071)
        box(0x73716a, x, y + 0.15, z, 0.267, 0.33, 0.28)
        for (const s of sides) {
          const a = x + s * 0.368
          put(red, a, y + 1.642, z, 0, 0.289, 0.393, 0.289)
          box(0xb98436, a, y + 1.428, z, 0.074, 0.13, 0.07)
        }
      }
      if (z === 23.95 || z === 19) put(crowds[4], x - 0.53 * side, y, z, 0, 1.139)
    }

  // Flagstone landings step down to the river at the busiest crossings.
  for (const [z, s] of [
    [4.9, 1],
    [8.4, -1],
    [16.7, -1],
    [-6.1, 1],
    [-17.8, -1],
    [-10, 1],
  ]) {
    const x = river(z) + s * (width(z) + 0.47),
      y = streetLevel(x, z)
    for (let j = 0; j < 6; j++) {
      const t = (j + 1) / 6
      box(
        j % 2 === 0 ? 0x9c9889 : 0xb1ab9d,
        x - s * j * 0.239,
        (y - 0.22) * (1 - t) - 0.234,
        z,
        0.26,
        0.52,
        1.33,
      )
    }
    for (const t of sides) {
      box(0x6a5335, x - s * 1.19, 0.132, z + 0.633 * t, 0.108, 0.815, 0.112)
      box(0x987c55, x - s * 1.19, 0.49, z + 0.633 * t, 0.135, 0.05, 0.136)
    }
  }
  const moss = generator(4263)
  for (let i = 0; i < 185; i++) {
    const z = moss() * 46 - 24,
      s = i % 2 ? 1 : -1
    const x = river(z) + s * (width(z) + 0.55)
    if (shore(x, z) < 0.43 || bridges.some((b) => abs(b.z - z) < 2)) continue
    const y = streetLevel(x, z)
    for (let j = 0; j < 4; j++) {
      const h = 0.071 + 0.194 * moss()
      put(
        stone,
        x + 0.107 * moss(),
        y + h * 0.24,
        z + moss() * 0.43,
        moss() * PI,
        h * 1.72,
        h,
        h * 1.47,
        [0x56844a, 0x93a54e, 0x637d39, 0x788942][j],
      )
    }
  }
  // Evergreen hillsides, flowering yards and a lower waterfront.
  for (let i = 0; i < 2550; i++) {
    const x = rnd() * 118 - 59,
      z = 29 - rnd() * 84
    if (
      shore(x, z) < 0.8 ||
      wallDistance(x, z) < 2.18 ||
      hypot(x - 23, z + 12) < 3.38 ||
      (abs(x + 9) < 7.4 && abs(z + 16.5) < 5.45)
    )
      continue
    const urban = inside(x, z)
    if ((!urban && z > 17 && abs(x) < 33) || (!urban && abs(x) > 38 && abs(z + 2) < 2)) continue
    const size = urban ? 0.47 + rnd() * 0.49 : 0.65 + rnd() * 1.48
    if (
      urban &&
      (roadDistance(x, z).distance < 0.46 ||
        lots.some((l) => hypot(x - l.x, z - l.z) < 1.23 + size * 0.76) ||
        stands.some((p) => hypot(x - p[0], z - p[1]) < 1.18))
    )
      continue
    const hill = -z > 32 || abs(x) > 42
    if (hill && i % 3 === 1) continue
    const type = hill ? pick([0, 0, 1, 2, 2]) : pick([0, 0, 1, 1, 2, 3, 3, 4])
    put(
      treeAt(type, x, z),
      x,
      elevation(x, z) - 0.1,
      z,
      rnd() * PI * 2,
      size,
      size * (0.93 + 0.35 * rnd()),
      size,
    )
    if (!hill) contacts.push([x, z, 1.15 * size, 1.15 * size, 0])
  }
  for (const x of [
    -28, -26, -24, -21, -17.5, -13.7, -4.57, 0.19, 3, 13.94, 16.75, 22.22, 24.4, 28.6,
  ]) {
    const z = coast(x) - 3.75
    if (abs(x + 9) < 4 || z < 24) continue
    put(tree[pick([0, 1, 3, 5])], x, streetLevel(x, z) - 0.077, z, rnd() * PI, 0.61 + rnd() * 0.38)
  }
  for (let i = 0; i < 580; i++) {
    const x = rnd() * 106 - 53,
      z = coast(x) + rnd() * 1.68 - 0.68
    if ((abs(x) < 26 && rnd() > 0.09) || shore(x, z) < -1.42) continue
    const size = 0.25 + rnd() * 1.69
    put(
      stone,
      x,
      elevation(x, z) - 0.124,
      z,
      rnd() * PI,
      size,
      size * (0.55 + rnd() * 0.54),
      size,
      pick([0x6b746c, 0x8f897b, 0x596661]),
    )
  }
  // The outer market sits three terraces below the manor.
  for (const x of [-24, -21.7, -16, -13, -6, 0.45, 15.22, 21, 26.75]) {
    const z = coast(x) - 2.05
    if (z < 23.56 || shore(x, z) < 1.42 || abs(x + 9) < 2.1) continue
    const y = streetLevel(x, z)
    const name = pick(['store', 'lane0', 'lane3', 'yard'])
    foot(x, y, z, 2.42, 2.32, 0, 1.48)
    for (const s of sides) {
      box(0x574638, x + s * 0.99, y / 2 - 0.308, z + 1.13, 0.152, y + 1, 0.181)
      box(0x645846, x + s * 0.99, y - 0.18, z + 1.13, 0.18, 0.088, 0.21)
    }
    place('harbour', -1, sample(name), x, y, z, rnd() * 0.2 - 0.1, 0.91)
  }
  // Nets, freight and customs flags on the esplanade.
  for (const x of [-26, -23, -19, -17, -14, -4.4, -2.1, 1, 3, 16, 18, 21, 23, 26]) {
    const z = Math.min(coast(x) - 2.6, 24.34 + (x % 3) * 0.18),
      y = streetLevel(x, z)
    if (x % 2 !== 0) {
      place('fixture', -1, markets[Math.floor(Math.abs(x)) % 3], x, y, z, PI, 0.94)
      put(pick(crowds), x - 0.22, y, z - 0.74, 0.73)
    } else {
      for (const s of sides) {
        box(0x8e613b, x + 0.257 * s, y + 0.205, z, 0.449, 0.42, 0.48)
        box(0x64381c, x + 0.257 * s, y + 0.21, z, 0.465, 0.043, 0.49)
      }
      box(0xb48353, x + 0.04, y + 0.6, z, 0.46, 0.368, 0.44)
    }
  }
  for (const x of [-21, -16, -13, -6.5, -1.25, 4, 14.5, 20, 24]) {
    const z = Math.min(coast(x) - 2.51, 23.5),
      h = streetLevel(x, z)
    box(0x683d27, x, h + 1.41, z, 0.076, 2.82, 0.076)
    box(0x4b2b1c, x, h + 2.62, z, 0.814, 0.05, 0.058)
    box(0xb1321e, x, h + 1.98, z, 0.61, 1.22, 0.038)
    for (const a of [1.48, 2.52]) box(0xefbb56, x, h + a, z, 0.609, 0.041, 0.047)
    box(0xdca043, x, h + 1.99, z, 0.24, 0.23, 0.051)
  }
  // Reed clumps and riprap between the permanent quays.
  for (let i = 0; i < 185; i++) {
    const x = moss() * 58 - 29,
      z = coast(x) - moss() * 0.52
    if (shore(x, z) < -0.1 || [-27, -19, -9, -2, 3, 18, 24, 30].some((u) => abs(x - u) < 1.35))
      continue
    const size = 0.18 + moss() * 0.57
    put(
      stone,
      x,
      0.018,
      z + 0.093,
      moss() * PI,
      size * 1.332,
      size * 0.75,
      size,
      pick([0x605d54, 0x797566, 0x8d856f, 0xb4a183]),
    )
    if (i % 4 === 0) {
      for (let j = 0; j < 8; j++) {
        const t = moss() * 0.34 + 0.22
        put(
          stone,
          x + 0.17 * moss(),
          0.19 + t * 0.34,
          z + 0.04 * moss(),
          moss() * PI,
          0.061,
          t,
          0.053,
          j % 2 ? 0xa8b055 : 0x6a8b3c,
          0.49 - moss(),
          0.5 - moss(),
        )
      }
    }
  }
  const junks = [0, 1, 2, 3].map(ship)
  const fleet = new T.Group()
  fleet.name = '近海船队'
  const ships = instances(fleet)
  world.add(fleet)
  for (const x of [-27, -19, -9, -2, 3, 18, 24, 30]) {
    const z = coast(x) - 1
    const n = 15 + floor(13 * rnd())
    for (let j = 0; j < n; j++) {
      const off = z + j * 0.33
      box(pick([0x845936, 0x9d7046, 0xa97c51]), x, 0.632, off, 1.53, 0.123, 0.306)
      if (j % 4 === 0)
        for (const s of sides) box(0x5d4230, x + s * 0.73, 0.094, off, 0.126, 1.65, 0.14)
    }
    put(pick(crowds), x, 0.696, z + 1.05, PI * 0.74)
    put(pick(crowds), x + 0.24, 0.696, z + 0.33 * n - 0.6, -PI * 0.22)
    const berth = z + 0.33 * n
    if (x === 18 || x === -27 || x === -9) {
      for (let i = 0; i < 11; i++) {
        const u = x - 1.65 + 0.33 * i
        box(0x9c6942, u, 0.625, berth + 0.38, 0.31, 0.13, 1.2)
        if (i % 5 === 0) box(0x4c351f, u, 0.07, berth + 0.64, 0.12, 1.58, 0.12)
      }
    }
    for (const s of sides) {
      for (let j = 0; j < 2; j++) {
        box(0x956139, x + s * 0.49, 0.91, z + j * 0.69, 0.45, 0.48, 0.48)
        for (const a of [0.783, 1.059])
          box(0x633f28, x + s * 0.49, a, z + j * 0.69, 0.463, 0.036, 0.5)
      }
      if (x === -27 || x === 18 || x === -9) {
        if (s === 1)
          ships.put(
            junks[x === 18 ? 1 : 3],
            x - 0.46,
            0,
            berth + 1.81,
            PI / 2,
            x === -27 ? 0.68 : 0.88,
          )
        continue
      }
      if (x === 3 && s === -1) continue
      ships.put(
        junks[s === -1 ? 3 : floor(rnd() * 3)],
        x + s * 1.65,
        0,
        z + 0.33 * n - 1.54,
        s * 0.12,
        0.61 + rnd() * 0.29,
      )
    }
  }
  for (const [x, z, turn, size, k] of [
    [-20, 46, 0.84, 1.39, 0],
    [-15, 45, 0.84, 0.98, 1],
    [0, 40, -1.08, 1.05, 1],
    [15, 42, 1.05, 1.76, 0],
    [23, 46, 1.1, 1.15, 2],
    [30, 36, 0.69, 1.05, 1],
    [-34, 32, 0.8, 0.92, 0],
    [-39, 34, 1.2, 1.37, 2],
    [36, 29, 1.2, 1.64, 0],
  ]) {
    ships.put(junks[k], x, 0, z, turn, size)
  }
  for (const z of [-21, -9, -6, 6, 10, 17, 27])
    ships.put(junks[3], river(z) + 0.67, 0, z, atan2(river(z + 1) - river(z - 1), 2), 0.52)
  for (const x of [-30, -17, -5]) ships.put(junks[3], x, 0, canal(x), PI / 2, 0.45)
  ships.bake()
  bank.bake()
  damage?.bake()
  return { fleet, lots, stands, contacts }
}
