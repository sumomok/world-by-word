import * as T from 'three'

// Move a triangle vertically downwards without sampling time. On each
// separating axis the projected intervals overlap over a single range of
// travel. The intersection of those ranges gives the first surface contact.
const fuzz = 2e-7
const axis = new T.Vector3()
function prepare(face) {
  if (!face.sweepEdges) {
    const { a, b, c } = face.original
    face.sweepEdges = [b.clone().sub(a), c.clone().sub(b), a.clone().sub(c)]
    face.sweepNormal = face.original.getNormal(new T.Vector3())
  }
}
function impact(a, b, limit) {
  prepare(a)
  prepare(b)
  const left = a.original,
    right = b.original
  let lo = 0,
    hi = limit
  function clip(n) {
    const norm = n.length()
    if (norm < 1e-13) return true
    const ax = left.a.dot(n),
      ay = left.b.dot(n),
      az = left.c.dot(n)
    const bx = right.a.dot(n),
      by = right.b.dot(n),
      bz = right.c.dot(n)
    const low = Math.min(ax, ay, az) - Math.max(bx, by, bz)
    const high = Math.max(ax, ay, az) - Math.min(bx, by, bz)
    const pad = fuzz * norm
    if (Math.abs(n.y) < 1e-12 * norm) return low <= pad && high >= -pad
    const start = (low - pad) / n.y,
      end = (high + pad) / n.y
    lo = Math.max(lo, Math.min(start, end))
    hi = Math.min(hi, Math.max(start, end))
    return lo <= hi
  }
  if (!clip(a.sweepNormal) || !clip(b.sweepNormal)) return Infinity
  for (const e of a.sweepEdges) {
    for (const f of b.sweepEdges) if (!clip(axis.crossVectors(e, f))) return Infinity
  }
  // The planes may be parallel or coincident. Include in-plane edge
  // normals too, so that an opening in a roof or railing stays open.
  for (const face of [a, b])
    for (const e of face.sweepEdges) if (!clip(axis.crossVectors(e, face.sweepNormal))) return Infinity
  return lo
}
function separate(a, b, limit) {
  return (
    a.min.x > b.max.x + fuzz ||
    b.min.x > a.max.x + fuzz ||
    a.min.z > b.max.z + fuzz ||
    b.min.z > a.max.z + fuzz ||
    a.max.y < b.min.y - fuzz ||
    a.min.y - b.max.y > limit + fuzz
  )
}
function sweep(a, b, limit, budget) {
  if (--budget.nodes < 0) return NaN
  if (separate(a.bounds, b.bounds, limit)) return Infinity
  if (!a.faces) {
    const left = sweep(a.left, b, limit, budget)
    if (Number.isNaN(left)) return left
    return Math.min(left, sweep(a.right, b, Math.min(left, limit), budget))
  }
  if (!b.faces) {
    const left = sweep(a, b.left, limit, budget)
    if (Number.isNaN(left)) return left
    return Math.min(left, sweep(a, b.right, Math.min(left, limit), budget))
  }
  let best = Infinity
  for (const f of a.faces)
    for (const g of b.faces) {
      if (separate(f.bounds, g.bounds, Math.min(limit, best))) continue
      if (--budget.pairs < 0) return NaN
      best = Math.min(best, impact(f, g, Math.min(limit, best)))
    }
  return best
}

// Stay on the integer-centimetre grid, keep the group rigid and never
// tunnel through a smaller obstacle to reach a more convenient landing.
export function landing(group, fixed, objects, budget) {
  const moved = new Set(group)
  let distance = Infinity,
    from,
    to = 'ground'
  for (const i of group) {
    const bottom = objects[i].bounds.min.y
    if (bottom < distance) {
      distance = bottom
      from = i
    }
  }
  for (const i of group)
    for (let j = 0; j < objects.length; j++) {
      if (!objects[j] || moved.has(j)) continue
      const d = sweep(objects[i], objects[j], distance, budget)
      if (Number.isNaN(d)) return { reason: '表面过多，请拆分后检查。' }
      if (d < distance - fuzz * 2) {
        distance = d
        from = i
        to = j || 'base'
      }
    }
  if (typeof to === 'number' && !fixed.has(to)) return { reason: '下方另有悬空构件，请先处理下层。' }
  const cm = Math.round(distance * 100)
  // Float32 source vertices and the pad in the interval clipping produce
  // sub-millimetre noise. Permit a gap within contact tolerance but no
  // rounding up through a surface beyond the numerical error.
  const residual = distance - cm / 100
  if (cm < 1 || residual < -0.000002 || residual > 0.000098)
    return { reason: '首次接触处不在整厘米位置，请手动调整。' }
  return { cm, from, to }
}
