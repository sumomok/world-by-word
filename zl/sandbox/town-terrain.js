import { addSpray, driftWater } from './town-streams.js'
import { paperSky } from './town-paper.js'
import { vegetation } from './town-framing.js'
import * as T from 'three'

// Separate palettes for the land, indirect light and the distant sky. A town
// can change its architectural language without changing plot coordinates.
const real = {
  river: {
    sky: ['#f9e7c7', '#deede5', '#728d88'],
    turf: '#82914c',
    path: '#b6aa89',
    rock: '#646653',
    soil: '#77573c',
    water: '#297e7a',
    foliage: ['#305b32', '#5a772f', '#7d8f41', '#567747'],
  },
  dune: {
    sky: ['#f8ddba', '#efc18f', '#a76742'],
    turf: '#ce9253',
    path: '#a9794b',
    rock: '#a55e35',
    soil: '#7b4c34',
    water: '#21928d',
    foliage: ['#506221', '#697734', '#7b8842', '#707238'],
  },
  snow: {
    sky: ['#feeee0', '#c9dee4', '#637893'],
    turf: '#e4ecf0',
    path: '#96a9b5',
    rock: '#505961',
    soil: '#655647',
    water: '#5a96a5',
    foliage: ['#203d3b', '#31534b', '#3c5648', '#3e6853'],
  },
  sky: {
    sky: ['#ffe0c2', '#f9eddc', '#7f879f'],
    turf: '#798f54',
    path: '#c3b28f',
    rock: '#686670',
    soil: '#625451',
    water: '#5fbabe',
    foliage: ['#9d4843', '#d7745b', '#e4a385', '#dfbc8d'],
  },
}
const tech = {
  river: {
    sky: ['#497c9d', '#daa695', '#153457'],
    shell: '#586d7a',
    deck: '#405663',
    accent: '#38fbec',
    secondary: '#ffa85b',
    water: '#117784',
  },
  dune: {
    sky: ['#8e6077', '#f8aa72', '#4c2e45'],
    shell: '#987874',
    deck: '#715451',
    accent: '#ffb54f',
    secondary: '#3ef5ff',
    water: '#125d76',
  },
  snow: {
    sky: ['#688dc1', '#b9d7eb', '#12305c'],
    shell: '#aebfcb',
    deck: '#708ea1',
    accent: '#65e7ff',
    secondary: '#ff704c',
    water: '#3081a0',
  },
  sky: {
    sky: ['#5c509d', '#e594c1', '#252049'],
    shell: '#9a99c5',
    deck: '#4c4768',
    accent: '#d7a9ff',
    secondary: '#54fff4',
    water: '#645caf',
  },
}
const { PI, sin, cos, max, min, floor, abs } = Math
const tau = PI * 2
const V = (x, y, z) => new T.Vector3(x, y, z)
function sequence(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
function paint(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

// Dusk palettes share a band of warm light just above the horizon. At
// night the upper sky is darker than the mist between the distant ridges.
const twilight = {
  river: [
    ['#47456e', '#ffaf76', '#263854'],
    ['#0c1830', '#31718a', '#091e30'],
  ],
  dune: [
    ['#753f70', '#ff9148', '#512436'],
    ['#181836', '#916088', '#241634'],
  ],
  snow: [
    ['#5b6597', '#f9b4a4', '#2c416c'],
    ['#0b1433', '#365481', '#0b2036'],
  ],
  sky: [
    ['#633e88', '#ff989b', '#392554'],
    ['#151042', '#745aa1', '#111333'],
  ],
}

function nightSky(c, w, h, theme) {
  const random = sequence(301)
  if (theme === 'snow' || theme === 'sky') {
    // Horizontal drift varies faster than vertical displacement so the
    // curtain bunches up and unfolds over the peaks.
    for (let row = 0; row < 2; row++) {
      const hue = row ? '#7ec9ff' : theme === 'snow' ? '#65ffbb' : '#ff98ff'
      const glow = c.createLinearGradient(0, -177, 0, 16)
      glow.addColorStop(0, hue + '00')
      glow.addColorStop(0.91, hue + '53')
      glow.addColorStop(1, hue + '00')
      c.fillStyle = glow
      c.save()
      for (let x = 0; x < w; x += 2) {
        const t = x * 0.008 + row * 0.85 + 0.28 * sin(x * 0.015)
        const y = 102 + 53 * sin(t) + 12 * cos(t * 3) + 17 * row
        c.setTransform(1, 0, 0.26 * sin(0.4 * t), 1, x, y)
        c.globalAlpha = (0.47 + 0.42 * cos(t * 2.5)) * (0.59 + random() * 0.41)
        c.fillRect(0, -177, 2.5, 193)
      }
      c.restore()
    }
  }
  for (let i = 0; i < 620; i++) {
    const y = random() * h * 0.23,
      x = random() * w
    c.globalAlpha = (1 - y / (h * 0.23)) * (0.36 + 0.63 * random())
    c.fillStyle = i % 3 ? '#d6e8ff' : '#ffe5c9'
    const r = i % 23 ? random() * 1.25 + 0.45 : 2.24
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.fill()
  }
  c.globalAlpha = 1
}

// Crop instead of stretching the sky on phone, ultrawide and exported
// compositions. Keep the sun/moon clear of the toolbars as the frame changes.
export function fitHorizon(map, phase, width, height) {
  if (!map || !width || !height) return
  const ratio = (width * map.image.height) / (height * map.image.width)
  const u = min(1, ratio),
    v = min(1, 1 / ratio)
  const x = phase === 'day' ? 0.19 : 0.78
  const y = phase === 'day' ? 0.21 : phase === 'night' ? 0.165 : 0.18
  map.repeat.set(u, v)
  // Illustrated suns are larger than the realistic ones. On narrow phones
  // the controls flank the sky, so leave room for the whole disc on each side.
  let anchor = x
  if (map.userData.orb && width < 650) {
    const radius = (map.userData.orb * width) / (u * map.image.width)
    const margin = min(0.4, (radius + 64) / width)
    anchor = max(margin, min(1 - margin, x))
  }
  map.offset.set(max(0, min(1 - u, x - u * anchor)), (1 - v) * (1 - y))
  map.updateMatrix()
}

// A soft, distant matte behind the miniature. The upper decks, the rim and
// all foreground vegetation are actual shadow-casting geometry.
export function horizon(theme, style, phase = 'day') {
  if (style === 'storybook') {
    let orb
    const map = paint(1920, 1280, (c, w, h) => {
      orb = paperSky(c, w, h, theme, phase, sequence)
    })
    map.userData.orb = orb
    return map
  }
  const industrial = style === 'tech'
  const p = (industrial ? tech : real)[theme]
  const rnd = sequence(874),
    lights = sequence(3230)
  const night = phase === 'night',
    day = phase === 'day'
  const sky = day ? p.sky : twilight[theme][night ? 1 : 0]
  return paint(1536, 1024, (c, w, h) => {
    const base = c.createLinearGradient(0, 0, 0, h)
    base.addColorStop(0, sky[0])
    base.addColorStop(day ? 0.31 : 0.235, sky[1])
    base.addColorStop(1, sky[2])
    c.fillStyle = base
    c.fillRect(0, 0, w, h)
    if (night) nightSky(c, w, h, theme)
    const x = w * (day ? 0.19 : 0.78),
      y = h * (day ? 0.21 : night ? 0.165 : 0.18)
    const halo = c.createRadialGradient(x, y, 8, x, y, day ? 660 : night ? 292 : 486)
    halo.addColorStop(0, night ? '#d9eeffb8' : industrial ? '#ffe6bdc5' : '#fffbdece')
    halo.addColorStop(0.5, night ? '#82b6e72a' : '#fff1c026')
    halo.addColorStop(1, '#fff8d900')
    c.fillStyle = halo
    c.fillRect(0, 0, w, h)
    if (!day) {
      c.fillStyle = night ? '#edf5ffe3' : '#fff2bcd9'
      c.beginPath()
      const radius = night ? 24 : 39
      c.arc(x, y, radius, 0, tau)
      c.fill()
    }
    c.save()
    c.filter = industrial ? 'blur(5px)' : 'blur(4px)'
    // Blur the whole cloud bank at once, keeping the texture inexpensive to
    // regenerate when changing phase, including on software canvas backends.
    const clouds = document.createElement('canvas')
    clouds.width = w
    clouds.height = h * 0.28
    const wisps = clouds.getContext('2d')
    wisps.fillStyle = !day ? (night ? '#c4d3ed09' : '#ffdfb618') : industrial ? '#ecdcec17' : '#ffffff38'
    for (let i = 0; i < 115; i++) {
      const y = rnd() * h * 0.25,
        x = rnd() * w
      wisps.beginPath()
      wisps.ellipse(x, y, 12 + rnd() * 174, 1 + rnd() * 10, -0.02, 0, tau)
      wisps.fill()
    }
    c.drawImage(clouds, 0, 0)
    for (let layer = 0; layer < 4; layer++) {
      const height = h * (0.24 + layer * 0.093)
      c.fillStyle = sky[2] + (day ? (industrial ? '54' : '43') : industrial ? '89' : '78')
      const buildings = []
      c.beginPath()
      c.moveTo(-30, h)
      let elevation = 0
      for (let x = -30; x <= w + 40; x += industrial ? 18 : 6) {
        elevation = elevation * 0.92 + (rnd() - 0.5) * (theme === 'dune' ? 3 : 21)
        const ridge = cos(0.011 * x + layer * 1.9) * 23 + sin(0.022 * x + layer) * 12
        // The sun and moon sit in a break in the skyline, clear of the HUD.
        const notch = day ? 0 : max(0, 1 - abs(x - w * 0.78) / 193)
        const y = height + elevation + ridge + notch * 58
        if (industrial) {
          const roof = y - rnd() * (layer ? 68 : 135) * (1 - notch * 0.93)
          if (!day) buildings.push([x, roof])
          c.lineTo(x, roof)
          c.lineTo(x + 16, roof)
          if (rnd() > 0.72) {
            c.lineTo(x + 16, y)
            c.lineTo(x + 17, y + 30)
          }
        } else c.lineTo(x, y)
      }
      c.lineTo(w + 30, h)
      c.fill()
      if (buildings.length) {
        c.save()
        c.filter = 'blur(2px)'
        for (const hue of [p.secondary, p.accent]) {
          c.fillStyle = hue + (night ? 'ac' : '62')
          c.beginPath()
          for (const [x, y] of buildings) {
            for (let i = 0; i < 9; i++) {
              if (lights() < 0.28) c.rect(x + 3, y + 6 + i * 8, 3 + lights() * 8, 2.5)
            }
          }
          c.fill()
        }
        c.restore()
      }
    }
    c.restore()
    if (industrial) {
      for (let i = 0; i < 650; i++) {
        const x = rnd() * w,
          y = rnd() * h
        c.fillStyle = (i % 2 ? p.accent : p.secondary) + (y < h * 0.24 ? '93' : '40')
        c.fillRect(x, y, rnd() * 2 + 0.5, rnd() * 1.4 + 0.5)
      }
    }
    const mist = c.createLinearGradient(0, 0, 0, h)
    mist.addColorStop(0.1, sky[1] + '00')
    mist.addColorStop(0.54, sky[1] + (day ? (industrial ? '36' : '96') : industrial ? '24' : '4c'))
    mist.addColorStop(0.96, sky[2] + 'd9')
    c.fillStyle = mist
    c.fillRect(0, 0, w, h)
    // Dither with a small tile so no full-size GPU readback is needed.
    const grain = document.createElement('canvas')
    grain.width = grain.height = 256
    const noise = grain.getContext('2d')
    const data = noise.createImageData(256, 256)
    for (let i = 0; i < data.data.length; i += 4) {
      data.data[i] = data.data[i + 1] = data.data[i + 2] = rnd() * 255
      data.data[i + 3] = 4
    }
    noise.putImageData(data, 0, 0)
    c.fillStyle = c.createPattern(grain, 'repeat')
    c.fillRect(0, 0, w, h)
  })
}

// Several scales of interpolated grain, used for ground, cliff and water maps.
function noise(c, w, h, random, amount = 1) {
  c.save()
  c.globalCompositeOperation = 'overlay'
  const tile = document.createElement('canvas')
  const source = tile.getContext('2d')
  for (const scale of [13, 37, 128, 453]) {
    tile.width = tile.height = scale
    const pixels = source.createImageData(scale, scale)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = random() * 255
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
      pixels.data[i + 3] = 255
    }
    source.putImageData(pixels, 0, 0)
    c.globalAlpha = amount * (scale === 453 ? 0.31 : 0.16)
    c.drawImage(tile, 0, 0, w, h)
  }
  c.restore()
}

function floorMap(theme, p, rnd) {
  // One texture covers the entire plot grid, avoiding repeated patches.
  return paint(1344, 1344, (c, w, h) => {
    const s = w / 7
    c.fillStyle = p.turf
    c.fillRect(0, 0, w, h)
    const dune = theme === 'dune'
    if (dune) {
      for (let i = -3; i < 105; i++) {
        c.beginPath()
        c.lineWidth = rnd() * 4 + 1
        c.strokeStyle = i % 3 ? '#ffeca825' : '#8c512821'
        for (let x = -2; x < w + 10; x += 10)
          c.lineTo(x, i * 14 + 31 * sin(0.012 * x + i * 0.058) + 7 * cos(0.044 * x))
        c.stroke()
      }
    }
    noise(c, w, h, rnd, theme === 'snow' ? 0.65 : 0.86)
    for (let n = 0; n < 49000; n++) {
      c.fillStyle = n % 2 ? '#241a1520' : '#ffffd824'
      c.fillRect(rnd() * w, rnd() * h, 0.6 + rnd() * 1.2, rnd() * 3.6)
    }
    for (let i = 0; i < 2; i++) {
      c.translate(w, 0)
      c.rotate(PI / 2)
      for (let k = 0; k <= 7; k++) {
        const x = k * s
        c.fillStyle = '#352e2224'
        c.fillRect(x - 7, 0, 14, h)
        c.fillStyle = p.path
        c.fillRect(x - 5.5, 0, 11, h)
        for (let y = 0; y < h; ) {
          const size = 8 + floor(rnd() * 11)
          c.fillStyle = rnd() < 0.5 ? '#c8bca06b' : '#58493d4a'
          c.fillRect(x - 5.5, y, 11, size - 0.8)
          c.fillStyle = '#241e191b'
          c.fillRect(x - 5, y + size - 1, 10, 1)
          for (let m = 0; m < 14; m++) {
            c.fillStyle = rnd() < 0.5 ? '#31191022' : '#ffffdb44'
            c.fillRect(x + (rnd() - 0.5) * 17, y + rnd() * size, 1.3, 1)
          }
          y += size
        }
      }
    }
    noise(c, w, h, rnd, 0.23)
    // Keep sub-pixel grain and the irregular stone joints sharp at inspection zoom.
    const image = c.getImageData(0, 0, w, h)
    for (let i = 0; i < image.data.length; i += 4) {
      const value = (rnd() + rnd() - 1) * (theme === 'snow' ? 12 : 26)
      image.data[i] += value
      image.data[i + 1] += value
      image.data[i + 2] += value
    }
    c.putImageData(image, 0, 0)
  })
}

function panelMap(rnd) {
  return paint(512, 512, (c, w, h) => {
    c.fillStyle = '#f6f7fb'
    c.fillRect(0, 0, w, h)
    const stencil = (edge, color, width) => {
      const e = edge,
        f = w - edge,
        d = 40
      c.strokeStyle = color
      c.lineWidth = width
      c.beginPath()
      c.moveTo(e + d, e)
      for (const [x, y] of [
        [f - d, e],
        [f, e + d],
        [f, f - d],
        [f - d, f],
        [e + d, f],
        [e, f - d],
        [e, e + d],
      ])
        c.lineTo(x, y)
      c.closePath()
      c.stroke()
    }
    stencil(10, '#6f7783', 5)
    stencil(25, '#9babb8', 1.5)
    for (let side = 0; side < 4; side++) {
      c.fillStyle = '#9aa1af'
      c.fillRect(209, 6, 94, 16)
      for (let i = 0; i < 3; i++) {
        c.fillStyle = '#5a6167'
        c.fillRect(218 + i * 27, 7, 21, 8)
      }
      c.fillStyle = '#cbd3e0'
      c.fillRect(255, 18, 2, 79)
      for (const x of [62, 190, 320, 450]) {
        c.beginPath()
        c.arc(x, 18, 4, 0, tau)
        c.fillStyle = '#6a7179'
        c.fill()
      }
      c.fillStyle = '#97a4ae'
      c.fillRect(65, 43, 86, 2)
      for (let i = 0; i < 7; i++) c.fillRect(65 + i * 5, 36, 2, 5)
      c.translate(w, 0)
      c.rotate(PI / 2)
    }
    c.fillStyle = '#afb7bf'
    c.fillRect(237, 255, 38, 2)
    c.fillRect(255, 237, 2, 38)
    // Machining grain at close zoom.
    for (let i = 0; i < 900; i++) {
      c.fillStyle = '#534c4409'
      c.fillRect(rnd() * 512, rnd() * 512, rnd() * 194, 1)
    }
    c.globalCompositeOperation = 'multiply'
    for (let n = 0; n < 28000; n++) {
      c.fillStyle = '#5c494111'
      c.fillRect(rnd() * 512, rnd() * 512, 1, 1)
    }
  })
}

// Batch by geometry and finish to keep hundreds of surface details at a
// fixed draw-call count. Texture ownership stays with this terrain instance.
function workshop(group) {
  const batches = []
  const textures = []
  // Keep vegetation instanced, but retain cluster IDs so a whole tree (not
  // arbitrary leaves) can step out of a close-up sight line.
  const addTree = vegetation(group)
  let cluster
  function grove(x, z, height, create) {
    cluster = addTree(x, z, height * 1.35)
    create(x, z, height)
    cluster = undefined
  }
  group.userData.disposeMaps = () => textures.forEach((t) => t.dispose())
  function use(t, repeats = 1) {
    textures.push(t)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(repeats, repeats)
    t.anisotropy = 8
    return t
  }
  function shape(create, material, shadow = true) {
    const stamps = []
    batches.push(() => {
      if (!stamps.length) {
        material.dispose()
        return
      }
      const mesh = new T.InstancedMesh(create(), material, stamps.length)
      stamps.forEach(([matrix, color, tree], i) => {
        tree?.parts.push([mesh, i, matrix])
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, color)
      })
      mesh.castShadow = shadow
      mesh.receiveShadow = true
      group.add(mesh)
    })
    return (color, x, y, z, w, h, d, yaw = 0, roll = 0, pitch = 0) => {
      const matrix = new T.Matrix4().compose(
        V(x, y, z),
        yaw.isQuaternion ? yaw : new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')),
        V(w, h, d),
      )
      stamps.push([matrix, new T.Color(color), cluster])
    }
  }
  const flush = () => batches.forEach((batch) => batch())
  const water = (map, bumpMap) => {
    group.userData.drift = (seconds) => driftWater(map, bumpMap, seconds)
  }
  return { use, shape, flush, grove, water }
}
const box = () => new T.BoxGeometry()
const pole = () => new T.CylinderGeometry(0.5, 0.5, 1, 14)
const gem = () => new T.DodecahedronGeometry(0.5)
const matte = (options = {}) => new T.MeshStandardMaterial({ roughness: 0.86, ...options })
const basic = () => new T.MeshBasicMaterial({ toneMapped: false, color: '#e3eef4' })
const axis = V(0, 1, 0)
function stem(shape, color, start, end, w, d = w) {
  const delta = end.clone().sub(start)
  const mid = end.clone().lerp(start, 0.5)
  shape(
    color,
    mid.x,
    mid.y,
    mid.z,
    w,
    delta.length(),
    d,
    new T.Quaternion().setFromUnitVectors(axis, delta.normalize()),
  )
}

function waterSurface(work, rnd, techStyle, geometry = box, repeat = 4) {
  const map = work.use(
    paint(256, 256, (c, w, h) => {
      c.fillStyle = '#7894a4'
      c.fillRect(0, 0, w, h)
      noise(c, w, h, rnd, 1.2)
      for (let i = 0; i < 450; i++) {
        const x = w * rnd(),
          y = h * rnd()
        c.strokeStyle = i % 3 ? '#ffffff3d' : '#2a35413d'
        c.lineWidth = rnd() * 2
        c.beginPath()
        c.moveTo(x, y)
        c.quadraticCurveTo(x + 4, y + rnd() * 4 - 2, x + 12 * rnd(), y + 0.5)
        c.stroke()
      }
    }),
    repeat,
  )
  map.colorSpace = T.NoColorSpace
  const waves = work.use(
    paint(256, 256, (c, w, h) => {
      const image = c.createImageData(w, h)
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const x = (tau * i) / w,
            z = (tau * j) / h
          const swell = sin(2 * x + 3 * z) + sin(3 * x - z) + cos(7 * z + 5 * x) * 0.43
          const ripples =
            sin(17 * z + 5 * x + swell) +
            0.43 * sin(29 * z - 6 * x + swell) +
            0.33 * cos(42 * z + 11 * x)
          const index = (i + j * w) * 4
          const glint = max(0, ripples - 1.02) * 92
          image.data[index] = 174 + 19 * swell + 21 * ripples + glint
          image.data[index + 1] = 181 + 12 * swell + 23 * ripples + glint
          image.data[index + 2] = 193 + 12 * swell + 19 * ripples + glint
          image.data[index + 3] = 255
        }
      c.putImageData(image, 0, 0)
    }),
    repeat,
  )
  work.water(waves, map)
  return work.shape(
    geometry,
    matte({
      map: waves,
      bumpMap: map,
      bumpScale: 0.14,
      metalness: techStyle ? 0.36 : 0.15,
      roughness: 0.32,
      emissive: techStyle ? '#0b3140' : '#061819',
      emissiveIntensity: techStyle ? 0.38 : 0.21,
    }),
    false,
  )
}

// Sheet follows the parabolic path of water leaving a sluice. Variation across
// the crest produces streaks. The cascade breaks into spray as it descends.
function cascades(group, sky) {
  const pos = [],
    rgba = [],
    indices = [],
    random = sequence(429)
  const deep = new T.Color(sky ? '#57beca' : '#459590'),
    froth = new T.Color('#dbf5ef')
  const pours = []
  function spill(x, y, z, dx, dz, width, height) {
    pours.push({
      x,
      y,
      z,
      dx,
      dz,
      width,
      height: sky ? height : 1.919,
      reach: sky ? 0.75 : 0.44,
      mist: sky,
    })
    const cols = sky ? 46 : 24,
      rows = 20
    for (let i = 0; i <= cols; i++) {
      const u = i / cols - 0.5,
        ripple = random()
      for (let j = 0; j <= rows; j++) {
        const t = j / rows,
          f = t * t
        const travel = t * (sky ? 0.75 : 0.44) + (ripple - 0.5) * (0.013 + 0.08 * t)
        const side = width * (u * (1 + 0.12 * f) + 0.011 * t * sin(3 * t + u * 9))
        const depth = height * f * (sky ? 0.83 + 0.24 * ripple : 1.05)
        const v = pos.length / 3
        pos.push(x + dx * travel + dz * side, y - depth, z + dz * travel - dx * side)
        const haze = sky ? max(0, (t - 0.65) / 0.35) : 0
        const tint = deep
          .clone()
          .lerp(froth, min(1, 0.25 + 0.55 * ripple + 0.19 * f + 0.1 * sin(i * 3 + 5 * t)))
        rgba.push(tint.r, tint.g, tint.b, (1 - haze * haze) * (0.74 + 0.24 * ripple))
        if (i && j) {
          const a = v - rows - 1
          indices.push(a - 1, a, v, v, v - 1, a - 1)
        }
      }
    }
  }
  if (sky) for (const x of outlets) spill(x, 0.046, 11.49, 0, 1, 1.4, 4.52)
  else
    for (const s of [-1, 1]) {
      spill(11.29 * s, 0.014, 4.5, s, 0, 0.48, 1.945)
      spill(-4.5, 0.014, 11.29 * s, 0, s, 0.48, 1.945)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgba, 4))
  g.setIndex(indices)
  g.computeVertexNormals()
  const fall = new T.Mesh(
    g,
    matte({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      roughness: 0.39,
    }),
  )
  fall.material.forceSinglePass = true
  fall.material.userData.nightGlow = sky ? 0x266c82 : 0x1a4456
  group.add(fall)
  addSpray(group, pours, 'real')
}
const outlets = [-5.47, 3.39, 8.13]

function plate() {
  const shape = new T.Shape()
  const points = [
    [-0.41, -0.5],
    [0.41, -0.5],
    [0.5, -0.41],
    [0.5, 0.41],
    [0.41, 0.5],
    [-0.41, 0.5],
    [-0.5, 0.41],
    [-0.5, -0.41],
  ]
  points.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)))
  shape.closePath()
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: 0.93,
    bevelSegments: 1,
    bevelThickness: 0.035,
    bevelSize: 0.006,
  })
  geometry.translate(0, 0, -0.465).rotateX(-PI / 2)
  const uv = geometry.attributes.uv,
    position = geometry.attributes.position
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) + 0.5, 0.5 - position.getZ(i))
  return geometry
}

function haloMap(work) {
  return work.use(
    paint(96, 96, (c, w) => {
      const r = w / 2,
        g = c.createRadialGradient(r, r, 0, r, r, r)
      g.addColorStop(0, '#ffffffec')
      g.addColorStop(0.26, '#ffffff54')
      g.addColorStop(0.58, '#ffffff18')
      g.addColorStop(1, '#ffffff00')
      c.fillStyle = g
      c.fillRect(0, 0, w, w)
    }),
  )
}

function future(theme, work, rnd) {
  const p = tech[theme]
  const metal = work.shape(box, matte({ metalness: 0.66, roughness: 0.33 }))
  const armor = work.shape(box, matte({ metalness: 0.23, roughness: 0.44 }))
  const pipe = work.shape(pole, matte({ metalness: 0.75, roughness: 0.27 }))
  const light = work.shape(box, basic(), false)
  const disc = work.shape(pole, basic(), false)
  const orbital = work.shape(
    () => new T.TorusGeometry(0.5, 0.025, 8, 56),
    matte({ metalness: 0.66, roughness: 0.22 }),
  )
  const beam = work.shape(() => new T.TorusGeometry(0.5, 0.012, 6, 56), basic(), false)
  const crystal = work.shape(
    () => new T.OctahedronGeometry(0.5),
    matte({ metalness: 0.31, roughness: 0.16, flatShading: true, userData: { nightGlow: 0x8961dd } }),
  )
  const water = theme === 'river' ? waterSurface(work, rnd, true) : null
  const map = work.use(panelMap(rnd))
  const casing = work.shape(plate, matte({ metalness: 0.47, roughness: 0.39 }))
  const top = work.shape(
    plate,
    matte({ map, metalness: 0.39, roughness: 0.52, bumpMap: map, bumpScale: 0.014 }),
  )
  const dark = '#182534',
    core = '#2c394a',
    steel = '#768390',
    ivory = '#dee1de'
  const { accent, secondary } = p
  const lampTexture = haloMap(work)
  // Soft spill light baked into the rails and water; no per-plot point lights.
  const spill = work.shape(
    () => new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: lampTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
    false,
  )
  const glow = (x, y, z, color, r = 0.5) => spill(color, x, y, z, r, r, 1, 0, 0, -PI / 2)
  metal(dark, 0, -1.12, 0, 21.25, 1.83, 21.25)
  metal(p.shell, 0, -1.82, 0, 21.62, 0.15, 21.62)
  metal(core, 0, -0.34, 0, 22.18, 0.19, 22.18)
  metal('#121b29', 0, -0.21, 0, 21.12, 0.1, 21.12)
  // Each site is a replaceable socket. Water runs through two of the service
  // lanes in the delta, the other districts have recessed power tracks.
  for (let i = 0; i < 7; i++) {
    const x = i * 3 - 9
    for (let j = 0; j < 7; j++) {
      const z = j * 3 - 9
      const left = theme === 'river' && i === 2,
        right = theme === 'river' && i === 1
      const front = theme === 'river' && j === 4,
        back = theme === 'river' && j === 5
      const a = x + (left - right) * 0.082,
        b = z + (back - front) * 0.082
      const w = left || right ? 2.65 : 2.82,
        d = front || back ? 2.65 : 2.82
      const shade = new T.Color(p.deck).multiplyScalar(0.84 + rnd() * 0.29)
      top(shade, a, -0.075, b, w, 0.15, d)
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const r = a + sx * (w / 2 - 0.184),
            s = b + sz * (d / 2 - 0.184)
          const hue = (i + j) % 3 === 0 ? secondary : accent
          light(hue, r, 0.011, s, 0.168, 0.022, 0.043, (-sx * sz * PI) / 4)
          glow(r, 0.023, s, hue, 0.44)
        }
      for (const s of [-1, 1]) metal(steel, a, -0.095, b + d * 0.5 * s, 0.84, 0.074, 0.085)
    }
    if (i === 6) continue
    for (const across of [true, false]) {
      const channel = theme === 'river' && (across ? i === 4 : i === 1)
      const yaw = across ? 0 : PI / 2
      const at = (t) => (across ? [t, x + 1.5] : [x + 1.5, t])
      const [u, v] = at(0)
      if (channel) {
        // Split the secondary channel at the confluence to avoid coplanar
        // water surfaces and duplicate specular glints at shallow angles.
        if (across) water(p.water, u, -0.099, v, 21.1, 0.1, 0.49, yaw)
        else
          for (const sign of [-1, 1]) {
            const len = 10.55 - sign * 4.5 - 0.245
            water(p.water, u, -0.099, sign * (10.55 - len / 2), len, 0.1, 0.49, yaw)
          }
        light(accent, u, across ? -0.033 : -0.03, v, 21.08, 0.01, 0.04, yaw)
        for (let j = -9; j <= 9; j += 3) {
          const [a, b] = at(j)
          metal(steel, a, 0.016, b, 0.68, 0.056, 0.75, yaw)
          for (const d of [-1, 1]) {
            const [c, f] = at(j + d * 0.28)
            light(accent, c, 0.052, f, 0.027, 0.022, 0.72, yaw)
          }
        }
      } else {
        metal(steel, u, across ? -0.112 : -0.116, v, 21, 0.083, 0.067, yaw)
        for (let j = -9; j <= 9; j += 3) {
          const [a, b] = at(j)
          light(accent, a, -0.064, b, 0.72, 0.021, 0.055, yaw)
        }
      }
    }
  }

  for (let side = 0; side < 4; side++) {
    const a = (side * PI) / 2
    const at = (x, z = 10.82) => [x * cos(a) + z * sin(a), z * cos(a) - x * sin(a)]
    const stamp = (add, color, t, y, r, l, h, w, pitch = 0) => {
      const [x, z] = at(t, r)
      add(color, x, y, z, l, h, w, a, 0, pitch)
    }
    // A service bay per plot, with inlaid luminous rails, conduit runs,
    // side vents, alignment tabs and alternating maintenance access panels.
    stamp(metal, dark, 0, -0.25, 10.81, 21.28, 0.4, 0.61)
    stamp(light, accent, 0, -0.157, 11.127, 21.1, 0.054, 0.022)
    stamp(metal, p.shell, 0, -0.03, 10.83, 21.12, 0.09, 0.56)
    stamp(metal, steel, 0, -1.79, 10.88, 21.32, 0.07, 0.091)
    const waterline = theme === 'river'
    if (!waterline) {
      stamp(metal, core, 0, -1.96, 10.63, 21.14, 0.29, 0.47)
      stamp(metal, steel, 0, -2.132, 10.53, 20.85, 0.07, 0.31)
    }
    for (let i = -9; i <= 9; i += 3) {
      stamp(metal, core, i, -1.08, 10.731, 2.86, 1.27, 0.21)
      stamp(armor, p.shell, i, -0.89, 10.943, 2.35, 0.81, 0.32)
      stamp(metal, dark, i, -0.93, 11.118, 1.91, 0.47, 0.052)
      stamp(metal, p.shell, i, -1.53, 10.9, 2.76, 0.29, 0.22)
      if (i % 2 && theme !== 'sky') {
        // Concentric access hatches flanked by locking lugs, or coolant vents.
        for (const d of [-1, 1]) {
          const t = i + 0.49 * d
          stamp(pipe, steel, t, -0.93, 11.163, 0.439, 0.085, 0.439, PI / 2)
          stamp(disc, accent, t, -0.93, 11.215, 0.35, 0.026, 0.35, PI / 2)
          stamp(pipe, dark, t, -0.93, 11.236, 0.27, 0.038, 0.27, PI / 2)
          stamp(pipe, p.shell, t, -0.93, 11.261, 0.165, 0.035, 0.165, PI / 2)
        }
      } else
        for (let n = -4; n <= 4; n++)
          stamp(metal, n === 0 ? steel : core, i + n * 0.18, -0.93, 11.146, 0.097, 0.37, 0.044)
      for (const dir of [-1, 1]) {
        stamp(armor, steel, i + dir * 1.34, -1.11, 10.899, 0.193, 1.13, 0.36)
        stamp(light, secondary, i + dir * 1.34, -0.988, 11.09, 0.054, 0.34, 0.027)
        stamp(metal, core, i + dir * 0.93, 0.067, 10.82, 0.44, 0.135, 0.32)
        stamp(light, accent, i + dir * 0.93, 0.138, 10.82, 0.24, 0.024, 0.08)
      }
      stamp(light, i % 2 ? accent : secondary, i, -1.45, 11.034, 1.19, 0.046, 0.022)
      if (!waterline) {
        stamp(casing, dark, i, -2.16, 10.11, 2.69, 0.35, 1.49)
        stamp(casing, p.shell, i, -2.33, 10.11, 2.31, 0.15, 1.43)
        for (const dir of [-1, 1]) {
          const t = i + 1.31 * dir
          stamp(metal, p.shell, t, -1.91, 10.89, 0.18, 0.53, 0.19)
          stamp(pipe, steel, t, -2.12, 10.89, 0.26, 0.095, 0.26)
        }
        for (const h of [-1.91, -2.045])
          stamp(metal, h === -1.91 ? steel : p.shell, i, h, 10.88, 2.48, 0.081, 0.07)
      }
      const [x, z] = at(i, 11.178)
      spill(accent, x, -0.17, z, 5, 0.8, 1, a)
      if (theme === 'sky') {
        // Each lift engine has a field coil, cooling jacket and lower throat.
        pipe(steel, x, -1.4, z, 0.91, 1.71, 0.91)
        pipe(dark, x, -0.534, z, 0.78, 0.067, 0.78)
        disc(accent, x, -0.489, z, 0.57, 0.041, 0.57)
        pipe(core, x, -0.46, z, 0.42, 0.075, 0.42)
        for (const [h, d, height, tone] of [
          [-0.59, 1.04, 0.1, core],
          [-0.74, 1.01, 0.075, secondary],
          [-1.29, 1.04, 0.93, p.shell],
          [-1.89, 1.06, 0.18, dark],
          [-2.01, 1.08, 0.062, accent],
          [-2.18, 1.18, 0.206, core],
          [-2.32, 1.08, 0.105, steel],
          [-2.41, 0.89, 0.084, accent],
        ])
          (tone === accent || tone === secondary ? disc : pipe)(tone, x, h, z, d, height, d)
        for (let k = -2; k <= 2; k++) {
          const b = a + 0.53 * k
          metal(core, x + 0.49 * sin(b), -1.3, z + 0.49 * cos(b), 0.115, 0.68, 0.094, b)
        }
        crystal(p.accent, x, -2.87, z, 0.48, 1.07, 0.48)
        spill(accent, x, -2.57, z, 1.8, 1.65, 1, a)
        glow(x, -2.52, z, accent, 1.42)
      }
    }
    const [x, z] = at(10.68, 10.68)
    const high = side === 0 ? 0.55 : side === 2 ? 1.47 : 1.05
    for (const [y, d, h, color] of [
      [-1.13, 1.14, 1.75, core],
      [-1.89, 1.23, 0.11, dark],
      [-1.61, 1.22, 0.24, steel],
      [-0.49, 1.32, 0.43, p.shell],
      [-0.24, 1.24, 0.067, accent],
      [-0.087, 1.12, 0.23, dark],
    ]) {
      const add = color === accent ? disc : pipe
      add(color, x, y, z, d, h, d)
    }
    for (const [h, w] of [
      [0.024, 0.63],
      [0.108, 0.42],
      [high - 0.125, 0.33],
    ])
      pipe(steel, x, h, z, w, 0.114, w)
    pipe(steel, x, high * 0.5, z, 0.2, high, 0.2)
    pipe(steel, x, high, z, 0.42, 0.125, 0.42)
    pipe(dark, x, high + 0.36, z, 0.34, 0.092, 0.34)
    disc(secondary, x, high + 0.19, z, 0.18, 0.29, 0.18)
    glow(x, high + 0.192, z, secondary, 1.5)
    spill(secondary, x, high + 0.193, z, 1.2, 1.2, 1, a + 0.6)
  }

  if (theme === 'river') {
    water(p.water, 0, -2.27, 0, 24.6, 0.52, 24.6)
    for (const s of [-1, 1]) {
      metal(dark, 0, -2.209, s * 12.26, 24.58, 0.437, 0.135)
      metal(dark, s * 12.26, -2.209, 0, 0.135, 0.437, 24.58)
      light(accent, 0, -2.116, s * 12.34, 24.56, 0.032, 0.026)
      light(accent, s * 12.34, -2.116, 0, 0.026, 0.032, 24.56)
      for (let i = 0; i < 29; i++) {
        const t = rnd() * 23 - 11.5
        light('#8cd4e3', t, -2.008, s * (11.26 + rnd() * 0.92), 0.11 + 0.26 * rnd(), 0.012, 0.02)
      }
    }
    for (const x of [-7.5, 5.5, 8.1]) {
      const z = 11.74
      for (const offset of [-1, 1]) {
        metal(core, x, -1.98, z + offset * 0.29, 2.34, 0.32, 0.21)
        light(accent, x, -1.87, z + offset * 0.4, 2.12, 0.071, 0.035)
      }
      casing(ivory, x, -1.75, z, 2.18, 0.29, 0.74)
      casing(dark, x - 0.17, -1.49, z, 1.16, 0.25, 0.58)
      casing(steel, x - 0.19, -1.34, z, 1.22, 0.08, 0.64)
      for (const d of [-1, 1]) {
        for (let n = -1; n <= 1; n++)
          light('#75b2d0', x - 0.18 + n * 0.301, -1.49, z + d * 0.292, 0.244, 0.118, 0.027)
        metal(core, x - 0.89, -1.57, z + d * 0.24, 0.141, 0.12, 0.16)
        metal(steel, x + 0.49, -1.586, z + d * 0.33, 0.89, 0.09, 0.052)
      }
      pipe(dark, x - 0.47, -1.22, z, 0.113, 0.214, 0.113)
      disc(secondary, x - 0.47, -1.101, z, 0.146, 0.093, 0.146)
      light(accent, x + 0.405, -1.51, z, 0.045, 0.115, 0.416)
      light(secondary, x + 1.1, -1.66, z, 0.08, 0.054, 0.5)
      glow(x, -1.98, z, accent, 2.4)
    }
    for (const x of [-7.2, 6.2]) {
      const z = -11
      for (const side of [-1, 1]) {
        const u = x + side * 0.84
        pipe(core, u, 0.13, z, 0.93, 2.6, 0.93)
        for (const h of [0.22, 0.69, 1.16]) disc(accent, u, h, z, 0.95, 0.052, 0.95)
        pipe(steel, u, 1.48, z, 1.04, 0.12, 1.04)
        pipe(dark, u, 1.606, z, 0.84, 0.14, 0.84)
        pipe(p.shell, u, 1.68, z, 0.39, 0.12, 0.39)
        for (let j = 0; j < 10; j++) {
          const a = (tau * j) / 10
          metal(steel, u + 0.22 * sin(a), 1.69, z + 0.22 * cos(a), 0.1, 0.055, 0.29, a, 0.35)
        }
      }
      metal(steel, x, 1.88, z, 2.65, 0.25, 0.24)
      for (const d of [-1, 1]) metal(steel, x + d * 0.85, 1.58, z, 0.27, 0.86, 0.27)
    }
  } else if (theme === 'dune') {
    // Folded solar wings and sun-tracking mirror arrays.
    for (const x of [-8, -4, 5, 8])
      for (const d of [-1, 1]) {
        const z = d * 11.34
        metal(steel, x, -0.906, z - d * 0.193, 0.45, 0.448, 0.71)
        metal(dark, x, -0.62, z - d * 0.13, 0.34, 0.161, 0.59)
        pipe(dark, x, -0.377, z, 0.28, 1.07, 0.28)
        pipe(steel, x, -0.291, z, 0.34, 0.27, 0.34)
        disc(secondary, x, -0.215, z, 0.351, 0.065, 0.351)
        pipe(p.shell, x, 0.123, z, 0.29, 1.91, 0.29, 0, PI / 2)
        for (const dir of [-1, 1]) stem(pipe, steel, V(x, -0.467, z), V(x + dir * 0.91, 0.124, z), 0.071)
        const tilt = d === 1 ? 0.32 : 0.75
        armor(steel, x, 0.26, z, 2.6, 0.08, 1.32, 0, 0, tilt)
        for (let u = -3; u <= 3; u++)
          for (let v = -1; v <= 1; v++) {
            metal(
              (u + v) % 2 ? '#2b4878' : '#23345d',
              x + u * 0.36,
              0.26 + 0.056 * cos(tilt) - v * 0.407 * sin(tilt),
              z + 0.056 * sin(tilt) + v * 0.407 * cos(tilt),
              0.335,
              0.031,
              0.394,
              0,
              0,
              tilt,
            )
          }
        light(
          secondary,
          x,
          0.26 + 0.057 * cos(tilt) + 0.64 * sin(tilt),
          z + 0.057 * sin(tilt) - 0.64 * cos(tilt),
          2.4,
          0.042,
          0.038,
          0,
          0,
          tilt,
        )
      }
    for (const z of [-8, 5]) {
      const x = -11.42
      casing(steel, x + 0.157, -1.41, z, 1.34, 0.32, 1.62)
      pipe(core, x, -0.831, z, 0.83, 1.03, 0.83)
      disc(accent, x, -0.35, z, 0.87, 0.091, 0.87)
      pipe(steel, x, -0.166, z, 0.58, 0.31, 0.58)
      pipe(p.shell, x, 0.76, z, 0.3, 3.44, 0.3)
      pipe(core, x, 2.46, z, 0.39, 0.53, 0.39, 0, 0, PI / 2)
      disc(accent, x, 2.46, z + 0.29, 0.19, 0.09, 0.19, 0, 0, PI / 2)
      for (let i = 0; i < 3; i++) {
        const a = (i * tau) / 3 + 0.3
        armor(ivory, x - 0.84 * sin(a), 2.46 + 0.84 * cos(a), z + 0.31, 0.14, 1.61, 0.095, 0, a)
        armor('#bb5119', x - 1.55 * sin(a), 2.46 + 1.55 * cos(a), z + 0.31, 0.151, 0.21, 0.105, 0, a)
      }
    }
  } else if (theme === 'snow') {
    const ice = work.shape(
      () => new T.ConeGeometry(0.5, 1, 6),
      matte({ flatShading: true, metalness: 0.17, roughness: 0.19 }),
    )
    for (let i = -9; i <= 9; i += 3)
      for (const side of [true, false]) {
        const a = side ? 0 : PI / 2
        const x = side ? i : -11.21,
          z = side ? -11.21 : i
        casing(core, x, -1.63, z, 2.98, 0.48, 1.97, a)
        casing(steel, x, -1.33, z, 2.74, 0.18, 1.81, a)
      }
    for (let i = 0; i < 84; i++) {
      const x = i < 42 ? rnd() * 21 - 10.5 : -11.28 - rnd() * 0.53
      const z = i < 42 ? -11.4 - rnd() * 0.53 : rnd() * 21 - 10.5
      const h = 0.4 + 3.1 * (0.5 + 0.45 * sin(i * 0.43)) * rnd()
      ice(
        i % 2 ? '#a0dfff' : '#a4c5dd',
        x,
        h * 0.5 - 0.82,
        z,
        0.58 + rnd() * 0.57,
        h + 1.49,
        0.91,
        0.35,
        0.18 * sin(i * 0.35),
      )
    }
    for (const z of [11.44, 12.04]) {
      metal(steel, 0, -0.95, z, 19.48, 0.18, 0.16)
      light(accent, 0, -0.861, z, 19.32, 0.056, 0.101)
      metal(core, 0, -1.116, z, 19.68, 0.17, 0.23)
    }
    for (let x = -9; x <= 9; x += 3) {
      metal(core, x, -1.28, 11.42, 0.36, 0.2, 1.95)
      stem(pipe, steel, V(x, -1.97, 10.74), V(x, -1.338, 12.274), 0.171)
      metal(steel, x, -1.207, 12.283, 0.423, 0.298, 0.265)
      light(secondary, x, -1.198, 12.422, 0.187, 0.102, 0.036)
    }
    for (const s of [-1, 1]) {
      casing(dark, s * 9.58, -0.83, 11.74, 0.26, 0.53, 1.12)
      light(secondary, s * 9.58, -0.529, 11.74, 0.14, 0.089, 0.83)
    }
    for (const x of [-6.4, -3.46, -0.52]) {
      const z = 11.73
      casing('#ae391e', x, -0.488, z, 2.8, 0.478, 1.066)
      casing(core, x, -0.77, z, 2.46, 0.128, 0.97)
      casing(dark, x, -0.14, z, 2.53, 0.29, 0.95)
      casing(ivory, x, 0.063, z, 2.58, 0.155, 1.08)
      if (x < -1) metal(core, x + 1.445, -0.43, z, 0.28, 0.42, 0.686)
      for (const d of [-1, 1]) {
        const front = z + d * 0.481
        for (let n = -2; n <= 2; n++) light('#8fd1e6', x + n * 0.284, -0.138, front, 0.217, 0.137, 0.03)
        light(accent, x, -0.612, z + d * 0.538, 2.18, 0.066, 0.029)
        for (const s of [-1, 1]) {
          const door = x + s * 0.927
          armor('#cdc7b7', door, -0.294, front, 0.377, 0.576, 0.139)
          metal(core, door, -0.148, front + d * 0.074, 0.24, 0.209, 0.035)
          metal(dark, door, -0.441, front + d * 0.073, 0.025, 0.293, 0.034)
          armor(steel, door, -0.676, front, 0.478, 0.059, 0.183)
        }
      }
      casing(steel, x, 0.164, z, 1.42, 0.092, 0.62)
      for (let i = -4; i <= 4; i++) metal(core, x + i * 0.146, 0.204, z, 0.074, 0.036, 0.47)
    }
    for (const d of [-1, 1]) {
      const x = -3.46 + d * 4.29
      metal(core, x, -0.189, 11.73, 0.278, 0.251, 0.759, 0, d * -0.32)
      for (const s of [-1, 1])
        light(d > 0 ? accent : secondary, x + 0.06 * d, -0.412, 11.73 + 0.29 * s, 0.11, 0.082, 0.19)
    }
  } else {
    for (const [x, y, z] of [
      [-12.28, 1.31, -5.21],
      [8.83, 2, -11.66],
      [12.31, 0.79, -1.7],
    ]) {
      crystal('#7398b2', x, y, z, 0.88, 2.43, 0.88)
      for (let i = 0; i < 3; i++) {
        const s = 2.54 - 0.22 * i
        orbital(p.shell, x, y, z, s, s, s, 0.85 * i, 0.46 * i, 0.3 + i * 0.71)
        beam(
          i === 1 ? secondary : accent,
          x,
          y,
          z,
          s + 0.12,
          s + 0.12,
          s + 0.12,
          0.85 * i,
          0.46 * i,
          0.3 + i * 0.71,
        )
      }
      glow(x, y, z, accent, 3.2)
      spill(secondary, x, y, z, 2.24, 2.24, 1, 0.3)
    }
  }
}

function ridge(group, theme, p, rockMap, rnd) {
  // Bilinear strips around the square buildable surface. Rows share the same
  // erosion field so outcrops and fault lines continue down the cliff.
  const positions = [],
    colors = [],
    uv = [],
    indices = []
  const profile =
    theme === 'sky'
      ? [
          [10.5, 0],
          [10.87, -0.04],
          [11.26, -0.19],
          [11.18, -0.45],
          [10.83, -0.77],
          [10.44, -1.38],
          [10.53, -1.92],
          [9.2, -2.52],
          [9.23, -3.33],
          [7, -4.08],
          [0, -5.21],
        ]
      : [
          [10.5, 0],
          [10.91, -0.04],
          [11.42, -0.27],
          [11.66, -0.43],
          [11.53, -0.81],
          [11.61, -1.08],
          [11.35, -1.28],
          [11.54, -1.64],
          [11.2, -2.12],
          [10.86, -2.64],
          [0, -2.71],
        ]
  const n = 48
  for (let i = 0; i <= n * 4; i++) {
    const side = (floor(i / n) * PI) / 2,
      t = ((i % n) / n) * 2 - 1
    const worn = sin(0.51 * i) * 0.21 + sin(0.15 * i) * 0.28 + sin(1.83 * i) * 0.18
    const band = 0.078 * sin(0.43 * i) + 0.094 * cos(0.23 * i)
    const erosion = rnd() * 0.35
    for (let j = 0; j < profile.length; j++) {
      const [r, height] = profile[j]
      const variation = r ? min(1, j * 0.25) : 0
      const stable = i % n === 0
      // Keep the rail head and water outlets clear of erosion and outcrops.
      const setback = theme === 'river' || (theme === 'snow' && i > 0 && i < n)
      const width = setback && r > 10.5 ? 10.5 + (r - 10.5) * 0.56 : r
      const variationX = setback ? 0.38 : 1
      const dist = stable ? width : width + variationX * variation * (worn + erosion + rnd() * 0.25)
      const y =
        height +
        (stable ? 0 : variation * (band - 0.066 * rnd() + (theme === 'sky' && j > 5 ? 0.93 * worn : 0)))
      const tone = j === 0 ? p.turf : j === 1 ? p.turf : j === 2 || j === 6 ? p.soil : p.rock
      const color = new T.Color(tone).multiplyScalar((0.77 + 0.47 * rnd()) * (j > 3 ? 0.88 : 1))
      positions.push(dist * (t * cos(side) + sin(side)), y, dist * (cos(side) - t * sin(side)))
      colors.push(...color.toArray())
      uv.push(i * 0.073, height * 0.23)
      if (i && j) {
        const b = positions.length / 3 - 1,
          a = b - profile.length
        if (r) indices.push(a - 1, a, b)
        indices.push(b, b - 1, a - 1)
      }
    }
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geom.setIndex(indices)
  const surface = geom.toNonIndexed()
  geom.dispose()
  surface.computeVertexNormals()
  const cliffs = new T.Mesh(
    surface,
    matte({ map: rockMap, bumpMap: rockMap, bumpScale: 0.061, vertexColors: true, side: T.DoubleSide }),
  )
  cliffs.castShadow = cliffs.receiveShadow = true
  group.add(cliffs)
}

function countryside(group, theme, work, rnd) {
  const p = real[theme],
    snow = theme === 'snow',
    dune = theme === 'dune',
    sky = theme === 'sky',
    river = theme === 'river'
  const pick = (values) => values[floor(rnd() * values.length)]
  const tint = (color) => new T.Color(color).multiplyScalar(0.72 + rnd() * 0.46)
  const rockMap = work.use(
    paint(256, 256, (c, w, h) => {
      c.fillStyle = '#cfd2cb'
      c.fillRect(0, 0, w, h)
      noise(c, w, h, rnd, 1.7)
      for (let i = 0; i < 200; i++) {
        c.fillStyle = '#6a573729'
        c.fillRect(w * rnd(), h * rnd(), rnd() * 74, rnd() * 2.2)
      }
    }),
  )
  const bark = work.use(
    paint(128, 128, (c, w, h) => {
      c.fillStyle = '#dcd1be'
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 380; i++) {
        c.fillStyle = '#4429023e'
        c.fillRect(w * rnd(), h * rnd(), 1 + rnd(), h * rnd())
      }
    }),
    2,
  )
  const soil = work.use(floorMap(theme, p, rnd))
  const floorMesh = new T.Mesh(
    new T.PlaneGeometry(21, 21),
    matte({ map: soil, bumpMap: soil, bumpScale: snow ? 0.041 : 0.094 }),
  )
  floorMesh.receiveShadow = true
  floorMesh.rotation.x = -PI / 2
  group.add(floorMesh)
  ridge(group, theme, p, rockMap, rnd)
  const boulder = work.shape(
    gem,
    matte({ map: rockMap, bumpMap: rockMap, bumpScale: 0.085, flatShading: true }),
  )
  const stone = work.shape(box, matte({ map: rockMap, bumpMap: rockMap, bumpScale: 0.034 }))
  const log = work.shape(
    () => new T.CylinderGeometry(0.32, 0.5, 1, 8),
    matte({ map: bark, bumpMap: bark, bumpScale: 0.042 }),
  )
  const plank = work.shape(box, matte({ map: bark, bumpMap: bark, bumpScale: 0.027 }))
  const leaf = work.shape(() => new T.IcosahedronGeometry(0.5), matte())
  const needle = work.shape(() => new T.ConeGeometry(0.5, 1, 4), matte())
  const drift = work.shape(() => new T.IcosahedronGeometry(0.5, 1), matte({ roughness: 0.9 }))
  const copper = work.shape(box, matte({ metalness: 0.54, roughness: 0.42 }))
  const lantern = work.shape(box, matte({ roughness: 0.31, userData: { nightGlow: 0xffa039 } }), false)
  const spill = work.shape(
    () => new T.PlaneGeometry(),
    matte({
      color: 0,
      map: haloMap(work),
      opacity: 0.54,
      blending: T.AdditiveBlending,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      userData: { nightGlow: 0xff9029 },
    }),
    false,
  )
  function lights(color, x, y, z, w, h, d) {
    lantern(color, x, y, z, w, h, d)
    for (const angle of [0, PI / 2]) spill(color, x, y, z, 1.34, 1.34, 1, angle)
  }
  const water = river || sky ? waterSurface(work, rnd, false) : null
  if (river || sky) cascades(group, sky)
  const foam = work.shape(box, matte({ roughness: 0.24 }), false)
  const wood = '#845537',
    iron = '#4a4743',
    cream = '#faf2e1',
    wheat = '#d3a04b'
  function deciduous(x, z, h, ground = 0) {
    const root = V(x, ground - 0.36, z),
      fork = V(x + 0.25 * (rnd() - 0.5), ground + h * 0.58, z)
    stem(log, wood, root, fork, 0.093 * h)
    for (let n = 0; n < 6; n++) {
      const a = n * 2.4,
        r = n === 5 ? 0.03 : 0.24 + rnd() * 0.11
      const crown = V(
        x + cos(a) * r * h,
        ground + h * (n === 5 ? 1.1 : 0.69 + 0.35 * rnd()),
        z + sin(a) * r * h,
      )
      stem(log, wood, fork.clone().lerp(root, 0.23), crown, 0.053 * h)
      const color = pick(p.foliage)
      leaf(tint(color), crown.x, crown.y, crown.z, h * 0.51, h * 0.49, h * 0.54, a)
      for (let i = 0; i < 16; i++) {
        const b = (tau * i) / 16,
          off = rnd() * 0.27 + 0.09
        const y = h * (rnd() * 0.39 - 0.155)
        leaf(
          tint(i % 2 === 0 ? pick(p.foliage) : color),
          crown.x + h * off * cos(b),
          crown.y + y,
          crown.z + h * off * sin(b),
          h * (0.13 + 0.15 * rnd()),
          h * (0.115 + 0.13 * rnd()),
          h * (0.174 + 0.12 * rnd()),
          b,
          i * 0.41,
        )
        if (h > 1.25)
          leaf(
            tint(sky ? '#ecc3a3' : '#7ea745'),
            crown.x + h * off * cos(b),
            crown.y + y + 0.083 * h,
            crown.z + h * off * sin(b),
            h * 0.097,
            h * 0.091,
            h * 0.141,
            b,
            i,
          )
      }
    }
  }
  function palm(x, z, h) {
    let start = V(x, -0.22, z)
    for (let j = 1; j <= 6; j++) {
      const end = V(x + sin(j * 0.32) * 0.23, (h * j) / 6, z + sin(j * 0.63) * 0.12)
      stem(log, tint(wood), start, end, h * 0.113)
      start = end
    }
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        l = (rnd() * 0.33 + 0.43) * h
      const upright = i % 3 === 0
      const bend = V(
        start.x + l * 0.48 * cos(a),
        h * (upright ? 1.24 : 1.07),
        start.z + l * 0.48 * sin(a),
      )
      const end = V(
        start.x + l * cos(a),
        h * (upright ? 1.19 : 0.71 + rnd() * 0.21),
        start.z + l * sin(a),
      )
      const color = tint(pick(p.foliage))
      stem(leaf, color, start, bend, h * 0.136, h * 0.052)
      stem(leaf, color, bend, end, h * 0.125, h * 0.045)
      for (let j = 0; j < 6; j++) {
        const base = bend.clone().lerp(end, j / 6),
          s = j % 2 ? 1 : -1
        stem(
          needle,
          color,
          base,
          base.clone().add(V(-s * 0.09 * h * sin(a), -0.067 * h, s * 0.09 * h * cos(a))),
          0.048 * h,
        )
      }
    }
  }
  function fir(x, z, h) {
    log(wood, x, h * 0.38, z, 0.089 * h, h * 1.22, 0.089 * h)
    for (let i = 0; i < 7; i++) {
      const y = h * (0.25 + 0.111 * i),
        w = h * (0.26 - i * 0.027)
      for (let j = 0; j < 7; j++) {
        const a = (j * tau) / 7 + i * 1.73
        const b = V(x, y + 0.089 * h, z)
        const e = V(x + w * cos(a), y - h * (rnd() * 0.094 + 0.024), z + w * sin(a))
        stem(needle, pick(p.foliage), b, e, w * 0.84, w * 0.64)
        if (j % 4 !== 1)
          leaf(
            '#dae7eb',
            x + w * 0.34 * cos(a),
            y + h * 0.057,
            z + w * 0.34 * sin(a),
            w * 0.71,
            w * 0.41,
            w * 0.65,
            a,
          )
      }
    }
    needle('#edf1f7', x, h * 1.011, z, h * 0.082, h * 0.16, h * 0.085)
  }
  const tree = snow ? fir : dune ? palm : deciduous
  // Dense edge scatter is kept outside the 2.6 m build footprint.
  for (let side = 0; side < 4; side++) {
    const at = (i, r) => [
      i * cos((side * PI) / 2) + r * sin((side * PI) / 2),
      r * cos((side * PI) / 2) - i * sin((side * PI) / 2),
    ]
    for (let j = -21; j <= 21; j++) {
      const [a, b] = at(j / 2, 11)
      if (sky && side === 0 && outlets.some((x) => abs(x - a) < 1.15)) continue
      if (river && (abs(a + 4.5) < 0.53 || abs(b - 4.5) < 0.53)) continue
      const setback = river || (snow && side === 0)
      const [x, z] = at(
        j / 2,
        setback
          ? 10.92 + (rnd() - 0.5) * 0.4
          : sky
            ? 10.62 + (rnd() - 0.5) * 0.39
            : 11.29 + (rnd() - 0.5) * 0.7,
      )
      const w = (0.37 + rnd() * 1.2) * (setback ? 0.68 : 1)
      boulder(tint(p.rock), x, -0.83 - rnd() * 0.91, z, w, w * (1 + rnd()), w, j * 0.718, rnd() * 0.71)
      const [u, v] = at(j / 2, 10.58 + rnd() * (setback || sky ? 0.22 : 0.34))
      if (
        (j % 6 === 0 || (j % 6 === 1 && rnd() > 0.43)) &&
        (!dune || rnd() > 0.5) &&
        !(river && (abs(u + 4.5) < 0.71 || abs(v - 4.5) < 0.71))
      ) {
        const h = (0.74 + rnd() * 0.52) * (side < 2 ? 1.16 : 1.99)
        work.grove(u, v, h, tree)
      } else if (snow) {
        drift('#e1ecf2', u, -0.1, v, w * 0.61, 0.29 + rnd() * 0.5, w * 0.58)
      } else {
        boulder(
          tint(dune ? p.rock : pick(sky ? real.river.foliage : p.foliage)),
          u,
          -0.088,
          v,
          w * 0.41,
          w * 0.4,
          w * 0.55,
          j,
        )
        for (let k = 0; k < 9; k++)
          needle(
            tint(pick(sky ? real.river.foliage : p.foliage)),
            u + (rnd() - 0.5) * 0.4,
            -0.055,
            v + (rnd() - 0.5) * 0.42,
            0.061,
            0.16 + rnd() * 0.35,
            0.076,
            k,
            k * 0.042,
          )
      }
    }
  }
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 7; j++) {
      for (let m = 0; m < 8; m++) {
        const r = rnd() * 2.62 - 1.31,
          s = rnd() < 0.5 ? -1.344 : 1.344
        const x = i * 3 - 9 + (m % 2 ? r : s),
          z = j * 3 - 9 + (m % 2 ? s : r)
        if (river && (abs(x + 4.5) < 0.31 || abs(z - 4.5) < 0.31)) continue
        if (snow || dune) {
          leaf(snow ? '#dfebef' : p.rock, x, 0.006, z, 0.096, 0.027, 0.051, r)
        } else {
          for (let k = 0; k < 5; k++)
            needle(
              tint(sky ? pick(real.river.foliage) : pick(p.foliage)),
              x + 0.041 * sin(k),
              0.038,
              z + 0.044 * cos(k),
              0.032,
              0.081 + rnd() * 0.089,
              0.037,
              k,
              k * 0.25,
            )
          if (rnd() < 0.45) leaf(m % 3 ? cream : wheat, x, 0.107, z, 0.055, 0.037, 0.056)
        }
      }
    }
  if (river) {
    water(p.water, 0, -2.05, 0, 25.1, 0.29, 25.1)
    // Brass-bound timber tray, shallow reed banks, lily pads and flowers.
    plank('#714530', 0, -2.33, 0, 25.12, 0.42, 25.12)
    copper('#bea168', 0, -2.26, 0, 25.15, 0.054, 25.15)
    const random = sequence(930)
    for (let side = 0; side < 4; side++) {
      const a = (side * PI) / 2
      for (const t of [-10.1, -6.44, 0.58, 5.36, 9.8]) {
        const x = t * cos(a) + 11.19 * sin(a),
          z = 11.19 * cos(a) - t * sin(a)
        for (let n = 0; n < 18; n++) {
          const angle = random() * tau,
            d = random() * 0.49
          const u = x + d * sin(angle),
            v = z + d * cos(angle)
          stem(
            needle,
            n % 2 ? '#628044' : '#a9984b',
            V(u, -1.94, v),
            V(u + 0.09 * sin(n), -1.63 + random() * 0.27, v + 0.14 * cos(n)),
            0.068,
          )
          if (n < 6) continue
          const bx = u + 0.53 * sin(a),
            bz = v + 0.53 * cos(a)
          leaf(
            n % 3 ? '#52763d' : '#759850',
            bx,
            -1.899,
            bz,
            0.16 + 0.22 * random(),
            0.035,
            0.19 + random() * 0.21,
            n,
          )
          if (n % 5 === 0) leaf('#eec8bd', bx, -1.85, bz, 0.107, 0.08, 0.105)
        }
      }
    }
    for (let i = 0; i < 260; i++) {
      const r = (11.34 + rnd() * 1.07) * (rnd() > 0.5 ? 1 : -1),
        t = rnd() * 24.65 - 12.32
      const [x, z] = i % 2 ? [r, t] : [t, r]
      foam(
        i % 3 ? '#5f9c9e' : '#ade4df',
        x,
        -1.901,
        z,
        0.074 + rnd() * 0.39,
        0.009,
        0.011 + rnd() * 0.026,
      )
    }
    for (const alongX of [true, false]) {
      const at = (a, b) => (alongX ? [a, 4.5 + b] : [-4.5 + b, a])
      const segment = (shape, c, a, b, y, w, h, d) => {
        const [x, z] = at(a, b)
        shape(c, x, y, z, w, h, d, alongX ? 0 : PI / 2)
      }
      if (alongX) segment(water, p.water, 0, 0, 0.001, 22.65, 0.018, 0.57)
      else
        for (const side of [-1, 1]) {
          const len = 11.325 - 4.5 * side - 0.285
          segment(water, p.water, side * (11.325 - len / 2), 0, 0.001, len, 0.018, 0.57)
        }
      for (let n = -28; n <= 28; n++) {
        const t = n * 0.4
        if (abs(t - (alongX ? -4.5 : 4.5)) < 0.45) continue
        for (const s of [-1, 1]) {
          segment(stone, tint('#c5bdaa'), t, s * 0.275, 0.038, 0.387, 0.083, 0.097)
          if (n % 6 === 0) segment(log, wood, t, s * 0.244, 0.135, 0.054, 0.273, 0.06)
        }
        segment(foam, '#92cfc8', t, rnd() * 0.32 - 0.16, 0.016, 0.14 + rnd() * 0.14, 0.003, 0.011)
      }
      for (let t = -9; t <= 9; t += 6) {
        for (let n = -3; n <= 3; n++)
          segment(plank, tint(wood), t, n * 0.112, 0.121 - 0.013 * n * n, 0.77, 0.052, 0.102)
        for (const s of [-1, 1]) {
          segment(plank, wood, t + s * 0.338, 0, 0.246, 0.046, 0.046, 0.84)
          for (const edge of [-1, 1])
            segment(log, wood, t + s * 0.338, edge * 0.271, 0.154, 0.046, 0.33, 0.046)
        }
      }
      for (const s of [-1, 1]) {
        segment(stone, '#a29b89', s * 11.035, 0, -0.132, 0.51, 0.22, 0.66)
        for (const dir of [-1, 1])
          segment(stone, '#8d897e', s * 11.1, dir * 0.333, -0.354, 0.74, 0.68, 0.13)
        for (let k = 0; k < 17; k++)
          segment(leaf, cream, s * (11.61 + 0.35 * rnd()), rnd() - 0.5, -1.91, 0.3, rnd() * 0.34, 0.27)
      }
    }
    // Quays and a covered ferry on the main channel.
    for (const t of [-8.4, 2.7, 7.4]) {
      for (let n = -5; n <= 5; n++) plank(tint(wood), t + n * 0.205, -1.641, 11.64, 0.19, 0.076, 1.11)
      for (const dx of [-1, 1]) {
        log(wood, t + dx, -1.775, 12.06, 0.108, 0.8, 0.108)
        log(wood, t + dx, -1.226, 11.42, 0.113, 1.31, 0.113)
        lights('#ffc470', t + dx, -0.538, 11.42, 0.185, 0.221, 0.191)
        for (const y of [-0.65, -0.415]) plank('#482820', t + dx, y, 11.42, 0.257, 0.054, 0.259)
        for (const dz of [-1, 1])
          for (const side of [-1, 1])
            log('#623e2e', t + dx + side * 0.095, -0.538, 11.42 + dz * 0.095, 0.027, 0.232, 0.027)
        plank(wood, t + dx, -1.72, 11.66, 0.14, 0.15, 1.14)
        for (const z of [11.42, 12.06]) copper('#ac8051', t + dx, -1.437, z, 0.123, 0.056, 0.13)
      }
      for (const n of [-1, 0, 1]) plank(wood, t + n * 0.71, -1.73, 11.62, 0.109, 0.15, 1.09)
      for (const d of [-1, 1]) {
        stem(log, '#51372b', V(t + d, -1.41, 12.06), V(t, -1.53, 12.06), 0.031)
      }
    }
    const x = -2.36,
      z = 12
    leaf('#462f20', x, -1.848, z, 3.34, 0.611, 0.9)
    plank(wood, x, -1.681, z, 2.42, 0.044, 0.66)
    for (const d of [-1, 1]) {
      plank('#633d27', x, -1.604, z + 0.31 * d, 2.46, 0.126, 0.058)
      plank('#a47447', x, -1.538, z + 0.31 * d, 2.54, 0.033, 0.073)
      plank('#5d3d29', x + d * 1.29, -1.646, z, 0.34, 0.14, 0.68, 0, 0.23 * d)
      plank('#39281c', x + d * 0.91, -1.52, z, 0.21, 0.067, 0.61)
      log(wood, x + d * 0.36, -1.135, z, 0.036, 1.05, 0.037, 0, 0, PI / 2)
      lights('#ffac61', x + d * 0.44, -1.316, z + 0.28, 0.115, 0.176, 0.116)
    }
    stem(log, wood, V(x - 1.73, -1.88, z + 0.465), V(x - 0.61, -1.365, z + 0.35), 0.046)
    for (let i = -4; i <= 4; i++)
      plank(
        tint('#bc8555'),
        x,
        -1.18 - 0.008 * i * i,
        z + i * 0.096,
        1.021,
        0.063,
        0.106,
        0,
        0,
        i * 0.14,
      )
    for (const s of [-1, 1])
      for (const t of [-1, 1]) log(wood, x + s * 0.43, -1.45, z + t * 0.27, 0.052, 0.384, 0.052)
  } else if (dune) {
    const oasis = waterSurface(
      work,
      sequence(534),
      false,
      () => new T.CylinderGeometry(0.5, 0.5, 1, 36),
      1,
    )
    const random = sequence(1822)
    for (const side of [-1, 1]) {
      const x = side * 11.72,
        z = side * 4.29
      oasis(p.water, x, -0.36, z, 3.34, 0.39, 6.16)
      boulder(p.soil, x - side * 0.27, -1.31, z, 4.17, 2.14, 6.65)
      boulder('#a6633b', x - side * 0.39, -1.76, z, 4.53, 1.79, 6.8, 0.14)
      for (let i = 0; i < 42; i++) {
        const a = tau * random(),
          r = random()
        foam(
          '#78c2bd',
          x + r * cos(a) * 1.23,
          -0.159,
          z + 2.41 * r * sin(a),
          0.13 + random() * 0.24,
          0.009,
          0.019,
        )
      }
      for (let n = 0; n < 28; n++) {
        const a = (tau * n) / 28,
          u = x + 1.57 * cos(a),
          v = z + 2.94 * sin(a)
        if (abs(u) < 10.72) continue
        boulder(tint('#bf8350'), u, -0.83, v, 1.55, 1.5 + rnd() * 0.38, 1.61, n, 0.34)
        if (n % 4 === 0) work.grove(u, v, 1.4 + rnd() * 1.61, palm)
        if (n % 8 === 2) {
          stone('#be8453', u, -0.06, v, 0.32, 0.38, 0.34)
          log(wood, u, 0.31, v, 0.089, 0.58, 0.089)
          for (const y of [0.57, 0.87]) copper('#a67d41', u, y, v, 0.29, 0.066, 0.29)
          lights('#ffbe58', u, 0.73, v, 0.199, 0.295, 0.199)
          needle('#8d5534', u, 0.97, v, 0.36, 0.195, 0.36, PI / 4)
        }
        for (let j = 0; j < 14; j++) {
          const bx = u - cos(a) * 0.31 + (random() - 0.5) * 0.62,
            bz = v - sin(a) * 0.31 + (random() - 0.5) * 0.69
          const h = 0.18 + random() * 0.38
          stem(
            needle,
            p.foliage[j % 4],
            V(bx, -0.18, bz),
            V(bx + sin(j) * 0.15, h - 0.17, bz + cos(j) * 0.15),
            0.073,
          )
          if (j % 5 === 0) boulder('#dfa360', bx, -0.17, bz, 0.39, h * 0.65, 0.47, j)
        }
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = i < 3 ? -10.27 + i : 4.46 + i
      const h = 0.83 + rnd() * 3.31
      for (let j = 0; j < 8; j++)
        boulder(
          tint(j % 3 ? p.rock : p.soil),
          x,
          -1.65 + (j * h) / 7,
          -11.62,
          2.81 - 0.133 * j,
          0.84,
          2.33 - 0.11 * j,
          j * 0.34,
        )
    }
  } else if (snow) {
    for (let i = 0; i < 10; i++) {
      const x = i < 5 ? -10.55 + i * 0.75 : 5.46 + i * 0.54,
        h = 2 + rnd() * 3
      boulder(p.rock, x, 0.235, -11.64, h * 0.633, h * 1.54, h * 0.56, 0.31, 0.08)
      boulder('#c8d9e6', x, h * 0.58, -11.55, h * 0.445, h * 0.62, h * 0.39, 0.31, 0.08)
    }
    for (const side of [-1, 1])
      for (let i = -19; i <= 19; i++) {
        const z = i * 0.53
        const lip = 11.21 + 0.17 * sin(i * 1.53) + 0.09 * sin(i * 0.723)
        drift('#dce8f3', lip * side, -0.12, z, 1.07, 0.39 + 0.11 * sin(i * 1.98), 0.88)
        if (i % 4 === 0) continue
        for (let j = -1; j <= 1; j++) {
          const h = 0.15 + (1 + sin(3.41 * i + j)) * 0.29
          needle('#acccdf', (lip + 0.388) * side, -0.12 - h * 0.5, z + 0.123 * j, 0.121, h, 0.127, i, PI)
        }
      }
    for (const dir of [-1, 1]) {
      const z = 12.01 + 0.31 * dir
      copper('#746b61', 0, -0.671, z, 19.84, 0.08, 0.08)
      plank('#734631', 0, -0.923, z, 19.83, 0.19, 0.15)
      plank(wood, dir * 9.78, -0.59, 12.01, 0.13, 0.24, 1.13)
      lights('#ff7223', dir * 9.78, -0.39, 12.01, 0.092, 0.16, 0.141)
    }
    for (let i = -33; i <= 33; i++) plank('#5a4640', i * 0.295, -0.771, 12.01, 0.17, 0.12, 1.041)
    for (const x of [-8.8, 0.34, 8.8]) {
      log(wood, x, -0.04, 12.44, 0.105, 1.63, 0.105)
      copper(iron, x, 0.701, 12.44, 0.25, 0.11, 0.23)
      lights('#ffb946', x, 0.852, 12.44, 0.135, 0.216, 0.146)
      copper(iron, x, 0.988, 12.44, 0.29, 0.067, 0.277)
    }
    for (let x = -9; x <= 9; x += 2) {
      plank(wood, x, -0.98, 11.91, 0.19, 0.29, 1.65)
      plank(wood, x, -1.586, 12.41, 0.172, 1.61, 0.162)
      plank(wood, x, -1.541, 11.98, 0.15, 0.15, 1.53, 0, 0, 0.68)
      plank(wood, x, -2.28, 11.78, 0.23, 0.218, 1.91)
      boulder(p.rock, x, -2.12, 11.33, 1.27, 1.17, 1.44)
      for (const y of [-1.07, -2.17]) copper(iron, x, y, 12.41, 0.201, 0.094, 0.193)
      if (x < 9)
        for (const d of [-1, 1])
          plank('#85583d', x + 1, -1.602, 12.365 + d * 0.056, 2.21, 0.116, 0.083, 0, d * 0.54)
    }
    const wheel = work.shape(pole, matte({ metalness: 0.56, roughness: 0.39 }))
    for (const x of [-6.13, -4.55, 4.44]) {
      for (const d of [-1, 1]) {
        const u = x + d * 0.48
        wheel('#25242a', u, -0.49, 12.01, 0.106, 0.92, 0.106, 0, 0, PI / 2)
        for (const s of [-1, 1]) {
          wheel('#37363b', u, -0.49, 12.01 + s * 0.328, 0.303, 0.14, 0.303, 0, 0, PI / 2)
          wheel('#b79866', u, -0.49, 12.01 + s * 0.421, 0.116, 0.058, 0.116, 0, 0, PI / 2)
        }
      }
      copper(iron, x, -0.421, 12, 1.41, 0.133, 0.73)
      copper(iron, x, -0.36, 12.01, 1.58, 0.083, 0.172)
      for (let i = 0; i < 3; i++) plank(tint('#a4431d'), x, -0.32 + i * 0.13, 12, 1.35, 0.123, 0.82)
      for (let i = 0; i < 11; i++)
        boulder('#262834', x + rnd() - 0.5, 0.037, 12 + 0.4 * rnd() - 0.2, 0.38, 0.33, 0.36, i)
      for (const s of [-1, 1]) copper(iron, x + s * 0.46, -0.183, 12, 0.1, 0.57, 0.87)
    }
  } else {
    for (const [x, z, h] of [
      [-11.51, -7.51, 3.5],
      [-11.33, 6.64, 1.03],
      [10.92, -11.57, 2.67],
      [11.48, -9, 1.32],
    ]) {
      for (let i = 0; i < 7; i++)
        boulder(tint(p.rock), x, -1.66 + i * 0.16 * h, z, 2.43 - 0.071 * i, 1.43, 1.9 - 0.011 * i, i)
      const ground = -1.24 + 0.96 * h
      work.grove(x, z, 1.3 + ground, () => deciduous(x, z, 1.33, ground))
      boulder('#5d7643', x, ground, z, 1.74, 0.43, 1.45)
      for (let i = 0; i < 12; i++) {
        const a = (tau * i) / 12
        const len = 0.43 + 0.42 * sin(a * 3)
        stem(
          needle,
          '#507049',
          V(x + 0.75 * cos(a), ground, z + 0.73 * sin(a)),
          V(x + 0.88 * cos(a), ground - len, z + 0.98 * sin(a)),
          0.15,
        )
      }
    }
    // Mist uses several thin, translucent layers rather than an opaque cloud.
    const veil = work.use(
      paint(128, 128, (c, w) => {
        const gradient = c.createRadialGradient(64, 64, 3, 64, 64, 64)
        gradient.addColorStop(0, '#ffffffd0')
        gradient.addColorStop(0.5, '#ffffff78')
        gradient.addColorStop(1, '#ffffff00')
        c.fillStyle = gradient
        c.fillRect(0, 0, w, w)
      }),
    )
    const mist = work.shape(
      () => new T.PlaneGeometry(),
      matte({
        map: veil,
        emissive: 0x213242,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        opacity: 0.408,
      }),
      false,
    )
    for (const x of outlets) {
      const z = 11.88
      stone('#b8ad9b', x, -0.12, 10.985, 1.75, 0.24, 0.97)
      water('#91d1dd', x, 0.01, 11.02, 1.42, 0.053, 0.99)
      for (const dir of [-1, 1]) {
        const u = x + dir * 0.79
        stone('#989795', u, 0.031, 11.06, 0.145, 0.26, 1.03)
        for (const r of [10.69, 11.42]) {
          stone('#c2c2bb', u, 0.17, r, 0.19, 0.19, 0.19)
          lights('#f6ba55', u, 0.37, r, 0.11, 0.22, 0.11)
          copper(iron, u, 0.47, r, 0.23, 0.06, 0.23)
        }
        for (let i = 0; i < 4; i++)
          boulder(tint(p.rock), u + dir * 0.28, -0.39 - i * 0.45, 11.03 - i * 0.14, 0.84, 1.05, 1.37, i)
      }
      for (let i = 0; i < 34; i++) {
        const t = rnd()
        leaf(
          '#a0e3ed',
          x + (rnd() - 0.5) * (1.5 + t),
          -0.5 - t * 3.3,
          11.85 + rnd() * 0.49,
          0.024,
          0.017 + rnd() * 0.19,
          0.023,
        )
      }
      for (let n = 0; n < 27; n++) {
        const y = -4.25 + rnd() * 0.75
        mist(
          '#eff0ee',
          x + rnd() * 3.82 - 1.91,
          y,
          z + rnd(),
          1.49 + rnd() * 2.39,
          1.1 + rnd() * 1.65,
          1,
          n * 0.53,
          0,
          -rnd() * 1.49,
        )
      }
    }
  }
}

export function terrainFor(theme, style) {
  const group = new T.Group()
  const work = workshop(group)
  const random = sequence(7493)
  if (style === 'tech') future(theme, work, random)
  else countryside(group, theme, work, random)
  work.flush()
  return group
}
