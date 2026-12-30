import * as T from 'three'
import { generator } from './pass-plan.js'
import { mapSurface, surface } from './town-surfaces.js'

// The same prototype is shared by hundreds of buildings, trees and sails.
// Each material pass costs one draw call, independent of the number of sites.
export function instances(parent) {
  const entries = new Map()
  const pose = new T.Object3D(),
    color = new T.Color()
  return {
    put(prototype, x, y, z, turn = 0, w = 1, h = w, d = w, tint = 0xffffff, tilt = 0, roll = 0) {
      if (!entries.has(prototype)) entries.set(prototype, [])
      pose.position.set(x, y, z)
      pose.scale.set(w, h, d)
      pose.rotation.set(tilt, turn, roll, 'YXZ')
      pose.updateMatrix()
      entries.get(prototype).push([pose.matrix.clone(), color.set(tint).clone()])
    },
    bake() {
      const tmp = new T.Matrix4()
      for (const [source, items] of entries) {
        source.updateMatrixWorld()
        source.traverse((o) => {
          if (!o.isMesh) return
          const mesh = new T.InstancedMesh(o.geometry, o.material, items.length)
          mesh.name = o.name
          mesh.receiveShadow = true
          mesh.castShadow = o.userData.noShadow !== true
          for (const [i, [matrix, tint]] of items.entries()) {
            mesh.setMatrixAt(i, tmp.multiplyMatrices(matrix, o.matrixWorld))
            mesh.setColorAt(i, tint)
          }
          parent.add(mesh)
        })
      }
      entries.clear()
    },
  }
}

const boxGeo = new T.BoxGeometry().toNonIndexed().attributes.position
const leafGeo = new T.IcosahedronGeometry(0.5).attributes.position
const v = new T.Vector3(),
  q = new T.Quaternion(),
  yAxis = new T.Vector3(0, 1, 0)
export function kit(separate = false, finishes = null) {
  let current = 'base'
  const section = (name) => {
    current = name
  }
  const layers = new Map()
  const paint = new T.Color()
  function draw(c, layer = 'main') {
    if (!layers.has(layer)) layers.set(layer, { position: [], color: [] })
    const batch = layers.get(layer)
    const { position, color } = batch
    if (separate) {
      const spans = (batch.spans ??= [])
      if (spans.at(-1)?.name !== current) spans.push({ name: current, start: position.length / 3 })
    }
    paint.set(c)
    return (x, y, z) => {
      position.push(x, y, z)
      color.push(paint.r, paint.g, paint.b)
    }
  }
  function shape(geo, c, x, y, z, w, h, d, rotation, layer) {
    const add = draw(c, layer)
    for (let i = 0; i < geo.count; i++) {
      v.fromBufferAttribute(geo, i)
      v.set(v.x * w, v.y * h, v.z * d)
      if (rotation) v.applyQuaternion(rotation)
      add(v.x + x, v.y + y, v.z + z)
    }
  }
  function box(c, x, y, z, w, h, d, angle = 0, layer) {
    shape(boxGeo, c, x, y, z, w, h, d, angle ? q.setFromAxisAngle(yAxis, angle) : null, layer)
  }
  function leaf(c, x, y, z, w, h = w, d = w, layer) {
    shape(leafGeo, c, x, y, z, w, h, d, null, layer)
  }
  function rod(c, a, b, width, depth = width, layer) {
    v.fromArray(b).sub(new T.Vector3(...a))
    const length = v.length()
    q.setFromUnitVectors(yAxis, v.normalize())
    shape(
      boxGeo,
      c,
      (a[0] + b[0]) * 0.5,
      (a[1] + b[1]) * 0.5,
      (a[2] + b[2]) * 0.5,
      width,
      length,
      depth,
      q,
      layer,
    )
  }
  function quad(c, a, b, d, e, layer) {
    const vertex = draw(c, layer)
    for (const p of [a, b, d, d, e, a]) vertex(...p)
  }
  function end(name) {
    const group = new T.Group()
    group.name = name
    for (const [layer, { position, color, spans }] of layers) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
      geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
      geo.computeVertexNormals()
      if (spans) geo.userData.spans = spans
      const finish = finishes?.[layer]
      const material = finish
        ? surface(finish)
        : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
      if (finish) {
        mapSurface(geo, finish)
        // Keep double-sided eaves separate from the closed, single-sided landmark batches.
        material.name = name + ' / ' + finish
      }
      material.side = T.DoubleSide
      const mesh = new T.Mesh(geo, material)
      mesh.name = layer === 'main' ? name : layer
      group.add(mesh)
    }
    return group
  }
  return { box, leaf, rod, quad, end, section }
}

const { sin, cos, PI } = Math
const tile = [0x344c50, 0x3b535e, 0x445358, 0x3d5856, 0x495158, 0x32464b]
const sides = [-1, 1]
// One sloping leaf per face. Concave roof pitch, kicked corners, pan and
// cover tiles, and the timber soffit all move together if the truss lets go.
function tiledSlope({ rod, quad, box }, side, w, d, top, variant) {
  const tone = new T.Color(tile[variant])
  const rows = 5
  const n = w > 1.1 ? 38 : 34
  function at(col, row, offset = 0) {
    const t = row / rows
    const u = (col * 2) / n - 1
    const up = u ** 6 * (1 - t) ** 2 * (0.082 + (variant % 3) * 0.024)
    return [
      side * u * (w + 0.215 - t * 0.058),
      top + 0.58 * (0.47 * t + 0.53 * t * t) + up + offset,
      side * d * 1.32 * (1 - t),
    ]
  }
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < n; k++) {
      const a = k % 2 ? 0 : 0.031
      const b = 0.031 - a
      const wear = ((k >> 1) * 5 + j * 31 + side + variant + 1) % 9
      quad(
        tone.clone().multiplyScalar(0.77 + wear * 0.072),
        at(k, j, a),
        at(k + 1, j, b),
        at(k + 1, j + 1, b),
        at(k, j + 1, a),
        'tile',
      )
      if (!j) {
        quad(0x28393c, at(k, 0, -0.046), at(k + 1, 0, -0.046), at(k + 1, 0, b), at(k, 0, a), 'tile')
        if (!(k % 2)) {
          const [x, y, z] = at(k, 0)
          box(0x6e807e, x, y - 0.012, z, 0.057, 0.048, 0.079, 0, 'tile')
        }
      }
    }
    for (const [a, b] of [
      [0, 5],
      [5, n - 5],
      [n - 5, n],
    ]) {
      quad(0x563326, at(b, j, -0.05), at(a, j, -0.05), at(a, j + 1, -0.05), at(b, j + 1, -0.05))
      if (!j) rod(0x783c22, at(a, 0, -0.055), at(b, 0, -0.055), 0.056)
    }
    for (const col of [0, n]) rod(0x3a5054, at(col, j), at(col, j + 1), 0.085, 0.085, 'tile')
  }
  for (let j = 3; j < n; j += 4) rod(0x854631, at(j, 0, -0.066), at(j, 1, -0.062), 0.039)
}

// Fire walls extend above the tile ridges in steps. Cap stones and end
// finials belong to the gable, so the walls can stand after a roof slides off.
function fireWall({ box, rod }, side, w, d, top, variant) {
  const x = side * (w - 0.012)
  const tiers = variant % 2 ? 3 : 2
  const lift = [0, 0.038, 0.094, 0.025, 0.045, 0.107][variant]
  let y = top - 0.045
  for (let j = 0; j < tiers; j++) {
    const z = d * (1.045 - (0.71 * j) / (tiers - 1))
    const cap = top + 0.372 + lift + (0.314 * j) / (tiers - 1)
    box(0xece6d7, x, (y + cap) / 2, 0, 0.143, cap - y, 2 * z, 0, 'plaster')
    box(0xb7aa94, x, cap - 0.035, 0, 0.165, 0.044, 2 * z + 0.029, 0, 'plaster')
    box(0x2a4149, x, cap, 0, 0.185, 0.045, 2 * z + 0.06, 0, 'tile')
    box(0x506466, x, cap + 0.034, 0, 0.201, 0.029, 2 * z + 0.095, 0, 'tile')
    for (const s of sides) {
      rod(0x40575a, [x, cap, s * z], [x, cap + 0.078, s * (z + 0.072)], 0.069, 0.069, 'tile')
      if (j === tiers - 1)
        box(0x7b847c, x, cap + 0.102, s * (z + 0.071), 0.077, 0.045, 0.082, 0, 'tile')
    }
    y = cap + 0.038
  }
  const face = x + side * 0.082
  box(0x605c50, face, top + 0.228, 0, 0.042, 0.168, 0.296)
  for (let j = -2; j <= 2; j++)
    box(0xb6a583, face + side * 0.027, top + 0.228, j * 0.059, 0.024, 0.172, 0.022)
}

function streetSign({ box, quad, rod }, w, d, i) {
  const x = -w + 0.044,
    z = d + 0.75
  box(0x61391e, x, 1.73, z - 0.28, 0.048, 0.058, 0.97)
  rod(0x75482c, [x, 1.47, d + 0.055], [x, 1.73, z - 0.31], 0.044)
  for (const s of sides) box(0xc39e54, x, 1.66, z + s * 0.115, 0.021, 0.097, 0.024)
  const color = i === 1 ? 0x912719 : 0x295d62
  box(0x582c22, x, 1.227, z, 0.074, 0.783, 0.347)
  box(0xe6b769, x, 1.227, z, 0.08, 0.73, 0.3)
  box(color, x, 1.227, z, 0.087, 0.698, 0.277)
  // Hand-drawn centre lines for 茶楼 / 布庄 on the two faces.
  const chars =
    i === 1
      ? [
          ['01 91', '30 32', '60 62', '43 25 05', '43 75 95', '16 86', '45 49', '37 19', '67 89'],
          [
            '02 32',
            '10 19',
            '12 05',
            '12 35',
            '41 53',
            '91 73',
            '60 65',
            '43 93',
            '63 45',
            '63 95',
            '46 96',
            '65 58 99',
            '87 79 49',
          ],
        ]
      : [
          ['02 92', '40 36 09', '25 85 89 79', '25 29', '54 59'],
          ['50 61', '92 22 26 09', '45 85', '63 68', '38 98'],
        ]
  for (const face of sides) {
    const u = x + face * 0.045
    const point = (p, row) => [
      1.38 - 0.308 * row + (4.5 - +p[1]) * 0.024,
      z + face * (4.5 - +p[0]) * 0.024,
    ]
    for (const [row, glyph] of chars.entries())
      for (const line of glyph) {
        const p = line.split(' ')
        for (let j = 1; j < p.length; j++) {
          const [a, b] = point(p[j - 1], row)
          const [c, e] = point(p[j], row)
          const k = 0.009 / Math.hypot(c - a, e - b),
            da = k * (c - a),
            db = k * (e - b)
          quad(
            0xffdf8c,
            [u, a - da + db, b - db - da],
            [u, c + da + db, e + db - da],
            [u, c + da - db, e + db + da],
            [u, a - da - db, b - db + da],
          )
        }
      }
  }
  box(0xc59353, x, 0.82, z, 0.102, 0.05, 0.135)
  for (const n of [-1, 0, 1]) box(0xbb3b1c, x, 0.75, z + n * 0.03, 0.021, 0.12, 0.021)
}

// A different street frontage for each trade. Posts and cloth stay with
// their own awning, while shutters and window grilles travel as single leaves.
function shadeCloth({ box, rod, quad }, d, i) {
  const tint = [0xb44227, 0x2c7469, 0xb4813a][i / 2]
  const at = (j, t) => {
    const x = j * 0.16 - 0.8
    return [x, 1.05 - 0.18 * t - 0.052 * sin(t * PI) + 0.022 * t * (j % 2), d + 0.08 + t * 0.5]
  }
  for (let j = 0; j < 10; j++) {
    const c = j === 1 || j === 8 ? 0xe9ce88 : tint
    for (const t of [0, 0.5])
      quad(c, at(j, t), at(j + 1, t), at(j + 1, t + 0.5), at(j, t + 0.5), 'fabric')
    const low = (n) => [n * 0.16 - 0.8, 0.761 - (n % 2) * 0.04, d + 0.58]
    quad(c, at(j, 1), at(j + 1, 1), low(j + 1), low(j), 'fabric')
    const hem = (n) => [low(n)[0], low(n)[1] - 0.017, d + 0.58]
    quad(0xffda8e, low(j), low(j + 1), hem(j + 1), hem(j), 'fabric')
  }
  for (const side of sides) {
    const x = 0.78 * side
    box(0x653929, x, 0.448, d + 0.55, 0.048, 0.896, 0.05)
    box(0x8f9189, x, 0.018, d + 0.55, 0.104, 0.25, 0.107, 0, 'plaster')
    rod(0x734532, [x, 0.63, d + 0.55], [x, 0.898, d + 0.27], 0.037)
    box(0xaa773e, x, 0.714, d + 0.55, 0.065, 0.056, 0.066)
  }
}

function balcony({ box, leaf, rod, quad }, d, i) {
  const wood = 0x683622
  const rail = 0xa45134
  const z = d + 0.37
  box(wood, 0, 1.06, d + 0.15, 2.39, 0.11, 0.53)
  box(rail, 0, 1.4, z, 2.4, 0.067, 0.08)
  box(0xd79a53, 0, 1.37, z, 2.39, 0.022, 0.09)
  for (let n = -5; n <= 5; n++) {
    const x = n * 0.224
    box(wood, x, 1.24, z, 0.044, 0.34, 0.056)
    if (n % 2) {
      box(rail, x, 1.43, z, 0.083, 0.088, 0.081)
      box(0xc49c62, x, 1.48, z, 0.093, 0.041, 0.097)
    } else {
      for (const s of sides) rod(rail, [x, 1.134, z], [x + s * 0.205, 1.36, z], 0.031)
    }
  }
  for (const s of sides) {
    box(rail, s * 1.12, 1.4, d + 0.189, 0.063, 0.067, 0.378)
    rod(wood, [s * 1.06, 0.771, d], [s * 1.06, 1.028, z], 0.062)
  }
  if (i === 5 || i === 2) {
    // Dyed lengths drying over the rail, and a pot of trailing leaves.
    for (let j = 0; j < 2; j++) {
      const x = j * 0.26 + 0.136
      const colour = j === 0 ? 0x386783 : i === 5 ? 0xe5c18d : 0x9b4d39
      box(colour, x, 1.443, z, 0.209, 0.021, 0.127, 0, 'fabric')
      for (let k = 0; k < 4; k++) {
        const p = (n, v) => [
          x - 0.104 + 0.052 * n,
          1.444 - (0.32 - j * 0.1) * v,
          z + 0.058 + 0.032 * (n % 2) * v,
        ]
        for (const [a, b, c] of [
          [0, 0.8, colour],
          [0.8, 0.87, 0xf5e0b0],
          [0.87, 1, colour],
        ])
          quad(c, p(k, a), p(k + 1, a), p(k + 1, b), p(k, b), 'fabric')
      }
    }
    box(0x925332, -0.65, 1.449, z, 0.406, 0.104, 0.13)
    for (let j = 0; j < 5; j++) {
      leaf(j % 2 ? 0x84944b : 0x4c7139, -0.825 + j * 0.083, 1.52, z, 0.142, 0.096, 0.154)
      if (j % 2) leaf(0xe6a38e, -0.825 + j * 0.083, 1.562, z, 0.075)
    }
  }
}

export function lane(i, separate = false) {
  const c = kit(separate, { main: 'wood', tile: 'tile', plaster: 'plaster', fabric: 'fabric' })
  const { box, leaf, rod, end, section } = c
  const wood = 0x683622,
    dark = 0x382826,
    wall = 0xeee8d7
  const floor = i % 3 === 0 ? 1 : 2,
    top = floor * 0.92 + 0.14,
    w = 1.05 + (i % 2) * 0.1,
    d = 0.88 + (i % 3) * 0.046
  box(0x939891, 0, 0.075, 0, 2 * w, 0.15, 2 * d, 0, 'plaster')
  if (!separate)
    box(wall, 0, (top + 0.14) / 2, 0, w * 2 - 0.11, top - 0.14, d * 2 - 0.1, 0, 'plaster')
  for (let level = 0; level < floor; level++) {
    const y = 0.15 + level * 0.92
    section('deck' + level)
    box(wood, 0, y + 0.85, 0, w * 2 + 0.03, 0.13, d * 2 + 0.05)
    for (const side of sides) {
      section('deck' + level)
      box(dark, side * w, y + 0.819, 0, 0.111, 0.111, d * 2 + 0.093)
      box(dark, 0, y + 0.808, side * (d + 0.033), 2 * w, 0.066, 0.113)
      for (const s of sides) {
        const x = s * (w - 0.041)
        box(0x834029, x, y + 0.782, side * d, 0.213, 0.069, 0.212)
        box(0xbf874b, x, y + 0.743, side * d, 0.134, 0.041, 0.137)
      }
      // Replace the solid core only during a flood: real jambs, sills and
      // separate shutters leave openings when the current shears them off.
      if (separate) {
        section('post' + level + ':' + side)
        const sx = (w - 0.11) * side
        box(wall, sx, y + 0.1, 0, 0.11, 0.2, 2 * d - 0.1, 0, 'plaster')
        box(wall, sx, y + 0.8, 0, 0.11, 0.17, 2 * d - 0.1, 0, 'plaster')
        box(wall, sx, y + 0.45, (-d - 0.05) / 2, 0.11, 0.55, d - 0.05, 0, 'plaster')
        box(wall, sx, y + 0.45, (d + 0.47) / 2, 0.11, 0.55, d - 0.47, 0, 'plaster')
        const sz = (d - 0.1) * side
        section('wall' + level + ':' + side)
        box(wall, 0, y + 0.8, sz, w * 2 - 0.11, 0.04, 0.1, 0, 'plaster')
        for (const s of sides) {
          box(wall, s * 0.33, y + 0.41, sz, 0.104, 0.82, 0.1, 0, 'plaster')
          const edge = w - 0.055 - 0.94
          box(wall, s * (0.94 + edge / 2), y + 0.41, sz, edge, 0.82, 0.1, 0, 'plaster')
        }
      }
      for (const j of [-1, 0, 1]) {
        const x = j * 0.66,
          door = !level && !j
        section((door ? 'door' : 'window') + level + ':' + side + ':' + j)
        box(dark, x, y + 0.41, d * side, 0.56, 0.75, 0.084)
        if (door) {
          box(i % 2 ? 0x9c4930 : 0x336062, x, y + 0.39, d * side + 0.06 * side, 0.43, 0.74, 0.06)
          box(dark, x, y + 0.38, d * side + 0.097 * side, 0.024, 0.73, 0.029)
          for (const s of sides) {
            box(0x4a3225, s * 0.069, y + 0.403, side * (d + 0.094), 0.076, 0.089, 0.024)
            leaf(0xd8a54b, s * 0.069, y + 0.414, side * (d + 0.123), 0.049)
            box(0x912717, s * 0.251, y + 0.425, side * (d + 0.049), 0.05, 0.53, 0.025)
            for (const height of [0.19, 0.637])
              box(0xb97c44, s * 0.188, y + height, side * (d + 0.092), 0.093, 0.039, 0.014)
          }
        } else {
          const colour = [0xe2ae69, 0xc98d51, 0xe0b579][(i + j + level + 4 + side) % 3]
          box(colour, x, y + 0.46, d * side + 0.047 * side, 0.46, 0.48, 0.03, 0, 'window')
          if (level && !j) {
            for (const dir of sides)
              for (const s of sides)
                rod(
                  0x8d4e27,
                  [x, y + 0.453 + dir * 0.15, (d + 0.088) * side],
                  [x + s * 0.115, y + 0.453, (d + 0.088) * side],
                  0.019,
                )
          }
          for (const off of [-0.112, 0, 0.112])
            box(wood, x + off, y + 0.46, d * side + 0.072 * side, 0.028, 0.5, 0.028)
          for (const height of [0.296, 0.604])
            box(wood, x, y + height, side * (d + 0.076), 0.5, 0.028, 0.028)
          box(0x8c5030, x, y + 0.172, side * (d + 0.049), 0.568, 0.052, 0.12)
          box(wood, x, y + 0.102, side * (d + 0.051), 0.424, 0.079, 0.034)
        }
      }
      section('post' + level + ':' + side)
      for (const n of [-1, 1])
        box(wood, side * (w - 0.03), y + 0.43, n * (d - 0.035), 0.096, 0.86, 0.105)
      // Recess the jamb into the side-wall opening, even when the core is hollow.
      box(wood, side * (w - 0.045), y + 0.45, 0.21, 0.146, 0.556, 0.555)
      box(0xab8965, side * (w + 0.033), y + 0.45, 0.21, 0.025, 0.44, 0.37, 0, 'window')
      const face = side * (w + 0.053)
      for (const t of sides) {
        box(wood, face, y + 0.45, 0.21 + 0.101 * t, 0.028, 0.46, 0.026)
        box(wood, face, y + 0.45 + t * 0.14, 0.21, 0.031, 0.027, 0.414)
        for (const u of sides)
          rod(
            0x885333,
            [face, y + 0.45 + 0.14 * t, 0.21],
            [face, y + 0.45, 0.21 + 0.102 * u],
            0.018,
          )
      }
      box(0x674238, face, y + 0.167, 0.21, 0.119, 0.071, 0.61)
      for (const t of sides) {
        const corner = side * (w + 0.002)
        box(
          level ? 0x8b4a2e : 0x929588,
          corner,
          y + 0.052,
          t * (d - 0.054),
          0.148,
          0.104,
          0.147,
          0,
          level ? 'main' : 'plaster',
        )
        rod(
          0x74391f,
          [corner, y + 0.531, t * (d - 0.044)],
          [corner, y + 0.79, t * (d - 0.285)],
          0.043,
        )
      }
    }
  }
  if (floor === 2) {
    section('balcony')
    balcony(c, d, i)
  }
  for (const side of sides) {
    section('gable:' + side)
    fireWall(c, side, w, d, top, i)
    section('roof:' + side)
    tiledSlope(c, side, w, d, top, i)
    section('lantern:' + side)
    const x = side * 0.895,
      z = d + 0.203
    box(0x673126, x, 0.98, d + 0.105, 0.047, 0.048, 0.263)
    leaf(0xe44422, x, 0.827, z, 0.193, 0.241, 0.193, 'window')
    for (const t of sides) box(0xd9a34e, x, 0.827 + t * 0.099, z, 0.093, 0.034, 0.089)
    box(0xab3423, x, 0.79, z, 0.037, 0.406, 0.037)
    for (const s of sides)
      rod(0x99321f, [x + s * 0.028, 0.724, z], [x + s * 0.028, 0.601, z + 0.006], 0.012)
  }
  section('ridge')
  box(0x304448, 0, top + 0.617, 0, w * 2 + 0.397, 0.114, 0.14, 0, 'tile')
  box(0x627675, 0, top + 0.674, 0, w * 2 + 0.424, 0.037, 0.167, 0, 'tile')
  for (const s of sides) {
    const corner = [s * (w + 0.277), top + 0.751, 0]
    rod(0x405357, [s * (w + 0.134), top + 0.638, 0], corner, 0.084, 0.084, 'tile')
    rod(0x627775, corner, [s * (w + 0.241), top + 0.835, 0], 0.059, 0.059, 'tile')
  }
  if (i % 2 === 0) {
    section('awning')
    shadeCloth(c, d, i)
  }
  if (i === 1 || i === 4) {
    section('sign')
    streetSign(c, w, d, i)
  }
  return end('水巷里宅')
}

// Limit the smaller flowering branch tips to trees on the two gate
// approaches. The other thousand trees keep the inexpensive hill mesh.
function branchTips(leaf, quad, palette, blossom, random, x, y, z) {
  const base = random() * 2 * PI
  for (let k = 0; k < 7; k++) {
    const a = base + k * 2.4
    const radius = 0.215 + 0.135 * random()
    const dx = cos(a),
      dz = sin(a)
    const u = x + radius * dx,
      w = z + radius * dz
    const h = y - 0.14 + 0.33 * random()
    const shade = new T.Color(palette[k % 3 === 0 ? 1 : 2]).multiplyScalar(0.56 + 0.65 * random())
    leaf(shade, u, h, w, 0.281, 0.201, 0.26)
    for (let j = 0; j < 4; j++) {
      const t = a + j * 1.558
      const xx = cos(t),
        zz = sin(t)
      const length = (blossom ? 0.102 : 0.143) + 0.099 * random()
      const width = blossom ? 0.071 : 0.047
      const b = h + 0.074 + random() * 0.057
      const colour = palette[(j + k) % 3 ? 2 : 1]
      quad(
        colour,
        [u, h, w],
        [u + xx * 0.108 + zz * width, b, w + zz * 0.108 - xx * width],
        [u + xx * length, b - 0.012, w + zz * length],
        [u + xx * 0.113 - zz * width, b - 0.034, w + zz * 0.113 + xx * width],
      )
    }
  }
}

export function thicket(i, near = false) {
  const tips = generator(1471 + i)
  const { leaf, rod, quad, end } = kit(),
    r = generator(7121 + 2041 * i)
  const color = [
    [0x3e6344, 0x60824a, 0x91a750],
    [0x496646, 0x779247, 0xa1b75a],
    [0x344e39, 0x476c51, 0x638459],
    [0xc57471, 0xf4a699, 0xffd4bb],
    [0x686c39, 0xb29a3c, 0xe2c060],
    [0x3a674b, 0x588950, 0x95b65e],
  ][i]
  rod(0x563c2a, [0, -0.1, 0], [0.01, 1.49, 0.05], 0.143)
  const willow = i === 5
  for (let j = 0; j < 7; j++) {
    const angle = j * 2.39,
      rad = j === 6 ? 0 : 0.36 + r() * 0.41
    const x = rad * cos(angle),
      z = rad * sin(angle),
      y = 1.25 + j * 0.119 + r() * 0.18
    rod(0x584838, [0, 0.59 + j * 0.07, 0], [x, y, z], 0.062)
    leaf(color[0], x, y - 0.15, z, 0.89, 0.64, 0.87)
    for (let k = 0; k < 3; k++) {
      const u = x + r() * 0.47 - 0.24,
        v = z + r() * 0.47 - 0.24
      const radius = 0.69 + r() * 0.33
      if (near) {
        leaf(color[1], u, y + 0.1 * k, v, radius * 0.85, 0.51, 0.613)
        branchTips(leaf, quad, color, i === 3, tips, u, y + 0.1 * k, v)
      } else leaf(color[k === 2 && j >= 2 ? 2 : 1], u, y + 0.1 * k, v, radius, 0.68, 0.78)
      if (i === 3 || willow)
        for (let t = 0; t < 5; t++) {
          const a = t * 1.233 + k * 1.558 + j * 2.612
          leaf(
            color[(j + t + k) % 3],
            u + 0.34 * cos(a),
            y + k * 0.08 + 0.18 * sin(a * 3),
            v + 0.34 * sin(a),
            0.182,
            0.207,
            0.203,
          )
        }
      if (willow && j < 6) {
        const dx = x * 0.39 + r() * 0.2,
          dz = z * 0.39 + r() * 0.2
        rod(color[(k % 2) + 1], [u, y + 0.15, v], [u + dx, y - 0.33, v + dz], 0.048)
        for (let t = 0; t < 4; t++) {
          const sway = 0.085 * (t - 1.5)
          const h = 0.71 + r() * 0.65
          const a = [u + dx, y - 0.22, v + dz],
            b = [u + dx + sway, y - 0.19 - h, v + dz + 0.7 * sway]
          rod(color[1 + ((k + t) % 2)], a, b, 0.021)
          for (let j = 0; j < 4; j++) {
            const f = (j + 0.42) * 0.25
            leaf(
              color[1 + ((k + j + t) % 2)],
              a[0] + sway * f + 0.041 * (j % 2 ? 1 : -1),
              a[1] - f * h,
              a[2] + 0.7 * sway * f,
              0.114 - 0.015 * j,
              0.347,
              0.11,
            )
          }
        }
      }
    }
  }
  return end(willow ? '垂柳' : '林木')
}

export function ship(kind) {
  const { box, leaf, quad, rod, end } = kit()
  const hull = 0x552c20,
    wood = 0x9a582d
  const sail = [0xae3b21, 0xf2dfae, 0xb5582b][kind]
  for (let j = -5; j <= 5; j++) {
    const a = Math.abs(j) / 5,
      beam = 1.16 - 0.71 * a ** 2
    box(hull, 0, 0.12 + 0.24 * a ** 3, j * 0.37, beam, 0.38, 0.38)
    box(wood, 0, 0.313 + 0.24 * a ** 3, j * 0.37, beam + 0.064, 0.053, 0.384)
    for (const s of sides)
      box(hull, s * beam * 0.48, 0.407 + 0.24 * a ** 3, j * 0.37, 0.064, 0.158, 0.38)
  }
  if (kind !== 3) {
    for (const s of [-1, 1]) {
      const scale = s === 1 ? 0.72 : 1,
        z = s * 0.81
      box(hull, 0, 0.45 + 1.79 * scale, z, 0.059, 3.68 * scale, 0.068)
      const pos = (j, k) => [
        0.089 + (0.37 - 0.042 * j) * cos(k * PI * 0.5),
        0.78 + scale * j * 0.48 + 0.08 * k,
        z + scale * k * (0.95 - 0.055 * j) + 0.045 * j,
      ]
      for (let j = 0; j < 6; j++) {
        for (const k of [-1, -0.5, 0, 0.5]) {
          quad(sail, pos(j, k), pos(j + 1, k), pos(j + 1, k + 0.5), pos(j, k + 0.5))
          const a = pos(j, k),
            b = pos(j, k + 0.5)
          rod(0x5a331e, a, b, 0.041)
          rod(0xd39762, [a[0] - 0.017, a[1], a[2]], [b[0] - 0.017, b[1], b[2]], 0.023)
          if (k === -1) rod(0xb28b59, a, pos(j + 1, k), 0.035)
          if (k === 0.5) rod(0xb28b59, b, pos(j + 1, 1), 0.035)
        }
      }
      rod(hull, pos(6, -1), pos(6, 1), 0.038)
      for (const t of sides)
        rod(0x754c2f, [0, 0.4 + 3.13 * scale, z], [t * 0.41, 0.46, -s * 1.38], 0.019)
      quad(
        0xcf311b,
        [0, 4 * scale + 0.11, z],
        [0, 4 * scale + 0.33, z],
        [0, 4 * scale + 0.22, z - 0.77],
        [0, 4 * scale + 0.14, z - 0.68],
      )
    }
    box(wood, 0, 0.57, -1.39, 0.69, 0.47, 0.72)
    box(hull, 0, 0.86, -1.38, 0.88, 0.11, 0.89)
  } else {
    for (let j = -3; j <= 3; j++) {
      const a = j * 0.42,
        b = a + 0.45
      const p = (u, z) => [0.53 * sin(u), 0.44 + 0.59 * cos(u), z]
      quad(0x364047, p(a, -1.16), p(a, 0.72), p(b, 0.72), p(b, -1.16))
      for (const z of [-1.16, -0.25, 0.72]) rod(wood, p(a, z), p(b, z), 0.042)
    }
    rod(wood, [0, 0.34, 1], [0.41, 1.16, 1.33], 0.044)
    leaf(0xe75321, 0.41, 1.06, 1.33, 0.18, 0.26, 0.18, 'window')
  }
  return end(kind === 3 ? '乌篷' : '海舶')
}

export function villager(i) {
  const { box, leaf, rod, end } = kit()
  const jacket = [0xba4321, 0x276569, 0x416292, 0xd49038, 0x78373a, 0x677849][i % 6]
  const skin = 0xc99163,
    ink = 0x312627
  for (const s of sides) {
    rod(ink, [0.039 * s, 0.139, 0], [0.045 * s, 0.026, 0.043 * s], 0.051)
    box(0x241e19, s * 0.044, 0.019, 0.043 * s + 0.018, 0.054, 0.045, 0.085)
    rod(jacket, [s * 0.073, 0.321, 0], [s * 0.092, 0.2, s * -0.034], 0.059)
    leaf(skin, s * 0.096, 0.19, s * -0.037, 0.043, 0.057, 0.047)
  }
  box(jacket, 0, 0.25, 0, 0.141, 0.22, 0.099)
  box(0x58392b, 0, 0.253, 0, 0.149, 0.036, 0.111)
  box(jacket, 0, 0.157, 0, 0.162, 0.084, 0.127)
  rod(0xffe3b3, [-0.047, 0.348, 0.051], [0.032, 0.272, 0.051], 0.017)
  leaf(skin, 0, 0.415, 0.012, 0.133, 0.148, 0.126)
  leaf(ink, 0, 0.449, -0.013, 0.15, 0.112, 0.147)
  if (i % 3 === 0) {
    leaf(0xb17d36, 0, 0.49, 0.002, 0.326, 0.052, 0.316)
    leaf(0xd9aa5b, 0, 0.516, 0, 0.24, 0.087, 0.237)
  } else leaf(ink, 0, 0.513, -0.022, 0.069, 0.072, 0.074)
  if (i === 2 || i === 3) {
    box(0x825432, 0, 0.337, 0.117, 0.54, 0.017, 0.017)
    for (const s of sides) {
      rod(0x66411e, [0.24 * s, 0.338, 0.117], [0.24 * s, 0.181, 0.122], 0.011)
      leaf(0xbc803a, 0.24 * s, 0.17, 0.12, 0.164, 0.124, 0.158)
    }
  }
  return end('街坊')
}

export function handcart() {
  const { box, leaf, rod, end } = kit()
  for (const side of sides) {
    const x = 0.288 * side
    rod(0x87512c, [x * 0.75, 0.26, -0.45], [x * 0.75, 0.4, 1.11], 0.046)
    for (let k = 0; k < 10; k++) {
      const p = (j) => [x, 0.234 + 0.214 * cos(j * PI * 0.2), 0.214 * sin(j * PI * 0.2)]
      rod(0x623a26, p(k), p(k + 1), 0.037)
      rod(0x8b612e, p(k), [x, 0.234, 0], 0.02)
    }
    box(0x956032, x * 0.88, 0.401, 0, 0.041, 0.153, 0.81)
  }
  box(0x543c2e, 0, 0.29, 0, 0.54, 0.084, 0.83)
  for (let k = 0; k < 12; k++)
    leaf(
      k % 3 === 2 ? 0x83a351 : 0xe4912a,
      (k % 3) * 0.163 - 0.158,
      0.415,
      Math.floor(k / 3) * 0.17 - 0.265,
      0.19,
    )
  return end('果车')
}
