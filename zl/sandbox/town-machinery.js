import * as T from 'three'

export const machineryParts = Object.freeze(['axle', 'rim', 'impeller'])
const tau = Math.PI * 2
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const polar = (a, r, z) => [r * Math.cos(a), r * Math.sin(a), z]

// Keep the same first corner for transitions between different ring sizes.
const faceLoop = (loop, sign) => (sign > 0 ? loop : [loop[0], ...loop.slice(1).reverse()])

// Round toward the axis. Nearest-Float32 rounding can otherwise push a
// diagonal tip just beyond its specified ellipse, even at small sizes.
function inside(v) {
  const f = Math.fround(v)
  return Math.abs(f) > Math.abs(v) ? Math.fround(f * (1 - 2 ** -24)) : f
}

// All surfaces are designed around the Z axis, pointing towards the viewer.
// Apply the three independent dimensions before generating flat normals.
function surface(w, h, d) {
  const xyz = [],
    rgb = []
  function vert([x, y, z], v) {
    xyz.push(inside(x * w * 0.5), inside(y * h * 0.5), inside(z * d * 0.5))
    rgb.push(v, v, v)
  }
  function tri(a, b, c, tone = 1) {
    vert(a, tone)
    vert(b, tone)
    vert(c, tone)
  }
  function quad(a, b, c, d, tone = 1) {
    tri(a, b, c, tone)
    tri(a, c, d, tone)
  }
  function join(a, b, tone = 1) {
    // Reduce the segment count at the flats of a nut or a drive stud.
    // Each step advances exactly one boundary edge, avoiding T-junctions.
    const n = a.length,
      m = b.length
    if (m !== n) {
      let i = 0,
        j = 0
      while (i < n || j < m) {
        if (j === m || (i < n && (i + 0.5) * m <= (j + 0.5) * n)) {
          tri(a[i % n], a[(i + 1) % n], b[j % m], tone)
          i++
        } else {
          tri(a[i % n], b[(j + 1) % m], b[j % m], tone)
          j++
        }
      }
      return
    }
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      quad(a[i], a[j], b[j], b[i], typeof tone === 'function' ? tone(i) : tone)
    }
  }
  function cap(loop, center, tone) {
    for (let i = 0; i < loop.length; i++) tri(center, loop[i], loop[(i + 1) % loop.length], tone)
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    g.computeVertexNormals()
    return g
  }
  return { tri, quad, join, cap, finish }
}

function axle(mesh, style) {
  const tech = style === 'tech',
    real = style === 'real'
  const bolts = tech ? 6 : real ? 8 : 4,
    k = real ? 3 : 4,
    n = k * bolts
  const ring = (r, z) => seq(n, (i) => polar((tau * i) / n, r, z))
  // Back and front flanges meet the stepped shaft along a shared fillet.
  const shaft = tech ? 0.36 : real ? 0.313 : 0.425
  const face = tech ? 0.761 : real ? 0.81 : 0.737
  // Axial profile rows contain radius, distance from the equator and
  // shade. Fasteners can also specify a different number of flats.
  const half =
    style === 'storybook'
      ? [
          [shaft, 0.396, 0.98],
          [0.526, 0.469, 0.42],
          [0.87, 0.476, 0.63],
          [0.954, 0.505, 0.97],
          [1, 0.579, 0.81],
          [1, face - 0.083, 0.98],
          [0.919, face],
        ]
      : [
          [shaft, 0.396, 0.93],
          [shaft + 0.103, 0.492, 0.45],
          [0.893, 0.492, 0.81],
          [1, 0.561, 0.67],
          [1, face - 0.053, 0.96],
          [0.919, face],
        ]
  const scale = tech ? 1.16 : real ? 1 : 1.21
  const levels = tech
    ? [
        [0.152, face, 0.86],
        [0.129, face + 0.087, 0.42],
        [0.086, face + 0.061, 0.49],
      ]
    : real
      ? [
          [0.153, face, 0.57, 6],
          [0.142, 0.842, 0.81, 6],
          [0.112, 0.853, 0.99, 6],
          [0.112, 0.937, 0.69, 6],
        ]
      : [
          [0.153, face, 0.69],
          [0.153, 0.803, 0.91],
          [0.103, 0.837, 0.51],
          [0.096, 0.921, 0.88],
          [0.067, 0.947, 0.99],
        ]
  const boss = tech
    ? [
        [0.409, 0.817, 0.48],
        [0.382, 0.839, 0.91],
        [0.357, 0.951, 0.65],
        [0.307, 1, 0.99],
      ]
    : real
      ? [
          [0.411, face + 0.055, 0.51],
          [shaft, 0.959, 0.89],
          [shaft * 0.84, 1, 0.99],
        ]
      : [
          [0.427, 0.811, 0.42],
          [0.402, 0.894, 0.99],
          [0.337, 0.921, 0.61],
          [0.291, 0.989, 0.86],
          [0.252, 1, 0.98],
        ]
  mesh.join(ring(shaft, -0.396), ring(shaft, 0.396), 0.64)
  for (const sign of [-1, 1]) {
    let prev
    for (let i = 0; i < half.length; i++) {
      const [r, z] = half[i]
      const next = ring(r, z * sign)
      if (tech && r === 1) {
        for (let j = 1; j < n; j += 2) next[j] = polar((tau * j) / n, 0.941, z * sign)
      }
      if (prev) {
        const tone = (j) => half[i - 1][2] * (tech && r === 1 && j % 4 === 1 ? 0.56 : 1)
        if (sign === 1) mesh.join(prev, next, tone)
        else mesh.join(next, prev, tone)
      }
      prev = next
    }
    const outer = prev
    const inner = ring(0.462, face * sign)
    // Each cell of the flange transitions directly into the bolt head.
    // Keep the same boundary on the two adjoining cells, including the
    // radial edge between them. No detached or coplanar overlays.
    for (let i = 0; i < bolts; i++) {
      const at = (j) => (i * k + j) % n
      const a = ((i + 0.5) * tau) / bolts
      const [x, y] = polar(a, 0.683, 0)
      const cell = [...seq(k + 1, (j) => outer[at(j)]), ...seq(k + 1, (j) => inner[at(k - j)])]
      let prev = faceLoop(cell, sign)
      for (const [r, z, tone, sides = cell.length] of levels) {
        const raw = seq(sides, (j) => {
          const phase = real ? ((j - 1) * tau) / sides : ((j - k * 0.5) * tau) / cell.length
          const [u, v] = polar(a + phase, r * scale, 0)
          return [x + u, y + v, z * sign]
        })
        const next = faceLoop(raw, sign)
        mesh.join(prev, next, tone)
        prev = next
      }
      mesh.cap(prev, [x, y, sign * levels.at(-1)[1]], tech ? 0.3 : 0.95)
    }
    prev = faceLoop(inner, sign)
    for (const [r, z, tone] of boss) {
      const loop =
        tech && z > 0.9
          ? seq(n, (j) => {
              const flat = Math.cos(Math.PI / 6) / Math.cos((((j % 4) - 2) * tau) / n)
              return polar((j * tau) / n, r * flat, z * sign)
            })
          : ring(r, z * sign)
      const next = faceLoop(loop, sign)
      mesh.join(prev, next, tone)
      prev = next
    }
    mesh.cap(prev, [0, 0, sign], 0.78)
  }
}

function rim(mesh, style) {
  const tech = style === 'tech',
    real = style === 'real'
  const n = 48
  // A closed annular section, with a straight bore for the spoke seats.
  // The pads are part of the tyre profile and share the sidewall seams.
  const half = tech
    ? [
        [0.82, 0, 0.44],
        [0.82, 0.774, 0.81],
        [0.834, 0.972, 1],
        [0.869, 1, 0.66],
        [0.887, 0.678, 0.41],
        [0.927, 0.678, 0.81],
        [0.941, 0.946, 0.97],
        [0.987, 0.946, 0.69],
        [1, 0.816, 0.94],
      ]
    : real
      ? [
          [0.82, 0, 0.56],
          [0.82, 0.846, 0.8],
          [0.839, 0.946, 0.92],
          [0.861, 0.946, 0.6],
          [0.872, 0.736, 0.54],
          [0.929, 0.736, 0.82],
          [0.943, 1, 0.98],
          [0.979, 1, 0.77],
          [1, 0.664, 0.86],
        ]
      : [
          [0.82, 0, 0.55],
          [0.82, 0.648, 0.78],
          [0.836, 0.915, 0.98],
          [0.874, 1, 0.81],
          [0.929, 1, 0.73],
          [0.973, 0.819, 0.99],
          [1, 0.491, 0.84],
        ]
  for (const sign of [-1, 1]) {
    let prev
    for (let i = 0; i <= half.length; i++) {
      const [r, z] = half[i] ?? [1, 0]
      const loop = seq(n, (j) => {
        if (tech) {
          const groove = j % 4 < 2 ? 0 : 1
          return polar(
            (tau * j) / n,
            r - (r > 0.93 ? 0.024 * groove : 0),
            sign * z * (r > 0.93 ? 1 - 0.157 * groove : 1),
          )
        }
        if (real) return polar((tau * j) / n, r, z * sign)
        const q = j % 6
        const a = ((Math.floor(j / 6) + [0, 0.091, 0.159, 0.5, 0.841, 0.909][q]) * tau) / 8
        const strap = q === 0 || q === 1 || q === 5
        return polar(a, r - (strap || r < 0.94 ? 0 : 0.026), z * sign * (strap ? 1 : 0.791))
      })
      if (prev) {
        const tone = (j) =>
          half[i - 1][2] *
          (tech
            ? j % 4 === 2
              ? 0.52
              : 1
            : real
              ? j % 6 === 0
                ? 0.89
                : 1
              : [0.61, 0.37, 0.97, 0.94, 0.37, 0.61][j % 6])
        if (sign === 1) mesh.join(loop, prev, tone)
        else mesh.join(prev, loop, tone)
      }
      prev = loop
    }
  }
}

function impeller(mesh, style) {
  const tech = style === 'tech',
    real = style === 'real'
  const blades = tech ? 12 : real ? 8 : 4
  const pitch = tau / blades,
    n = blades * 3
  const hub = tech ? 0.391 : real ? 0.287 : 0.336
  const offset = pitch * (tech ? -0.224 : real ? -0.374 : 0.203)
  const ring = (r, z) => seq(n, (j) => polar(offset + (pitch * (j - 1)) / 3, r, z))
  const back = ring(hub, -0.338),
    front = ring(hub, 0.338)
  // The angular sweep and half-chord are fractions of one blade pitch.
  // Rows give radius, sweep, half-chord, axial rise, half-thickness, shade.
  const profile = tech
    ? [
        [0.455, -0.217, 0.29, 0.231, 0.104, 0.55],
        [0.549, -0.151, 0.281, 0.333, 0.087, 0.87],
        [0.839, -0.06, 0.337, 0.517, 0.075, 0.69],
        [0.884, -0.043, 0.344, 0.528, 0.073, 0.41],
        [0.963, -0.009, 0.338, 0.526, 0.071, 0.99],
        [1, 0, 0.281, 0.497, 0.049, 0.83],
      ]
    : real
      ? [
          [0.427, -0.336, 0.313, 0.409, 0.076, 0.76],
          [0.631, -0.236, 0.369, 0.506, 0.061, 0.93],
          [0.789, -0.137, 0.411, 0.504, 0.048, 0.89],
          [0.928, -0.042, 0.417, 0.43, 0.039, 0.61],
          [1, 0, 0.346, 0.343, 0.033, 0.98],
        ]
      : [
          [0.431, 0.182, 0.274, 0.207, 0.116, 0.67],
          [0.589, 0.154, 0.259, 0.377, 0.076, 0.9],
          [0.78, 0.09, 0.303, 0.406, 0.079, 0.84],
          [0.912, 0.035, 0.299, 0.422, 0.092, 0.94],
          [0.954, 0.021, 0.281, 0.414, 0.081, 0.61],
          [1, 0, 0.214, 0.376, 0.058, 0.98],
        ]
  const chord = tech ? 3 : 5
  const nose = tech
    ? [
        [1.048, 0.394, 0.93],
        [1.056, 0.519, 0.57],
        [0.957, 0.618, 0.98],
        [0.769, 0.917, 0.61],
        [0.718, 0.96, 0.98],
      ]
    : real
      ? [
          [1.048, 0.394, 0.93],
          [1.056, 0.519, 0.57],
          [0.951, 0.612, 0.98],
          [0.83, 0.659, 0.61],
          [0.81, 0.819, 0.84],
          [0.614, 0.874, 0.95],
          [0.451, 0.874, 0.37],
          [0.419, 0.947, 0.66],
          [0.342, 1, 0.98],
        ]
      : [
          [1.039, 0.389, 0.89],
          [1.091, 0.497, 0.67],
          [1.091, 0.562, 0.83],
          [0.894, 0.678, 0.96],
          [0.701, 0.752, 0.97],
          [0.507, 0.773, 0.71],
          [0.483, 0.882, 0.42],
          [0.391, 0.977, 0.86],
          [0.309, 1, 0.99],
        ]
  // Leave two facets per blade open at the hub. The root of the blade
  // reuses all six vertices, so the skin stays watertight at both faces.
  for (let i = 0; i < blades; i++) {
    const j = i * 3,
      k = (j + 3) % n
    mesh.quad(back[j + 2], back[k], front[k], front[j + 2], 0.46)
    let prev = [back[j], back[j + 1], back[j + 2], front[j + 2], front[j + 1], front[j]]
    for (const [radius, sweep, span, rise, thick, shade] of profile) {
      const next = seq(2 * chord, (j) => {
        const k = j < chord ? j : 2 * chord - 1 - j
        const u = (2 * k) / (chord - 1) - 1
        const camber = (1 - u * u) * (real ? 0.079 : 0.105)
        const z = (tech ? -1 : 1) * u * rise + (j < chord ? -thick : thick) + camber
        const clip = radius === 1 ? u * u * (u < 0 ? 0.023 : 0.014) : 0
        return polar((i + sweep + span * u) * pitch, radius - clip, z)
      })
      if (prev.length !== next.length) {
        // Add the camber gradually from the three-point blade root. Each
        // root edge spans two curved segments of the next cross section.
        for (const face of [0, 1]) {
          const a = face * 3,
            b = face * chord
          for (let j = 0; j < 2; j++) {
            const u = prev[a + j],
              v = prev[a + j + 1],
              k = b + 2 * j
            const tone = shade * (face ? 1 : 0.77)
            mesh.tri(u, v, next[k + 1], tone)
            mesh.tri(u, next[k + 1], next[k], tone)
            mesh.tri(v, next[k + 2], next[k + 1], tone)
          }
          const end = (face + 1) % 2
          mesh.quad(prev[a + 2], prev[end * 3], next[end * chord], next[b + chord - 1], shade * 0.53)
        }
      } else {
        mesh.join(prev, next, (j) => shade * ((j + 1) % chord === 0 ? 0.53 : j < chord ? 0.77 : 1))
      }
      prev = next
    }
    for (let j = 0; j < chord - 1; j++) {
      const k = 2 * chord - 1 - j
      mesh.quad(prev[j], prev[j + 1], prev[k - 1], prev[k], 0.74)
    }
  }
  for (const sign of [-1, 1]) {
    let prev = faceLoop(sign === 1 ? front : back, sign)
    for (const [r, z, tone] of nose) {
      const loop = ring(hub * r, z * sign)
      if (tech && z > 0.84) {
        for (let j = 0; j < n; j += 3)
          loop[j] = polar(offset + (pitch * (j - 1)) / 3, hub * r * 0.916, z * sign)
      }
      const next = faceLoop(loop, sign)
      mesh.join(prev, next, tone)
      prev = next
    }
    if (tech) {
      for (const [r, z, tone] of [
        [0.46, 0.881, 0.38],
        [0.402, 1, 0.86],
      ]) {
        const loop = seq(6, (j) => polar(offset - pitch / 3 + (tau * j) / 6, hub * r, z * sign))
        const next = faceLoop(loop, sign)
        mesh.join(prev, next, tone)
        prev = next
      }
    }
    mesh.cap(prev, [0, 0, sign], tech ? 0.98 : 0.86)
  }
}

// Width, height and depth are full sizes in metres. The origin is the
// centre of the axle, with the face of the wheel toward positive Z.
export function craftMachine(kind, style, width, height, depth) {
  if (!machineryParts.includes(kind)) throw new Error('未知机械构件。')
  if (!['storybook', 'real', 'tech'].includes(style)) throw new Error('未知建筑风格。')
  if (![width, height, depth].every((x) => Number.isFinite(x) && x > 0)) throw new Error('构件尺寸必须是正数。')
  const mesh = surface(width, height, depth)
  if (kind === 'axle') axle(mesh, style)
  else if (kind === 'rim') rim(mesh, style)
  else impeller(mesh, style)
  return mesh.finish()
}
