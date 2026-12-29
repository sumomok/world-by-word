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

// A soft, distant matte behind the miniature. The upper decks, the rim and
// all foreground vegetation are actual shadow-casting geometry.
export function horizon(theme, style) {
  const industrial = style === 'tech'
  const p = (industrial ? tech : real)[theme]
  const rnd = sequence(874)
  return paint(1536, 1024, (c, w, h) => {
    const base = c.createLinearGradient(0, 0, 0, h)
    base.addColorStop(0, p.sky[0])
    base.addColorStop(0.31, p.sky[1])
    base.addColorStop(1, p.sky[2])
    c.fillStyle = base
    c.fillRect(0, 0, w, h)
    const halo = c.createRadialGradient(w * 0.19, h * 0.21, 8, w * 0.19, h * 0.21, 660)
    halo.addColorStop(0, industrial ? '#ffe6bdc5' : '#fffbdece')
    halo.addColorStop(0.5, '#fff1c026')
    halo.addColorStop(1, '#fff8d900')
    c.fillStyle = halo
    c.fillRect(0, 0, w, h)
    c.save()
    c.filter = industrial ? 'blur(5px)' : 'blur(4px)'
    for (let i = 0; i < 115; i++) {
      const y = rnd() * h * 0.25,
        x = rnd() * w
      c.fillStyle = industrial ? '#ecdcec17' : '#ffffff38'
      c.beginPath()
      c.ellipse(x, y, 12 + rnd() * 174, 1 + rnd() * 10, -0.02, 0, tau)
      c.fill()
    }
    for (let layer = 0; layer < 4; layer++) {
      const height = h * (0.24 + layer * 0.093)
      c.fillStyle = p.sky[2] + (industrial ? '54' : '43')
      c.beginPath()
      c.moveTo(-30, h)
      let elevation = 0
      for (let x = -30; x <= w + 40; x += industrial ? 18 : 6) {
        elevation = elevation * 0.92 + (rnd() - 0.5) * (theme === 'dune' ? 3 : 21)
        const ridge = cos(0.011 * x + layer * 1.9) * 23 + sin(0.022 * x + layer) * 12
        const y = height + elevation + ridge
        if (industrial) {
          const roof = y - rnd() * (layer ? 68 : 135)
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
    mist.addColorStop(0.1, p.sky[1] + '00')
    mist.addColorStop(0.54, p.sky[1] + (industrial ? '36' : '96'))
    mist.addColorStop(0.96, p.sky[2] + 'd9')
    c.fillStyle = mist
    c.fillRect(0, 0, w, h)
    // Small grain prevents colour banding in the gradient.
    const data = c.getImageData(0, 0, w, h)
    for (let i = 0; i < data.data.length; i += 4) {
      const d = (rnd() - 0.5) * 4
      data.data[i] += d
      data.data[i + 1] += d
      data.data[i + 2] += d
    }
    c.putImageData(data, 0, 0)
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
  const clusters = []
  let cluster
  const empty = new T.Matrix4().makeScale(0, 0, 0)
  function grove(x, z, height, create) {
    cluster = { x, z, height, hidden: false, parts: [] }
    clusters.push(cluster)
    create(x, z, height)
    cluster = undefined
  }
  group.userData.sightline = (blocks) => {
    for (const tree of clusters) {
      const hidden = !!blocks?.(tree.x, tree.z, tree.height * 1.35)
      if (tree.hidden === hidden) continue
      tree.hidden = hidden
      for (const [mesh, i, m] of tree.parts) {
        mesh.setMatrixAt(i, hidden ? empty : m)
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }
  group.userData.disposeMaps = () => textures.forEach((t) => t.dispose())
  function use(t, repeats = 1) {
    textures.push(t)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(repeats, repeats)
    t.anisotropy = 4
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
  return { use, shape, flush, grove }
}
const box = () => new T.BoxGeometry()
const pole = () => new T.CylinderGeometry(0.5, 0.5, 1, 14)
const gem = () => new T.DodecahedronGeometry(0.5)
const matte = (options = {}) => new T.MeshStandardMaterial({ roughness: 0.86, ...options })
const basic = () => new T.MeshBasicMaterial({ toneMapped: false })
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

function waterSurface(work, rnd, techStyle) {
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
    4,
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
    4,
  )
  return work.shape(
    box,
    matte({
      map: waves,
      bumpMap: map,
      bumpScale: 0.21,
      metalness: techStyle ? 0.36 : 0.15,
      roughness: 0.22,
      emissive: techStyle ? '#0b3140' : '#061819',
      emissiveIntensity: techStyle ? 0.38 : 0.21,
    }),
    false,
  )
}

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
  const beam = work.shape(() => new T.TorusGeometry(0.5, 0.009, 6, 56), basic(), false)
  const crystal = work.shape(
    () => new T.OctahedronGeometry(0.5),
    matte({ metalness: 0.31, roughness: 0.12, flatShading: true }),
  )
  const water = theme === 'river' ? waterSurface(work, rnd, true) : null
  const map = work.use(panelMap(rnd))
  const top = work.shape(
    plate,
    matte({ map, metalness: 0.39, roughness: 0.52, bumpMap: map, bumpScale: 0.014 }),
  )
  const dark = '#182534',
    core = '#2c394a',
    steel = '#768390',
    ivory = '#dee1de'
  const { accent, secondary } = p
  const lampTexture = work.use(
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
          light(hue, r, 0.008, s, 0.159, 0.017, 0.029, (-sx * sz * PI) / 4)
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
        water(p.water, u, -0.099, v, 22.2, 0.1, 0.49, yaw)
        light(accent, u, -0.04, v, 22.2, 0.01, 0.024, yaw)
        for (let j = -9; j <= 9; j += 3) {
          const [a, b] = at(j)
          metal(steel, a, 0.016, b, 0.68, 0.056, 0.75, yaw)
          for (const d of [-1, 1]) {
            const [c, f] = at(j + d * 0.28)
            light(accent, c, 0.052, f, 0.027, 0.022, 0.72, yaw)
          }
        }
      } else {
        metal(steel, u, -0.112, v, 21, 0.083, 0.062, yaw)
        for (let j = -9; j <= 9; j += 3) {
          const [a, b] = at(j)
          light(accent, a, -0.064, b, 0.72, 0.015, 0.037, yaw)
        }
      }
    }
  }

  for (let side = 0; side < 4; side++) {
    const a = (side * PI) / 2
    const at = (x, z = 10.82) => [x * cos(a) + z * sin(a), z * cos(a) - x * sin(a)]
    const stamp = (add, color, t, y, r, l, h, w) => {
      const [x, z] = at(t, r)
      add(color, x, y, z, l, h, w, a)
    }
    // A service bay per plot, with inlaid luminous rails, conduit runs,
    // side vents, alignment tabs and alternating maintenance access panels.
    stamp(metal, dark, 0, -0.25, 10.81, 21.28, 0.4, 0.61)
    stamp(light, accent, 0, -0.157, 11.127, 21.1, 0.042, 0.02)
    stamp(metal, p.shell, 0, -0.03, 10.83, 21.12, 0.09, 0.56)
    stamp(metal, steel, 0, -1.79, 10.88, 21.32, 0.07, 0.091)
    for (let i = -9; i <= 9; i += 3) {
      stamp(metal, core, i, -1.08, 10.731, 2.86, 1.27, 0.21)
      stamp(armor, p.shell, i, -0.89, 10.943, 2.35, 0.81, 0.32)
      stamp(metal, dark, i, -0.93, 11.118, 1.91, 0.47, 0.052)
      stamp(metal, p.shell, i, -1.53, 10.9, 2.76, 0.29, 0.22)
      for (let n = -4; n <= 4; n++)
        stamp(metal, n === 0 ? steel : core, i + n * 0.18, -0.93, 11.146, 0.097, 0.37, 0.044)
      for (const dir of [-1, 1]) {
        stamp(armor, steel, i + dir * 1.34, -1.11, 10.899, 0.193, 1.13, 0.36)
        stamp(light, secondary, i + dir * 1.34, -0.988, 11.09, 0.054, 0.34, 0.027)
        stamp(metal, core, i + dir * 0.93, 0.067, 10.82, 0.44, 0.135, 0.32)
        stamp(light, accent, i + dir * 0.93, 0.138, 10.82, 0.24, 0.024, 0.08)
      }
      stamp(light, i % 2 ? accent : secondary, i, -1.45, 11.034, 1.19, 0.031, 0.022)
      const [x, z] = at(i, 11.178)
      spill(accent, x, -0.17, z, 5, 0.8, 1, a)
      if (theme === 'sky') {
        pipe(steel, x, -1.48, z, 0.96, 1.72, 0.96)
        pipe(core, x, -2.22, z, 1.12, 0.25, 1.12)
        disc(accent, x, -2.31, z, 1.15, 0.073, 1.15)
        crystal(p.accent, x, -2.95, z, 0.44, 1.04, 0.44)
      }
    }
    const [x, z] = at(10.68, 10.68)
    const high = side === 0 ? 0.55 : side === 2 ? 1.47 : 1.05
    for (const [y, d, h, color] of [
      [-1.13, 1.14, 1.75, core],
      [-1.61, 1.22, 0.24, steel],
      [-0.49, 1.32, 0.43, p.shell],
      [-0.24, 1.24, 0.067, accent],
      [-0.087, 1.12, 0.23, dark],
    ]) {
      const add = color === accent ? disc : pipe
      add(color, x, y, z, d, h, d)
    }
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
        light('#8cd4e3', t, -2.008, s * (11.26 + rnd() * 0.92), 0.11 + 0.26 * rnd(), 0.005, 0.01)
      }
    }
    for (const x of [-7.5, 5.5, 8.1]) {
      const z = 11.74
      for (const offset of [-1, 1]) {
        metal(core, x, -1.98, z + offset * 0.29, 2.34, 0.32, 0.21)
        light(accent, x, -1.87, z + offset * 0.4, 2.12, 0.071, 0.035)
      }
      armor(ivory, x, -1.75, z, 1.88, 0.29, 0.72)
      metal(dark, x - 0.17, -1.49, z, 1.06, 0.25, 0.58)
      armor(steel, x - 0.19, -1.34, z, 1.22, 0.08, 0.61)
      light(secondary, x + 0.92, -1.66, z, 0.08, 0.054, 0.5)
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
        pipe(dark, x, -0.44, z, 0.28, 1.32, 0.28)
        const tilt = d === 1 ? 0.32 : 0.75
        armor(steel, x, 0.26, z, 2.6, 0.08, 1.32, 0, 0, tilt)
        for (let u = -3; u <= 3; u++)
          for (let v = -1; v <= 1; v++) {
            metal(
              (u + v) % 2 ? '#2b4878' : '#23345d',
              x + u * 0.36,
              0.311 - v * 0.407 * sin(tilt),
              z + v * 0.407 * cos(tilt),
              0.335,
              0.031,
              0.394,
              0,
              0,
              tilt,
            )
          }
        light(secondary, x, 0.311 + 0.62 * sin(tilt), z - 0.62 * cos(tilt), 2.4, 0.042, 0.029)
      }
    for (const z of [-8, 5]) {
      const x = -11.42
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
    }
    for (let x = -9; x <= 9; x += 3) metal(core, x, -1.13, 11.42, 0.36, 0.2, 1.95)
    for (const x of [-6.4, -3.46, -0.52]) {
      const z = 11.73
      armor('#a83e22', x, -0.53, z, 2.8, 0.61, 1.08)
      metal(dark, x, -0.14, z, 2.42, 0.29, 0.95)
      armor(ivory, x, 0.063, z, 2.47, 0.155, 1.08)
      for (let n = -3; n <= 3; n++) light(accent, x + n * 0.31, -0.138, z + 0.481, 0.218, 0.143, 0.024)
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
          [0.01, -5.21],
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
          [0.01, -2.71],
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
      const variation = min(1, j * 0.25)
      const stable = i % n === 0
      const width = theme === 'river' ? 10.5 + (r - 10.5) * 0.56 : r
      const variationX = theme === 'river' ? 0.38 : 1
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
        indices.push(a - 1, a, b, b, b - 1, a - 1)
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
  const lights = work.shape(box, basic(), false)
  const water = river || sky ? waterSurface(work, rnd, false) : null
  const foam = work.shape(box, matte({ roughness: 0.24 }), false)
  const wood = '#845537',
    iron = '#4a4743',
    cream = '#faf2e1',
    wheat = '#d3a04b'
  function deciduous(x, z, h) {
    const root = V(x, -0.36, z),
      fork = V(x + 0.25 * (rnd() - 0.5), h * 0.58, z)
    stem(log, wood, root, fork, 0.093 * h)
    for (let n = 0; n < 6; n++) {
      const a = n * 2.4,
        r = n === 5 ? 0.03 : 0.24 + rnd() * 0.11
      const crown = V(x + cos(a) * r * h, h * (n === 5 ? 1.1 : 0.69 + 0.35 * rnd()), z + sin(a) * r * h)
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
      const [x, z] = at(j / 2, river ? 10.92 + (rnd() - 0.5) * 0.4 : 11.29 + (rnd() - 0.5) * 0.7)
      const w = (0.37 + rnd() * 1.2) * (river ? 0.68 : 1)
      boulder(tint(p.rock), x, -0.83 - rnd() * 0.91, z, w, w * (1 + rnd()), w, j * 0.718, rnd() * 0.71)
      const [u, v] = at(j / 2, 10.58 + rnd() * (river ? 0.22 : 0.45))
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
            u + rnd() * 0.4,
            0.019,
            v + rnd() * 0.42,
            0.08,
            rnd() * 0.43,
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
    water(p.water, 0, -2.23, 0, 25.1, 0.65, 25.1)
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
      segment(water, p.water, 0, 0, 0.001, 22.96, 0.018, 0.57)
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
        segment(water, '#a3d9d1', s * 11.37, 0, -0.93, 0.27, 1.89, 0.58)
        for (let k = 0; k < 17; k++)
          segment(leaf, cream, s * (11.53 + 0.28 * rnd()), rnd() - 0.5, -1.93, 0.3, rnd() * 0.32, 0.27)
      }
    }
    // Quays and a covered ferry on the main channel.
    for (const t of [-8.4, 2.7, 7.4]) {
      for (let n = -5; n <= 5; n++) plank(tint(wood), t + n * 0.205, -1.641, 11.64, 0.19, 0.076, 1.11)
      for (const dx of [-1, 1]) {
        log(wood, t + dx, -1.775, 12.06, 0.108, 0.8, 0.108)
        log(wood, t + dx, -1.226, 11.42, 0.113, 1.31, 0.113)
        lights('#ffc470', t + dx, -0.538, 11.42, 0.185, 0.221, 0.191)
      }
    }
    const x = -3.4,
      z = 12
    leaf('#462f20', x, -1.848, z, 3.34, 0.611, 0.9)
    plank(wood, x, -1.681, z, 2.42, 0.044, 0.66)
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
    const oasis = work.shape(
      () => new T.CylinderGeometry(0.5, 0.5, 1, 25),
      matte({ roughness: 0.19, metalness: 0.19 }),
    )
    for (const side of [-1, 1]) {
      const x = side * 11.72,
        z = side * 4.29
      oasis(p.water, x, -0.37, z, 3.38, 0.5, 6.28)
      for (let n = 0; n < 28; n++) {
        const a = (tau * n) / 28,
          u = x + 1.57 * cos(a),
          v = z + 2.94 * sin(a)
        if (abs(u) < 10.72) continue
        boulder(tint('#bf8350'), u, -0.83, v, 1.55, 1.5 + rnd() * 0.38, 1.61, n, 0.34)
        if (n % 4 === 0) work.grove(u, v, 1.4 + rnd() * 1.61, palm)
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
    for (const dir of [-1, 1]) copper(iron, 0, -0.671, 12.01 + 0.31 * dir, 19.84, 0.08, 0.08)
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
    }
    for (const x of [-6.13, -4.55, 4.44]) {
      copper(iron, x, -0.449, 12, 1.41, 0.193, 0.74)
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
      deciduous(x, z, h * 0.44)
      stem(log, wood, V(x, -0.38, z), V(x, h - 0.9, z), 0.24)
      leaf('#e2a59d', x, h - 0.53, z, 1.83, 0.82, 1.64)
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
      new T.MeshBasicMaterial({
        map: veil,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        opacity: 0.43,
      }),
      false,
    )
    for (const x of [-6.1, 2.76, 7.5]) {
      const z = 11.38
      stone('#b8ad9b', x + 0.63, -0.171, 11.08, 1.73, 0.21, 0.99)
      water('#91d1dd', x + 0.63, -0.035, 11.06, 1.42, 0.044, 1.06)
      for (const dir of [-1, 1]) stone('#989795', x + 0.63 + dir * 0.8, -0.019, 11.06, 0.146, 0.26, 1.03)
      for (let i = 0; i < 18; i++) {
        const w = 0.093 + rnd() * 0.077,
          length = 3 + rnd() * 1.15
        water(
          i % 2 ? '#83dadd' : '#95e4e9',
          x + i * 0.077,
          -length * 0.5 - 0.034,
          z + 0.198 * rnd(),
          w,
          length,
          w,
        )
      }
      for (let n = 0; n < 27; n++) {
        const y = -4.25 + rnd() * 0.75
        mist(
          '#fff9eb',
          x + rnd() * 3.82 - 1.2,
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
