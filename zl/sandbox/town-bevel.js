import * as T from 'three'

// A single chamfer across each edge keeps the broad faces of a miniature
// readable. Normalized points are scaled into the requested box by the caller.
export function cutBox(inset) {
  const vertices = []
  function triangle(a, b, c) {
    const u = new T.Vector3().subVectors(b, a)
    const v = new T.Vector3().subVectors(c, a)
    const forward = u.cross(v).dot(a) > 0
    vertices.push(...a.toArray(), ...(forward ? b : c).toArray(), ...(forward ? c : b).toArray())
  }
  function face(a, b, c, d) {
    triangle(a, b, c)
    triangle(c, d, a)
  }
  const sides = [-1, 1]
  const point = (s, axis) =>
    new T.Vector3(...s.map((sign, i) => sign * (i === axis ? 0.5 : 0.5 - inset)))
  for (let axis = 0; axis < 3; axis++)
    for (const sign of sides) {
      const c = (s, t) => {
        const p = []
        p[axis] = sign
        p[(axis + 1) % 3] = s
        p[(axis + 2) % 3] = t
        return point(p, axis)
      }
      face(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1))
      for (const other of sides) {
        const corner = (end, i) => {
          const p = []
          p[axis] = sign
          p[(axis + 1) % 3] = other
          p[(axis + 2) % 3] = end
          return point(p, (axis + i) % 3)
        }
        face(corner(1, 0), corner(-1, 0), corner(-1, 1), corner(1, 1))
      }
    }
  for (const x of sides)
    for (const y of sides)
      for (const z of sides) {
        const s = [x, y, z]
        triangle(point(s, 0), point(s, 1), point(s, 2))
      }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.computeVertexNormals()
  return geometry
}
