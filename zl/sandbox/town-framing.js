import * as T from 'three'

// Project the actual ridge, eaves and steps once when choosing a shot.
// A projected world box wastes much of the viewport above sloping roofs.
export function viewBounds(objects, orientation) {
  const inverse = new T.Matrix4().makeRotationFromQuaternion(orientation).transpose()
  const matrix = new T.Matrix4()
  const point = new T.Vector3()
  const bounds = new T.Box3()
  for (const root of objects) {
    root.updateWorldMatrix(true, true)
    root.traverseVisible((mesh) => {
      if (!mesh.isMesh) return
      matrix.multiplyMatrices(inverse, mesh.matrixWorld)
      const position = mesh.geometry.attributes.position
      for (let i = 0; i < position.count; i++)
        bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix))
    })
  }
  return bounds
}

// A zoom-in is shared by single-plot and multi-plot inspection. Account
// for asymmetric top and bottom toolbars in the camera's own up direction.
export function fitView(bounds, camera, hud, limits, group = false) {
  if (bounds.isEmpty()) return null
  const { width, height, top, bottom } = hud
  const h = Math.max(height, 1)
  const available = Math.max(0.1, 1 - (top + bottom) / h)
  const size = bounds.getSize(new T.Vector3())
  const span = camera.top - camera.bottom
  const fitH =
    (span * Math.min(group ? 0.69 : 0.74, available * (group ? 0.91 : 0.88))) /
    Math.max(group ? 3 : 2.5, size.y)
  const fitW =
    ((camera.right - camera.left) * (width < 500 ? 0.71 : group ? 0.81 : 0.74)) /
    Math.max(group ? 3 : 2.5, size.x)
  const zoom = T.MathUtils.clamp(Math.min(fitH, fitW), limits.minZoom, limits.maxZoom)
  const aim = bounds.getCenter(new T.Vector3())
  aim.y += (span * (top - bottom)) / (2 * h * zoom)
  return { zoom, target: aim.applyQuaternion(camera.quaternion) }
}

// Each cluster keeps its CPU matrices. Instance changes must also refresh
// the cached shadow pass, including when the camera stops after a single click.
export function vegetation(group) {
  const clusters = []
  const empty = new T.Matrix4().makeScale(0, 0, 0)
  group.userData.sightline = (blocks) => {
    let changed = false
    for (const tree of clusters) {
      const hide = !!blocks?.(tree.x, tree.z, tree.height)
      if (hide === tree.hidden) continue
      tree.hidden = hide
      changed = true
      for (const [mesh, i, matrix] of tree.parts) {
        mesh.setMatrixAt(i, hide ? empty : matrix)
        mesh.instanceMatrix.needsUpdate = true
      }
    }
    return changed
  }
  return (x, z, height) => {
    const cluster = { x, z, height, hidden: false, parts: [] }
    clusters.push(cluster)
    return cluster
  }
}
