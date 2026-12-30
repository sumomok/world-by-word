import * as T from 'three'

// Keep all the source triangles, including UV seams, shutters and window
// lights. The six lane designs and defensive works have explicit spans.
// Named workshops already have independent batches for every material.
function tradePart(layer) {
  switch (layer) {
    case 'water':
    case 'stone':
      return 'base'
    case '果车':
      return 'cart'
    case 'wood':
      return 'frame'
    case 'plaster':
      return 'lime'
    case 'tile':
      return 'tiles'
    case 'window':
    case 'glow':
      return 'glass'
    case 'fabric':
      return 'awning'
    default:
      return 'trim'
  }
}

function splitBatch(mesh) {
  const source = mesh.geometry
  const spans = source.userData.spans
  if (!spans) return [[tradePart(mesh.name), source]]
  const groups = new Map()
  for (let i = 0; i < spans.length; i++) {
    const { name, start } = spans[i]
    const end = spans[i + 1]?.start ?? source.attributes.position.count
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push([start, end])
  }
  const pieces = []
  for (const [name, ranges] of groups) {
    const geometry = new T.BufferGeometry()
    const n = ranges.reduce((total, [a, b]) => total + b - a, 0)
    for (const [key, attr] of Object.entries(source.attributes)) {
      const s = attr.itemSize
      const data = new attr.array.constructor(n * s)
      let cursor = 0
      for (const [start, end] of ranges) {
        data.set(attr.array.subarray(start * s, end * s), cursor)
        cursor += (end - start) * s
      }
      geometry.setAttribute(key, new T.BufferAttribute(data, s, attr.normalized))
    }
    pieces.push([name, geometry])
  }
  return pieces
}

// The empty attic inside upright roof bounds should not collide with the
// pavement. Fit a slope to the actual panels, accounting for non-uniform
// scale. Weight by face area so that high-poly finials do not set the pitch.
// Retain the original extents for the attached structure's loading.
function pitchedSlab(name, slices, scale, center) {
  if (!/^(?:roof|eave|crown):-?\d/.test(name)) return null
  const component = name.startsWith('roof:') || Number(name.split(':')[1]) % 2 === 0 ? 'z' : 'x'
  const a = new T.Vector3(),
    b = a.clone(),
    c = a.clone(),
    u = a.clone(),
    v = a.clone()
  let sum = 0,
    x = 0,
    y = 0,
    xx = 0,
    xy = 0
  for (const { batch, id } of slices) {
    const pos = batch.geometries[id].attributes.position
    for (let j = 0; j < pos.count; j += 3) {
      a.fromBufferAttribute(pos, j).multiply(scale)
      b.fromBufferAttribute(pos, j + 1).multiply(scale)
      c.fromBufferAttribute(pos, j + 2).multiply(scale)
      const area = u.subVectors(b, a).cross(v.subVectors(c, a)).length()
      for (const point of [a, b, c]) {
        const t = point[component]
        sum += area
        x += area * t
        y += area * point.y
        xx += area * t * t
        xy += area * t * point.y
      }
    }
  }
  const variance = sum * xx - x * x
  if (variance < 1e-9) return null
  const normal = new T.Vector3(0, 1, 0)
  normal[component] = -(sum * xy - x * y) / variance
  const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), normal.normalize())
  const inverse = rotation.clone().invert(),
    bounds = new T.Box3()
  for (const { batch, id } of slices) {
    const pos = batch.geometries[id].attributes.position
    for (let j = 0; j < pos.count; j++)
      bounds.expandByPoint(a.fromBufferAttribute(pos, j).multiply(scale).applyQuaternion(inverse))
  }
  bounds.getCenter(center).applyQuaternion(rotation).divide(scale)
  return { rotation, half: bounds.getSize(a).multiplyScalar(0.5) }
}

// One draw batch per surface instead of a separate scene graph node for
// each timber. Repeated houses share vertex storage but never share poses.
export function damageMeshes(world) {
  const batches = new Map(),
    library = new Map()
  function cut(model) {
    if (library.has(model)) return library.get(model)
    const sections = new Map()
    for (const mesh of model.children) {
      const material = mesh.material
      const id = material.name || 'lane/' + mesh.name
      if (!batches.has(id))
        batches.set(id, {
          name: mesh.name,
          material,
          geometries: [],
          count: 0,
          vertices: 0,
        })
      const batch = batches.get(id)
      for (const [name, geometry] of splitBatch(mesh)) {
        if (!sections.has(name)) sections.set(name, { name, bounds: new T.Box3(), slices: [] })
        const part = sections.get(name)
        geometry.computeBoundingBox()
        part.bounds.union(geometry.boundingBox)
        part.slices.push({ batch, id: batch.geometries.length })
        batch.geometries.push(geometry)
        batch.vertices += geometry.attributes.position.count
      }
    }
    library.set(model, sections)
    return sections
  }
  function bind(model, site) {
    const parts = new Map()
    for (const { name, bounds, slices } of cut(model).values()) {
      const center = bounds.getCenter(new T.Vector3())
      const half = bounds.getSize(new T.Vector3()).multiply(site.scale).multiplyScalar(0.5)
      const slab = pitchedSlab(name, slices, site.scale, center)
      const home = center
        .clone()
        .multiply(site.scale)
        .applyQuaternion(site.orientation)
        .add(site.origin)
      const offset = new T.Matrix4().makeTranslation(-center.x, -center.y, -center.z)
      const draws = slices.map(({ batch, id }) => {
        batch.count++
        return { batch, id, slot: -1 }
      })
      parts.set(name, {
        name,
        site,
        half,
        shape: slab?.half ?? half,
        pitch: slab?.rotation,
        home,
        offset,
        draws,
        center,
        position: new T.Vector3(),
        rotation: new T.Quaternion(),
        velocity: new T.Vector3(),
        spin: new T.Vector3(),
      })
    }
    return parts
  }
  function bake(bodies) {
    for (const batch of batches.values()) {
      const mesh = new T.BatchedMesh(batch.count, batch.vertices, 0, batch.material)
      mesh.name = batch.name
      mesh.frustumCulled = false
      mesh.sortObjects = false
      mesh.castShadow = mesh.receiveShadow = true
      for (const geometry of batch.geometries) mesh.addGeometry(geometry)
      batch.mesh = mesh
      batch.geometries.length = 0
      world.add(mesh)
    }
    for (const body of bodies)
      for (const draw of body.draws) draw.slot = draw.batch.mesh.addInstance(draw.id)
    library.clear()
  }
  const matrix = new T.Matrix4(),
    tint = new T.Color()
  function pose(body) {
    const { position, rotation, site, offset, stain } = body
    matrix.compose(position, rotation, site.scale).multiply(offset)
    tint.copy(site.tint).multiplyScalar(1 - stain)
    for (const { batch, slot } of body.draws) {
      batch.mesh.setMatrixAt(slot, matrix)
      batch.mesh.setColorAt(slot, tint)
    }
    body.dirty = false
  }
  return { bind, bake, pose }
}
