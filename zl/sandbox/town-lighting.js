import * as T from 'three'

// Lighting has no influence on the plan or on the exported material library.
// Compute at most two facade sources per building. Far from the camera the
// whole town uses a single instanced draw, close up only one building gets
// two local lights. Even at night there is no idle animation loop.
export const times = Object.freeze({ day: '白昼', dusk: '黄昏', night: '夜晚' })
const cache = new WeakMap()
const V = (...xyz) => new T.Vector3(...xyz)
const clamp = T.MathUtils.clamp
const lampPower = { day: 0, dusk: 0.48, night: 1 }
const tint = { river: 0xffb46f, dune: 0xffc88a, snow: 0xffa753, sky: 0xffd695 }
const paperMasks = new WeakSet()
let storyMap
function storyMask(geometry, material, ranges) {
  if (!storyMap) {
    // Black, a soft paper window and an amber lantern. No duplicated meshes.
    storyMap = new T.DataTexture(
      new Uint8Array([0, 0, 0, 255, 255, 183, 99, 255, 255, 99, 31, 255]),
      3,
      1,
    )
    storyMap.colorSpace = T.SRGBColorSpace
    storyMap.needsUpdate = true
  }
  if (!paperMasks.has(geometry)) {
    paperMasks.add(geometry)
    const uv = new Float32Array(geometry.attributes.position.count * 2)
    for (const [start, end, lamp] of ranges) {
      for (let i = start; i < end; i++) {
        uv[2 * i] = (lamp ? 2.5 : 1.5) / 3
        uv[2 * i + 1] = 0.5
      }
    }
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  }
  material.emissiveMap = storyMap
  material.emissive.set(0xffffff)
  material.emissiveIntensity = 0
  material.needsUpdate = true
}

function parse(model) {
  const sources = [null, null],
    materials = []
  model.traverse((o) => {
    if (!o.isMesh) return
    const m = o.material
    const ranges = o.geometry.userData.apertures
    const kind = ranges ? 'paper' : o.name
    if (!ranges && kind !== 'window' && kind !== 'glow') return
    if (ranges) storyMask(o.geometry, m, ranges)
    // Include child transforms, notably the storybook variant's proportions.
    const relative = new T.Matrix4()
    for (let node = o; node !== model; node = node.parent) {
      node.updateMatrix()
      relative.premultiply(node.matrix)
    }
    materials.push({ kind, m, base: m.emissiveIntensity })
    const { position, normal, color } = o.geometry.attributes
    // Find the most exposed outward-facing triangle on either half of the
    // facade. Work in local coordinates so turning a building also turns its
    // lights. The generative batches contain non-indexed triangles.
    for (const [from, to, lamp] of ranges ?? [[0, position.count, kind === 'glow']]) {
      for (let i = from; i < to; i += 3) {
        if (normal.getZ(i) < 0.44) continue
        const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3
        const y = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3
        const z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3
        if (y < 0.08 || z < -0.1) continue
        const side = x < 0 ? 0 : 1
        const score =
          z - Math.abs(y - 1.05) * 0.42 + Math.min(0.68, Math.abs(x)) * 0.19 + (lamp ? 0.16 : 0)
        if (sources[side] && score < sources[side].score) continue
        const hue = kind === 'glow' ? new T.Color().fromBufferAttribute(color, i) : null
        sources[side] = { score, hue, point: V(x, y, z + 0.158).applyMatrix4(relative) }
      }
    }
  })
  if (sources[0] && sources[1] && sources[0].point.distanceTo(sources[1].point) < 0.32) sources[1] = null
  const data = { sources: sources.filter(Boolean), materials }
  cache.set(model, data)
  return data
}

// Capture window masks before a moving assembly is separated. New meshes
// reuse these materials and carry the original UVs through the split.
export function prepareLighting(model) {
  if (!cache.has(model)) parse(model)
}

export function illuminateBuilding(model, theme, style, time, seed = 0) {
  const power = lampPower[time] ?? 0
  if (!power && !cache.has(model)) return []
  const { sources, materials } = cache.get(model) ?? parse(model)
  const tech = style === 'tech'
  const brightness = 0.91 + 0.13 * Math.sin(seed * 18.6)
  const paint = tech ? (seed % 3 === 1 ? 0x61cce0 : 0x68a5cf) : tint[theme]
  for (const { kind, m, base } of materials) {
    if (kind === 'paper') m.emissiveIntensity = power * brightness * 1.42
    if (kind === 'window') {
      m.emissive.set(power ? paint : 0)
      m.emissiveIntensity = power ? power * brightness * (tech ? 0.49 : 1.19) : base
    }
    if (kind === 'glow') m.emissiveIntensity = base * (1 + 0.66 * power)
  }
  if (!power) return []
  return sources.map((source) => {
    const color = source.hue?.clone() ?? new T.Color(paint)
    const strength = power * brightness
    const point = source.point.clone().applyQuaternion(model.quaternion).add(model.position)
    const foot = source.point.clone()
    foot.z = clamp(foot.z + 0.17, 0.6, 1.34)
    foot.y = 0.024
    foot.applyQuaternion(model.quaternion).add(model.position)
    return { point, foot, color, strength }
  })
}

export function localLights() {
  const lights = [0, 1].map(() => new T.PointLight(0xffffff, 0, 1.36, 1.72))
  function aim(sources, tech) {
    for (const [i, l] of lights.entries()) {
      const source = sources?.[i]
      l.intensity = source ? source.strength * (tech ? 0.092 : 0.19) : 0
      if (source) {
        l.position.copy(source.point)
        l.color.copy(source.color)
      }
    }
  }
  return { lights, aim }
}

export function groundLight() {
  const size = 96,
    pixels = new Uint8Array(size * size * 4)
  for (let y = 0, k = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = (((x + 0.5) / size) * 2 - 1) ** 2 + (((y + 0.5) / size) * 2 - 1) ** 2
      const a = Math.max(0, 1 - d)
      pixels[k++] = 255
      pixels[k++] = 255
      pixels[k++] = 255
      pixels[k++] = Math.round(255 * a * a * Math.exp(-2 * d))
    }
  const map = new T.DataTexture(pixels, size, size)
  map.needsUpdate = true
  map.magFilter = map.minFilter = T.LinearFilter
  const mat = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: T.AdditiveBlending,
    opacity: 0.43,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, 196)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.count = 0
  mesh.renderOrder = 1
  mesh.userData.disposeMaps = () => map.dispose()
  const rotation = new T.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI * 0.5)
  const matrix = new T.Matrix4()
  const blooms = []
  const scale = V(),
    tint = new T.Color()
  function update(plots) {
    blooms.length = 0
    mesh.count = 0
    for (const { model, sources } of plots.values()) {
      if (!model.visible) continue
      for (const source of sources) {
        const { foot, color, point, strength } = source
        const f = clamp(1.08 - point.y * 0.19, 0.22, 1) * strength
        const span = 1.32 + Math.min(1.45, point.y) * 0.62
        const i = mesh.count++
        mesh.setMatrixAt(i, matrix.compose(foot, rotation, scale.set(span, span, 1)))
        mesh.setColorAt(i, tint.copy(color).multiplyScalar(f * f))
        blooms.push({ source, model })
      }
    }
    mesh.visible = blooms.length > 0
  }
  // Face only the soft halo toward the viewer. Depth testing leaves it behind
  // an occluding roof. Ground illumination stays fixed when orbiting.
  function faceCamera(camera) {
    if (!mesh.visible) return
    mesh.count = blooms.length
    const fade = clamp((5.8 - camera.zoom) / 4.2, 0, 1)
    if (fade > 0)
      for (const { source, model } of blooms) {
        if (model.userData.faded) continue
        const { point, color, strength } = source
        const i = mesh.count++
        const radius = 0.98 + 0.14 * Math.min(point.y, 2)
        mesh.setMatrixAt(i, matrix.compose(point, camera.quaternion, scale.set(radius, radius, 1)))
        mesh.setColorAt(i, tint.copy(color).multiplyScalar(0.34 * (fade * strength) ** 2))
      }
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
  }
  return { mesh, update, faceCamera }
}

const terrainLights = new WeakMap()
export function lightTerrain(terrain, time) {
  const power = lampPower[time] ?? 0
  if (!terrainLights.has(terrain)) {
    const glow = new Map()
    terrain.traverse((o) => {
      if (!o.material) return
      for (const m of [o.material].flat()) {
        if (!m.emissive || m.userData.nightGlow == null || glow.has(m)) continue
        glow.set(m, { base: m.emissive.clone(), night: new T.Color(m.userData.nightGlow) })
      }
    })
    terrainLights.set(terrain, glow)
  }
  for (const [m, { base, night }] of terrainLights.get(terrain)) m.emissive.copy(base).lerp(night, power)
}
