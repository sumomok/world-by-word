import * as T from 'three'

const sides = [-1, 1]
const pi = Math.PI
const iron = '#263444',
  brass = '#e3a547',
  milk = '#fff1cd',
  snow = '#f6fcff',
  hair = '#312c3b'
// Lowest vertex of a radius-0.5 unrotated icosahedron.
const gemFoot = 0.5 / Math.sqrt(1 + (2 / (1 + Math.sqrt(5))) ** 2)
const up = new T.Vector3(0, 1, 0)

// Build one batch per profile, even when a whole valley shares a forest.
// The artisans below work in local millimetres. Placement is in world metres.
export function highlands(theme, style, props) {
  const group = new T.Group()
  const tech = style === 'tech',
    real = style === 'real',
    sky = theme === 'sky'
  const k = {
    sky,
    tech,
    real,
    bark: real ? '#614435' : '#814432',
    beam: tech ? '#31415a' : real ? '#633e2c' : sky ? '#983937' : '#743e2b',
    wood: tech ? '#cad8ea' : real ? '#ad7045' : '#d58140',
    accent: tech ? (sky ? '#6753b5' : '#f26826') : sky ? '#c83243' : '#b93626',
    light: tech ? (sky ? '#efbaff' : '#6efbff') : '#ffdf76',
    stone: real ? '#7d7e78' : sky ? '#749494' : '#7789a0',
    leaf: real ? '#466e49' : tech ? '#20766d' : '#579341',
  }
  const batches = []
  let propIndex
  const frame = new T.Matrix4()
  const offset = new T.Vector3(),
    dim = new T.Vector3(),
    rot = new T.Quaternion()
  const euler = new T.Euler()
  function profile(build, finish) {
    const instances = []
    batches.push({ build, finish, instances })
    return (color, x, y, z, w, h, d, rz = 0, rx = 0, ry = 0) => {
      if (rz instanceof T.Quaternion) rot.copy(rz)
      else rot.setFromEuler(euler.set(rx, ry, rz, 'YXZ'))
      const matrix = new T.Matrix4()
        .compose(offset.set(x, y, z), rot, dim.set(w, h, d))
        .premultiply(frame)
      instances.push([matrix, color, propIndex])
    }
  }
  const n = real ? 12 : 8
  k.box = profile(() => new T.BoxGeometry())
  k.gem = profile(() => new T.IcosahedronGeometry(0.5))
  k.ember = profile(() => new T.IcosahedronGeometry(0.5), 'lit')
  k.round = profile(() => new T.IcosahedronGeometry(0.5, 1))
  k.pole = profile(() => new T.CylinderGeometry(0.5, 0.5, 1, n))
  const spindle = profile(() => new T.CylinderGeometry(0.5, 0.5, 1, 5))
  k.peak = profile(() => new T.ConeGeometry(0.5, 1, n))
  k.bell = profile(() => new T.CylinderGeometry(0.29, 0.5, 1, tech ? 6 : n))
  k.lamp = profile(() => new T.CylinderGeometry(0.5, 0.5, 1, 8), 'lit')
  k.hull = profile(skiffShell)
  const stain = profile(() => {
    const surface = new T.CircleGeometry(0.5, 14).rotateX(-pi / 2)
    const rgba = new T.BufferAttribute(new Float32Array(surface.attributes.position.count * 4), 4)
    for (let i = 0; i < rgba.count; i++) rgba.setXYZW(i, 1, 1, 1, i === 0 ? 1 : 0)
    surface.setAttribute('color', rgba)
    return surface
  }, 'shade')
  k.shade = (x, z, w, d) => stain('#221729', x, 3, z, w, 1, d)
  k.rod = (color, x, y, z, a, b, c, width) => {
    const dir = new T.Vector3(a - x, b - y, c - z)
    const length = dir.length()
    const rod = width <= 28 ? spindle : k.pole
    rod(
      color,
      (a + x) / 2,
      (b + y) / 2,
      (c + z) / 2,
      width,
      length,
      width,
      rot.setFromUnitVectors(up, dir.normalize()),
    )
  }
  k.place = (x, y, z, yaw, build) => {
    const parent = frame.clone()
    frame.multiply(new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z))
    build()
    frame.copy(parent)
  }
  const models = sky
    ? { grove: peach, market: teahouse, boat: skiff, reeds: lotus }
    : { grove: pines, market: camp, boat: cart, reeds: thorn }
  for (propIndex = 0; propIndex < props.length; propIndex++) {
    const { kind, x, y = 0, z, yaw = 0, scale = 1 } = props[propIndex]
    frame
      .makeRotationY(yaw)
      .scale(dim.setScalar(scale * 0.001))
      .setPosition(x, y, z)
    const seed = Math.sin(x * 23.5 + z * 41.32) * 43971.53
    models[kind]?.(k, seed - Math.floor(seed))
  }
  for (const { build, finish, instances } of batches) {
    if (!instances.length) continue
    const shadow = finish === 'shade'
    const material = shadow
      ? new T.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        })
      : new T.MeshStandardMaterial({
          flatShading: true,
          roughness: tech ? 0.56 : 0.85,
          metalness: tech ? 0.16 : 0.03,
        })
    if (finish === 'lit') {
      material.userData.nightGlow = tech ? (sky ? 0x9943fa : 0x17aaff) : 0xff8126
      material.emissive.setHex(material.userData.nightGlow).multiplyScalar(0.13)
    }
    const mesh = new T.InstancedMesh(build(), material, instances.length)
    // A vignette may be hidden while building, even next to a second one.
    mesh.userData.propIndices = instances.map(([, , index]) => index)
    const tint = new T.Color()
    instances.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, tint.set(color))
    })
    mesh.castShadow = !shadow
    mesh.receiveShadow = !shadow
    group.add(mesh)
  }
  return group
}

// Boots, belt, scarf and a brim-mounted lamp distinguish the pit crew
// from the two robed players. Hands reach forwards from the coat sleeves.
function person(k, x, y, z, yaw, coat, hat = false) {
  const { sky, tech, box, round, pole, bell, peak, rod, lamp, light } = k
  k.place(x, y, z, yaw, () => {
    const skin = '#efae78'
    for (const s of sides) {
      box(iron, s * 38, 24, 12, 55, 48, 87)
      pole(tech ? iron : '#444059', s * 37, 92, 0, 50, 108, 53)
      rod(coat, s * 66, 231, 0, s * 81, 200, 80, 55)
      round(tech ? iron : skin, s * 77, 200, 93, 48, 47, 52)
    }
    bell(coat, 0, sky ? 155 : 182, 0, sky ? 190 : 168, sky ? 188 : 130, 134)
    pole(coat, 0, 232, 0, 155, 61, 109)
    pole(tech ? iron : sky ? brass : '#492e2b', 0, 185, 0, 155, 24, 123)
    if (tech) lamp(light, 0, 185, 60, 40, 13, 14)
    pole(sky ? milk : k.accent, 0, 268, 0, 138, 29, 124)
    round(skin, 0, 334, 6, 148, 140, 143)
    round(hair, 0, 354, -14, 159, 138, 144)
    for (const s of sides) box(hair, s * 28, 337, 69, 13, 17, 10)
    if (sky && !hat) {
      round(hair, 0, 420, -26, 74, 73, 74)
      rod(brass, -54, 401, -44, 53, 409, -44, 13)
    } else if (sky) {
      peak(tech ? k.wood : '#ebad4f', 0, 415, -4, 278, 115, 278)
      pole(k.beam, 0, 358, -4, 281, 13, 281)
    } else {
      const shell = tech ? milk : hat ? '#ffb425' : '#e8602a'
      pole(shell, 0, 374, 8, 197, 21, 201)
      bell(shell, 0, 408, 0, 169, 58, 168)
      box(iron, 0, 398, 80, 56, 51, 33)
      lamp(light, 0, 398, 101, 36, 14, 36, 0, pi / 2)
    }
  })
}

function rock(k, x, z, w, h, cap = true) {
  const { gem, stone, sky, shade, leaf } = k
  shade(x, z, w * 1.14, w * 0.9)
  gem(stone, x, h * gemFoot, z, w, h, w * 0.78, 0, 0, 0.5)
  if (cap) gem(sky ? leaf : snow, x, h * 0.72, z, w * 0.93, h * 0.46, w * 0.72, 0, 0, 0.5)
}

function pines(k, v) {
  const { bark, real, tech, pole, peak, bell, shade, lamp, light } = k
  function pine(x, z, w, h) {
    shade(x, z, w * 0.92, w * 0.74)
    pole(bark, x, h * 0.25, z, w * 0.137, h * 0.5, w * 0.137)
    for (let i = 0; i < 3; i++) {
      const top = i === 2,
        piece = top ? peak : bell,
        width = w * (1 - i * 0.15)
      const height = h * (top ? 0.368 : 0.267),
        y = h * (0.222 + i * 0.196) + height / 2
      const turn = v + i * 0.48
      piece(
        real ? ['#1f473d', '#2a5b48', '#3c7257'][i] : ['#15515a', '#1c7670', '#459587'][i],
        x,
        y,
        z,
        width,
        height,
        width,
        0,
        0,
        turn,
      )
      piece(snow, x, y + height * 0.185, z, width * 0.954, height * 0.955, width * 0.954, 0, 0, turn)
      if (tech) {
        // Caged lamps shine through the lower edge of each bough.
        for (let j = 0; j < 6; j++) {
          const a = turn + (j * pi) / 3,
            r = width * 0.43
          lamp(
            light,
            x + r * Math.sin(a),
            y - height * 0.498,
            z + r * Math.cos(a),
            width * 0.143,
            48,
            width * 0.143,
          )
        }
      } else {
        // Overlapping snowy lobes break up the triangular outline.
        const count = real ? 10 : 7
        for (let j = 0; j < count; j++) {
          const a = turn + (j * 2 * pi) / count,
            r = width * (0.355 + 0.039 * Math.sin(3 * a))
          const px = x + r * Math.sin(a),
            pz = z + r * Math.cos(a),
            py = y - height * (0.298 + 0.047 * Math.cos(a * 3))
          k.gem(
            real ? '#245744' : '#116760',
            px,
            py,
            pz,
            width * 0.238,
            height * 0.43,
            width * 0.284,
            0,
            0.44,
            a,
          )
          k.gem(
            snow,
            px,
            py + height * 0.127,
            pz,
            width * 0.264,
            height * 0.358,
            width * 0.341,
            0,
            0.39,
            a,
          )
        }
      }
    }
    if (tech) {
      pole(iron, x, 118, z, w * 0.24, 236, w * 0.24)
      lamp(light, x, 182, z, w * 0.26, 19, w * 0.26)
    }
  }
  pine(-323, -201, 973, 1990 + v * 70)
  pine(448, -353, 772, 1380 - v * 240)
  pine(386, 284, 589, 1037 + v * 190)
  rock(k, -241, 497, 591, 389)
  rock(k, -704, 404, 427, 264)
  rock(k, 32, 555, 318, 203)
  thornAt(k, -518, 645)
}
function thornAt(k, x, z) {
  const { rod, bark, gem, accent } = k
  for (const s of sides) {
    rod(bark, x, 7, z, x + s * 134, 369, z + s * 41, 24)
    if (k.real) {
      rod(bark, x + s * 105, 294, z + s * 32, x + s * 195, 346, z - 77, 11)
      gem('#9b4739', x + s * 195, 346, z - 77, 41, 53, 42)
      gem('#9a6c36', x + s * 169, 335, z - 39, 95, 45, 39, 0.42 * s)
    }
    rod(bark, x + s * 68, 193, z + s * 20, x + s * 208, 264, z + 72, 15)
    rod(bark, x + s * 115, 319, z + s * 35, x + s * 68, 468, z + 61, 14)
    for (const [a, b, c] of [
      [68, 468, 61],
      [208, 264, 72],
      [134, 369, s * 41],
    ]) {
      gem(accent, x + s * a, b, z + c, 84, 85, 84)
      gem(snow, x + s * a, b + 23, z + c, 75, 42, 74)
    }
  }
}
function thorn(k, v) {
  rock(k, -103, -49, 667, 291 + v * 93)
  rock(k, 287, 106, 351, 156)
  rock(k, -256, 158, 318, 146)
  thornAt(k, 43, 106)
  for (const side of sides) {
    const x = side * 274
    for (let i = -1; i <= 1; i++)
      k.gem(k.real ? '#ae8a5b' : '#cc8651', x + 41 * i, 135, 208, 51, 253, 59, -0.54 * i, 0.25)
    if (k.tech) {
      k.pole(iron, x, 113, -108, 78, 226, 78)
      k.lamp(k.light, x, 236, -108, 73, 59, 73)
      k.bell(iron, x, 288, -108, 102, 48, 102)
    }
  }
  const { rod, gem } = k
  for (let i = -1; i <= 1; i++) {
    rod('#b98140', -310, 29, 187, -289 + i * 96, 337 + i * 28, 212, 16)
    gem('#e7bf73', -289 + i * 96, 337 + i * 28, 212, 54, 122, 45, -i * 0.35)
  }
}

function lantern(k, x, y, z) {
  const { beam, pole, lamp, light, tech, rod, accent } = k
  if (k.real) {
    for (let i = 0; i < 6; i++) {
      const a = (i * pi) / 3
      rod(
        beam,
        x + 76 * Math.sin(a),
        y - 248,
        z + 76 * Math.cos(a),
        x + 76 * Math.sin(a),
        y - 138,
        z + 76 * Math.cos(a),
        9,
      )
    }
  }
  pole(brass, x, y - 46, z, 13, 92, 13)
  pole(beam, x, y - 102, z, 117, 27, 117)
  lamp(tech ? light : '#ffbb49', x, y - 191, z, 155, 155, 155)
  for (const s of sides) pole(brass, x, y - 193 + s * 55, z, 160, 8, 160)
  pole(beam, x, y - 273, z, 117, 24, 117)
  rod(accent, x, y - 285, z, x + 19, y - 382, z, 23)
}
function peach(k, v) {
  const { bark, rod, gem, round, shade, real, tech, pole, light, lamp } = k
  shade(-164, 0, 1287, 847)
  pole(bark, -327, 57, 1, 224, 114, 224)
  rod(bark, -331, 45, 0, -160, 571, 52, 224)
  rod(bark, -160, 520, 52, -309, 1051, 0, 166)
  for (const s of sides) rod(bark, -307, 198, 0, -352 + s * 268, 58, s * 105, 96)
  for (const [i, [x, y, z, w]] of [
    [-633, 1180, 184, 690],
    [118, 1310, 294, 785],
    [-464, 1457, -242, 848],
    [276, 1520, -293, 660],
    [-127, 1780 + v * 108, 0, 847],
  ].entries()) {
    rod(bark, -246, 850, 12, x, y, z, 78)
    const pink = real
      ? ['#d6839c', '#ebb1b4', '#f2c9c6']
      : tech
        ? ['#c467c8', '#f284cb', '#ffb5db']
        : ['#ec608b', '#ff95ac', '#ffd1c7']
    round(pink[i % 2], x, y, z, w, w * 0.65, w * 0.83)
    for (let j = 0; j < 6; j++) {
      const a = (j * pi) / 3 + v
      gem(
        pink[1 + (j % 2)],
        x + Math.cos(a) * w * 0.34,
        y + w * (j % 2 ? 0.22 : 0.012),
        z + Math.sin(a) * w * 0.3,
        w * 0.424,
        w * 0.32,
        w * 0.414,
      )
    }
  }
  lantern(k, 105, 1151, 281)
  // Bamboo culms rise through the scholar's rock, with paired leaves at the nodes.
  for (let i = 0; i < 3; i++) {
    const x = 514 + i * 149,
      z = -222 + i * 167,
      h = [1361, 1677, 1021][i] + v * 88
    pole('#377650', x, h / 2, z, 42, h, 42)
    for (let j = 1; j <= 5; j++) {
      const y = (h * j) / 5
      pole('#a6b947', x, y, z, 51, 25, 51)
      if (j < 3) continue
      const s = j % 2 === 0 ? -1 : 1
      gem('#6bb43f', x + s * 99, y + 22, z, 247, 76, 91, 0.27 * s, 0, j * 0.13)
      gem('#a3c842', x - s * 41, y + 55, z, 69, 151, 84, 0.64 * s)
      if (real) {
        gem('#47723c', x + s * 94, y + 13, z + 44, 229, 46, 63, -0.34 * s, 0, -s * 0.45)
        gem('#678633', x + s * 64, y - 36, z + 84, 221, 41, 53, -0.41 * s, 0, -s * 0.86)
      }
    }
    if (tech) lamp(light, x, h + 16, z, 39, 48, 39)
  }
  rock(k, 437, 255, 458, 643)
  rock(k, 752, 284, 345, 375)
  if (tech) {
    pole(iron, -321, 103, 0, 316, 206, 316)
    lamp(light, -321, 172, 0, 334, 21, 334)
    for (let i = -1; i <= 1; i++) {
      const x = 657 + i * 106
      gem('#4c86c7', x, 301, 394, 151, 529 - i * 147, 141, -i * 0.18)
      lamp(light, x, 403 - i * 51, 395, 121, 26, 122)
    }
  }
  rock(k, -514, 332, 396, 251)
  for (let j = 0; j < 9; j++)
    gem(
      '#fb9fb2',
      -771 + j * 147,
      gemFoot * 19,
      563 + 148 * Math.sin(j * 5.8 + v * 6 + j * j * 0.8),
      83,
      19,
      52,
      0,
      0,
      j,
    )
}
function lotus(k, v) {
  const { rod, round, gem, lamp, leaf, light, tech, shade } = k
  for (const [x, z, w] of [
    [-259, 44, 431],
    [55, 143, 393],
    [286, -27, 402],
  ]) {
    shade(x, z, w, w * 0.75)
    round(leaf, x, 22, z, w, 44, w * 0.85)
  }
  for (const [x, y, z] of [
    [-153, 237, 72],
    [210, 130 + v * 74, 27],
  ]) {
    rod(leaf, x, 11, z, x, y, z, 23)
    for (let i = 0; i < 7; i++) {
      const a = (2 * pi * i) / 7
      gem(
        i % 2 ? '#ff8bb1' : '#ffd3d9',
        x + 77 * Math.sin(a),
        y + 17,
        z + 77 * Math.cos(a),
        86,
        92,
        187,
        0,
        -0.54,
        a,
      )
    }
    if (k.real) {
      for (let i = 0; i < 5; i++) {
        const a = (2 * pi * i) / 5
        gem('#ee8f9a', x + 48 * Math.sin(a), y + 61, z + 48 * Math.cos(a), 52, 41, 136, 0, -0.95, a)
      }
    }
    k.ember(light, x, y + 51, z, 113, 89, 113)
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 107,
      y = 382 + 88 * Math.sin(v + i * 2.75)
    rod(leaf, x, 5, -183, x + i * 42, y, -203, 16)
    gem('#87bd4a', x, 126, -183, 47, 284, 64, 0.48 * i)
    gem(tech ? '#b583fc' : '#de77ac', x + i * 42, y, -203, 79, 161, 81)
    if (tech) lamp(light, x + i * 42, y + 69, -203, 45, 54, 45)
    gem(leaf, x + i * 21 - 32, y * 0.52, -204, 61, 219, 51, 0.68)
    gem(leaf, x + i * 21 + 38, y * 0.44, -211, 56, 176, 49, -0.82)
  }
}

function camp(k, v) {
  const {
    tech,
    real,
    beam,
    bark,
    wood,
    accent,
    light,
    stone,
    rod,
    shade,
    pole,
    bell,
    peak,
    box,
    gem,
    lamp,
  } = k
  // A notched A-frame and chain support the cauldron above a ring of coals.
  k.place(-207, 0, 218, -0.17, () => {
    shade(0, 0, 997, 741)
    for (const s of sides) {
      for (const t of sides) rod(beam, s * 394, 13, t * 238, s * 384, 802, -t * 36, 56)
      pole(brass, s * 384, 722, 0, 85, 54, 80)
    }
    rod(beam, -514, 739, 0, 514, 739, 0, 65)
    rod(iron, 0, 739, 0, 0, 531, 0, 19)
    for (const s of sides) rod(iron, 0, 548, 0, s * 139, 426, 0, 16)
    bell(iron, 0, 366, 0, 291, 113, 291, pi)
    pole(brass, 0, 429, 0, 314, 23, 314)
    pole('#c44717', 0, 442, 0, 252, 5, 252)
    for (let i = 0; i < 10; i++) {
      const a = (i * pi) / 5
      gem(stone, 248 * Math.cos(a), 67, 248 * Math.sin(a), 173, 145, 171, 0, 0, a)
    }
    for (let i = 0; i < 3; i++) {
      const a = (i * pi) / 3
      pole(tech ? iron : bark, 0, 64 + i * 15, 0, 76, 407, 76, pi / 2, 0, a)
      k.ember(
        tech ? '#52dcef' : '#ff6c1c',
        97 * (i - 1),
        185,
        32,
        159,
        277 - i * 23,
        146,
        (i - 1) * 0.31,
      )
    }
    k.ember(light, 0, 161, 109, 133, 138, 128)
    peak('#ffca49', 0, 195, 145, 103, 171, 93, 0.12)
    if (tech) lamp(light, 0, 421, 0, 316, 9, 316)
  })
  // Cut ends face the track, individual billets are bound to the log stand.
  shade(-419, -484, 1071, 607)
  for (let row = 0; row < 3; row++) {
    for (let j = 0; j < 4 - row; j++) {
      const x = -767 + j * 221 + row * 110,
        y = 110 + row * 192,
        d = 561 + 49 * Math.sin(j * 2 + row + v)
      pole(bark, x, y, -521, 220, d, 220, 0, pi / 2)
      for (const s of sides) pole('#edb875', x, y, -521 + (s * d) / 2, 187, 6, 187, 0, pi / 2)
      if (real) pole('#9f6637', x, y, -516 + d / 2, 72, 7, 72, 0, pi / 2)
      if (row === 2) gem(snow, x, y + 84, -521, 216, 97, d)
    }
  }
  for (const s of sides) {
    const x = -437 + s * 474
    box(tech ? iron : beam, x, 196, -380, 63, 392, 90)
    rod(tech ? light : brass, x, 320, -380, -437 + s * 142, 567, -380, 27)
  }
  // Splitting axe wedged into a chopping stump, freshly split timber below.
  shade(633, 446, 682, 563)
  pole(bark, 644, 148, 451, 354, 296, 354)
  pole('#ffcd86', 644, 295, 451, 319, 15, 319)
  box(iron, 611, 354, 449, 126, 141, 81, 0.31)
  box('#becdd5', 622, 323, 449, 146, 64, 92, 0.31)
  rod(wood, 611, 369, 449, 962, 594, 461, 47)
  rod(accent, 880, 541, 457, 963, 595, 461, 52)
  for (const s of sides) {
    box(wood, 707 + s * 111, 49.5, 712, 112, 99, 319, 0, 0, 1.04)
  }
  shade(383, 175, 284, 185)
  person(k, 383, 0, 175, -1.26, tech ? '#006da2' : '#227c86', true)
  shade(208, -395, 237, 160)
  person(k, 208, 0, -395, -0.35, accent)
  // Tall beacon guides returning crews.
  pole(beam, 729, 589, -435, 69, 1178, 69)
  pole(iron, 729, 67, -435, 176, 134, 176)
  box(wood, 583, 1132, -435, 461, 55, 65)
  rod(beam, 728, 899, -435, 499, 1133, -435, 39)
  lantern(k, 398, 1117, -435)
  if (tech) {
    lamp(light, 729, 1153, -435, 82, 74, 82)
    box(iron, 712, 412, -409, 286, 543, 204)
    box(wood, 712, 446, -319, 246, 386, 78)
    pole(beam, 712, 519, -273, 168, 48, 168, 0, pi / 2)
    lamp(light, 712, 519, -245, 139, 14, 139, 0, pi / 2)
    box(iron, 715, 534, -236, 18, 93, 11, -0.53)
    for (const s of sides) box(accent, 712 + s * 58, 351, -277, 82, 48, 24)
    rod(beam, 625, 232, -367, 411, 101, -419, 26)
  } else gem(snow, 586, 1168, -435, 461, 77, 146)
}

function teahouse(k, v) {
  const { real, tech, shade, pole, bell, box, rod, lamp, peak, accent, wood, beam, light, round } = k
  // The shelter is offset to reveal the game from above.
  shade(-372, -307, 1227, 826)
  pole(beam, -405, 642, -251, 61, 1284, 61)
  pole(brass, -405, 79, -251, 188, 158, 188)
  const silk = tech ? '#5b6be1' : real ? '#af3238' : '#e84943'
  peak(silk, -405, 1234, -251, 1219, 294, 1219)
  pole(tech ? iron : brass, -405, 1087, -251, 1227, 31, 1227)
  bell(brass, -405, 1369, -251, 214, 93, 214)
  round(accent, -405, 1428, -251, 91, 94, 91)
  for (let i = 0; i < 8; i++) {
    const a = (i * pi) / 4
    const x = -405 + 596 * Math.sin(a),
      z = -251 + 596 * Math.cos(a)
    rod(tech ? milk : brass, -405, 1393, -251, x, 1109, z, 18)
    rod(beam, -405, 900, -251, x, 1085, z, 15)
    if (i % 2 === 0) lantern(k, x, 1082, z)
    else if (real) {
      rod(brass, x, 1082, z, x, 981, z, 9)
      bell('#a18350', x, 947, z, 88, 72, 88)
      round(beam, x, 905, z, 23, 26, 23)
    }
  }
  if (tech) {
    lamp(light, -405, 1066, -251, 1218, 13, 1218)
    pole(iron, -405, 1464, -251, 69, 176, 69)
    lamp(light, -405, 1552, -251, 92, 79, 92)
    bell(wood, -405, 1615, -251, 132, 66, 132)
    lamp(light, -107, 171, 214, 702, 18, 702)
    for (const s of sides) {
      box(beam, 665 + s * 253, 401, -467, 57, 272, 59)
      lamp(light, 665 + s * 253, 523, -467, 54, 103, 54)
    }
    box(beam, 665, 556, -467, 495, 44, 56)
  }
  shade(-107, 214, 1062, 832)
  pole(beam, -107, 32, 214, 539, 64, 539)
  bell(wood, -107, 132, 214, 291, 164, 291)
  pole(beam, -107, 205, 214, 853, 49, 853)
  pole(wood, -107, 231, 214, 808, 19, 808)
  box('#eabb74', -107, 253, 214, 513, 25, 513)
  for (let i = -3; i <= 3; i++) {
    box(beam, -107 + i * 76, 266, 214, 6, 2, 461)
    box(beam, -107, 266, 214 + i * 76, 461, 2, 6)
  }
  for (const [i, [x, z]] of [
    [-2, 1],
    [-1, 1],
    [-1, 0],
    [1, -1],
    [0, 1],
    [0, 0],
    [1, 0],
    [2, 1],
    [-2, -1],
    [1, 1],
    [2, -1],
    [-2, 2],
  ].entries())
    round((i + Math.round(v)) % 2 ? milk : iron, -107 + x * 76, 279, 214 + z * 76, 65, 26, 65)
  for (const s of sides) {
    const x = -107 + s * 552
    person(k, x, 0, 214, -s * 1.49, s > 0 ? accent : '#167777', s < 0)
    shade(x, 214, 214, 172)
    bell('#63827a', -107, 268, 214 + s * 332, 125, 59, 125, pi)
    pole(s > 0 ? iron : milk, -107, 296, 214 + s * 332, 98, 12, 98)
  }
  // A separate tea tray keeps the kettle clear of the goban.
  shade(665, -305, 690, 517)
  for (const s of sides) box(beam, 665 + s * 207, 127, -305, 68, 254, 246)
  box(wood, 665, 273, -305, 611, 53, 362)
  round('#228795', 645, 378, -313, 204, 178, 193)
  pole(brass, 645, 456, -313, 137, 21, 137)
  round(beam, 645, 479, -313, 34, 42, 34)
  rod('#228795', 587, 366, -313, 487, 447, -313, 47)
  for (const s of sides) {
    rod(beam, 726, 387 + s * 46, -313, 794, 402, -313, 24)
    bell(milk, 666 + s * 190, 337, -205, 84, 76, 84, pi)
    pole('#be6728', 666 + s * 190, 376, -205, 75, 3, 75)
  }
  rock(k, 730, 511, 459, 380)
}

// Four flanged wheels run down the two rail centres. The hub and flange
// radii stay below the rolling radius, including in the metal version.
function cart(k, v) {
  const { tech, real, pole, rod, box, gem, wood, beam, accent, light, lamp, shade } = k
  for (const x of [-558, 558]) {
    pole(iron, x, 142, 0, 84, 651, 84, 0, pi / 2)
    for (const s of sides) {
      shade(x, s * 240, 263, 117)
      pole(iron, x, 142, s * 240, 284, 91, 284, 0, pi / 2)
      pole('#70819a', x, 142, s * 288, 245, 17, 245, 0, pi / 2)
      pole(beam, x, 142, s * 301, 191, 14, 191, 0, pi / 2)
      pole(tech ? light : brass, x, 142, s * 322, 103, 44, 103, 0, pi / 2)
      if (real)
        for (let i = 0; i < 6; i++) {
          pole(
            '#b9b9b4',
            x + 72 * Math.cos((i * pi) / 3),
            142 + 72 * Math.sin((i * pi) / 3),
            s * 313,
            21,
            15,
            21,
            0,
            pi / 2,
          )
        }
    }
  }
  for (const s of sides) {
    box(iron, 0, 228, s * 136, 1821, 159, 84)
    box('#617584', s * 952, 305, 0, 138, 74, 493)
    pole(iron, s * 1023, 305, 0, 151, 60, 151, pi / 2)
  }
  box(beam, 0, 324, 0, 1844, 76, 695)
  // Splayed ore hopper with corner braces and a steel lip.
  for (const s of sides) {
    for (let row = 0; row < 3; row++) {
      const y = 424 + row * 116
      box(
        row === 1 ? accent : wood,
        167,
        y,
        s * (295 + row * 41),
        1147 + row * 104,
        119,
        52,
        0,
        s * 0.34,
      )
      box(wood, 167 + s * (545 + row * 53), y, 0, 54, 120, 581 + row * 87, -s * 0.43)
    }
    box(iron, 167, 738, s * 406, 1448, 59, 71)
    box(iron, 167 + s * 695, 738, 0, 58, 58, 798)
    for (const t of [-1, 0, 1]) {
      box(beam, 167 + t * 463, 552, s * 368, 58, 402, 53, 0, s * 0.34)
      for (const a of sides)
        pole(brass, 167 + t * 463, 552 + a * 137, s * (396 + a * 48), 35, 19, 35, 0, pi / 2)
    }
    if (tech) lamp(light, 167, 742, s * 444, 19, 1233, 18, pi / 2)
  }
  box('#3c465a', 167, 594, 0, 1147, 184, 617)
  for (let i = -2; i <= 2; i++)
    for (let j = -1; j <= 1; j++) {
      const y = 760 + 75 * Math.cos(i * 1.3 + j * 0.54 + v)
      gem(
        (i + j) % 2 ? '#69788c' : '#405062',
        167 + i * 220,
        y,
        j * 208,
        372,
        317,
        334,
        0.27 * j,
        0,
        i * 0.51,
      )
    }
  for (let i = -1; i <= 1; i++) {
    const x = 95 + 196 * i
    gem(
      tech ? '#4cf7fa' : real ? '#bd7748' : '#ffa62b',
      x,
      915,
      45 + i * 91,
      149,
      295 - i * 63,
      194,
      -i * 0.34,
    )
    const highlight = tech ? k.ember : gem
    highlight(milk, x + 18, 946, 113 + i * 91, 52, 96, 48, -i * 0.34)
  }
  box(iron, -689, 413, 37, 374, 102, 577)
  box(wood, -689, 487, 37, 399, 46, 577)
  person(k, -716, 510, 117, 1.01, tech ? '#7785ff' : '#008796', true)
  for (const s of sides) {
    rod(iron, -850, 354, s * 288, -850, 715, s * 288, 41)
    rod(brass, -850, 715, s * 288, -589, 715, s * 288, 39)
    rod(iron, -589, 354, s * 288, -589, 715, s * 288, 37)
  }
  rod(iron, -850, 715, -296, -850, 715, 296, 40)
  rod(beam, -641, 510, 155, -606, 702, 122, 26)
  pole(accent, -606, 710, 122, 52, 184, 52, 0, pi / 2)
  if (tech) {
    for (const s of sides) {
      box(iron, -696, 438, s * 327, 339, 109, 67)
      lamp(light, -696, 438, s * 363, 27, 259, 21, pi / 2)
    }
    pole(iron, -829, 811, -253, 73, 609, 73)
    lamp(light, -829, 1113, -253, 78, 82, 78)
  }
  pole(iron, 848, 619, 0, 221, 129, 221, pi / 2)
  pole(brass, 915, 619, 0, 209, 49, 209, pi / 2)
  lamp(light, 943, 619, 0, 144, 26, 144, pi / 2)
}

// Stations from stern to prow: distance, half beam, keel and gunwale levels.
// The underside, flared sides and deck are a single closed shell.
const stations = [
  [-1032, 45, 243, 391],
  [-891, 234, 102, 292],
  [-598, 369, 0, 237],
  [438, 389, 0, 237],
  [818, 244, 94, 326],
  [1059, 26, 312, 466],
]
function skiffShell() {
  const vertices = [],
    faces = []
  for (const [x, r, y, top] of stations) {
    const i = vertices.length / 3
    vertices.push(x, y, -r * 0.63, x, y, r * 0.63, x, top, r, x, top, -r)
    if (i === 0) continue
    for (let j = 0; j < 4; j++) {
      const a = i + j,
        b = i + ((j + 1) % 4)
      faces.push(a - 4, a, b, b, b - 4, a - 4)
    }
  }
  const end = vertices.length / 3 - 4
  faces.push(0, 1, 2, 0, 2, 3, end, end + 2, end + 1, end, end + 3, end + 2)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(faces)
  const result = geometry.toNonIndexed()
  result.computeVertexNormals()
  return result
}
function skiff(k) {
  const { tech, real, hull, rod, pole, gem, beam, wood, accent, box, light, lamp } = k
  hull(beam, 0, 0, 0, 1, 1, 1)
  for (let i = 1; i < stations.length; i++) {
    const [x, r, y, h] = stations[i - 1],
      [a, w, b, c] = stations[i]
    for (const s of sides) {
      rod(brass, x, h, r * s, a, c, w * s, 43)
      rod(tech ? light : accent, x, h - 57, (r * 0.91 + 11) * s, a, c - 57, (w * 0.91 + 11) * s, 25)
      if (real) rod(wood, x, h * 0.5 + y * 0.5, r * 0.83 * s, a, c * 0.5 + b * 0.5, w * 0.83 * s, 14)
    }
  }
  for (let i = -3; i <= 3; i++) box(wood, -76, 244, i * 92, 1040, 14, 86)
  // Rolled silk awning on four posts over the aft bench.
  box(beam, -238, 291, 0, 457, 81, 497)
  box(accent, -238, 349, 0, 493, 59, 426)
  for (const s of sides) {
    for (const t of sides) {
      pole(beam, -223 + s * 298, 477, t * 295, 45, 477, 45)
      pole(brass, -223 + s * 298, 588, t * 295, 51, 47, 51)
    }
    rod(wood, -536, 696, s * 295, 87, 696, s * 295, 48)
    rod(beam, -536, 699, s * 295, -536, 794, s * 292, 41)
    rod(beam, 87, 699, s * 295, 87, 794, s * 292, 41)
    if (real) {
      // Rolled bamboo shades and their two retaining straps.
      rod('#be854f', -561, 698, s * 350, 101, 698, s * 350, 89)
      for (const x of [-484, 11]) pole(beam, x, 698, s * 350, 99, 34, 99, pi / 2)
    }
    lantern(k, 112, 775, s * 322)
  }
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.305
    const z = 432 * Math.sin(a),
      y = 474 + 432 * Math.cos(a)
    box(
      i % 2 === 0 ? (tech ? '#8653c1' : '#137978') : tech ? '#80c6ed' : '#49ab9f',
      -223,
      y,
      z,
      821,
      51,
      138,
      0,
      a,
    )
    for (const s of sides) box(brass, -223 + s * 411, y, z, 33, 63, 143, 0, a)
  }
  rod(brass, -667, 935, 0, 221, 935, 0, 43)
  person(k, 421, 251, 0, 0.47, tech ? '#6778d4' : accent, true)
  rod(beam, 409, 261, 57, 766, 829, 46, 26)
  rod(beam, 766, 829, 46, 875, 966, 31, 25)
  rod(brass, 763, 816, 46, 784, 840, 46, 59)
  k.ember(tech ? light : '#ffb336', 882, 958, 31, 151, 147, 119)
  // Mooring bollard, coils of line and rising phoenix prow.
  pole(beam, -782, 330, 0, 84, 151, 84)
  for (let i = 0; i < 3; i++) pole(milk, -782, 307 + 27 * i, 128, 21, 128)
  rod(wood, 1044, 414, 0, 1019, 666, 0, 93)
  gem(brass, 1032, 665, 0, 151, 139, 159)
  for (const s of sides) {
    gem(accent, 931, 537, s * 67, 252, 84, 84, -0.48)
    gem(brass, 924, 621, s * 63, 254, 59, 62, -0.35)
  }
  if (tech) {
    lamp(light, 1024, 748, 0, 98, 54, 98)
    for (const s of sides) {
      const z = s * 376
      pole(iron, -381, 164, z, 162, 534, 162, pi / 2)
      pole(wood, -371, 164, z, 175, 242, 175, pi / 2)
      lamp(light, -642, 164, z, 154, 47, 154, pi / 2)
      k.bell(brass, -99, 164, z, 161, 111, 161, -pi / 2)
      for (const x of [-510, -231]) box(beam, x, 211, s * 325, 51, 56, 131)
    }
  }
}
