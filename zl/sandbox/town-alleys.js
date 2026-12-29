import * as T from 'three'
import { cutBox } from './town-bevel.js'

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
  return buildStreet(theme, style, sites)
}

// The turntable replaces the road footing. Retain the source coordinate
// for precisely the same phase and speed as the corresponding board item.
export function streetSpecimen(theme, style, { site, side }) {
  const group = buildStreet(theme, style, [site], side)
  group.scale.setScalar(side === 'corner' ? 4.25 : side === 'short' ? 4 : 3.76)
  return group
}
// A short-lived, private copy for GLB export. The live board never
// has to leave the current pose to provide rest matrices to an editor.
export function streetAssembly(theme, style, sites, side) {
  const drives = []
  return {
    group: buildStreet(theme, style, sites, side, drives, !!side && style !== 'storybook'),
    drives,
  }
}
function buildStreet(theme, style, sites, side, drives = [], detailed = false) {
  const group = new T.Group()
  if (!sites.length) return group
  const tech = style === 'tech',
    real = style === 'real'
  const p = districts[theme]
  const kit = {
    detailed,
    theme,
    tech,
    real,
    ...p,
    wood: tech ? '#c9d3dc' : p.wood,
    frame: tech ? '#203247' : p.frame,
    stone: tech ? '#67788c' : p.stone,
  }
  // In close-ups each finish will receive its own set of PBR maps.
  // The board instead keeps a single colour buffer per primitive.
  const finishes =
    detailed &&
    new Map([
      [silver, 'metal'],
      [iron, 'metal'],
      [brass, 'metal'],
      ['#aebdca', 'metal'],
      ['#70bfd3', 'metal'],
      [kit.wood, tech ? 'paint' : 'wood'],
      [kit.frame, tech ? 'metal' : 'wood'],
      [kit.roof, tech ? 'metal' : 'tile'],
      [kit.stone, tech ? 'metal' : 'stone'],
      ['#93877c', 'stone'],
      [kit.leaf, 'leaf'],
      [kit.bloom, theme === 'snow' ? 'snow' : 'leaf'],
      [kit.fruit, 'leaf'],
      ['#fafcff', 'snow'],
      ['#895338', 'wood'],
      ['#b76535', 'wood'],
      ['#ffcf8b', 'wood'],
      [water, 'water'],
      ['#bffbff', 'water'],
      ['#7c8891', 'metal'],
      ['#e3ab67', 'wood'],
      ['#d5944b', 'wood'],
      ['#bf7138', 'wood'],
    ])
  const batches = []
  let active, offsetCycles
  // Capture each local hinge once, including the rotation of the street.
  // The rest matrices remain immutable, even across pause and repeated seeks.
  kit.move = (axis, x, y, z, cycles, curve, build) => {
    active = {
      axis: axis && new T.Vector3(0, Number(axis === 'y'), Number(axis === 'z')).applyQuaternion(yaw),
      pivot: new T.Vector3(x, y, z).multiplyScalar(0.001).applyQuaternion(yaw).add(origin),
      cycles: cycles + offsetCycles,
      curve,
      bindings: [],
    }
    drives.push(active)
    build()
    active = null
  }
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
      const finish = detailed && !lit && (kit.finish ?? finishes.get(color) ?? 'paint')
      instances.push([new T.Matrix4().compose(position, rotation, scale), color, active, finish])
    }
  }
  function beveled() {
    const geo = cutBox(0.07)
    geo.userData.chamfer = true
    return geo
  }
  const cylinder = () => new T.CylinderGeometry(0.5, 0.5, 1, detailed ? (real ? 32 : 20) : real ? 12 : 8)
  Object.assign(kit, {
    box: profile(detailed ? beveled : () => new T.BoxGeometry()),
    post: profile(cylinder),
    gem: profile(() => new T.IcosahedronGeometry(0.5, detailed && real ? 2 : 0)),
    peak: profile(() => new T.ConeGeometry(0.5, 1, detailed ? 24 : 8)),
    tyre: profile(() => new T.TorusGeometry(0.43, 0.07, detailed ? 10 : 5, detailed ? 36 : 12)),
    strip: profile(() => new T.BoxGeometry(), true),
    lamp: profile(cylinder, true),
  })
  for (const { x, z, type, color, along } of sites) {
    // All speeds close on the board's 20-second loop. Use coordinates
    // rather than insertion order so importing a plan preserves the timing.
    offsetCycles = Math.abs(Math.round((x * 2 + z * 4) / 3)) % 3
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
      if (side) {
        yaw.identity()
        return
      }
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
    if (side !== 'short') {
      pad(offset, 682)
      if (type === 'life') seat(kit, color)
      if (type === 'trade') cart(kit, color)
      if (type === 'supply') pump(kit, color)
      if (type === 'craft') saw(kit, color)
    }
    if (side === 'long') continue
    pad(-offset, 578)
    if (type === 'life') {
      lantern(kit, 115, color)
      plant(kit, -119, color)
    }
    if (type === 'trade') parcels(kit, color)
    if (type === 'supply') grain(kit, color)
    if (type === 'craft') stock(kit, color)
  }
  const animated = new Set()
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
    if (detailed && !lit) mesh.userData.finishes = instances.map((row) => row[3])
    instances.forEach(([matrix, color, drive], i) => {
      if (drive) {
        animated.add(mesh)
        drive.bindings.push({ mesh, i, matrix })
      }
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, tint.set(color))
    })
    mesh.castShadow = !lit
    mesh.receiveShadow = !lit
    group.add(mesh)
  }
  for (const mesh of animated) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Avoid culling moving tips against a bounding sphere from a previous pose.
    mesh.computeBoundingSphere()
    mesh.boundingSphere.radius += 0.4
  }
  if (drives.length) group.userData.pose = streetMotion(drives, animated)
  return group
}

// Write only the moving fittings into the existing seven or fewer draws.
// No Object3D per part and no geometry, matrix or vector allocations per frame.
function streetMotion(drives, animated) {
  const transform = new T.Matrix4(),
    target = new T.Matrix4()
  const position = new T.Vector3()
  let previous = 0
  return (seconds) => {
    const time = (seconds ?? 0) % 20
    if (previous === time) return
    previous = time
    for (const { axis, pivot, cycles, curve, bindings } of drives) {
      if (time) {
        const v = curve((time * cycles * Math.PI) / 10)
        if (axis) {
          transform.makeRotationAxis(axis, v)
          position.copy(pivot).applyMatrix4(transform).negate().add(pivot)
          transform.setPosition(position)
        } else transform.makeTranslation(0, v * 0.001, 0)
      }
      for (const { mesh, i, matrix } of bindings)
        mesh.setMatrixAt(i, time ? target.multiplyMatrices(transform, matrix) : matrix)
    }
    for (const mesh of animated) mesh.instanceMatrix.needsUpdate = true
  }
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
  { tech, real, theme, frame, roof, stone, neon, box, post, peak, lamp, gem, strip, move, detailed },
  x,
  color,
) {
  post(stone, x, 35, 0, 172, 70, 172)
  post(frame, x, 203, 0, tech ? 76 : 51, 268, tech ? 76 : 51)
  post(color, x, 102, 0, 88, 55, 88)
  // A wind lantern with an asymmetric vane and two small counterweights.
  move(
    'y',
    x,
    328,
    0,
    4,
    (a) => a,
    () => {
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
      if (detailed) {
        if (real) {
          for (let i = 0; i < 16; i++) {
            const a = (i * Math.PI) / 8
            post(i % 2 ? brass : frame, x + 76 * Math.cos(a), 422, 76 * Math.sin(a), 4, 144, 4)
          }
          for (const h of [357, 373, 457, 473]) post(brass, x, h, 0, 159, 5, 159)
          for (const h of [502, 514]) post(brass, x, h, 0, 233, 4, 233)
        } else
          for (const s of sides) {
            for (let j = 0; j < 6; j++) box(frame, x + s * 84, 340 + j * 18, 50, 30, 6, 6, -s * 0.09)
            box(silver, x + s * 68, 526, 0, 10, 18, 112)
          }
      }
      const height = tech ? 580 : 604
      if (tech) post(silver, x, 563, 0, 24, 46, 24)
      box(tech ? silver : brass, x, height, 0, 242, 10, 10)
      box(color, x - 97, height, 0, 64, 43, 12)
      peak(tech ? neon : brass, x + 114, height, 0, 42, 57, 42, -halfPi)
      for (const side of sides) {
        const at = x + side * (tech ? 105 : 100)
        const top = tech ? 435 : 503
        post(frame, at, top - 49, 0, 9, 104, 9)
        lamp(tech ? neon : color, at, top - 106, 0, 22, 33, 22)
      }
    },
  )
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
  for (let i = 0; i < 2; i++)
    box(i ? color : wood, -111, 214 + i * 66, -94 - i * 9, 419, 53, 26, 0, -0.14)
  if (tech) strip(neon, -111, 132, 101, 368, 9, 13)
  plant(kit, 207, color)
}

// Water pump and open cistern, with an uninterrupted pour into the pool.
function pump(
  { move, detailed, tech, real, box, post, strip, lamp, frame, roof, stone, wood, neon },
  color,
) {
  box(stone, 69, 83, 0, 422, 166, 273)
  box(water, 69, 174, 0, 393, 24, 250)
  if (real)
    for (const side of sides) {
      for (let i = -3; i <= 3; i++) {
        box(i % 2 ? stone : '#93877c', 69 + i * 60, 106, side * 137, 57, 97, 5)
        if (Math.abs(i) === 2) box(brass, 69 + i * 60, 200, side * 131, 10, 4, 10)
      }
      post(iron, -221, 315 + side * 19, 0, 129, 10, 129)
    }
  for (const s of sides) {
    box(wood, 69, 177, s * 131, 452, 45, 29)
    box(wood, 69 + s * 206, 177, 0, 31, 45, 244)
    box(frame, 69 + s * 135, 92, 0, 27, 176, 289)
  }
  for (let i = 0; i < 2; i++) box(milk, 114 + i * 86, 188, 53 * Math.cos(i * 4), 56, 6, 13)
  post(frame, -221, 38, 0, 165, 76, 165)
  post(roof, -221, 253, 0, 121, 365, 121)
  post(color, -221, 240, 0, 129, real ? 67 : 156, 129)
  post(tech ? silver : brass, -221, 386, 0, 144, 62, 144)
  box(frame, -111, 389, 0, 213, 45, 59)
  post(tech ? silver : brass, -12, 360, 0, 67, 72, 67)
  post(water, -12, 254, 0, 27, 148, 27)
  move(
    null,
    0,
    0,
    0,
    21,
    (a) => -144 * ((a / (2 * Math.PI)) % 1) ** 2,
    () => {
      post(tech ? neon : '#bffbff', -12, 324, 0, 39, 13, 39)
    },
  )
  move(
    'y',
    -12,
    186,
    0,
    9,
    (a) => a,
    () => {
      for (const s of sides) box('#bffbff', -12 + s * 43, 186, s * 8, 66, 7, 16)
    },
  )
  if (detailed) {
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5
      post(iron, -221 + 72 * Math.cos(a), 78, 72 * Math.sin(a), 10, 7, 10)
    }
    for (const y of [92, 189, 313, 352, 420]) post(tech ? silver : brass, -221, y, 0, 130, 9, 130)
    for (const y of [329, 338, 375]) post(iron, -12, y, 0, 70, 5, 70)
    for (const x of [-143, -68]) {
      box(tech ? neon : brass, x, 390, 0, 8, 51, 65)
      for (const side of sides) post(iron, x, 390, side * 34, 6, 6, 6, 0, halfPi)
    }
    for (const sign of sides)
      for (const x of [-137, 275]) {
        box(tech ? silver : brass, x, 182, sign * 132, 27, 38, 32)
        post(iron, x, 184, sign * 148, 9, 5, 9, 0, halfPi)
      }
  }
  if (tech) {
    lamp(neon, -221, 474, 0, 125, 95, 125)
    post(wood, -221, 537, 0, 163, 54, 163)
    strip(neon, 69, 106, 139, 146, 21, 12)
  } else {
    post(frame, -221, 478, 0, 48, 116, 48)
    move(
      'z',
      -220,
      518,
      0,
      12,
      (a) => 0.31 * (1 - Math.cos(a)),
      () => {
        box(wood, -116, 487, 0, 339, 35, 40, -0.35)
        box(frame, 16, 438, 0, 91, 46, 53, -0.35)
        if (real) post(brass, 39, 428, 0, 27, 66, 27, 0, halfPi)
      },
    )
    post(brass, -220, 518, 0, 56, 64, 56, 0, halfPi)
    lamp(light, -221, 134, 0, 132, 27, 132)
    if (real) {
      for (const s of sides) {
        box(stone, 70, 39, s * 137, 449, 61, 25)
        post(brass, -221, 240 + s * 39, 0, 141, 14, 141)
      }
      post(iron, -220, 518, 0, 25, 79, 25, 0, halfPi)
    }
  }
}

function fountain({ move, detailed, tech, real, stone, roof, post, lamp, peak, gem, neon }, color) {
  post(stone, 0, 34, 0, 264, 68, 264)
  post(roof, 0, 95, 0, 333, 74, 333)
  post(water, 0, 135, 0, 287, 25, 287)
  post(color, 0, 207, 0, 82, 143, 82)
  post(stone, 0, 283, 0, 202, 41, 202)
  post(water, 0, 308, 0, 173, 17, 173)
  for (const s of sides) post(water, s * 105, 223, 0, 25, 171, 34)
  lamp(tech ? neon : light, 0, 328, 0, 93, 33, 93)
  if (detailed) {
    for (const [d, y] of [
      [273, 52],
      [333, 77],
      [111, 164],
      [108, 252],
      [210, 298],
    ])
      post(tech ? silver : brass, 0, y, 0, d, 9, d)
    for (let n = 0; n < 16; n++) {
      const a = (n * Math.PI) / 8
      const x = 162 * Math.cos(a),
        z = 162 * Math.sin(a)
      post(tech ? iron : brass, x, 104, z, 9, 49, 9)
      post(tech ? silver : brass, x, 130, z, 14, 7, 14)
    }
    for (const s of sides) {
      post(tech ? silver : brass, s * 100, 299, 0, 42, 14, 46)
      if (real) post(brass, 0, 299, s * 100, 46, 14, 42)
    }
  }
  if (real) {
    post(brass, 0, 121, 0, 338, 14, 338)
    post(brass, 0, 278, 0, 214, 17, 214)
    for (const s of sides) post(water, 0, 223, s * 105, 34, 171, 25)
  }
  for (const side of sides) {
    move(
      null,
      0,
      0,
      0,
      18 + side,
      (a) => -158 * ((a / (2 * Math.PI)) % 1) ** 2,
      () => {
        post(tech ? neon : '#bffbff', side * 105, 303, 0, 33, 17, 42)
        if (real) post('#bffbff', 0, 303, side * 105, 42, 17, 33)
      },
    )
  }
  if (tech) gem(neon, 0, 400, 0, 114, 147, 114)
  else peak(color, 0, 394, 0, 136, 123, 136)
}

function grain(
  { detailed, theme, tech, post, box, peak, lamp, gem, roof, wood, frame, neon, fruit },
  color,
) {
  for (const s of sides) {
    const x = 128 * s,
      h = s < 0 ? 247 : 154
    post(tech ? wood : s > 0 ? '#bf7138' : '#d5944b', x, h / 2, 0, 219, h, 219)
    for (const y of [h * 0.16, h * 0.86]) post(frame, x, y, 0, 229, 26, 229)
    post(color, x, h * 0.54, 0, 224, 48, 224)
    if (detailed) {
      for (const top of [h * 0.16, h * 0.86]) {
        for (const dy of [-11, 11]) post(tech ? silver : brass, x, top + dy, 0, 231, 3, 231)
        for (let j = 0; j < 12; j++) {
          const a = (j * Math.PI) / 6
          box(tech ? iron : brass, x + 114 * Math.sin(a), top, 114 * Math.cos(a), 7, 9, 5, 0, 0, a)
        }
      }
      for (let j = 0; j < 16; j++) {
        const a = (j * Math.PI) / 8
        box(frame, x + 109 * Math.sin(a), h / 2, 109 * Math.cos(a), 3, h - 1, 2, 0, 0, a)
      }
      post(tech ? silver : brass, x, h - 4, 0, 222, 9, 222)
    }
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

function saw({ move, detailed, tech, real, box, post, strip, wood, frame, stone, neon, roof }, color) {
  // Tooth blocks follow a circular plate, clamped below the split guide.
  for (const s of sides) {
    const x = 235 * s
    for (const f of sides) {
      box(frame, x, 98, 70 * f, 50, 196, 99)
      box(color, x, 69, 74 * f, 64, 62, 106)
    }
    box(wood, 0, 211, s * 81, 623, 58, 127)
  }
  // Split the case beneath the table too so the lower teeth run in a channel.
  for (const s of sides) box(roof, 0, 133, s * 64, 432, 101, 93)
  box(frame, 0, 137, 114, 261, 69, 16)
  for (let i = 0; i < 3; i++) strip(tech ? neon : light, -74 + i * 74, 136, 125, 41, 24, 11)
  const cx = -48,
    cy = 288
  box(frame, cx, 268, -69, 53, 72, 64)
  post(iron, cx, cy, -36, 36, 64, 36, 0, halfPi)
  move(
    'z',
    cx,
    cy,
    0,
    11,
    (a) => -a,
    () => {
      post(tech ? '#70bfd3' : '#aebdca', cx, cy, 0, 339, 24, 339, 0, halfPi)
      for (let n = 0; n < 20; n++) {
        const a = (n * Math.PI) / 10
        box(silver, cx + 166 * Math.cos(a), cy + 166 * Math.sin(a), 0, 36, 43, 23, a - 0.36)
      }
      for (let i = 0; i < (real ? 8 : 4); i++) {
        const a = (i * Math.PI) / (real ? 4 : 2)
        box(
          i === 0 ? color : iron,
          cx + 116 * Math.cos(a),
          cy + 116 * Math.sin(a),
          0,
          20,
          20,
          30,
          a + Math.PI / 4,
        )
      }
      post(frame, cx, cy, 0, 79, 48, 79, 0, halfPi)
      post(tech ? color : brass, cx, cy, 0, 55, 73, 55, 0, halfPi)
      if (detailed) {
        for (const d of [114, 122, 290, 299])
          post(d < 120 ? iron : '#aebdca', cx, cy, 0, d, 25 + (300 - d) * 0.008, d, 0, halfPi)
        for (let n = 0; n < 6; n++) {
          const a = (n * Math.PI) / 3
          post(iron, cx + 32 * Math.cos(a), cy + 32 * Math.sin(a), 24, 8, 7, 8, 0, halfPi)
        }
        post(silver, cx, cy, 37, 32, 8, 32, 0, halfPi)
        box(iron, cx, cy, 41, 23, 4, 4, 0.4)
      }
    },
  )
  if (detailed)
    for (const s of sides) {
      box(tech ? iron : brass, 0, 221, s * 145, 594, 13, 4)
      for (let j = -14; j <= 14; j++)
        box(tech ? neon : iron, j * 20, 221, s * 148, 2, j % 5 === 0 ? 12 : 6, 2)
      for (const x of [-235, 235])
        for (const y of [52, 86]) post(iron, x, y, s * 127, 11, 8, 11, 0, halfPi)
    }
  if (tech) {
    box(frame, 193, 368, -89, 63, 270, 79)
    box(wood, 48, 516, -28, 362, 43, 156, -0.08)
    strip(neon, 51, 511, 52, 263, 21, 9, -0.08)
  } else {
    box('#e3ab67', 104, 264, 87, 382, 48, 77)
    box(stone, 237, 300, 85, 29, 32, 92)
    if (real) {
      for (const side of sides) {
        for (const x of [-275, 275]) box(iron, x, 241, side * 88, 14, 6, 14)
        for (const y of [113, 160]) box(brass, side * 115, y, 123, 11, 11, 7)
      }
      post(brass, 237, 334, 84, 20, 55, 20)
      box(frame, 237, 362, 84, 91, 17, 17)
    }
  }
}

function stock({ detailed, tech, theme, frame, wood, post, strip, box, neon }, color) {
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
    if (detailed) {
      // Alternating end grain and the narrow rolled lip of a pipe.
      for (const sign of sides) {
        const rings = tube ? [122, 95, 86] : [93, 83, 72, 65, 54, 47, 31, 26, 16]
        for (const [i, d] of rings.entries()) {
          const trim = tube ? (i === 2 ? iron : silver) : i % 2 ? '#ffcf8b' : '#b76535'
          post(trim, sign * (256 + i * 0.45), y, z, d, 2.8, d, halfPi)
        }
        for (const end of sides)
          post(tech ? silver : brass, sign * 142 + end * 13, y, z, 128, 4, 128, halfPi)
      }
    }
  }
  if (tech) strip(neon, 0, 268, 0, 262, 15, 27)
}

function anvil({ move, detailed, tech, roof, stone, frame, box, post, lamp, peak, neon }, color) {
  post(stone, 0, 57, 0, 242, 114, 242)
  lamp(tech ? neon : light, 0, 91, 0, 248, 34, 248)
  box(frame, 0, 134, 0, 212, 48, 162)
  box(iron, 15, 189, 0, 106, 74, 116)
  box(roof, 29, 251, 0, 224, 72, 148)
  box(silver, 27, 294, 0, 250, 22, 156)
  peak(silver, -115, 263, 0, 82, 109, 82, halfPi)
  if (detailed) {
    for (const y of [25, 53, 113]) post(tech ? silver : brass, 0, y, 0, 248, 8, 248)
    for (const side of sides) {
      box(iron, 13 + side * 18, 368, -94, 9, 280, 37)
      for (const x of [-56, 109]) post(tech ? silver : brass, x, 250, side * 75, 16, 9, 16, 0, halfPi)
      for (const x of [-85, 85]) post(silver, x, 134, side * 82, 14, 8, 14, 0, halfPi)
    }
  }
  // The guided hammer falls faster than it rises. The shaft stays
  // inside a collar tied to the rear post throughout the stroke.
  box(frame, 13, 289, -94, 40, 490, 33)
  box(tech ? silver : brass, 13, 522, -67, 45, 21, 64)
  for (const side of sides) {
    box(frame, 13, 522, side * 32, 82, 24, 18)
    box(frame, 13 + side * 32, 522, 0, 18, 24, 49)
  }
  move(
    null,
    0,
    0,
    0,
    13,
    (a) => {
      const t = (a / (Math.PI * 2)) % 1
      if (t < 0.15) return 0
      return t < 0.72
        ? 106 * Math.sin(((t - 0.15) / 0.57) * halfPi)
        : 106 * (1 - ((t - 0.72) / 0.28) ** 2)
    },
    () => {
      box(color, 13, 349, 0, 159, 88, 81)
      for (const s of sides) box(iron, 13 + s * 69, 349, 0, 31, 88, 88)
      post(tech ? silver : brass, 13, 456, 0, 39, 142, 39)
      post(iron, 13, 395, 0, 55, 12, 55)
      if (detailed)
        for (const s of sides) {
          box(tech ? silver : brass, 13 + s * 44, 349, 0, 6, 86, 85)
          post(iron, 13, 350, s * 41, 41, 6, 41, 0, halfPi)
          post(tech ? silver : brass, 13, 350, s * 44, 26, 5, 26, 0, halfPi)
        }
    },
  )
}

// Striped canvas has a ridge, two pitched leaves and a hanging valance.
// The same motif folds down into a small roadside stall at a crossing.
function canopy(kit, width, y, color) {
  const { box, post, strip, tech, real, roof, frame, neon, detailed } = kit
  const count = width < 400 ? 3 : 7
  const band = width / count
  const pitch = tech ? 0.12 : 0.37
  const drop = 90 * Math.tan(pitch)
  for (const s of sides) {
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * band
      const c = i % 2 ? roof : color
      if (detailed) kit.finish = real ? 'fabric' : 'paint'
      box(c, x, y - drop, s * 86, band - 0.4, 22, 174 / Math.cos(pitch), 0, s * pitch)
      box(c, x, y - 2 * drop - 24, s * 165, band - 1, 51, 17)
      if (!tech) post(c, x, y - 2 * drop - 48, s * 165, band - 2, 16, 45, 0, halfPi)
      if (detailed) {
        if (i > 0)
          box(
            real ? milk : frame,
            x - band / 2,
            y - drop + 10.5,
            s * 86,
            3,
            3,
            171 / Math.cos(pitch),
            0,
            s * pitch,
          )
        if (real)
          for (let j = -3; j <= 3; j++)
            box(milk, x + (j * band) / 8, y - 2 * drop - 28, s * 174, band / 14, 2, 1.6)
        kit.finish = null
        for (const edge of sides)
          post(
            tech ? silver : brass,
            x + edge * band * 0.39,
            y - 2 * drop - 10,
            s * 174,
            6,
            4,
            6,
            0,
            halfPi,
          )
      }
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
    kit.move(
      'z',
      s * 229,
      507,
      s * 107,
      8 + s,
      (a) => 0.27 * Math.sin(a) + 0.045 * Math.sin(2 * a),
      () => {
        post(frame, s * 229, 465, s * 107, 12, 88, 12)
        lamp(tech ? neon : light, s * 229, 387, s * 107, 52, 79, 52)
        post(brass, s * 229, 346, s * 107, 62, 14, 62)
        post(brass, s * 229, 427, s * 107, 58, 11, 58)
        box(color, s * 229, 325, s * 107, 12, 34, 13)
      },
    )
  }
  if (kit.detailed)
    for (const side of sides) {
      const z = side * 149
      if (real) {
        post(brass, -89, 114, side * 178, 42, 11, 42, 0, halfPi)
        post(iron, -89, 114, side * 181, 16, 6, 16, 0, halfPi)
        for (let j = -3; j <= 3; j++) box(frame, 33 + j * 68, 169, side * 121, 5, 66, 5)
        for (let j = -2; j <= 2; j++) {
          const x = j * 80
          post(wood, x, 297, side * 47, 6, 24, 6, 0.12)
          gem(leaf, x + 10, 303, side * 47, 32, 11, 16, 0.4)
        }
      } else
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4
          box(silver, -89 + 74 * Math.cos(a), 114 + 74 * Math.sin(a), side * 167, 24, 9, 7, a)
        }
      for (const y of [248, 481, 532]) post(tech ? silver : brass, side * 231, y, 0, 52, 12, 52)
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
  kit.move(
    'z',
    0,
    381,
    0,
    9,
    (a) => 0.24 * Math.sin(a),
    () => {
      post(frame, 0, 341, 0, 21, 92, 21)
      lamp(tech ? neon : light, 0, 273, 0, 66, 66, 66)
      post(brass, 0, 303, 0, 71, 11, 71)
    },
  )
  canopy(kit, 322, 391, color)
  // A coin-shaped trade sign suspended from the front valance. Its
  // mounting pin, rim and inlay are visible from above street level.
  const y = tech ? 328 : 283
  post(tech ? silver : brass, 53, y, 164, 18, 35, 18, 0, halfPi)
  kit.move(
    'z',
    53,
    y,
    158,
    6,
    (a) => 0.41 * Math.sin(a),
    () => {
      box(frame, 53, y - 20, 158, 11, 45, 9)
      post(frame, 53, y - 74, 158, 84, 16, 84, 0, halfPi)
      post(tech ? neon : brass, 53, y - 74, 158, 69, 19, 69, 0, halfPi)
      for (const side of sides) box(roof, 53, y - 74, 158 + side * 10, 27, 27, 4, Math.PI / 4)
    },
  )
  if (kit.real) {
    for (const side of sides) {
      box(frame, side * 100, 74, 0, 17, 146, 183)
      for (const x of [-60, 60]) post(brass, x, 89, side * 93, 12, 6, 12, 0, halfPi)
      box(frame, 0, 30, side * 86, 207, 14, 7)
      for (let i = -1; i <= 1; i++) box(wood, i * 36, 88, side * 93, 18, 32, 7, Math.PI / 4)
    }
  }
}

function parcels(kit, color) {
  const { detailed, tech, theme, wood, roof, frame, fruit, box, post, neon, strip } = kit
  for (const s of sides) {
    const x = s * 134
    const h = s < 0 ? 187 : 121
    box(wood, x, h / 2, 0, 234, h, 233)
    box(frame, x, h - 23, 0, 248, 24, 245)
    for (const z of sides) box(color, x + 71 * z, h / 2, 0, 29, h + 8, 251)
    if (detailed)
      for (const sign of sides) {
        box(frame, x, 12, sign * 117, 232, 15, 6)
        box(tech ? silver : brass, x, h - 38, sign * 123, 38, 44, 8)
        box(iron, x, h - 32, sign * 128, 11, 17, 4)
        for (const side of sides) {
          box(tech ? silver : brass, x + 71 * side, h - 28, sign * 127, 25, 15, 4)
          post(iron, x + 71 * side, h - 28, sign * 130, 7, 4, 7, 0, halfPi)
        }
      }
    if (tech) {
      box(roof, x, h + 28, 0, 144, 55, 159)
      strip(neon, x, h / 2, 119, 68, 27, 11)
    } else {
      // Rolled brocades above the cargo chests.
      if (detailed) kit.finish = 'fabric'
      for (const f of sides) {
        post(f < 0 ? roof : s < 0 ? fruit : color, x + f * 53, h + 50, 0, 103, 237, 103, 0, halfPi)
        post(milk, x + f * 53, h + 50, 0, 53, 244, 53, 0, halfPi)
        if (detailed) {
          for (const side of sides) {
            for (const z of [74, 84]) post(straw, x + f * 53, h + 50, z * side, 105, 5, 105, 0, halfPi)
            for (const [i, d] of [80, 75, 67, 63].entries())
              post(i % 2 ? frame : milk, x + f * 53, h + 50, side * (118 + i * 0.45), d, 3, d, 0, halfPi)
          }
        }
      }
      if (theme === 'sky' || theme === 'river')
        post(s > 0 ? frame : color, x, h + 135, 0, 101, 228, 101, 0, halfPi)
      if (detailed) kit.finish = null
    }
  }
}
