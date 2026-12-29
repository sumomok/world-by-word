// A miniature stage with illustrated backdrops. Keep the lightest band of
// paper behind the playable island so its roofs remain easy to pick out.
// Each row gives the zenith, horizon, lower margin and distant ink colour.
const paper = {
  river: [
    ['#92d4dd', '#fff2c8', '#79bdb9', '#317d78'],
    ['#79678d', '#ffcc8c', '#a26e7b', '#473c63'],
    ['#162249', '#45879a', '#183756', '#102846'],
  ],
  dune: [
    ['#92d0df', '#ffdfa1', '#df9464', '#ae5837'],
    ['#8d5681', '#ffb365', '#bb5751', '#722f4b'],
    ['#22204c', '#a86b8e', '#432348', '#291e41'],
  ],
  snow: [
    ['#8ab6d6', '#fff0d8', '#80a9ce', '#4d709b'],
    ['#777bab', '#ffd4b3', '#9089ae', '#4c4979'],
    ['#11183c', '#448197', '#192c51', '#132349'],
  ],
  sky: [
    ['#ac9adf', '#ffe0c3', '#9785bb', '#70569e'],
    ['#764f99', '#ffb699', '#995986', '#4c347c'],
    ['#140f3e', '#856aba', '#261c55', '#211746'],
  ],
}
export function paperSky(c, w, h, theme, phase, sequence) {
  c.save()
  c.scale(w / 1536, h / 1024)
  const W = 1536,
    H = 1024
  const rnd = sequence(571),
    stars = sequence(316)
  const day = phase === 'day',
    night = phase === 'night'
  const [zenith, haze, bottom, ink] = paper[theme][day ? 0 : night ? 2 : 1]
  const light = night ? '#e8f9ff' : day ? '#fffadc' : '#ffefae'
  function fill(color) {
    c.fillStyle = color
    c.fill()
  }
  function path(color, ...coords) {
    c.beginPath()
    c.moveTo(coords[0], coords[1])
    for (let i = 2; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1])
    c.closePath()
    fill(color)
  }
  function oval(x, y, a, b, color) {
    c.beginPath()
    c.ellipse(x, y, a, b, 0, 0, Math.PI * 2)
    fill(color)
  }
  function strip(x, y, w, h, color) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function blend(y, d, ...stops) {
    const g = c.createLinearGradient(0, y, 0, y + d)
    stops.forEach(([t, color]) => g.addColorStop(t, color))
    return g
  }
  function bank(x, y, s, color) {
    // Small stepped flecks along the flat underside of each cloud.
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    c.beginPath()
    c.moveTo(-105, 0)
    c.quadraticCurveTo(-95, -15, -73, -10)
    c.bezierCurveTo(-79, -28, -47, -41, -28, -27)
    c.bezierCurveTo(-19, -83, 55, -73, 53, -27)
    c.quadraticCurveTo(79, -28, 83, -12)
    c.quadraticCurveTo(124, -11, 130, 0)
    fill(color)
    strip(-64, 0, 148, 3, color)
    strip(53, 7, 51, 3, color)
    strip(-90, 10, 29, 2, color)
    c.restore()
  }
  strip(0, 0, W, H, blend(0, H, [0, zenith], [0.29, haze], [1, bottom]))
  const x = W * (day ? 0.19 : 0.78),
    y = H * (day ? 0.21 : night ? 0.165 : 0.18)
  // Grain and constellations must not change the geography of a scene.
  const radius = night ? 29 : day ? 41 : 55
  const glow = c.createRadialGradient(x, y, radius, x, y, radius * 5)
  glow.addColorStop(0, light + (night ? '55' : '99'))
  glow.addColorStop(1, light + '00')
  strip(0, 0, W, H / 2, glow)
  if (night) {
    for (let i = 0; i < 190; i++) {
      const u = stars() * W,
        v = stars() * 250
      if (Math.hypot(u - x, v - y) < 64) continue
      if (i % 14) {
        const r = stars() * 1.4 + 0.5
        oval(u, v, r, r, light + 'ae')
      } else {
        const r = 3 + stars() * 4
        path(
          light,
          u,
          v - r,
          u + 1,
          v - 1,
          u + r * 0.67,
          v,
          u + 1,
          v + 1,
          u,
          v + r,
          u - 1,
          v + 1,
          u - r * 0.67,
          v,
          u - 1,
          v - 1,
        )
      }
    }
  }
  oval(x, y, radius, radius, light)
  if (night) {
    for (const [u, v, r] of [
      [-10, 6, 7],
      [2, 16, 3],
      [-6, -12, 4],
    ])
      oval(x + u, y + v, r, r, '#a6cced45')
  } else {
    for (const [u, v, a] of [
      [-46, 14, 96],
      [-21, 23, 128],
      [-112, 35, 99],
    ])
      strip(x + u, y + v, a, 3, day ? '#fff6da' : '#ffbe76')
  }
  for (const [u, v, r] of [
    [-26, 149, 0.85],
    [339, 114, 0.47],
    [653, 179, 0.9],
    [958, 89, 0.53],
    [1440, 127, 0.82],
    [1303, 231, 0.6],
    [162, 237, 0.47],
  ]) {
    bank(u, v, r, light + (night ? '19' : '76'))
  }
  // Split the sky and ground random sequences. Switching time has no
  // effect on mountain outlines or on the positions of windows and trees.
  if (!night) {
    for (const [u, v, r] of [
      [981, 140, 1.1],
      [1023, 116, 0.8],
      [1057, 150, 0.7],
      [353, 201, 0.68],
      [382, 180, 0.84],
    ]) {
      c.save()
      c.translate(u, v)
      c.scale(r, r)
      c.beginPath()
      c.moveTo(-17, -6)
      c.quadraticCurveTo(-6, -6, 0, 0)
      c.quadraticCurveTo(4, -7, 17, -10)
      c.quadraticCurveTo(6, -5, 0, 5)
      c.quadraticCurveTo(-8, -3, -17, -6)
      fill(ink + '93')
      c.restore()
    }
  }
  function spire(u, v, s, color, windows) {
    c.save()
    c.translate(u, v)
    c.scale(s, s)
    strip(-2, -122, 4, 27, color)
    oval(0, -119, 3, 3, color)
    for (let f = 0; f < 4; f++) {
      const y = -91 + f * 22,
        a = 15 + 3 * f
      strip(-a * 0.61, y, a * 1.22, 25, color)
      c.beginPath()
      c.moveTo(-a - 11, y - 4)
      c.quadraticCurveTo(-a, y + 5, 0, y - 18)
      c.quadraticCurveTo(a, y + 5, a + 11, y - 4)
      c.lineTo(a + 5, y + 3)
      c.lineTo(-a - 5, y + 3)
      fill(color)
      if (windows) for (const sign of [-1, 1]) strip(sign * 6 - 1.5, y + 6, 3, 5, '#ffe3a1')
    }
    c.restore()
  }
  function hill(u, v, r, color) {
    c.beginPath()
    c.moveTo(u - r, 480)
    c.bezierCurveTo(u - r * 0.5, 400, u - r * 0.49, v, u, v)
    c.bezierCurveTo(u + r * 0.56, v + 6, u + r * 0.39, 400, u + r, 480)
    fill(color)
  }
  function river() {
    for (const [u, v, r] of [
      [-41, 203, 204],
      [182, 275, 160],
      [407, 216, 213],
      [686, 189, 252],
      [966, 223, 276],
      [1300, 290, 260],
      [1525, 176, 211],
    ])
      hill(u, v, r, ink + '45')
    for (const [u, v, r] of [
      [108, 296, 208],
      [327, 334, 245],
      [521, 282, 242],
      [786, 301, 212],
      [1192, 290, 310],
      [1474, 308, 315],
    ])
      hill(u, v, r, ink + '54')
    spire(108, 300, 0.81, ink + 'a5', !day)
    spire(1304, 357, 0.69, ink + '88', !day)
    const level = 409,
      color = ink + 'a3'
    strip(0, level, W, 615, blend(level, 615, [0, haze], [1, bottom]))
    for (const u of [0, 1300]) {
      c.save()
      c.translate(u, level)
      // The opening stays hollow, revealing distant hills behind the arch.
      c.beginPath()
      c.moveTo(-32, 0)
      c.bezierCurveTo(56, 0, 100, -130, 216, -53)
      c.lineTo(329, 0)
      c.lineTo(217, 0)
      c.bezierCurveTo(191, -82, 114, -82, 85, 0)
      fill(color)
      for (let i = 0; i <= 10; i++) {
        const u = 47 + 21 * i
        strip(u, -75 + 0.0039 * (u - 155) ** 2, 4, 13, color)
      }
      c.beginPath()
      c.moveTo(47, -29)
      c.quadraticCurveTo(153, -120, 257, -34)
      c.lineWidth = 3
      c.strokeStyle = color
      c.stroke()
      for (const [x, s] of [
        [-4, 24],
        [30, 15],
        [224, 22],
        [276, 29],
      ]) {
        strip(x - s * 0.76, -s * 1.35, 1.52 * s, s * 1.35, light + '8b')
        path(color, x - s, -s * 1.3, x - s * 0.61, -s * 1.83, x + s * 0.64, -s * 1.83, x + s, -s * 1.3)
        strip(x - 6, -s, 5, s * 0.55, night ? '#ffcf83' : color)
      }
      c.restore()
    }
    strip(0, level, W, 3, color)
    for (let i = 0; i < 105; i++) {
      const y = rnd() ** 2
      strip(
        rnd() * W,
        level + 4 + 222 * y,
        4 + rnd() * 67,
        2 + rnd() * 3,
        (i % 4 ? ink : light) + (y > 0.3 ? '1b' : '3d'),
      )
    }
  }
  function dune() {
    for (const [u, v, r] of [
      [-63, 220, 110],
      [115, 256, 61],
      [396, 292, 70],
      [564, 215, 118],
      [887, 201, 84],
      [961, 270, 112],
      [1274, 280, 94],
      [1492, 183, 75],
    ]) {
      const ridge = blend(309, 168, [0, ink + '54'], [1, ink + '00'])
      path(
        ridge,
        u - r * 2,
        480,
        u - r,
        v + 63,
        u - r * 0.8,
        v + 51,
        u - r * 0.7,
        v,
        u + r * 0.54,
        v,
        u + r * 0.61,
        v + 21,
        u + r * 0.82,
        v + 24,
        u + r,
        v + 88,
        u + r * 2,
        480,
      )
      path(
        blend(309, 87, [0, light + '4b'], [1, light + '00']),
        u - r * 0.7,
        v,
        u - r * 0.34,
        v,
        u - r * 0.47,
        v + 68,
        u - r * 0.71,
        v + 77,
        u - r * 1.3,
        396,
        u - r,
        v + 63,
        u - r * 0.8,
        v + 51,
      )
      strip(u - r * 0.68, v + 18, 1.24 * r, 4, ink + '29')
    }
    function palm(x, y, s, flip) {
      c.save()
      c.translate(x, y)
      c.scale(s * flip, s)
      c.beginPath()
      c.moveTo(-10, 0)
      c.quadraticCurveTo(12, -85, -2, -118)
      c.lineTo(4, -118)
      c.quadraticCurveTo(23, -87, 3, 0)
      fill(ink + 'a6')
      c.translate(2, -116)
      for (const a of [-2.49, -1.98, -1.3, -0.56, 0.15, 0.64]) {
        c.save()
        c.rotate(a)
        c.beginPath()
        c.moveTo(0, 0)
        c.quadraticCurveTo(29, -31, 62, 0)
        c.quadraticCurveTo(34, -10, 0, 0)
        fill(ink + 'ac')
        c.restore()
      }
      c.restore()
    }
    for (let i = 0; i < 3; i++) {
      const y = 390 + i * 82
      c.beginPath()
      c.moveTo(-1, y - 31)
      for (let u = -30; u < W + 46; u += 12)
        c.lineTo(u, y + 47 * Math.sin(u * 0.008 + i * 2) + 24 * Math.cos(u * 0.014 + i))
      c.lineTo(W + 1, H)
      c.lineTo(-1, H)
      fill(blend(y - 80, 230, [0, ink + ['4a', '6a', '72'][i]], [1, bottom + '00']))
      if (i === 0) {
        palm(128, 501, 1.12, 1)
        palm(88, 490, 0.67, -1)
        palm(1410, 468, 0.87, -1)
      }
    }
  }
  function snow() {
    for (const [u, v, r] of [
      [16, 178, 208],
      [215, 289, 198],
      [415, 221, 220],
      [674, 239, 221],
      [916, 143, 287],
      [1140, 271, 266],
      [1385, 180, 220],
      [1511, 259, 198],
    ]) {
      const top = v + (515 - v) * 0.27
      path(
        blend(342, 169, [0, ink + '61'], [1, ink + '00']),
        u - r,
        515,
        u - r * 0.4,
        top + 30,
        u - r * 0.32,
        top + 23,
        u,
        v,
        u + r * 0.24,
        top,
        u + r * 0.3,
        top + 4,
        u + r,
        515,
      )
      path(
        light + (night ? '81' : 'ce'),
        u - r * 0.44,
        top + 42,
        u,
        v,
        u + r * 0.24,
        top,
        u + r * 0.3,
        top + 4,
        u + r * 0.42,
        top + 55,
        u + r * 0.15,
        top + 4,
        u + r * 0.14,
        top + 29,
        u,
        top - 12,
        u - r * 0.19,
        top + 24,
        u - r * 0.15,
        top + 4,
      )
      path(
        blend(342, 169, [0, ink + '4d'], [1, ink + '00']),
        u,
        v,
        u + r * 0.24,
        top,
        u + r * 0.3,
        top + 4,
        u + r,
        515,
        u + r * 0.33,
        515,
        u + r * 0.11,
        top + 59,
        u + r * 0.17,
        top + 52,
      )
    }
    for (let i = 0; i < 2; i++) {
      const color = ink + (i ? '87' : '63')
      const ridge = (x) =>
        455 + 71 * i + 63 * Math.sin(x * 0.009 + i + 3.4) + 27 * Math.cos(x * 0.015 + i)
      c.beginPath()
      c.moveTo(-20, H)
      for (let u = -20; u < W + 30; u += 10) c.lineTo(u, ridge(u))
      c.lineTo(W + 30, H)
      fill(blend(373, 296, [0, color], [1, bottom + '00']))
      for (let u = -15; u < W + 12; u += 9 + 13 * rnd()) {
        const r = 6 + rnd() * (i ? 17 : 8)
        const y = ridge(u) + r * 0.43
        c.save()
        c.translate(u, y)
        c.scale(r, r)
        path(
          color,
          -1,
          0,
          -0.43,
          -1.19,
          -0.77,
          -1.19,
          -0.36,
          -2.2,
          -0.58,
          -2.2,
          0,
          -3.95,
          0.58,
          -2.2,
          0.36,
          -2.2,
          0.77,
          -1.19,
          0.43,
          -1.19,
          1,
          0,
        )
        c.restore()
      }
    }
  }
  function sky() {
    for (const [u, v, r] of [
      [-28, 172, 115],
      [124, 272, 70],
      [404, 243, 74],
      [625, 172, 152],
      [942, 271, 122],
      [1288, 266, 91],
      [1512, 164, 124],
    ]) {
      const top = v + 18,
        h = v + 3 * r
      path(
        ink + '69',
        u - r,
        top,
        u - r * 0.53,
        v,
        u + r * 0.61,
        v - 3,
        u + r,
        top,
        u + r * 0.61,
        v + r,
        u + r * 0.53,
        v + r,
        u + r * 0.26,
        h - 31,
        u,
        h,
        u - r * 0.37,
        h - 57,
        u - r * 0.48,
        v + 1.33 * r,
        u - r * 0.69,
        v + 1.16 * r,
      )
      path(ink + '50', u + r * 0.27, top, u + r, top, u + r * 0.61, v + r, u + r * 0.26, h - 31, u, h)
      oval(u, top, r, 9, light + '66')
      for (const a of [-0.66, -0.52])
        strip(u + r * a, top, 6, r * 4, blend(top, r * 4, [0, light + '91'], [1, light + '00']))
      if (r < 98) spire(u + 12, top - 2, 0.79, ink + '95', !day)
    }
    for (let j = 0; j < 2; j++) {
      const color = light + (night ? '24' : '62')
      for (let u = -43; u < W + 65; u += 157)
        bank(u, 466 + j * 196 + 54 * Math.cos(0.01 * u + j), 1.18 + rnd() * 1.24, color)
    }
  }
  const scenes = { river, dune, snow, sky }
  scenes[theme]()
  const mist = blend(
    219,
    805,
    [0, haze + '00'],
    [0.3, haze + (night ? '44' : '6e')],
    [0.59, bottom + '98'],
    [1, bottom],
  )
  strip(0, 219, W, H - 219, mist)
  // Spare detail at the foot of the page is most visible on tall screens.
  if (theme === 'river') {
    for (let i = 0; i < 82; i++) {
      const u = rnd() * W,
        v = 590 + 420 * rnd()
      strip(u, v, 8 + rnd() * 72, 1.5 + rnd() * 2, light + (i % 3 ? '25' : '13'))
      if (i % 4 === 0) strip(u - 8, v + 7, 32, 2, ink + '18')
    }
  } else if (theme === 'sky') {
    for (const [x, y, s] of [
      [0, 974, 2.3],
      [310, 896, 1.9],
      [1146, 827, 2.4],
      [1437, 948, 3.8],
    ])
      bank(x, y, s, light + (night ? '11' : '20'))
  } else if (theme === 'snow') {
    for (let i = 0; i < 184; i++) {
      const u = rnd() * W,
        v = rnd() * H,
        r = 0.6 + rnd() ** 3 * 3
      oval(u, v, r, r, light + (v < 300 ? '4b' : '67'))
    }
  } else {
    for (const [x, y, d] of [
      [-150, 835, 520],
      [180, 870, 343],
      [700, 955, 581],
      [1194, 793, 515],
    ]) {
      for (let j = 0; j < 3; j++) {
        const v = y + j * 13
        c.beginPath()
        c.moveTo(x, v)
        c.bezierCurveTo(x + d * 0.36, v + 36, x + d * 0.62, v - 79, x + d, v - 22)
        c.bezierCurveTo(x + d * 0.62, v - 66 + j * 3, x + d * 0.36, v + 39, x, v)
        fill(light + '22')
      }
    }
  }
  c.restore()
  return (radius * w) / W
}
