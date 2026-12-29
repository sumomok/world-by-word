import * as T from 'three'
import { surface, mapSurface } from './town-surfaces.js'
import { streetAssembly, streetSpecimen } from './town-alleys.js'
import { packVertices } from './town-packing.js'

// Board fittings are instanced across plots. Bake the rest transforms
// into vertex-coloured meshes grouped by moving joint, not one node per
// rivet. This works in readers without EXT_mesh_gpu_instancing.
export function streetAsset(theme, style, sites, animated, side) {
  return assemble(theme, style, sites, side, animated ? 'file' : 'rest')
}

// Display and single-object export share detail geometry and materials.
// Live movement is evaluated directly, without sampling any keyframes.
export function streetPortrait(theme, style, fixture) {
  if (style === 'storybook') return streetSpecimen(theme, style, fixture)
  const { site, side } = fixture
  const { root } = assemble(theme, style, [site], side, 'preview')
  root.scale.setScalar(side === 'corner' ? 4.25 : side === 'short' ? 4 : 3.76)
  return root
}

function assemble(theme, style, sites, side, mode) {
  const { group, drives } = streetAssembly(theme, style, sites, side)
  const root = new T.Group()
  root.name = 'Street'
  root.userData = { sites: sites.length, theme, style }
  const tracks = [],
    controls = []
  const bindings = new Map()
  const materials = new Map()
  const batches = new Map()
  try {
    if (mode !== 'rest')
      for (const [index, drive] of drives.entries()) {
        const node = new T.Group()
        node.name = 'StreetJoint_' + (index + 1)
        node.position.copy(drive.pivot)
        root.add(node)
        if (mode === 'file') tracks.push(keyframes(node, drive))
        else {
          const { axis, pivot, cycles, curve } = drive
          controls.push({ node, axis, pivot, cycles, curve })
        }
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
      const lengths = new T.Vector3()
      const chamfered = geo.userData.chamfer
      const { position, color } = geo.attributes
      const index = geo.index
      const count = index?.count ?? position.count
      for (let i = 0; i < mesh.count; i++) {
        const parent = bindings.get(mesh)?.get(i) ?? root
        const kind = mesh.userData.finishes?.[i]
        const label = lit ? 'Street_Lamp' : kind ? 'Street_' + kind : 'Street_Solid'
        if (!materials.has(label)) {
          const material = kind ? surface(kind, style) : mesh.material.clone()
          material.name = label
          material.vertexColors = true
          material.flatShading = false
          materials.set(label, material)
        }
        const name = label + '_' + parent.name
        if (!batches.has(name))
          batches.set(name, { parent, kind, material: materials.get(label), xyz: [], rgb: [] })
        const { xyz, rgb } = batches.get(name)
        mesh.getMatrixAt(i, matrix)
        mesh.getColorAt(i, tint)
        // A uniform cut in millimetres, even on long or thin battens.
        if (chamfered) lengths.setFromMatrixScale(matrix)
        const bevel = chamfered ? Math.min(0.003, 0.11 * Math.min(lengths.x, lengths.y, lengths.z)) : 0
        for (let j = 0; j < count; j++) {
          const k = index ? index.getX(j) : j
          point.fromBufferAttribute(position, k)
          if (chamfered)
            for (let n = 0; n < 3; n++) {
              const v = point.getComponent(n)
              if (Math.abs(v) < 0.49)
                point.setComponent(n, Math.sign(v) * (0.5 - bevel / lengths.getComponent(n)))
            }
          point.applyMatrix4(matrix).sub(parent.position)
          xyz.push(point.x, point.y, point.z)
          if (color) rgb.push(tint.r * color.getX(k), tint.g * color.getY(k), tint.b * color.getZ(k))
          else rgb.push(tint.r, tint.g, tint.b)
        }
      }
    }
    for (const [name, { parent, kind, material, xyz, rgb }] of batches) {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
      geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
      geometry.computeVertexNormals()
      if (kind) mapSurface(geometry, kind)
      packVertices(geometry)
      const mesh = new T.Mesh(geometry, material)
      mesh.name = name
      mesh.castShadow = mesh.receiveShadow = material.userData.nightGlow == null
      parent.add(mesh)
    }
    if (controls.length)
      root.userData.pose = (seconds) => {
        const t = (seconds ?? 0) % 20
        for (const { node, axis, pivot, cycles, curve } of controls) {
          const value = curve((t * cycles * Math.PI) / 10)
          if (axis) node.quaternion.setFromAxisAngle(axis, value)
          else node.position.y = pivot.y + value * 0.001
        }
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
