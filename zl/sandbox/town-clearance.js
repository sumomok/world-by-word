import * as T from 'three'
import { modelFor } from './town-kit.js'
import { hasMotion } from './town-motion.js'
import { landing } from './town-landing.js'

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
  return modelTree(modelFor(theme, { style, replace: true, parts: [row] }))
}
function modelTree(model) {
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

// Find contacts in the actual mesh, including resting edges and coplanar
// patches. Triangle distance is attained on a vertex/face, edge/edge or at
// an edge which pierces the other face. Reported points stay in local space.
const tolerance = 0.0001 // 0.1 millimetre
const foot = v(),
  other = v(),
  aVec = v(),
  bVec = v(),
  delta = v(),
  ray = new T.Ray()
function boundGap(a, b) {
  const x = Math.max(a.min.x - b.max.x, b.min.x - a.max.x, 0)
  const y = Math.max(a.min.y - b.max.y, b.min.y - a.max.y, 0)
  const z = Math.max(a.min.z - b.max.z, b.min.z - a.max.z, 0)
  return x * x + y * y + z * z
}
function note(best, a, b) {
  const d = a.distanceToSquared(b)
  if (d < best.d) {
    best.d = d
    best.a.copy(a)
    best.b.copy(b)
  }
  return d <= tolerance * tolerance
}
function pierce(start, end, target, best) {
  ray.origin.copy(start)
  ray.direction.subVectors(end, start)
  const length = ray.direction.length()
  if (length < 1e-10) return false
  ray.direction.divideScalar(length)
  return (
    !!ray.intersectTriangle(target.a, target.b, target.c, false, foot) &&
    start.distanceToSquared(foot) <= length * length + 1e-14 &&
    note(best, foot, foot)
  )
}
function facesNear(a, b, best) {
  const p = [a.a, a.b, a.c],
    q = [b.a, b.b, b.c]
  for (let i = 0; i < 3; i++) {
    if (pierce(p[i], p[(i + 1) % 3], b, best) || pierce(q[i], q[(i + 1) % 3], a, best)) return true
    if (
      note(best, p[i], b.closestPointToPoint(p[i], foot)) ||
      note(best, a.closestPointToPoint(q[i], foot), q[i])
    )
      return true
  }
  // Endpoint minima, including parallel segments, were covered above.
  for (let i = 0; i < 3; i++) {
    aVec.subVectors(p[(i + 1) % 3], p[i])
    for (let j = 0; j < 3; j++) {
      bVec.subVectors(q[(j + 1) % 3], q[j])
      delta.subVectors(p[i], q[j])
      const aa = aVec.lengthSq(),
        bb = bVec.lengthSq(),
        ab = aVec.dot(bVec)
      const f = aa * bb - ab * ab
      if (f <= aa * bb * 1e-14) continue
      const da = delta.dot(aVec),
        db = delta.dot(bVec)
      const s = (ab * db - bb * da) / f,
        t = (aa * db - ab * da) / f
      if (
        s > 0 &&
        s < 1 &&
        t > 0 &&
        t < 1 &&
        note(best, foot.copy(p[i]).addScaledVector(aVec, s), other.copy(q[j]).addScaledVector(bVec, t))
      )
        return true
    }
  }
  return false
}
function closest(a, b, best, budget) {
  if (--budget.remaining < 0) throw Error('三角面之间的接触过多，请分开检查建筑。')
  if (boundGap(a.bounds, b.bounds) >= best.d) return false
  if (!a.faces) {
    const first = boundGap(a.left.bounds, b.bounds) < boundGap(a.right.bounds, b.bounds)
    return (
      closest(first ? a.left : a.right, b, best, budget) ||
      closest(first ? a.right : a.left, b, best, budget)
    )
  }
  if (!b.faces) {
    const first = boundGap(b.left.bounds, a.bounds) < boundGap(b.right.bounds, a.bounds)
    return (
      closest(a, first ? b.left : b.right, best, budget) ||
      closest(a, first ? b.right : b.left, best, budget)
    )
  }
  for (const f of a.faces)
    for (const g of b.faces)
      if (boundGap(f.bounds, g.bounds) < best.d && facesNear(f.original, g.original, best)) return true
  return false
}

const cm = (x) => Math.round(x * 10000) / 100
function nearestSupport(group, fixed, objects, budget) {
  const best = { d: Infinity, a: v(), b: v() }
  let from, to
  for (const i of group) {
    const tree = objects[i]
    // Use a real vertex on the lowest triangle rather than the box centre
    // which can be inside an opening or between two supporting posts.
    if (tree.bounds.min.y ** 2 < best.d) {
      let node = tree
      while (!node.faces)
        node = node.left.bounds.min.y <= node.right.bounds.min.y ? node.left : node.right
      const tri = node.faces.find((f) => f.bounds.min.y === tree.bounds.min.y).original
      const point = [tri.a, tri.b, tri.c].find((p) => p.y === tree.bounds.min.y)
      note(best, point, foot.set(point.x, 0, point.z))
      from = i
      to = 'ground'
    }
    for (const j of fixed) {
      const d = best.d
      closest(tree, objects[j], best, budget)
      if (best.d < d) {
        from = i
        to = j || 'base'
      }
    }
  }
  return {
    parts: group,
    from,
    to,
    gapCm: cm(Math.sqrt(best.d)),
    pointsCm: [best.a.toArray().map(cm), best.b.toArray().map(cm)],
  }
}

// This check measures geometric contact. Each row acts
// as one assembly. Intentional levitation and fully enclosed parts need review.
export function* assemblyScan(plan, report, town, { drops = false } = {}) {
  const sweepBudget = { nodes: 1800000, pairs: 250000 }
  const budget = { remaining: 5000000 }
  const style = plan.style ?? 'storybook'
  for (const [index, b] of plan.buildings.entries()) {
    if (!b.parts?.length) continue
    let moving = !!b.rotors
    const objects = [null],
      groups = []
    if (!b.replace) {
      const base = town?.buildings.find((x) => x.id === b.id)
      if (!base || town.id !== plan.theme) throw Error('装配检查需要匹配当前场景的建筑清单。')
      const model = modelFor(plan.theme, { ...base, style, variant: b.variant, accent: b.accent })
      if (drops && hasMotion(model)) moving = true
      objects[0] = modelTree(model)
    }
    const support = new Set(objects[0] ? [0] : [])
    const count = b.parts.length
    for (const [i, row] of b.parts.entries()) {
      const tree = partMesh(row, style, plan.theme)
      objects.push(tree)
      if (tree.bounds.min.y <= tolerance) support.add(i + 1)
      yield { building: index + 1, part: i + 1, total: count * 2 }
    }
    const loose = new Set(Array.from({ length: count }, (_, i) => i + 1).filter((i) => !support.has(i)))
    const best = { d: Infinity, a: v(), b: v() }
    let checked = 0
    function* grow(component) {
      for (const i of component) {
        for (const j of loose) {
          best.d = tolerance * tolerance * 1.00001
          if (closest(objects[i], objects[j], best, budget)) {
            component.add(j)
            loose.delete(j)
          }
        }
        if (i) yield { building: index + 1, part: count + ++checked, total: count * 2 }
      }
    }
    yield* grow(support)
    while (loose.size) {
      const i = loose.values().next().value
      loose.delete(i)
      const group = new Set([i])
      yield* grow(group)
      const issue = nearestSupport(
        [...group].sort((a, b) => a - b),
        support,
        objects,
        budget,
      )
      if (drops)
        issue.drop = moving
          ? { reason: '含有运动机构，请手动调整并复核运转。' }
          : landing(issue.parts, support, objects, sweepBudget)
      groups.push(issue)
    }
    report.push({
      building: index + 1,
      id: b.id,
      count,
      connected: count - groups.reduce((n, g) => n + g.parts.length, 0),
      groups,
    })
  }
}

// Run the ordinary contact check on the proposed position too. A triangle
// may just graze a slanted surface between integer centimetres. Expose a
// draft only when every moved part has a path to an anchored surface.
export function landedBuilding(plan, site, issue, town) {
  const building = plan.buildings[site]
  const cm = issue.drop?.cm
  if (!Number.isInteger(cm) || cm <= 0) throw Error(issue.drop?.reason ?? '此组无法整厘米落位。')
  const parts = building.parts.map((row, i) => {
    if (!issue.parts.includes(i + 1)) return row
    const moved = [...row]
    moved[3] -= cm
    if (moved[3] < 0) throw Error('落位后底高越界。')
    return moved
  })
  const next = { ...building, parts }
  const report = []
  for (const _ of assemblyScan({ ...plan, buildings: [next] }, report, town)) {
  }
  if (report[0].groups.some((g) => g.parts.some((n) => issue.parts.includes(n))))
    throw Error('复检未接上支撑面，请手动调整。')
  return next
}
