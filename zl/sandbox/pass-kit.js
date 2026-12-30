import * as T from 'three'
import { generator } from './pass-plan.js'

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
export function kit(separate = false) {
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
  function rod(c, a, b, width, depth = width) {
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
      const mesh = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: T.DoubleSide }),
      )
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
export function lane(i, separate = false) {
  const { box, leaf, rod, quad, end, section } = kit(separate)
  const roof = tile[i],
    wood = 0x683622,
    dark = 0x382826,
    wall = 0xeee8d7
  const floor = i % 3 === 0 ? 1 : 2,
    top = floor * 0.92 + 0.14,
    w = 1.05 + (i % 2) * 0.1,
    d = 0.88 + (i % 3) * 0.046
  box(0x939891, 0, 0.075, 0, 2 * w, 0.15, 2 * d)
  if (!separate) box(wall, 0, (top + 0.14) / 2, 0, w * 2 - 0.11, top - 0.14, d * 2 - 0.1)
  for (let level = 0; level < floor; level++) {
    const y = 0.15 + level * 0.92
    section('deck' + level)
    box(wood, 0, y + 0.85, 0, w * 2 + 0.03, 0.13, d * 2 + 0.05)
    for (const side of sides) {
      // Replace the solid core only during a flood: real jambs, sills and
      // separate shutters leave openings when the current shears them off.
      if (separate) {
        section('post' + level + ':' + side)
        const sx = (w - 0.11) * side
        box(wall, sx, y + 0.1, 0, 0.11, 0.2, 2 * d - 0.1)
        box(wall, sx, y + 0.8, 0, 0.11, 0.17, 2 * d - 0.1)
        box(wall, sx, y + 0.45, (-d - 0.05) / 2, 0.11, 0.55, d - 0.05)
        box(wall, sx, y + 0.45, (d + 0.47) / 2, 0.11, 0.55, d - 0.47)
        const sz = (d - 0.1) * side
        section('wall' + level + ':' + side)
        box(wall, 0, y + 0.8, sz, w * 2 - 0.11, 0.04, 0.1)
        for (const s of sides) {
          box(wall, s * 0.33, y + 0.41, sz, 0.104, 0.82, 0.1)
          const edge = w - 0.055 - 0.94
          box(wall, s * (0.94 + edge / 2), y + 0.41, sz, edge, 0.82, 0.1)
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
        } else {
          box(0xe2ae69, x, y + 0.46, d * side + 0.047 * side, 0.46, 0.48, 0.03, 0, 'window')
          for (const off of [-0.112, 0, 0.112])
            box(wood, x + off, y + 0.46, d * side + 0.072 * side, 0.028, 0.5, 0.028)
          box(wood, x, y + 0.57, d * side + 0.076 * side, 0.5, 0.028, 0.028)
        }
      }
      section('post' + level + ':' + side)
      for (const n of [-1, 1])
        box(wood, side * (w - 0.03), y + 0.43, n * (d - 0.035), 0.096, 0.86, 0.105)
      box(wood, side * w, y + 0.45, 0.21, 0.052, 0.54, 0.52)
      box(0xab8965, side * (w + 0.033), y + 0.45, 0.21, 0.025, 0.44, 0.37, 0, 'window')
      box(wood, side * (w + 0.05), y + 0.45, 0.21, 0.028, 0.46, 0.032)
    }
  }
  if (floor === 2) {
    section('balcony')
    box(wood, 0, 1.06, d + 0.15, 2.39, 0.11, 0.53)
    box(0xa45134, 0, 1.4, d + 0.37, 2.4, 0.067, 0.08)
    for (let n = -5; n <= 5; n++) box(wood, n * 0.224, 1.24, d + 0.37, 0.044, 0.34, 0.056)
  }
  for (const side of sides) {
    section('gable:' + side)
    box(0xdcdace, side * (w - 0.004), top + 0.16, 0, 0.135, 0.46, 2 * d)
    box(0xece6d7, side * (w - 0.004), top + 0.4, 0, 0.135, 0.35, 0.96 * d)
    box(roof, side * w, top + 0.58, 0, 0.179, 0.061, d * 1.03)
    box(roof, side * (w - 0.004), top + 0.39, 0, 0.2, 0.078, 2 * d + 0.09)
    section('roof:' + side)
    const a = [-w - 0.18, top + 0.58, 0],
      b = [w + 0.18, top + 0.58, 0]
    const l = [-w - 0.22, top, d * 1.32 * side],
      r = [w + 0.22, top, d * 1.32 * side]
    if (side > 0) quad(roof, a, b, r, l)
    else quad(roof, b, a, l, r)
    rod(0x223a42, l, r, 0.083)
    for (let j = -7; j <= 7; j++)
      rod(0x607174, [j * 0.165, top + 0.59, 0], [j * 0.17, top + 0.006, l[2]], 0.026)
    for (const s of sides)
      rod(roof, [s * (w + 0.2), top, l[2]], [s * (w + 0.2), top + 0.59, 0], 0.097)
    section('lantern:' + side)
    leaf(0xe44422, side * 0.9, 0.88, d + 0.2, 0.177, 0.274, 0.177, 'window')
    rod(0xb04729, [side * 0.9, 0.67, d + 0.2], [side * 0.9, 1.04, d + 0.2], 0.029)
  }
  section('ridge')
  box(0x516268, 0, top + 0.64, 0, w * 2 + 0.6, 0.13, 0.16)
  if (i % 2 === 0) {
    section('awning')
    const c = [0xb44227, 0x2c7469, 0xb4813a][i / 2]
    quad(
      c,
      [-0.8, 1.05, d + 0.08],
      [0.8, 1.05, d + 0.08],
      [0.8, 0.87, d + 0.58],
      [-0.8, 0.87, d + 0.58],
    )
    box(c, 0, 0.8, d + 0.58, 1.6, 0.15, 0.032)
    for (const s of sides) box(wood, s * 0.78, 0.46, d + 0.55, 0.048, 0.9, 0.05)
  }
  if (i === 1 || i === 4) {
    section('sign')
    box(0x61391e, -0.84, 1.73, 1.39, 0.048, 0.058, 0.87)
    box(0x652519, -0.84, 1.26, 1.67, 0.077, 0.96, 0.311)
    box(0xb43c1e, -0.84, 1.26, 1.67, 0.091, 0.84, 0.249)
    for (let k = 0; k < 3; k++) box(0xffda80, -0.84, 1.48 - 0.224 * k, 1.67, 0.112, 0.116, 0.112)
  }
  return end('水巷里宅')
}

export function thicket(i) {
  const { leaf, rod, end } = kit(),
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
      leaf(color[k === 2 && j >= 2 ? 2 : 1], u, y + 0.1 * k, v, 0.69 + r() * 0.33, 0.68, 0.78)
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
