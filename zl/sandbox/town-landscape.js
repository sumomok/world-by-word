import * as T from 'three'
import { districtPlan } from './town-district.js'
import { waterside } from './town-waterside.js'
import { highlands } from './town-highlands.js'
import { journeys } from './town-journeys.js'
import { vegetation } from './town-framing.js'

const { abs, min, max, hypot, cos, sin, PI } = Math
const size = 21,
  half = size / 2,
  level = -0.042
const clamp = (v) => max(0, min(1, v))
const paper = {
  river: ['#afcb76', '#e4ce9c', '#a59d75', '#239f9a', '#66d5bc', '#477965', '#9ac064'],
  dune: ['#f3cd85', '#df9f5f', '#bc7449', '#1396a7', '#54dbcd', '#b75836', '#eb9751'],
  snow: ['#dceffa', '#c8b29e', '#8b817d', '#4da3c0', '#9bd9df', '#526782', '#f8fdff'],
  sky: ['#97cda2', '#f1dcab', '#b89972', '#4ea9be', '#baf0e4', '#6a6a93', '#8cc5a4'],
}
const natural = {
  river: ['#819355', '#baa985', '#807762', '#276b66', '#70a394', '#626e52', '#7d9143'],
  dune: ['#ce9253', '#c57944', '#98512d', '#117b83', '#51b6a5', '#85452d', '#cf7035'],
  snow: ['#e2ebf2', '#a99c86', '#6d6e70', '#45859b', '#90beca', '#475260', '#d6e5ed'],
  sky: ['#798f54', '#c4b28f', '#827663', '#3b8794', '#98c8bd', '#5b5c66', '#72894c'],
}
const metal = {
  river: ['#364c59', '#768982', '#192935', '#06717d', '#36e6da', '#273848', '#60808d'],
  dune: ['#674948', '#aa7860', '#36232b', '#095576', '#48ddd9', '#733c39', '#b86541'],
  snow: ['#5c748a', '#8192a4', '#334553', '#246589', '#5acafc', '#283951', '#ccdae5'],
  sky: ['#484465', '#887da2', '#2d2743', '#5545a0', '#8ae4ea', '#52407e', '#8d76ac'],
}
function sequence(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
function paintGround(plan, style, base, colors) {
  const { theme, roads } = plan
  const [grass, paving, rut, , accent] = colors
  const tech = style === 'tech',
    dune = theme === 'dune',
    snow = theme === 'snow'
  const canvas = document.createElement('canvas')
  const w = (canvas.width = canvas.height = style === 'storybook' ? 1152 : 1536)
  const c = canvas.getContext('2d', { alpha: false }),
    rng = sequence(2371)
  c.fillStyle = grass
  c.fillRect(0, 0, w, w)
  if (base) {
    if (tech) {
      c.globalAlpha = 0.31
      c.globalCompositeOperation = 'multiply'
    }
    c.drawImage(base, 0, 0, w, w)
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  c.scale(w / size, w / size)
  c.translate(half, half)
  // Irregular islands of worn dirt and grass. A single map means the
  // texture is continuous at forks, and never shows a plot boundary.
  for (let i = 0; i < 450; i++) {
    const x = (rng() - 0.5) * size,
      z = (rng() - 0.5) * size,
      r = 0.21 + rng() * 1.4
    c.fillStyle = i % 2 ? '#fff9ca14' : '#443b4810'
    c.beginPath()
    c.ellipse(x, z, r, 0.18 + r * 0.45, sin(x) * 0.42, 0, 2 * PI)
    c.fill()
  }
  const stroke = (line, color, width) => {
    c.beginPath()
    for (const [x, z] of line) c.lineTo(x, z)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  c.lineCap = 'round'
  c.lineJoin = 'round'
  for (const [ink, pad] of [
    [tech ? '#0d1e34' : '#50382128', 0.19],
    [rut, 0.059],
    [paving, 0],
  ]) {
    for (const { line, width } of roads) stroke(line, ink, width + pad)
  }
  // Stepping stones, twin wheel ruts or luminous strips follow the tangent
  // of the street. Secondary lanes have finer joints than the main road.
  for (const { line, width } of roads) {
    if (line.length === 2) continue
    let carried = 0,
      ordinal = 0
    const step = dune && !tech ? 0.109 : width > 0.8 ? 0.31 : 0.208
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [a, b] = line[i]
      const length = hypot(a - x, b - z)
      if (!length) continue
      for (; carried < length; carried += step) {
        const t = carried / length
        c.save()
        c.translate(x + t * (a - x), z + t * (b - z))
        c.rotate(Math.atan2(b - z, a - x))
        if (tech) {
          for (const sign of [-1, 1]) {
            c.fillStyle = rut
            c.fillRect(-step * 0.6, sign * width * 0.38 - 0.034, step * 1.2, 0.068)
            c.fillStyle = ordinal % 5 ? accent : '#ddf6fd'
            c.fillRect(-step * 0.45, sign * width * 0.38 - 0.014, step * 0.9, 0.028)
          }
          c.fillStyle = '#152437aa'
          c.fillRect(-0.014, -width * 0.34, 0.024, width * 0.68)
        } else if (dune || snow) {
          c.fillStyle = snow ? '#73533d55' : '#8c4f335e'
          for (const side of [-1, 1])
            c.fillRect(-step * 0.54, side * width * 0.273, step * 1.08, 0.04 + rng() * 0.024)
          c.fillStyle = '#fef4d851'
          c.fillRect(0, (rng() - 0.5) * width, 0.073, 0.04)
        } else {
          c.rotate((rng() - 0.5) * 0.115)
          const split = width > 0.8 && ordinal % 3
          for (let k = 0; k < (split ? 2 : 1); k++) {
            const v = width * (split ? 0.44 : 0.91)
            c.fillStyle = rng() > 0.5 ? '#ffffeb36' : '#67433127'
            c.fillRect(-step * 0.43, (split ? k - 0.99 : -0.5) * v, step * 0.89, v - 0.012)
            c.fillStyle = '#392b1f4d'
            c.fillRect(-step * 0.45, (split ? k - 0.99 : -0.5) * v, 0.014, v)
          }
        }
        ordinal++
        c.restore()
      }
      carried -= length
    }
  }
  for (const p of plan.props) {
    if (p.kind !== 'market') continue
    const nearest = roads
      .flatMap((r) => r.line)
      .reduce((q, r) => (hypot(r[0] - p.x, r[1] - p.z) < hypot(q[0] - p.x, q[1] - p.z) ? r : q))
    stroke([[p.x, p.z], nearest], paving, 0.56)
    c.beginPath()
    c.arc(p.x, p.z, p.scale * 1.25, 0, PI * 2)
    c.fillStyle = paving
    c.fill()
    c.lineWidth = 0.055
    c.strokeStyle = rut
    c.stroke()
  }
  for (let i = 0; i < (style === 'storybook' ? 2800 : 26000); i++) {
    c.fillStyle = i % 2 ? '#311a1629' : '#fffae53d'
    c.fillRect((rng() - 0.5) * size, (rng() - 0.5) * size, 0.011 + rng() * 0.067, 0.01 + rng() * 0.025)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

// Shore and path distances are measured in metres, not texels. A low water
// plane cuts the sloping bank, so the shoreline still reads at street level.
function relief(group, plan, style, base, colors) {
  const tech = style === 'tech',
    snow = plan.theme === 'snow',
    dune = plan.theme === 'dune'
  const map = paintGround(plan, style, base, colors)
  const res = 168,
    land = new T.PlaneGeometry(size, size, res, res).rotateX(-PI / 2)
  const water = new T.PlaneGeometry(size, size, res, res).rotateX(-PI / 2)
  const a = land.attributes.position,
    b = water.attributes.position
  const landColor = new T.BufferAttribute(new Float32Array(a.count * 3), 3)
  const waterColor = new T.BufferAttribute(new Float32Array(a.count * 3), 3)
  const white = new T.Color(0xffffff),
    rock = new T.Color(colors[5]),
    cap = new T.Color(colors[6]),
    tint = new T.Color()
  const shallows = new T.Color(colors[4]),
    deep = new T.Color(colors[3])
  const bank = new T.Color(tech ? '#a6dbeb' : dune ? '#94cd86' : snow ? '#a9c8da' : '#dcbc77')
  const below = new Uint8Array(a.count)
  const elevation = (x, z, shore = plan.shore(x, z)) => {
    const f = plan.clearance(x, z)
    if (f <= 0) return 0
    const away = clamp(f * 3.4)
    if (shore < 0) return -min(0.15, 0.043 - shore * 0.57) * away
    let hill = 0
    for (const { x: u, z: v, r, h } of plan.hills) {
      const d = ((u - x) ** 2 + (v - z) ** 2) / (r * r)
      if (d < 1.85) hill = max(hill, 0.43 * h * max(0, 1 - d * 0.56) ** 2)
    }
    const verge = clamp(plan.road(x, z) * 2)
    let height =
      hill * (1 + 0.083 * sin(5 * x + z) * cos(5 * z)) + 0.084 * clamp(1 - abs(shore - 0.19) / 0.38)
    if (!tech) height += (dune ? 0.12 : 0.05) * (0.5 + 0.3 * sin(z * 2 + x * 0.7) + 0.2 * cos(x * 3 - z))
    for (const p of plan.props) {
      const r = (p.x - x) ** 2 + (p.z - z) ** 2
      if (r < 2) height *= clamp((r - p.scale ** 2 * 1.16) * 1.7)
    }
    return (
      (height * verge * clamp(shore * 4) * clamp((half - max(abs(x), abs(z))) * 2.7) -
        0.043 * clamp(1 - shore * 6)) *
      away
    )
  }
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      z = a.getZ(i),
      s = plan.shore(x, z),
      y = elevation(x, z, s)
    a.setY(i, y)
    below[i] = +(y < level)
    const shade = 1 + 0.049 * sin(x * 4) * cos(z * 2.7) + 0.028 * sin(x * 7 + z * 9)
    tint
      .copy(white)
      .lerp(bank, 0.63 * clamp(1 - abs(s - 0.09) * 2.3))
      .multiplyScalar(shade)
    if (y > 0.14) {
      tint.lerp(rock, clamp((y - 0.14) * 2.7)).lerp(cap, clamp((y - 0.58) * 1.5))
      tint.multiplyScalar(tech ? 2.1 : dune ? 1.23 : 1.54)
    }
    landColor.setXYZ(i, tint.r, tint.g, tint.b)
    b.setY(i, level)
    tint
      .copy(shallows)
      .lerp(deep, clamp(-s * 0.92 + 0.08 * sin(z * 9 - x * 2)))
      .multiplyScalar(0.98 + 0.05 * sin(32 * z + 2 * x))
    waterColor.setXYZ(i, tint.r, tint.g, tint.b)
  }
  const wet = []
  for (let j = 0; j < water.index.count; j += 3) {
    const r = water.index.array
    if (below[r[j]] || below[r[j + 1]] || below[r[j + 2]]) wet.push(r[j], r[j + 1], r[j + 2])
  }
  water.setIndex(wet)
  water.setAttribute('color', waterColor)
  land.setAttribute('color', landColor)
  land.computeVertexNormals()
  const soil = new T.Mesh(
    land,
    new T.MeshStandardMaterial({
      map,
      vertexColors: true,
      metalness: tech ? 0.35 : 0,
      roughness: tech ? 0.54 : 0.91,
      flatShading: style === 'storybook',
      ...(style === 'real' && { bumpMap: map, bumpScale: 0.052 }),
    }),
  )
  soil.name = '沿街坡地'
  soil.receiveShadow = true
  group.add(soil)
  if (wet.length) {
    const river = new T.Mesh(
      water,
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.27,
        metalness: 0.09,
        emissive: colors[3],
        emissiveIntensity: tech ? 0.48 : 0.17,
        userData: { nightGlow: tech ? 0x14abae : 0x144e5a },
      }),
    )
    river.name = '内水面'
    river.receiveShadow = true
    group.add(river)
  } else water.dispose()
  group.userData.disposeMaps = () => map.dispose()
  return elevation
}

function tools(group, style) {
  const batches = []
  function shape(create, lit = false) {
    const rows = []
    batches.push({ rows, create, lit })
    return (color, x, y, z, w, h, d, yaw = 0, roll = 0, pitch = 0) => {
      const rotation = new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'))
      rows.push([new T.Matrix4().compose(new T.Vector3(x, y, z), rotation, new T.Vector3(w, h, d)), color])
    }
  }
  const box = shape(() => new T.BoxGeometry())
  const rock = shape(() => new T.DodecahedronGeometry(0.5))
  const peg = shape(() => new T.CylinderGeometry(0.5, 0.5, 1, 8))
  const light = shape(() => new T.BoxGeometry(), true)
  const tip = shape(() => new T.ConeGeometry(0.5, 1, 6))
  const flush = () => {
    for (const { rows, create, lit } of batches) {
      if (!rows.length) continue
      const mat = new T.MeshStandardMaterial({
        roughness: style === 'tech' ? 0.51 : 0.89,
        flatShading: true,
        metalness: style === 'tech' ? 0.39 : 0.02,
      })
      if (lit) {
        mat.userData.nightGlow = style === 'tech' ? 0x4ceaff : 0xffa035
        mat.emissive.set(style === 'tech' ? 0x16404a : 0x4b2710)
      }
      const m = new T.InstancedMesh(create(), mat, rows.length)
      rows.forEach(([matrix, color], i) => {
        m.setMatrixAt(i, matrix)
        m.setColorAt(i, new T.Color(color))
      })
      m.castShadow = !lit
      m.receiveShadow = !lit
      group.add(m)
    }
  }
  return { box, rock, peg, tip, light, flush }
}

// Only build a crossing where a real street changes banks. Crossing ends
// are carried onto the verge so no planks terminate in the water.
function spillways(plan, { box, rock, light }, style, colors) {
  const tech = style === 'tech'
  if (plan.theme !== 'river' || tech) return
  const width = style === 'real' ? 0.49 : 0.61
  for (const side of [-1, 1])
    for (const across of [true, false]) {
      const place = (shape, tone, offset, d, y, w, h, l) => {
        const [x, z] = across ? [d * side, 4.5 + offset] : [-4.5 + offset, d * side]
        shape(tone, x, y, z, w, h, l, across ? PI / 2 : 0)
      }
      place(box, colors[3], 0, 10.75, -0.027, width, 0.086, 1.14)
      for (const sign of [-1, 1]) {
        place(box, '#876d56', sign * (width / 2 + 0.048), 10.79, -0.091, 0.114, 0.34, 1.03)
        place(box, '#cebb93', sign * (width / 2 + 0.048), 10.82, 0.084, 0.127, 0.057, 0.89)
        place(rock, colors[5], sign * (width / 2 + 0.21), 10.51, 0.029, 0.31, 0.27, 0.46)
        place(light, '#ffe29c', sign * (width / 2 + 0.038), 11.07, 0.137, 0.112, 0.085, 0.124)
        place(box, '#a0f2e5', sign * width * 0.23, 10.77, 0.018, 0.025, 0.01, 0.34)
      }
    }
}

function causeways(plan, kit, style, colors) {
  const { box, light, peg } = kit
  const tech = style === 'tech',
    sky = plan.theme === 'sky'
  const wood = tech ? '#465468' : sky ? '#a03932' : '#774734'
  const trim = tech ? colors[4] : sky ? '#fcba50' : '#f3cc8a'
  const spans = []
  const trunk = plan.roads.filter((p) => p.width > 0.8).flatMap(({ line }, i) => (i ? line.slice(1) : line))
  const lines = [{ line: trunk, width: 0.93 }, ...plan.roads.filter((r) => r.width < 0.8)]
  for (const { line, width } of lines) {
    let first = null
    for (let j = 0; j <= line.length; j++) {
      if (j < line.length && plan.shore(...line[j]) < 0.045) {
        first ??= j
        continue
      }
      if (first === null) continue
      const from = max(0, first - 1),
        to = min(line.length - 1, j)
      first = null
      const [x, z] = line[from],
        [a, b] = line[to]
      const length = hypot(a - x, b - z)
      if (length < 0.16) continue
      const mx = (x + a) / 2,
        mz = (z + b) / 2
      if (spans.some((p) => hypot(mx - p.x, mz - p.z) < 0.54)) continue
      spans.push({ x: mx, z: mz, length })
      const yaw = -Math.atan2(b - z, a - x),
        dx = cos(yaw),
        dz = -sin(yaw)
      const broad = length > 1.32,
        arch = min(0.38, length * 0.102)
      const w = broad ? width : width * 0.82
      const steps = max(4, Math.ceil(length / 0.174)),
        l = length / steps
      const at = (t, side = 0) => [x + dx * length * t - dz * side, z + dz * length * t + dx * side]
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps
        const [u, v] = at(t)
        const y = 0.035 + arch * sin(t * PI),
          slope = Math.atan((arch * PI * cos(t * PI)) / length)
        box(
          tech ? '#9fb3b9' : k % 3 ? '#c78b57' : '#b67549',
          u,
          y - 0.038,
          v,
          l * 0.994,
          0.078,
          w,
          yaw,
          slope,
        )
        for (const sign of [-1, 1]) {
          const [sx, sz] = at(t, sign * w * 0.424)
          box(wood, sx, y - 0.124, sz, l * 1.072, 0.137, 0.08, yaw, slope)
          if (!broad) continue
          box(wood, sx, y + 0.244, sz, l * 1.072, 0.052, 0.052, yaw, slope)
          box(trim, sx, y + 0.119, sz, l * 1.072, 0.027, 0.026, yaw, slope)
          if (!k || k === steps - 1 || k % 3 === 0) {
            peg(wood, sx, y + 0.123, sz, 0.072, 0.365, 0.072)
            light(trim, sx, y + 0.315, sz, 0.084, 0.065, 0.084, yaw)
            if (!k || k === steps - 1) peg(wood, sx, -0.072, sz, 0.107, 0.37, 0.107)
          }
        }
      }
    }
  }
  return spans
}

function dress(plan, kit, colors, style, height, props, bridges) {
  const { theme, clearance, shore, road } = plan
  const { rock, box, tip, peg, light } = kit
  const tech = style === 'tech',
    dune = theme === 'dune',
    snow = theme === 'snow',
    sky = theme === 'sky'
  const rng = sequence(718)
  const rim = colors[5],
    crest = colors[6]
  const palette = tech
    ? ['#71849c', '#425164', '#8d9cab']
    : dune
      ? ['#b5693e', '#da9050', '#bf7d42']
      : snow
        ? ['#8aa1b8', '#96adbd', '#effaff']
        : ['#87947a', '#727d6f', '#b3a887']
  const trail = tech ? colors[4] : sky ? '#fff0cb' : dune ? '#edb14e' : snow ? '#e85a2b' : '#d64327'
  const timber = tech ? '#465a6f' : sky ? '#a33139' : '#754433'
  // Stepped sandstone, stratified alpine crags, and tapering karst spires
  // share a foothill with the soil. The back ridge is higher than the foreground.
  function crag(x, z, r, h, yaw) {
    const cap = tech ? colors[2] : crest
    if (dune || tech) {
      for (let j = 0; j < 4; j++) {
        const w = r * (1 - 0.14 * j)
        const y = (0.1 + 0.25 * j) * h
        const layer = tech ? box : peg
        layer(j % 2 ? rim : palette[0], x, y - 0.15, z, w * 1.6, h * 0.32 + 0.15, w * 1.37, yaw)
        layer(tech ? colors[1] : crest, x, y + 0.155 * h - 0.097, z, w * 1.63, 0.084, w * 1.39, yaw)
        if (tech) light(colors[4], x, y + 0.155 * h - 0.057, z, w * 1.575, 0.025, w * 1.395, yaw)
      }
    } else if (sky) {
      rock(rim, x, h * 0.41 - 0.18, z, r * 1.45, h * 1.44, r * 1.63, yaw, 0.18)
      rock('#6a857c', x, h * 0.68, z, r * 1.11, h * 0.77, r * 1.25, yaw)
      rock(cap, x, h * 0.98, z, r * 1.2, h * 0.21, r * 1.13, yaw)
      for (let j = 0; j < 3; j++) {
        const a = yaw + 2 * j
        peg(timber, x + r * 0.24 * sin(a), h * 1.03, z + r * 0.24 * cos(a), 0.076, 0.53, 0.076)
        rock(
          j % 2 ? '#fbceca' : '#df859c',
          x + r * 0.24 * sin(a),
          h * 1.06 + 0.28,
          z + r * 0.24 * cos(a),
          0.56,
          0.38,
          0.64,
          a,
        )
      }
    } else {
      const tilt = 0.12 * sin(yaw)
      tip(rim, x, h * 0.4 - 0.06, z, r * 1.85, h * 1.37, r * 1.71, yaw, tilt)
      tip(cap, x - h * 0.356 * sin(tilt), h * 0.78 - 0.033, z, r * 0.91, h * 0.65, r * 0.85, yaw, tilt)
    }
  }
  for (const { x, z, h, r } of plan.hills) {
    crag(x, z, r * 0.79, h, rng() * 5)
    for (let i = 0; i < 6; i++) {
      const yaw = i * 1.05 + rng() * 0.5,
        u = x + cos(yaw) * r * 0.66,
        v = z + sin(yaw) * r * 0.66
      const w = r * (0.25 + rng() * 0.18)
      if (clearance(u, v) < w || shore(u, v) < 0.11) continue
      if (i % 2 === 0) crag(u, v, w, h * (0.45 + rng() * 0.31), yaw)
      else rock(rim, u, 0.11, v, w * 1.86, h * 0.56, w * 1.71, yaw)
    }
  }
  if (!tech) {
    const spurs = {
      river: [
        [-8.4, -11.28, 1.28, 2.55],
        [8.25, -11.39, 1.53, 1.91],
      ],
      dune: [
        [-11.38, -7.3, 1.63, 2.61],
        [-11.18, -5.8, 1.22, 1.41],
        [10.96, -8, 2.11, 3.72],
        [11.57, -5.75, 1.33, 2.09],
      ],
      snow: [
        [-11, -8.85, 2.23, 4.81],
        [-11.57, -6.6, 1.96, 3.52],
        [-11.22, -4.55, 1.61, 2.4],
        [5.2, -11.47, 2.27, 4.86],
        [7.47, -11.44, 1.64, 3.21],
      ],
      sky: [
        [-11.78, 0.75, 1.45, 2.72],
        [-11.57, 2.4, 1.02, 1.43],
        [11.32, 6.2, 1.68, 2.13],
      ],
    }
    for (const [x, z, r, h] of spurs[theme]) crag(x, z, r, h, rng() * 6)
  }
  let patches = 0
  const shorePlants = []
  // Touches of moisture and worn stone follow both sides of the irregular
  // shoreline. Open the bank where an entrance or pier meets the water.
  for (let i = 0; i < 2400; i++) {
    const x = (rng() - 0.5) * 20.86,
      z = (rng() - 0.5) * 20.86
    const s = shore(x, z),
      d = road(x, z),
      free = clearance(x, z)
    if (free < 0.117) continue
    const y = height(x, z, s)
    if (abs(s) < 0.24 && d > 0.16) {
      const w = 0.08 + rng() * 0.32
      if (s > -0.075 && s < 0.21) {
        rock(palette[i % 3], x, y + 0.011, z, w, 0.097 + w * 0.46, w * 0.81, rng() * 6)
        if (snow) rock('#f0fafc', x, y + 0.084, z, w * 0.83, 0.083, w * 0.71)
        if (tech && i % 2) light(colors[4], x, y + 0.11, z, 0.08, 0.066, 0.08)
      }
      if (
        s > 0.021 &&
        patches < 19 &&
        free > 0.41 &&
        d > 0.34 &&
        shorePlants.every(([a, b]) => hypot(a - x, b - z) > 1.49)
      ) {
        const yaw = Math.atan2(shore(x - 0.1, z) - shore(x + 0.1, z), shore(x, z - 0.1) - shore(x, z + 0.1))
        props.push({
          kind: 'reeds',
          x,
          z,
          y: snow ? y - 0.013 : level + 0.006,
          scale: 0.44 + rng() * 0.49,
          yaw,
        })
        shorePlants.push([x, z])
        patches++
      }
    } else if (s < -0.23 && d > 0.16 && i % 4 === 0) {
      box(
        tech ? '#76dbec' : '#aae6df',
        x,
        level + 0.004,
        z,
        0.08 + rng() * 0.28,
        0.006,
        0.014,
        0.16 * sin(z * 7),
      )
    } else if (d > 0.066 && d < 0.41 && free > 0.25 && s > 0.15) {
      if (tech) {
        if (i % 4 === 0) light(colors[4], x, y + 0.016, z, 0.042, 0.027, 0.042)
      } else if (snow || dune) {
        rock(palette[i % 3], x, y, z, 0.09 + rng() * 0.14, 0.08, 0.104, rng() * PI)
      } else
        for (let k = -1; k <= 1; k++) {
          tip(
            k === 0 ? '#9aa946' : '#6c9440',
            x + k * 0.05,
            y + 0.071,
            z,
            0.092,
            0.105 + rng() * 0.15,
            0.071,
            i,
            k * 0.35,
          )
          if (!k && i % 2 === 0) rock(i % 3 ? '#fff3a1' : '#f68769', x, y + 0.161, z, 0.061, 0.059, 0.056)
        }
    }
  }
  // Paired landing steps and a roadside lantern mark the important turns.
  const lamps = []
  for (const { line, width } of plan.roads) {
    if (width < 0.8) continue
    for (let j = 2; j < line.length - 1; j += 3) {
      const [x, z] = line[j],
        [u, v] = line[j + 1]
      const a = Math.atan2(v - z, u - x)
      for (const dir of [-1, 1]) {
        const side = dir * (width / 2 + 0.153),
          r = x - sin(a) * side,
          t = z + cos(a) * side
        if (max(abs(r), abs(t)) > 10.32 || clearance(r, t) < 0.42 || shore(r, t) < 0.23 || road(r, t) < 0.041)
          continue
        if (
          lamps.some(([p, q]) => hypot(p - r, q - t) < 2.42) ||
          props.some((p) => hypot(p.x - r, p.z - t) < p.scale + 0.24)
        )
          continue
        if (bridges.some((p) => hypot(p.x - r, p.z - t) < 0.83)) continue
        lamps.push([r, t])
        const y = height(r, t),
          yaw = -a
        box(palette[0], r, y + 0.053, t, 0.213, 0.155, 0.213, yaw)
        peg(timber, r, y + 0.411, t, 0.069, 0.78, 0.069)
        box(timber, r, y + 0.835, t, 0.087, 0.06, 0.45, yaw)
        for (const sign of [-1, 1]) {
          const x = r + sign * 0.156 * sin(a),
            z = t - sign * 0.156 * cos(a)
          light(trail, x, y + 0.692, z, 0.128, 0.201, 0.127, yaw)
          box(timber, x, y + 0.58, z, 0.113, 0.029, 0.113, yaw)
          box(tech ? colors[4] : '#ffcf77', x, y + 0.789, z, 0.154, 0.029, 0.141, yaw)
        }
      }
    }
  }
}

// Piers sit at the end of real approaches. A pier can only project from
// open, dry land across the contour; a bridge has priority at a crossing.
function shoreLife(plan, style, colors, kit, bridges, height) {
  const { theme, road, shore, clearance } = plan
  if (!plan.buildings.length) return []
  const { box, peg, light, tip } = kit
  const tech = style === 'tech',
    dune = theme === 'dune',
    snow = theme === 'snow',
    sky = theme === 'sky'
  const timber = tech ? '#344254' : sky ? '#9d4035' : '#77452d',
    deck = tech ? '#adbacc' : snow ? '#a58054' : '#d29856'
  const trim = tech ? colors[4] : sky ? '#ffcb61' : '#fff2c3'
  const clear = (x, z) =>
    clearance(x, z) > 0.57 &&
    max(abs(x), abs(z)) < 10.18 &&
    plan.props.every((p) => hypot(x - p.x, z - p.z) > p.scale + 0.45) &&
    bridges.every((b) => hypot(b.x - x, b.z - z) > 0.7 + b.length * 0.5)
  const quays = []
  for (const { line } of plan.roads)
    for (const [x, z] of line) {
      if (quays.length >= (theme === 'river' ? 3 : 2)) break
      const s = shore(x, z)
      if (s < 0.32 || s > 0.88 || !clear(x, z) || quays.some((p) => hypot(p.x - x, p.z - z) < 4.7)) continue
      const a = Math.atan2(shore(x, z - 0.15) - shore(x, z + 0.15), shore(x - 0.15, z) - shore(x + 0.15, z))
      const u = cos(a),
        v = sin(a)
      const length = s + 0.44
      const at = (d, t = 0) => [x + d * u - v * t, z + d * v + u * t]
      const [r, t] = at(length)
      if (shore(r, t) > -0.24 || !clear(r, t) || road(r, t) < 0.19 || !clear(...at(length * 0.5))) continue
      quays.push({ x: r, z: t })
      const steps = Math.ceil(length / 0.148)
      for (let i = 0; i < steps; i++) {
        const [px, pz] = at((length * (i + 0.5)) / steps)
        const w = i === 0 ? 0.22 : 0.183
        box(i % 3 ? deck : timber, px, 0.052, pz, (length / steps) * 0.96, 0.072, 0.81, -a)
        for (const side of [-1, 1]) {
          const [b, c] = at((length * (i + 0.5)) / steps, side * 0.29)
          peg(timber, b, 0.091, c, 0.028, 0.013, 0.028)
          if (i !== 0 && i !== steps - 1) continue
          const last = i === steps - 1
          peg(timber, b, last ? 0.062 : -0.009, c, 0.109, last ? 0.53 : 0.32, 0.109)
          peg(trim, b, last ? 0.301 : 0.124, c, 0.117, 0.041, 0.117)
          if (last && side === 1) {
            peg(timber, b, 0.514, c, 0.062, 0.45, 0.062)
            light(tech ? colors[4] : '#ff9525', b, 0.761, c, 0.146, 0.212, 0.146, -a)
            box(timber, b, 0.879, c, w, 0.041, w, -a)
          }
        }
      }
      for (const sign of [-1, 1]) {
        const [b, c] = at(length * 0.51, sign * 0.303)
        box(timber, b, -0.031, c, length, 0.107, 0.086, -a)
      }
      const [b, c] = at(0.31, -0.18)
      box(timber, b, 0.214, c, 0.233, 0.25, 0.218, -a)
      for (const h of [0.121, 0.3]) box(deck, b, h, c, 0.242, 0.037, 0.233, -a)
    }
  // A sagging line of lanterns or pennants frames a busy street without
  // spanning a roof. Each pole is tested against both sides of the road.
  const flags = []
  for (const { line, width } of plan.roads) {
    if (snow || width < 0.8 || line.length < 5) continue
    for (let i = 2; i < line.length - 2; i++) {
      const [x, z] = line[i]
      if (flags.some((p) => hypot(p.x - x, p.z - z) < 5.4) || !clear(x, z) || shore(x, z) < 0.84) continue
      const [a, b] = line[i - 2],
        [c, d] = line[i + 2],
        angle = Math.atan2(d - b, c - a) + PI / 2
      const dx = cos(angle),
        dz = sin(angle),
        span = 0.856
      const at = (t) => [x + dx * t, z + dz * t]
      if (
        ![-span, span].every((offset) => {
          const [u, v] = at(offset)
          return clear(u, v) && shore(u, v) > 0.18 && road(u, v) > 0.06
        })
      )
        continue
      flags.push({ x, z })
      const y = (t) => 1.138 + 0.194 * t * t
      for (const sign of [-1, 1]) {
        const [u, v] = at(sign * span),
          soil = height(u, v)
        box(timber, u, 0.636 + soil * 0.5, v, 0.067, 1.37 - soil, 0.067, -angle)
        box(deck, u, soil + 0.077, v, 0.17, 0.174, 0.17, -angle)
        peg(trim, u, 1.326, v, 0.112, 0.115, 0.112)
      }
      const parts = 14
      for (let j = 0; j < parts; j++) {
        const t = (((j + 0.5) / parts) * 2 - 1) * span
        const [u, v] = at(t)
        box(timber, u, y(t), v, (span * 2.2) / parts, 0.021, 0.024, -angle, 0.38 * t)
        if (!(j % 2)) continue
        if (dune) {
          const tone = [trim, '#c14532', '#128785', '#e9b451'][Math.floor(j / 2) % 4]
          box(tone, u, y(t) - 0.113, v, 0.178, 0.223, 0.033, -angle, 0.32 * t)
          tip(tone, u, y(t) - 0.263, v, 0.181, 0.132, 0.048, -angle, PI)
        } else {
          peg(timber, u, y(t) - 0.052, v, 0.024, 0.114, 0.024)
          light(tech ? trim : sky ? '#ffcb63' : '#da3824', u, y(t) - 0.184, v, 0.135, 0.172, 0.135, -angle)
          for (const dy of [-0.284, -0.088]) peg(trim, u, y(t) + dy, v, 0.118, 0.031, 0.118)
        }
      }
    }
  }
  return quays
}

function foundations(plan, sites, kit, style) {
  if (style === 'tech') return
  for (const { x, z, along } of sites) {
    for (const t of along === 'corner' ? [0] : [-0.8, 0.8]) {
      const u = x + (along === 'x' ? t : 0),
        v = z + (along === 'z' ? t : 0)
      if (plan.shore(u, v) > 0.22) continue
      for (const a of [-0.081, 0.081])
        for (const b of [-0.081, 0.081]) kit.peg('#635143', u + a, -0.091, v + b, 0.051, 0.211, 0.051)
      kit.box('#937556', u, -0.014, v, 0.26, 0.032, 0.26)
    }
  }
}

export function landscapeFor(theme, style, lots, base, sites = []) {
  const plan = districtPlan(theme, lots)
  const group = new T.Group(),
    kit = tools(group, style)
  const colors = (style === 'tech' ? metal : style === 'real' ? natural : paper)[theme]
  const height = relief(group, plan, style, base, colors)
  spillways(plan, kit, style, colors)
  const bridges = causeways(plan, kit, style, colors)
  const piers = shoreLife(plan, style, colors, kit, bridges, height)
  foundations(plan, sites, kit, style)
  const props = plan.props.slice()
  dress(plan, kit, colors, style, height, props, bridges)
  const decorate = theme === 'river' || theme === 'dune' ? waterside : highlands
  const village = decorate(theme, style, props)
  group.add(village)
  const register = vegetation(group),
    vignettes = new Map()
  for (const m of village.children) {
    if (!m.isInstancedMesh) continue
    for (let i = 0; i < m.count; i++) {
      const matrix = new T.Matrix4()
      m.getMatrixAt(i, matrix)
      const site = props[m.userData.propIndices[i]]
      if (site.kind === 'reeds') continue
      if (!vignettes.has(site))
        vignettes.set(site, register(site.x, site.z, site.kind === 'market' ? 1.27 : 2.2))
      vignettes.get(site).parts.push([m, i, matrix])
    }
  }
  group.userData.pose = journeys(plan, style, group, kit, decorate, bridges, level, sites, piers)
  kit.flush()
  group.userData.bridges = bridges.length
  return group
}
