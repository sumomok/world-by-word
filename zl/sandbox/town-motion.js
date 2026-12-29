import * as T from 'three'

// The construction batches remain static in the town view. Only a specimen
// in the gallery or an animated GLB gets scene nodes for its moving pieces.
export function hasMotion(root) {
  let available = false
  root.traverse((o) => {
    if (o.geometry?.userData.rotors?.length) available = true
  })
  return available
}

function sliceFaces(geometry, ranges) {
  const result = new T.BufferGeometry()
  const count = ranges.reduce((n, [start, end]) => n + end - start, 0)
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const { array, itemSize, normalized } = a
    const data = new array.constructor(count * itemSize)
    let at = 0
    for (const [start, end] of ranges) {
      data.set(array.subarray(start * itemSize, end * itemSize), at)
      at += (end - start) * itemSize
    }
    result.setAttribute(name, new T.BufferAttribute(data, itemSize, normalized))
  }
  return result
}

// All transforms are rigid in the finished model. The specimen mesh's own
// scale is below the axle, never applied to the rotating coordinate system.
// Several finishes on one rotor share an anchor and one animation channel.
export function rigModel(root) {
  const meshes = [],
    joints = [],
    byParent = new Map()
  root.traverse((o) => {
    if (o.isMesh && o.geometry.userData.rotors?.length) meshes.push(o)
  })
  for (const mesh of meshes) {
    const parent = mesh.parent
    if (!byParent.has(parent)) byParent.set(parent, new Map())
    const anchors = byParent.get(parent)
    const geometry = mesh.geometry
    const count = geometry.attributes.position.count
    const fixed = []
    mesh.updateMatrix()
    let cursor = 0
    for (const { start, end, pivot, axis, rpm } of geometry.userData.rotors) {
      if (
        geometry.index ||
        start < cursor ||
        start % 3 !== 0 ||
        end % 3 !== 0 ||
        end <= start ||
        end > count ||
        !Number.isInteger(rpm) ||
        !rpm ||
        rpm % 3 ||
        ![...axis, ...pivot].every(Number.isFinite) ||
        !Math.hypot(...axis)
      )
        throw Error('转轴参数与模型不匹配。')
      if (start > cursor) fixed.push([cursor, start])
      cursor = end
      const key = JSON.stringify([mesh.matrix.elements, pivot, axis, rpm])
      let node = anchors.get(key)
      if (!node) {
        node = new T.Group()
        node.name = 'Rotor_' + (joints.length + 1)
        node.position.set(...pivot).applyMatrix4(mesh.matrix)
        parent.add(node)
        const direction = new T.Vector3(...axis).transformDirection(mesh.matrix)
        joints.push({ node, axis: direction, rpm })
        anchors.set(key, node)
      }
      const piece = new T.Mesh(sliceFaces(geometry, [[start, end]]), mesh.material)
      piece.name = mesh.name
      piece.castShadow = mesh.castShadow
      piece.receiveShadow = mesh.receiveShadow
      piece.quaternion.copy(mesh.quaternion)
      piece.scale.copy(mesh.scale)
      piece.position.copy(mesh.position).sub(node.position)
      node.add(piece)
    }
    if (cursor < count) fixed.push([cursor, count])
    if (fixed.length) mesh.geometry = sliceFaces(geometry, fixed)
    else parent.remove(mesh)
    geometry.dispose()
  }
  return joints
}

const radiansPerSecond = Math.PI / 30
export function poseMotion(joints, seconds) {
  for (const { node, axis, rpm } of joints) {
    node.quaternion.setFromAxisAngle(axis, rpm * radiansPerSecond * seconds)
  }
}

// Multiples of 3 rpm close after 20 s. A quarter turn between keys permits
// exact spherical interpolation, including reverse and multi-turn motion.
export function motionClip(joints) {
  if (!joints.length) return null
  const duration = 20
  const tracks = joints.map(({ node, axis, rpm }) => {
    const steps = (4 * Math.abs(rpm)) / 3
    const times = [],
      values = []
    const q = new T.Quaternion()
    for (let i = 0; i <= steps; i++) {
      const t = (duration * i) / steps
      times.push(t)
      q.setFromAxisAngle(axis, t * rpm * radiansPerSecond).toArray(values, 4 * i)
    }
    return new T.QuaternionKeyframeTrack(node.uuid + '.quaternion', times, values)
  })
  return new T.AnimationClip('Mechanisms', duration, tracks)
}
