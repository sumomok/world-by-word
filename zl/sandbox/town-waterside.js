import * as T from 'three'

const { PI, sin, cos } = Math
const tau = 2 * PI
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i))
const both = [-1, 1]
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)
const ico = new T.IcosahedronGeometry(1).attributes.position
// Normalize the three axial extents before placing feet or seated props.
const facetScale = 1 / Math.max(...ico.array)

// A vignette is one immutable pattern, including its shadow patches. Copies
// share all vertices, with independent placement matrices on the three passes.
function pattern(kind, theme, style) {
  const dune = theme === 'dune',
    tech = style === 'tech',
    real = style === 'real',
    paper = style === 'storybook'
  const bark = tech ? '#59443a' : real ? '#543126' : '#81432d'
  const wood = tech ? '#425469' : real ? '#855635' : '#b76235'
  const gold = tech ? '#e1a344' : '#eab25e',
    dark = tech ? '#142230' : '#352832'
  const red = tech ? '#dc482d' : real ? '#9d2927' : '#db3433'
  const cream = tech ? '#e8f1e8' : real ? '#dcc69a' : '#ffedb5'
  const jade = tech ? '#0b9e96' : real ? '#155d5d' : '#11857e'
  const blue = tech ? '#21448e' : real ? '#344b60' : '#246595'
  const green = real ? '#326736' : tech ? '#218365' : '#379849'
  const lime = real ? '#81923e' : tech ? '#7cbc55' : '#a2d349'
  const spring = real ? '#59873b' : tech ? '#51ae68' : '#68ba4b'
  const leaf = [green, lime, spring, green, spring]
  const rock = dune ? (real ? '#ab6234' : '#d98549') : real ? '#656858' : '#858989'
  // A leading ! sends the coloured lens to the night lighting pass.
  const light = tech ? '!#66fff4' : '!#ffc449'
  const batches = new Map()
  const dyes = new Map()
  let frame = new T.Matrix4()
  function local(x, y, z, fn, ry = 0, rx = 0, rz = 0, s = 1) {
    const parent = frame
    const m = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz, 'YXZ'))
    m.scale(new T.Vector3(s, s, s)).setPosition(x, y, z)
    frame = new T.Matrix4().multiplyMatrices(parent, m)
    fn()
    frame = parent
  }
  function radial(n, r, y, fn, phase = 0) {
    for (let i = 0; i < n; i++) {
      const angle = phase + (i * tau) / n
      local(sin(angle) * r, y, cos(angle) * r, () => fn(i), angle)
    }
  }
  function draw(layer, p, pts, alpha) {
    if (!batches.has(layer)) batches.set(layer, { positions: [], colors: [] })
    const { positions, colors } = batches.get(layer)
    if (!dyes.has(p)) dyes.set(p, new T.Color(p[0] === '!' ? p.slice(1) : p).toArray())
    const tint = dyes.get(p),
      m = frame.elements
    for (let i = 0; i < pts.length; i++) {
      const [x, y, z] = pts[i]
      positions.push(
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      )
      colors.push(...tint)
      if (alpha) colors.push(alpha[i])
    }
  }
  function tri(p, a, b, c) {
    draw(p[0] === '!' ? 'light' : 'body', p, [a, b, c])
  }
  function quad(p, a, b, c, d) {
    draw(p[0] === '!' ? 'light' : 'body', p, [a, b, c, c, d, a])
  }
  function strip(p, a, b, seal = false) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      quad(p, a[i], a[j], b[j], b[i])
      if (seal && i && j) {
        tri(p, a[0], a[j], a[i])
        tri(p, b[0], b[i], b[j])
      }
    }
  }
  function pad(p, x, y, z, w, h, d) {
    const loop = (level) =>
      [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ].map(([a, b]) => [x + (a * w) / 2, level, z + (b * d) / 2])
    strip(p, loop(y - h / 2), loop(y + h / 2), true)
  }
  function drum(p, x, y, z, r, h, top = r, n = 8) {
    const loop = (level, size) =>
      seq(n, (i) => [x + size * sin((i * tau) / n), level, z + size * cos((i * tau) / n)])
    strip(p, loop(y - h / 2, r), loop(y + h / 2, top), true)
  }
  function stem(p, a, b, r, t = r, n = 6) {
    const [x, y, z] = b.map((v, i) => v - a[i])
    const h = Math.hypot(x, y, z)
    local(
      ...mix(a, b, 0.5),
      () => drum(p, 0, 0, 0, r, h, t, n),
      Math.atan2(x, z),
      Math.atan2(Math.hypot(x, z), y),
    )
  }
  function path(p, points, r, n = 5) {
    // A continuous cord has no extra end caps at each change of direction.
    let last, axis
    for (const [j, pt] of points.entries()) {
      const dir = new T.Vector3(...points[Math.min(j + 1, points.length - 1)])
        .sub(new T.Vector3(...points[Math.max(j - 1, 0)]))
        .normalize()
      axis ??= Math.abs(dir.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)
      axis.addScaledVector(dir, -axis.dot(dir)).normalize()
      const cross = new T.Vector3().crossVectors(dir, axis)
      const loop = seq(n, (i) =>
        new T.Vector3(...pt)
          .addScaledVector(axis, r * cos((tau * i) / n))
          .addScaledVector(cross, r * sin((tau * i) / n))
          .toArray(),
      )
      if (last) strip(p, last, loop)
      else for (let k = 1; k < n - 1; k++) tri(p, loop[0], loop[k + 1], loop[k])
      last = loop
    }
    for (let k = 1; k < n - 1; k++) tri(p, last[0], last[k], last[k + 1])
  }
  function seed(p, x, y, z, w, h = w, d = w) {
    const scale = facetScale
    const pt = (i) => [x + scale * w * ico.getX(i), y + scale * h * ico.getY(i), z + scale * d * ico.getZ(i)]
    for (let i = 0; i < ico.count; i += 3) tri(p, pt(i), pt(i + 1), pt(i + 2))
  }
  function shade(x, z, a, b, strength = 0.41) {
    const center = [x, 0.002, z]
    const rim = seq(16, (i) => [x + a * sin((i * tau) / 16), 0.002, z + b * cos((i * tau) / 16)])
    for (let i = 0; i < 16; i++) draw('shade', '#20111a', [center, rim[i], rim[(i + 1) % 16]], [strength, 0, 0])
  }
  function blade(p, reach, rise, half, arc = 0.016) {
    const h = rise * 0.56 + arc,
      r = reach * 0.56
    const pts = [
      [half, h, r],
      [0, h + half * 0.34, r],
      [-half, h, r],
      [0, h - half * 0.25, r],
    ]
    for (let i = 0; i < 4; i++) {
      const a = pts[i],
        b = pts[(i + 1) % 4]
      tri(p, [0, 0, 0], b, a)
      tri(p, [0, rise, reach], a, b)
    }
  }
  function tuft(x, y, z, s, phase = 0) {
    local(x, y, z, () =>
      radial(
        9,
        0,
        0,
        (i) => {
          blade(
            leaf[i % 5],
            s * (0.36 + 0.21 * cos(i * 2)),
            s * (0.661 + 0.334 * sin(i * 2)),
            s * (dune ? 0.107 : 0.068),
            s * 0.116,
          )
        },
        phase,
      ),
    )
  }
  function bloom(x, y, z, r, p, q) {
    local(x, y, z, () => {
      drum(green, 0, r * 0.112, 0, r * 0.126, r * 0.336, r * 0.182, 6)
      radial(7, 0, 0.003, (i) => blade(i % 2 ? p : q, r, r * 0.45, r * 0.302, -r * 0.036))
      radial(5, 0, 0.004, () => blade(p, r * 0.52, r * 0.821, r * 0.25, -r * 0.126), 0.43)
      seed(gold, 0, r * 0.391, 0, r * 0.303, r * 0.246, r * 0.301)
    })
  }
  function stone(x, z, r, h) {
    seed(rock, x, h * 0.511, z, r, h * 0.535, r * 0.733)
    seed(dune ? '#e7b97b' : '#b1b79d', x + r * 0.553, h * 0.213, z + r * 0.471, r * 0.506, h * 0.262, r * 0.426)
    shade(x, z, r * 1.402, r * 1.107)
  }

  function reeds() {
    const stems = dune ? (real ? 9 : 8) : real ? 7 : 6
    for (let i = 0; i < stems; i++) {
      const x = -0.401 + i * 0.045,
        z = -0.155 + 0.073 * cos(i * 2)
      const h = (dune ? 0.303 : 0.242) + 0.084 * sin(i * 1.6) + 0.049 * cos(i * 4.7)
      const mid = [x, 0.543 * h, z],
        end = [x + 0.046 * cos(i), h, z + 0.057 * sin(i)]
      path(green, [[x, -0.018, z], mid, end], 0.007)
      if (dune) {
        local(...end, () =>
          radial(8, 0.001, 0, (j) => blade(j % 2 ? spring : lime, 0.083, 0.029, 0.015, 0.031), i),
        )
        seed(gold, ...end, 0.023)
      } else stem(i % 2 ? bark : '#b26127', end, [end[0] + 0.014, end[1] + 0.092, end[2] + 0.016], 0.014, 0.009)
      if (i % 2 === 0) tuft(x, -0.018, z, 0.189 + i * 0.009, i)
    }
    if (dune) {
      for (const [x, z, s] of [
        [0.13, 0.106, 0.318],
        [0.348, -0.086, 0.226],
        [-0.192, 0.147, 0.243],
        [-0.034, -0.168, 0.291],
      ]) {
        tuft(x, -0.018, z, s, s * 11)
        stem(green, [x, -0.018, z], [x, s, z], 0.008, 0.005)
        bloom(x, s, z, s * 0.197, '#e57349', '#ffcf4f')
        shade(x, z, 0.133, 0.131)
      }
      stone(0.314, 0.156, 0.128, 0.073)
      stone(-0.352, 0.073, 0.078, 0.095)
    } else {
      // The notch runs all the way to the petiole. Pads curl up along the rim.
      for (const [x, z, r, y] of [
        [0.031, 0.109, 0.147, 0.036],
        [0.287, 0.168, 0.133, 0.027],
        [-0.201, 0.181, 0.106, 0.019],
        [0.191, -0.106, 0.127, 0.049],
        [0.379, -0.137, 0.099, 0.024],
        [-0.056, -0.161, 0.089, 0.026],
      ]) {
        stem(green, [x - 0.016, -0.018, z], [x, y, z], 0.006)
        const center = [x, y, z]
        const rim = seq(13, (k) => [
          x + r * sin(k * 0.48 + x * 4),
          y + 0.017 + 0.007 * sin(k * 3),
          z + r * cos(k * 0.48 + x * 4),
        ])
        for (let i = 0; i < 12; i++) {
          const a = rim[i],
            b = rim[i + 1]
          const below = [x, y - 0.008, z]
          tri(i % 3 ? spring : green, center, a, b)
          tri(green, below, b, a)
        }
        for (const i of [0, 12]) {
          const below = [x, y - 0.008, z]
          tri(green, center, i ? rim[i] : below, i ? below : rim[i])
        }
        if (real) {
          for (const i of [1, 4, 7, 10]) {
            const endpoint = mix(center, rim[i], 0.819)
            stem('#9daa59', [x, y + 0.001, z], endpoint, 0.0027, 0.0018, 4)
          }
        }
        shade(x, z, r, r, 0.24)
      }
      for (const [x, z, h, r] of [
        [0.056, 0.088, 0.153, 0.095],
        [0.34, -0.086, 0.123, 0.069],
        [-0.159, 0.182, 0.131, 0.046],
      ]) {
        stem(green, [x - 0.016, -0.018, z + 0.041], [x, h, z], 0.009, 0.005)
        bloom(x, h, z, r, '#ff92ad', '#ffe2d3')
      }
    }
    if (tech) {
      drum(dark, 0.374, 0.029, 0.058, 0.064, 0.094, 0.053)
      drum(gold, 0.374, 0.079, 0.058, 0.051, 0.018, 0.037)
      drum(light, 0.374, 0.109, 0.058, 0.031, 0.05, 0.024)
    }
  }
  function willow() {
    const joints = [
      [-0.195, 0, -0.166],
      [-0.263, 0.474, -0.146],
      [-0.097, 0.897, -0.133],
      [-0.203, 1.263, -0.058],
      [-0.107, 1.596, -0.044],
    ]
    for (let j = 0; j < 4; j++) {
      stem(bark, joints[j], joints[j + 1], 0.126 - 0.021 * j, 0.103 - 0.022 * j, 8)
      seed(bark, ...joints[j + 1], 0.106 - j * 0.022)
    }
    local(...joints[0], () =>
      radial(6, 0, 0.014, (i) => stem(bark, [0, 0.191, 0], [0, 0.012, 0.261 + 0.098 * sin(i)], 0.082, 0.024)),
    )
    shade(-0.178, -0.133, 0.837, 0.668)
    for (let i = 0; i < 5; i++)
      tuft(-0.442 + 0.542 * cos(i * 1.31), 0, -0.027 + 0.486 * sin(i * 1.31), 0.192 + 0.054 * sin(i), i)
    // Alternate the drooping whips around separate boughs, keeping a
    // gap over the path and the low fence.
    for (let i = 0; i < 9; i++) {
      const a = 0.951 + i * 2.392,
        r = 0.558 - 0.018 * i + 0.081 * sin(1.743 * i)
      const x = -0.128 + sin(a) * r,
        z = 0.017 + cos(a) * r,
        h = 1.209 + 0.057 * i + 0.099 * cos(1.88 * i)
      const fork = joints[i < 4 ? 2 : 3]
      const bend = [(fork[0] + x) / 2, h - 0.117, (fork[2] + z) / 2]
      stem(bark, fork, bend, 0.049, 0.037)
      stem(bark, bend, [x, h, z], 0.041, 0.019)
      const shade = leaf[(i + 2) % 5]
      seed(shade, x, h + 0.032, z, 0.268, 0.192, 0.253)
      for (let k = 0; k < 6; k++) {
        const az = k * 1.021 + a,
          dx = sin(az),
          dz = cos(az)
        const u = x + 0.162 * dx,
          v = z + 0.166 * dz,
          y = h + 0.034 + 0.076 * sin(i * 2 + k * 3)
        seed(k % 2 ? spring : shade, u, y, v, 0.172, 0.137, 0.161)
        if (i > 4 && k % 2 === 1) continue
        const drop = (real ? 0.587 : 0.443) + 0.403 * (0.5 + 0.5 * cos(i * 3 + k * 2.43))
        const points = seq(5, (j) => {
          const s = j / 4
          return [u + 0.093 * dx * s + 0.041 * sin(i + 4 * s), y - drop * s, v + 0.121 * dz * s]
        })
        path(green, points, 0.006, 4)
        for (let j = 0; j < 5; j++) {
          local(
            ...points[j],
            () => {
              blade(j % 2 ? green : shade, 0.107, -0.178, 0.043, 0.035)
              if (j < 3) blade(spring, 0.059, -0.137, 0.047)
            },
            az + (j % 2 ? -0.813 : 0.813),
          )
        }
      }
    }
    seed(spring, -0.136, 1.738, -0.021, 0.377, 0.23, 0.33)
    for (let i = 0; i < 4; i++)
      seed(
        i % 2 ? lime : spring,
        -0.136 + 0.28 * sin(i * 1.57),
        1.708 + 0.083 * cos(i),
        -0.011 + 0.238 * cos(i * 1.57),
        0.301,
        0.171,
        0.276,
      )
  }
  function palm(x, z, h, w, phase) {
    const trunk = seq(10, (j) => [
      x + (0.09 * sin(phase) * j * j) / 81,
      (h * j) / 9,
      z + (0.064 * cos(phase) * j * j) / 81,
    ])
    shade(x, z, 0.391, 0.316)
    for (let i = 0; i < 9; i++) {
      stem(i % 2 ? '#a96b39' : '#935126', trunk[i], trunk[i + 1], 0.073, 0.086, 8)
      if (real || i % 2 === 0)
        stem(bark, mix(trunk[i], trunk[i + 1], 0.752), mix(trunk[i], trunk[i + 1], 0.948), 0.089, 0.087)
    }
    local(...trunk[9], () => {
      seed(wood, 0, 0, 0, 0.148, 0.116, 0.142)
      radial(
        12,
        0,
        0,
        (i) => {
          const l = w * (i % 2 ? 0.883 : 1),
            dy = i % 2 ? 0.093 : -0.258
          const rib = seq(7, (k) => [0, (dy * k) / 6 + sin((k * PI) / 6) * 0.192, (l * k) / 6])
          path(i % 2 ? lime : green, rib, 0.014, 4)
          for (let j = 0; j < 6; j++) {
            const [u, v, q] = rib[j],
              color = leaf[(i + 2 * j) % 5]
            for (const s of both) {
              local(
                u,
                v,
                q,
                () => blade(color, l * (0.321 - 0.018 * j), -0.033 + dy * 0.129, 0.056 - 0.004 * j, 0.052),
                s * (0.903 - j * 0.094),
              )
            }
          }
          if (i % 3 === 0) {
            stem(bark, [0, -0.022, 0], [0, -0.107, 0.152], 0.017)
            for (let j = 0; j < 7; j++)
              seed(
                j % 2 ? '#ee942a' : red,
                0.052 * sin(2.4 * j),
                -0.106 - j * 0.029,
                0.162 + 0.043 * cos(2.4 * j),
                0.043,
                0.074,
                0.044,
              )
          }
        },
        phase,
      )
      radial(5, 0, 0.004, (i) => blade(i % 2 ? lime : spring, 0.208, 0.311, 0.067, 0.111), phase + 0.187)
    })
  }
  function grove() {
    if (dune) {
      palm(-0.387, -0.129, 1.526, 0.568, -0.146)
      palm(0.463, 0.148, 1.107, 0.423, -0.594)
      stone(-0.634, 0.197, 0.279, 0.349)
      stone(0.225, -0.302, 0.322, 0.634)
      stone(0.649, -0.243, 0.224, 0.287)
      // Low succulent rosettes in the lee of the rocks.
      for (let j = 0; j < 6; j++) {
        const x = -0.277 + 0.135 * j,
          z = -0.311 + 0.117 * cos(j)
        tuft(x, 0, z, 0.144 + j * 0.012, j)
      }
      if (real)
        for (let j = 0; j < 7; j++)
          stone(0.314 + 0.077 * j, 0.414 + 0.073 * sin(j * 3), 0.067 + 0.017 * cos(j * 4), 0.092)
      for (const [x, z, h] of [
        [-0.486, 0.472, 0.414],
        [-0.865, -0.071, 0.289],
        [0.01, 0.35, 0.337],
        [0.701, -0.006, 0.248],
        [0.262, -0.578, 0.254],
      ])
        tuft(x, 0, z, h, x)
    } else {
      willow()
      for (let i = 0; i < 6; i++) {
        const x = 0.622 + 0.068 * i,
          z = -0.343 + 0.085 * cos(i * 2.72),
          h = 0.934 + 0.31 * cos(i * 1.337)
        const line = [x - 0.081 + 0.069 * sin(i), h, z - 0.114]
        stem(green, [x, 0, z], line, 0.025, 0.016)
        for (let j = 0; j < 4; j++) {
          const root = mix([x, 0, z], line, 0.381 + j * 0.19)
          stem(lime, root, mix([x, 0, z], line, 0.399 + j * 0.19), 0.027, 0.024)
          if (j)
            local(...root, () =>
              radial(4, 0, 0, (k) => blade(k % 2 ? spring : green, 0.146, 0.119, 0.038, 0.074), j + i),
            )
        }
      }
      // Lashed bamboo hurdles along the bend of the bank.
      local(
        -0.176,
        0,
        0.569,
        () => {
          for (let i = 0; i < 10; i++) {
            const x = -0.654 + i * 0.146,
              h = 0.296 + 0.047 * sin(i * 1.79)
            stem(i % 3 ? gold : wood, [x, 0, 0], [x, h, 0], 0.021, 0.016)
            for (const y of [0.102, 0.209]) drum(bark, x, y, 0, 0.025, 0.034, 0.025, 6)
          }
          for (const y of [0.102, 0.209]) stem('#d8a455', [-0.714, y, 0.015], [0.722, y, 0.015], 0.019)
        },
        0.169,
      )
      stone(0.594, 0.261, 0.235, 0.222)
      stone(-0.602, 0.355, 0.176, 0.156)
    }
    for (let i = 0; i < 6; i++) {
      const x = -0.648 + 0.244 * i,
        z = 0.565 + 0.089 * sin(i * 2.412),
        h = 0.153 + 0.051 * cos(i)
      tuft(x, 0, z, 0.181, i)
      stem(green, [x, 0, z], [x, h, z], 0.006)
      bloom(x, h, z, 0.053, dune ? '#f68527' : '#fa5c82', cream)
    }
    if (tech) {
      local(0.719, 0, 0.552, () => {
        drum(dark, 0, 0.207, 0, 0.069, 0.414, 0.049)
        drum(gold, 0, 0.416, 0, 0.087, 0.062, 0.091)
        drum(light, 0, 0.492, 0, 0.069, 0.103, 0.069)
        drum(blue, 0, 0.579, 0, 0.096, 0.081, 0.057)
        shade(0, 0, 0.164, 0.145)
        for (const s of both) pad(jade, s * 0.053, 0.254, 0, 0.021, 0.201, 0.053)
      })
    }
  }

  // +Z is forward. Supply hand positions in the traveller's own frame
  // so pole, reins and cups remain aligned after the whole scene turns.
  function traveller(x, y, z, yaw, role, left, right) {
    const pilot = role === 'pilot',
      guide = role === 'guide',
      merchant = role === 'merchant'
    const skin = dune ? '#a35a38' : '#e89a67'
    const coat = pilot ? blue : guide ? jade : merchant ? red : blue
    const trim = merchant ? cream : gold
    local(
      x,
      y,
      z,
      () => {
        if (!pilot) shade(0, 0, 0.156, 0.114)
        for (const s of both) {
          const q = guide ? 0.042 * s : pilot ? 0.033 * s : 0.009 * s
          const ankle = [s * 0.034, 0.028, q],
            knee = [s * 0.029, 0.097, 0.022 + 0.57 * q],
            hip = [s * 0.027, 0.177, -0.003]
          seed(dark, s * 0.034, 0.017, q + 0.013, 0.024, 0.017, 0.044)
          stem(dark, ankle, knee, 0.018, 0.024)
          stem(dark, knee, hip, 0.026, 0.032)
        }
        drum(coat, 0, 0.177, 0, dune ? 0.081 : 0.072, dune ? 0.159 : 0.084, 0.052, 9)
        drum(trim, 0, dune ? 0.104 : 0.14, 0, dune ? 0.082 : 0.073, 0.018, dune ? 0.08 : 0.069)
        drum(coat, 0, 0.256, 0, 0.054, 0.103, 0.064, 9)
        drum(dark, 0, 0.216, 0, 0.059, 0.024, 0.058, 9)
        stem(trim, [-0.042, 0.303, 0.043], [0.029, 0.232, 0.046], 0.009)
        stem(trim, [0.038, 0.303, 0.043], [0.003, 0.26, 0.052], 0.008)
        drum(skin, 0, 0.315, 0, 0.029, 0.051, 0.031, 7)
        const head = paper ? 0.054 : 0.048
        seed(skin, 0, 0.363, 0.008, head, 0.057, head)
        seed(dark, 0, 0.391, -0.009, head + 0.003, 0.045, head)
        for (const s of both) {
          seed(dark, s * 0.021, 0.367, head, 0.005, 0.007, 0.004)
          const hand = s === -1 ? left : right
          const elbow = mix([s * 0.132, 0.225, 0.041], hand, 0.23)
          stem(coat, [s * 0.048, 0.287, 0.001], elbow, 0.032, 0.028)
          seed(coat, ...elbow, 0.03)
          stem(coat, elbow, hand, 0.029, 0.022)
          stem(trim, mix(elbow, hand, 0.759), mix(elbow, hand, 0.946), 0.026, 0.025)
          seed(skin, ...hand, 0.018, 0.019, 0.021)
        }
        if (dune) {
          seed(cream, 0, 0.414, -0.007, 0.064, 0.04, 0.066)
          local(0, 0.397, 0, () => drum(guide ? red : blue, 0, 0, 0, 0.069, 0.022, 0.064, 9), 0, -0.052, 0.089)
          stem(cream, [0.023, 0.416, -0.046], [0.034, 0.263, -0.082], 0.03, 0.017)
          if (guide) seed(cream, 0, 0.339, 0.043, 0.05, 0.022, 0.023)
        } else if (pilot || !merchant) {
          drum(wood, 0, 0.406, 0, 0.097, 0.013, 0.096, 12)
          drum(tech ? dark : gold, 0, 0.439, 0, 0.098, 0.058, 0.017, 12)
          if (tech) drum(light, 0, 0.408, 0, 0.099, 0.008, 0.099, 12)
        } else {
          seed(dark, 0, 0.427, -0.014, 0.027)
          stem(gold, [-0.046, 0.42, -0.023], [0.043, 0.438, -0.023], 0.005)
        }
        if (merchant && !dune) {
          const [u, v, w] = right
          drum(cream, u, v + 0.017, w, 0.025, 0.029, 0.034)
          drum(wood, u, v + 0.032, w, 0.026, 0.006, 0.026)
        }
        if (!merchant && !pilot) {
          // Shoulder strap and travel satchel.
          stem(wood, [0.031, 0.279, -0.049], [-0.059, 0.18, -0.052], 0.009)
          pad(tech ? blue : bark, -0.059, 0.178, -0.059, 0.079, 0.071, 0.041)
          pad(gold, -0.059, 0.193, -0.082, 0.081, 0.014, 0.011)
        }
        if (tech) {
          pad(dark, 0, 0.366, 0.052, 0.087, 0.027, 0.021)
          pad(light, 0, 0.367, 0.064, 0.062, 0.008, 0.003)
        }
      },
      yaw,
    )
  }
  function lantern(x, y, z, s = 1) {
    local(
      x,
      y,
      z,
      () => {
        stem(bark, [0, 0, 0], [0, -0.072, 0], 0.009)
        drum(gold, 0, -0.074, 0, 0.055, 0.029, 0.039)
        drum(red, 0, -0.112, 0, 0.076, 0.064, 0.049, 10)
        drum(tech ? light : '!#ff6027', 0, -0.169, 0, 0.076, 0.054, 0.076, 10)
        drum(red, 0, -0.222, 0, 0.047, 0.058, 0.077, 10)
        drum(gold, 0, -0.252, 0, 0.031, 0.022, 0.044)
        drum(red, 0, -0.292, 0, 0.019, 0.071, 0.009, 6)
        radial(6, 0.079, -0.165, () => stem(gold, [0, 0.069, -0.013], [0, -0.067, -0.013], 0.004))
      },
      0,
      0,
      0,
      s,
    )
  }
  function bundle(x, y, z, r, p) {
    drum(wood, x, y + r * 0.421, z, r * 0.772, r * 0.842, r, 9)
    drum(gold, x, y + r * 0.862, z, r * 1.025, r * 0.128, r * 1.017, 9)
    drum(bark, x, y + r * 0.921, z, r * 0.887, r * 0.043, r * 0.859, 9)
    for (let i = 0; i < 10; i++) {
      const u = 0.699 * r * sin(i * 2.399),
        v = 0.694 * r * cos(i * 2.399)
      seed(i % 4 ? p : gold, x + u, y + r * 0.994, z + v, r * 0.252)
    }
    seed(p, x, y + r * 1.097, z, r * 0.557, r * 0.359, r * 0.547)
  }

  function skiff() {
    // Narrow sheer, an upswept bow and a flat stern landing for the sculler.
    const stations = [
      [-1.073, 0.096, 0.211],
      [-0.863, 0.235, 0.164],
      [-0.527, 0.288, 0.148],
      [-0.037, 0.321, 0.144],
      [0.432, 0.312, 0.148],
      [0.756, 0.258, 0.169],
      [0.946, 0.151, 0.21],
      [1.106, 0.026, 0.274],
    ]
    function section([x, b, h]) {
      return [
        [x, h, b],
        [x, h, -b],
        [x, h - 0.058, -b * 0.993],
        [x, -0.047, -b * 0.667],
        [x, -0.057, b * 0.667],
        [x, h - 0.058, b * 0.993],
      ]
    }
    // Sweep the port-to-starboard section towards the bow.
    const hull = stations.map(section)
    for (let j = 1; j < hull.length; j++) {
      const a = hull[j - 1],
        b = hull[j]
      for (let i = 0; i < a.length; i++) {
        const k = (i + 1) % 6
        quad([wood, bark, dark, dark, dark, bark][i], a[i], b[i], b[k], a[k])
      }
      for (const s of both) {
        const u = stations[j - 1],
          v = stations[j]
        stem(tech ? light : gold, [u[0], u[2] - 0.033, u[1] * s], [v[0], v[2] - 0.033, v[1] * s], 0.009)
        stem(tech ? jade : dark, [u[0], u[2] + 0.009, u[1] * s], [v[0], v[2] + 0.009, v[1] * s], 0.018)
      }
    }
    for (let i = 1; i < 5; i++) {
      tri(bark, hull[0][0], hull[0][i], hull[0][i + 1])
      tri(bark, hull.at(-1)[0], hull.at(-1)[i + 1], hull.at(-1)[i])
    }
    for (let j = -6; j <= 6; j++) {
      const x = 0.128 * j
      pad(j % 2 ? wood : '#9e623b', x, 0.154 + 0.022 * x * x, 0, 0.122, 0.034, 0.528 - 0.142 * x * x)
    }
    shade(0, 0, 1.085, 0.393, 0.56)
    // Separate hoops with dark reed mats stretched between them.
    const segments = tech ? 6 : real ? 14 : 10
    const arch = (x, r, i) => [
      x,
      0.169 + r * 0.487 * sin((i * PI) / segments),
      r * 0.296 * cos((i * PI) / segments),
    ]
    for (let i = 0; i < segments; i++) {
      const corners = [arch(-0.483, 1, i), arch(-0.483, 1, i + 1), arch(0.366, 1, i + 1), arch(0.366, 1, i)]
      const inner = [
        arch(-0.483, 0.96, i),
        arch(-0.483, 0.96, i + 1),
        arch(0.366, 0.96, i + 1),
        arch(0.366, 0.96, i),
      ]
      const paint = tech ? (i === 2 || i === 3 ? blue : dark) : i % 2 ? '#202630' : '#30333c'
      quad(paint, ...inner)
      quad(paint, ...[...corners].reverse())
      for (const j of [0, 1, 2, 3]) {
        if ((j === 1 && i !== segments - 1) || (j === 3 && i !== 0)) continue
        const k = (j + 1) % 4
        quad(paint, corners[j], corners[k], inner[k], inner[j])
      }
    }
    for (const x of [-0.482, -0.289, -0.087, 0.147, 0.365]) {
      const edge = seq(segments + 1, (j) => arch(x, 1.009, j))
      path(x === -0.482 || x === 0.365 ? gold : tech ? jade : wood, edge, 0.013)
    }
    if (real) {
      for (const x of [-0.444, -0.325, -0.112, 0.197, 0.328]) {
        path(
          '#987754',
          seq(segments + 1, (j) => arch(x, 1.003, j)),
          0.005,
          4,
        )
      }
    }
    if (tech) {
      for (const z of [-0.172, 0.172]) {
        local(
          -0.064,
          0.602,
          z,
          () => {
            pad(dark, 0, 0, 0, 0.711, 0.019, 0.137)
            pad(light, 0, 0.011, 0.047, 0.581, 0.009, 0.019)
          },
          0,
          z > 0 ? 0.707 : -0.707,
        )
      }
    }
    for (const s of both) {
      const z = 0.298 * s
      stem(wood, [-0.566, 0.252, z], [0.502, 0.252, z], 0.019)
      for (const x of [-0.459, 0.348]) stem(gold, [x, 0.156, s * 0.274], [x, 0.321, s * 0.294], 0.012)
    }
    stem(wood, [0.417, 0.174, -0.189], [0.417, 0.682, -0.189], 0.014)
    stem(wood, [0.414, 0.657, -0.247], [0.414, 0.657, 0.096], 0.012)
    lantern(0.414, 0.662, 0.044, 0.731)
    bundle(0.649, 0.172, -0.084, 0.111, spring)
    bundle(0.513, 0.172, 0.128, 0.092, red)
    for (const x of [0.849, -0.916]) drum(bark, x, 0.223, 0, 0.043, 0.102, 0.051)
    // Rope and fenders stay clear of the sculling side.
    for (const x of [0.849, -0.916]) {
      for (let j = 0; j < 2; j++)
        path(
          cream,
          seq(13, (k) => [
            x + 0.057 * cos((k * PI) / 6),
            0.207 + j * 0.017 + k * 0.001,
            0.057 * sin((k * PI) / 6),
          ]),
          0.008,
          4,
        )
    }
    for (const x of [-0.456, 0.316]) {
      const z = x < 0 ? -0.316 : -0.342
      stem(gold, [x, 0.248, -0.298], [x, 0.139, z], 0.009)
      seed(wood, x, 0.127, z, 0.036, 0.064, 0.031)
    }
    const start = [-0.038, 0.424, 0.137],
      end = [-0.408, -0.196, -0.197]
    traveller(-0.758, 0.181, 0.001, PI / 2, 'pilot', mix(start, end, 0.313), mix(start, end, 0.141))
    local(
      -0.758,
      0.181,
      0.001,
      () => {
        stem(wood, start, mix(start, end, 0.924), 0.011)
        stem(bark, mix(start, end, 0.793), end, 0.029, 0.042)
      },
      PI / 2,
    )
  }

  function camel(x, z, s, phase) {
    const coat = phase ? '#c58a4f' : '#bc7738'
    const hair = phase ? '#905937' : '#76472e'
    const blanket = phase ? red : blue
    local(
      x,
      0,
      z,
      () => {
        shade(0, 0, 0.374, 0.196)
        seed(coat, 0, 0.303, 0, 0.264, 0.127, 0.113)
        for (const t of both) {
          seed(coat, t * 0.138, 0.315, 0, 0.111, 0.129, 0.108)
          seed(coat, t * 0.096, 0.419, 0, 0.094, 0.117, 0.091)
          seed(hair, t * 0.096, 0.492, 0, 0.073, 0.054, 0.071)
          for (const u of both) {
            const swing = t * u * (phase ? 1 : -1)
            const shoulder = [0.161 * t, 0.313, 0.064 * u]
            const knee = [0.156 * t + 0.047 * swing + 0.019 * t, 0.171, 0.084 * u]
            const hock = [0.163 * t + 0.058 * swing - 0.024, 0.043, 0.083 * u]
            const foot = [hock[0] + 0.023, 0.017, hock[2]]
            stem(coat, shoulder, knee, 0.046, 0.026)
            seed(hair, ...knee, 0.029)
            stem(coat, knee, hock, 0.021, 0.016)
            stem(hair, hock, foot, 0.021, 0.024)
            if (tech) stem(dark, mix(knee, hock, 0.233), mix(knee, hock, 0.793), 0.026, 0.023)
            seed(dark, ...foot, 0.04, 0.017, 0.023)
          }
        }
        const neck = [
          [0.17, 0.306, 0],
          [0.25, 0.371, 0],
          [0.279, 0.532, 0],
          [0.333, 0.603, 0],
        ]
        for (let i = 1; i < neck.length; i++)
          stem(coat, neck[i - 1], neck[i], 0.106 - 0.014 * i, 0.094 - 0.015 * i, 8)
        seed(coat, ...neck[1], 0.079)
        seed(coat, ...neck[2], 0.059)
        seed(coat, 0.356, 0.608, 0, 0.082, 0.063, 0.049)
        seed('#e7b984', 0.426, 0.587, 0, 0.058, 0.041, 0.042)
        seed(hair, 0.469, 0.589, 0, 0.022, 0.019, 0.037)
        for (const t of both) {
          seed(dark, 0.373, 0.622, t * 0.046, 0.012, 0.014, 0.009)
          stem(hair, [0.319, 0.634, t * 0.026], [0.29, 0.695, t * 0.042], 0.016, 0.011)
          stem(red, [0.315, 0.551, t * 0.038], [0.394, 0.603, t * 0.05], 0.008)
          stem(blanket, [0.402, 0.579, t * 0.034], [0.409, 0.631, t * 0.023], 0.008)
          seed(gold, 0.344, 0.571, t * 0.052, 0.017)
        }
        stem(red, [0.289, 0.5, -0.056], [0.289, 0.5, 0.056], 0.011)
        seed(gold, 0.31, 0.49, 0, 0.021, 0.03, 0.019)
        path(
          hair,
          [
            [-0.201, 0.366, 0],
            [-0.263, 0.247, 0.029],
            [-0.297, 0.198, 0.028],
          ],
          0.012,
        )
        seed(hair, -0.299, 0.184, 0.028, 0.021, 0.043, 0.022)
        // Distinctive saddle skirts, knotted cords and provision rolls.
        for (const t of both) {
          const w = t * 0.096
          pad(blanket, 0, 0.335, w, 0.314, 0.193, 0.048)
          pad(gold, 0, 0.247, w * 1.271, 0.312, 0.022, 0.011)
          for (let j = -2; j <= 2; j++)
            stem(
              j % 2 ? cream : red,
              [j * 0.065, 0.251, w * 1.332],
              [j * 0.065, 0.213, w * 1.368],
              0.006,
              0.009,
              4,
            )
          const bag = tech ? jade : phase ? '#d8aa62' : '#b67f43'
          pad(bag, 0, 0.366, w * 1.748, 0.228, 0.127, 0.118)
          pad(tech ? dark : wood, 0, 0.423, w * 1.759, 0.236, 0.024, 0.129)
          for (const u of both) pad(tech ? light : bark, u * 0.067, 0.365, w * 2.342, 0.022, 0.135, 0.012)
          stem(phase ? jade : red, [-0.132, 0.467, w * 1.523], [0.142, 0.467, w * 1.523], 0.039)
          for (const u of both) stem(gold, [u * 0.064, 0.467, w * 1.523], [u * 0.085, 0.467, w * 1.523], 0.042)
          for (const u of both) stem(cream, [u * 0.129, 0.466, w * 1.523], [u * 0.145, 0.466, w * 1.523], 0.025)
          if (real) {
            pad(wood, 0, 0.37, w * 2.341, 0.117, 0.028, 0.017)
            pad(gold, 0, 0.368, w * 2.423, 0.021, 0.026, 0.013)
            for (const u of both) stem(bark, [u * 0.104, 0.307, w * 2.228], [u * 0.143, 0.431, w], 0.006)
          }
        }
        pad(wood, 0, 0.421, 0, 0.107, 0.053, 0.316)
        if (tech) {
          seed(dark, 0.369, 0.624, 0, 0.044, 0.027, 0.057)
          seed(light, 0.388, 0.623, 0, 0.027, 0.012, 0.058)
          stem(gold, [0.348, 0.544, -0.056], [0.348, 0.544, 0.056], 0.013)
        }
      },
      0,
      0,
      0,
      s,
    )
  }
  function caravan() {
    camel(-0.64, -0.124, 0.981, 0)
    camel(0.207, 0.105, 1.03, 1)
    path(
      bark,
      [
        [-0.214, 0.571, -0.085],
        [-0.117, 0.424, 0.019],
        [0.019, 0.422, 0.11],
        [0.109, 0.424, 0.235],
      ],
      0.006,
    )
    // A travel lamp clipped to the leading pannier is visible after dark.
    stem(wood, [0.296, 0.433, 0.332], [0.309, 0.359, 0.371], 0.008)
    drum(gold, 0.309, 0.366, 0.371, 0.031, 0.018, 0.017, 6)
    drum(light, 0.309, 0.331, 0.371, 0.027, 0.056, 0.028, 6)
    drum(dark, 0.309, 0.303, 0.371, 0.031, 0.018, 0.031, 6)
    const hand = [-0.109, 0.237, -0.088]
    traveller(0.928, 0, -0.019, PI / 2, 'guide', hand, [0.079, 0.25, 0.112])
    path(
      wood,
      [
        [0.628, 0.61, 0.102],
        [0.703, 0.395, 0.096],
        [0.841, 0.237, 0.091],
      ],
      0.006,
    )
    stem(wood, [1.064, 0.003, -0.099], [1.024, 0.487, -0.098], 0.009)
    seed(gold, 1.024, 0.487, -0.098, 0.019)
  }

  function carpet(x, y, z, w, d, angle, p, q) {
    local(
      x,
      y,
      z,
      () => {
        pad(p, 0, 0.006, 0, w, 0.012, d)
        for (const s of both) {
          pad(gold, s * w * 0.423, 0.014, 0, w * 0.044, 0.005, d * 0.94)
          pad(cream, s * w * 0.365, 0.014, 0, w * 0.018, 0.005, d * 0.772)
          pad(gold, 0, 0.014, s * d * 0.419, w * 0.781, 0.005, d * 0.041)
          for (let i = -7; i <= 7; i++)
            pad(cream, w * 0.063 * i, 0.005, s * d * 0.523, w * 0.026, 0.008, d * 0.057)
        }
        function diamond(y, a, b, tint) {
          const loop = (v) => [
            [0, v, b],
            [a, v, 0],
            [0, v, -b],
            [-a, v, 0],
          ]
          strip(tint, loop(y), loop(y + 0.004), true)
        }
        diamond(0.011, w * 0.313, d * 0.369, q)
        diamond(0.014, w * 0.209, d * 0.249, gold)
        diamond(0.017, w * 0.173, d * 0.189, p)
        diamond(0.02, w * 0.059, d * 0.089, cream)
      },
      angle,
    )
  }
  function canopy() {
    // Tensioned cloth follows a high ridge between the two end frames.
    // Subdivide from back to front so stripes and the scalloped valance meet.
    const panels = dune ? (real ? 13 : 11) : real ? 11 : 9,
      span = dune ? 0.813 : 0.831
    const samples = tech ? [-0.689, -0.211, 0.355] : [-0.689, -0.468, -0.206, 0.018, 0.201, 0.369]
    const height = (x, z) => {
      const end = Math.pow(Math.abs(x / span), 2)
      if (tech) return 0.788 + 0.224 * (1 - Math.abs(z + 0.211) / 0.566)
      return 0.781 + 0.216 * Math.pow(1 - Math.abs(z + 0.206) / 0.619, 2) + end * (dune ? 0.068 : 0.138)
    }
    const dye = (i) => (dune ? (i % 2 ? cream : tech ? blue : red) : i % 2 ? jade : tech ? blue : '#286653')
    const at = (x, z, thickness = 0) => [x, height(x, z) + thickness, z]
    for (let i = 0; i < panels; i++) {
      const x0 = span * ((2 * i) / panels - 1),
        x1 = span * ((2 * (i + 1)) / panels - 1)
      const paint = dye(i)
      for (let j = 1; j < samples.length; j++) {
        const a = samples[j - 1],
          b = samples[j]
        const loop = (t) => [at(x0, b, t), at(x1, b, t), at(x1, a, t), at(x0, a, t)]
        const low = loop(-0.017),
          high = loop(0)
        quad(paint, ...high)
        quad(paint, ...low.reverse())
        if (i === 0) quad(paint, at(x0, a, -0.017), at(x0, b, -0.017), high[0], high[3])
        if (i === panels - 1) quad(paint, at(x1, b, -0.017), at(x1, a, -0.017), high[2], high[1])
        if (j === 1) quad(paint, at(x1, a, -0.017), at(x0, a, -0.017), high[3], high[2])
        if (j === samples.length - 1) quad(paint, at(x0, b, -0.017), at(x1, b, -0.017), high[1], high[0])
      }
      const z = samples.at(-1),
        a = at(x0, z),
        b = at(x1, z)
      const drop = (t) => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - 0.058 - 0.048 * sin(t * PI),
        z + 0.007,
      ]
      for (let j = 0; j < 3; j++) {
        const u = j / 3,
          v = (j + 1) / 3
        const face = [drop(u), drop(v), mix(a, b, v), mix(a, b, u)]
        const back = face.map(([x, h, z]) => [x, h, z - 0.008])
        quad(paint, ...face)
        quad(paint, ...back.reverse())
        if (real && j === 1) seed(dune ? jade : red, ...drop(0.53), 0.018, 0.032, 0.017)
        stem(tech ? light : gold, drop(u), drop(v), 0.007, 0.007, 4)
      }
      if (!dune || tech)
        path(
          tech ? dark : wood,
          samples.map((z) => at(x0, z, 0.002)),
          0.009,
          5,
        )
    }
    const crest = samples[tech ? 1 : 2]
    if (tech) {
      // Rigid folding shade with a pair of solar laminates.
      const angle = Math.atan(0.224 / 0.566)
      local(
        0,
        0.901,
        0.069,
        () => {
          for (const t of both) {
            pad(dark, t * 0.357, 0, 0, 0.608, 0.028, 0.362)
            for (let i = -1; i <= 1; i++)
              pad(i % 2 ? '#385881' : '#2a4767', t * 0.357 + i * 0.193, 0.018, 0, 0.179, 0.017, 0.319)
            pad(light, t * 0.357, 0.017, 0.164, 0.576, 0.016, 0.012)
          }
        },
        0,
        angle,
      )
    }
    for (const z of [samples[0], crest, samples.at(-1)]) {
      path(
        tech && z === crest ? light : gold,
        seq(panels + 1, (i) => at((span + 0.009) * ((2 * i) / panels - 1), z, 0.003)),
        z === crest ? 0.019 : 0.011,
      )
    }
    for (const s of both) {
      const x = s * 0.706
      path(
        wood,
        samples.map((z) => at(x, z, -0.022)),
        0.024,
      )
      for (const z of [-0.597, 0.237]) {
        const h = height(x, z)
        stem(wood, [x, 0, z], [x, h - 0.016, z], 0.027, 0.023)
        stem(bark, [x, 0, z], [x, 0.098, z], 0.047, 0.039)
        stem(gold, [x, h - 0.119, z], [x, h - 0.092, z], 0.035)
        stem(wood, [x, h - 0.219, z], [x, 0.958, crest], 0.014)
        shade(x, z, 0.138, 0.151)
      }
      stem(gold, [x, height(x, crest) - 0.057, crest], [x, height(x, crest) + 0.111, crest], 0.015)
      seed(dune ? jade : red, x, height(x, crest) + 0.118, crest, 0.041, 0.064, 0.041)
      if (!dune) {
        stem(wood, [x, 0.747, 0.201], [x, 0.747, 0.489], 0.014)
        lantern(x, 0.747, 0.462, 1.048)
      } else {
        const u = s * 0.561
        path(
          gold,
          [
            [x, 0.714, 0.227],
            [u, 0.658, 0.222],
            [u, 0.572, 0.222],
          ],
          0.007,
        )
        drum(gold, u, 0.561, 0.222, 0.059, 0.051, 0.017, 6)
        drum(light, u, 0.492, 0.222, 0.051, 0.091, 0.05, 6)
        drum(wood, u, 0.431, 0.222, 0.018, 0.036, 0.057, 6)
        local(u, 0.488, 0.222, () =>
          radial(4, 0.049, 0, () => drum(wood, 0, 0, 0, 0.006, 0.122, 0.006, 4), PI / 4),
        )
      }
    }
    if (real) {
      for (const s of both) {
        path(
          cream,
          [
            [s * 0.702, 0.659, -0.606],
            [s * 0.462, 0.532, -0.639],
            [0, 0.493, -0.652],
          ],
          0.008,
        )
      }
    }
    shade(0, -0.172, 0.994, 0.742, 0.47)
  }
  function bench(x, z, w, h, d) {
    pad(wood, x, h - 0.014, z, w, 0.032, d)
    pad(gold, x, h - 0.036, z + d * 0.5, w - 0.009, 0.019, 0.015)
    for (const t of both)
      for (const s of both) pad(bark, x + t * w * 0.408, h * 0.486, z + s * d * 0.351, 0.033, h * 0.972, 0.033)
    shade(x, z, w * 0.609, d * 0.893)
  }
  function tea(x, y, z, p) {
    drum(cream, x, y + 0.011, z, 0.024, 0.022, 0.031, 9)
    drum(p, x, y + 0.053, z, 0.033, 0.073, 0.044, 9)
    drum(gold, x, y + 0.092, z, 0.041, 0.013, 0.033)
    drum(jade, x, y + 0.107, z, 0.021, 0.021, 0.014)
  }
  function teapot(x, y, z, s) {
    local(
      x,
      y,
      z,
      () => {
        seed(jade, 0, 0.059, 0, 0.081, 0.062, 0.066)
        drum(gold, 0, 0.113, 0, 0.046, 0.018, 0.038)
        seed(red, 0, 0.132, 0, 0.019)
        path(
          jade,
          [
            [0.048, 0.059, 0],
            [0.096, 0.068, 0],
            [0.123, 0.114, 0],
          ],
          0.015,
        )
        path(
          wood,
          [
            [-0.041, 0.088, 0],
            [-0.113, 0.102, 0],
            [-0.123, 0.048, 0],
            [-0.049, 0.039, 0],
          ],
          0.01,
        )
        drum(bark, 0, 0.014, 0, 0.049, 0.024, 0.053)
      },
      0,
      0,
      0,
      s,
    )
  }
  function market() {
    canopy()
    bench(0, 0.123, 1.226, 0.207, 0.191)
    traveller(0.012, 0, -0.121, 0.26, 'merchant', [-0.093, 0.257, 0.128], [0.121, 0.269, 0.121])
    traveller(0.398, 0, 0.536, -2.23, 'customer', [-0.093, 0.231, 0.083], [0.091, 0.279, 0.108])
    if (dune) {
      carpet(0.026, 0, 0.594, 1.051, 0.535, -0.042, red, blue)
      stem(wood, [-0.713, 0.712, -0.583], [0.717, 0.712, -0.583], 0.02)
      for (const s of both) {
        local(
          0.344 * s,
          0.388,
          -0.577,
          () => {
            carpet(0, 0, 0, 0.592, 0.646, 0, s > 0 ? red : blue, s > 0 ? jade : cream)
            for (let j = -3; j <= 3; j++) pad(j % 2 ? gold : jade, j * 0.068, -0.003, 0, 0.023, 0.009, 0.581)
          },
          0,
          PI / 2,
        )
        for (let i = 0; i < 3; i++) {
          const x = 0.846 * s,
            z = -0.209 + i * 0.122,
            h = 0.33 + i * 0.064
          drum([red, cream, blue][i], x, h * 0.5, z, 0.061, h, 0.058, 9)
          for (const v of [0.15, 0.731, 0.913]) drum(gold, x, v * h, z, 0.063, 0.018, 0.063, 9)
          drum(dark, x, h, z, 0.031, 0.005, 0.031)
        }
      }
      for (let i = 0; i < 5; i++)
        bundle(-0.499 + i * 0.243, 0.205, 0.137, 0.103, [red, lime, '#f28d13', bark, cream][i])
      for (let i = 0; i < 3; i++)
        bundle(-0.827 + 0.197 * i, i === 2 ? 0.008 : 0, 0.461 + 0.132 * (i % 2), 0.126, [jade, red, gold][i])
    } else {
      // Open slat wall, a row of tea caddies and sample silks.
      for (const y of [0.247, 0.511, 0.748]) stem(wood, [-0.703, y, -0.59], [0.702, y, -0.59], 0.019)
      for (let j = -4; j <= 4; j++) pad(j % 2 ? gold : wood, 0.147 * j, 0.49, -0.589, 0.021, 0.51, 0.021)
      for (let i = 0; i < 3; i++) {
        const x = 0.267 + i * 0.129,
          h = 0.337 + 0.091 * cos(i)
        pad([red, cream, blue][i], x, 0.749 - 0.5 * h, -0.571, 0.116, h, 0.021)
        pad(gold, x, 0.79 - h, -0.562, 0.113, 0.024, 0.017)
      }
      // A rolled bamboo screen hangs from two red ties.
      stem(gold, [-0.68, 0.717, -0.623], [0.673, 0.717, -0.623], 0.041, 0.042, 9)
      for (const s of both) stem(red, [s * 0.401, 0.717, -0.623], [s * 0.445, 0.717, -0.623], 0.047)
      bench(-0.346, -0.468, 0.619, 0.422, 0.171)
      for (let j = -2; j <= 2; j++) tea(-0.344 + 0.11 * j, 0.422, -0.482, j % 2 ? cream : red)
      teapot(-0.293, 0.207, 0.127, 1)
      for (let j = 0; j < 3; j++) {
        drum(cream, 0.032 + 0.086 * j, 0.233, 0.139, 0.026, 0.048, 0.035)
        drum(wood, 0.032 + 0.086 * j, 0.255, 0.139, 0.029, 0.009, 0.03)
      }
      for (const x of [0.371, 0.497, -0.521]) tea(x, 0.207, 0.107, x < 0 ? jade : cream)
      bench(-0.383, 0.551, 0.581, 0.178, 0.32)
      // Two leaves and a bud mark the front of the tea counter.
      pad(jade, -0.371, 0.137, 0.219, 0.35, 0.138, 0.034)
      for (const t of both) {
        local(-0.371, 0.115, 0.235, () => blade(cream, 0.003, 0.077, 0.019, 0), 0, 0, t * 0.913)
      }
      seed(cream, -0.371, 0.163, 0.236, 0.011, 0.018, 0.008)
      teapot(-0.422, 0.178, 0.498, 0.763)
      tea(-0.214, 0.178, 0.58, cream)
      bundle(-0.889, 0, 0.096, 0.113, lime)
      bundle(-0.879, 0, -0.184, 0.121, red)
      drum(bark, -0.047, 0.073, 0.784, 0.091, 0.146, 0.078)
      drum(wood, -0.047, 0.149, 0.784, 0.116, 0.027, 0.111)
    }
    if (tech) {
      pad(dark, 0, 0.147, 0.227, 0.879, 0.094, 0.019)
      for (let i = 0; i < 6; i++)
        pad(i % 3 ? light : gold, -0.36 + 0.142 * i, 0.151, 0.241, 0.112, 0.024, 0.011)
    }
  }

  const builders = { grove, market, boat: dune ? caravan : skiff, reeds }
  if (!Object.hasOwn(builders, kind)) throw new Error('未知水岸小景。')
  builders[kind]()
  return batches
}

// World metres, yaw in radians. Markets face +Z, travellers face +X.
export function waterside(theme, style, props = []) {
  const root = new T.Group()
  root.name = theme === 'river' ? '江南水岸' : '赤沙水岸'
  const matrices = new Map()
  for (const [index, { kind, x = 0, y = 0, z = 0, yaw = 0, scale = 1 }] of props.entries()) {
    if (!matrices.has(kind)) matrices.set(kind, [])
    const m = new T.Matrix4().makeRotationY(yaw)
    m.scale(new T.Vector3(scale, scale, scale)).setPosition(x, y, z)
    matrices.get(kind).push({ m, index })
  }
  const tech = style === 'tech'
  function finish(layer) {
    if (layer === 'shade')
      return new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      })
    const material = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: tech ? 0.55 : 0.876,
      metalness: tech ? 0.12 : 0,
    })
    if (layer === 'light') {
      material.userData.nightGlow = tech ? 0x4ceaff : 0xff862c
      material.emissive.setHex(tech ? 0x174548 : 0x592407)
    }
    return material
  }
  const materials = {}
  for (const [kind, placements] of matrices) {
    for (const [layer, { positions, colors }] of pattern(kind, theme, style)) {
      const shadow = layer === 'shade'
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(colors, shadow ? 4 : 3))
      if (!shadow) g.computeVertexNormals()
      const material = (materials[layer] ??= finish(layer))
      const mesh = new T.InstancedMesh(g, material, placements.length)
      mesh.name = kind + '-' + layer
      mesh.userData.kind = kind
      mesh.castShadow = mesh.receiveShadow = layer === 'body'
      // Keep the original prop index across all passes so occlusion
      // culls a tree, its lantern and the soft footprint together.
      mesh.userData.propIndices = placements.map((row) => row.index)
      const tint = new T.Color()
      placements.forEach(({ m }, i) => {
        mesh.setMatrixAt(i, m)
        if (layer === 'body') {
          // Tint only by address. Adding a different site cannot recolour
          // the others or alter the colours of the lit glass.
          const offset = sin(7.819 * m.elements[12] + 3.327 * m.elements[14])
          mesh.setColorAt(i, tint.setRGB(0.944 + 0.053 * offset, 0.95 + 0.024 * offset, 0.944 - 0.053 * offset))
        }
      })
      root.add(mesh)
    }
  }
  return root
}
