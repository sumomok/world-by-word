import { addSpray, paperFalls } from './town-streams.js'
import { aimShadow, captureBoard, closeLight } from './town-shade.js'
import { boardClock } from './town-motion.js'
import { plotLibrary } from './town-instances.js'
import { viewBounds, fitView, vegetation } from './town-framing.js'
import * as T from 'three'
import { alleyModels } from './town-alleys.js'
import { routeOverlay } from './town-traces.js'
import { OrbitControls } from './orbit.js'
import { fitHorizon, horizon, terrainFor } from './town-terrain.js'
import { setEnvironment } from './town-surfaces.js'
import { groundLight, illuminateBuilding, lightTerrain, localLights } from './town-lighting.js'

// Each plot is three world units wide. The ground, overlays and picking plane
// share this transform, even after resizing, rotating and zooming.
const unit = 3
const centre = (i) => (i - 3) * unit
const key = (x, z) => x + z * 7
const { PI, sin, cos } = Math
const V = (...xyz) => new T.Vector3(...xyz)
const palettes = {
  river: {
    sun: '#ffedc8',
    bounce: '#a3cbb6',
    plots: ['#b0cd79', '#b6d582', '#bfd985', '#b8d47c'],
    road: '#e3cf96',
    turf: '#95ba62',
    cliff: '#97725b',
    stratum: '#c09964',
    rock: '#879280',
    water: '#36b5b2',
  },
  dune: {
    sun: '#ffe3b0',
    bounce: '#edb090',
    plots: ['#f2cc83', '#f5d28d', '#f2ce8f', '#efc581'],
    road: '#dfac69',
    turf: '#ecc070',
    cliff: '#a55439',
    stratum: '#d78146',
    rock: '#c66c3d',
    water: '#19bbbd',
  },
  snow: {
    sun: '#fff0d8',
    bounce: '#94b1ed',
    plots: ['#e1f0fa', '#d5eaf6', '#e6f3fd', '#dcebf4'],
    road: '#a9c4d8',
    turf: '#bfdced',
    cliff: '#536887',
    stratum: '#7894ad',
    rock: '#7384a0',
    water: '#68c8e0',
  },
  sky: {
    sun: '#fff1e3',
    bounce: '#c5a8e1',
    plots: ['#acd9ab', '#c0e2b0', '#b1d8aa', '#b7dca6'],
    road: '#f0d7b0',
    turf: '#83bb91',
    cliff: '#64628a',
    stratum: '#9488a6',
    rock: '#9287b1',
    water: '#68daeb',
  },
}

function landscape(theme) {
  const p = palettes[theme]
  const snow = theme === 'snow',
    river = theme === 'river',
    sky = theme === 'sky',
    dune = theme === 'dune'
  const pours = []
  const group = new T.Group()
  // Deterministic scenery. A saved blueprint always has the same surroundings.
  let seed = 4737
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (values) => values[Math.floor(random() * values.length)]
  const batches = new Map()
  const addTree = vegetation(group)
  let cluster
  function shape(type) {
    const rows = []
    batches.set(type, rows)
    return function add(color, x, y, z, w, h, d, ry = 0, rz = 0, rx = 0) {
      const matrix = new T.Matrix4().compose(
        V(x, y, z),
        new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')),
        V(w, h, d),
      )
      rows.push({ matrix, color, cluster })
    }
  }
  const box = shape('box'),
    stone = shape('stone'),
    point = shape('point'),
    pillar = shape('pillar')
  const channel = shape('water')
  const ground = shape('ground')
  const dock = '#956041'
  const pale = '#fffaf0'

  // A cutaway with mineral seams and a narrow shoulder outside the build area.
  ground(p.cliff, 0, -1.37, 0, 21.6, 1.55, 21.6)
  ground(p.stratum, 0, -0.78, 0, 22.05, 0.68, 22.05)
  ground(p.turf, 0, -0.41, 0, 22.35, 0.45, 22.35)
  ground(p.road, 0, -0.177, 0, 21.02, 0.24, 21.02)
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 7; j++) {
      const x = centre(i),
        z = centre(j)
      const left = river && i === 2,
        right = river && i === 1,
        front = river && j === 4,
        back = river && j === 5
      const w = left || right ? 2.6 : 2.83
      const d = front || back ? 2.6 : 2.83
      ground(pick(p.plots), x + (left - right) * 0.115, -0.063, z + (back - front) * 0.115, w, 0.126, d)
      // Flecks of blossom, sand and cut stone give vacant sites a sense of scale.
      for (let n = 0; n < 4; n++) {
        const size = 0.07 + random() * 0.16
        ground(
          n === 0 ? p.turf : p.road,
          x + random() * 2.25 - 1.125,
          0.003,
          z + random() * 2.25 - 1.125,
          size,
          0.006,
          0.065,
        )
      }
    }
  function tree(x, z, size) {
    cluster = addTree(x, z, size * (snow ? 1.91 : dune ? 1.4 : 1.79))
    const trunk = snow ? '#705444' : dock
    pillar(trunk, x, 0.37 * size, z, 0.17 * size, 1.4 * size, 0.17 * size)
    if (dune) {
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 4
        const r = 0.42 * size
        stone(
          i % 2 ? '#5ba555' : '#3d945f',
          x + sin(a) * r,
          1.12 * size,
          z + cos(a) * r,
          0.38 * size,
          0.19 * size,
          1.11 * size,
          a,
          0,
          i % 2 ? 0.49 : -0.16,
        )
      }
      stone(
        '#a9592f',
        x + 0.14 * size,
        0.87 * size,
        z + 0.08 * size,
        0.25 * size,
        0.33 * size,
        0.25 * size,
      )
    } else if (snow) {
      for (let n = 0; n < 3; n++) {
        const r = size * (1.22 - 0.28 * n)
        point(n === 1 ? '#227379' : '#1a606b', x, (0.56 + n * 0.39) * size, z, r, 0.99 * size, r)
        point('#f1f8ff', x, (0.73 + n * 0.39) * size, z, r * 0.82, 0.85 * size, r * 0.82)
      }
    } else {
      const tone = sky ? ['#fa8ea5', '#ffb1bc', '#fff1d5'] : ['#41956b', '#83b849', '#73a834']
      for (let i = -1; i < 2; i++) {
        const r = size * (i === 0 ? 1.14 : 0.83)
        stone(
          tone[i + 1],
          x + i * size * 0.34,
          (i === 0 ? 1.16 : 0.87) * size,
          z + i * 0.11,
          r,
          r * (sky ? 0.71 : 1.09),
          r,
          random(),
        )
      }
    }
    cluster = undefined
  }
  function cloud(x, y, z, s) {
    for (let i = -2; i <= 2; i++) {
      const size = (1 - 0.21 * Math.abs(i)) * s
      stone(
        i % 2 ? '#fff8fd' : '#f6f6ff',
        x + i * s * 0.45,
        y + (i === 0 ? 0.35 : 0) * s,
        z + random() * 0.42,
        size * 1.4,
        size,
        size * 1.31,
        i,
      )
    }
  }
  function peak(x, z, h) {
    const tone = snow ? '#6b829e' : river ? '#649780' : p.rock
    point(tone, x, h * 0.39 - 0.52, z, h * 0.85, h * 1.22, h * 0.82, 0.43)
    if (snow) point('#f5fbff', x, h * 0.76 - 0.535, z, h * 0.37, h * 0.5, h * 0.36, 0.43)
    if (river) stone('#639046', x, h * 0.59 - 0.52, z, h * 0.37, h * 0.45, h * 0.42)
  }
  for (const side of [-1, 1])
    for (let i = -10; i <= 10; i++) {
      for (const across of [false, true]) {
        const a = side * (10.86 + random() * 0.44),
          raw = i + random() * 0.3
        const outlet = across ? 4.5 : -4.5
        const b = river && Math.abs(raw - outlet) < 1.09 ? outlet + Math.sign(raw - outlet) * 1.09 : raw
        const [x, z] = across ? [a, b] : [b, a]
        const n = 0.58 + random() * 0.82
        const sink = random() * 1.11
        if (sky) {
          point(
            i % 2 ? p.stratum : p.cliff,
            x * 0.95,
            -1.36 - sink,
            z * 0.95,
            n * 1.72,
            2.4 + sink * 1.5,
            n * 1.72,
            0.25,
            PI,
          )
        } else {
          stone(pick([p.cliff, p.stratum, p.rock]), x, -0.85 - sink, z, n, n + sink, n, i)
        }
        if (i % 4 === 0 && Math.abs(i) < 10) {
          tree(x, z, 0.7 + random() * (side === 1 ? 0.44 : 1.3))
        } else if (random() < 0.73) {
          const size = 0.5 + random() * 0.7
          const color = river
            ? pick(['#599450', '#93ba47', '#759751'])
            : sky
              ? pick(['#4f9675', '#b7bf77'])
              : snow
                ? '#f4faff'
                : p.rock
          stone(color, x, -0.18, z, size, size * 0.85, size)
        }
      }
    }
  if (river || snow) {
    for (const [x, z, h] of [
      [-10.8, -11, 3.3],
      [-9.6, -11.25, 4.8],
      [-8.3, -11, 2.7],
      [9, -11.2, 2.7],
      [10.6, -11.6, 4.1],
      [11.6, -10.6, 2.8],
    ])
      peak(x, z, h)
  }
  if (snow) {
    // A short ore railway runs along the ledge below the south face.
    const iron = '#48576b'
    for (let i = -20; i <= 20; i++) {
      box('#82523d', i * 0.49, -0.84, 11.75, 0.205, 0.12, 1.42)
      if (i % 4 === 0) {
        box('#674533', i * 0.49, -1.47, 12.1, 0.24, 1.36, 0.24)
        box(dock, i * 0.49, -1.34, 11.55, 0.16, 0.18, 1.55, 0, 0, 0.63)
      }
    }
    for (const side of [-1, 1]) box(iron, 0, -0.755, 11.75 + side * 0.37, 20, 0.11, 0.095)
    for (const x of [-7.7, -6.04, 5.42]) {
      for (const side of [-1, 1])
        for (const sign of [-1, 1])
          pillar('#2f3642', x + 0.43 * side, -0.513, 11.75 + 0.38 * sign, 0.42, 0.13, 0.42, 0, 0, PI / 2)
      box(iron, x, -0.182, 11.75, 1.47, 0.55, 0.99)
      box('#bb5133', x, -0.162, 11.75, 1.48, 0.31, 1.04)
      for (let i = 0; i < 5; i++)
        stone(
          i % 2 ? '#71829e' : '#394a61',
          x + i * 0.225 - 0.43,
          0.115,
          11.75,
          0.48,
          0.34 + random() * 0.38,
          0.68,
          i,
        )
    }
  }
  if (river) {
    // Two canals and cantilevered plank crossings on the pedestrian grid.
    for (const horizontal of [true, false]) {
      const coord = (along, offset = 0) => (horizontal ? [along, 4.5 + offset] : [-4.5 + offset, along])
      const [x, z] = coord(0)
      channel(p.water, x, -0.027, z, horizontal ? 22.4 : 0.65, 0.036, horizontal ? 0.65 : 22.4)
      for (let i = 0; i < 7; i++) {
        const t = centre(i)
        if (i % 2 === 0) {
          for (let n = -2; n <= 2; n++) {
            const [u, v] = coord(t, n * 0.188)
            box(
              n % 2 ? '#bd8750' : '#d6a66c',
              u,
              0.077 - Math.abs(n) * 0.024,
              v,
              horizontal ? 0.81 : 0.17,
              0.07,
              horizontal ? 0.17 : 0.81,
            )
          }
        }
        const [u, v] = coord(t + 0.73, random() * 0.39 - 0.19)
        channel('#bcf4e7', u, -0.005, v, horizontal ? 0.39 : 0.045, 0.01, horizontal ? 0.045 : 0.39)
      }
    }
    channel(p.water, 0, -2.39, 0, 24.9, 0.52, 24.9)
    for (let i = 0; i < 95; i++) {
      const a = (random() - 0.5) * 23.6,
        b = (random() > 0.5 ? -1 : 1) * (11.65 + random() * 0.65)
      channel('#a0e2d0', i % 2 ? a : b, -2.12, i % 2 ? b : a, 0.11 + random() * 0.55, 0.018, 0.07)
    }
    for (const [x, z] of [
      [-4.5, 11.17],
      [11.17, 4.5],
      [-4.5, -11.17],
      [-11.17, 4.5],
    ]) {
      const dx = Math.abs(x) > 11 ? Math.sign(x) : 0,
        dz = dx === 0 ? Math.sign(z) : 0
      pours.push({
        x,
        y: -0.009,
        z,
        dx,
        dz,
        width: 0.65,
        height: 2.13,
        reach: 0.48,
        mist: false,
      })
      for (const sign of [-1, 1]) {
        const a = x + dz * sign * 0.415,
          b = z - dx * sign * 0.415
        box('#ad9d82', a, -0.133, b, dx ? 0.51 : 0.18, 0.4, dx ? 0.18 : 0.51)
        box('#e7cd99', a, 0.087, b, dx ? 0.57 : 0.21, 0.063, dx ? 0.21 : 0.57)
      }
      for (let j = -3; j <= 3; j++) {
        const u = x + dx * (0.51 + 0.12 * sin(j * 3.1)) + dz * j * 0.13
        const v = z + dz * (0.51 + 0.12 * sin(j * 3.1)) - dx * j * 0.13
        stone(j % 2 ? pale : '#b5ffed', u, -2.11, v, 0.36, 0.175 + 0.09 * cos(j * 3), 0.33, j)
        channel(
          '#b6f4ea',
          u + 0.32 * dx,
          -2.12,
          v + 0.32 * dz,
          dx ? 0.08 : 0.21,
          0.017,
          dx ? 0.21 : 0.08,
        )
      }
    }
    // Moored sampans outside the play area.
    for (const x of [-7.8, 5.65]) {
      const z = 11.84
      stone('#7e4b35', x, -2.04, z, 2.45, 0.56, 0.92)
      box('#c78247', x, -1.84, z, 1.82, 0.07, 0.68)
      pillar(dock, x, -1.07, z, 0.056, 1.48, 0.056)
      for (let i = 0; i < 5; i++)
        box(
          i % 2 ? '#ffe0ab' : '#d45238',
          x + 0.35 - i * 0.042,
          -1.51 + 0.241 * i,
          z,
          0.83 - 0.098 * i,
          0.238,
          0.065,
        )
    }
  }
  if (dune) {
    for (const x of [-9.7, 8.7]) {
      for (let i = 0; i < 4; i++) {
        const h = 1.2 + random() * 2.9
        const u = x + i * 0.71
        pillar(i % 2 ? p.rock : p.stratum, u, h * 0.5 - 1, -11.5, 1.63, h, 1.51, 0.46)
        pillar('#f4b76b', u, h - 1, -11.5, 1.63, 0.15, 1.51, 0.46)
      }
    }
    // Shallow oasis beyond the rim, edged by half-buried sandstone.
    for (const [x, z] of [
      [-11.25, 5.2],
      [6.5, -11.25],
      [11.46, 1.7],
    ]) {
      const horizontal = z < 0
      pillar('#ebaf66', x, -1.18, z, horizontal ? 7 : 3, 1.95, horizontal ? 3 : 7)
      pillar(p.water, x, -0.235, z, horizontal ? 6.2 : 2.42, 0.2, horizontal ? 2.42 : 6.2)
      for (const side of [-1, 1])
        tree(x + (horizontal ? 2.42 * side : -0.84), z + (horizontal ? -0.78 : 2.42 * side), 1.72)
    }
  }
  if (sky) {
    // A gold inlay around the floating terrace and hanging jade prisms.
    for (const side of [-1, 1]) {
      box('#eabe69', 0, -0.61, side * 11.1, 22.27, 0.108, 0.14)
      box('#eabe69', side * 11.1, -0.61, 0, 0.14, 0.108, 22.27)
      for (let i = -9; i <= 9; i += 3) {
        const y = -1.41 + 0.24 * sin(i)
        box('#edcd8a', i, y * 0.5 - 0.27, side * 11.28, 0.052, -y - 0.41, 0.05)
        stone('#fbce7b', i, y + 0.08, side * 11.28, 0.36, 0.25, 0.36)
        point('#52d7cb', i, y - 0.31, side * 11.28, 0.35, 0.84, 0.35, 0, PI)
      }
    }
    for (const [x, y, z, s] of [
      [-13, -0.3, 4, 1.7],
      [10, 1, -12, 1.7],
      [12.7, -1, 0, 2.2],
      [-7, 2, -11.7, 2],
      [-3, -2.6, 11.1, 2.1],
      [7, -2, 10.8, 1.2],
      [2, -2.8, 7, 3.4],
    ])
      cloud(x, y, z, s)
    for (const [x, y, z] of [
      [-12.8, 2, -3.5],
      [12.15, 1.1, -6],
    ]) {
      point('#7b7fa6', x, y - 1, z, 3.1, 2.4, 3.1, 0.25, PI)
      pillar('#a5cb87', x, y + 0.22, z, 2.66, 0.26, 2.66)
      stone('#ffabb3', x, y + 1.33, z, 1.84, 1.24, 1.75)
      pillar(dock, x, y + 0.74, z, 0.18, 1, 0.18)
      channel('#73cfdb', x, y + 0.353, z + 0.83, 0.56, 0.036, 0.95)
      for (const side of [-1, 1])
        stone('#8b84a8', x + side * 0.39, y + 0.377, z + 0.87, 0.24, 0.23, 0.69, side * 0.19)
      pours.push({
        x,
        y: y + 0.371,
        z: z + 1.3,
        dx: 0,
        dz: 1,
        width: 0.56,
        height: 4.99,
        reach: 0.54,
        mist: true,
      })
      cloud(x, y - 4.47, z + 1, 1.18)
    }
  }
  const shapes = {
    box: () => new T.BoxGeometry(),
    ground: () => new T.BoxGeometry(),
    stone: () => new T.DodecahedronGeometry(0.5),
    pillar: () => new T.CylinderGeometry(0.5, 0.5, 1, 8),
    point: () => new T.ConeGeometry(0.5, 1, 7),
    water: () => new T.BoxGeometry(),
  }
  const mat = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.91 })
  batches.forEach((rows, type) => {
    if (!rows.length) return
    const mesh = new T.InstancedMesh(shapes[type](), mat, rows.length)
    rows.forEach(({ matrix, color, cluster }, i) => {
      cluster?.parts.push([mesh, i, matrix])
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new T.Color(color))
    })
    mesh.receiveShadow = true
    mesh.castShadow = type !== 'ground' && type !== 'water'
    group.add(mesh)
  })
  paperFalls(group, pours)
  addSpray(group, pours, 'storybook')
  return group
}

// Only dispose resources owned by this tree. The landscape shares a material
// across its instanced batches. Building resources belong to the plot library.
function release(tree) {
  if (!tree) return
  tree.removeFromParent()
  tree.userData.disposeMaps?.()
  const objects = new Set()
  tree.traverse((o) => {
    if (o.isInstancedMesh) objects.add(o)
    if (o.geometry) objects.add(o.geometry)
    if (o.material) for (const m of [o.material].flat()) objects.add(m)
  })
  for (const o of objects) o.dispose()
}
function marker(color, opacity) {
  const group = new T.Group()
  const face = new T.Mesh(
    new T.PlaneGeometry(2.85, 2.85),
    new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  )
  face.rotation.x = -PI / 2
  face.position.y = 0.105
  group.add(face)
  const edge = new T.MeshBasicMaterial({
    color,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.94,
  })
  const rim = edge.clone()
  rim.color.set('#12564c')
  const geometry = new T.BoxGeometry(0.62, 0.055, 0.11)
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      for (const vertical of [true, false]) {
        const arm = new T.Mesh(geometry, edge)
        arm.rotation.y = vertical ? PI / 2 : 0
        arm.position.set(sx * (vertical ? 1.39 : 1.14), 0.135, sz * (vertical ? 1.14 : 1.39))
        arm.renderOrder = 6
        const base = arm.clone()
        base.material = rim
        base.scale.set(1.15, 1.25, 2)
        base.renderOrder = 5
        group.add(base, arm)
      }
    }
  group.visible = false
  return group
}

// A soft material-independent contact patch beneath each footprint adds the
// indirect shade missing from a directional shadow, even on overcast sites.
function contactShadows() {
  const n = 128,
    pixels = new Uint8Array(4 * n * n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const ax = Math.abs(x / n - 0.5) * 2,
        az = Math.abs(y / n - 0.5) * 2
      const r = Math.pow(ax ** 6 + az ** 6, 1 / 6)
      const d = T.MathUtils.clamp((1 - r) / 0.51, 0, 1)
      pixels[(x + n * y) * 4 + 3] = Math.round(255 * d * d * (3 - 2 * d))
    }
  const map = new T.DataTexture(pixels, n, n)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.42,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, 49)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  mesh.userData.disposeMaps = () => map.dispose()
  return mesh
}
function stampShadows(mesh, plots, style) {
  mesh.count = 0
  mesh.material.opacity = style === 'tech' ? 0.64 : style === 'real' ? 0.47 : 0.26
  const rotation = new T.Quaternion().setFromAxisAngle(V(1, 0, 0), -PI / 2)
  for (const { model, bounds } of plots.values()) {
    if (!model.visible) continue
    const size = bounds.getSize(V())
    const offset = bounds.getCenter(V())
    offset.y = 0.016
    const dimensions = V(size.x * 1.17 + 0.49, size.z * 1.17 + 0.49, 1)
    mesh.setMatrixAt(mesh.count++, new T.Matrix4().compose(offset, rotation, dimensions))
  }
  mesh.instanceMatrix.needsUpdate = true
}

// In the close view ghost just the foreground neighbours that cross the
// viewing corridor. Keep their plots selectable and restore original finishes
// on orbit, zoom-out or exit.
function obscure(model, fade) {
  if (!!model.userData.faded === fade) return false
  model.userData.faded = fade
  const seen = new Set()
  model.traverse((obj) => {
    if (!obj.isMesh) return
    if (fade) {
      obj.userData.oldShadow = obj.castShadow
      obj.castShadow = false
    } else {
      obj.castShadow = obj.userData.oldShadow
      delete obj.userData.oldShadow
    }
    for (const m of [obj.material].flat()) {
      if (seen.has(m)) continue
      seen.add(m)
      if (fade) {
        m.userData.restore = { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite }
        m.transparent = true
        m.opacity = 0.052
        m.depthWrite = false
      } else {
        Object.assign(m, m.userData.restore)
        delete m.userData.restore
      }
      m.needsUpdate = true
    }
  })
  return true
}

export function createTownScene(canvas, makeModel, onCell) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-18, 18, 14, -14, 0.1, 128)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const sun = new T.DirectionalLight(0xffedca, 2.18)
  sun.castShadow = true
  sun.position.set(-13, 25, 11)
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00026
  sun.shadow.normalBias = 0.019
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 64 })
  sun.shadow.camera.updateProjectionMatrix()
  const ambient = new T.HemisphereLight(0xfffbf5, 0xcae0c3, 1.65)
  const focusMark = marker('#ffdd65', 0.32),
    hoverMark = marker('#fffbec', 0.2)
  const rimLight = new T.DirectionalLight('#ffcf9a', 0)
  rimLight.position.set(10, 8, -18)
  const contact = contactShadows()
  const reflected = groundLight()
  const local = localLights()
  scene.add(reflected.mesh, ...local.lights)
  scene.add(sun, ambient, rimLight, contact, focusMark, hoverMark)
  const plots = new Map()
  const models = plotLibrary(scene, makeModel)
  let linkKey, groupSites, groupKey, groupCells, alleyKey, alleys
  let theme, terrain, links, ghost, look, clearEnvironment, inspecting, phase, ghostSources
  function lightBoard(style, changed) {
    const palette = palettes[theme]
    const tech = style === 'tech',
      detailed = style !== 'storybook'
    if (changed) {
      clearEnvironment?.()
      clearEnvironment = detailed ? setEnvironment(renderer, scene, style) : undefined
    }
    scene.environmentIntensity = tech ? 0.49 : 0.36
    renderer.toneMapping = detailed ? T.ACESFilmicToneMapping : T.NoToneMapping
    renderer.toneMappingExposure = tech ? 0.94 : detailed ? 0.99 : 1
    ambient.color.set(tech ? '#b9d5ff' : detailed ? '#e8f2ff' : '#fffbf5')
    ambient.groundColor.set(tech ? '#826787' : palette.bounce)
    ambient.intensity = tech ? 0.41 : detailed ? 0.72 : 1.65
    sun.position.set(...(tech ? [-19, 19, 11] : detailed ? [-14, 23, 12] : [-13, 25, 11]))
    sun.color.set(tech ? '#ffbd8e' : palette.sun)
    sun.intensity = tech ? 2.36 : detailed ? 3.06 : 2.18
    rimLight.color.set(tech ? '#71caff' : '#ffe6bf')
    rimLight.intensity = tech ? 0.94 : detailed ? 0.27 : 0
    if (phase === 'dusk') {
      scene.environmentIntensity = tech ? 0.32 : 0.29
      sun.position.set(-22, 11.8, -9)
      sun.color.set('#ffa560')
      sun.intensity = detailed ? 3.35 : 2.73
      ambient.color.set('#e5d6ff')
      ambient.groundColor.set('#b68f93')
      ambient.intensity = detailed ? 0.63 : 1.38
      rimLight.color.set('#a5cdff')
      rimLight.position.set(9, 6, 15)
      rimLight.intensity = tech ? 0.88 : 0.57
    } else if (phase === 'night') {
      scene.environmentIntensity = tech ? 0.15 : 0.115
      sun.position.set(-13, 20, 9)
      sun.color.set('#bacdff')
      sun.intensity = detailed ? 0.89 : 0.73
      ambient.color.set('#9cbbff')
      ambient.groundColor.set('#826c89')
      ambient.intensity = detailed ? 0.28 : 0.65
      rimLight.position.set(10, 10, -18)
      rimLight.color.set('#639dff')
      rimLight.intensity = detailed ? 1.18 : 0.8
    } else rimLight.position.set(10, 8, -18)
    lightTerrain(terrain, phase)
  }
  const controls = new OrbitControls(camera, canvas)
  controls.minPolarAngle = 0.08
  controls.maxPolarAngle = 1.31
  controls.minZoom = 0.76
  controls.maxZoom = 8.5
  controls.maxTargetRadius = 14
  controls.screenSpacePanning = false
  controls.zoomToCursor = true
  controls.zoomSpeed = 1.17

  let closePass
  function renderTown(photo = false) {
    if (aimShadow(sun, camera)) renderer.shadowMap.needsUpdate = true
    const close = !!(inspecting || groupSites)
    const base = () => models.render(renderer, camera, phase, close)
    if (photo || close || camera.zoom > 2.6) {
      closePass ??= closeLight(renderer)
      const render = closePass ? () => closePass.render(camera, look, base) : base
      if (photo) return captureBoard(renderer, camera, scene.background, photo, render)
      return render()
    }
    closePass?.shrink()
    base()
  }
  const clock = boardClock()
  let frame = 0,
    disposed = false,
    dirty = false
  function movable() {
    return models.movable() || !!alleys?.userData.pose
  }
  function pose(time) {
    models.pose(time)
    alleys?.userData.pose?.(time)
    terrain?.userData.drift?.(time ?? 0)
    terrain?.userData.spray?.(time ?? 0)
  }
  function playback(on) {
    if (on === null) {
      if (clock.time === null) return
      clock.reset()
      pose(null)
      renderer.shadowMap.needsUpdate = true
    } else clock.play(on && movable())
    draw()
  }
  function resume() {
    if (!clock.playing) return
    clock.play(true)
    if (!document.hidden) draw()
  }
  // The default view, paused mechanisms and background tabs cost no
  // continuous frames. User interactions are independent of the 30 Hz cap.
  function draw() {
    dirty = true
    if (!disposed && !frame) frame = requestAnimationFrame(paint)
  }
  function paint(now) {
    frame = 0
    if (disposed) return
    if (clock.playing && !document.hidden) {
      frame = requestAnimationFrame(paint)
      if (clock.tick(now)) {
        pose(clock.time)
        renderer.shadowMap.needsUpdate = true
        dirty = true
      }
    }
    if (!dirty) return
    dirty = false
    if (inspecting || groupSites) {
      const along = camera.position.clone().sub(controls.target).normalize()
      const flat = Math.hypot(along.x, along.z)
      const blocks = (x, z, h) => {
        if (groupSites?.some((p) => p.x === x && p.z === z)) return false
        if (camera.zoom < (groupSites ? 1.65 : 1.92)) return false
        return (groupSites ?? [inspecting.position]).some((target) => {
          const dx = x - target.x,
            dz = z - target.z
          const depth = (dx * along.x + dz * along.z) / flat
          const side = (dx * along.z - dz * along.x) / flat
          return (
            depth > 0.88 &&
            Math.abs(side) < 2.02 &&
            h > (Math.max(0, depth - 0.91) * along.y) / flat + 0.04
          )
        })
      }
      if (terrain?.userData.sightline?.(blocks)) renderer.shadowMap.needsUpdate = true
      for (const { model, bounds } of plots.values()) {
        const hide = model !== inspecting && blocks(model.position.x, model.position.z, bounds.max.y)
        if (obscure(model, hide)) renderer.shadowMap.needsUpdate = true
      }
    }
    // Keep the connection strokes thin at inspection scale. The anchors
    // stay in metres, only the stroke and terminal diameter compensate.
    const thickness = Math.min(1, 1.55 / camera.zoom)
    links?.userData.fit?.(camera.zoom)
    for (const overlay of [focusMark, hoverMark]) {
      if (!overlay?.visible) continue
      for (const obj of overlay.children) {
        if (!obj.renderOrder) continue
        obj.material.depthTest = camera.zoom > 2.7
        const original = (obj.userData.stroke ??= obj.scale.clone())
        obj.scale.copy(original).multiplyScalar(thickness)
        if (obj.geometry.type !== 'SphereGeometry') obj.scale.x = original.x
      }
    }
    const spot = inspecting?.userData.plot
    const lights = spot
      ? inspecting === ghost
        ? ghostSources
        : plots.get(key(spot.x, spot.z))?.sources
      : null
    reflected.faceCamera(camera)
    local.aim(lights, look === 'tech')
    for (const l of local.lights) l.visible = !!lights?.length
    renderTown()
  }
  function endInspect() {
    if (!inspecting && !groupSites) return
    groupSites = groupKey = groupCells = undefined
    inspecting = undefined
    if (terrain?.userData.sightline?.()) renderer.shadowMap.needsUpdate = true
    for (const { model } of plots.values())
      if (obscure(model, false)) renderer.shadowMap.needsUpdate = true
  }
  function home() {
    endInspect()
    controls.target.set(0, -0.65, 0)
    camera.position.set(21, 36, 35)
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.update()
    draw()
  }
  function frameModels(objects, yaw, pitch, group = false) {
    const direction = V(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))
    camera.position.copy(direction).multiplyScalar(44)
    camera.lookAt(0, 0, 0)
    const bounds = viewBounds(objects, camera.quaternion)
    const rect = canvas.getBoundingClientRect()
    const upper = canvas.parentElement?.querySelector('.top')?.getBoundingClientRect()
    const lower = canvas.parentElement?.querySelector('#action')?.getBoundingClientRect()
    const hud = {
      width: rect.width,
      height: rect.height,
      top: upper ? Math.max(0, upper.bottom - rect.top) : 0,
      bottom: lower ? Math.max(0, rect.bottom - lower.top) : 0,
    }
    const fit = fitView(bounds, camera, hud, controls, group)
    if (!fit) {
      home()
      return
    }
    camera.zoom = fit.zoom
    controls.target.copy(fit.target)
    camera.position.copy(fit.target).addScaledVector(direction, 44)
    camera.updateProjectionMatrix()
    controls.update()
    draw()
  }
  function objectAt({ x, z }) {
    return ghost?.userData.plot.x === x && ghost.userData.plot.z === z
      ? ghost
      : plots.get(key(x, z))?.model
  }
  function inspect(cell) {
    endInspect()
    inspecting = objectAt(cell)
    if (inspecting) frameModels([inspecting], 0.46, 0.53)
    else home()
  }
  // Select a bearing that separates the linked facades horizontally.
  function frameGroup(cells) {
    endInspect()
    groupCells = cells
    groupSites = cells.map((p) => V(centre(p.x), 0, centre(p.z)))
    let yaw = 0.25,
      best = -Infinity
    for (let i = -12; i < 12; i++) {
      const a = (i * PI) / 12
      const offsets = groupSites.map((p) => p.x * cos(a) - p.z * sin(a)).sort((x, y) => x - y)
      let gap = Infinity
      for (let j = 1; j < offsets.length; j++) gap = Math.min(gap, offsets[j] - offsets[j - 1])
      const score = gap + 0.21 * cos(a - 0.33)
      if (score > best) {
        yaw = a
        best = score
      }
    }
    frameModels(cells.map(objectAt).filter(Boolean), yaw, best < 2.6 ? 0.84 : 0.64, true)
  }
  function zoom(factor) {
    camera.zoom = T.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom)
    camera.updateProjectionMatrix()
    controls.update()
    draw()
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    // Leave headroom for the readings above the board and the action bar below.
    const height = Math.max(h < 480 ? 35 : 31.6, ((w < 520 ? 39 : 36.8) * h) / w)
    const width = (height * w) / h
    Object.assign(camera, { top: height / 2, bottom: -height / 2, left: -width / 2, right: width / 2 })
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(3200000 / (w * h))))
    renderer.setSize(w, h, false)
    fitHorizon(scene.background, phase, w, h)
    if (groupCells) {
      const previous = groupKey
      frameGroup(groupCells)
      groupKey = previous
    } else if (inspecting) frameModels([inspecting], 0.46, 0.53)
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  controls.addEventListener('change', draw)
  resize()
  home()

  function place(x, z, building, preview = false) {
    const model = models.acquire(theme, building, preview)
    model.position.set(centre(x), 0, centre(z))
    model.userData.plot = { x, z }
    scene.add(model)
    return model
  }
  function update(
    themeId,
    items,
    focus,
    lines = [],
    style = 'storybook',
    time = 'day',
    sites = [],
    framed = null,
  ) {
    if (disposed) return
    const changed = themeId !== theme
    const styleChanged = look !== style
    const lightChanged = phase !== time
    phase = time
    if (changed || styleChanged) {
      theme = themeId
      look = style
      release(terrain)
      terrain = style === 'storybook' ? landscape(theme) : terrainFor(theme, style)
      scene.add(terrain)
      if (changed) home()
    }
    if (changed || styleChanged || lightChanged) {
      scene.background?.dispose()
      scene.background = horizon(theme, style, time)
      fitHorizon(scene.background, phase, canvas.clientWidth, canvas.clientHeight)
      lightBoard(style, styleChanged)
    }
    const inspectPlot = inspecting?.userData.plot
    const live = new Set()
    for (const { x, z, building } of items) {
      const id = key(x, z)
      live.add(id)
      const signature = JSON.stringify(building)
      let entry = plots.get(id)
      if (changed || styleChanged || entry?.signature !== signature) {
        const model = place(x, z, building)
        models.release(entry?.model)
        entry = { signature, model, bounds: new T.Box3().setFromObject(model) }
        plots.set(id, entry)
      }
      if (lightChanged || !entry.sources)
        entry.sources = illuminateBuilding(entry.model, theme, style, time, id)
      entry.model.visible = !(focus?.preview && focus.x === x && focus.z === z)
    }
    for (const [id, entry] of plots)
      if (!live.has(id)) {
        models.release(entry.model)
        plots.delete(id)
      }
    const sceneryKey = JSON.stringify(sites)
    if (changed || styleChanged || alleyKey !== sceneryKey) {
      release(alleys)
      alleys = alleyModels(theme, style, sites)
      scene.add(alleys)
      alleyKey = sceneryKey
      lightTerrain(alleys, phase)
    } else if (lightChanged) lightTerrain(alleys, phase)
    const nextKey = JSON.stringify(lines)
    if (linkKey !== nextKey) {
      release(links)
      links = routeOverlay(lines)
      scene.add(links)
      linkKey = nextKey
    }
    const previousGhost = ghost
    ghost = null
    hoverMark.visible = false
    focusMark.visible = !!focus
    if (focus) {
      focusMark.position.set(centre(focus.x), 0, centre(focus.z))
      if (focus.preview) {
        ghost = place(focus.x, focus.z, focus.preview, true)
        ghostSources = illuminateBuilding(ghost, theme, style, time, key(focus.x, focus.z))
      }
    }
    models.release(previousGhost)
    if (clock.time !== null) {
      if (!movable()) playback(null)
      else pose(clock.time)
    }
    if (inspectPlot) {
      const entry = plots.get(key(inspectPlot.x, inspectPlot.z))
      const obj = entry?.model.visible
        ? entry.model
        : ghost?.userData.plot.x === inspectPlot.x && ghost.userData.plot.z === inspectPlot.z
          ? ghost
          : null
      if (obj) {
        inspecting = obj
        if (styleChanged) frameModels([inspecting], 0.46, 0.53)
      } else endInspect()
    }
    const targetKey = framed?.map((p) => key(p.x, p.z)).join('-')
    if (framed && (groupKey !== targetKey || styleChanged || changed)) {
      frameGroup(framed)
      groupKey = targetKey
    } else if (!framed && groupSites) endInspect()
    reflected.update(plots)
    stampShadows(contact, plots, style)
    renderer.shadowMap.needsUpdate = true
    draw()
  }

  const ray = new T.Raycaster(),
    plane = new T.Plane(V(0, 1, 0), 0)
  function hit(e) {
    const r = canvas.getBoundingClientRect()
    if (!r.width || !r.height) return
    camera.updateMatrixWorld()
    ray.setFromCamera(
      new T.Vector2((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height),
      camera,
    )
    const candidates = []
    for (const { model, bounds } of plots.values())
      if (
        model.visible &&
        !model.userData.faded &&
        (ray.ray.intersectsBox(bounds) || models.articulated(model))
      )
        candidates.push(model)
    if (ghost) candidates.push(ghost)
    let obj = ray.intersectObjects(candidates, true)[0]?.object
    while (obj) {
      if (obj.userData.plot) return obj.userData.plot
      obj = obj.parent
    }
    const point = ray.ray.intersectPlane(plane, V())
    if (point && Math.abs(point.x) < 10.5 && Math.abs(point.z) < 10.5)
      return { x: Math.round(point.x / unit) + 3, z: Math.round(point.z / unit) + 3 }
  }
  let start = null
  const abort = new AbortController()
  document.addEventListener('visibilitychange', resume, { signal: abort.signal })
  const listen = (type, func) => canvas.addEventListener(type, func, { signal: abort.signal })
  function clearHover() {
    hoverMark.visible = false
    canvas.style.cursor = start ? 'grabbing' : 'grab'
    draw()
  }
  listen('pointerdown', (e) => {
    start = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
    clearHover()
  })
  listen('pointercancel', () => {
    start = null
    clearHover()
  })
  listen('pointerleave', clearHover)
  listen('pointermove', (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) start = null
    if (e.buttons || e.pointerType === 'touch') return
    const p = hit(e)
    if (
      hoverMark.visible === !!p &&
      (!p || (hoverMark.position.x === centre(p.x) && hoverMark.position.z === centre(p.z)))
    )
      return
    hoverMark.visible = !!p
    if (p) hoverMark.position.set(centre(p.x), 0, centre(p.z))
    canvas.style.cursor = p ? 'pointer' : 'grab'
    draw()
  })
  listen('pointerup', (e) => {
    const tap = start?.id === e.pointerId && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 6
    start = null
    clearHover()
    if (!tap) return
    const p = hit(e)
    if (p) onCell(p.x, p.z)
  })
  // Use the current camera and lighting. Do not capture the DOM or
  // include plot markers, interaction hints, or highlighted paths.
  function photograph(ultra = false) {
    const size = renderer.getSize(new T.Vector2())
    const longest = Math.max(size.x, size.y)
    if (!longest || disposed) throw Error('请在可见的沙盘中取景。')
    const hidden = [hoverMark, focusMark, links].filter((o) => o?.visible)
    for (const { model } of plots.values()) if (model.visible && model.userData.faded) hidden.push(model)
    try {
      for (const obj of hidden) obj.visible = false
      const photo = renderTown(ultra ? 3840 : 2560)
      return new Promise((resolve, reject) =>
        photo.toBlob((blob) => {
          if (blob) resolve(blob)
          else reject(Error('浏览器无法编码此画面。'))
        }, 'image/png'),
      )
    } finally {
      for (const obj of hidden) obj.visible = true
      draw()
    }
  }
  function dispose() {
    disposed = true
    if (frame) cancelAnimationFrame(frame)
    observer.disconnect()
    abort.abort()
    controls.removeEventListener('change', draw)
    controls.dispose()
    scene.background?.dispose()
    clearEnvironment?.()
    release(terrain)
    release(contact)
    release(reflected.mesh)
    sun.shadow.dispose()
    closePass?.dispose()
    models.dispose()
    release(scene)
    plots.clear()
    renderer.dispose()
  }
  return { update, home, zoom, inspect, photograph, playback, movable, dispose }
}
