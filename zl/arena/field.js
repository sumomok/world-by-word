// The tactical illustration uses only the defender's public projection and resolved
// orders. All decorative variation is seeded independently of the simulation.
const W = 1000,
  H = 530
const UP = 0.593,
  IN = 0.376
const rings = [
  { x: 364, y: 360, s: 1.12, left: -252, right: 269 },
  { x: 614, y: 266, s: 0.92, left: -279, right: 517 },
  { x: 840, y: 181, s: 0.76, left: -258, right: 313 },
]
const ink = '#193d3d',
  sun = '#f5cf86'
const TAU = Math.PI * 2
const laneU = (lane) => (lane - 1) * 79
const point = (r, u = 0, v = 0, z = 0) => [r.x + (u + v) * r.s, r.y + (u * UP - v * IN - z) * r.s]
function random(seed) {
  let n = seed
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}
function brush(c) {
  const gradient = (x, y, u, v, ...colors) => {
    const g = c.createLinearGradient(x, y, u, v)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  function paint(fill, line, width = 1) {
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (line) {
      c.lineWidth = width
      c.strokeStyle = line
      c.stroke()
    }
  }
  function path(a, fill, line, width) {
    c.beginPath()
    for (const p of a) {
      if (p.length === 2) c.lineTo(...p)
      else if (p.length === 4) c.quadraticCurveTo(...p)
      else c.bezierCurveTo(...p)
    }
    if (fill) c.closePath()
    paint(fill, line, width)
  }
  const stroke = (a, col, w) => path(a, null, col, w)
  function oval(x, y, w, h, fill, angle = 0) {
    c.beginPath()
    c.ellipse(x, y, w, h, angle, 0, TAU)
    paint(fill)
  }
  function bloom(x, y, w, h, col, transparent = '#ffffff00') {
    c.save()
    c.translate(x, y)
    c.scale(w, h)
    const g = c.createRadialGradient(0, 0, 0.14, 0, 0, 1)
    g.addColorStop(0, col)
    g.addColorStop(1, transparent)
    c.fillStyle = g
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  function placed(x, y, s, fn) {
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    fn()
    c.restore()
  }
  c.lineCap = c.lineJoin = 'round'
  return { c, path, stroke, oval, gradient, bloom, placed }
}

// Rough silhouettes and soft washes below the peaks give the far bank its haze.
function sky(b, rand) {
  const { c, gradient, oval, path, stroke, bloom } = b
  c.fillStyle = gradient(0, 0, 0, 247, '#cdded0', '#f9edcb', '#e0dfc1')
  c.fillRect(0, 0, W, H)
  bloom(179, 52, 200, 127, '#fff0bf')
  oval(178, 52, 26, 26, gradient(178, 29, 178, 78, '#e88457', '#f9d69e'))
  for (let i = 0; i < 27; i++) {
    const x = rand() * W,
      y = rand() * 83
    bloom(x, y, 25 + rand() * 111, 1 + rand() * 9, '#fff6d9af')
  }
  function ridge(profile, top, low, base) {
    const pts = [[-20, base]]
    for (let i = 0; i < profile.length - 1; i++) {
      const [x1, y1] = profile[i],
        [x2, y2] = profile[i + 1]
      let rough = 0
      for (let x = x1; x < x2; x += 2) {
        rough = rough * 0.76 + rand() * 5 - 2.3
        const f = (x - x1) / (x2 - x1)
        const y = y1 + (y2 - y1) * (1 - Math.cos(f * Math.PI)) * 0.5 + rough
        pts.push([x, y])
      }
    }
    pts.push([W + 20, base])
    path(pts, gradient(0, base - 132, 0, base, top, low))
    c.save()
    c.clip()
    for (const [x, y] of pts) {
      if (rand() < 0.52)
        stroke(
          [
            [x, y],
            [x + 3, y + rand() * 18, x + rand() * 35, y + rand() * 61],
          ],
          rand() < 0.5 ? '#f4f0cb29' : '#2c706c17',
          0.5 + rand() * 4,
        )
    }
    for (let i = 0; i < 32; i++)
      bloom(rand() * W, base - 45 * rand(), 45 + rand() * 115, 4 + rand() * 26, '#faf3d993')
    c.restore()
  }
  ridge(
    [
      [-10, 24],
      [28, 6],
      [74, 51],
      [95, 38],
      [168, 78],
      [230, 55],
      [281, 20],
      [306, 37],
      [367, 0],
      [402, 29],
      [462, -15],
      [570, 44],
      [627, 9],
      [648, 21],
      [675, -10],
      [735, 28],
      [813, 12],
      [913, 60],
      [1010, 8],
    ],
    '#7ea69d',
    '#edead0',
    122,
  )
  ridge(
    [
      [-10, 85],
      [32, 44],
      [81, 75],
      [126, 55],
      [171, 95],
      [220, 74],
      [280, 100],
      [342, 50],
      [381, 66],
      [440, 13],
      [465, 38],
      [512, 21],
      [598, 72],
      [701, 44],
      [751, 80],
      [860, 72],
      [893, 51],
      [933, 65],
      [979, 10],
      [1010, 24],
    ],
    '#487d79',
    '#c8d8bf',
    151,
  )
  for (let i = 0; i < 39; i++)
    bloom(rand() * W, 64 + rand() * 78, 26 + rand() * 115, 5 + rand() * 9, '#fffee4b0')
  ridge(
    [
      [-10, 102],
      [48, 76],
      [146, 114],
      [197, 108],
      [255, 133],
      [321, 91],
      [364, 108],
      [428, 68],
      [476, 88],
      [532, 52],
      [592, 100],
      [663, 47],
      [691, 68],
      [745, 49],
      [804, 84],
      [863, 82],
      [985, 38],
      [1010, 45],
    ],
    '#305f59',
    '#abbfa0',
    192,
  )
}

// Axis-aligned miniature buildings on the same two axonometric axes as the walls.
// u follows the parapet, v runs inland toward the upper right.
function architecture(b) {
  const { path, stroke, oval, gradient } = b
  const p = (u, v, h) => [u + v, u * UP - v * IN - h]
  function block(u, v, w, d, z, h, front, side, top, line, weight = 0.55) {
    path([p(u, v, z), p(u + w, v, z), p(u + w, v, z + h), p(u, v, z + h)], front, line, weight)
    path([p(u + w, v, z), p(u + w, v + d, z), p(u + w, v + d, z + h), p(u + w, v, z + h)], side, line, weight)
    path([p(u, v, z + h), p(u + w, v, z + h), p(u + w, v + d, z + h), p(u, v + d, z + h)], top, line, weight)
  }
  function roof(w, d, v, z, h, ornate, variant = 0) {
    const half = w / 2,
      ridge = w * 0.31,
      far = v + d,
      mid = v + d * 0.54,
      lift = h * 0.25
    const f0 = p(-half, v, z + lift),
      f1 = p(half, v, z + lift),
      f2 = p(half, far, z + lift)
    const back = p(-half, far, z + lift),
      r0 = p(-ridge, mid, z + h),
      r1 = p(ridge, mid, z + h)
    const eaves = p(0, v, z - lift * 0.88),
      side = p(half, mid, z - lift * 0.7),
      crown = p(0, mid, z + h - lift * 0.63)
    const tile = ornate ? '#245358' : ['#3d5b5b', '#4b6968', '#3f5451', '#5d6c5d'][variant]
    path([f0, back, f2, f1], '#253f3d', '#1f3631', 0.65)
    path(
      [f0, r0, [...crown, ...r1], f1, [...eaves, ...f0]],
      gradient(0, r0[1], 0, f1[1], ornate ? '#487773' : '#768a7c', tile, '#182e31'),
      '#263934',
      0.8,
    )
    path(
      [f1, r1, f2, [...side, ...f1]],
      gradient(r1[0], 0, f2[0], 0, '#2a5454', ornate ? '#619790' : '#71877c'),
    )
    for (let i = 1; i < w / 2; i++) {
      const k = i / (w / 2),
        a = 2 * k - 1
      stroke(
        [
          p(a * ridge, mid, z + h - lift * 0.31 * (1 - a * a)),
          [...p(a * half, v + d * 0.2, z + h * 0.12), ...p(a * half, v, z + lift * a * a)],
        ],
        i % 3 === 0 ? '#d5e2bd85' : '#122f3957',
        ornate ? 0.62 : 0.46,
      )
    }
    stroke([f1, [...side, ...f2]], '#f4d18d', ornate ? 1.4 : 0.62)
    stroke([f0, [...eaves, ...f1]], ornate ? '#122c2f' : '#1a3534', ornate ? 2.5 : 1.1)
    stroke([r0, [...crown, ...r1]], ornate ? '#f7c568' : '#bbc3a6', ornate ? 1.65 : 1)
    stroke([f0, r0], '#d8d1a3', 0.8)
    stroke([f1, r1, f2], ornate ? '#dcb361' : '#b4bfa5', ornate ? 1.3 : 0.7)
    if (ornate) {
      for (const [x, y] of [f0, f1, f2, r0, r1]) {
        stroke(
          [
            [x, y],
            [x - 1, y - 2, x + 1, y - 5],
          ],
          '#fdd474',
          0.95,
        )
        oval(x + 1, y - 5, 0.9, 0.9, '#ffdf90')
      }
      for (let i = 0; i < 8; i++) {
        const [x, y] = p((i / 7 - 0.5) * w * 0.9, v, z - 1.5)
        oval(x, y, 1.15, 0.95, '#f6b94c')
      }
    }
  }
  return { p, block, roof }
}
function house(b, rand, x, y, size) {
  b.placed(x, y, size, () => {
    const { block, roof } = architecture(b)
    const w = 13 + rand() * 17,
      d = 12 + rand() * 7,
      h = 11 + rand() * 5
    b.oval(2, 0, w * 0.95, d * 0.65, '#1f4e3d54', 0.21)
    block(-w / 2, -d / 2, w, d, 0, h, '#f2e2be', '#b7b798', '#e4d6ad', '#334c3eb0')
    block(-w * 0.36, -d / 2 - 0.25, w * 0.19, 0.4, 0, h * 0.7, '#422e22', '#664332', '#4a3521')
    for (let i = 0; i < 3; i++)
      block(
        w * (-0.07 + i * 0.17),
        -d / 2 - 0.2,
        w * 0.103,
        0.3,
        h * 0.36,
        h * 0.32,
        '#745740',
        '#80503d',
        '#ddae68',
      )
    block(w / 2, -d / 4, 0.2, d * 0.4, h * 0.4, h * 0.3, '#39514d', '#514739', '#393e35')
    roof(w + 5, d + 5, -d / 2 - 2.5, h, 7, false, Math.floor(rand() * 4))
  })
}

function tree(b, rand, x, y, s, pine = false) {
  const { oval, path, stroke } = b
  const warm = rand() < 0.094
  const dark = warm ? '#a5522d' : '#1a5948',
    mid = warm ? '#da7537' : rand() < 0.5 ? '#34805d' : '#5d9254',
    light = warm ? '#ffd47a' : '#a7bd66'
  oval(x - 2 * s, y, 8 * s, 2.9 * s, '#12342858')
  stroke(
    [
      [x, y],
      [x - s, y - 9 * s, x + 2 * s, y - 19 * s],
    ],
    '#3f4430',
    1.7 * s,
  )
  if (pine) {
    for (let i = 0; i < 5; i++) {
      const yy = y - (5 + i * 3.9) * s,
        w = (8 - i * 1.1) * s
      path(
        [
          [x - w, yy],
          [x - w * 0.4, yy - s, x, yy - 8 * s],
          [x + w * 0.4, yy - s, x + w, yy],
          [x + s, yy + s],
          [x - w * 0.6, yy + 1.6 * s],
        ],
        i < 3 ? dark : mid,
      )
      stroke(
        [
          [x - w * 0.72, yy],
          [x - w * 0.33, yy - s, x, yy - 6 * s],
        ],
        '#b5c773aa',
        0.8 * s,
      )
    }
  } else {
    for (let k = 0; k < 6; k++) {
      const xx = x + (rand() - 0.5) * 10 * s,
        yy = y - (7 + k * 0.98 + 2 * rand()) * s
      const r = (4 + rand() * 2) * s
      oval(xx, yy, r, r * 0.89, dark)
      oval(xx + s * 0.4, yy - r * 0.31, r * 0.95, r * 0.67, mid)
      oval(xx - r * 0.25, yy - r * 0.82, r * 0.52, r * 0.2, light, -0.28)
    }
  }
}

// Three physical waterways correspond to the three attackable sluices.
const channels = [
  [
    [211, 341],
    [280, 294, 289, 308, 359, 282],
    [460, 244, 500, 244, 541, 223],
    [630, 178, 690, 201, 780, 145],
    [858, 96, 916, 143, 1020, 75],
  ],
  [
    [287, 389],
    [392, 349, 404, 361, 520, 306],
    [625, 256, 669, 237, 751, 222],
    [848, 204, 865, 162, 1025, 112],
  ],
  [
    [377, 448],
    [493, 398, 545, 382, 609, 353],
    [698, 315, 746, 260, 824, 251],
    [891, 241, 949, 176, 1025, 179],
  ],
]
const shore = [
  [-40, 216],
  [9, 231, 21, 191, 73, 209],
  [105, 218, 133, 205, 158, 236],
  [167, 251, 180, 273, 211, 276],
  [235, 281, 244, 302, 259, 308],
  [265, 327, 323, 323, 349, 359],
  [365, 391, 395, 381, 414, 405],
  [467, 425, 460, 459, 497, 459],
  [516, 463, 510, 506, 550, 560],
]
function rock(b, x, y, s, wet = true) {
  b.placed(x, y, s, () => {
    b.oval(0, 0, 15, 4, '#17454685')
    b.path(
      [
        [-14, 0],
        [-10, -8],
        [-6, -10],
        [-1, -16],
        [6, -12],
        [11, -4],
        [13, -1],
        [2, 3],
      ],
      '#425d54',
    )
    b.path(
      [
        [-14, 0],
        [-10, -8],
        [-6, -10],
        [-1, -16],
        [6, -12],
        [0, -11],
        [-3, -5],
        [-7, -4],
        [-8, 0],
      ],
      '#a4af87',
    )
    b.path(
      [
        [0, 2],
        [2, -6],
        [6, -12],
        [12, -1],
      ],
      '#6c8774',
    )
    if (wet)
      b.stroke(
        [
          [-16, 0],
          [-6, 5, 2, 3],
          [9, 3, 15, 0],
        ],
        '#e5f3d8c0',
        1.15,
      )
  })
}
function bridge(b, x, y, s) {
  b.placed(x, y, s, () => {
    const { path, stroke } = b
    stroke(
      [
        [-27, -6],
        [0, -15, 11, 9, 28, 22],
      ],
      '#173b343c',
      11,
    )
    const a = [
      [-27, -14],
      [-4, -28, 14, -1, 32, 20],
      [26, 24],
      [3, -1, -14, -23, -32, -10],
    ]
    path(a, '#dbceb0', '#6b745f', 0.8)
    path(
      [
        [-32, -10],
        [-16, -24, 5, 0, 26, 24],
        [26, 28],
        [19, 25],
        [-7, -11, -17, -8, -20, 0],
        [-32, -6],
      ],
      '#a69e7e',
      '#555549',
    )
    stroke(
      [
        [-32, -13],
        [-16, -27, 5, -3, 26, 21],
      ],
      '#f9eaca',
      1.9,
    )
    for (let i = 0; i <= 7; i++) {
      const t = i / 7
      const xx = -32 + 58 * t,
        yy = -10 + 34 * t - 11 * Math.sin(t * Math.PI)
      stroke(
        [
          [xx, yy],
          [xx, yy - 4],
        ],
        '#e3c894',
        1.6,
      )
    }
  })
}
function terrain(b) {
  const { c, path, stroke, gradient, oval, bloom } = b,
    rand = random(1703)
  sky(b, rand)
  path(
    [
      [-20, 152],
      [122, 130, 218, 170, 312, 132],
      [515, 107, 591, 151, 719, 93],
      [826, 75, 922, 100, 1020, 80],
      [1010, 560],
      [-20, 560],
    ],
    gradient(0, 84, 0, H, '#abbc97', '#abc281', '#788f5d', '#3d704d'),
  )
  for (let n = 0; n < 320; n++) {
    const x = rand() * 1024,
      y = 143 - 0.065 * x + rand() * 23 - 5 * Math.sin(0.034 * x)
    tree(b, rand, x, y, 0.45 + rand() * 0.39, rand() > 0.4)
  }
  for (let n = 0; n < 415; n++) {
    const x = rand() * W,
      y = 122 + rand() * 430
    oval(
      x,
      y,
      8 + rand() * 51,
      3 + rand() * 13,
      ['#dcb95d38', '#b6d38f79', '#2d634636', '#f2de9173'][n % 4],
      -0.314,
    )
  }
  for (let n = 0; n < 64; n++) {
    const x = rand() * W,
      y = 150 + rand() * 403
    bloom(x, y, 30 + rand() * 58, 20 + rand() * 24, n % 3 ? '#c7ae635a' : '#26604b63')
  }
  for (let j = 0; j < 7; j++) {
    const y = 392 + j * 26
    stroke(
      [
        [678, y],
        [805, y - 35, 915, y + 14, 1039, y - 50],
      ],
      j % 2 ? '#9db953' : '#bfc273',
      19,
    )
    stroke(
      [
        [678, y + 8],
        [805, y - 21, 915, y + 24, 1039, y - 41],
      ],
      '#567450',
      1,
    )
  }
  for (const road of [
    [
      [10, 174],
      [95, 181, 212, 134, 317, 188],
      [405, 224, 572, 152, 742, 110],
      [899, 96, 932, 105, 1030, 115],
    ],
    [
      [302, 225],
      [358, 232, 440, 218, 519, 265],
      [605, 317, 602, 410, 763, 435],
      [846, 454, 978, 395, 1018, 410],
    ],
    [
      [590, 471],
      [670, 390, 746, 375, 856, 369],
      [929, 360, 983, 350, 1010, 313],
    ],
    [
      [533, 110],
      [656, 149, 705, 210, 729, 242],
      [782, 325, 885, 334, 990, 529],
    ],
    [
      [813, 110],
      [851, 183, 917, 242, 1018, 262],
    ],
  ]) {
    stroke(road, '#76664c68', 11)
    stroke(road, '#c8bc8d', 9)
    stroke(road, '#e4ce9c', 5)
  }
  // Silt, shallow shelf and sunlit reef.
  for (const [i, route] of channels.entries()) {
    const w = i === 1 ? 38 : 14
    for (const [color, d] of [
      ['#516447', 8],
      ['#dcc58e', 6],
      ['#4b7770', 2],
      ['#85c3af', 0],
      ['#478a82', -5],
      ['#67a298', -9],
    ])
      stroke(route, color, w + d)
  }
  path([...shore, [0, 560]], gradient(253, 227, 124, 536, '#72b9a8', '#3a9b98', '#1c777e', '#155861'))
  c.save()
  c.clip()
  stroke(shore, '#a5d4b632', 113)
  stroke(shore, '#82cbb891', 58)
  stroke(shore, '#d9ead69c', 23)
  stroke(shore, '#fcf6dc', 9.4)
  for (let i = 0; i < 1350; i++) {
    const x = rand() * 560,
      y = 195 + rand() * 340
    const len = 1 + rand() * 23,
      a = rand() * 3
    stroke(
      [
        [x, y],
        [x + len * 0.55, y + a, x + len, y - 0.8],
      ],
      i % 3 ? '#ffffdc4e' : '#063c422a',
      0.35 + rand() * 0.91,
    )
  }
  bloom(140, 242, 60, 128, '#fce29f70')
  for (let i = 0; i < 116; i++) {
    const x = 130 + (rand() - 0.5) * 104,
      y = 197 + rand() * 139
    stroke(
      [
        [x, y],
        [x + rand() * 13, y + rand() * 2],
      ],
      '#fdf0bf6d',
      0.9 + rand() * 0.85,
    )
  }
  c.restore()
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 60; j++) {
      const x = 326 + rand() * 690,
        yy = 497 - x * IN + (i - 1) * (107 - x * 0.057) + rand() * 12
      stroke(
        [
          [x, yy],
          [x + rand() * 8 + 1, yy - 1],
        ],
        '#f3eacb7d',
        0.8,
      )
    }
  }
  // Town blocks. Keep the navigation channels and their sight lines clear.
  const village = []
  for (let i = 0; i < 910; i++) {
    const x = rand() * 1020,
      y = 99 + rand() * 449
    const channelY = 497 - x * IN,
      off = Math.abs(y - channelY)
    const close = off < 18 || Math.abs(off - (104 - 0.056 * x)) < 9
    if (close || y > 143 + x * UP || y < 141 - 0.058 * x) continue
    if (rings.some((r) => Math.abs(r.y + (x - r.x) * UP - y) < r.s * 17)) continue
    const size = 0.49 + 0.00173 * y
    if (village.some(([u, v]) => (u - x) ** 2 + 3 * (v - y) ** 2 < (8 * size) ** 2)) continue
    let building = rand() < 0.47 && y > 139 - 0.02 * x
    if (x > 720 && y > 377 && y < 470 && x < 944) building = false
    village.push([x, y, size * (0.65 + rand() * 0.68), building])
  }
  village.sort((a, b) => a[1] - b[1])
  for (const [x, y, s, building] of village) {
    if (building) house(b, rand, x, y, s)
    else tree(b, rand, x, y, s, rand() < 0.42)
  }
  for (const [x, y, s] of [
    [501, 318, 1.05],
    [737, 230, 0.98],
    [441, 254, 0.6],
    [580, 365, 0.57],
    [838, 245, 0.49],
    [932, 147, 0.7],
  ])
    bridge(b, x, y, s)
  for (const [x, y, s] of [
    [97, 148, 0.57],
    [325, 148, 0.46],
    [550, 127, 0.56],
    [933, 109, 0.74],
    [982, 113, 0.54],
  ]) {
    b.placed(x, y, s, () => {
      const { block, roof } = architecture(b)
      for (let j = 0; j < 4; j++) {
        const w = 22 - j * 3
        block(-w / 2, -w / 2, w, w, j * 16, 14, '#eac692', '#a57143', '#eeddab')
        roof(w + 16, w + 15, -w / 2 - 7, j * 16 + 12, 11, true)
      }
      stroke(
        [
          [0, -67],
          [0, -83],
        ],
        '#986938',
        1.9,
      )
      oval(0, -80, 2.7, 3, '#f5c465')
    })
  }
  for (let i = 0; i < 24; i++)
    bloom(15 + rand() * W, 107 + rand() * 30, 72 + rand() * 38, 10 + rand() * 32, '#fff3cf70')
  for (const [x, y, s] of [
    [14, 232, 1.4],
    [30, 223, 0.9],
    [47, 237, 0.4],
    [203, 288, 0.56],
    [183, 297, 0.81],
    [254, 319, 0.67],
    [498, 504, 0.67],
    [465, 464, 1.1],
    [449, 456, 0.6],
    [474, 489, 0.29],
  ])
    rock(b, x, y, s)
  for (let i = 0; i < 30; i++) {
    const x = rand() * 140 - 14,
      y = 190 + x * 0.18 + rand() * 12
    rock(b, x, y, 0.55 + rand() * 0.66)
    tree(b, rand, x, y - 6, 0.69 + rand() * 0.91, true)
  }
}

// Build an actual span on each side of every arch. A destroyed section can
// therefore disappear without painting over the surviving streets behind it.
function rampart(b, g, rand, start, end) {
  const { path, stroke } = b,
    { p, block } = g
  const span = end - start
  if (span <= 0) return
  block(start, 0, span, 17, 0, 31, '#7f8c7c', '#545d57', '#c8be96', '#424f43')
  path(
    [p(start - 2, -5, 0), p(end + 1, -5, 0), p(end, 0, 31), p(start, 0, 31)],
    b.gradient(...p(start, 0, 0), ...p(start, 0, 31), '#475954', '#7c9285', '#bab59a'),
  )
  const n = Math.round(span / 10)
  for (let i = 0; i < 6; i++) {
    const v = -5 + i * 0.8,
      h = i * 5
    stroke([p(start, v, h), p(end, v, h)], '#1d3d3d5c', 0.65)
    for (let k = 0; k < n; k++) {
      const a = start + ((k + (i % 2) * 0.5) * span) / n
      stroke([p(a, v, h), p(a, v + 0.8, h + 5)], '#2f413c85', 0.64)
      if (rand() < 0.62)
        stroke(
          [p(a + 0.6, v, h + 2), p(a + span / n - 0.75, v, h + 2)],
          rand() < 0.43 ? '#2c45473b' : '#ffebbc4f',
          3.76,
        )
    }
  }
  for (let i = 0; i < n; i++)
    block(start + (i * span) / n, 13, (span / n) * 0.6, 3, 31, 5, '#a49a7d', '#69766c', '#ebdcac', '#475448')
  block(start, -1, span, 4, 27, 4, '#86795b', '#59605a', '#f0daaa', '#4b4e46')
  for (let i = 0; i < n; i++) {
    const x = start + (i * span) / n
    block(x, -1, (span / n) * 0.56, 4, 31, 6, '#ded2a5', '#77765e', '#fff1ca', '#4a564b')
    stroke([p(x + 1.9, -1, 33), p(x + 1.9, -1, 35)], '#445549', 1.2)
  }
  for (let k = 0; k <= span - 14; k += 56) {
    const x = start + k + 11
    block(x, -5, 5, 5, 0, 28, '#988c75', '#575c54', '#e2cb9a', '#525c4c')
  }
}
function pavilion(b, g, w, z, tiers) {
  const { p, block, roof } = g
  const { stroke, oval } = b
  block(-w / 2 - 2, -6, w + 4, 34, z - 5, 5, '#d8c49a', '#877d61', '#fff0bf', '#635941')
  for (let i = 0; i < tiers; i++) {
    const v = i * 3,
      width = w * 0.86 - 10 * i,
      d = 24 - 5 * i,
      h = z + i * 23
    block(-width / 2, v - 1, width, d, h, 16, '#753720', '#542e20', '#cd8d49', '#3e3024')
    block(-width / 2 - 0.6, v - 3, width + 1.2, 1.5, h + 1, 4, '#a44624', '#863522', '#f4b253', '#5e351e')
    for (let j = 0; j <= 6; j++) {
      const a = (j / 6 - 0.5) * width
      stroke([p(a, v - 2, h + 1), p(a, v - 2, h + 15)], '#f19846', 1.8)
      if (j < 6) block(a + 1.3, v - 1.3, width / 6 - 2.3, 0.5, h + 6, 6, '#1d3533', '#3d4635', '#ddb05e')
    }
    for (let j = 0; j < 3; j++)
      stroke([p(width / 2, v + (j * d) / 3, h + 1), p(width / 2, v + (j * d) / 3, h + 14)], '#bd8046', 1.8)
    stroke([p(-width / 2 - 2, v - 1, h + 13), p(width / 2 + 2, v - 1, h + 13)], '#ebc370', 2)
    if (w > 40)
      for (const m of [-1, 1]) {
        const [x, y] = p(m * width * 0.45, v - 7, h + 5)
        stroke(
          [
            [x, y - 6],
            [x, y + 6],
          ],
          '#ac5530',
          1,
        )
        oval(x, y, 2.7, 3.7, '#ea471c')
        oval(x - 0.6, y - 0.6, 1.25, 2.25, '#ffbc4d')
      }
    roof(width + 18, d + 19, v - 9, h + 15, i === tiers - 1 ? 18 : 14, true)
  }
}
function sluice(b, g, central, hp, tier, boosted, rand) {
  const { p, block } = g
  const { c, stroke, path, oval } = b
  const w = central ? 37 : 19,
    h = central ? 43 : 33,
    a = central ? 12 : 7
  if (hp <= 0) {
    // Rubble still stands at the edges of the breached span.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const width = w * 0.6 - i * (w * 0.09),
          x = side === -1 ? -w : w - width
        block(x, -3 + rand() * 4, width, 16 - i, 4 * i, 4 + rand() * 2, '#817d67', '#615e53', '#ada680', ink)
      }
      for (let i = 0; i < 9; i++)
        rock(b, side * (0.3 + 0.6 * rand()) * w, (rand() - 0.48) * w * 0.86, 0.24 + rand() * 0.24)
    }
    return
  }
  block(-w, -5, w * 2, 28, 0, h, '#85846f', '#495f57', '#dfc895', ink)
  for (let i = 0; i < h; i += 5) {
    stroke([p(-w, -5, i), p(w, -5, i)], '#33443880', 0.59)
    for (let j = -w; j < w - 13; j += 12) {
      const x = j + (i % 2 ? 0 : 6)
      stroke([p(x, -5, i), p(x, -5, i + 5)], '#283e3963', 0.58)
    }
  }
  for (const side of [-1, 1]) block(side * w - 2, -8, 4, 21, 0, h + 1, '#aa9c7d', '#65634e', '#fae2ac', ink)
  const arch = [
    p(-a, -6, -1),
    p(-a, -6, a),
    [...p(-a, -6, 2.43 * a), ...p(a, -6, 2.43 * a), ...p(a, -6, a)],
    p(a, -6, -1),
  ]
  stroke(arch, '#514533', 7.1)
  stroke(arch, '#d5bf8e', 4.5)
  path(arch, '#182d2a', '#3e4030', 1.1)
  c.save()
  c.clip()
  for (let j = -a; j < a; j += 3) stroke([p(j, -6, 0), p(j, -6, a * 2.2)], '#705539', 1)
  for (let i = 0; i < 4; i++) stroke([p(-a, -6, i * 5), p(a, -6, i * 5)], '#6b4932', 1.5)
  c.restore()
  stroke([p(-a, -6, 0), p(a, -6, 0)], '#c4f2d9', 1.8)
  if (central) {
    block(-9, -6, 18, 1, 28, 6, '#113b35', '#8c7132', '#f2cc7e', sun)
    for (let i = -5; i < 7; i += 5) oval(...p(i, -7, 31), 1.56, 1.86, sun)
  }
  if (hp < 68) {
    for (const side of [-1, 1]) {
      const points = []
      for (let i = 0; i < (hp < 35 ? 8 : 5); i++)
        points.push(p(side * (w * 0.6 + rand() * w * 0.25), -5, h - i * 4))
      stroke(points, '#392f28', 1.65)
    }
  }
  if (central) pavilion(b, g, 64, h + 2, tier)
  else {
    block(-w, -6, w * 2, 4, h - 2, 3, '#ceb889', '#585047', '#ffe3ac', ink)
    for (let i = -w + 2; i < w; i += 10) block(i, -6, 6, 4, h + 1, 5, '#bca280', '#6a604b', '#f8e1ae', ink)
  }
  if (boosted) {
    for (let i = -a; i <= a; i += 4) {
      stroke([p(i, -10, 0), p(i, -15, 10)], '#70472c', 3.6)
      stroke([p(i, -10, 0), p(i, -15, 10)], sun, 1.7)
    }
    stroke([p(-a - 2, -13, 5), p(a + 2, -13, 5)], '#183b35', 4)
    stroke([p(-a - 2, -13, 5), p(a + 2, -13, 5)], '#7cedca', 1.55)
  }
}
function fortress(b, r, wall, index) {
  const { c, path, placed, oval } = b,
    rand = random(203 + index)
  const g = architecture(b),
    p = g.p
  placed(r.x, r.y, r.s, () => {
    path([p(r.left, -13, 0), p(r.right, -13, 0), p(r.right, 18, 0), p(r.left, 18, 0)], '#062f354d')
    let next = r.left
    for (let i = 0; i < 3; i++) {
      const a = laneU(i),
        hw = i === 1 ? 37 : 19
      rampart(b, g, rand, next, a - hw)
      placed(a, a * UP, 1, () => sluice(b, g, i === 1, wall.hp[i], index === 2 ? 3 : 2, wall.slots[i], rand))
      next = a + hw
    }
    rampart(b, g, rand, next, r.right)
    for (const u of [-196, 151, 310, 465]) {
      if (u > r.right - 25) continue
      placed(u, u * UP, 0.92, () => {
        g.block(-17, -5, 34, 28, 0, 40, '#8d8d79', '#576353', '#d9d0a1', '#46514a')
        g.block(-3, -6, 6, 1, 20, 9, '#353a32', '#4d5545', '#e6cf98')
        pavilion(b, g, 34, 42, 1)
      })
    }
    if (!wall.fallen) {
      for (let i = 0; i < wall.garrison * 3; i++) {
        const [x, y] = p(-50 - (i % 3) * 5 + Math.floor(i / 6) * 162 + (i % 6 >= 3 ? 8 : 0), 7, 34)
        oval(x, y - 4, 2.4, 3.2, '#214372')
        oval(x, y - 7, 1.7, 1.9, '#e1b580')
        oval(x, y - 8.6, 2.1, 1.5, '#133654')
        b.stroke(
          [
            [x + 2, y],
            [x + 2, y - 14],
          ],
          '#5d3222',
          1,
        )
      }
    }
  })
  if (index > 0) {
    c.fillStyle = index === 2 ? '#f8ebbf27' : '#d6efdd17'
    c.fillRect(0, 0, W, H)
  }
}

function flag(b, x, y, s, t, red = false) {
  b.placed(x, y, s, () => {
    const dy = 3 * Math.sin(t * 3 + x)
    b.stroke(
      [
        [0, 0],
        [0, -37],
      ],
      '#483920',
      1.8,
    )
    b.oval(0, -37, 1.5, 2, sun)
    b.path(
      [
        [0, -34],
        [-12, -38 + dy, -19, -29 - dy, -30, -35],
        [-25, -27 + dy],
        [-30, -21],
        [-16, -16 - dy, -10, -24 + dy, 0, -20],
      ],
      red ? '#b83a20' : '#124b77',
      '#ffe3a1',
      1,
    )
    b.path(
      [
        [-6, -27],
        [-10, -31],
        [-14, -27],
        [-10, -23],
      ],
      '#fff0bb',
    )
  })
}
function vessel(b, x, y, s, t) {
  b.placed(x, y, s, () => {
    const { path, stroke, oval, gradient, c } = b
    oval(-4, 1, 48, 8, '#173e456e', -0.27)
    for (let i = 0; i < 3; i++)
      stroke(
        [
          [30, -9],
          [9, 7, -31, 14 + i, -62, 17 + 4 * Math.sin(t + i)],
        ],
        '#defff7b0',
        1 + i * 0.35,
      )
    c.translate(0, Math.sin(t * 2 + x) * 1.35)
    path(
      [
        [-42, -11],
        [-9, -9, 29, -18, 43, -25],
        [35, -9],
        [10, 4, -18, 13, -34, 9],
      ],
      '#613822',
      '#392f26',
    )
    path(
      [
        [-42, -11],
        [-35, -21],
        [33, -31],
        [43, -25],
        [15, -10, -9, -7, -42, -11],
      ],
      '#bd8745',
      '#53341e',
    )
    stroke(
      [
        [-38, -3],
        [8, -3, 41, -20],
      ],
      '#ffbf71',
      1.72,
    )
    for (let i = 0; i < 6; i++) {
      const xx = i * 9 - 27
      oval(xx, -3 - 0.18 * xx, 2.45, 2.1, '#221e1c')
    }
    for (const [u, v, k] of [
      [-23, -16, 0.65],
      [19, -23, 0.56],
      [-1, -19, 1],
    ])
      b.placed(u, v, k, () => {
        stroke(
          [
            [0, 3],
            [0, -69],
          ],
          '#4c2d18',
          1.85,
        )
        stroke(
          [
            [25, 4],
            [0, -61],
            [-22, 9],
          ],
          '#dcc180',
          0.68,
        )
        path(
          [
            [-10, -4],
            [-16, -26, -14, -46, -9, -58],
            [12, -65],
            [23, -47, 21, -23, 14, -10],
          ],
          gradient(-15, 0, 21, 0, '#7e281c', '#cf3f1d', '#ed6740', '#af321d'),
          '#782613',
          1.2,
        )
        for (let i = 0; i <= 6; i++) {
          const yy = -4 - i * 9,
            m = Math.sin((Math.PI * i) / 6)
          stroke(
            [
              [-11 - m * 2, yy],
              [2, yy - 4, 14 + 4 * m, yy - 7],
            ],
            '#74321c',
            1.48,
          )
          stroke(
            [
              [-11 - m * 2, yy - 1],
              [2, yy - 5, 14 + 4 * m, yy - 8],
            ],
            '#f3bb6c',
            0.62,
          )
        }
        path(
          [
            [1, -26],
            [-5, -34],
            [1, -43],
            [8, -35],
          ],
          '#f8bb67',
        )
        path(
          [
            [-1, -69],
            [-7, -72, -15, -65 + Math.cos(t * 3) * 2, -29, -72],
            [-17, -59, -9, -68, -1, -63],
          ],
          '#e54824',
        )
      })
    stroke(
      [
        [-21, 9],
        [12, 5, 36, -8],
      ],
      '#edfff4',
      1.22,
    )
  })
}
function surge(b, view, time) {
  const { stroke, oval, bloom, placed } = b
  const rand = random(99)
  for (let i = 0; i < 105; i++) {
    const y = 223 + rand() * 315,
      x = rand() * Math.max(18, (y - 180) * 1.32)
    const t = time * 2 + i,
      l = rand() * 17 + 2
    stroke(
      [
        [x + Math.sin(t) * 6, y],
        [x + l * 0.5, y + 1 + Math.cos(t), x + l, y],
      ],
      '#e6fcdfb0',
      1,
    )
  }
  // Wind on the river and isolated gulls on the open water.
  for (let j = 0; j < 7; j++) {
    const x = 66 + j * 18 + 18 * Math.sin(0.35 * time + j),
      y = 115 + Math.sin(j) * 22 + Math.cos(time * 1.3 + j) * 3
    const h = 3 * Math.cos(time * 3 + j)
    stroke(
      [
        [x - 7, y - h],
        [x - 3, y - 4, x, y],
        [x + 3, y - 5, x + 7, y - h],
      ],
      '#173e41bb',
      1.34,
    )
  }
  for (const [i, r] of rings.entries()) {
    const w = view.walls[i]
    for (const u of [-195, 151, 310, 465, -43, 45]) {
      if (u > r.right - 25) continue
      const [x, y] = point(r, u, 5, Math.abs(u) > 100 ? 64 : 39)
      flag(b, x, y, r.s * (Math.abs(u) > 100 ? 0.85 : 1.08), time, w.fallen)
    }
    for (let lane = 0; lane < 3; lane++) {
      const [x, y] = point(r, laneU(lane), -9)
      const breached = !w.hp[lane],
        wet = w.water[lane]
      if (breached || wet)
        placed(x, y, r.s, () => {
          const l = breached ? 34 : 5 + wet,
            a = breached ? 8 : 2
          for (let j = 0; j < 14; j++) {
            const f = (j / 14 + time * 0.61) % 1
            const xx = (f - 0.8) * l * 2
            stroke(
              [
                [xx - l * 0.46, -xx * 0.38 + 3],
                [xx, -xx * 0.38 + a, xx + l * 0.58, -xx * 0.38 - 1],
              ],
              j % 3 ? '#d6ffebbc' : '#236b75ab',
              1.8 * (1 - f),
            )
          }
          if (breached) {
            for (const m of [-1, 1]) {
              for (let j = 0; j < 8; j++) {
                const f = (j * 0.131 + time * 0.29) % 1
                oval(
                  m * 18 - f * 15 + 5 * Math.sin(j + time),
                  -16 - f * 45,
                  4 + f * 8,
                  7 + f * 5,
                  '#243d4260',
                )
              }
              bloom(m * 19, -11, 24, 28, '#f87122be')
              oval(m * 19, -9, 3, 5 + 2 * Math.sin(time * 4), '#ffca59', 0.3)
            }
          }
        })
    }
  }
  for (const [i, [x, y, s]] of [
    [44, 297, 0.56],
    [109, 340, 0.83],
    [180, 311, 0.39],
    [71, 454, 0.83],
    [212, 420, 1.22],
    [337, 480, 0.78],
    [32, 389, 0.46],
    [177, 521, 0.59],
  ].entries())
    vessel(b, x + Math.sin(time * 0.6 + i) * 1.75, y, s, time)
  for (let i = 1; i <= view.front && i < rings.length; i++) {
    const [x, y] = point(rings[i], 0, -117)
    vessel(b, x, y, 0.58, time)
  }
  if (!view.last) return
  const r = rings[view.last.wall]
  function arc(from, to, color, scale = 1) {
    const [x, y] = from,
      [xx, yy] = to,
      h = Math.abs(x - xx) * 0.32
    const mid = [(x + xx) * 0.5, (y + yy) * 0.5 - h]
    const curve = [from, [...mid, ...to]]
    stroke(curve, '#27483c88', 3 * scale)
    stroke(curve, color, 1.55 * scale)
    for (let j = 0; j < 3; j++) {
      const f = (time * 0.72 + j / 3) % 1,
        u = x + (xx - x) * f,
        v = y + (yy - y) * f - 2 * (1 - f) * f * h
      bloom(u, v, 9, 9, color)
      oval(u, v, 3 * scale, 2 * scale, '#fff3cb')
    }
  }
  view.last.impacts.forEach((impact, i) => {
    if (!impact) return
    const [x, y] = point(r, laneU(i), -11, 9)
    const start = view.last.wall === 0 ? [251, 396] : point(r, 0, -107, 12)
    arc(start, [x, y], '#ffb244', r.s)
    bloom(x, y, 25, 22, '#ff8537')
    const sparks = random(i + 9)
    for (let j = 0; j < 13; j++) {
      const f = (time * 1.7 + j * 0.49) % 1
      oval(
        x + (sparks() - 0.5) * f * 47,
        y - Math.sin(f * Math.PI) * sparks() * 27,
        2 * (1 - f),
        2.3 * (1 - f),
        '#fff3bf',
      )
    }
  })
  if (view.order?.type === 'reserve')
    arc(point(r, 20, 14, 19), point(rings[view.last.wall + 1], -56, -8, 34), '#8affea')
  if (view.order?.type === 'sally')
    arc(point(r, -38, -1, 37), view.last.wall === 0 ? [205, 384] : point(r, 0, -106, 23), '#acf7ff')
  if (view.order?.type === 'reclaim' && view.last.event === 'reclaim')
    arc(point(r, -41, 7, 43), point(rings[view.front], 32, 8, 38), '#aeffcc')
  if (view.order?.type === 'brace') {
    const [x, y] = point(r, laneU(view.order.lane), -9, 0)
    bloom(x, y, 30, 30, '#85eec2b3')
    stroke(
      [
        [x - 26, y - 7],
        [x + 5, y + 22, x + 23, y + 8],
      ],
      '#9bfce6',
      2.5,
    )
  }
}

function placards(b, view, width) {
  const { c, stroke, placed } = b
  const scale = Math.min(1.52, Math.max(0.9, 745 / width))
  for (const [i, r] of rings.entries()) {
    const w = view.walls[i],
      active = view.front === i
    const [x, y] = point(r, 0, 10)
    const h = 20 * scale,
      cy = Math.max(h + 9, y - r.s * (i === 2 ? 168 : 140) - h)
    const base = active ? '#103f39' : w.fallen ? '#733a2c' : '#fff6dc'
    const fg = active || w.fallen ? '#fff6d7' : ink
    const accent = active ? '#ffd587' : w.fallen ? '#ffc29a' : '#226354'
    stroke(
      [
        [x, cy + h],
        [x, y - 103 * r.s],
      ],
      '#0a2e2966',
      3,
    )
    stroke(
      [
        [x, cy + h],
        [x, y - 103 * r.s],
      ],
      '#fff2b4',
      1.4,
    )
    placed(x, cy, scale, () => {
      c.shadowColor = '#1528215e'
      c.shadowOffsetY = 2
      c.shadowBlur = 6
      c.beginPath()
      c.roundRect(-69, -20, 138, 40, 6)
      c.fillStyle = base
      c.fill()
      c.shadowColor = 'transparent'
      c.strokeStyle = active ? '#ffd585' : '#534a3044'
      c.lineWidth = 1.5
      c.stroke()
      c.textBaseline = 'middle'
      c.font = '600 18px "PingFang SC","Hiragino Sans GB",sans-serif'
      c.textAlign = 'left'
      c.fillStyle = fg
      c.fillText(w.name, -57, -3)
      c.font = w.fallen ? '600 16px "PingFang SC",sans-serif' : '600 16px Menlo,monospace'
      c.textAlign = 'right'
      c.fillStyle = w.fallen ? accent : fg
      c.fillText(w.fallen ? '失守' : w.integrity + '%', 57, -3)
      c.fillStyle = active || w.fallen ? '#fff5ca42' : '#20302d38'
      c.fillRect(-56, 10, 112, 3.4)
      c.fillStyle = w.integrity < 35 ? '#f07746' : accent
      c.fillRect(-56, 10, w.integrity * 1.12, 3.4)
    })
  }
}
function wash(b, view) {
  for (let i = 0; i < 3; i++) {
    const wet = view.walls.reduce((t, w) => t + (w.hp[i] === 0 ? 20 : w.water[i]), 0)
    if (wet) {
      const x = rings[view.last?.wall || 0].x + laneU(i)
      b.c.save()
      b.c.beginPath()
      b.c.rect(0, 0, x + 56, H)
      b.c.clip()
      const entry = channels[i][0][0]
      const tint = (col) => b.gradient(entry, 0, entry + 98, 0, '#8fcdb900', col)
      b.stroke(channels[i], tint('#8dbfc190'), 24 + wet * 1.5)
      b.stroke(channels[i], tint('#36878caa'), 17 + wet)
      b.stroke(channels[i], tint('#a9ead674'), 1.5 + wet * 0.4)
      b.c.restore()
    }
  }
}
function texture(c, width, height) {
  // Tiny pigment variation across the whole illustration. Done once per
  // resolution on a cached transparent layer, never on an animation frame.
  const rand = random(5050)
  const dots = c.createImageData(width, height)
  const bytes = dots.data
  for (let i = 0; i < bytes.length; i += 4) {
    const light = rand() > 0.5
    bytes[i] = light ? 255 : 25
    bytes[i + 1] = light ? 242 : 52
    bytes[i + 2] = light ? 192 : 43
    bytes[i + 3] = rand() * 16
  }
  c.putImageData(dots, 0, 0)
}
function foreground(b) {
  const rand = random(89)
  // A pine-covered ridge occludes the far ends of the fortifications.
  for (const [cx, cy, s] of [
    [652, 61, 0.7],
    [356, 109, 0.79],
    [75, 182, 1],
    [476, 511, 1.26],
  ]) {
    for (let i = 0; i < 55; i++) {
      const x = cx + s * (rand() - 0.54) * 94,
        y = cy + s * (rand() * 28 + 17 * Math.cos(x / 26 + cx))
      rock(b, x, y, (rand() + 1.1) * s, false)
      tree(b, rand, x, y - 9 * s, s * (1.12 + rand() * 0.83), rand() > 0.2)
    }
    b.bloom(cx - 32 * s, cy - 2 * s, s * 80, s * 28, '#fbf5cc67')
  }
  for (let i = 0; i < 6; i++) {
    b.bloom(i * 178 + 21, 127 - i * 11, 92, 16, '#f6f0dd9c')
  }
  // Narrow canal at the near bank of the cultivated terrace.
  const bend = [
    [700, 555],
    [723, 475, 819, 484, 907, 450],
    [986, 421, 1025, 430, 1070, 389],
  ]
  b.stroke(bend, '#ac9e70', 25)
  b.stroke(bend, '#e0c994', 22)
  b.stroke(bend, '#256967', 16)
  b.stroke(bend, '#5ca59b', 12)
  b.stroke(bend, '#afe3bf8c', 2)
  for (let i = 0; i < 52; i++) {
    const x = 745 + rand() * 262,
      y = 783 - x * 0.35 + rand() * 21
    const size = rand() * 0.66 + 1
    if (Math.abs(x - 870) < 38) continue
    if (i % 6 === 2) house(b, rand, x, y - 18, size * 0.9)
    else tree(b, rand, x, y - 12, size, i % 3 === 0)
  }
  bridge(b, 865, 463, 0.92)
  b.placed(900, 519, 1.08, () => {
    const g = architecture(b)
    g.block(-30, -4, 60, 29, 0, 14, '#e2d0ac', '#a4a68a', '#e0c795', '#523b23')
    pavilion(b, g, 58, 15, 2)
  })
  for (let i = 0; i < 58; i++) {
    const x = 512 + rand() * 522
    const y = 540 + rand() * 24 - 44 * Math.cos((x - 500) / 94)
    rock(b, x, y, 1.8 + rand() * 1.5, x < 534)
    tree(b, rand, x, y - 14, 1.8 + rand() * 0.9, i % 3 === 0)
  }
}

// Cache the landscape across turns and the full scene across ambient frames.
// Rendering cannot advance the game. Scrubbing or replaying updates only the
// projected view, and deleting a player releases its backing stores.
export function mountField(container) {
  const make = () => document.createElement('canvas')
  const canvas = make(),
    land = make(),
    scene = make(),
    grain = make()
  const description = container.getAttribute('role') === 'img' ? container : canvas
  const original = description.getAttribute('aria-label')
  if (description === canvas) canvas.setAttribute('role', 'img')
  else canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'display:block;width:100%;height:100%;'
  container.replaceChildren(canvas)
  const c = canvas.getContext('2d', { alpha: false })
  let view = null,
    changed = true,
    dead = false,
    id = 0,
    visible = true,
    lastDraw = -1000
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  function schedule() {
    if (!id && !dead && visible && view) id = requestAnimationFrame(draw)
  }
  function draw(now) {
    id = 0
    if (dead || !view || !visible) return
    if (!changed && now - lastDraw < 1000 / 24) {
      schedule()
      return
    }
    const cssWidth = container.clientWidth,
      cssHeight = container.clientHeight
    if (!cssWidth || !cssHeight) return
    const width = Math.min(2048, Math.max(1000, Math.round(cssWidth * window.devicePixelRatio)))
    const height = Math.min(1480, Math.round((width * cssHeight) / cssWidth))
    if (!height) return
    const scaled = (ctx) => {
      ctx.setTransform(width / W, 0, 0, height / H, 0, 0)
      return brush(ctx)
    }
    if (canvas.width !== width || canvas.height !== height) {
      for (const layer of [canvas, land, scene, grain]) {
        layer.width = width
        layer.height = height
      }
      terrain(scaled(land.getContext('2d')))
      texture(grain.getContext('2d'), width, height)
      changed = true
    }
    if (changed) {
      const dst = scene.getContext('2d')
      dst.resetTransform()
      dst.drawImage(land, 0, 0)
      const b = scaled(dst)
      wash(b, view)
      for (let i = rings.length - 1; i >= 0; i--) fortress(b, rings[i], view.walls[i], i)
      foreground(b)
      dst.resetTransform()
      dst.drawImage(grain, 0, 0)
    }
    c.resetTransform()
    c.drawImage(scene, 0, 0)
    const painter = scaled(c)
    surge(painter, view, motion.matches ? 0 : now / 1000)
    placards(painter, view, cssWidth)
    lastDraw = now
    changed = false
    if (!motion.matches) schedule()
  }
  function resize() {
    changed = true
    schedule()
  }
  const sizes = new ResizeObserver(resize)
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    schedule()
  })
  sizes.observe(container)
  intersection.observe(container)
  motion.addEventListener('change', resize)
  return {
    update(frame) {
      if (dead) return
      view = frame
      description.setAttribute(
        'aria-label',
        (original || '陈塘关') +
          '，第 ' +
          view.tick +
          ' 回合。' +
          view.walls.map((w) => w.name + (w.fallen ? '失守' : '剩余 ' + w.integrity + '%')).join('，'),
      )
      resize()
    },
    destroy() {
      dead = true
      cancelAnimationFrame(id)
      sizes.disconnect()
      intersection.disconnect()
      motion.removeEventListener('change', resize)
      if (description !== canvas) {
        if (original === null) description.removeAttribute('aria-label')
        else description.setAttribute('aria-label', original)
      }
      canvas.remove()
      for (const layer of [canvas, land, scene, grain]) layer.width = layer.height = 0
    },
  }
}
