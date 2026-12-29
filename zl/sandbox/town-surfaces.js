import * as T from 'three'

// Reusable, offline PBR swatches. A metre of wall and a centimetre of trim
// have the same texel scale. All maps can be serialized by GLTFExporter.
const tau = 2 * Math.PI
const fract = (n) => n - Math.floor(n)
const sat = (n) => Math.min(1, Math.max(0, n))
const mix = (a, b, f) => a + (b - a) * f
const fade = (x) => x * x * (3 - 2 * x)
function hash(x, y) {
  let n = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
function noise(u, v, w, h = w) {
  const a = fract(u) * w,
    b = fract(v) * h,
    i = Math.floor(a),
    j = Math.floor(b)
  const x = (i + 1) % w,
    y = (j + 1) % h
  const s = fade(a - i)
  return mix(mix(hash(i, j), hash(x, j), s), mix(hash(i, y), hash(x, y), s), fade(b - j))
}
// roughness, metallic, metres per tile, bump intensity
const surfaces = {
  wood: [0.78, 0, 0.89, 0.38],
  stone: [0.91, 0, 1.32, 0.5],
  plaster: [0.88, 0, 0.94, 0.26],
  tile: [0.42, 0.04, 0.81, 0.17],
  metal: [0.37, 0.76, 0.64, 0.16],
  glass: [0.16, 0.4, 1.6, 0],
  window: [0.19, 0.28, 1.6, 0],
  glow: [0.32, 0.05, 1, 0],
  fabric: [0.94, 0, 0.37, 0.18],
  leaf: [0.69, 0, 0.55, 0.16],
  water: [0.18, 0.32, 1.28, 0.32],
  snow: [0.85, 0, 0.8, 0.24],
  ceramic: [0.33, 0.02, 0.82, 0.09],
  rubber: [0.79, 0.01, 0.52, 0.12],
  paint: [0.41, 0.16, 0.73, 0.11],
}
const cache = new Map()
function texture(array, n, srgb = false) {
  const tex = new T.DataTexture(array, n, n, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}
function swatch(kind) {
  if (cache.has(kind)) return cache.get(kind)
  const n = kind === 'wood' || kind === 'stone' ? 512 : 256
  const field = new Float32Array(n * n)
  const rgb = new Uint8Array(n * n * 4),
    normals = new Uint8Array(n * n * 4),
    orm = new Uint8Array(n * n * 4)
  const [, , , amount] = surfaces[kind]
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const u = x / n,
        v = y / n
      const wide = noise(u, v, 5),
        middle = noise(u, v, 19),
        fleck = noise(u, v, 88)
      const grain = hash(x + 730, y + 551)
      let height = 0.36 * middle + 0.29 * fleck + 0.35 * grain
      let shade = 0.042 * (1 - wide) + 0.095 * (1 - height)
      let warmth = 0
      if (kind === 'wood') {
        // Bent earlywood and latewood bands with fine, elongated pore detail.
        const line = v + 0.036 * noise(u, v, 3, 5) + 0.005 * noise(u, v, 6, 19) + 0.0018 * grain
        const growth = 0.5 + 0.5 * Math.cos(line * tau * 30 + 0.75 * Math.sin(line * tau * 4))
        const pore = noise(u, line, 13, 151)
        const stripe = noise(u, line, 4, 59)
        height = 0.47 * stripe + 0.23 * growth + 0.3 * pore
        shade = 0.33 * (1 - height) + 0.14 * (1 - pore) + 0.08 * grain
        warmth = 0.18 * (1 - stripe)
      } else if (kind === 'stone') {
        const vein = noise(u + 0.025 * middle, v + 0.09 * wide, 7, 12)
        const fissure = Math.max(0, 1 - Math.abs(vein - 0.52) * 24)
        const pits = Math.max(0, 0.33 - fleck) * 2
        height = 0.55 * height + 0.2 * middle + 0.25 * wide - 0.32 * fissure - 0.65 * pits
        shade = 0.31 * (1 - height) + 0.07 * grain + 0.1 * fissure
        warmth = 0.04 * (middle - 0.5)
      } else if (kind === 'metal') {
        const brush = noise(u, v, 6, 124)
        height = 0.55 * brush + 0.25 * grain + 0.2 * wide
        shade = 0.18 * (1 - height) + 0.045 * middle
      } else if (kind === 'water') {
        const wave = Math.sin(tau * (11 * v + noise(u, v, 4, 7)))
        height = 0.42 * wave + 0.26 * noise(u, v, 19, 47) + 0.32 * middle
        shade = 0.06 * (1 - height)
      } else if (kind === 'fabric') {
        height = 0.44 * Math.cos(tau * 51 * u) * Math.cos(tau * 49 * v) + 0.2 * grain + 0.3 * wide
        shade = 0.14 * (1 - height)
      } else if (kind === 'tile' || kind === 'ceramic') {
        height = 0.3 * grain + 0.7 * middle
        shade = 0.15 * (1 - wide) + 0.09 * (1 - height)
      } else if (kind === 'paint' || kind === 'snow' || kind === 'rubber') {
        shade *= 0.58
      }
      field[i] = height
      const p = i * 4
      rgb[p] = 255 * sat(1 - shade * 0.47)
      rgb[p + 1] = 255 * sat(1 - shade * 0.48 - warmth * 0.18)
      rgb[p + 2] = 255 * sat(1 - shade * 0.49 - warmth * 0.42)
      rgb[p + 3] = 255
      orm[p] = 255
      orm[p + 1] = 255 * sat(0.83 + 0.14 * middle + 0.13 * (1 - height))
      orm[p + 2] = 255 * sat(0.96 + 0.08 * wide)
      orm[p + 3] = 255
    }
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const a = (field[y * n + ((x + n - 1) % n)] - field[y * n + ((x + 1) % n)]) * amount * 2
      const b = (field[((y + n - 1) % n) * n + x] - field[((y + 1) % n) * n + x]) * amount * 2
      const s = 127 / Math.sqrt(1 + a * a + b * b)
      normals[4 * i] = Math.round(128 + a * s)
      normals[4 * i + 1] = Math.round(128 + b * s)
      normals[4 * i + 2] = Math.round(128 + s)
      normals[4 * i + 3] = 255
    }
  const packed = texture(orm, n)
  const maps = {
    map: texture(rgb, n, true),
    normalMap: texture(normals, n),
    roughnessMap: packed,
    metalnessMap: packed,
  }
  cache.set(kind, maps)
  return maps
}
export function surface(kind, style = 'real') {
  const [roughness, metalness, , bump] = surfaces[kind]
  return new T.MeshStandardMaterial({
    name: style + ' / ' + kind,
    vertexColors: true,
    roughness,
    metalness,
    ...(bump ? swatch(kind) : {}),
  })
}

// Box projection on *faces*, not vertices, avoids a seam halfway across a
// bevel. Rotate coordinates along vertical posts so the grain follows them.
export function mapSurface(geometry, kind) {
  const positions = geometry.attributes.position.array
  const uv = new Float32Array((positions.length / 3) * 2)
  const scale = 1 / surfaces[kind][2]
  const normals = geometry.attributes.normal.array
  // glTF readers can disagree on the sign of a derivative-generated bitangent.
  // Project the V axis onto the tangent plane explicitly. V x N points along U
  // with the appropriate handedness, including on the mirrored box faces.
  const tangents = surfaces[kind][3] ? new Float32Array((positions.length / 3) * 4) : null
  const tangent = new T.Vector3(),
    normal = new T.Vector3()
  const axes = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)]
  for (let p = 0, t = 0; p < positions.length; p += 9) {
    const dx = positions[p + 3] - positions[p],
      dy = positions[p + 4] - positions[p + 1],
      dz = positions[p + 5] - positions[p + 2]
    const ex = positions[p + 6] - positions[p],
      ey = positions[p + 7] - positions[p + 1],
      ez = positions[p + 8] - positions[p + 2]
    const nx = Math.abs(dy * ez - dz * ey),
      ny = Math.abs(dz * ex - dx * ez),
      nz = Math.abs(dx * ey - dy * ex)
    const axis = nx >= ny && nx >= nz ? 2 : 0
    const vertical = ny > nx && ny >= nz ? 2 : 1
    const upright =
      kind === 'wood' &&
      Math.max(Math.abs(dy), Math.abs(ey), Math.abs(dy - ey)) >
        Math.max(
          Math.abs(dx),
          Math.abs(ex),
          Math.abs(ez),
          Math.abs(dz),
          Math.abs(dx - ex),
          Math.abs(dz - ez),
        )
    const u = upright ? vertical : axis,
      v = upright ? axis : vertical
    for (let j = p; j < p + 9; j += 3) {
      uv[t++] = positions[j + u] * scale
      uv[t++] = positions[j + v] * scale
      if (tangents) {
        normal.fromArray(normals, j)
        tangent.crossVectors(axes[v], normal)
        if (tangent.lengthSq() < 1e-10) tangent.copy(axes[u])
        const sign = tangent.getComponent(u) < 0 ? -1 : 1
        const k = (j / 3) * 4
        tangent.normalize().multiplyScalar(sign).toArray(tangents, k)
        tangents[k + 3] = sign
      }
    }
  }
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  if (tangents) geometry.setAttribute('tangent', new T.BufferAttribute(tangents, 4))
}

// A nearest-sampled, quantized light palette preserves different lamp hues in
// one batch, both on WebGL and in exported glTF (no custom shader required).
function lights(mat, geometry, style) {
  const n = 64
  if (!cache.has('glow')) {
    const rgb = new Uint8Array(n * n * 4)
    for (let i = 0; i < n * n; i++) {
      for (let j = 0; j < 3; j++) rgb[i * 4 + j] = ((i >>> (4 * j)) & 15) * 17
      rgb[i * 4 + 3] = 255
    }
    const tex = texture(rgb, n, true)
    tex.magFilter = tex.minFilter = T.NearestFilter
    tex.generateMipmaps = false
    tex.anisotropy = 1
    cache.set('glow', tex)
  }
  const color = geometry.attributes.color
  const uv = new Float32Array(color.count * 2)
  const c = new T.Color()
  for (let i = 0; i < color.count; i++) {
    c.fromBufferAttribute(color, i).convertLinearToSRGB()
    const index =
      Math.round(15 * sat(c.r)) + 16 * Math.round(15 * sat(c.g)) + 256 * Math.round(15 * sat(c.b))
    uv[i * 2] = ((index % n) + 0.5) / n
    uv[i * 2 + 1] = (Math.floor(index / n) + 0.5) / n
  }
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  mat.emissive.set(0xffffff)
  mat.emissiveIntensity = style === 'tech' ? 2.7 : 1.45
  mat.emissiveMap = cache.get('glow')
}

// Save spans in the original, non-indexed material batches. They stay
// batched until a user actually plays or exports a moving model.
export function recordRotor(batches, pivot, axis, rpm, build) {
  const before = new Map(Object.values(batches).map((b) => [b, b.positions.length / 3]))
  build()
  for (const batch of Object.values(batches)) {
    const start = before.get(batch) ?? 0
    const end = batch.positions.length / 3
    if (end === start) continue
    ;(batch.rotors ??= []).push({ start, end, pivot: [...pivot], axis: [...axis], rpm })
  }
}

export function finishModel(name, batches, style) {
  const root = new T.Group()
  root.name = name
  for (const [kind, { positions, colors, normals, rotors }] of Object.entries(batches)) {
    if (!positions?.length) continue
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    if (normals?.length === positions.length)
      geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    else geo.computeVertexNormals()
    if (rotors?.length) geo.userData.rotors = rotors
    const mat = surface(kind, style)
    if (kind === 'glow') lights(mat, geo, style)
    else mapSurface(geo, kind)
    const mesh = new T.Mesh(geo, mat)
    mesh.name = kind
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  return root
}

// Build a small linear HDR panorama. Specular finishes need broad reflected
// light sources and dark gaps between them, even without an online HDRI.
function panorama(style) {
  const w = 512,
    h = w / 2
  const pixels = new Uint16Array(w * h * 4)
  const tech = style === 'tech'
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = ((x + 0.5) / w) * tau,
        lat = ((y + 0.5) / h - 0.5) * Math.PI
      const elevation = Math.sin(lat),
        sky = Math.max(0, elevation)
      const block = Math.sin(a * 15) + Math.sin(a * 8) + Math.cos(a * 5)
      const env = elevation < 0.06 + 0.031 * block ? 0.12 + 0.06 * Math.cos(a * 3) : 0.4 + 0.64 * sky
      const left = Math.abs(a - 1.35) < 0.39 && lat > 0.11 && lat < 0.97
      const rim = Math.abs(a - 4.4) < 0.21 && lat > 0.08 && lat < 0.7
      const beam = Math.abs(a - 3.05) < 0.64 && Math.abs(lat - 0.54) < 0.063
      const fill = lat > 1.26 ? 1.1 : 0
      const r = env * 0.94 + fill + (left ? 3.8 : 0) + (rim ? 4 : 0) + (beam ? 1.3 : 0)
      const g = env + fill + (left ? 4 : 0) + (rim ? 2.75 : 0) + (beam ? 2 : 0)
      const b = env * 1.12 + fill + (left ? 4.4 : 0) + (rim ? 1.6 : 0) + (beam ? 2.8 : 0)
      pixels[k++] = T.DataUtils.toHalfFloat(r * (tech ? 0.78 : 1))
      pixels[k++] = T.DataUtils.toHalfFloat(g)
      pixels[k++] = T.DataUtils.toHalfFloat(b * (tech ? 1.4 : 1))
      pixels[k++] = T.DataUtils.toHalfFloat(1)
    }
  const tex = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.HalfFloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
export function setEnvironment(renderer, scene, style) {
  const gen = new T.PMREMGenerator(renderer)
  const source = panorama(style)
  const env = gen.fromEquirectangular(source)
  gen.dispose()
  source.dispose()
  scene.environment = env.texture
  return () => {
    if (scene.environment === env.texture) scene.environment = null
    env.dispose()
  }
}
