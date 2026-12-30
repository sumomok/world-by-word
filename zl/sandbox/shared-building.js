// A building in this format consists of individually addressable parts. Mesh
// batching stays in modelFor: split its finished PBR data at authored joints,
// without guessing groups from material names or painting a second model.
import * as T from 'three'
import street from '../skills/model-town/assets/street-dune.json' with { type: 'json' }
import { modelFor } from './town-kit.js'
import { packVertices } from './town-packing.js'
import { mapSurface } from './town-surfaces.js'

export const buildingRoles = Object.freeze([
  'roof',
  'beam',
  'column',
  'wall',
  'door',
  'window',
  'base',
  'detail',
])

// Read the same 48 components as the original town exhibit. The two solid
// storeys become shell walls around real openings. The arcade and cupola are
// cut on their existing profile seams below. Everything is in centimetres.
export function hallDrawing() {
  const parts = []
  const original = street.buildings.find((b) => b.id === 'dune-hall').parts
  const piece = (n) => [...original[n - 1]]
  const add = (id, role, label, ...pieces) => parts.push({ id, role, label, pieces })
  const from = (id, role, label, ...ids) => add(id, role, label, ...ids.map(piece))
  const box = (color, finish, ...dims) => ['box', color, ...dims, finish]
  const timber = (...dims) => box('#874A2A', 'wood', ...dims)
  const gilt = (...dims) => box('#D99946', 'metal', ...dims)
  const westEast = [
    [-1, 'west', '西'],
    [1, 'east', '东'],
  ]
  from('plinth', 'base', '双层砂岩台基', 1, 2)
  from('front-steps', 'base', '正门踏步', 3)
  from('rear-steps', 'base', '后门门阶', 21)
  from('portal', 'door', '正门 · 孔雀蓝镶板', 5)
  from('rear-door', 'door', '后门 · 胡桃木镶板', 20)
  from('arcade', 'beam', '前廊', 6)
  parts.at(-1).cut = 'bays'
  from('cupola', 'roof', '青釉肋拱穹顶', 12)
  parts.at(-1).cut = 'quarters'
  from('finial', 'roof', '穹顶金刹', 13, 14)
  from('baldachin', 'detail', '二层绛红遮篷', 15)
  from('upper-front', 'window', '二层菱格长窗', 16, 17)
  from('upper-back', 'window', '二层北格窗', 22)
  from('cistern', 'detail', '屋面蓄水罐', 18)
  from('vent', 'detail', '屋面风井', 19)

  // Keep each real aperture empty even after removing its glazing. Jambs,
  // spandrels and sills have independent ids, unlike a single wall proxy.
  const lower = (...dims) => box(piece(4)[1], 'plaster', ...dims)
  const upper = (...dims) => box(piece(10)[1], 'plaster', ...dims)
  add('door-lintel', 'beam', '正门过梁', lower(0, 98, 24, 44, 38, 12), timber(0, 99, 31, 52, 7, 5))
  add(
    'rear-lintel',
    'beam',
    '后门过梁',
    lower(0, 96, -100, 40, 40, 12),
    timber(0, 97, -106, 48, 6, 5),
  )
  add('clerestory-sill', 'wall', '上厅前窗槛', upper(-19, 158, 56, 82, 9, 10))
  add('clerestory-head', 'wall', '上厅前窗楣', upper(-19, 189, 56, 82, 31, 10))
  add('north-sill', 'wall', '上厅北窗槛', upper(-19, 158, -64, 62, 12, 10))
  add('north-head', 'wall', '上厅北窗楣', upper(-19, 202, -64, 62, 18, 10))
  // Choose centre widths so that both side bays and their centres have
  // integer coordinates, without stacking coplanar surfaces at the joints.
  const deck = (side) =>
    [7, 8, 9].map((i) => {
      const row = piece(i)
      const mid = [118, 117, 116][i - 7]
      row[2] = (side * (row[5] + mid)) / 4
      row[5] = side ? (row[5] - mid) / 2 : mid
      return row
    })
  for (const [s, key, name] of westEast) {
    const offset = s < 0 ? 0 : 13
    const local = (suffix, role, label, ...ids) =>
      from(key + '-' + suffix, role, name + label, ...ids.map((i) => i + offset))
    local('front-light', 'window', '廊格窗', 24, 25)
    local('side-shutter', 'window', '侧百叶', 26)
    local('rear-shutter', 'window', '后百叶', 27)
    local('parapet', 'wall', '露台矮墙', 28)
    local('beacon', 'column', '角灯柱', 29)
    local('beacon-cap', 'roof', '角灯釉顶', 30, 31)
    local('lantern', 'detail', '廊吊灯', 32, 33)
    local('rail', 'detail', '廊栏杆', 34)
    local('upper-light', 'window', '侧高窗', 35)

    const wall = (suffix, title, ...rows) => add(key + '-' + suffix, 'wall', name + title, ...rows)
    wall('front-jamb', '正门侧墙', lower(32 * s, 20, 24, 20, 116, 12))
    wall('front-sill', '前窗下墙', lower(64 * s, 20, 24, 44, 24, 12))
    wall('front-head', '前窗上墙', lower(64 * s, 91, 24, 44, 45, 12))
    wall('front-pier', '廊角墙', lower(91 * s, 20, 24, 10, 116, 12))
    wall('back-jamb', '后门侧墙', lower(32 * s, 20, -100, 24, 116, 12))
    wall('back-sill', '后窗下墙', lower(65 * s, 20, -100, 42, 30, 12))
    wall('back-head', '后窗上墙', lower(65 * s, 97, -100, 42, 39, 12))
    wall('back-pier', '后角墙', lower(91 * s, 20, -100, 10, 116, 12))

    const wing = (...dims) => box(piece(23 + offset)[1], 'stone', 103 * s, ...dims)
    wall('wing-sill', '百叶槛墙', wing(20, -42, 14, 28, 52))
    wall('wing-head', '百叶顶墙', wing(98, -42, 14, 38, 52))
    wall('wing-front', '廊前侧墙', wing(20, 27, 14, 116, 86))
    wall('wing-back', '廊后侧墙', wing(20, -87, 14, 116, 38))

    const x = -19 + 58 * s
    wall('high-sill', '高窗下墙', upper(x, 158, -4, 10, 12, 66))
    wall('high-head', '高窗上墙', upper(x, 202, -4, 10, 18, 66))
    wall(
      'high-front',
      '上厅前角墙',
      upper(x, 158, 45, 10, 62, 32),
      upper(-19 + 47 * s, 158, 56, 12, 62, 10),
    )
    wall(
      'high-back',
      '上厅后角墙',
      upper(x, 158, -53, 10, 62, 32),
      upper(-19 + 42 * s, 158, -64, 22, 62, 10),
    )

    // Partition the original three courses across the span; the central
    // deck and side terraces now detach separately. The copper crown also
    // has a central opening for the underside of the ribbed dome.
    add(key + '-terrace', 'roof', name + '翼露台', ...deck(s))
    const ring = piece(11)
    add(
      key + '-cornice',
      'beam',
      name + '侧铜檐',
      box(ring[1], ring[8], -19 + 58 * s, 220, -4, 17, 6, 137),
    )
    add(key + '-joist', 'beam', name + '侧承檩', timber(66 * s, 123, -38, 10, 13, 116))
    add(
      key + '-post',
      'column',
      name + '厅内木柱',
      timber(66 * s, 20, -20, 10, 103, 10),
      gilt(66 * s, 26, -20, 12, 4, 12),
      gilt(66 * s, 115, -20, 12, 5, 12),
    )
    add(
      key + '-bench',
      'detail',
      name + '席木凳',
      timber(73 * s, 42, -45, 19, 5, 62),
      timber(73 * s, 20, -68, 15, 22, 5),
      timber(73 * s, 20, -22, 15, 22, 5),
    )
  }
  add('terrace-center', 'roof', '厅顶楼板', ...deck(0))
  for (const [sign, id, name] of [
    [1, 'south', '南'],
    [-1, 'north', '北'],
  ]) {
    add(
      id + '-cornice',
      'beam',
      name + '侧铜檐',
      box(piece(11)[1], 'metal', -19, 220, -4 + 60 * sign, 99, 6, 17),
    )
    add(id + '-tie', 'beam', name + '跨木横梁', timber(0, 124, -38 + 45 * sign, 122, 12, 10))
  }
  add(
    'exchange-table',
    'detail',
    '秤案',
    timber(0, 51, -46, 76, 6, 32),
    timber(-30, 20, -46, 6, 31, 28),
    timber(30, 20, -46, 6, 31, 28),
    box('#9E3328', 'fabric', 0, 57, -46, 31, 1, 32),
    gilt(0, 58, -46, 5, 28, 5),
    gilt(0, 86, -46, 47, 3, 4),
    ...[-1, 1].flatMap((s) => [
      gilt(20 * s, 70, -46, 1, 16, 1),
      ['pillar', '#D99946', 20 * s, 68, -46, 13, 2, 13, 'metal'],
    ]),
  )
  return { schema: 'wbw.shared-building', version: 1, id: 'dune-hall', label: '赤沙议价厅', parts }
}

function group(id, role, label) {
  const node = new T.Group()
  node.name = id
  node.userData = { id, role, label }
  return node
}

function append(node, mesh, indices) {
  const geo = new T.BufferGeometry()
  for (const [key, field] of Object.entries(mesh.geometry.attributes)) {
    const n = field.itemSize
    const data = new Float32Array(n * indices.length)
    for (const [j, i] of indices.entries())
      for (let k = 0; k < n; k++) data[j * n + k] = field.array[i * n + k]
    geo.setAttribute(key, new T.BufferAttribute(data, n))
  }
  packVertices(geo)
  const copy = new T.Mesh(geo, mesh.material)
  copy.name = node.name + '-' + mesh.name + '-' + node.children.length
  copy.castShadow = copy.receiveShadow = true
  node.add(copy)
}

function cutProfile(part, piece, mesh, start, count, add) {
  const [kind, color, x, bottom, z, w, h, d, finish, yaw = 0] = piece
  if (yaw || part.pieces.length !== 1 || !['stone', 'ceramic'].includes(finish))
    throw Error('剖分构件需为一件未转向的石材或釉面构件。')
  const cx = x / 100,
    cy = bottom / 100,
    cz = z / 100
  const position = mesh.geometry.attributes.position
  const points = new Map()
  const surfaces = new Map()
  function segment(key, role, title) {
    const node = add(part.id + '-' + key, role, part.label + ' · ' + title)
    points.set(node, [])
    surfaces.set(node, [])
    return node
  }
  function distribute(select) {
    for (let i = start; i < start + count; i += 3) {
      const mid = new T.Vector3()
      for (const j of [i, i + 1, i + 2]) mid.add(new T.Vector3().fromBufferAttribute(position, j))
      const node = select(mid.multiplyScalar(1 / 3))
      points.get(node).push(i, i + 1, i + 2)
    }
  }
  const panel = (node, a, b, c, d) => surfaces.get(node).push(...a, ...b, ...c, ...c, ...d, ...a)
  if (part.cut === 'bays' && kind === 'arcade') {
    // Match the real arcade's spring and crown from town-structure.js. These
    // are existing edge loops: no exterior triangle has to be trimmed.
    const n = Math.min(4, Math.max(2, Math.round(w / (h * 0.65))))
    const pitch = w / (n + 0.236) / 100
    const left = cx - w / 200,
      right = cx + w / 200
    const a = cz + (d * 0.353) / 100,
      b = cz - (d * 0.353) / 100
    const spring = cy + (h * 0.48) / 100,
      crown = cy + (h * 0.913) / 100
    const columns = Array.from({ length: n + 1 }, (_, i) =>
      segment('column-' + (i + 1), 'column', '石柱 ' + (i + 1)),
    )
    const arches = Array.from({ length: n }, (_, i) =>
      segment('arch-' + (i + 1), 'beam', '拱梁 ' + (i + 1)),
    )
    const lintel = segment('lintel', 'beam', '通长檐梁')
    distribute(({ x, y }) => {
      const u = (x - left) / pitch - 0.118
      if (y < spring) return columns[Math.round(u)]
      if (y > crown) return lintel
      return arches[Math.min(n - 1, Math.max(0, Math.floor(u)))]
    })
    const cover = (node, l, r, y) => panel(node, [l, y, a], [r, y, a], [r, y, b], [l, y, b])
    cover(lintel, right, left, crown)
    for (let i = 0; i <= n; i++) {
      const x = left + (i + 0.118) * pitch
      const l = x - 0.118 * pitch,
        r = x + 0.118 * pitch
      cover(columns[i], l, r, spring)
      if (i) cover(arches[i - 1], i === n ? r : x, l, spring)
      if (i < n) {
        cover(arches[i], r, i === 0 ? l : x, spring)
        cover(arches[i], i === 0 ? left : x, i === n - 1 ? right : x + pitch, crown)
      }
      if (i && i < n) {
        const side = [
          [x, spring, a],
          [x, spring, b],
          [x, crown, b],
          [x, crown, a],
        ]
        panel(arches[i - 1], ...side)
        panel(arches[i], ...side.reverse())
      }
    }
  } else if (part.cut === 'quarters' && kind === 'ribDome') {
    // Every ring of the dome has vertices exactly on the X/Z meridians.
    // Derive the cut-face profiles from those vertices so the facets, ribs
    // and all their UVs survive, including the small conical neck.
    const roofs = ['西南', '东南', '西北', '东北'].map((name, i) =>
      segment(i + 1, 'roof', name + '瓣'),
    )
    distribute(({ x, z }) => roofs[Number(x > cx) + 2 * Number(z < cz)])
    for (const [index, node] of roofs.entries()) {
      const sx = index % 2 ? 1 : -1,
        sz = index < 2 ? 1 : -1
      for (const meridian of [0, 2]) {
        const ring = new Map()
        for (const j of points.get(node)) {
          const p = new T.Vector3().fromBufferAttribute(position, j)
          const distances = [Math.abs(p.x - cx), 0, Math.abs(p.z - cz)]
          if (distances[meridian] < 1e-6 && distances[2 - meridian] > 1e-6)
            ring.set(p.y, p.toArray())
        }
        const line = [...ring.values()].sort((a, b) => a[1] - b[1])
        for (let i = 1; i < line.length; i++) {
          const lo = line[i - 1],
            hi = line[i]
          const face = [[cx, lo[1], cz], lo, hi, [cx, hi[1], cz]]
          if ((meridian === 0 ? sx * sz : -sx * sz) < 0) face.reverse()
          panel(node, ...face)
        }
      }
    }
  } else throw Error('仅连拱廊可按 bays、肋拱穹顶可按 quarters 拆分。')
  for (const [node, indices] of points) {
    append(node, mesh, indices)
    const geo = new T.BufferGeometry()
    const vertices = surfaces.get(node)
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geo.computeVertexNormals()
    mapSurface(geo, finish)
    const tint = new T.Color(color).multiplyScalar(0.56)
    const colors = new Float32Array(vertices.length)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    packVertices(geo)
    const cap = new T.Mesh(geo, mesh.material)
    cap.name = node.name + '-section'
    cap.castShadow = cap.receiveShadow = true
    node.add(cap)
  }
}

// Trust individual piece rows only after validation by the town part reader
// (the CLI enforces this for external input). Every part owns its geometry,
// while materials and costly texture swatches are intentionally shared.
export function buildSharedBuilding(drawing = hallDrawing()) {
  if (
    drawing?.schema !== 'wbw.shared-building' ||
    drawing.version !== 1 ||
    !Array.isArray(drawing.parts) ||
    !drawing.parts.length ||
    drawing.parts.length > 192
  )
    throw Error('共用建筑需为 v1 图纸，含 1 至 192 个构件。')
  const root = new T.Group()
  const ids = new Set()
  const check = (id, label) => {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,62}$/.test(id) || ids.has(id))
      throw Error('构件 id 无效或重复。')
    if (typeof label !== 'string' || !label.trim() || label.length > 80)
      throw Error('构件名称有误。')
    ids.add(id)
  }
  check(drawing.id, drawing.label)
  root.name = drawing.id
  root.userData = {
    schema: drawing.schema,
    version: 1,
    id: drawing.id,
    label: drawing.label,
    style: 'real',
  }
  const add = (id, role, label) => {
    check(id, label)
    const node = group(id, role, label)
    root.add(node)
    return node
  }
  const owners = []
  const pieces = []
  for (const part of drawing.parts) {
    const { id, role, label, cut, pieces: rows } = part
    if (
      !buildingRoles.includes(role) ||
      !Array.isArray(rows) ||
      !rows.length ||
      pieces.length + rows.length > 256
    )
      throw Error('构件类别或零件数量无效。')
    if (cut !== undefined) check(id, label)
    const node = cut === undefined ? add(id, role, label) : null
    for (const row of rows) {
      pieces.push(row)
      owners.push({ node, part })
    }
  }
  const source = modelFor(
    'dune',
    { name: drawing.label, style: 'real', replace: true, parts: pieces },
    (i, mesh, start, count) => {
      const { part, node } = owners[i]
      if (node)
        append(
          node,
          mesh,
          Array.from({ length: count }, (_, k) => start + k),
        )
      else cutProfile(part, pieces[i], mesh, start, count, add)
    },
  )
  source.traverse((mesh) => mesh.geometry?.dispose())
  return root
}

export function describeBuilding(root) {
  const bounds = new T.Box3()
  const textures = new Set()
  let triangles = 0
  const parts = root.children.map((node) => {
    const box = new T.Box3().setFromObject(node, true)
    bounds.union(box)
    let count = 0
    node.traverse((o) => {
      if (!o.isMesh) return
      count += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3
      for (const field of Object.values(o.material)) if (field?.isTexture) textures.add(field)
    })
    if (!count || box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite))
      throw Error('构件几何无效：' + node.name)
    triangles += count
    return { ...node.userData, min: box.min.toArray(), max: box.max.toArray(), triangles: count }
  })
  return {
    ...root.userData,
    up: '+Y',
    front: '+Z',
    min: bounds.min.toArray(),
    max: bounds.max.toArray(),
    triangles,
    textures: textures.size,
    parts,
  }
}
