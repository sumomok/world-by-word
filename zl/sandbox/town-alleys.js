import * as T from 'three'

// Shared tints for one district. In the industrial set the two timber
// finishes become the casing and frame of the street equipment.
const districts = {
  river: {
    wood: '#aa6539',
    frame: '#60382a',
    roof: '#37565c',
    stone: '#b3afa0',
    fruit: '#ee603e',
    leaf: '#3d955b',
    bloom: '#ff96af',
    neon: '#57ffed',
  },
  dune: {
    wood: '#c37747',
    frame: '#723528',
    roof: '#067678',
    stone: '#e9b879',
    fruit: '#913651',
    leaf: '#639745',
    bloom: '#ff7642',
    neon: '#ffb345',
  },
  snow: {
    wood: '#a26546',
    frame: '#563535',
    roof: '#b44934',
    stone: '#a5b1bf',
    fruit: '#eb423e',
    leaf: '#1c6754',
    bloom: '#f6fbff',
    neon: '#62e9ff',
  },
  sky: {
    wood: '#c34d37',
    frame: '#792c2b',
    roof: '#267575',
    stone: '#e7d6bb',
    fruit: '#ffa696',
    leaf: '#528656',
    bloom: '#ff9fbc',
    neon: '#dfa9ff',
  },
}
const sides = [-1, 1]
const halfPi = Math.PI / 2
const iron = '#313641',
  brass = '#d99b41',
  straw = '#ffcf5b',
  milk = '#fff3cb'
const water = '#3fcaca',
  light = '#ffdf8a',
  silver = '#d1dae0'

// Instance by profile across the entire board, including the fittings.
// Local dimensions are millimetres, +X down the lane, +Z towards the viewer.
export function alleyModels(theme, style, sites) {
  const group = new T.Group()
  if (!sites.length) return group
  const tech = style === 'tech',
    real = style === 'real'
  const p = districts[theme]
  const kit = {
    theme,
    tech,
    real,
    ...p,
    wood: tech ? '#c9d3dc' : p.wood,
    frame: tech ? '#203247' : p.frame,
    stone: tech ? '#67788c' : p.stone,
  }
  const batches = []
  const origin = new T.Vector3(),
    yaw = new T.Quaternion()
  const position = new T.Vector3(),
    scale = new T.Vector3(),
    rotation = new T.Quaternion()
  const angles = new T.Euler(0, 0, 0, 'YXZ')
  function profile(geometry, lit = false) {
    const instances = []
    batches.push({ geometry, instances, lit })
    return (color, x, y, z, w, h, d, rz = 0, rx = 0, ry = 0) => {
      position.set(x, y, z).multiplyScalar(0.001).applyQuaternion(yaw).add(origin)
      rotation.setFromEuler(angles.set(rx, ry, rz, 'YXZ')).premultiply(yaw)
      scale.set(w * 0.001, h * 0.001, d * 0.001)
      instances.push([new T.Matrix4().compose(position, rotation, scale), color])
    }
  }
  const cylinder = () => new T.CylinderGeometry(0.5, 0.5, 1, real ? 12 : 8)
  Object.assign(kit, {
    box: profile(() => new T.BoxGeometry()),
    post: profile(cylinder),
    gem: profile(() => new T.IcosahedronGeometry(0.5)),
    peak: profile(() => new T.ConeGeometry(0.5, 1, 8)),
    tyre: profile(() => new T.TorusGeometry(0.43, 0.07, 5, 12)),
    strip: profile(() => new T.BoxGeometry(), true),
    lamp: profile(cylinder, true),
  })
  for (const { x, z, type, color, along } of sites) {
    const cross = along === 'corner'
    const wet = theme === 'river' && (x === -4.5 || z === 4.5)
    const level = wet ? 66 : tech ? 43 : 28
    // Stagger neighbouring stalls deterministically. Along a canal, turn
    // the smaller markers to face the bank rather than the next bridge.
    const alternate = (Math.floor(x / 3) + Math.floor(z / 3)) % 2 !== 0
    const turned = along === 'z' || (cross && (wet ? x === -4.5 : alternate))
    const offset = turned !== alternate ? 0.8 : -0.8
    yaw.setFromAxisAngle(T.Object3D.DEFAULT_UP, turned ? halfPi : 0)
    function pad(distance, width) {
      origin.set(distance, 0, 0).applyQuaternion(yaw)
      origin.x += x
      origin.z += z
      origin.y = level * 0.001
      footing(kit, wet, level, width)
    }
    if (cross) {
      pad(0, 322)
      if (type === 'life') lantern(kit, 0, color)
      if (type === 'trade') kiosk(kit, color)
      if (type === 'supply') fountain(kit, color)
      if (type === 'craft') anvil(kit, color)
      continue
    }
    // Leave the entire middle clear. Even the widest existing arched
    // crossing ends at 405 mm. The perpendicular canal starts at 1175 mm.
    pad(offset, 682)
    if (type === 'life') seat(kit, color)
    if (type === 'trade') cart(kit, color)
    if (type === 'supply') pump(kit, color)
    if (type === 'craft') saw(kit, color)
    pad(-offset, 578)
    if (type === 'life') {
      lantern(kit, 115, color)
      plant(kit, -119, color)
    }
    if (type === 'trade') parcels(kit, color)
    if (type === 'supply') grain(kit, color)
    if (type === 'craft') stock(kit, color)
  }
  const tint = new T.Color()
  for (const { geometry, instances, lit } of batches) {
    if (!instances.length) continue
    const form = geometry()
    if (real && !lit) {
      // Darker lower edges suggest the wear on joinery and stone without
      // a texture per prop. The instance tint still controls the finish.
      const vertices = form.attributes.position
      const tones = new T.BufferAttribute(new Float32Array(vertices.count * 3), 3)
      for (let i = 0; i < vertices.count; i++) {
        const v = 0.84 + 0.32 * vertices.getY(i)
        tones.setXYZ(i, v, v, v)
      }
      form.setAttribute('color', tones)
    }
    const material = new T.MeshStandardMaterial({
      flatShading: true,
      vertexColors: real && !lit,
      metalness: tech && !lit ? 0.43 : real ? 0.09 : 0.02,
      roughness: tech ? 0.38 : real ? 0.73 : 0.88,
    })
    if (lit) {
      material.userData.nightGlow = tech ? tint.set(p.neon).getHex() : 0xffab40
      material.emissive.set(tech ? p.neon : light).multiplyScalar(tech ? 0.45 : 0.19)
    }
    const mesh = new T.InstancedMesh(form, material, instances.length)
    instances.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, tint.set(color))
    })
    mesh.castShadow = !lit
    mesh.receiveShadow = !lit
    group.add(mesh)
  }
  return group
}

// Piles reach the bed of the canal or utility trench. Do not bridge two
// plots with a continuous slab: water and cable runs stay visible below.
function footing({ box, post, strip, tech, real, stone, wood, frame, neon }, wet, level, width) {
  if (wet || tech) {
    const bottom = level + (tech ? 168 : 68)
    const center = -(bottom + 24) / 2,
      length = bottom - 24
    for (const s of sides) {
      const x = s * (width / 2 - 63)
      if (tech) box(frame, x, center, 0, 63, length, 146)
      else for (const z of sides) post(frame, x, center, z * 86, 50, length, 50)
    }
    box(frame, 0, -32, 0, width - 11, 32, 279)
  } else if (!real) box(stone, 0, -56, 0, width - 32, 82, 272)
  if (wet && !tech) {
    for (let i = -2; i <= 2; i++) box(wood, (i * width) / 5, -12, 0, width / 5 - 5, 24, 342)
  } else if (real) {
    // Broken stone sections, slightly proud of the gravel path.
    const steps = Math.ceil(width / 253)
    for (let n = 0; n < steps; n++)
      box(
        n % 2 ? '#998875' : stone,
        ((n - (steps - 1) / 2) * width) / steps,
        -18,
        0,
        width / steps - 5,
        36,
        312,
      )
  } else {
    box(stone, 0, -13, 0, width, 26, 319)
    if (tech) for (const s of sides) strip(neon, 0, -12, s * 160, width - 78, 12, 6)
  }
}

function lantern(
  { tech, real, theme, frame, roof, stone, neon, box, post, peak, lamp, gem, strip },
  x,
  color,
) {
  post(stone, x, 35, 0, 172, 70, 172)
  post(frame, x, 203, 0, tech ? 76 : 51, 268, tech ? 76 : 51)
  post(color, x, 102, 0, 88, 55, 88)
  if (tech) {
    for (const s of sides) {
      box(stone, x + s * 82, 380, 0, 35, 242, 88, -s * 0.1)
      strip(neon, x + s * 83, 387, 46, 14, 147, 8, -s * 0.1)
    }
    box(frame, x, 316, 0, 204, 49, 109)
    strip(neon, x, 433, 0, 86, 189, 86)
    box(color, x, 536, 0, 156, 32, 107)
  } else {
    post(brass, x, 340, 0, 179, 29, 179)
    lamp(light, x, 428, 0, 151, 148, 151)
    for (const s of sides) for (const f of sides) box(frame, x + s * 56, 428, f * 56, 17, 153, 17)
    post(roof, x, 507, 0, 229, 25, 229)
    if (theme === 'dune') gem(roof, x, 512, 0, 215, 154, 215)
    else peak(theme === 'snow' ? '#fafcff' : roof, x, 548, 0, 242, 66, 242)
    if (theme === 'sky') {
      post(brass, x, 559, 0, 177, 14, 177)
      peak(roof, x, 585, 0, 177, 43, 177)
    }
    post(brass, x, 580, 0, 38, 61, 38)
    if (real) {
      for (const y of [128, 297]) post(brass, x, y, 0, 91, 18, 91)
      post(frame, x, 406, 0, 162, 12, 162)
      post(brass, x, 491, 0, 188, 14, 188)
    }
  }
}

function plant({ theme, box, post, peak, gem, wood, leaf, bloom, tech }, x, color) {
  post(wood, x, 62, 0, 172, 124, 172)
  post(color, x, 115, 0, 202, 35, 202)
  post('#5d4136', x, 135, 0, 167, 14, 167)
  if (theme === 'snow') {
    post(wood, x, 199, 0, 37, 117, 37)
    for (let i = 0; i < 2; i++) {
      const w = 245 - i * 67
      peak(leaf, x, 257 + i * 91, 0, w, 160, w)
      peak(bloom, x, 290 + i * 91, 0, w * 0.77, 115, w * 0.77)
    }
  } else if (theme === 'dune') {
    post(leaf, x, 233, 0, 76, 195, 76)
    for (const s of sides) {
      box(leaf, x + 44 * s, 205, s * 35, 74, 37, 42)
      post(leaf, x + 67 * s, 232, s * 35, 48, 88, 48)
    }
    gem(bloom, x, 340, 0, 64, 60, 64)
  } else {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      gem(leaf, x + 52 * Math.sin(a), 185, 57 * Math.cos(a), 64, 90, 160, 0, -0.6, a)
    }
    for (let i = -1; i <= 1; i++) {
      const y = theme === 'sky' ? 328 - 71 * Math.abs(i) : 249 + i * 18
      post(leaf, x + i * 56, (y + 141) / 2, i * 28, 13, y - 137, 13)
      gem(i ? bloom : '#ffe2de', x + i * 56, y, i * 28, 88, 86, 88, i)
    }
  }
  if (tech) post('#dceefa', x, 37, 0, 181, 29, 181)
}

function seat(kit, color) {
  const { frame, wood, box, stone, post, strip, tech, real, neon } = kit
  for (const x of [-258, 36]) {
    box(stone, x, 56, 0, 57, 112, 182)
    box(frame, x, 175, -96, 35, 270, 29, 0, -0.14)
    if (real) {
      for (const s of sides) box(frame, x, 171, s * 56, 18, 67, 19)
      box(wood, x, 208, 9, 32, 22, 161)
      post(brass, x, 279, -88, 17, 24, 17, 0, halfPi)
    }
  }
  for (let n = -1; n <= 1; n++) box(wood, -111, 127, n * 68, 424, 32, 58)
  for (let i = 0; i < 2; i++) box(i ? color : wood, -111, 214 + i * 66, -94 - i * 9, 419, 53, 26, 0, -0.14)
  if (tech) strip(neon, -111, 132, 101, 368, 9, 13)
  plant(kit, 207, color)
}

// Water pump and open cistern, with an uninterrupted pour into the pool.
function pump({ tech, real, box, post, strip, lamp, frame, roof, stone, wood, neon }, color) {
  box(stone, 69, 83, 0, 422, 166, 273)
  box(water, 69, 174, 0, 393, 24, 250)
  for (const s of sides) {
    box(wood, 69, 177, s * 131, 452, 45, 29)
    box(wood, 69 + s * 206, 177, 0, 31, 45, 244)
    box(frame, 69 + s * 135, 92, 0, 27, 176, 289)
  }
  for (let i = 0; i < 3; i++) box(milk, 1 + i * 86, 188, 53 * Math.sin(i * 4), 56, 6, 13)
  post(frame, -221, 38, 0, 165, 76, 165)
  post(roof, -221, 253, 0, 121, 365, 121)
  post(color, -221, 240, 0, 129, real ? 67 : 156, 129)
  post(tech ? silver : brass, -221, 386, 0, 144, 62, 144)
  box(frame, -111, 389, 0, 213, 45, 59)
  post(tech ? silver : brass, -12, 360, 0, 67, 72, 67)
  post(water, -12, 254, 0, 27, 148, 27)
  if (tech) {
    lamp(neon, -221, 474, 0, 125, 95, 125)
    post(wood, -221, 537, 0, 163, 54, 163)
    strip(neon, 69, 106, 139, 146, 21, 12)
  } else {
    post(frame, -221, 478, 0, 48, 116, 48)
    box(wood, -116, 487, 0, 339, 35, 40, -0.35)
    post(brass, -220, 518, 0, 56, 64, 56, 0, halfPi)
    lamp(light, -221, 134, 0, 132, 27, 132)
    if (real) {
      for (const s of sides) {
        box(stone, 70, 39, s * 137, 449, 61, 25)
        post(brass, -221, 240 + s * 39, 0, 141, 14, 141)
      }
      box(frame, 16, 438, 0, 91, 46, 53, -0.35)
      post(iron, -220, 518, 0, 25, 79, 25, 0, halfPi)
    }
  }
}

function fountain({ tech, real, stone, roof, post, lamp, peak, gem, neon }, color) {
  post(stone, 0, 34, 0, 264, 68, 264)
  post(roof, 0, 95, 0, 333, 74, 333)
  post(water, 0, 135, 0, 287, 25, 287)
  post(color, 0, 207, 0, 82, 143, 82)
  post(stone, 0, 283, 0, 202, 41, 202)
  post(water, 0, 308, 0, 173, 17, 173)
  for (const s of sides) post(water, s * 105, 223, 0, 25, 171, 34)
  lamp(tech ? neon : light, 0, 328, 0, 93, 33, 93)
  if (real) {
    post(brass, 0, 121, 0, 338, 14, 338)
    post(brass, 0, 278, 0, 214, 17, 214)
    for (const s of sides) post(water, 0, 223, s * 105, 34, 171, 25)
  }
  if (tech) gem(neon, 0, 400, 0, 114, 147, 114)
  else peak(color, 0, 394, 0, 136, 123, 136)
}

function grain({ theme, tech, post, box, peak, lamp, gem, roof, wood, frame, neon, fruit }, color) {
  for (const s of sides) {
    const x = 128 * s,
      h = s < 0 ? 247 : 154
    post(tech ? wood : s > 0 ? '#bf7138' : '#d5944b', x, h / 2, 0, 219, h, 219)
    for (const y of [h * 0.16, h * 0.86]) post(frame, x, y, 0, 229, 26, 229)
    post(color, x, h * 0.54, 0, 224, 48, 224)
    if (tech) {
      lamp(neon, x, h + 14, 0, 177, 37, 177)
      post(roof, x, h + 49, 0, 214, 42, 214)
      box(frame, x, h + 77, 0, 118, 36, 33)
    } else if (theme === 'dune' && s < 0) {
      gem(roof, x, h + 25, 0, 167, 159, 167)
      post(brass, x, h + 96, 0, 81, 42, 81)
    } else {
      peak(s < 0 ? straw : fruit, x, h + 45, 0, 203, 116, 203)
      for (let n = 0; n < 6; n++) {
        const a = (n * Math.PI) / 3
        gem(s < 0 ? '#ffda88' : fruit, x + 57 * Math.cos(a), h + 36, 57 * Math.sin(a), 74, 83, 74, a)
      }
    }
  }
}

function saw({ tech, real, box, post, strip, wood, frame, stone, neon, roof }, color) {
  // Tooth blocks follow a circular plate, clamped below the split guide.
  for (const s of sides) {
    const x = 235 * s
    box(frame, x, 98, 0, 50, 196, 239)
    box(color, x, 69, 0, 64, 62, 254)
    box(wood, 0, 211, s * 81, 623, 58, 127)
  }
  box(roof, 0, 133, 0, 432, 101, 221)
  box(frame, 0, 137, 114, 261, 69, 16)
  for (let i = 0; i < 3; i++) strip(tech ? neon : light, -74 + i * 74, 136, 125, 41, 24, 11)
  const cx = -48,
    cy = 266
  post(tech ? '#70bfd3' : '#aebdca', cx, cy, 0, 339, 24, 339, 0, halfPi)
  for (let n = 0; n <= 10; n++) {
    const a = (n * Math.PI) / 10
    box(silver, cx + 166 * Math.cos(a), cy + 166 * Math.sin(a), 0, 36, 43, 23, a - 0.36)
  }
  post(frame, cx, cy, 0, 91, 48, 91, 0, halfPi)
  post(tech ? color : brass, cx, cy, 0, 55, 73, 55, 0, halfPi)
  if (tech) {
    box(frame, 193, 330, -89, 63, 194, 79)
    box(wood, 48, 434, -28, 362, 43, 156, -0.08)
    strip(neon, 51, 429, 52, 263, 21, 9, -0.08)
  } else {
    box('#e3ab67', 104, 264, 87, 382, 48, 77)
    box(stone, 237, 300, 85, 29, 32, 92)
    if (real) {
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * (i + 1)) / 6
        post(iron, cx + 120 * Math.cos(a), cy + 120 * Math.sin(a), 0, 22, 28, 22, 0, halfPi)
      }
      post(brass, 237, 334, 84, 20, 55, 20)
      box(frame, 237, 362, 84, 91, 17, 17)
    }
  }
}

function stock({ tech, theme, frame, wood, post, strip, box, neon }, color) {
  const bark = theme === 'sky' ? '#467645' : theme === 'dune' ? '#b76535' : '#895338'
  const tube = tech || theme === 'snow'
  for (const s of sides) {
    box(frame, s * 184, 25, 0, 61, 50, 286)
    for (const z of sides) box(wood, s * 184, 110, z * 123, 43, 173, 37)
  }
  for (const [y, z] of [
    [109, -61],
    [109, 61],
    [208, 0],
  ]) {
    post(tube ? '#7c8891' : bark, 0, y, z, 119, 507, 119, halfPi)
    post(tube ? iron : '#ffcf8b', 0, y, z, 85, 512, 85, halfPi)
    for (const s of sides) post(color, s * 142, y, z, 126, 29, 126, halfPi)
  }
  if (tech) strip(neon, 0, 268, 0, 262, 15, 27)
}

function anvil({ tech, roof, stone, frame, box, post, lamp, peak, neon }, color) {
  post(stone, 0, 57, 0, 242, 114, 242)
  lamp(tech ? neon : light, 0, 91, 0, 248, 34, 248)
  box(frame, 0, 134, 0, 212, 48, 162)
  box(iron, 15, 189, 0, 106, 74, 116)
  box(roof, 29, 251, 0, 224, 72, 148)
  box(silver, 27, 294, 0, 250, 22, 156)
  peak(silver, -115, 263, 0, 82, 109, 82, halfPi)
  // Upright mallet, resting head-down on the anvil.
  box(color, 13, 349, 0, 159, 88, 81)
  for (const s of sides) box(iron, 13 + s * 69, 349, 0, 31, 93, 88)
  post(tech ? silver : brass, 13, 483, 0, 39, 189, 39)
  post(frame, 13, 547, 0, 51, 76, 51)
}

// Striped canvas has a ridge, two pitched leaves and a hanging valance.
// The same motif folds down into a small roadside stall at a crossing.
function canopy({ box, post, strip, tech, real, roof, frame, neon, theme }, width, y, color) {
  const count = width < 400 ? 3 : 7
  const band = width / count
  const pitch = tech ? 0.12 : 0.37
  const drop = 90 * Math.tan(pitch)
  for (const s of sides) {
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * band
      const c = i % 2 ? roof : color
      box(c, x, y - drop, s * 86, band - 0.4, 22, 174 / Math.cos(pitch), 0, s * pitch)
      box(c, x, y - 2 * drop - 24, s * 165, band - 1, 51, 17)
      if (!tech) post(c, x, y - 2 * drop - 48, s * 165, band - 2, 16, 45, 0, halfPi)
    }
    if (real) {
      box(brass, 0, y - 2 * drop - 38, s * 174, width - 4, 10, 5)
      box(frame, 0, y - 2 * drop - 24, s * 143, width - 16, 27, 31)
    }
    if (tech) strip(neon, 0, y - 2 * drop - 39, s * 175, width - 18, 16, 10)
  }
  box(frame, 0, y - 6, 0, width + 13, 28, 33)
}

function cart(kit, color) {
  const { tech, real, wood, frame, box, post, tyre, lamp, gem, fruit, neon, leaf } = kit
  box(wood, 0, 169, 0, 531, 103, 240)
  box(frame, 0, 229, 0, 553, 25, 268)
  box(frame, -89, 114, 0, 54, 36, 282)
  box(frame, 216, 60, 0, 35, 120, 142)
  for (const s of sides) {
    const z = 149 * s
    tyre(iron, -89, 114, z, 228, 228, 228)
    if (tech) {
      post(frame, -89, 114, z, 186, 37, 186, 0, halfPi)
      lamp(neon, -89, 114, z, 106, 56, 106, 0, halfPi)
    } else {
      for (let n = 0; n < 4; n++) box(brass, -89, 114, z, 202, 16, 16, (n * Math.PI) / 4)
      post(frame, -89, 114, z, 63, 59, 63, 0, halfPi)
    }
    box(frame, 299, 171, s * 94, 98, 28, 28)
    box(frame, s * 231, 402, 0, 32, 347, 36)
    box(wood, s * 231, 507, 0, 31, 24, 263)
    if (real) {
      box(frame, 0, 130, s * 123, 537, 24, 13)
      box(frame, 0, 206, s * 123, 537, 21, 13)
      box(brass, 117, 168, s * 123, 47, 35, 12)
    }
    for (let j = -2; j <= 2; j++)
      gem(j < 0 ? leaf : j === 0 ? straw : fruit, j * 80, 261, s * 47, 93, 94, 108, j)
  }
  for (const s of sides) {
    post(frame, s * 229, 476, s * 107, 12, 104, 12)
    lamp(tech ? neon : light, s * 229, 387, s * 107, 52, 79, 52)
    post(brass, s * 229, 346, s * 107, 62, 14, 62)
  }
  canopy(kit, 641, 578, color)
}

function kiosk(kit, color) {
  const { tech, roof, wood, frame, post, box, lamp, gem, neon, fruit } = kit
  box(wood, 0, 73, 0, 223, 146, 171)
  box(color, 0, 89, 0, 166, 54, 185)
  box(roof, 0, 157, 0, 264, 28, 213)
  for (const s of sides) {
    post(frame, s * 115, 277, 0, 24, 219, 24)
    gem(fruit, s * 49, 191, 0, 107, 94, 121)
  }
  post(frame, 0, 341, 0, 21, 92, 21)
  lamp(tech ? neon : light, 0, 273, 0, 66, 66, 66)
  canopy(kit, 322, 391, color)
}

function parcels({ tech, theme, wood, roof, frame, fruit, box, post, neon, strip }, color) {
  for (const s of sides) {
    const x = s * 134
    const h = s < 0 ? 187 : 121
    box(wood, x, h / 2, 0, 234, h, 233)
    box(frame, x, h - 23, 0, 248, 24, 245)
    for (const z of sides) box(color, x + 71 * z, h / 2, 0, 29, h + 8, 251)
    if (tech) {
      box(roof, x, h + 28, 0, 144, 55, 159)
      strip(neon, x, h / 2, 119, 68, 27, 11)
    } else {
      // Rolled brocades above the cargo chests.
      for (const f of sides) {
        post(f < 0 ? roof : s < 0 ? fruit : color, x + f * 53, h + 50, 0, 103, 237, 103, 0, halfPi)
        post(milk, x + f * 53, h + 50, 0, 53, 244, 53, 0, halfPi)
      }
      if (theme === 'sky' || theme === 'river')
        post(s > 0 ? frame : color, x, h + 135, 0, 101, 228, 101, 0, halfPi)
    }
  }
}
