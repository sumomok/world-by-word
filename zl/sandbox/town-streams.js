import * as T from 'three'

// The surface and normal texture cross the seam independently. Integer
// tile counts keep the water on the same 20 second loop as the machinery.
export function driftWater(map, bumpMap, time) {
  const phase = (time / 20) % 1
  map.offset.set(phase, 0.024 * Math.sin(2 * Math.PI * phase))
  bumpMap.offset.set(-phase, phase)
}

// Follow a falling sheet with a single instanced batch of drops. The longer
// falls in the floating mountains vanish in mist. River outlets land in the
// pool, where droplets rise and fall on a second, shorter arc.
export function addSpray(group, outlets, style) {
  if (!outlets.length) return
  const illustrated = style === 'storybook'
  let seed = 713
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const drops = []
  for (const channel of outlets) {
    const { width, height, mist } = channel
    const count = Math.round(width * (illustrated ? 19 : 41))
    for (let i = 0; i < count; i++) {
      const splash = !mist && i % 3 === 0
      const flight = splash ? 0.26 + 0.19 * rand() : Math.sqrt((2 * height) / 9.81)
      drops.push({
        channel,
        splash,
        speed: Math.round(20 / flight),
        phase: rand(),
        side: (rand() - 0.5) * width * (splash ? 1.31 : 1),
        distance: splash ? rand() * 0.32 + 0.07 : rand() * 0.081 + (illustrated ? 0.019 : 0.038),
        size: (0.013 + 0.025 * rand()) * (illustrated ? 1.48 : 1),
      })
    }
  }
  const spray = new T.InstancedMesh(
    illustrated ? new T.OctahedronGeometry(0.5) : new T.IcosahedronGeometry(0.5),
    new T.MeshStandardMaterial({
      color: '#dcfffe',
      roughness: 0.24,
      emissive: '#4891a1',
      emissiveIntensity: 0.31,
      flatShading: true,
    }),
    drops.length,
  )
  spray.name = '水雾'
  spray.instanceMatrix.setUsage(T.DynamicDrawUsage)
  // The moving batch is small. Its initial bounds would clip the spray when
  // the camera passes a spillway at the edge of a photograph.
  spray.frustumCulled = false
  group.add(spray)
  const matrix = new T.Matrix4()
  const along = new T.Vector3(0, 1, 0),
    direction = new T.Vector3(),
    rotation = new T.Quaternion()
  const scale = new T.Vector3(),
    position = new T.Vector3()
  function update(seconds) {
    const clock = (seconds / 20) % 1
    for (let i = 0; i < drops.length; i++) {
      const { channel, speed, phase, splash, side, distance, size } = drops[i]
      const { x, y, z, dx, dz, height, reach } = channel
      const t = (clock * speed + phase) % 1
      const extent = Math.sin(t * Math.PI)
      let forward, down, vy, run
      if (splash) {
        run = distance
        const lift = 4.905 * (20 / speed) ** 2
        forward = reach + distance * t
        down = height - lift * t * (1 - t)
        vy = lift * (1 - 2 * t)
      } else {
        run = reach + distance * 0.39
        forward = distance + run * t
        down = height * t * t
        vy = -2 * t * height
      }
      position.set(x + dx * forward + dz * side, y - down, z + dz * forward - dx * side)
      direction.set(run * dx, vy, run * dz).normalize()
      rotation.setFromUnitVectors(along, direction)
      const radius = size * Math.max(0.001, extent)
      scale.set(radius, radius * (splash ? 1.4 : 1.8 + 5 * t), radius)
      spray.setMatrixAt(i, matrix.compose(position, rotation, scale))
    }
    spray.instanceMatrix.needsUpdate = true
  }
  group.userData.spray = update
  update(0)
}

// Faceted sheets with square shoulders. Their front follows the same flight
// as the droplets, while the underside narrows as the water accelerates.
export function paperFalls(group, outlets) {
  if (!outlets.length) return
  const positions = [],
    colors = []
  function quad(a, b, c, d, color) {
    for (const p of [a, b, c, a, c, d]) {
      positions.push(...p)
      colors.push(color.r, color.g, color.b)
    }
  }
  for (const { x, y, z, dx, dz, width, height, reach, mist } of outlets) {
    const shades = (
      mist
        ? ['#63cbde', '#bef3ed', '#7fdfee', '#81e1f7', '#52b3cc']
        : ['#43bab7', '#7cded1', '#59c7c1', '#c3fff1', '#55c6c3', '#69d1ce', '#3db7b6']
    ).map((c) => new T.Color(c))
    const n = shades.length
    function point(i, j, back) {
      const t = j / 12
      const side = width * (i / n - 0.5) * (1 + 0.06 * t * t)
      const depth = back ? 0.08 + 0.09 * (1 - t) : 0
      const run = t * reach + 0.022 * t * Math.sin(3 * i + t * 4) - depth * t
      const drop = t * t * height + depth * (1 - t)
      return [x + dx * run + dz * side, y - drop, z + dz * run - dx * side]
    }
    for (let i = 0; i < n; i++) {
      const bright = shades[i],
        shadow = bright.clone().multiplyScalar(0.78)
      for (let j = 0; j < 12; j++) {
        const a = point(i, j),
          b = point(i, j + 1),
          c = point(i + 1, j + 1),
          d = point(i + 1, j)
        const e = point(i, j, true),
          f = point(i, j + 1, true),
          g = point(i + 1, j + 1, true),
          h = point(i + 1, j, true)
        quad(a, b, c, d, bright)
        quad(e, h, g, f, shadow)
        if (!i) quad(e, f, b, a, shadow)
        if (i === n - 1) quad(d, c, g, h, shadow)
        if (!j) quad(e, a, d, h, bright)
        if (j === 11) quad(b, f, g, c, shadow)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.49, flatShading: true }),
  )
  mesh.name = '飞瀑'
  mesh.receiveShadow = true
  group.add(mesh)
}
