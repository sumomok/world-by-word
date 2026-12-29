// Expand a compact architectural brief to ordinary centimetre rows. No
// renderer, model provider or template files are needed to lay out a house.
const presets = {
  river: {
    front: 'awning',
    roof: 'tiledHip',
    windows: 'bayWindow',
    wall: '#F1DFBB',
    trim: '#873E2A',
    roofColor: '#27505D',
  },
  dune: {
    front: 'arcade',
    roof: 'ribDome',
    windows: 'shutter',
    wall: '#E7AB65',
    trim: '#8C3F28',
    roofColor: '#147C77',
  },
  snow: {
    front: 'truss',
    roof: 'tiledGable',
    windows: 'lattice',
    wall: '#B2764A',
    trim: '#4B3030',
    roofColor: '#365361',
  },
  sky: {
    front: 'arcade',
    roof: 'tiledHip',
    windows: 'lattice',
    wall: '#FAE8CA',
    trim: '#A03931',
    roofColor: '#2A817E',
  },
}

export function designDefaults(theme) {
  if (!Object.hasOwn(presets, theme)) throw Error('未知场景。')
  return { floors: 2, width: 192, depth: 144, ...presets[theme] }
}
const choices = {
  front: ['awning', 'arcade', 'truss'],
  roof: ['tiledHip', 'tiledGable', 'ribDome', 'terrace'],
  windows: ['bayWindow', 'lattice', 'shutter'],
}
function settings(theme, brief) {
  if (!brief || typeof brief !== 'object' || Array.isArray(brief))
    throw Error('design 应为建筑参数对象。')
  const defaults = designDefaults(theme)
  for (const k of Object.keys(brief))
    if (!Object.hasOwn(defaults, k)) throw Error('未知建筑参数 ' + k + '。')
  const input = { ...defaults, ...brief }
  for (const [key, lo, hi] of [
    ['floors', 1, 3],
    ['width', 160, 208],
    ['depth', 116, 160],
  ]) {
    const n = input[key]
    if (!Number.isInteger(n) || n < lo || n > hi)
      throw Error(key + ' 应为 ' + lo + ' 至 ' + hi + ' 的整数。')
  }
  for (const [key, options] of Object.entries(choices)) {
    if (!options.includes(input[key])) throw Error(key + ' 可选 ' + options.join('、') + '。')
  }
  for (const k of ['wall', 'trim', 'roofColor']) {
    if (typeof input[k] !== 'string' || !/^#[0-9a-f]{6}$/i.test(input[k]))
      throw Error(k + ' 需要 #RRGGBB 色号。')
  }
  return input
}

export function designParts(theme, brief) {
  const {
    floors,
    width: w,
    depth: d,
    front,
    roof,
    windows,
    wall,
    trim,
    roofColor,
  } = settings(theme, brief)
  const parts = []
  function add(k, paint, x, y, z, w, h, d, material, yaw = 0) {
    const row = [k, paint, x, y, z, w, h, d, material]
    if (yaw) row.push(yaw)
    parts.push(row)
  }
  const box = (...row) => add('box', ...row)
  function sides(fn) {
    fn(-1)
    fn(1)
  }
  const { round, floor } = Math
  // Storeys share a front datum. Odd depths leave a half cm overlap at
  // joinery, never a half cm air gap caused by rounding both faces away.
  const x0 = floor(w / 2),
    mid = 46 - Math.ceil(d / 2),
    back = 46 - d
  const snow = theme === 'snow',
    dune = theme === 'dune',
    sky = theme === 'sky'
  const frame = dune ? 'stone' : 'wood',
    base = snow ? '#737484' : dune ? '#AA623E' : sky ? '#727593' : '#7D7968'
  const cap = dune ? '#F0C189' : snow ? '#AFB9C3' : '#C1B69E'
  const gold = '#D89945',
    glass = sky ? '#388893' : '#407987',
    lantern = sky ? '#62DFDE' : '#FF9A38'
  const platformDepth = 2 * Math.ceil((92 - back + 7) / 2)
  box(base, 0, 0, 92 - platformDepth / 2, w + 32, 12, platformDepth, 'stone')
  box(cap, 0, 12, 92 - platformDepth / 2, w + 28, 6, platformDepth - 2, 'stone')
  add('stairs', cap, 0, 0, 110, round(w * 0.46), 18, 40, 'stone')
  // The front door always lines up with the approach. The top of a
  // balcony deck is about a third of its height above its lowest bracket.
  let floorY = 18
  const windowX = round(w * 0.29),
    windowW = 2 * floor((w - 82) / 4)
  for (let i = 0; i < floors; i++) {
    const y = floorY,
      height = i === 0 ? 112 : 103
    floorY += height
    box(wall, 0, y, mid, w, height - 7, d, snow ? 'wood' : 'plaster')
    box(trim, 0, floorY - 7, mid, w + 12, 7, d + 9, frame)
    add('door', i ? trim : roofColor, 0, y, 50, 44, 76, 11, 'wood')
    if (i) add('balcony', trim, 0, y - 13, 66, w - 25, 39, 44, frame)
    sides((s) => {
      const x = s * windowX
      if (windows === 'lattice') {
        box(glass, x, y + 27, 47, windowW - 5, 44, 5, 'window')
        add('lattice', trim, x, y + 24, 52, windowW, 50, 7, 'wood')
      } else if (windows === 'bayWindow') {
        add('bayWindow', trim, x, y + 24, 57, windowW, 50, 24, 'wood')
      } else add('shutter', roofColor, x, y + 24, 49, windowW, 50, 9, 'paint')
      const wide = windows === 'bayWindow'
      add(
        wide ? 'bayWindow' : 'shutter',
        wide ? trim : roofColor,
        s * (x0 + (wide ? 10 : 4)),
        y + 24,
        mid,
        round(0.5 * d),
        52,
        wide ? 22 : 10,
        wide ? 'wood' : 'paint',
        s * 90,
      )
    })
    box(glass, 0, y + 27, back - 1, round(w * 0.55) - 6, 41, 5, 'window')
    add('lattice', trim, 0, y + 24, back - 6, round(w * 0.55), 47, 7, 'wood', 180)
  }
  // Leave the first 90 cm of headroom open. Top of canopy and porch
  // supports meet at y=116, just below the second-floor balcony.
  const post = x0 - 9
  if (front === 'awning') {
    add('awning', trim, 0, 98, 69, w - 9, 25, 49, 'fabric')
  } else {
    if (front === 'arcade') add('arcade', dune ? wall : cap, 0, 18, 78, w, 98, 18, 'stone')
    else {
      sides((s) => box(trim, s * post, 18, 77, 12, 73, 14, frame))
      add('truss', trim, 0, 91, 77, w, 25, 14, frame)
    }
    box(roofColor, 0, 116, 68, w + 10, 6, 51, 'metal')
  }
  const y = floorY
  if (roof === 'terrace') {
    sides((s) => box(trim, s * (x0 - 4), y, mid, 9, 17, d, frame))
    add('tank', roofColor, -round(w * 0.22), y, mid - 12, round(w * 0.36), 88, 56, 'metal')
    add('vent', roofColor, round(w * 0.21), y, mid + 10, round(w * 0.33), 43, 59, 'metal')
  } else if (roof === 'ribDome') {
    const rise = round(w * 0.38)
    add(roof, roofColor, 0, y, mid, w + 12, rise, d + 10, 'ceramic')
    add('pillar', gold, 0, y + rise - 3, mid, 15, 10, 15, 'metal')
    add('cone', gold, 0, y + rise + 7, mid, 14, 18, 14, 'metal')
  } else {
    const gable = roof === 'tiledGable'
    const rise = round(w * (gable ? 0.367 : 0.282))
    add(roof, roofColor, 0, y, mid + 3, w + 34, rise, d + 31, 'tile')
    if (gable) add('gable', trim, 0, y, mid + 3, w + 3, floor(rise * 0.9), d + 13, frame)
    if (snow) add(roof, '#EDF4F8', 0, y + 9, mid + 3, w + 30, rise - 3, d + 27, 'snow')
    if (gable)
      add(
        'chimney',
        snow ? '#AC5536' : trim,
        -round(w * 0.18),
        y - 3,
        mid - 18,
        26,
        rise + 29,
        27,
        'stone',
      )
    else box(sky ? gold : roofColor, 0, y + rise - 2, mid + 3, round(0.41 * w), 7, 9, 'ceramic')
  }
  // Keep the same detail budget as a hand-authored model. Add paired
  // ornaments together so the silhouette remains balanced on narrow lots.
  // A one-storey building has no window bay above its canopy. Put
  // the lights on short posts or stand them on the projecting porch.
  const low = floors === 1
  const lampsX = x0 - (low ? 12 : 9),
    lampsZ = low ? 82 : 53
  const lampsY = low ? (front === 'awning' ? 60 : 127) : y - 29
  if (low)
    sides((s) => {
      const foot = front === 'awning' ? 18 : 122
      add('pillar', trim, s * lampsX, foot, lampsZ, 12, lampsY - foot, 12, frame)
    })
  sides((s) => add('pillar', lantern, s * lampsX, lampsY, lampsZ, 12, 22, 16, 'glow'))
  function pair(fn) {
    if (parts.length <= 46) sides(fn)
  }
  pair((s) => box(trim, s * (x0 - 4), 18, 42, 9, y - 18, 10, frame))
  pair((s) => box(trim, s * (x0 - 4), 18, back + 4, 9, y - 18, 10, frame))
  pair((s) => add('cone', gold, s * lampsX, lampsY + 21, lampsZ, 16, 10, 16, 'metal'))
  pair((s) => box(gold, s * lampsX, lampsY - 3, lampsZ, 10, 4, 10, 'metal'))
  if (front === 'awning') {
    pair((s) => add('bracket', trim, s * (x0 - 5), 76, 59, 10, 37, 29, frame))
  } else {
    if (front === 'truss') pair((s) => box(base, s * post, 18, 77, 18, 17, 21, 'stone'))
    if (parts.length < 48) box(roofColor, 0, 99, 48, 48, 12, 7, 'paint')
    if (parts.length < 48) box(gold, 0, 103, 52, 31, 4, 3, 'metal')
  }
  if (roof === 'tiledHip' || roof === 'tiledGable') {
    for (const z of [back + 17, 28])
      pair((s) => add('bracket', trim, s * (x0 + 6), y - 24, z, 10, 24, 15, frame, s * 90))
  }
  if (low) {
    pair((s) => box(cap, s * (x0 - 4), 18, 42, 15, 13, 15, 'stone'))
    pair((s) => box(trim, s * (x0 + 1), 35, mid, 6, 5, round(0.57 * d), frame))
    if (parts.length < 48) box(trim, 0, 36, back - 4, round(w * 0.61), 5, 12, frame)
  }
  return parts
}
