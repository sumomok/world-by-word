import * as T from 'three'

// A street can belong to several recipes. The layout already deduplicates
// these paths. Batch casings, coloured strokes and end caps in four draws.
export function routeOverlay(paths) {
  const root = new T.Group()
  if (!paths.length) return root
  const bar = new T.BoxGeometry()
  const point = new T.SphereGeometry(0.113, 10, 6)
  const layer = (geometry, outer, count, order) => {
    const m = new T.MeshBasicMaterial({
      color: outer ? 0x113c39 : 0xffffff,
      transparent: true,
      opacity: outer ? 0.94 : 1,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    const set = new T.InstancedMesh(geometry, m, count)
    set.renderOrder = order
    set.frustumCulled = false
    root.add(set)
    return set
  }
  const rim = layer(bar, true, paths.length, 2)
  const span = layer(bar, false, paths.length, 3)
  const cuffs = layer(point, true, paths.length * 2, 2)
  const caps = layer(point, false, paths.length * 2, 4)
  const cursor = new T.Object3D()
  const tone = new T.Color()
  for (const [i, path] of paths.entries()) {
    tone.set(path.color)
    span.setColorAt(i, tone)
    caps.setColorAt(2 * i, tone)
    caps.setColorAt(2 * i + 1, tone)
  }
  let previous = 0
  root.userData.fit = (zoom) => {
    const scale = Math.min(1, 1.62 / zoom)
    if (scale === previous) return
    previous = scale
    // At street level the architecture takes precedence. Depth testing
    // hides the segment behind a wall instead of painting the roof.
    for (const mesh of root.children) mesh.material.depthTest = zoom > 2.65
    for (const [i, { x, z, dx, dz }] of paths.entries()) {
      const length = 0.95 * Math.hypot(dx, dz)
      cursor.position.set(x, 0.245, z)
      cursor.rotation.y = -Math.atan2(dz, dx)
      cursor.scale.set(length, 0.041 * scale, 0.257 * scale)
      cursor.updateMatrix()
      rim.setMatrixAt(i, cursor.matrix)
      cursor.scale.z = 0.112 * scale
      cursor.updateMatrix()
      span.setMatrixAt(i, cursor.matrix)
      for (const side of [-1, 1]) {
        const j = 2 * i + (side > 0 ? 1 : 0)
        cursor.position.set(x + 0.475 * dx * side, 0.245, z + 0.475 * dz * side)
        cursor.scale.setScalar(1.56 * scale)
        cursor.updateMatrix()
        cuffs.setMatrixAt(j, cursor.matrix)
        cursor.scale.setScalar(scale)
        cursor.updateMatrix()
        caps.setMatrixAt(j, cursor.matrix)
      }
    }
    for (const mesh of root.children) mesh.instanceMatrix.needsUpdate = true
  }
  root.userData.fit(1)
  return root
}
