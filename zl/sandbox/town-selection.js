import * as T from 'three'
import { modelFor } from './town-kit.js'

// The same mesh can contain dozens of discontiguous walls, windows or
// blocks. Use the actual triangle hit, not a box that covers their holes.
export function selectableModel(theme, building) {
  const spans = []
  const model = modelFor(theme, building, (i, mesh, start, count) => {
    spans[i] = { mesh, start, count }
  })
  const meshes = []
  model.traverseVisible((o) => {
    if (o.isMesh) meshes.push(o)
  })
  model.updateMatrixWorld(true)
  const frame = new T.Group()
  const vertex = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const ray = new T.Raycaster()
  let isolated
  function pick(camera, x, y) {
    ray.setFromCamera({ x, y }, camera)
    const hit = ray.intersectObjects(
      meshes.filter((m) => m.visible),
      false,
    )[0]
    if (!hit) return -1
    const first = hit.faceIndex * 3
    return spans.findIndex(
      ({ mesh, start, count }) => mesh === hit.object && first >= start && first < start + count,
    )
  }
  function select(index, isolate) {
    const { mesh, start, count } = spans[index]
    if (isolated) {
      for (const m of meshes) m.visible = true
      isolated.geometry.setDrawRange(0, Infinity)
      isolated = null
    }
    const geo = mesh.geometry
    if (isolate) {
      isolated = mesh
      for (const m of meshes) m.visible = m === mesh
      geo.setDrawRange(start, count)
    }
    const bounds = new T.Box3()
    const local = new T.Box3()
    const angle = ((building.parts[index][9] ?? 0) * Math.PI) / 180
    const inverse = new T.Matrix4().makeRotationY(-angle)
    for (let n = start; n < start + count; n++) {
      vertex.fromBufferAttribute(geo.attributes.position, geo.index?.getX(n) ?? n)
      bounds.expandByPoint(vertex)
      local.expandByPoint(vertex.applyMatrix4(inverse))
    }
    if (!frame.parent) {
      // A two-tone corner frame stays readable on bright stone and dark roofs.
      for (const [i, color] of [0x103f40, 0xffce3a].entries()) {
        const points = [],
          corners = []
        for (const x of [-1, 1])
          for (const y of [-1, 1])
            for (const z of [-1, 1]) {
              const p = new T.Vector3(x, y, z).multiplyScalar(0.5)
              corners.push(p)
              for (const axis of ['x', 'y', 'z']) {
                const q = p.clone()
                q[axis] *= 0.61
                points.push(p, q)
              }
            }
        const material = new T.LineBasicMaterial({
          color,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
        })
        const line = new T.LineSegments(new T.BufferGeometry().setFromPoints(points), material)
        line.renderOrder = 30 + i
        const dot = new T.Points(
          new T.BufferGeometry().setFromPoints(corners),
          new T.PointsMaterial({
            color,
            size: i ? 4 : 7,
            sizeAttenuation: false,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            toneMapped: false,
          }),
        )
        dot.renderOrder = 32 + i
        frame.add(line, dot)
      }
      model.add(frame)
    }
    // The bounds and helper are in local building coordinates. The root
    // rotates both when the complete plot has a quarter turn.
    frame.rotation.y = angle
    local.getCenter(frame.position).applyAxisAngle(up, angle)
    const size = local.getSize(new T.Vector3())
    frame.children.forEach((edge, i) => edge.scale.copy(size).addScalar(i === 0 ? 0.054 : 0.03))
    frame.visible = !isolate
    return bounds.applyMatrix4(mesh.matrixWorld)
  }
  return { model, pick, select }
}
