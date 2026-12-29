import * as T from 'three'
import { modelFor } from './town-kit.js'

// A sampled crossing of two surface meshes is evidence to inspect. A shaft
// seated in its bearing or a paddle entering water may be intentional.
// Coplanar contact, containment and events between samples are not tested.
const epsilon = 1e-5
const v = () => new T.Vector3()

// Both triangles have to straddle the opposite plane. Project the two cut
// segments onto the common line, and test for a positive overlap there.
function segment(tri, plane, dir) {
  const points = [tri.a, tri.b, tri.c]
  const d = points.map((p) => plane.distanceToPoint(p))
  if (Math.max(...d) < epsilon || Math.min(...d) > -epsilon) return
  const ends = []
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3
    if (d[i] === 0) ends.push(points[i].dot(dir))
    if (d[i] * d[j] < 0) {
      const t = d[i] / (d[i] - d[j])
      ends.push(points[i].dot(dir) * (1 - t) + points[j].dot(dir) * t)
    }
  }
  if (ends.length === 2) return ends.sort((a, b) => a - b)
}

function cross(a, b) {
  if (!a.box.intersectsBox(b.box)) return false
  const dir = v().crossVectors(a.plane.normal, b.plane.normal)
  if (dir.lengthSq() < 1e-12) return false
  dir.normalize()
  const ab = segment(a.triangle, b.plane, dir)
  if (!ab) return false
  const ba = segment(b.triangle, a.plane, dir)
  return !!ba && Math.min(ab[1], ba[1]) - Math.max(ab[0], ba[0]) > epsilon
}

// Split once in model space. Lazily transform only the visited branches,
// and cache each transformed node for all pairs at the same time sample.
function hierarchy(faces) {
  const bounds = new T.Box3()
  for (const face of faces) bounds.union(face.bounds)
  if (faces.length <= 6) return { bounds, box: new T.Box3(), faces }
  const { x, y, z } = bounds.getSize(v())
  const k = x > y ? (x > z ? 'x' : 'z') : y > z ? 'y' : 'z'
  faces.sort((a, b) => a.bounds.min[k] + a.bounds.max[k] - (b.bounds.min[k] + b.bounds.max[k]))
  const half = faces.length >> 1
  return {
    bounds,
    box: new T.Box3(),
    left: hierarchy(faces.slice(0, half)),
    right: hierarchy(faces.slice(half)),
  }
}
function update(node, pose) {
  if (node.last === pose.frame) return
  node.last = pose.frame
  node.box.copy(node.bounds).applyMatrix4(pose.matrix)
  if (node.original) {
    const a = node.triangle.copy(node.original)
    for (const p of [a.a, a.b, a.c]) p.applyMatrix4(pose.matrix)
    a.getPlane(node.plane)
  }
}

function intersects(a, b, pa, pb, budget) {
  if (--budget.remaining < 0) throw Error('检查的三角面过多，请拆分图纸或简化重叠构件。')
  update(a, pa)
  update(b, pb)
  if (!a.box.intersectsBox(b.box)) return false
  if (!a.faces) return intersects(a.left, b, pa, pb, budget) || intersects(a.right, b, pa, pb, budget)
  if (!b.faces) return intersects(a, b.left, pa, pb, budget) || intersects(a, b.right, pa, pb, budget)
  for (const f of a.faces) {
    update(f, pa)
    if (!b.box.intersectsBox(f.box)) continue
    for (const g of b.faces) {
      update(g, pb)
      if (cross(f, g)) return true
    }
  }
  return false
}

function partMesh(row, style, theme) {
  const model = modelFor(theme, { style, replace: true, parts: [row] })
  const faces = []
  model.updateMatrixWorld()
  model.traverse((mesh) => {
    if (!mesh.isMesh) return
    const { geometry, material } = mesh
    const vertex = geometry.attributes.position,
      index = geometry.index
    const read = (i) =>
      v()
        .fromBufferAttribute(vertex, index ? index.getX(i) : i)
        .applyMatrix4(mesh.matrixWorld)
    for (let i = 0; i < (index?.count ?? vertex.count); i += 3) {
      const original = new T.Triangle(read(i), read(i + 1), read(i + 2))
      if (original.getArea() <= 1e-12) continue
      const bounds = new T.Box3().setFromPoints([original.a, original.b, original.c])
      faces.push({
        original,
        bounds,
        box: new T.Box3(),
        triangle: new T.Triangle(),
        plane: new T.Plane(),
      })
    }
    geometry.dispose()
    material.dispose()
  })
  return hierarchy(faces)
}

function poseAt(r) {
  const pose = { frame: 0, matrix: new T.Matrix4() }
  if (!r) return pose
  const axis = v()
  axis[r.axis] = 1
  const p = v().fromArray(r.pivot).multiplyScalar(0.01)
  const back = new T.Matrix4().makeTranslation(-p.x, -p.y, -p.z)
  pose.turn = (frame, t) => {
    pose.frame = frame
    pose.matrix
      .makeRotationAxis(axis, (r.rpm * Math.PI * t) / 30)
      .setPosition(p)
      .multiply(back)
  }
  return pose
}

// The sample count is prime so all legal speeds (1 to 20 revolutions per
// loop, or a relative speed up to 40) sample distinct angles. Yield after
// each step so the UI can schedule work in small batches or stop early.
export function* motionSweep(plan, report) {
  const samples = 127
  const budget = { remaining: 10000000 }
  for (const [index, b] of plan.buildings.entries()) {
    if (!b.rotors?.length) continue
    const fixed = poseAt()
    const axes = b.rotors.map(poseAt)
    const byIndex = new Map()
    for (const [i, r] of b.rotors.entries()) for (const n of r.parts) byIndex.set(n - 1, axes[i])
    const objects = b.parts.map((row, i) => ({
      row,
      pose: byIndex.get(i) ?? fixed,
      tree: partMesh(row, plan.style ?? 'storybook', plan.theme),
    }))
    const pairs = []
    for (const [i, a] of objects.entries())
      for (let j = i + 1; j < objects.length; j++) {
        const b = objects[j]
        if (a.pose !== b.pose) pairs.push({ a, b, i, j, hits: 0 })
      }
    for (let frame = 0; frame < samples; frame++) {
      const seconds = (20 * frame) / samples
      for (const pose of axes) pose.turn(frame, seconds)
      for (const pair of pairs) {
        const { a, b } = pair
        if (!intersects(a.tree, b.tree, a.pose, b.pose, budget)) continue
        if (!pair.hits) pair.first = Number(seconds.toFixed(3))
        pair.hits++
      }
      yield { building: index + 1, sample: frame + 1, samples }
    }
    for (const { a, b: other, i, j, hits, first } of pairs) {
      if (!hits) continue
      report.push({
        building: index + 1,
        id: b.id,
        parts: [i + 1, j + 1],
        firstSeconds: first,
        hits,
        samples,
        type: [a.row[8], other.row[8]].includes('water')
          ? 'water'
          : hits === samples
            ? 'continuous'
            : 'intermittent',
      })
    }
  }
}
