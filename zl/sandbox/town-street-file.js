import * as T from 'three'
import { streetAssembly } from './town-alleys.js'
import { packVertices } from './town-packing.js'

// Board fittings are instanced across plots. Bake the rest transforms
// into vertex-coloured meshes grouped by moving joint, not one node per
// rivet. This works in readers without EXT_mesh_gpu_instancing.
export function streetAsset(theme, style, sites, animated, side) {
  const { group, drives } = streetAssembly(theme, style, sites, side)
  const root = new T.Group()
  root.name = 'Street'
  root.userData = { sites: sites.length, theme, style }
  const tracks = []
  const bindings = new Map()
  const materials = new Map()
  const batches = new Map()
  try {
    if (animated)
      for (const [index, drive] of drives.entries()) {
        const node = new T.Group()
        node.name = 'StreetJoint_' + (index + 1)
        node.position.copy(drive.pivot)
        root.add(node)
        tracks.push(keyframes(node, drive))
        for (const { mesh, i } of drive.bindings) {
          if (!bindings.has(mesh)) bindings.set(mesh, new Map())
          bindings.get(mesh).set(i, node)
        }
      }

    const matrix = new T.Matrix4()
    const point = new T.Vector3(),
      tint = new T.Color()
    for (const mesh of group.children) {
      const geo = mesh.geometry
      const lit = mesh.material.userData.nightGlow != null
      const label = lit ? 'Street_Lamp' : 'Street_Solid'
      if (!materials.has(label)) {
        const material = mesh.material.clone()
        material.name = label
        material.vertexColors = true
        // Normals are explicitly split per triangle before vertex packing.
        material.flatShading = false
        materials.set(label, material)
      }
      const { position, color } = geo.attributes
      const index = geo.index
      const count = index?.count ?? position.count
      for (let i = 0; i < mesh.count; i++) {
        const parent = bindings.get(mesh)?.get(i) ?? root
        const name = label + '_' + parent.name
        if (!batches.has(name))
          batches.set(name, { parent, material: materials.get(label), xyz: [], rgb: [] })
        const { xyz, rgb } = batches.get(name)
        mesh.getMatrixAt(i, matrix)
        mesh.getColorAt(i, tint)
        for (let j = 0; j < count; j++) {
          const k = index ? index.getX(j) : j
          point.fromBufferAttribute(position, k).applyMatrix4(matrix).sub(parent.position)
          xyz.push(point.x, point.y, point.z)
          if (color) rgb.push(tint.r * color.getX(k), tint.g * color.getY(k), tint.b * color.getZ(k))
          else rgb.push(tint.r, tint.g, tint.b)
        }
      }
    }
    for (const [name, { parent, material, xyz, rgb }] of batches) {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
      geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
      geometry.computeVertexNormals()
      packVertices(geometry)
      const mesh = new T.Mesh(geometry, material)
      mesh.name = name
      parent.add(mesh)
    }
    return { root, tracks }
  } finally {
    for (const mesh of group.children) {
      mesh.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}

// Use integer samples per period. Place keys just before a drop
// reappears at a nozzle so interpolation never sends it up the stream.
function keyframes(node, { axis, cycles, curve }) {
  const times = [],
    values = []
  const rotation = new T.Quaternion(),
    prev = new T.Quaternion()
  const tau = Math.PI * 2
  const reset = !axis && Math.abs(curve(tau * (1 - 1e-7))) > 1
  function key(time, v) {
    times.push(time)
    if (axis) {
      rotation.setFromAxisAngle(axis, v)
      const sign = prev.dot(rotation) < 0 ? -1 : 1
      prev.set(rotation.x * sign, rotation.y * sign, rotation.z * sign, rotation.w * sign)
      values.push(prev.x, prev.y, prev.z, prev.w)
    } else values.push(node.position.x, node.position.y + 0.001 * v, node.position.z)
  }
  for (let cycle = 0; cycle < cycles; cycle++) {
    for (let i = 0; i < 100; i++) key(((cycle + i / 100) * 20) / cycles, curve((tau * i) / 100))
    if (reset) key(((cycle + 1) * 20) / cycles - 0.0001, curve(tau * (1 - (0.0001 * cycles) / 20)))
  }
  key(20, 0)
  return axis
    ? new T.QuaternionKeyframeTrack(node.uuid + '.quaternion', times, values)
    : new T.VectorKeyframeTrack(node.uuid + '.position', times, values)
}
