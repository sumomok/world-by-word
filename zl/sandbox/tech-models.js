import * as T from 'three'
import { finishModel, recordRotor } from './town-surfaces.js'

// The four workshops share a gauge and a set of fittings. Dimensions in metres.
// body, primary panel, iron, bright metal, accent, instrument light, glazing
const schemes = {
  river: [0xf7f2de, 0x176963, 0x263942, 0xcfa768, 0xe04b33, 0x83fff0, 0x246580],
  dune: [0xf4c27b, 0x186283, 0x432f35, 0xe69749, 0xc34425, 0x72fff9, 0x124055],
  snow: [0xe5eef1, 0xba3925, 0x24324a, 0x96a7bf, 0xf7ac27, 0xffd34a, 0x275577],
  sky: [0xfaf4ef, 0x454697, 0x292a50, 0xeeba59, 0x17aa9b, 0x98fff5, 0x3967af],
}
const { PI, sin, cos, hypot } = Math
const tau = PI * 2,
  sides = [-1, 1]
const facets = new T.IcosahedronGeometry(1).attributes.position
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i))
function workshop() {
  const batches = {},
    swatches = new Map()
  function color(material, shade) {
    const key = material + shade
    if (!swatches.has(key)) {
      const batch = (batches[material] ??= { positions: [], colors: [] })
      swatches.set(key, { batch, rgb: new T.Color(shade).toArray() })
    }
    return swatches.get(key)
  }
  // Compose subassemblies without retaining thousands of THREE objects.
  let frame = new T.Matrix4()
  function local(x, y, z, fn, ry = 0, rx = 0, rz = 0, s = 1) {
    const old = frame
    const pose = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz, 'YXZ'))
    pose.scale(new T.Vector3(s, s, s)).setPosition(x, y, z)
    frame = new T.Matrix4().multiplyMatrices(old, pose)
    fn()
    frame = old
  }
  // Bearings are defined in assembly coordinates, while the resulting
  // triangles have already been transformed into the building's frame.
  function rotor(rpm, build, pivot = [0, 0, 0], axis = [0, 1, 0]) {
    const origin = new T.Vector3(...pivot).applyMatrix4(frame)
    const direction = new T.Vector3(...axis).transformDirection(frame)
    recordRotor(batches, origin.toArray(), direction.toArray(), rpm, build)
  }
  function radial(n, r, y, fn, start = 0) {
    for (let i = 0; i < n; i++) {
      const a = start + (tau * i) / n
      local(r * sin(a), y, r * cos(a), () => fn(i), a)
    }
  }
  function vertex(p, [x, y, z]) {
    const m = frame.elements
    p.batch.positions.push(
      x * m[0] + y * m[4] + z * m[8] + m[12],
      x * m[1] + y * m[5] + z * m[9] + m[13],
      x * m[2] + y * m[6] + z * m[10] + m[14],
    )
    p.batch.colors.push(...p.rgb)
  }
  function tri(p, a, b, c) {
    vertex(p, a)
    vertex(p, b)
    vertex(p, c)
  }
  function quad(p, a, b, c, d) {
    tri(p, a, b, c)
    tri(p, c, d, a)
  }
  function stitch(p, lo, hi, capBottom = false, capTop = false) {
    for (let i = 0; i < lo.length; i++) {
      const j = (i + 1) % lo.length
      quad(p, lo[i], lo[j], hi[j], hi[i])
      if (i && j) {
        if (capBottom) tri(p, lo[0], lo[j], lo[i])
        if (capTop) tri(p, hi[0], hi[i], hi[j])
      }
    }
  }
  function outline(x, y, z, w, d, b) {
    const u = w / 2,
      v = d / 2
    b = Math.min(b, 0.92 * u, 0.92 * v)
    return (
      b > 0
        ? [
            [-u + b, v],
            [u - b, v],
            [u, v - b],
            [u, -v + b],
            [u - b, -v],
            [-u + b, -v],
            [-u, -v + b],
            [-u, v - b],
          ]
        : [
            [-u, v],
            [u, v],
            [u, -v],
            [-u, -v],
          ]
    ).map(([a, c]) => [x + a, y, z + c])
  }
  // Solid milled plate, optional clipped plan and top/bottom bevel.
  function plate(p, x, y, z, w, h, d, b = 0, lip = 0) {
    const a = y - h / 2,
      c = y + h / 2
    lip = Math.min(lip, h * 0.4, w * 0.19, d * 0.19)
    let lo = outline(x, a + lip, z, w, d, b),
      hi = outline(x, c - lip, z, w, d, b)
    stitch(p, lo, hi, !lip, !lip)
    if (lip) {
      stitch(p, outline(x, a, z, w - 2 * lip, d - 2 * lip, b * 0.85), lo, true, false)
      stitch(p, hi, outline(x, c, z, w - 2 * lip, d - 2 * lip, b * 0.85), false, true)
    }
  }
  // Lathe profiles alternate [height, radius, material for the next span].
  function lathe(p, x, z, profile, n = 16) {
    let lo
    profile.forEach(([y, r], i) => {
      const hi = seq(n, (j) => [x + sin((j * tau) / n) * r, y, z + cos((j * tau) / n) * r])
      if (i) stitch(profile[i - 1][2] ?? p, lo, hi, i === 1, i === profile.length - 1)
      lo = hi
    })
  }
  function drum(p, x, y, z, r, h, top = r, n = 16) {
    lathe(
      p,
      x,
      z,
      [
        [y - h / 2, r],
        [y + h / 2, top],
      ],
      n,
    )
  }
  function band(p, r, y, w, h, n = 32, start = 0, length = tau) {
    const point = (a, s, t) => [sin(a) * (r + (s * w) / 2), y + (t * h) / 2, cos(a) * (r + (s * w) / 2)]
    function edge(a) {
      return [point(a, 1, -1), point(a, 1, 1), point(a, -1, 1), point(a, -1, -1)]
    }
    let last = edge(start)
    for (let i = 1; i <= n; i++) {
      const e = edge(start + (length * i) / n)
      for (let j = 0; j < 4; j++) quad(p, last[j], e[j], e[(j + 1) % 4], last[(j + 1) % 4])
      if (length < tau) {
        if (i === 1) quad(p, ...last)
        if (i === n) quad(p, ...e.slice().reverse())
      }
      last = e
    }
  }
  function link(a, b, fn) {
    const x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2],
      h = hypot(x, y, z)
    if (h < 1e-6) return
    local(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      () => fn(h),
      Math.atan2(x, z),
      Math.atan2(hypot(x, z), y),
    )
  }
  function beam(p, a, b, w, d = w) {
    link(a, b, (h) => plate(p, 0, 0, 0, w, h, d))
  }
  function tube(p, a, b, r, t = r, n = 8) {
    link(a, b, (h) => drum(p, 0, 0, 0, r, h, t, n))
  }
  function gem(p, x, y, z, w, h = w, d = w) {
    for (let i = 0; i < facets.count; i++)
      vertex(p, [x + w * facets.getX(i), y + h * facets.getY(i), z + d * facets.getZ(i)])
  }
  return {
    rotor,
    batches,
    color,
    plate,
    drum,
    band,
    lathe,
    stitch,
    outline,
    local,
    radial,
    beam,
    tube,
    gem,
    quad,
    tri,
  }
}

export function buildTechModel(theme, building) {
  const {
    rotor,
    batches,
    color,
    plate,
    drum,
    band,
    lathe,
    stitch,
    outline,
    local,
    radial,
    beam,
    tube,
    gem,
    quad,
    tri,
  } = workshop()
  const [hull, standard, iron, metal, accent, light, glazing] = schemes[theme]
  const form = building.form,
    variant = building.variant ?? 0
  // The dealer colour lives on the large panels. Fasteners and trim
  // keep their own metal finish when the player repaints a building.
  const primary =
    building.accent ??
    {
      river: [0x174655, standard, 0x247c77, 0x376786],
      dune: [standard, 0x237687, 0x245170, 0x8d4534],
      snow: [0x344d69, standard, 0x267282, 0xb94d27],
      sky: [standard, 0x2a7797, 0x6155a6, 0x1a837c],
    }[theme][variant]
  const river = theme === 'river',
    dune = theme === 'dune',
    snow = theme === 'snow',
    sky = theme === 'sky'
  const body = color('paint', hull),
    shell = color('paint', primary),
    steel = color('metal', iron),
    trim = color('metal', metal)
  const signal = color('paint', building.accent || accent),
    led = color('glow', light),
    glass = color('glass', glazing),
    // Only glazed openings onto a habitable space respond to interior lighting.
    pane = color('window', glazing)
  const gap = color('rubber', 0x111b28),
    warm = color('glow', 0xff9731),
    ice = color('snow', 0xe7f9ff)
  const alloy = color('metal', 0x9daab1),
    water = color('water', snow ? 0x89dfff : 0x17acb4)
  const leaf = color('leaf', dune ? 0x538338 : 0x1c7057),
    bud = color('leaf', dune ? 0xb8bf3d : 0x73b655)
  const panel = [shell, body, signal, trim][variant]
  const enamel = color('paint', new T.Color(primary).lerp(new T.Color(iron), 0.41).getHex())
  const champagne = color('metal', 0xe3c99d),
    cable = color('rubber', 0x3e4851)
  const pairs = (a, b, fn) => {
    for (const s of sides) for (const t of sides) fn(s * a, t * b)
  }
  function brace(p, x, y, z, w, h, d, dx = 0, dz = 0, scale = 0.78) {
    stitch(
      p,
      outline(x, y, z, w, d, 0.07),
      outline(x + dx, y + h, z + dz, w * scale, d * scale, 0.045),
      true,
      true,
    )
    if (h > 0.853 && w > 0.206) {
      // Follow the taper, including the offset of the top socket.
      for (const t of sides) {
        const mid = [x + dx * 0.5 + t * w * (1 + scale) * 0.25, y + h * 0.5, z + dz * 0.5]
        local(
          ...mid,
          () => {
            const wd = d * 0.493,
              ht = h * 0.61
            cover(steel, 0, 0, 0.003, wd, ht, 0.023, 0.032)
            cover(p, 0, 0, 0.022, wd - 0.021, ht - 0.037, 0.028, 0.024)
            plate(shell, 0, 0.025 * h, 0.039, wd * 0.252, h * 0.292, 0.012)
            for (const s of sides) bolt(0, ht * 0.414 * s, 0.039, 0.015, trim)
            if (d > 0.41) stripes(0, ht * 0.284, 0.038, wd * 0.72, 0.057, 4)
          },
          (t * PI) / 2,
          Math.atan((-t * dx + w * (1 - scale) * 0.5) / h),
          -Math.atan((-t * dz) / h),
        )
      }
    }
  }
  // A front-facing cover with a true perimeter chamfer.
  function cover(p, x, y, z, w, h, d, b = 0.034) {
    local(x, y, z, () => plate(p, 0, 0, 0, w, d, h, b, 0.009), 0, PI / 2)
  }
  function ledStrip(x, y, z, w, p = led, h = 0.032) {
    plate(gap, x, y, z, w + 0.046, h + 0.035, 0.026, 0.009)
    plate(p, x, y, z + 0.018, w, h, 0.018)
  }
  function vents(x, y, z, w, h, count = 5) {
    plate(gap, x, y, z, w, h, 0.03, 0.024)
    for (let i = 0; i < count; i++)
      plate(alloy, x, y + h * ((i + 0.5) / count - 0.5), z + 0.018, w - 0.04, (h / count) * 0.42, 0.036)
  }
  function antenna(x, y, z, h = 0.68) {
    drum(steel, x, y + 0.07, z, 0.066, 0.14, 0.056, 10)
    drum(trim, x, y + h / 2, z, 0.024, h, 0.012, 8)
    drum(signal, x, y + h * 0.7, z, 0.026, h * 0.22, 0.026, 8)
    drum(warm, x, y + h, z, 0.024, 0.056, 0.018, 8)
  }
  function circuit(p, path, r = 0.024) {
    path.forEach((pt, i) => {
      if (i) tube(p, path[i - 1], pt, r)
      if (i && i < path.length - 1) gem(p, ...pt, r * 1.16)
    })
  }
  function hinge(x, y, z, r = 0.1, p = trim) {
    local(
      x,
      y,
      z,
      () => {
        drum(steel, 0, 0, 0, r, 0.047, r, 12)
        drum(p, 0, 0.026, 0, r * 0.77, 0.036, r * 0.66, 12)
        drum(gap, 0, 0.051, 0, r * 0.32, 0.018, r * 0.32, 6)
      },
      0,
      PI / 2,
    )
  }
  // Socket screws, directional markings and hinged inspection doors.
  // The fittings face +Z so modules can be reused on rotated assemblies.
  function bolt(x, y, z, r = 0.017, p = alloy) {
    tube(p, [x, y, z - 0.004], [x, y, z + 0.012], r, r, 6)
    tube(gap, [x, y, z + 0.011], [x, y, z + 0.014], r * 0.48, r * 0.48, 6)
  }
  function stripes(x, y, z, w, h, n = 4, p = signal) {
    plate(gap, x, y, z - 0.004, w, h, 0.024)
    const step = w / (n + 1)
    for (let i = 0; i < n; i++) {
      const a = x - w / 2 + step * (i + 0.15)
      const stripe = (depth) => [
        [a, y - h * 0.457, z + depth],
        [a + step * 0.56, y - h * 0.457, z + depth],
        [a + step * 1.33, y + h * 0.457, z + depth],
        [a + step * 0.77, y + h * 0.457, z + depth],
      ]
      stitch(p, stripe(0.007), stripe(0.011), false, true)
    }
  }
  function hatch(x, y, z, w, h, p = body) {
    cover(gap, x, y, z, w, h, 0.035, 0.038)
    cover(p, x, y, z + 0.024, w - 0.025, h - 0.026, 0.033, 0.031)
    for (const t of sides) {
      plate(trim, x - w * 0.462, y + h * 0.264 * t, z + 0.038, 0.04, h * 0.156, 0.033, 0.009)
      bolt(x + w * 0.331, y + h * 0.313 * t, z + 0.042, 0.012)
    }
    plate(steel, x + 0.166 * w, y, z + 0.044, w * 0.352, 0.048, 0.023, 0.009)
    plate(trim, x + 0.166 * w, y + 0.002, z + 0.057, w * 0.274, 0.014, 0.022)
  }
  function meter(x, y, z, r = 0.12) {
    // Recessed analogue gauge: knurled bezel, dial, calibrated sweep and pointer.
    local(
      x,
      y,
      z,
      () => {
        drum(steel, 0, 0, 0, 1, 0.351, 0.925, 16)
        drum(glass, 0, 0.188, 0, 0.87, 0.073, 0.87, 16)
        band(trim, 0.873, 0.237, 0.129, 0.18, 20)
        for (let j = -5; j <= 5; j++) {
          const a = PI + j * 0.416
          local(
            0.68 * sin(a),
            0.239,
            0.68 * cos(a),
            () => plate(j < -2 ? signal : body, 0, 0, 0, 0.071, 0.039, j % 2 ? 0.115 : 0.211),
            a,
          )
        }
        local(0, 0.288, 0, () => plate(led, 0, 0, 0.228, 0.081, 0.042, 0.829), 2.29 + 0.498 * variant)
        drum(champagne, 0, 0.284, 0, 0.165, 0.224, 0.139, 8)
      },
      0,
      PI / 2,
      0,
      r,
    )
  }
  function monitor(x, y, z, w = 0.34, h = 0.217) {
    cover(steel, x, y, z, w, h, 0.067, 0.021)
    cover(gap, x, y, z + 0.034, w * 0.844, h * 0.789, 0.022, 0.014)
    for (let i = 0; i < 6; i++) {
      const v = h * (0.17 + 0.36 * (1 + sin(i * 2.35 + variant)) * 0.5)
      plate(
        i === 4 ? warm : led,
        x + w * (i * 0.111 - 0.271),
        y + v * 0.5 - h * 0.279,
        z + 0.049,
        w * 0.049,
        v,
        0.01,
      )
    }
    for (const t of sides) bolt(x + w * 0.436 * t, y, z + 0.034, 0.012)
  }
  function loom(x, y, z, w, h) {
    // Bound service lines with crimped ends. Keep the bends rounded
    // at close range without a texture atlas or external assets.
    for (const s of sides) {
      const a = s * 0.018
      circuit(
        s === 1 ? cable : signal,
        [
          [x - a, y, z],
          [x - a, y, z + 0.064],
          [x - a, y + h * 0.712, z + 0.074],
          [x - a + w * 0.36, y + h * 0.931 + a, z + 0.077],
          [x + w, y + h * 0.93 + a, z + 0.077],
          [x + w, y + h * 0.93 + a, z],
        ],
        0.013,
      )
    }
    for (const g of [0.162, 0.537]) plate(alloy, x, y + g * h, z + 0.07, 0.08, 0.031, 0.04, 0.01)
  }
  function truss(x, y, z, w, h, n = 4) {
    for (const s of sides) plate(steel, x + (w * s) / 2, y + h / 2, z, 0.064, h, 0.068)
    for (let i = 0; i < n; i++) {
      const q = i % 2 ? 1 : -1
      beam(trim, [x + (q * w) / 2, y + (h * i) / n, z], [x - (q * w) / 2, y + (h * (i + 1)) / n, z], 0.048)
      plate(alloy, x, y + (h * i) / n, z, w + 0.085, 0.043, 0.073)
      plate(steel, x + (q * w) / 2, y + (h * i) / n, z + 0.022, 0.105, 0.113, 0.052, 0.016)
      bolt(x + (q * w) / 2, y + (h * i) / n, z + 0.047, 0.025)
    }
  }
  function turbine(x, y, z, r, ry = 0, duct = 0) {
    local(
      x,
      y,
      z,
      () => {
        if (duct) drum(steel, 0, -duct / (2 * r), 0, 0.846, duct / r + 0.051, 0.917, 20)
        drum(steel, 0, 0, 0, 1, 0.31, 0.937, 24)
        band(trim, 0.911, 0.164, 0.104, 0.161, 24)
        drum(gap, 0, 0.157, 0, 0.876, 0.099, 0.851, 24)
        drum(steel, 0, 0.227, 0, 0.169, 0.103, 0.155, 12)
        rotor(r < 0.18 ? 60 : r < 0.245 ? 45 : 30, () => {
          radial(9, 0.537, 0.299, (i) => {
            local(0, 0, 0, () => plate(i % 3 ? alloy : panel, 0, 0, 0, 0.214, 0.049, 0.546), 0.392, 0, 0.221)
          })
          drum(signal, 0, 0.304, 0, 0.346, 0.127, 0.262, 12)
          drum(steel, 0, 0.406, 0, 0.128, 0.098, 0.129, 6)
        })
      },
      ry,
      PI / 2,
      0,
      r,
    )
  }
  function ladder(x, y, z, h, ry = 0) {
    local(
      x,
      y,
      z,
      () => {
        for (const t of sides) {
          circuit(
            alloy,
            [
              [t * 0.135, 0, 0],
              [t * 0.135, 0, 0.065],
              [t * 0.135, h, 0.065],
              [t * 0.135, h, -0.08],
            ],
            0.021,
          )
          plate(signal, t * 0.135, h - 0.118, 0.066, 0.048, 0.183, 0.044)
        }
        const n = Math.ceil(h / 0.14)
        for (let i = 1; i < n; i++) tube(steel, [-0.143, (h * i) / n, 0.067], [0.143, (h * i) / n, 0.067], 0.02)
      },
      ry,
    )
  }
  function utilityBox(x, y, z, w = 0.423, h = 0.631) {
    plate(steel, x, y + h / 2, z, w, h, 0.272, 0.045, 0.016)
    plate(body, x, y + h * 0.52, z + 0.102, w * 0.927, h * 0.84, 0.119, 0.028, 0.014)
    vents(x, y + h * 0.368, z + 0.176, w * 0.724, h * 0.312, 4)
    ledStrip(x, y + h * 0.757, z + 0.168, w * 0.593)
    for (const t of sides)
      tube(
        trim,
        [x + t * w * 0.341, y + h * 0.913, z + 0.149],
        [x + t * w * 0.341, y + h * 0.913, z + 0.184],
        0.019,
        0.018,
        6,
      )
  }
  function deck(w = 2.31, d = 2.18) {
    plate(gap, 0, 0.065, 0, w - 0.14, 0.13, d - 0.14, 0.25, 0.022)
    plate(steel, 0, 0.136, 0, w, 0.122, d, 0.25, 0.025)
    // Three fasteners lock each corner plate to the lower chassis.
    for (const t of sides)
      for (const s of sides) {
        local(
          s * (w * 0.5 - 0.239),
          0.173,
          t * (d * 0.5 - 0.239),
          () => {
            plate(gap, 0, 0, 0.117, 0.294, 0.109, 0.106, 0.035, 0.013)
            for (let i = -1; i <= 1; i++)
              tube(i ? trim : signal, [i * 0.076, 0, 0.164], [i * 0.076, 0, 0.183], 0.027, 0.023, 6)
            plate(steel, 0, 0.081, 0.048, 0.235, 0.033, 0.072, 0.014)
            plate(panel, 0, 0.102, 0.049, 0.131, 0.024, 0.059)
          },
          Math.atan2(s, t),
        )
      }
    plate(body, 0, 0.214, 0, w - 0.065, 0.056, d - 0.065, 0.235, 0.013)
    plate(alloy, 0, 0.239, 0, w - 0.22, 0.022, d - 0.22, 0.2)
    // Drain channels, expansion joints and access plates in the catwalk.
    for (const t of sides) {
      plate(cable, 0, 0.252, t * (d * 0.5 - 0.196), w - 0.703, 0.008, 0.088, 0.016)
      const slots = 7 + variant
      for (let j = -slots; j <= slots; j++)
        plate(trim, (j * (w - 0.823)) / (2 * slots), 0.258, t * (d * 0.5 - 0.196), 0.023, 0.01, 0.079)
      plate(steel, 0.323 * t, 0.251, 0, 0.009, 0.006, d - 0.432)
      local(
        0,
        0.129,
        t * d * 0.5,
        () => {
          for (const s of sides) {
            bolt(s * 0.269, 0, 0.003, 0.019)
            stripes(s * 0.762, 0, 0.003, 0.162, 0.046, 3, panel)
          }
        },
        t === 1 ? 0 : PI,
      )
    }
    for (const s of sides) {
      plate(shell, s * w * 0.25, 0.253, 0, 0.042, 0.01, d - 0.28)
      for (const t of sides) {
        local(
          s * (w / 2 - 0.123),
          0.17,
          t * (d / 2 - 0.4),
          () => {
            plate(steel, 0, 0, 0, 0.264, 0.189, 0.328, 0.045, 0.018)
            plate(panel, 0, 0.106, 0, 0.187, 0.031, 0.239, 0.03)
            for (const k of sides) drum(trim, 0, 0.128, k * 0.078, 0.023, 0.024, 0.023, 6)
            ledStrip(0, 0.004, 0.165, 0.104)
          },
          (s * PI) / 2,
        )
      }
      for (let j = 0; j < 4; j++) plate(trim, s * (0.366 + j * 0.096), 0.142, d / 2, 0.049, 0.048, 0.017)
    }
    ledStrip(0, 0.131, d / 2, 0.39)
  }
  function disk(r = 1.18) {
    lathe(
      steel,
      0,
      0,
      [
        [0, r - 0.14],
        [0.036, r - 0.09],
        [0.094, r - 0.09, trim],
        [0.12, r],
        [0.175, r],
        [0.228, r - 0.06, body],
        [0.25, r - 0.072],
      ],
      24,
    )
    band(gap, r - 0.168, 0.254, 0.068, 0.014, 36)
    radial(
      12,
      0,
      0.252,
      (i) => {
        plate(alloy, 0, 0, r * 0.681, 0.012, 0.008, r * 0.312)
        for (const t of sides) {
          drum(cable, t * 0.086, 0.003, r * 0.781, 0.022, 0.011, 0.024, 6)
          drum(trim, t * 0.086, 0.011, r * 0.781, 0.013, 0.01, 0.011, 6)
        }
        if (i % 3 === 0) {
          plate(steel, 0, 0.013, r * 0.734, 0.174, 0.025, 0.097, 0.016)
          for (let j = -1; j <= 1; j++) plate(panel, j * 0.044, 0.027, r * 0.734, 0.023, 0.009, 0.076)
        }
      },
      PI / 12,
    )
    radial(8, r - 0.039, 0.147, () => {
      plate(steel, 0, 0, 0, 0.326, 0.184, 0.093, 0.022, 0.014)
      for (let i = -1; i <= 1; i++) plate(alloy, 0.068 * i, 0, 0.044, 0.029, 0.085, 0.032)
      for (const k of sides) drum(trim, k * 0.123, 0.103, 0, 0.021, 0.023, 0.022, 6)
    })
    radial(12, r - 0.165, 0.268, (i) => {
      plate(i % 3 ? trim : led, 0, 0, 0, i % 3 ? 0.044 : 0.209, 0.018, 0.045)
    })
    radial(
      8,
      r - 0.011,
      0.146,
      (i) => {
        plate(i % 2 ? signal : shell, 0, 0, 0, r * 0.371, 0.13, 0.077, 0.028, 0.013)
        for (const s of sides) bolt(s * r * 0.131, 0, 0.042, 0.021, trim)
        if (i % 2 === 0) stripes(0, 0, 0.042, 0.174, 0.046, 2 + variant, champagne)
        else for (let j = -2; j <= 2; j++) plate(steel, j * 0.034, 0, 0.039, 0.014, 0.051, 0.016)
      },
      PI / 8,
    )
  }
  function cargo(x, y, z, s = 0.37, p = signal) {
    local(
      x,
      y,
      z,
      () => {
        plate(p, 0, 0.44, 0, 1, 0.88, 0.88, 0.092, 0.038)
        for (const k of sides) plate(steel, k * 0.297, 0.44, 0, 0.085, 0.923, 0.929)
        plate(gap, 0, 0.5, 0.44, 0.36, 0.25, 0.039)
        plate(body, 0, 0.54, 0.467, 0.294, 0.078, 0.02)
        stripes(0, 0.254, 0.439, 0.357, 0.113, 4, body)
        for (const t of sides) {
          plate(steel, t * 0.397, 0.796, 0, 0.154, 0.187, 0.96, 0.032)
          plate(trim, t * 0.294, 0.442, 0.474, 0.153, 0.148, 0.062, 0.024)
        }
      },
      0,
      0,
      0,
      s,
    )
  }
  function stair(w = 1, z = 0.9) {
    for (let i = 0; i < 3; i++) {
      plate(steel, 0, 0.043 + i * 0.082, z - 0.111 * i, w - i * 0.039, 0.084, 0.168, 0.033)
      plate(trim, 0, 0.074 + i * 0.082, z + 0.075 - 0.111 * i, w - 0.09 - i * 0.039, 0.021, 0.032)
    }
  }
  function cylinderTower(x, y, z, r, h) {
    local(x, y, z, () => {
      lathe(
        steel,
        0,
        0,
        [
          [0, r],
          [0.1, r],
          [0.19, r * 0.85, body],
          [h * 0.62, r * 0.75],
          [h * 0.66, r * 0.83, pane],
          [h * 0.85, r * 0.83],
          [h * 0.9, r],
          [h, r],
        ],
        16,
      )
      band(trim, r * 0.85, 0.201, 0.041, 0.05, 16)
      band(steel, r * 0.82, h * 0.623, 0.04, 0.034, 16)
      band(trim, r * 0.839, h * 0.853, 0.04, 0.043, 16)
      radial(
        8,
        r * 0.805,
        h * 0.385,
        (i) => {
          if (i === 7 || i === 0) return
          local(
            0,
            0,
            0,
            () => {
              const ht = h * 0.287,
                wd = r * 0.37
              if (i === 3 || i === 6) hatch(0, 0, -0.012, wd, ht, body)
              else {
                cover(steel, 0, 0, -0.013, wd, ht, 0.026, 0.024)
                cover(body, 0, 0, 0.003, wd - 0.019, ht - 0.025, 0.017, 0.019)
                vents(0, -0.042 * h, 0.017, wd * 0.762, 0.096 * h, 4)
                bolt(0, 0.089 * h, 0.012, 0.014, trim)
              }
            },
            0,
            0.075,
          )
        },
        PI / 8,
      )
      radial(8, r * 0.78, 0, (i) => {
        beam(i % 2 ? trim : shell, [0, 0.165, 0.05], [0, h * 0.64, -0.016], 0.119, 0.097)
        plate(steel, 0, h * 0.764, 0, 0.048, h * 0.22, 0.083)
      })
    })
  }

  // Vaults for long, shaded work bays. Each rib follows the same
  // elliptical section as the skin and seats on its own springer.
  function vault(x, r, d, h) {
    const n = 8 + 2 * variant
    local(x, 0.108, 0, () => {
      const edge = (i, z) => [-r * cos((PI * i) / n), h * sin((PI * i) / n), z]
      for (let i = 0; i < n; i++) {
        const a = edge(i, d),
          b = edge(i + 1, d),
          c = edge(i + 1, -d),
          e = edge(i, -d)
        quad(i % 4 === 1 ? enamel : shell, a, b, c, e)
        tri(body, [0, 0, d], b, a)
        tri(body, [0, 0, -d], e, c)
        for (const s of [-1, -0.336, 0.336, 1])
          beam(Math.abs(s) === 1 ? steel : champagne, edge(i, s * d), edge(i + 1, s * d), 0.033, 0.042)
      }
      for (const t of sides) {
        plate(steel, t * r, 0.011, 0, 0.063, 0.066, 2 * d + 0.035, 0.012)
        local(
          0,
          0,
          t * d,
          () => {
            vents(0, 0.33 * h, 0.009, 0.831 * r, 0.396 * h, 3)
            for (const j of sides)
              beam(trim, [j * r * 0.753, 0.017, 0.013], [j * r * 0.462, 0.618 * h, 0.013], 0.026)
          },
          t > 0 ? 0 : PI,
        )
      }
      plate(trim, 0, h, 0, 0.123, 0.046, d * 2 + 0.076, 0.022)
      plate(enamel, 0, h + 0.029, 0, 0.084, 0.023, d * 1.692)
    })
  }

  // Four-way wind catcher. A tall screened intake stands above the
  // sunshade while the plenum is embedded in the parapet.
  function windCatcher(x, z, w, h) {
    local(x, 0.097, z, () => {
      plate(steel, 0, 0.052, 0, w + 0.081, 0.124, w + 0.081, 0.041, 0.018)
      brace(body, 0, 0.083, 0, w, h * 0.511, w, 0, 0, 0.863)
      plate(enamel, 0, h * 0.561, 0, w + 0.038, 0.066, w + 0.038, 0.028, 0.011)
      plate(steel, 0, h * 0.782, 0, w * 0.865, h * 0.495, w * 0.865, 0.018)
      radial(4, w * 0.424, h * 0.781, () => {
        for (let j = -1; j <= 1; j++) plate(trim, 0, h * j * 0.104, 0.011, w * 0.781, 0.029, 0.044)
        plate(body, 0, 0, 0.029, w * 0.096, h * 0.442, 0.044)
      })
      pairs(w * 0.423, w * 0.423, (u, v) => plate(trim, u, h * 0.785, v, 0.042, h * 0.498, 0.042))
      plate(body, 0, h, 0, w + 0.078, 0.078, w + 0.078, 0.034, 0.016)
      plate(shell, 0, h + 0.049, 0, w - 0.018, 0.049, w - 0.018, 0.041, 0.012)
      drum(champagne, 0, h + 0.083, 0, w * 0.218, 0.037, w * 0.174, 8)
    })
  }

  function oasisCanopy(w, d, h) {
    // Aisles, shading and ventilation are arranged by occupancy. The
    // sheltered room keeps a high crown; a working hall vents at both ends.
    if (form === 'stable' || form === 'yard') {
      const n = form === 'stable' ? 2 : 3
      const pitch = (w * 0.856) / n
      for (let i = 0; i < n; i++)
        vault((i - (n - 1) / 2) * pitch, pitch * 0.446, d * 0.425, h * (i === 1 && n === 3 ? 1.22 : 0.911))
    } else if (form === 'shop' || form === 'house' || form === 'store') {
      const cellar = form === 'store'
      const u = cellar ? w * 0.298 : -w * 0.286
      windCatcher(u, -d * 0.259, w * 0.193, h * 1.334 + 0.146)
      if (cellar) windCatcher(-u, -d * 0.259, w * 0.193, h * 1.334 + 0.146)
      const x = cellar ? 0 : w * 0.147,
        z = cellar ? d * 0.178 : 0
      local(x, 0.116, z, () => {
        const a = cellar ? 0.789 * w : w * 0.451,
          b = cellar ? 0.406 * d : d * 0.742
        plate(body, 0, 0.031, 0, a, 0.082, b, 0.06, 0.013)
        plate(steel, 0, 0.078, 0, a - 0.072, 0.04, b - 0.054, 0.04)
        const n = 5 + variant
        for (let i = 0; i < n; i++)
          local(
            0,
            0.132,
            ((i + 0.5) / n - 0.5) * (b - 0.095),
            () => {
              plate(i % 4 === 0 ? enamel : shell, 0, 0, 0, a - 0.132, 0.033, (b - 0.102) / n, 0.013)
              plate(champagne, 0, 0.018, (-(b - 0.102) * 0.426) / n, a - 0.146, 0.031, 0.018)
            },
            0,
            0.416,
          )
        for (const s of sides) plate(trim, s * (a * 0.5 - 0.077), 0.106, 0, 0.046, 0.114, b - 0.117, 0.016)
      })
      if (!cellar) {
        const r = 0.108 * w
        local(u, 0.166, 0.216 * d, () => {
          drum(steel, 0, 0, 0, r, 0.129, r, 16)
          band(trim, r, 0.074, 0.044, 0.069, 16)
          drum(gap, 0, 0.063, 0, 0.901 * r, 0.028, 0.865 * r, 16)
          for (let k = -2; k <= 2; k++)
            plate(alloy, k * 0.287 * r, 0.093, 0, 0.027, 0.04, (1.591 - 0.212 * Math.abs(k)) * r)
        })
        circuit(
          trim,
          [
            [u, 0.191, 0.134 * d],
            [u, 0.192, -0.084 * d],
            [u, 0.279, -d * 0.221],
          ],
          0.041,
        )
      }
      for (const t of sides) {
        plate(body, 0, 0.141, t * 0.45 * d, w * 0.779, 0.132, 0.082, 0.022, 0.009)
        plate(trim, 0, 0.211, t * 0.45 * d, w * 0.757, 0.025, 0.086, 0.017)
      }
    } else return false
    for (const k of sides) ledStrip(k * w * 0.241, 0.023, d * 0.5, w * 0.243)
    return true
  }

  // Engineered roof kits. The eaves are bent as a continuous skin, with
  // independent standing seams and gasket layers following the surface.
  function roof(x, y, z, w, d, h) {
    local(x, y, z, () => {
      if (dune) {
        const r = Math.min(w, d) * [0.464, 0.434, 0.455, 0.412][variant]
        plate(steel, 0, -0.061, 0, w * 0.889, 0.101, d * 0.885, 0.158, 0.016)
        plate(steel, 0, 0.021, 0, w, 0.133, d, 0.19, 0.032)
        plate(trim, 0, 0.091, 0, w - 0.115, 0.035, d - 0.115, 0.18)
        if (oasisCanopy(w, d, h)) return
        // Solar petals in the four shoulder panels around the dome.
        pairs(w * 0.363, d * 0.363, (u, v) =>
          local(u, 0.111, v, () => {
            plate(steel, 0, 0, 0, w * 0.127, 0.036, d * 0.123, 0.036, 0.008)
            for (let i = -1; i <= 1; i++) plate(trim, 0, 0.02, i * d * 0.029, w * 0.105, 0.024, d * 0.014)
          }),
        )
        lathe(
          shell,
          0,
          0,
          [
            [0.1, r * 0.93, body],
            [0.18, r * 0.96, trim],
            [0.22, r],
            [0.22 + h * 0.18, r * 0.98],
            [0.22 + h * 0.47, r * 0.85],
            [0.22 + h * 0.69, r * 0.64],
            [0.22 + h * 0.85, r * 0.38],
            [0.22 + h, 0.12],
          ],
          24,
        )
        radial(12, 0, 0, (i) => {
          const path = [
            [0.22, r],
            [0.22 + h * 0.18, r * 0.98],
            [0.22 + h * 0.47, r * 0.85],
            [0.22 + h * 0.69, r * 0.64],
            [0.22 + h * 0.85, r * 0.38],
            [0.22 + h, 0.12],
          ]
          for (let k = 1; k < path.length; k++) {
            beam(
              i % 3 ? trim : variant === 2 ? signal : body,
              [0, ...path[k - 1]],
              [0, ...path[k]],
              i % 3 ? 0.022 : 0.052,
              0.026,
            )
          }
        })
        // Interlocking bronze belts follow the exact panel breaks of the dome.
        band(enamel, 0.98 * r, 0.22 + h * 0.18, 0.029, 0.027, 24)
        band(trim, 0.64 * r, 0.22 + h * 0.69, 0.023, 0.021, 24)
        radial(
          12,
          0,
          0,
          (i) => {
            const a = 0.22 + h * 0.18,
              b = 0.22 + h * 0.47
            local(0, a, 0.98 * r, () => {
              if (i % 3 !== 0) {
                plate(steel, 0, 0, 0, r * 0.272, 0.081, 0.041, 0.014, 0.008)
                for (let j = -1; j <= 1; j++) plate(trim, j * 0.061 * r, 0, 0.024, 0.022, 0.047, 0.014)
              } else {
                bolt(0, 0, 0.014, 0.032, champagne)
              }
            })
            beam(enamel, [0, b, 0.85 * r], [0, 0.22 + h * 0.69, 0.64 * r], 0.022, 0.03)
          },
          PI / 12,
        )
        for (const s of sides) {
          local(
            s * w * 0.5,
            0,
            0,
            () => {
              plate(gap, 0, 0.016, 0.001, d * 0.43, 0.071, 0.019)
              for (let j = -4; j <= 4; j++) plate(trim, j * d * 0.043, 0.016, 0.011, d * 0.013, 0.044, 0.016)
            },
            (s * PI) / 2,
          )
        }
        drum(trim, 0, h + 0.23, 0, 0.151, 0.064, 0.132, 16)
        drum(signal, 0, h + 0.325, 0, 0.09, 0.154, 0.012, 12)
        if (variant === 1) {
          drum(trim, 0, h + 0.337, 0, 0.125, 0.026, 0.119, 12)
          gem(led, 0, h + 0.394, 0, 0.047, 0.067, 0.047)
        }
        if (variant === 2) radial(4, 0.129, h + 0.268, () => drum(champagne, 0, 0, 0, 0.028, 0.123, 0.005, 8))
        if (variant === 3) band(led, r * 0.95, 0.138, 0.056, 0.026, 24)
        for (const k of sides) ledStrip(k * w * 0.258, 0.03, d / 2, w * 0.25)
        return
      }
      if (snow) {
        // Pressed snow shield with a sealed soffit. The two rails rest on the
        // bearing line below, not on the tips of the overhang.
        plate(steel, 0, -0.099, 0, w - 0.037, 0.079, d - 0.013, 0.029, 0.011)
        for (const s of sides) plate(enamel, 0, -0.141, d * 0.241 * s, w * 0.869, 0.068, 0.119, 0.028)
        plate(steel, 0, -0.132, 0, w * 0.813, 0.116, d * 0.781, 0.076, 0.019)
        const extract = ['mill', 'yard', 'dock', 'tower'].includes(form)
        const skylight = ['bath', 'archive', 'shrine'].includes(form) || (form === 'hall' && w < 2)
        const shelter = form === 'pavilion'
        const halfRidge = extract || skylight || shelter ? 0.183 + 0.014 * variant : 0.106 + 0.023 * variant
        const section = [
          [-0.5, 0],
          [-0.28, 0.76],
          [-halfRidge, 1],
          [halfRidge, 1],
          [0.28, 0.76],
          [0.5, 0],
        ]
        function skin(s, i, offset = 0) {
          const [u, v] = section[i]
          return [u * w, v * h + offset, (s * d) / 2]
        }
        for (let i = 0; i < 5; i++) {
          const a = skin(1, i),
            b = skin(1, i + 1),
            c = skin(-1, i + 1),
            e = skin(-1, i)
          quad(i === 0 || i === 4 ? (extract ? enamel : skylight ? body : shell) : ice, a, b, c, e)
          quad(steel, ...[e, c, b, a].map(([x, y, z]) => [x, y - 0.1, z]))
          for (const s of sides) {
            const lo = skin(s, i, -0.1),
              hi = skin(s, i + 1, -0.1)
            const strip = [lo, hi, skin(s, i + 1), skin(s, i)]
            quad(steel, ...(s > 0 ? strip : strip.reverse()))
            tri(enamel, ...(s > 0 ? [[0, -0.1, (s * d) / 2], hi, lo] : [[0, -0.1, (s * d) / 2], lo, hi]))
          }
          for (const t of [-1, -0.53, 0.53, 1])
            beam(Math.abs(t) === 1 ? body : trim, skin(t, i, 0.016), skin(t, i + 1, 0.016), 0.059, 0.052)
        }
        for (const s of sides) {
          plate(steel, (s * w) / 2, -0.042, 0, 0.068, 0.154, d + 0.036, 0.019)
          plate(signal, (s * w) / 2, 0.03, 0, 0.08, 0.048, d * 0.86)
        }
        ledStrip(0, h * 0.7, d / 2, 0.29 * w)
        // Heated louvers in the end bulkhead and segmented solar collectors.
        for (const t of sides) {
          local(
            0,
            0,
            (t * d) / 2,
            () => {
              vents(0, h * 0.239, 0.015, w * 0.307, Math.max(0.114, h * 0.394), 4)
              for (const s of sides) {
                beam(alloy, [w * 0.269 * s, -0.042, 0.013], [w * 0.19 * s, h * 0.589, 0.013], 0.027, 0.031)
                plate(signal, w * 0.183 * s, 0.015, 0.009, 0.033, 0.079, 0.028)
              }
            },
            t === 1 ? 0 : PI,
          )
        }
        if (extract) {
          // Paired exhaust plenums above the drifting snow line.
          const r = Math.min(0.136 * w, 0.179 * d)
          plate(steel, 0, h + 0.066, 0, r * 2.392, 0.161, d * 0.812, 0.087, 0.022)
          for (const t of sides) {
            local(0, h + 0.164, t * d * 0.199, () => turbine(0, 0, 0, r), 0, -PI / 2)
            plate(signal, r * 1.125 * t, h + 0.148, 0, 0.048, 0.063, d * 0.641, 0.011)
            for (const s of sides) {
              plate(trim, r * 1.098 * t, h + 0.074, s * d * 0.302, 0.117, 0.124, 0.079, 0.013)
              local(r * 0.605 * t, h + 0.074, s * d * 0.402, () => bolt(0, 0, 0, 0.025), s === 1 ? 0 : PI)
            }
          }
          for (let i = -1; i <= 1; i++) plate(alloy, 0, h + 0.156, i * 0.041, r * 1.791, 0.044, 0.023)
        } else if (skylight) {
          // A raised lantern projects through the snow drift. Split the
          // glazing into short heated panes clamped between mullions.
          const k = halfRidge * w * 1.752
          plate(steel, 0, h + 0.037, 0, k, 0.129, d * 0.803, 0.061, 0.012)
          plate(pane, 0, h + 0.117, 0, k - 0.103, 0.061, d * 0.742, 0.044, 0.012)
          for (const t of sides) {
            plate(shell, (k / 2 - 0.039) * t, h + 0.126, 0, 0.071, 0.094, d * 0.734, 0.027)
            ledStrip(0, h + 0.078, t * d * 0.402, k * 0.547, warm, 0.019)
          }
          const n = form === 'archive' ? 5 : 3
          for (let i = 0; i <= n; i++)
            plate(alloy, 0, h + 0.144, (i / n - 0.5) * 0.723 * d, k - 0.056, 0.043, 0.036)
        } else if (shelter) {
          // A high contrast rescue marking is visible to approaching aircraft.
          plate(steel, 0, h + 0.044, 0, 0.772, 0.109, 0.79, 0.088, 0.022)
          plate(shell, 0, h + 0.109, 0, 0.699, 0.046, 0.724, 0.072)
          plate(ice, 0, h + 0.136, 0, 0.158, 0.026, 0.526)
          for (const t of sides) {
            plate(ice, t * 0.172, h + 0.137, 0, 0.192, 0.025, 0.158)
            for (const k of sides) drum(warm, t * 0.278, h + 0.139, k * 0.279, 0.029, 0.044, 0.024, 8)
          }
          for (const t of sides) {
            plate(steel, 0, h + 0.038, t * 0.688, 0.399, 0.103, 0.487, 0.034, 0.017)
            for (let j = -2; j <= 2; j++)
              plate(signal, 0, h + 0.104, t * 0.688 + j * 0.082, 0.308, 0.037, 0.034)
          }
        } else if (form === 'gate') {
          plate(steel, 0, h + 0.051, 0, w * 0.162, 0.122, 0.687, 0.047)
          antenna(0, h + 0.099, 0, 0.611)
          for (const s of sides) {
            drum(trim, 0, h + 0.119, s * 0.214, 0.077, 0.047, 0.072, 10)
            drum(led, 0, h + 0.176, s * 0.214, 0.058, 0.117, 0.046, 10)
            beam(signal, [s * w * 0.051, h + 0.111, 0], [0, h + 0.359, 0], 0.044)
          }
        } else if (form !== 'hall') {
          plate(steel, 0, h + 0.019, 0, w * 0.185, 0.038, d * 0.726, 0.034, 0.009)
          for (let j = -3; j <= 3; j++) {
            plate(j === 2 ? signal : shell, 0, h + 0.042, j * d * 0.09, w * 0.156, 0.022, d * 0.077, 0.011)
            for (const k of sides) drum(trim, k * w * 0.079, h + 0.054, j * d * 0.09, 0.012, 0.009, 0.011, 6)
          }
        }
        for (const t of sides) {
          local(
            0.376 * w * t,
            h * 0.428,
            0,
            () => {
              if (extract || shelter) {
                for (const j of [-0.341, -0.115, 0.115, 0.341]) {
                  plate(steel, 0, 0, d * j, w * 0.187, 0.047, 0.071, 0.022)
                  plate(shelter ? body : signal, 0, 0.033, d * j, w * 0.14, 0.034, 0.054, 0.011)
                }
                plate(alloy, w * 0.089, 0.011, 0, 0.031, 0.038, d * 0.774)
                return
              }
              if (skylight) {
                plate(enamel, 0, 0, 0, w * 0.201, 0.049, d * 0.422, 0.034, 0.011)
                for (let j = -1; j <= 1; j++) {
                  plate(shell, j * w * 0.062, 0.034, 0, w * 0.053, 0.03, d * 0.373, 0.016)
                  plate(alloy, j * w * 0.062, 0.052, d * 0.12, w * 0.033, 0.024, 0.032)
                }
                return
              }
              plate(gap, 0, 0, 0, 0.184, 0.034, d * 0.475, 0.027)
              for (const s of sides) {
                for (const k of sides) drum(steel, k * 0.052, 0.005, s * d * 0.316, 0.017, 0.038, 0.014, 6)
                plate(enamel, 0, 0.009, s * d * 0.42, 0.204, 0.021, 0.029)
              }
              for (let j = -3; j <= 3; j++) plate(trim, 0, 0.027, j * d * 0.062, 0.156, 0.039, d * 0.021)
            },
            0,
            0,
            -t * Math.atan((h * 0.76) / (w * 0.22)),
          )
        }
        for (const t of sides) hinge(t * w * 0.319, h * 0.107, d / 2, 0.063, signal)
        return
      }
      const sweep = (sky ? 0.236 : 0.14) * [1, 0.837, 1.219, 0.756][variant]
      if (sky) {
        // Gold leading edge with a suspended jade insert.
        pairs(w * 0.405, d * 0.418, (u, v) =>
          local(u, 0.166, v, () => {
            const s = Math.sign(u),
              t = Math.sign(v)
            beam(trim, [0, 0, 0], [0.064 * w * s, 0.196, 0.044 * d * t], 0.05)
            gem(signal, 0.062 * w * s, 0.201, 0.043 * d * t, 0.049, 0.129, 0.049)
          }),
        )
      }
      function perimeter(v, i, dy) {
        const edge = (i + 40) % 40,
          k = Math.floor(edge / 10),
          t = (edge % 10) * 0.2 - 1
        const a = [t, 1, -t, -1][k],
          b = [1, -t, -1, t][k]
        return [
          a * w * (0.5 - v * (sky ? 0.39 : 0.3)),
          dy + h * (0.49 * v + 0.51 * v * v) + sweep * (1 - v) * Math.pow(t, 4),
          b * d * (0.5 - 0.446 * v),
        ]
      }
      const tiers = [0, 0.32, 0.72, 1]
      for (let i = 0; i < 40; i++) {
        const edge = (v, dy) => perimeter(v, i, dy),
          next = (v, dy) => perimeter(v, i + 1, dy)
        for (let k = 0; k < 3; k++) {
          const a = tiers[k],
            b = tiers[k + 1]
          quad(k === 2 && i % 10 === 4 ? enamel : shell, edge(a, 0), next(a, 0), next(b, 0), edge(b, 0))
          // Segmented foil inlays sit just above the folded panel. Sample
          // the existing surfaces rather than projecting flat strips into them.
          if (k === 1 && w > 1.01) {
            beam(enamel, edge(a, 0.004), next(a, 0.004), 0.014)
            if (i % 10 === 2 || i % 10 === 7) {
              const count = variant === 3 ? 6 : 4
              for (let j = 0; j < count; j++) {
                const v = (j + 1) / (count + 1)
                const at = edge(a, 0.013).map((x, c) => x * (1 - v) + edge(b, 0.013)[c] * v)
                const end = next(a, 0.013).map((x, c) => x * (1 - v) + next(b, 0.013)[c] * v)
                beam(j === 1 && variant === 1 ? trim : steel, at, end, 0.018)
              }
            }
          }
          if (i % 2 === 0)
            beam(
              i % 10 === 0 ? trim : steel,
              edge(a, 0.008),
              edge(b, 0.008),
              i % 10 === 0 ? 0.044 : 0.021,
              0.025,
            )
        }
        quad(
          i % 10 === 4 || i % 10 === 5 ? led : trim,
          edge(0, -0.047),
          next(0, -0.047),
          next(0, 0),
          edge(0, 0),
        )
        quad(steel, edge(0, -0.12), next(0, -0.12), next(0, -0.047), edge(0, -0.047))
        if (i % 10 === 1 || i % 10 === 9) {
          const [u, v, q] = edge(0, -0.047)
          local(
            u,
            v,
            q,
            () => {
              plate(enamel, 0, -0.019, -0.014, 0.069, 0.127, 0.056, 0.014)
              bolt(0, -0.016, 0.018, 0.021, trim)
            },
            (Math.floor(i / 10) * PI) / 2,
          )
        }
        if (w > 1.26 && i % 5 === 0) {
          const [u, v, q] = edge(0.32, 0.023)
          drum(trim, u, v, q, 0.027, 0.029, 0.022, 6)
        }
        tri(steel, [0, -0.104, 0], next(0, -0.12), edge(0, -0.12))
        tri(trim, [0, h, 0], edge(1, 0), next(1, 0))
      }
      const ridge = w * (sky ? 0.34 : 0.56)
      if (sky && (form === 'pavilion' || (form === 'hall' && w < 2) || form === 'store')) {
        // Wind harp. The swept arms and tuning bridges are carried by the
        // ridge, with a separate string to each bridge pin.
        local(0, h + 0.078, 0, () => {
          const span = w * 0.303
          for (const t of sides) {
            beam(trim, [0, 0.017, 0], [span * 0.655 * t, 0.18, 0], 0.056, 0.083)
            beam(trim, [span * 0.645 * t, 0.171, 0], [span * t, 0.474, 0], 0.073, 0.074)
            beam(enamel, [span * 0.271 * t, 0.132, 0], [span * 0.972 * t, 0.393, 0], 0.051)
            gem(signal, span * t, 0.474, 0, 0.056, 0.091, 0.048)
            for (let i = 0; i < 3; i++) {
              const height = 0.201 + 0.071 * i
              tube(
                champagne,
                [t * span * (0.647 + 0.078 * i), height, 0],
                [0.019 * t, height, 0],
                0.011,
                0.011,
                6,
              )
            }
          }
          drum(steel, 0, 0.194, 0, 0.034, 0.427, 0.041, 8)
          drum(trim, 0, 0.406, 0, 0.102, 0.067, 0.062, 8)
          if (form === 'pavilion') anemometer()
          else gem(led, 0, 0.527, 0, 0.097, 0.167, 0.094)
        })
      } else if (river && ['pavilion', 'house', 'shop', 'yard'].includes(form) && w > 1.252) {
        // Ribbed gutters on the rear eave run to two rain chains.
        for (const t of sides) {
          for (let j = 0; j < 4; j++)
            beam(trim, perimeter(0, 25 + t * j, -0.074), perimeter(0, 25 + t * (j + 1), -0.074), 0.053, 0.083)
          const [u, v, q] = perimeter(0, 25 + t * 4, -0.074)
          local(u, v, q, () => {
            const drop = form === 'pavilion' ? 1.465 : y - 0.486
            tube(alloy, [0, 0, 0], [0, -drop, 0], 0.019, 0.019, 8)
            for (let i = 0; i < 7; i++)
              drum(i === 0 ? steel : trim, 0, (-drop * i) / 7, 0, 0.024, 0.061, 0.054, 8)
            drum(steel, 0, -drop, 0, 0.084, 0.071, 0.11, 10)
            const reach = form === 'pavilion' ? 0.423 : form === 'yard' ? 0.571 : 0.286
            circuit(
              steel,
              [
                [0, -drop, 0],
                [0, -drop - 0.087, 0.122],
                [t * 0.117, -drop - 0.087, reach],
                [t * 0.117, 0.218 - v - y, reach],
              ],
              0.042,
            )
          })
        }
      }
      // Pressed corner sockets carry different field equipment by trim.
      if (!sky && Math.min(w, d) > 1.176) {
        pairs(0.471 * w, 0.465 * d, (u, v) => {
          plate(enamel, u, sweep - 0.108, v, 0.091, 0.126, 0.099, 0.021)
          if (variant === 0) drum(trim, u, sweep - 0.195, v, 0.034, 0.061, 0.039, 8)
          if (variant === 1) bell(u, sweep - 0.129, v, 0.359)
          if (variant === 2) {
            drum(steel, u, sweep - 0.237, v, 0.05, 0.148, 0.043, 8)
            drum(warm, u, sweep - 0.34, v, 0.042, 0.069, 0.041, 8)
          }
          if (variant === 3) gem(signal, u, sweep - 0.195, v, 0.06, 0.116, 0.067)
        })
      }
      plate(steel, 0, h + 0.025, 0, ridge, 0.075, 0.135, 0.036)
      plate(trim, 0, h + 0.07, 0, ridge * 0.93, 0.035, 0.116, 0.025)
      plate(enamel, 0, h + 0.095, 0, ridge * 0.637, 0.031, 0.091, 0.016)
      for (let j = -2; j <= 2; j++)
        plate(j === 0 ? led : alloy, j * ridge * 0.103, h + 0.113, 0, ridge * 0.043, 0.012, 0.076)
      for (const t of sides) {
        plate(steel, 0, -0.062, t * d * 0.498, w * 0.244, 0.099, 0.047, 0.011)
        ledStrip(0, -0.051, t * d * 0.5, w * 0.182, led, 0.025)
      }
      for (const s of sides) {
        beam(signal, [s * ridge * 0.335, h + 0.041, 0], [s * ridge * 0.61, h + 0.145, 0], 0.076, 0.057)
        if (sky) {
          for (const t of sides) {
            tube(
              trim,
              [w * 0.482 * s, sweep, 0.482 * d * t],
              [w * 0.482 * s, sweep - 0.337, 0.482 * d * t],
              0.009,
            )
            drum(trim, w * 0.482 * s, sweep - 0.35, 0.482 * d * t, 0.049, 0.112, 0.018, 8)
          }
        }
      }
    })
  }
  function portal(x, y, z, w = 0.6, h = 0.9) {
    local(x, y, z, () => {
      plate(steel, 0, h * 0.5, 0, w, h, 0.108, 0.034, 0.02)
      plate(pane, 0, h * 0.476, 0.053, w * 0.78, h * 0.85, 0.058, 0.024)
      for (const s of sides) {
        plate(trim, s * w * 0.41, h * 0.463, 0.081, 0.031, h * 0.846, 0.079)
        plate(body, s * w * 0.173, h * 0.255, 0.09, w * 0.31, h * 0.395, 0.042, 0.016)
        // Pocket door rails, service release, keyed lock and kick plate.
        for (const j of [0.232, 0.722]) {
          plate(steel, s * w * 0.431, h * j, 0.119, 0.066, 0.123, 0.044, 0.009)
          bolt(s * w * 0.431, h * j, 0.139, 0.014, trim)
        }
        plate(enamel, s * w * 0.18, h * 0.135, 0.116, w * 0.273, h * 0.087, 0.029, 0.011)
        plate(steel, s * w * 0.107, h * 0.371, 0.125, 0.039, h * 0.149, 0.039, 0.01)
        plate(trim, s * w * 0.107, h * 0.378, 0.15, 0.021, h * 0.079, 0.036)
        beam(alloy, [s * w * 0.343, h * 0.792, 0.081], [s * w * 0.211, h * 0.872, 0.081], 0.021)
        ledStrip(s * w * 0.17, h * 0.625, 0.084, w * 0.155, warm, 0.026)
      }
      plate(steel, 0, h * 0.52, 0.094, 0.028, h * 0.78, 0.049)
      plate(shell, 0, h, 0.016, w + 0.13, 0.112, 0.232, 0.047, 0.022)
      ledStrip(0, h, 0.131, w * 0.56)
      stripes(0, h * 0.054, 0.118, w * 0.548, 0.035, 6, trim)
      for (const s of sides) bolt(s * w * 0.416, h, 0.134, 0.018, trim)
    })
  }
  function ribbon(x, y, z, w, h, div = 5) {
    plate(steel, x, y, z, w, h, 0.062, 0.021)
    plate(form === 'arena' ? glass : pane, x, y, z + 0.028, w - 0.074, h - 0.068, 0.032)
    for (let i = 1; i < div; i++) plate(trim, x + w * (i / div - 0.5), y, z + 0.052, 0.025, h - 0.045, 0.035)
    plate(body, x, y + h * 0.54, z + 0.031, w + 0.058, 0.05, 0.146, 0.014)
    plate(shell, x, y - h * 0.5, z + 0.016, w + 0.027, 0.06, 0.11, 0.022)
    ledStrip(x, y + h * 0.25, z + 0.046, w * 0.76, warm, 0.016)
  }
  // Rear loading shutters run between two guide rails. Recess the first
  // leaf behind the threshold so it does not sit proud of the door guides.
  function shutter(x, y, z, w, h) {
    local(x, y, z, () => {
      cover(steel, 0, h * 0.5, 0, w, h, 0.045)
      const n = Math.ceil(h / 0.112)
      for (let i = 0; i < n; i++)
        plate(i === 0 ? trim : enamel, 0, ((i + 0.5) * h) / n, 0.03, w - 0.061, (0.89 * h) / n, 0.034)
      for (const t of sides) {
        plate(alloy, t * (w * 0.5 - 0.021), h * 0.51, 0.053, 0.043, h * 0.958, 0.066, 0.01)
        plate(signal, t * (w * 0.5 - 0.021), h * 0.136, 0.087, 0.031, h * 0.185, 0.017)
      }
      cover(body, 0, h, 0.054, w + 0.087, 0.118, 0.152)
      plate(steel, 0, h * 0.188, 0.059, w * 0.364, 0.069, 0.036, 0.013)
      plate(trim, 0, h * 0.188, 0.083, w * 0.229, 0.029, 0.023)
      ledStrip(0, h, 0.134, w * 0.52, led, 0.022)
    })
  }

  // Flanged transmission with a toothed reduction wheel, rim bolts,
  // radial webs and a hexagonal coupling. Shaft points outwards (+Z).
  function gearbox(x, y, z, r, rpm) {
    local(
      x,
      y,
      z,
      () => {
        drum(steel, 0, 0, 0, 1, 0.305, 0.956, 20)
        drum(gap, 0, 0.157, 0, 0.877, 0.098, 0.86, 20)
        drum(alloy, 0, 0.247, 0, 0.176, 0.122, 0.171, 12)
        rotor(rpm, () =>
          local(0, 0.072, 0, () => {
            band(trim, 0.782, 0.242, 0.078, 0.117, 20)
            radial(16, 0.826, 0.244, () => plate(alloy, 0, 0, 0, 0.126, 0.097, 0.133))
            radial(6, 0.535, 0.257, () => plate(shell, 0, 0, 0, 0.154, 0.129, 0.529))
            drum(body, 0, 0.278, 0, 0.395, 0.251, 0.33, 12)
            drum(trim, 0, 0.386, 0, 0.274, 0.117, 0.253, 12)
            drum(steel, 0, 0.471, 0, 0.146, 0.117, 0.148, 6)
            drum(gap, 0, 0.53, 0, 0.079, 0.046, 0.08, 6)
            plate(signal, 0, 0.327, 0.578, 0.071, 0.022, 0.226)
          }),
        )
      },
      0,
      PI / 2,
      0,
      r,
    )
  }
  function cabinServices(w, h, door) {
    if (form === 'hall') return hallServices()
    if (form === 'gate') {
      ribbon(0, h * 0.487, 0, w * 0.697, h * 0.513, dune ? 3 : 5)
      return
    }
    if (form === 'house') {
      if (!door) {
        turbine(0, 0.56 * h, 0.006, 0.193)
        vents(0, h * 0.194, 0, 0.289, h * 0.127, 3)
        return
      }
      ribbon(0, h * 0.587, 0, w * 0.658, h * 0.369, 4)
      // Return manifold from the heat pump on the annex.
      loom(-w * 0.301, h * 0.131, -0.02, w * 0.485, h * 0.113)
      hatch(w * 0.244, h * 0.228, 0, 0.238, 0.183, shell)
    } else if (form === 'shop') {
      shutter(0.105 * w, 0.071, -0.003, 0.424 * w, 0.71 * h)
      cover(steel, -0.234 * w, 0.503 * h, 0, 0.227 * w, 0.603 * h, 0.076)
      turbine(-0.234 * w, 0.632 * h, 0.047, 0.173)
      monitor(-0.234 * w, 0.433 * h, 0.046, 0.29, 0.116)
      vents(-0.234 * w, 0.293 * h, 0.045, 0.271, 0.107, 3)
    } else if (form === 'mill') {
      // Drive access on the unguarded side of the grinding/sawing room.
      gearbox(-0.143 * w, 0.533 * h, 0.052, 0.388, snow ? 12 : -3)
      hatch(0.23 * w, 0.552 * h, 0, 0.236 * w, 0.526 * h, shell)
      stripes(0.222 * w, 0.438 * h, 0.05, 0.306, 0.079, 4)
      loom(-0.21 * w, 0.328 * h, -0.027, 0.451 * w, -0.168 * h)
    } else if (form === 'shrine') {
      // Backlit oculus under a raised frame.
      local(
        0,
        h * 0.545,
        0,
        () => {
          drum(steel, 0, 0, 0, 0.36, 0.079, 0.337, 24)
          band(trim, 0.321, 0.051, 0.036, 0.077, 24)
          drum(pane, 0, 0.039, 0, 0.294, 0.044, 0.291, 24)
          radial(sky ? 8 : dune ? 6 : 4, 0.181, 0.074, () => plate(trim, 0, 0, 0, 0.022, 0.03, 0.267), PI / 4)
          band(trim, 0.188, 0.074, 0.022, 0.033, 24)
          drum(led, 0, 0.076, 0, 0.081, 0.046, 0.059, 8)
        },
        0,
        PI / 2,
      )
      for (const s of sides) plate(enamel, w * 0.316 * s, 0.513 * h, 0.01, 0.06, 0.645 * h, 0.063, 0.012)
    } else if (form === 'archive') {
      if (door) shutter(0.093 * w, 0.041, 0, 0.389 * w, h * 0.713)
      else ribbon(0.093 * w, 0.541 * h, 0, 0.421 * w, 0.416 * h, 3)
      for (let i = 0; i < 3; i++)
        hatch(-0.219 * w, h * (0.25 + i * 0.217), 0, 0.19 * w, 0.188 * h, i === 0 ? shell : body)
    } else {
      ribbon(-w * 0.096, h * 0.592, 0, w * 0.513, h * 0.339, 5)
      for (const s of sides) vents(w * (-0.096 + s * 0.134), h * 0.244, 0, w * 0.223, 0.18, 4)
      ladder(w * 0.28, 0.067, -0.009, h * 0.918)
    }
  }
  // Bays away from the machinery get daylight through rain shutters,
  // a deep sun screen, a warm air gap or three glazed windbreaks.
  function readingBay(w, h) {
    if (sky) {
      for (let i = -1; i <= 1; i++) {
        const a = i * w * 0.321,
          b = i ? h * 0.837 : h
        local(
          a,
          0,
          0.034,
          () => {
            plate(shell, 0, 0, 0, w * 0.291, 0.091, b, 0.094)
            plate(pane, 0, 0.05, 0, w * 0.253, 0.039, b - 0.047, 0.083)
          },
          0,
          PI / 2,
        )
        plate(trim, a, 0, 0.112, 0.019, b - 0.028, 0.023)
        plate(trim, a, 0.183 * h, 0.114, 0.26 * w, 0.023, 0.029)
      }
    } else if (dune) {
      cover(steel, 0, 0, 0.035, w, h, 0.096, 0.098)
      cover(pane, 0, 0, 0.082, w - 0.065, h - 0.063, 0.032, 0.078)
      for (const s of sides) {
        plate(trim, 0, s * h * 0.463, 0.117, w, 0.046, 0.234, 0.013)
        for (let i = -1; i <= 1; i++)
          beam(
            body,
            [(i * 0.281 - s * 0.139) * w, -h * 0.47, 0.173],
            [(i * 0.281 + s * 0.139) * w, h * 0.47, 0.173],
            0.039,
          )
      }
      for (const s of sides) plate(shell, s * w * 0.471, 0, 0.098, 0.047, h, 0.177)
    } else if (snow) {
      cover(steel, 0, 0, 0.061, w, h, 0.155, 0.118)
      cover(pane, 0, 0, 0.142, w - 0.063, h - 0.086, 0.043, 0.085)
      for (let i = -1; i <= 1; i++) plate(trim, i * w * 0.234, 0, 0.165, 0.033, h * 0.971, 0.047, 0.007)
      plate(ice, 0, h * 0.522, 0.105, w + 0.031, 0.061, 0.253, 0.039, 0.016)
      for (const s of sides) bolt(s * w * 0.439, -h * 0.278, 0.138, 0.018)
    } else {
      ribbon(0, 0, 0.021, w, h, 3 + variant)
      for (const s of sides) {
        const x = w * s * 0.365
        beam(trim, [x, -h * 0.174, 0.035], [x, h * 0.315, 0.246], 0.036)
        plate(shell, x, -h * 0.004, 0.091, w * 0.155, h * 0.891, 0.055)
        for (let i = -2; i <= 2; i++) plate(trim, x, h * 0.147 * i, 0.121, w * 0.139, 0.019, 0.024)
      }
      local(0, h * 0.423, 0.163, () => plate(shell, 0, 0, 0, w + 0.061, 0.045, 0.279, 0.033), 0, 0.288)
    }
  }

  function shrineWindows(side) {
    if (river) {
      for (const t of sides)
        local(
          0.192 * t,
          0.734,
          0.013,
          () => {
            drum(steel, 0, 0, 0, 0.195, 0.134, 0.187)
            drum(pane, 0, 0.075, 0, 0.152, 0.042, 0.149)
            band(trim, 0.163, 0.101, 0.029, 0.063, 16)
            radial(6, 0.164, 0.135, () => drum(alloy, 0, 0, 0, 0.016, 0.023, 0.015, 6))
          },
          0,
          PI / 2,
        )
      plate(shell, 0, 0.477, 0.056, 0.824, 0.092, 0.174, 0.016)
      for (let i = -2; i <= 2; i++) tube(trim, [i * 0.139, 0.666, 0.126], [i * 0.139, 1.027, 0.126], 0.012)
      plate(steel, 0, 1.039, 0.096, 0.796, 0.053, 0.192, 0.013)
    } else if (dune) {
      ribbon(0, 0.734, 0.019, 0.679, 0.473, 3)
      for (let i = 0; i < 4; i++) {
        const y = 0.637 + i * 0.119
        local(0, y, 0.137, () => plate(trim, 0, 0, 0, 0.697, 0.031, 0.106), 0, 0.218)
      }
      for (const t of sides) plate(body, 0.348 * t, 0.758, 0.107, 0.067, 0.582, 0.247, 0.014)
      circuit(
        trim,
        [
          [0, 0.397, 0.011],
          [0, 0.409, 0.131],
          [-side * 0.364, 0.409, 0.131],
          [-side * 0.742, 0.849, 0.058],
        ],
        0.043,
      )
    } else if (snow) {
      cover(steel, 0, 0.755, 0.067, 0.765, 0.578, 0.175, 0.069)
      cover(pane, 0, 0.756, 0.156, 0.656, 0.475, 0.053, 0.03)
      for (let i = -1; i <= 1; i++) plate(trim, i * 0.168, 0.749, 0.194, 0.029, 0.511, 0.05, 0.008)
      plate(ice, 0, 1.039, 0.086, 0.847, 0.093, 0.297, 0.044, 0.021)
      stripes(0, 0.492, 0.156, 0.52, 0.063, 5)
    } else {
      for (let i = -2; i <= 2; i++) {
        const h = 0.651 - 0.114 * Math.abs(i),
          x = i * 0.148
        cover(enamel, x, 0.707, 0.035, 0.133, h, 0.11, 0.047)
        cover(pane, x, 0.712, 0.093, 0.092, h - 0.085, 0.023, 0.034)
        plate(trim, x, 0.688 + h * 0.279, 0.112, 0.117, 0.044, 0.044)
      }
      for (const t of sides) {
        beam(trim, [t * 0.321, 1.266, 0.038], [t * 0.321, 1.169, 0.216], 0.049)
        bell(t * 0.321, 1.193, 0.195, 0.43)
      }
    }
  }
  function cabin(x, y, z, w, h, d, door = true) {
    local(x, y, z, () => {
      plate(steel, 0, h / 2, 0, w, h, d, 0.146)
      plate(body, 0, h * 0.454, 0, w + 0.029, h * 0.778, d + 0.028, 0.14, 0.026)
      for (const s of sides) {
        local(
          (s * w) / 2,
          0,
          0,
          () => {
            // The archive's sealed side stacks occupy the full wall.
            if (form === 'archive' && s === 1 && !sky && (door || snow)) return
            if (form === 'shrine') shrineWindows(s)
            else if (s === -1 && (form === 'house' || form === 'archive'))
              local(0, h * 0.578, 0, () => readingBay(d * 0.673, h * 0.397))
            else ribbon(0, h * 0.58, 0.02, d * 0.676, h * 0.393, 3 + variant)
            for (const k of sides) {
              plate(steel, k * d * 0.239, h * 0.194, 0.017, 0.013, h * 0.247, 0.018)
              plate(steel, k * d * 0.362, h * 0.515, 0.017, 0.013, h * 0.664, 0.019)
              plate(alloy, k * 0.374 * d, h * 0.795, 0.034, 0.072, 0.068, 0.04, 0.008)
              bolt(k * 0.374 * d, h * 0.795, 0.052, 0.015)
              if (d > 0.922) hatch(k * d * 0.298, h * 0.198, 0.017, d * 0.112, h * 0.194, body)
            }
            plate(trim, 0, h * 0.846, 0.021, d * 0.774, 0.026, 0.021)
            if (h > 0.787) {
              for (let i = -3; i <= 3; i++)
                plate(i === -2 ? led : cable, i * 0.073 * d, h * 0.906, 0.007, 0.039, 0.026, 0.019)
            }
            vents(0, h * 0.195, 0.023, d * 0.425, h * 0.163, 3)
          },
          (s * PI) / 2,
        )
        for (const t of sides) {
          plate(shell, s * (w / 2 - 0.12), h * 0.5, t * (d / 2 - 0.063), 0.128, h * 0.99, 0.165, 0.036, 0.016)
          plate(trim, s * (w / 2 - 0.12), h * 0.2, t * (d / 2 - 0.07), 0.15, 0.066, 0.194, 0.027)
        }
      }
      if (door) {
        portal(0, 0, d / 2 + 0.028, w * 0.34, h * 0.866)
        for (const s of sides) ribbon(s * w * 0.305, h * 0.565, d / 2 + 0.019, w * 0.173, h * 0.424, 2)
      } else ribbon(0, h * 0.529, d / 2 + 0.02, w * 0.743, h * 0.477, 6)
      local(0, 0, -d / 2 - 0.02, () => cabinServices(w, h, door), PI)
      if (door) {
        for (const s of sides) {
          hatch(s * w * 0.308, h * 0.189, d / 2 + 0.019, w * 0.173, h * 0.198)
          plate(steel, s * w * 0.31, h * 0.811, d / 2 + 0.018, w * 0.176, 0.017, 0.026)
        }
        monitor(w * 0.303, h * 0.723, d / 2 + 0.094, w * 0.137, h * 0.087)
      }
      plate(steel, 0, h, 0, w + 0.106, 0.131, d + 0.112, 0.161, 0.022)
      plate(trim, 0, h + 0.062, 0, w + 0.069, 0.041, d + 0.086, 0.154)
    })
  }
  function craneLeg(x, y, z, h, r = 0.153) {
    plate(steel, x, y + h / 2, z, r, h, r, 0.031)
    for (const k of [0.085, 0.85]) {
      plate(body, x, y + h * k, z, r * 1.37, 0.19, r * 1.34, 0.038, 0.017)
      plate(trim, x, y + h * k + 0.095, z, r * 1.46, 0.03, r * 1.42, 0.031)
    }
    plate(signal, x, y + h * 0.474, z + r / 2, 0.048, h * 0.48, 0.03)
    if (h > 0.557) {
      for (const k of [0.085, 0.85]) {
        plate(steel, x, y + h * k, z + r * 0.681, r * 0.879, 0.084, 0.026, 0.006)
        bolt(x, y + h * k, z + r * 0.681 + 0.016, 0.021, trim)
      }
      if (h > 1.07) {
        plate(cable, x + r * 0.49, y + h * 0.521, z, 0.026, h * 0.531, 0.041)
        for (const k of [0.232, 0.663]) plate(trim, x, y + h * k, z, r * 1.094, 0.026, r * 1.209, 0.021)
      }
    }
  }
  function bell(x, y, z, s = 1) {
    local(
      x,
      y,
      z,
      () => {
        drum(trim, 0, -0.113, 0, 0.012, 0.25, 0.013, 6)
        lathe(
          trim,
          0,
          0,
          [
            [-0.58, 0.202],
            [-0.54, 0.214],
            [-0.5, 0.154, shell],
            [-0.34, 0.129],
            [-0.265, 0.112],
            [-0.231, 0.059],
          ],
          12,
        )
        gem(warm, 0, -0.603, 0, 0.051)
      },
      0,
      0,
      0,
      s,
    )
  }
  function chisel(x, y, z, s = 1, angle = 0) {
    local(
      x,
      y,
      z,
      () => {
        const tip = [0, -0.36, 0]
        const edges = [
          [0, 0, 0.055],
          [0.105, 0, 0],
          [0, 0, -0.055],
          [-0.105, 0, 0],
        ]
        for (let i = 0; i < 4; i++) {
          const a = edges[i],
            b = edges[(i + 1) % 4]
          tri(i % 2 ? alloy : body, tip, b, a)
          quad(i % 2 ? alloy : body, a, b, [b[0] * 1.24, 1.12, b[2]], [a[0] * 1.24, 1.12, a[2]])
        }
        ledStrip(0, 0.59, 0.053, 0.019, led, 0.97)
        plate(trim, 0, 1.13, 0, 0.69, 0.092, 0.15, 0.034, 0.015)
        for (const t of sides) beam(trim, [t * 0.24, 1.13, 0], [t * 0.39, 1.24, 0], 0.076)
        drum(steel, 0, 1.38, 0, 0.067, 0.461, 0.068, 8)
        for (let i = 0; i < 5; i++) drum(signal, 0, 1.218 + i * 0.078, 0, 0.071, 0.019, 0.071, 8)
        gem(trim, 0, 1.66, 0, 0.095, 0.12, 0.095)
      },
      0,
      0,
      angle,
      s,
    )
  }
  function armillary(x, y, z, r = 0.8) {
    local(
      x,
      y,
      z,
      () => {
        // Concentric sleeves put each ring on its own pair of bearings.
        // Each polar link is above the entire sweep of the next ring.
        for (let i = 0; i < 3; i++) {
          const radius = 1 - i * 0.164
          const tilt = [1.287, -1.195, 0.543][i]
          const bearing = radius * sin(tilt)
          rotor([3, -6, 9][i], () =>
            local(
              0,
              0,
              0,
              () => {
                for (const t of sides) {
                  tube(trim, [0, -t * bearing, 0], [0, -t * bearing, t * radius * cos(tilt)], 0.017)
                  drum(steel, 0, -t * bearing, 0, 0.07, 0.099, 0.071, 12)
                  drum(trim, 0, -t * bearing, 0, 0.074, 0.034, 0.074, 12)
                }
                local(
                  0,
                  0,
                  0,
                  () => {
                    for (const t of sides) drum(steel, 0, 0, t * radius, 0.042, 0.137, 0.045, 10)
                    band(i === 1 ? trim : steel, radius, 0, 0.059, 0.102, 40)
                    band(i === 1 ? signal : trim, radius + 0.04, 0.017, 0.026, 0.032, 40)
                    radial(24, radius + 0.036, 0, (k) =>
                      plate(k % 6 ? body : led, 0, 0, 0, k % 6 ? 0.019 : 0.07, 0.115, 0.05),
                    )
                  },
                  0,
                  tilt,
                )
              },
              [0.263, 1.728, -0.541][i],
            ),
          )
        }
        tube(trim, [0, -1.21, 0], [0, 1.22, 0], 0.033)
        gem(led, 0, 0, 0, 0.281)
        for (const s of sides) gem(trim, 0, s * 1.121, 0, 0.082)
      },
      0,
      0,
      0,
      r,
    )
  }

  // Devices for the waterworks, harbour and processing halls.
  function motor(x, y, z, r, h, fan = false) {
    local(x, y, z, () => {
      lathe(
        steel,
        0,
        0,
        [
          [0, r],
          [0.11 * h, r, body],
          [0.16 * h, r * 0.82, shell],
          [h * 0.68, r * 0.82, trim],
          [h * 0.73, r],
          [h * 0.88, r, body],
          [h, r * 0.8],
        ],
        16,
      )
      if (fan) {
        // Axial discharge is used only on exposed pump housings.
        local(0, h + r * 0.106, 0, () => turbine(0, 0, 0, r * 0.703), 0, -PI / 2)
        for (const s of sides) plate(alloy, 0, h + r * 0.469, s * r * 0.285, r * 1.495, 0.018, 0.021)
        for (const s of sides) plate(trim, s * r * 0.712, h + r * 0.226, 0, 0.029, r * 0.551, r * 0.761, 0.012)
      } else {
        drum(gap, 0, h + 0.006, 0, r * 0.66, 0.018, r * 0.66, 16)
        for (let i = -2; i <= 2; i++)
          plate(alloy, 0, h + 0.018, i * r * 0.224, r * (1.16 - 0.14 * Math.abs(i)), 0.022, r * 0.065)
      }
      radial(8, r * 0.8, h * 0.413, (i) => plate(i % 2 ? trim : steel, 0, 0, 0, r * 0.14, h * 0.51, r * 0.125))
      band(led, r * 0.857, h * 0.61, r * 0.075, 0.026, 16)
      band(steel, r * 0.854, h * 0.235, r * 0.118, h * 0.044, 16)
      radial(8, r * 0.984, h * 0.798, (i) => {
        plate(steel, 0, 0, 0, r * 0.414, h * 0.114, r * 0.111, 0.012)
        for (let j = -1; j <= 1; j++)
          plate(i % 3 ? trim : signal, r * 0.092 * j, 0, r * 0.06, r * 0.04, h * 0.081, 0.012)
      })
      if (r > 0.245) {
        // Dielectric boots insulate the supply lines from the rotor.
        radial(
          4,
          r * 0.809,
          h * 0.419,
          (i) => {
            cover(i % 2 ? shell : body, 0, 0, 0, r * 0.417, h * 0.297, 0.028, 0.026)
            for (const t of sides) bolt(0, t * h * 0.106, 0.015, 0.012, alloy)
            plate(steel, 0, 0, 0.022, r * 0.346, 0.047, 0.025)
          },
          PI / 8,
        )
        radial(8, r * 0.721, h * 0.995, () => drum(steel, 0, 0, 0, 0.015, 0.024, 0.012, 6))
      }
    })
  }
  function vane(x, y, z, r, n, rpm) {
    local(
      x,
      y,
      z,
      () => {
        band(steel, 0.965, 0, 0.066, 0.195, 48)
        band(trim, 0.97, 0.112, 0.045, 0.051, 48)
        // Tip fasteners stay with the rim; the blades sweep inside the shroud.
        radial(n, 0.97, 0.127, (i) => {
          plate(steel, 0, 0, 0, 0.191, 0.025, 0.084, 0.011)
          plate(i % 2 ? trim : led, 0, 0.019, 0.002, 0.113, 0.021, 0.048)
          for (const s of sides) drum(steel, s * 0.073, 0.022, -0.001, 0.013, 0.023, 0.014, 6)
        })
        rotor(rpm, () => {
          radial(n, 0, 0, (i) => {
            const base = [
              [0.025, -0.028, 0.16],
              [0.156, -0.036, 0.24],
              [0.039, -0.01, 0.84],
              [-0.136, 0.05, 0.891],
              [-0.195, 0.06, 0.77],
            ]
            base.reverse()
            const lo = base.map(([u, v, t]) => [u, v - 0.038, t])
            stitch(i % 3 ? body : panel, lo, base, true, true)
            beam(trim, [-0.01, 0, 0.18], [-0.149, 0.037, 0.872], 0.026)
            beam(enamel, [0.065, -0.026, 0.242], [-0.088, 0.051, 0.769], 0.031, 0.039)
            beam(signal, [-0.144, 0.059, 0.743], [0.014, -0.003, 0.789], 0.049, 0.035)
            for (let j = 0; j < 3; j++)
              plate(trim, 0.023 - j * 0.017, -0.004 + j * 0.008, 0.294 + j * 0.064, 0.117, 0.046, 0.019)
          })
          lathe(
            steel,
            0,
            0,
            [
              [-0.19, 0.186],
              [0.038, 0.236, trim],
              [0.108, 0.19, shell],
              [0.247, 0.131],
              [0.29, 0.043],
            ],
            20,
          )
          band(led, 0.145, 0.214, 0.027, 0.025, 20)
          band(steel, 0.107, 0.272, 0.033, 0.041, 20)
          radial(8, 0.181, 0.115, () => drum(alloy, 0, 0, 0, 0.015, 0.037, 0.015, 6))
        })
        radial(16, 0.979, 0.012, (i) => {
          plate(i % 4 ? trim : shell, 0, 0, 0, 0.062, 0.155, 0.063, 0.009)
          plate(steel, 0.077, 0, 0, 0.021, 0.15, 0.063)
        })
      },
      0,
      PI / 2,
      0,
      r,
    )
  }
  function reel(x, y, z, r, h, p, rpm, winding) {
    local(x, y, z, () => {
      drum(steel, 0, h * 0.5, 0, r * 0.284, h + 0.125, r * 0.284, 12)
      rotor(rpm, () => {
        if (winding) winding(r, h, p)
        else drum(p, 0, h * 0.5, 0, r * 0.815, h, r * 0.815, 20)
        for (const t of [0, h]) {
          drum(trim, 0, t, 0, r, 0.065, r, 24)
          drum(steel, 0, t, 0, r * 0.52, 0.117, r * 0.52, 12)
          radial(4, r * 0.754, t, () => plate(enamel, 0, 0, 0, r * 0.192, 0.078, r * 0.312))
        }
        if (!winding)
          for (let i = 1; i <= 6; i++) band(i % 2 ? alloy : p, r * 0.821, (h * i) / 7, 0.026, 0.024, 20)
      }, [0, h / 2, 0])
    })
  }
  function sail(x, y, z, r, h) {
    local(x, y, z, () => {
      const n = (dune ? 12 : 8) + [0, 2, 4, -2][variant]
      const edge = (k, v) => [
        sin((k * tau) / n) * r * (1 - 0.88 * v),
        v * v * h + v * 0.05 + (k % 2 ? 0.117 : 0) * (1 - v),
        cos((k * tau) / n) * r * (1 - 0.88 * v),
      ]
      for (let i = 0; i < n; i++) {
        const a = color('fabric', i % 2 ? primary : hull)
        for (let j = 0; j < 4; j++) {
          const u = j / 4,
            v = (j + 1) / 4
          const patch = [edge(i, u), edge(i + 1, u), edge(i + 1, v), edge(i, v)]
          quad(a, ...patch)
          quad(steel, ...patch.reverse().map(([x, y, z]) => [x, y - 0.017, z]))
          beam(trim, edge(i, u), edge(i, v), 0.034)
        }
        beam(steel, edge(i, 0), edge(i + 1, 0), 0.069)
        const [u, , v] = edge(i, 0)
        tube(trim, edge(i, 0), [u, -0.089, v], 0.013)
      }
      if (form === 'tent' && sky && r > 1) return
      drum(signal, 0, h + 0.055, 0, r * 0.143, 0.111, 0.058, n)
      antenna(0, h + 0.078, 0, 0.42)
    })
  }
  // Folded, solid leaves. The midrib can rise above the final tip, e.g. a date palm.
  function frond(p, length, rise, spread, arc = 0, rib = 0.024) {
    const h = rise * 0.52 + arc,
      z = length * 0.52
    const loop = [
      [spread, h, z],
      [0, h + rib, z],
      [-spread, h, z],
      [0, h - rib, z],
    ]
    for (let i = 0; i < 4; i++) {
      const a = loop[i],
        b = loop[(i + 1) % 4]
      tri(p, [0, 0, 0], b, a)
      tri(p, [0, rise, length], a, b)
    }
  }
  function rosette(x, y, z, count, r, h, spread, phase) {
    local(x, y, z, () =>
      radial(
        count,
        0,
        0,
        (i) => {
          frond(
            i % 3 ? leaf : bud,
            r * (1 + 0.18 * cos(i * 3)),
            h * (0.8 + 0.31 * sin(i * 2)),
            spread,
            h * 0.33,
            spread * 0.32,
          )
        },
        phase,
      ),
    )
  }
  function datePalm(x, z, h, phase) {
    const bark = color('wood', 0x8d4c2c)
    local(x, 0.477, z, () => {
      for (let i = 0; i < 9; i++)
        drum(i % 2 ? bark : color('wood', 0x6a381d), 0, (h * (i + 0.5)) / 9, 0, 0.069, h / 8.7, 0.095, 8)
      radial(
        12,
        0,
        h,
        (i) => {
          // Drooping outer leaves, upright inner crown and a lighter central rib.
          const reach = i % 2 ? 0.51 : 0.38,
            rise = i % 2 ? -0.18 : 0.118
          frond(i % 2 ? leaf : bud, reach, rise, 0.108, 0.143)
          beam(color('leaf', 0xc5ce61), [0, 0, 0], [0, 0.52 * rise + 0.164, reach * 0.52], 0.014)
          if (i % 2) return
          tube(bark, [0, -0.025, 0], [0, -0.094, 0.153], 0.018, 0.016, 5)
          for (let k = 0; k < 5; k++) {
            gem(
              color('leaf', k % 2 ? 0xe48829 : 0xb63915),
              0.044 * sin(2.4 * k),
              -0.111 - k * 0.039,
              0.153 + 0.031 * cos(k * 2.4),
              0.052,
              0.087,
              0.049,
            )
          }
        },
        phase,
      )
    })
  }
  function farmServices() {
    for (const s of sides) {
      local(
        s * 1.056,
        0.576,
        0.286,
        () => {
          plate(steel, 0, 0, 0.035, 0.392, 0.239, 0.099, 0.049, 0.019)
          cover(shell, 0, 0, 0.094, 0.357, 0.209, 0.036)
          if (s === 1) monitor(0, 0.009, 0.113, 0.283, 0.151)
          else vents(0, 0, 0.113, 0.273, 0.139, 4)
        },
        (s * PI) / 2,
      )
    }
    if (dune) {
      // Fold-out photovoltaic wings also shade the roots during irrigation.
      for (const s of sides) {
        const x = 0.792 * s
        beam(trim, [1.048 * s, 0.576, -0.866], [0.891 * s, 2.039, -0.831], 0.056)
        beam(steel, [0.935 * s, 1.826, -0.296], [0.891 * s, 2.039, -0.831], 0.082)
        beam(steel, [0.891 * s, 2.039, -0.831], [0.353 * s, 2.194, -0.324], 0.048)
        local(
          0.719 * s,
          2.147,
          -0.597,
          () => {
            plate(body, 0, 0, 0, 0.809, 0.078, 0.724, 0.052, 0.01)
            for (let j = -1; j <= 1; j++) {
              plate(glass, 0, 0.045, j * 0.215, 0.735, 0.042, 0.202, 0.016)
              for (const t of sides) plate(trim, t * 0.152, 0.067, j * 0.215, 0.009, 0.009, 0.195)
            }
            plate(steel, 0, -0.047, 0, 0.706, 0.037, 0.109, 0.016)
            plate(warm, 0, -0.068, 0, 0.527, 0.018, 0.047)
          },
          0,
          0.052,
          -s * 0.234,
        )
        plate(trim, x, 0.531, -0.513, 0.074, 0.099, 0.433, 0.019)
      }
      circuit(
        steel,
        [
          [-0.782, 0.496, -0.467],
          [-0.414, 0.506, 0.575],
          [-0.303, 0.506, 0.603],
        ],
        0.028,
      )
      circuit(
        steel,
        [
          [0.785, 0.51, -0.498],
          [0.487, 0.511, 0.246],
          [0.255, 0.507, 0.511],
        ],
        0.028,
      )
      local(-0.606, 0.504, 0.637, () => {
        plate(steel, 0, 0.107, 0, 0.398, 0.265, 0.416, 0.062, 0.016)
        plate(body, 0, 0.247, 0, 0.416, 0.066, 0.43, 0.051)
        plate(gap, 0, 0.279, 0, 0.313, 0.009, 0.327, 0.041)
        for (let j = -2; j <= 2; j++) plate(trim, j * 0.064, 0.292, 0, 0.022, 0.023, 0.29, 0.009)
        vents(0, 0.11, 0.211, 0.257, 0.149, 4)
      })
    } else if (river) {
      // Feed tray for the silkworms behind the raised mulberry bed.
      local(
        -0.637,
        0,
        -0.914,
        () => {
          for (const t of sides) plate(steel, t * 0.264, 0.819, 0, 0.059, 0.799, 0.068, 0.012)
          for (let j = 0; j < 3; j++) {
            const y = 0.743 + 0.229 * j
            plate(shell, 0, y, 0, 0.571, 0.061, 0.267, 0.032)
            plate(trim, 0, y + 0.034, 0.121, 0.541, 0.078, 0.032, 0.012)
            for (let i = -2; i <= 2; i++)
              gem(color('leaf', 0xffead3), i * 0.089, y + 0.081, 0.022, 0.049, 0.067, 0.087)
          }
          plate(body, 0, 1.383, 0, 0.659, 0.071, 0.337, 0.049)
          beam(trim, [-0.243, 1.202, 0], [-0.243, 1.385, 0], 0.033)
          beam(trim, [0.243, 1.202, 0], [0.243, 1.385, 0], 0.033)
          ledStrip(0, 1.38, 0.17, 0.411)
        },
        PI,
      )
      circuit(
        alloy,
        [
          [0.624, 0.544, -1.081],
          [0.944, 0.748, -1.081],
          [0.933, 1.678, -0.492],
          [0.932, 1.761, -0.278],
        ],
        0.029,
      )
      local(
        0.909,
        0.836,
        -0.958,
        () => {
          plate(steel, 0, -0.145, 0, 0.187, 0.564, 0.119, 0.029)
          meter(0, 0, 0.059, 0.131)
        },
        PI,
      )
    } else if (snow) {
      // Heated glazing has a bottom gasket and a segmented upper seal.
      for (const t of sides) {
        tube(trim, [0.946 * t, 1.235, -0.831], [0.946 * t, 1.235, 0.846], 0.036)
        for (const z of [-0.387, 0.384]) plate(led, 0.951 * t, 1.233, z, 0.083, 0.033, 0.409)
        for (const x of [0.482, 0.814])
          tube(
            steel,
            [t * x, 1.502 - (x - 0.641) * 0.709, -0.749],
            [t * x, 1.502 - (x - 0.641) * 0.709, 0.749],
            0.017,
          )
      }
    } else {
      for (const s of sides) {
        // Sampling lances at the end of each herb terrace.
        for (let i = 0; i < 3; i++) {
          const y = 0.455 + i * 0.164,
            z = 0.658 - i * 0.649
          tube(trim, [s * 0.931, y - 0.078, z], [s * 1.042, 0.556, z], 0.028)
          tube(alloy, [s * 0.923, y, z], [s * 0.923, y + 0.312, z], 0.019)
          local(s * 0.923, y + 0.331, z, () => {
            drum(steel, 0, 0, 0, 0.058, 0.124, 0.049, 8)
            drum(led, 0, 0.073, 0, 0.039, 0.05, 0.035, 8)
            drum(trim, 0, 0.106, 0, 0.051, 0.029, 0.04, 8)
          })
        }
      }
    }
  }
  function plantingBeds() {
    const soil = color('stone', dune ? 0xd49a50 : 0x604235)
    if (dune) {
      plate(enamel, 0, 0.323, 0, 2.003, 0.158, 1.976, 0.133, 0.022)
      plate(soil, 0, 0.418, 0, 1.926, 0.136, 1.912, 0.147, 0.025)
      for (const [x, z, h] of [
        [-0.565, -0.482, 1.034],
        [0.553, -0.463, 1.057],
        [-0.068, 0.505, 0.898],
      ]) {
        local(x, 0, z, () => {
          band(steel, 0.306, 0.485, 0.062, 0.073, 16)
          radial(4, 0.304, 0.533, () => plate(trim, 0, 0, 0, 0.124, 0.061, 0.091, 0.013))
          radial(3, 0.19, 0.47, (i) => rosette(0, 0, 0, 5, 0.142, 0.204, 0.045, i * 0.8))
        })
        datePalm(x, z, h, x)
      }
      // Harvest hopper, with a separate weigh head.
      plate(steel, 0.651, 0.599, 0.643, 0.461, 0.269, 0.412, 0.042)
      plate(body, 0.651, 0.697, 0.643, 0.496, 0.097, 0.429, 0.038)
      plate(gap, 0.651, 0.743, 0.643, 0.413, 0.019, 0.332, 0.014)
      for (let i = 0; i < 12; i++)
        gem(
          color('leaf', i % 3 ? 0xb64518 : 0xe98b2d),
          0.51 + (i % 4) * 0.092,
          0.768 + 0.019 * sin(i),
          0.546 + Math.floor(i / 4) * 0.092,
          0.063,
          0.052,
          0.071,
        )
      monitor(0.651, 0.598, 0.85, 0.305, 0.132)
      for (const s of sides) {
        circuit(
          trim,
          [
            [s * 0.521, 0.481, -0.739],
            [s * 0.584, 0.586, -0.884],
            [s * 0.796, 0.59, -0.884],
            [s * 1.046, 0.54, -0.705],
          ],
          0.033,
        )
        local(
          s * 0.694,
          0.481,
          -0.847,
          () => {
            drum(steel, 0, 0.167, 0, 0.133, 0.37, 0.133, 10)
            drum(shell, 0, 0.252, 0, 0.143, 0.146, 0.143, 10)
            drum(trim, 0, 0.37, 0, 0.114, 0.082, 0.061, 10)
            meter(0, 0.208, 0.13, 0.082)
          },
          PI,
        )
      }
      return
    }
    if (sky) {
      // Staggered terraces keep each medicinal crop under the grow lamp.
      for (let i = 0; i < 3; i++) {
        const h = 0.474 + 0.163 * i,
          z = 0.648 - 0.651 * i
        plate(enamel, 0, (h + 0.24) / 2, z, 1.901, h - 0.24, 0.566, 0.102, 0.037)
        plate(trim, 0, h - 0.026, z, 1.933, 0.086, 0.582, 0.103)
        plate(body, 0, h - 0.104, z, 1.921, 0.091, 0.579, 0.094)
        plate(soil, 0, h + 0.006, z, 1.857, 0.034, 0.511, 0.079)
        for (let j = -2; j <= 2; j++) {
          const x = 0.365 * j,
            k = i * 5 + j + 2,
            H = 0.336 + 0.053 * sin(k * 2)
          drum(shell, x, h + 0.044, z, 0.152, 0.091, 0.173, 8)
          drum(leaf, x, h + 0.084, z, 0.135, 0.029, 0.139, 8)
          rosette(x, h + 0.084, z, 8, 0.189, 0.223, 0.064, k)
          tube(leaf, [x, h + 0.084, z], [x, h + H, z], 0.018, 0.011, 5)
          if (i === 1) {
            drum(color('leaf', 0xf45648), x, h + H, z, 0.135, 0.097, 0.083, 10)
            drum(color('leaf', 0xffac49), x, h + H + 0.064, z, 0.094, 0.063, 0.034, 10)
          } else if (i === 2) {
            for (let b = 0; b < 4; b++)
              gem(
                color('leaf', b % 2 ? 0xb07ce6 : 0x8349b9),
                x,
                h + H + 0.052 * b,
                z,
                0.079 - 0.009 * b,
                0.072,
                0.081 - 0.008 * b,
              )
          } else {
            local(x, h + H, z, () =>
              radial(6, 0, 0, () => frond(color('leaf', 0xffa1ad), 0.13, 0.061, 0.054, 0.01), k * 0.4),
            )
            gem(champagne, x, h + H + 0.029, z, 0.049)
          }
        }
        for (const s of sides) ledStrip(0.573 * s, h - 0.098, z + 0.292, 0.323)
      }
      local(
        0,
        0.522,
        -0.935,
        () => {
          plate(steel, 0, 0, 0.019, 1.472, 0.414, 0.152, 0.045, 0.018)
          monitor(0, 0, 0.096, 0.401, 0.261)
          for (const s of sides)
            for (let j = 0; j < 4; j++) {
              const x = s * (0.318 + j * 0.106)
              drum(j % 2 ? glass : water, x, 0, 0.11, 0.044, 0.251, 0.044, 8)
              for (const t of sides) drum(trim, x, t * 0.117, 0.11, 0.051, 0.049, 0.051, 8)
            }
        },
        PI,
      )
      return
    }
    for (const x of [-0.665, 0, 0.665]) {
      plate(steel, x, 0.366, 0, 0.609, 0.238, 1.982, 0.079, 0.024)
      plate(river && x >= 0 ? water : soil, x, 0.492, 0, 0.532, 0.042, 1.864, 0.064)
      ledStrip(x, 0.378, 0.993, 0.337)
      for (const t of sides) {
        tube(alloy, [x + t * 0.247, 0.511, -0.896], [x + t * 0.247, 0.511, 0.896], 0.021)
        bolt(x + t * 0.201, 0.379, 0.984, 0.024)
      }
      if (snow) {
        for (let i = 0; i < 5; i++) {
          const z = -0.687 + i * 0.34
          drum(body, x, 0.537, z, 0.174, 0.066, 0.185, 10)
          drum(soil, x, 0.572, z, 0.153, 0.023, 0.153, 10)
          if (x < 0) {
            rosette(x, 0.566, z, 9, 0.204, 0.231, 0.099, i)
            gem(color('leaf', 0xbdd958), x, 0.714, z, 0.132, 0.167, 0.142)
          } else
            for (const s of sides) {
              gem(color('leaf', x ? 0xf05c23 : 0xcf2559), x + s * 0.084, 0.598, z, 0.093, 0.103, 0.104)
              rosette(x + s * 0.084, 0.639, z, 6, x ? 0.104 : 0.13, x ? 0.328 : 0.178, x ? 0.038 : 0.055, i + s)
            }
        }
      } else if (x < 0) {
        // Coppiced mulberries on a dry bund beside the rice.
        for (let i = 0; i < 4; i++) {
          const z = 0.675 - 0.455 * i
          tube(color('wood', 0x714534), [x, 0.503, z], [x, 1.01, z], 0.044, 0.028, 7)
          for (let k = 0; k < 3; k++) {
            const H = 0.71 + k * 0.149
            rosette(x, H, z, 7, 0.232, 0.175, 0.104, i + k * 1.7)
            for (const s of sides)
              gem(
                color('leaf', k % 2 ? 0x661c53 : 0xc02d53),
                x + 0.097 * s,
                H + 0.071,
                z + 0.088,
                0.058,
                0.099,
                0.051,
              )
          }
        }
      } else {
        for (let i = 0; i < 7; i++)
          for (const s of sides) {
            const xx = x + s * 0.108,
              z = 0.769 - i * 0.249 - 0.034 * s,
              H = 0.922 + 0.085 * sin(i * 4 + s + x)
            rosette(xx, 0.503, z, 6, 0.153, 0.394, 0.025, i + x)
            const straw = color('leaf', 0xc1bb45)
            tube(straw, [xx, 0.494, z], [xx, H, z], 0.016, 0.011, 5)
            local(
              xx,
              H,
              z,
              () => {
                tube(straw, [0, -0.015, 0], [0, 0.047, 0.086], 0.012, 0.016, 5)
                for (let k = 0; k < 4; k++)
                  gem(
                    color('leaf', k % 2 ? 0xfbb339 : 0xffde62),
                    k % 2 ? 0.009 : -0.01,
                    0.044 - k * 0.033,
                    0.089 + k * 0.023,
                    0.031,
                    0.046,
                    0.038,
                  )
              },
              i * 0.43 + s * 1.24,
            )
          }
      }
    }
    if (snow) {
      local(
        0,
        0.736,
        -0.956,
        () => {
          plate(steel, 0, 0, 0, 1.782, 0.583, 0.204, 0.058, 0.019)
          cover(shell, 0, 0, 0.112, 1.653, 0.477, 0.063)
          for (const s of sides) vents(0.541 * s, 0.012, 0.146, 0.468, 0.274, 6)
          meter(0, 0, 0.145, 0.172)
          for (let j = 0; j < 3; j++)
            tube(trim, [-0.778, 0.294, -0.064 + j * 0.066], [0.78, 0.294, -0.064 + j * 0.066], 0.023)
        },
        PI,
      )
    }
  }
  function animal(x, y, z, s) {
    // Articulated pack frames and load panniers.
    local(
      x,
      y,
      z,
      () => {
        plate(body, 0, 0.484, 0, 0.381, 0.35, 0.751, 0.116, 0.061)
        plate(steel, 0, 0.501, 0, 0.399, 0.298, 0.334, 0.053, 0.022)
        for (const k of sides) {
          for (const t of sides) {
            const a = [k * 0.149, 0.415, t * 0.26],
              b = [k * 0.151, 0.21, t * 0.26 - 0.064],
              c = [k * 0.167, 0.046, t * 0.285]
            tube(steel, a, b, 0.058, 0.041)
            tube(trim, b, c, 0.03)
            plate(steel, c[0], 0.057, c[2], 0.085, 0.113, 0.129, 0.021)
          }
          plate(signal, k * 0.217, 0.518, -0.041, 0.109, 0.234, 0.339, 0.032, 0.019)
          plate(trim, k * 0.262, 0.516, -0.052, 0.051, 0.183, 0.042)
          if (dune) gem(shell, 0, 0.675, k * 0.168, 0.172, 0.153, 0.16)
        }
        const h = dune ? 1.06 : sky ? 0.94 : snow ? 0.676 : 0.58
        tube(body, [0, 0.473, 0.244], [0, h, 0.421], 0.136, 0.087)
        plate(shell, 0, h, 0.498, 0.215, 0.212, 0.324, 0.074, 0.034)
        ledStrip(0, h + 0.032, 0.657, 0.152)
        for (const t of sides) {
          tube(trim, [t * 0.066, h + 0.054, 0.43], [t * 0.142, h + 0.183, 0.385], 0.041, 0.01)
          if (sky || river) {
            tube(trim, [t * 0.07, h + 0.073, 0.48], [t * 0.28, h + 0.147, 0.42], 0.03)
            tube(trim, [t * 0.28, h + 0.147, 0.42], [t * 0.298, h + (sky ? 0.426 : 0.279), 0.478], 0.03, 0.009)
            if (sky) tube(trim, [t * 0.287, h + 0.26, 0.445], [t * 0.392, h + 0.375, 0.43], 0.022, 0.008)
          }
        }
      },
      0.596,
      0,
      0,
      s,
    )
  }

  // Street level fittings: a folding canopy and the actual merchandise.
  // The awning roll sits over the rear sill. Brackets lead to both posts
  // and leave the full front of the worktop below the task lights.
  function shopCanopy() {
    const cloth = color('fabric', dune ? 0xb84225 : 0x127b71)
    const lightCloth = color('fabric', dune ? 0xe6ad50 : 0xf5dfb5)
    const path = snow
      ? [
          [0.087, 1.629],
          [0.576, 1.603],
          [0.948, 1.526],
        ]
      : dune
        ? [
            [0.087, 1.609],
            [0.321, 1.508],
            [0.687, 1.487],
            [1.019, 1.572],
          ]
        : sky
          ? [
              [0.087, 1.587],
              [0.402, 1.519],
              [0.666, 1.476],
              [0.928, 1.526],
            ]
          : [
              [0.051, 1.62],
              [0.342, 1.625],
              [0.571, 1.599],
              [0.791, 1.561],
              [0.976, 1.482],
            ]
    const strips = snow ? 3 : sky ? 5 : dune ? 7 : 9
    const pitch = 2.061 / strips
    const roll = path[0]
    tube(steel, [-1.051, roll[1], roll[0]], [1.051, roll[1], roll[0]], 0.061, 0.061, 12)
    const [nose, tip] = path.at(-1)
    tube(trim, [-1.038, tip - 0.014, nose], [1.038, tip - 0.014, nose], 0.027)
    ledStrip(0, tip - 0.041, nose - 0.039, 1.73, warm, 0.021)
    for (let i = 0; i < strips; i++) {
      const x = pitch * (i - (strips - 1) / 2)
      const p = snow ? (i === 1 ? shell : body) : sky ? (i === 2 ? enamel : shell) : i % 2 ? lightCloth : cloth
      const thickness = snow ? 0.075 : 0.038
      let last
      for (const [z, y] of path) {
        const r = (pitch - 0.009) * 0.5
        const lift = (u) => y + (sky ? 0.125 * u * u * z : 0)
        const a = lift(x - r),
          b = lift(x + r)
        const edge = [
          [x - r, a, z],
          [x - r, a - thickness, z],
          [x + r, b - thickness, z],
          [x + r, b, z],
        ]
        if (!last) quad(p, ...edge.slice().reverse())
        else stitch(p, last, edge)
        last = edge
      }
      quad(p, ...last)
      const y = tip + (sky ? 0.125 * x * x * nose : 0)
      if (dune) {
        // A cut fringe with a stitched point; the two loops face +Z.
        const tab = (z) => [
          [x, y - 0.162, z],
          [x + 0.47 * pitch, y - 0.071, z],
          [x + 0.47 * pitch, y - 0.02, z],
          [x - 0.47 * pitch, y - 0.02, z],
          [x - 0.47 * pitch, y - 0.071, z],
        ]
        stitch(p, tab(nose - 0.013), tab(nose + 0.016), true, true)
        gem(trim, x, y - 0.093, nose + 0.018, 0.044, 0.043, 0.011)
      } else if (sky) {
        const offset = (u) => [u, tip + 0.125 * u * u * nose - 0.027, nose]
        beam(trim, offset(x - pitch * 0.5), offset(x + pitch * 0.5), 0.075, 0.059)
        if (i % 2 === 0) {
          tube(trim, [x, y - 0.017, nose], [x, tip - 0.116, nose], 0.009)
          gem(signal, x, tip - 0.135, nose, 0.032, 0.077, 0.032)
        }
      } else if (snow) {
        plate(steel, x, y - 0.04, nose, pitch - 0.015, 0.114, 0.066, 0.023, 0.011)
        ledStrip(x, y - 0.04, nose + 0.034, pitch * 0.61, led, 0.022)
        for (const t of sides) {
          beam(alloy, [x + 0.28 * t * pitch, 1.638, 0.093], [x + 0.28 * t * pitch, 1.614, 0.576], 0.025, 0.031)
          beam(steel, [x + 0.28 * t * pitch, 1.615, 0.565], [x + 0.28 * t * pitch, 1.537, 0.942], 0.027, 0.036)
        }
      } else {
        cover(p, x, y - 0.059, nose, pitch - 0.013, 0.137, 0.056, 0.04)
        plate(trim, x, y - 0.108, nose + 0.028, pitch - 0.07, 0.013, 0.011)
      }
    }
    for (const t of sides) {
      const x = t * 0.901
      const h = snow ? 1.498 : dune ? 1.448 : sky ? 1.496 : 1.511
      craneLeg(x, 0.252, 0.754, h - 0.242, 0.107)
      beam(trim, [x, 0.981, 0.75], [x, h, 0.391], 0.063)
      beam(steel, [x, h, 0.754], [x, tip - 0.034, nose], 0.061)
      beam(steel, [x, h, 0.754], [x, roll[1] - 0.036, roll[0]], 0.061)
      plate(enamel, x, h - 0.019, 0.754, 0.13, 0.117, 0.113, 0.02)
      local(t * 0.956, h - 0.04, 0.739, () => hinge(0, 0, 0, 0.068), (t * PI) / 2)
      if (sky)
        for (let j = 1; j < path.length; j++) {
          const a = path[j - 1],
            b = path[j]
          beam(trim, [x, a[1] + 0.101 * a[0], a[0]], [x, b[1] + 0.101 * b[0], b[0]], 0.031, 0.044)
        }
    }
  }

  function teaCounter() {
    const porcelain = color('ceramic', sky ? 0x9bdfcd : 0xf8e5c2)
    const copper = color('metal', 0xb9683e)
    // Insulated boiler with bail, rising spout, pressure gauge and burner.
    local(sky ? 0.277 : -0.46, 0, 0.667, () => {
      lathe(
        sky ? porcelain : copper,
        0,
        0,
        [
          [0, 0.131, steel],
          [0.039, 0.152, trim],
          [0.058, 0.127],
          [0.115, 0.167],
          [0.208, 0.154],
          [0.237, 0.117, trim],
          [0.249, 0.127],
          [0.273, 0.061],
          [0.279, 0.029, steel],
          [0.309, 0.033],
        ],
        14,
      )
      const t = sky ? -1 : 1
      circuit(
        trim,
        [
          [t * 0.101, 0.103, 0],
          [t * 0.192, 0.136, 0],
          [t * 0.258, 0.223, 0],
        ],
        0.032,
      )
      tube(trim, [t * 0.246, 0.209, 0], [t * 0.272, 0.242, 0], 0.033, 0.046)
      local(0, 0.211, 0, () => band(steel, 0.141, 0, 0.029, 0.03, 16, PI * 0.49, PI * 1.02), 0, PI / 2)
      ledStrip(0, 0.031, 0.143, 0.076, warm, 0.013)
      meter(0, 0.151, 0.153, 0.055)
    })
    if (river) {
      const bamboo = color('wood', 0xd9a25d)
      for (let i = 0; i < 2; i++) {
        const x = 0.046 + i * 0.351
        local(x, 0, 0.676, () => {
          for (let k = 0; k <= i; k++) {
            const y = 0.082 * k
            lathe(
              bamboo,
              0,
              0,
              [
                [y, 0.145, steel],
                [y + 0.017, 0.157],
                [y + 0.078, 0.154, trim],
                [y + 0.087, 0.147],
              ],
              14,
            )
            plate(trim, 0, y + 0.039, 0.154, 0.038, 0.055, 0.012)
          }
          const y = 0.087 + 0.082 * i
          if (i) {
            drum(bamboo, 0, y + 0.016, 0, 0.155, 0.039, 0.131, 16)
            plate(steel, 0, y + 0.047, 0, 0.088, 0.037, 0.04, 0.012)
          } else {
            radial(4, 0.084, y + 0.021, () => gem(porcelain, 0, 0, 0, 0.072, 0.067, 0.072), 0.74)
          }
        })
      }
      for (const t of sides) {
        // Glazed lantern shells under the brackets, clear of the till.
        lathe(
          signal,
          t * 0.945,
          0.992,
          [
            [0.181, 0.032, trim],
            [0.231, 0.062],
            [0.265, 0.099],
            [0.39, 0.095],
            [0.431, 0.056, trim],
            [0.451, 0.055],
            [0.537, 0.013],
          ],
          12,
        )
        drum(warm, t * 0.945, 0.328, 0.992, 0.101, 0.035, 0.101, 12)
      }
    } else {
      for (let j = 0; j < 3; j++) {
        const x = -0.579 + j * 0.223
        lathe(
          porcelain,
          x,
          0.777,
          [
            [0, 0.073, champagne],
            [0.015, 0.092],
            [0.03, 0.056],
            [0.109, 0.083, trim],
            [0.121, 0.081],
          ],
          12,
        )
        drum(glass, x, 0.121, 0.777, 0.064, 0.006, 0.064, 12)
      }
      // Spring clips hold drying sprigs behind the sampling cups.
      plate(enamel, -0.359, 0.058, 0.516, 0.649, 0.132, 0.157, 0.021, 0.019)
      for (let j = -3; j <= 3; j++) {
        const x = -0.356 + j * 0.079
        const y = 0.196 + 0.132 * Math.abs(cos(j * 1.8))
        tube(leaf, [x, 0.111, 0.517], [x, y, 0.518], 0.009)
        for (const t of sides)
          local(
            x + t * 0.022,
            y - 0.006,
            0.518,
            () => gem(t === 1 ? bud : leaf, 0, 0, 0, 0.043, 0.088, 0.039),
            0,
            0,
            -t * 0.56,
          )
      }
    }
  }

  function spiceCounter() {
    const spices = [0xd44422, 0xe9b43f, 0x94b863].map((c) => color('leaf', c))
    for (let i = 0; i < 3; i++) {
      const x = -0.599 + i * 0.268
      lathe(
        trim,
        x,
        0.714,
        [
          [0, 0.077],
          [0.041, 0.098, body],
          [0.121, 0.122, trim],
          [0.137, 0.128],
        ],
        12,
      )
      drum(spices[i], x, 0.183, 0.714, 0.115, 0.102, 0.013, 12)
      tube(champagne, [x, 0.165, 0.671], [x - 0.047, 0.293, 0.619], 0.016, 0.009)
    }
    // Twin pans on a knife-edge balance. A second arm carries the tare.
    local(0.359, 0, 0.614, () => {
      drum(steel, 0, 0.021, 0, 0.12, 0.055, 0.086, 12)
      drum(trim, 0, 0.211, 0, 0.023, 0.377, 0.016, 8)
      plate(enamel, 0, 0.357, 0, 0.507, 0.037, 0.035, 0.009)
      hinge(0, 0.354, 0.016, 0.044)
      for (const t of sides) {
        const x = 0.187 * t
        lathe(
          champagne,
          x,
          0,
          [
            [0.089, 0.027],
            [0.112, 0.097],
            [0.124, 0.099],
          ],
          12,
        )
        for (const side of sides) tube(trim, [x, 0.357, 0], [x + 0.087 * side, 0.118, 0], 0.007)
        drum(t === 1 ? steel : spices[0], x, 0.159, 0, 0.061, 0.072, t === 1 ? 0.041 : 0.016, 10)
      }
    })
  }

  function leatherCounter() {
    const hides = [0x8c4e33, 0xcc8f50, 0x49323b].map((c) => color('fabric', c))
    // A hand-fed press, spool, flywheel and folded work under the foot.
    plate(steel, 0.264, 0.025, 0.651, 0.58, 0.058, 0.356, 0.028, 0.012)
    plate(hides[0], 0.066, 0.064, 0.784, 0.267, 0.034, 0.222, 0.021)
    cover(enamel, 0.455, 0.167, 0.648, 0.142, 0.285, 0.154, 0.039)
    cover(body, 0.273, 0.281, 0.648, 0.508, 0.125, 0.164, 0.047)
    plate(shell, 0.093, 0.219, 0.649, 0.094, 0.193, 0.12, 0.023)
    tube(alloy, [0.093, 0.166, 0.673], [0.093, 0.079, 0.673], 0.011)
    tube(trim, [0.364, 0.332, 0.649], [0.364, 0.424, 0.649], 0.015)
    drum(signal, 0.364, 0.379, 0.649, 0.055, 0.076, 0.055, 10)
    local(
      0.463,
      0.263,
      0.743,
      () => {
        drum(steel, 0, 0, 0, 0.119, 0.051, 0.117, 16)
        band(trim, 0.099, 0.027, 0.021, 0.017, 16)
        for (let j = 0; j < 3; j++)
          local(0.067 * sin((j * tau) / 3), 0.03, 0.067 * cos((j * tau) / 3), () =>
            drum(gap, 0, 0, 0, 0.021, 0.017, 0.018, 8),
          )
        drum(champagne, 0, 0.039, 0, 0.03, 0.041, 0.03, 8)
      },
      0,
      PI / 2,
    )
    for (let i = 0; i < 3; i++) {
      const x = [-0.589, -0.336, -0.469][i],
        y = i === 2 ? 0.312 : 0.113
      tube(hides[i], [x, y, 0.426], [x, y, 0.836], 0.117, 0.117, 14)
      tube(champagne, [x, y, 0.828], [x, y, 0.854], 0.063, 0.062, 12)
      tube(gap, [x, y, 0.847], [x, y, 0.861], 0.034, 0.035, 10)
      for (const z of [0.492, 0.761]) tube(steel, [x, y, z], [x, y, z + 0.022], 0.122, 0.122, 12)
    }
  }

  // Wind cups ride on the mast above the lyre. The hollow shells all
  // face tangentially and clear the top bridge for the entire revolution.
  function anemometer() {
    drum(steel, 0, 0.571, 0, 0.022, 0.316, 0.02, 10)
    drum(trim, 0, 0.524, 0, 0.045, 0.068, 0.041, 12)
    local(0, 0.668, 0, () =>
      rotor(18, () => {
        lathe(
          shell,
          0,
          0,
          [
            [-0.068, 0.053, trim],
            [-0.051, 0.071],
            [0.042, 0.068, trim],
            [0.066, 0.049],
            [0.103, 0.027],
          ],
          12,
        )
        gem(led, 0, 0.119, 0, 0.044, 0.061, 0.045)
        radial(3, 0, 0, () => {
          tube(champagne, [0, 0, 0.041], [0, 0, 0.354], 0.021, 0.013)
          tube(steel, [0, 0, 0.207], [0, 0, 0.298], 0.024, 0.021)
          local(
            0,
            0,
            0.397,
            () => {
              lathe(
                signal,
                0,
                0,
                [
                  [-0.099, 0.029],
                  [-0.076, 0.071],
                  [-0.041, 0.102],
                  [0.014, 0.118, trim],
                  [0.041, 0.12],
                  [0.041, 0.102, enamel],
                  [0.001, 0.099],
                  [-0.053, 0.069],
                  [-0.076, 0.023],
                ],
                12,
              )
            },
            0,
            0,
            -PI / 2,
          )
        })
      }),
    )
  }

  // Each bay spans the chord between a pair of posts. Keep the front
  // approach empty, including on the denser eight- and ten-post variants.
  function shelterBays(n) {
    const w = 1.83 * sin(PI / n) - 0.095
    const r = 0.915 * cos(PI / n)
    radial(
      n,
      r,
      0,
      (i) => {
        const rear = Math.abs(i + 1 - n * 0.5)
        if (i === n - 1) return
        const protectedBay = rear <= Math.floor(n * 0.25)
        if (!protectedBay) {
          beam(body, [-w / 2 - 0.039, 0.559, 0], [w / 2 + 0.039, 0.559, 0], 0.153, 0.141)
          return
        }
        plate(steel, 0, 0.527, 0, w + 0.07, 0.112, 0.184, 0.025)
        const seat = color(
          snow || dune ? 'fabric' : 'wood',
          snow ? 0xb53a22 : dune ? 0xb66039 : river ? 0x894726 : 0x84532d,
        )
        for (const t of sides) {
          const z = -0.091 + 0.061 * t
          const width = Math.min(w - 0.019, 2 * (r + z - 0.058) * Math.tan(PI / n) - 0.026)
          plate(seat, 0, 0.604, z, width, 0.058, 0.116, 0.018, 0.009)
          beam(trim, [t * 0.163, 0.375, -0.024], [t * 0.163, 0.579, -0.165], 0.034)
          plate(steel, t * 0.163, 0.548, -0.117, 0.044, 0.066, 0.147, 0.013)
        }
        if (sky) {
          // Cut the tubes to different resonant lengths. The wind catchers
          // hang below the clappers with the longest pipes in the centre.
          plate(trim, 0, 1.737, 0.027, w + 0.047, 0.067, 0.072, 0.021)
          const count = rear === 0 ? 5 : 3
          for (let k = 0; k < count; k++) {
            const x = ((k - (count - 1) * 0.5) * w) / (count + 0.5)
            const drop = 0.298 + 0.284 * cos(2.23 * x) + 0.086 * sin(k * 3.8 + rear)
            const y = 1.617 - drop
            tube(champagne, [x, 1.736, 0.03], [x, y - 0.111, 0.03], 0.009)
            drum(k % 2 ? trim : champagne, x, y + 0.5 * drop, 0.03, 0.038, drop, 0.039, 8)
            drum(enamel, x, y, 0.03, 0.048, 0.035, 0.045, 8)
            gem(signal, x, y - 0.137, 0.03, 0.049, 0.088, 0.026)
          }
          return
        }
        for (const t of sides) {
          plate(steel, t * (w * 0.5 - 0.014), 1.212, 0.032, 0.051, 1.201, 0.071, 0.012)
          plate(trim, t * (w * 0.5 - 0.018), 1.227, 0.074, 0.028, 1.153, 0.022)
        }
        plate(enamel, 0, 1.759, 0.029, w + 0.064, 0.088, 0.114, 0.022)
        if (snow) {
          // Thermally broken frame with a vented sill. A separate outside
          // latch runs along the opening edge of the double panel.
          cover(body, 0, 0.837, 0.038, w - 0.011, 0.449, 0.086, 0.04)
          vents(0, 0.817, 0.087, w * 0.69, 0.182, 4)
          cover(glass, 0, 1.378, 0.027, w - 0.038, 0.679, 0.055, 0.049)
          plate(steel, 0, 1.067, 0.026, w, 0.062, 0.096, 0.016)
          plate(trim, 0, 1.388, 0.031, 0.035, 0.647, 0.082)
          plate(signal, 0, 1.595, 0.059, w - 0.088, 0.034, 0.013)
          plate(ice, 0, 1.135, 0.104, w - 0.065, 0.046, 0.117, 0.021, 0.016)
          for (const t of sides) plate(trim, t * w * 0.27, 1.033, 0.072, 0.091, 0.082, 0.049, 0.012)
        } else if (dune) {
          // Sloped bronze vanes pass air over a tightly woven sand screen.
          const cloth = color('fabric', i % 2 ? 0x974624 : 0xb5582b)
          plate(cloth, 0, 0.92, 0.039, w - 0.035, 0.607, 0.029)
          for (const t of sides) {
            beam(champagne, [t * (w * 0.5 - 0.033), 0.691, 0.059], [0, 1.114, 0.059], 0.022)
            beam(trim, [0, 1.13, 0.064], [t * (w * 0.5 - 0.04), 0.988, 0.064], 0.021)
          }
          for (const y of [0.678, 1.181]) plate(trim, 0, y, 0.038, w - 0.033, 0.039, 0.071)
          for (let k = 0; k < 5; k++)
            local(
              0,
              1.255 + k * 0.101,
              0.041,
              () => {
                plate(k % 2 ? shell : body, 0, 0, 0, w - 0.023, 0.033, 0.122, 0.012)
              },
              0,
              -0.617,
            )
        } else {
          // Split screens protect the seat, while leaving a sight line
          // through the top half to the cups of the exterior rain chains.
          plate(trim, 0, 1.03, 0.029, w, 0.046, 0.079)
          for (let k = -2; k <= 2; k++) {
            const x = (k * (w - 0.093)) / 5
            plate(k % 2 ? enamel : shell, x, 0.819, 0.033, (w - 0.106) / 5, 0.402, 0.052, 0.016)
          }
          for (const t of sides) beam(trim, [0, 1.033, 0.024], [t * (w * 0.5 - 0.025), 1.413, 0.024], 0.023)
          plate(steel, 0, 1.572, 0.042, w - 0.036, 0.061, 0.089, 0.018)
          for (let k = -3; k <= 3; k++) plate(trim, ((w - 0.062) * k) / 7, 1.668, 0.036, 0.019, 0.144, 0.025)
        }
      },
      tau / n,
    )
  }

  function rainBowl() {
    const jade = color('ceramic', 0x286675)
    lathe(
      jade,
      0,
      0,
      [
        [0.248, 0.202, steel],
        [0.313, 0.222, trim],
        [0.349, 0.133],
        [0.522, 0.107],
        [0.567, 0.162, trim],
        [0.641, 0.374],
        [0.688, 0.403],
        [0.746, 0.411, champagne],
        [0.758, 0.392],
        [0.746, 0.367, steel],
        [0.655, 0.301],
      ],
      20,
    )
    drum(water, 0, 0.697, 0, 0.341, 0.035, 0.359, 20)
    for (const radius of [0.082, 0.166, 0.287]) band(led, radius, 0.715, 0.009, 0.008, 20, 1.7 * radius, 4.948)
    // Cascading resonators drain into a shallow reflecting bowl.
    drum(trim, 0, 1.346, 0, 0.011, 1.094, 0.011, 8)
    for (let i = 0; i < 5; i++) {
      const y = 0.887 + i * 0.186,
        r = 0.126 - 0.013 * i
      lathe(
        jade,
        0,
        0,
        [
          [y, 0.017, trim],
          [y + 0.041, 0.034],
          [y + 0.091, r, champagne],
          [y + 0.114, r * 1.04],
          [y + 0.114, r * 0.83, steel],
          [y + 0.053, 0.021],
        ],
        12,
      )
    }
    gem(water, 0, 0.783, 0, 0.033, 0.061, 0.033)
    drum(steel, 0, 1.798, 0, 0.071, 0.106, 0.122, 12)
  }

  function fountain() {
    const glaze = color('ceramic', 0x0a938b)
    lathe(
      glaze,
      0,
      0,
      [
        [0.248, 0.241, trim],
        [0.314, 0.298],
        [0.451, 0.247],
        [0.61, 0.162, champagne],
        [0.646, 0.311],
        [0.708, 0.332],
        [0.753, 0.304, steel],
        [0.769, 0.269],
      ],
      16,
    )
    drum(water, 0, 0.771, 0, 0.256, 0.017, 0.256, 16)
    lathe(
      shell,
      0,
      0,
      [
        [0.749, 0.091, trim],
        [0.852, 0.14],
        [1.166, 0.111],
        [1.234, 0.145, trim],
        [1.292, 0.064],
      ],
      12,
    )
    drum(led, 0, 1.019, 0, 0.129, 0.038, 0.129, 12)
    gem(trim, 0, 1.307, 0, 0.054, 0.114, 0.054)
    radial(3, 0, 0, () => {
      circuit(
        champagne,
        [
          [0, 1.139, 0.096],
          [0, 1.11, 0.201],
          [0, 1.054, 0.222],
        ],
        0.024,
      )
      drum(water, 0, 0.908, 0.221, 0.008, 0.301, 0.009, 6)
      plate(trim, 0, 0.712, 0.319, 0.101, 0.061, 0.037, 0.011)
    })
  }

  function stove() {
    lathe(
      steel,
      0,
      0,
      [
        [0.245, 0.241],
        [0.311, 0.267],
        [0.419, 0.165, shell],
        [0.464, 0.251],
        [0.523, 0.235, trim],
        [0.539, 0.219],
        [0.968, 0.192, shell],
        [1.029, 0.235],
        [1.086, 0.153, steel],
        [1.132, 0.09],
      ],
      16,
    )
    radial(12, 0.2, 0.75, () => {
      beam(warm, [0, -0.211, 0.019], [0, 0.211, -0.004], 0.053, 0.038)
      plate(steel, 0, 0, 0.041, 0.014, 0.519, 0.021)
    })
    for (const y of [0.502, 0.728, 1.004]) band(trim, 0.243, y, 0.033, 0.034, 16)
    drum(steel, 0, 1.474, 0, 0.077, 0.795, 0.081, 12)
    for (let i = 0; i < 5; i++) drum(alloy, 0, 1.172 + i * 0.074, 0, 0.124, 0.023, 0.133, 12)
    drum(enamel, 0, 1.828, 0, 0.111, 0.091, 0.166, 12)
    // An offset exhaust avoids the panel hatch on the central ridge.
    local(0.652, 2.34, -0.376, () => {
      lathe(
        steel,
        0,
        0,
        [
          [-0.211, 0.172],
          [0.07, 0.145, trim],
          [0.113, 0.13],
          [0.16, 0.095, steel],
          [0.489, 0.089],
        ],
        12,
      )
      for (const y of [0.216, 0.381]) drum(trim, 0, y, 0, 0.109, 0.039, 0.107, 12)
      drum(gap, 0, 0.557, 0, 0.069, 0.158, 0.069, 12)
      radial(6, 0.079, 0.562, () => plate(trim, 0, 0, 0, 0.011, 0.141, 0.022))
      drum(shell, 0, 0.643, 0, 0.143, 0.062, 0.089, 12)
      drum(ice, 0, 0.675, 0, 0.117, 0.042, 0.078, 12)
    })
  }

  function weatherDial() {
    drum(steel, 0, 0.489, 0, 0.149, 0.478, 0.14, 12)
    drum(trim, 0, 0.746, 0, 0.434, 0.08, 0.428, 16)
    drum(glass, 0, 0.793, 0, 0.381, 0.021, 0.382, 16)
    band(trim, 0.146, 0.806, 0.012, 0.012, 24)
    radial(12, 0.27, 0.805, (i) => plate(i % 3 ? alloy : led, 0, 0, 0, 0.023, 0.009, i % 3 ? 0.069 : 0.137))
    local(
      0,
      0.823,
      0,
      () => {
        for (const t of sides) {
          const p = [
            [-0.056, -0.012, 0],
            [0.056, -0.012, 0],
            [0, -0.012, 0.341],
          ]
          if (t === 1) p.reverse()
          else for (const v of p) v[2] *= -1
          stitch(
            t === 1 ? signal : body,
            p,
            p.map(([x, y, z]) => [x, 0.012, z]),
            true,
            true,
          )
        }
        gem(trim, 0, 0.014, 0, 0.051, 0.057, 0.05)
      },
      0.634 + variant * 0.331,
    )
  }

  // A cutaway below the public canopy gives each hall its own working
  // frontage. All equipment stays outside the clear width of the entrance.
  function silkHall() {
    // Backlit fabric inspection beds with take-up rollers, end cranks
    // and a sliding densitometer that reads across the sample.
    for (const t of sides) {
      const cloth = color('fabric', t === 1 ? 0xb33031 : 0x24899b)
      local(t * 0.757, 0, 0.922, () => {
        plate(steel, 0, 0.633, -0.033, 0.491, 0.749, 0.107, 0.043, 0.019)
        plate(body, 0, 0.667, 0.027, 0.446, 0.501, 0.062, 0.02)
        ledStrip(0, 0.483, 0.061, 0.321, warm, 0.067)
        for (const y of [0.383, 1.382]) {
          tube(trim, [-0.265, y, 0], [0.265, y, 0], 0.034)
          tube(cloth, [-0.181, y, 0], [0.181, y, 0], 0.085, 0.085, 12)
          for (const k of sides) {
            tube(steel, [k * 0.194, y, 0], [k * 0.224, y, 0], 0.099, 0.099, 10)
            beam(trim, [k * 0.192, y, -0.025], [k * 0.183, y, -0.213], 0.059)
          }
        }
        plate(cloth, 0, 0.889, 0.083, 0.347, 1.004, 0.014)
        for (const k of sides) plate(champagne, k * 0.139, 0.883, 0.091, 0.012, 0.996, 0.008)
        for (let i = 0; i < 5; i++) {
          const y = 0.53 + i * 0.173
          for (const k of sides) {
            beam(champagne, [0, y - 0.059, 0.094], [k * 0.083, y, 0.094], 0.011)
            beam(champagne, [0, y + 0.059, 0.094], [k * 0.083, y, 0.094], 0.011)
          }
        }
        const y = 0.912 + t * 0.095
        plate(steel, 0, y, 0.135, 0.479, 0.053, 0.039, 0.012)
        for (const k of sides) plate(trim, k * 0.214, y, 0.074, 0.05, 0.061, 0.147)
        cover(body, t * 0.061, y, 0.162, 0.146, 0.133, 0.056)
        // A lit measuring reticle rotates over each fixed sensor lens.
        const cx = t * 0.061
        tube(steel, [cx, y, 0.181], [cx, y, 0.218], 0.064, 0.057, 20)
        local(
          cx,
          y,
          0.216,
          () => {
            drum(glass, 0, 0.006, 0, 0.044, 0.016, 0.042, 20)
            drum(warm, 0, 0.015, 0, 0.017, 0.005, 0.017, 12)
            rotor(t * 18, () => {
              band(champagne, 0.051, 0.008, 0.011, 0.022, 24)
              band(led, 0.063, 0.013, 0.01, 0.013, 8, 0, 1.76)
              radial(7, 0.051, 0.024, (j) => plate(j === 1 ? led : body, 0, 0, 0, 0.009, 0.01, 0.021))
            })
          },
          0,
          PI / 2,
        )
        // Tick marks, cross-hairs and edge sprockets remain fixed.
        for (const side of sides) {
          for (let i = 0; i < 15; i++) {
            const y0 = 0.443 + i * 0.064
            plate(i % 5 ? trim : body, side * 0.158, y0, 0.094, i % 5 ? 0.011 : 0.02, 0.007, 0.007)
          }
          for (const k of [0, 1]) {
            const x = side * 0.228,
              h = 0.383 + k * 0.999
            tube(champagne, [x, h, 0], [x + side * 0.02, h, 0], 0.076, 0.079, 14)
            tube(steel, [x + side * 0.02, h, 0], [x + side * 0.029, h, 0], 0.043, 0.043, 8)
          }
        }
        for (let i = 0; i < 5; i++) {
          const h = 0.53 + i * 0.173
          plate(champagne, 0, h, 0.095, 0.078, 0.01, 0.011)
          plate(champagne, 0, h, 0.095, 0.01, 0.051, 0.013)
          gem(body, 0, h, 0.103, 0.018)
        }
      })
    }
    // Calibrated thread card is legible even in the small town view.
    cover(enamel, 0, 1.682, 1.017, 0.898, 0.269, 0.106, 0.044)
    for (let j = -3; j <= 3; j++) {
      const p = [signal, trim, champagne, body, led, shell, trim][j + 3]
      tube(p, [j * 0.101, 1.61, 1.081], [j * 0.101, 1.749, 1.081], 0.028, 0.03, 8)
    }
  }

  function bargainHall() {
    // Light-catching balance and suspended brass pans replace the dome's
    // standard finial. Cords on each pan converge at a single suspension.
    // The rooftop trade sign swivels as one rigid assembly on
    // the centre bearing. The pans stay level through a complete turn.
    drum(steel, 0, 2.637, 0, 0.114, 0.072, 0.114, 24)
    drum(trim, 0, 2.685, 0, 0.129, 0.028, 0.129, 24)
    local(0, 2.642, 0, () =>
      rotor(6, () => {
        drum(steel, 0, 0.247, 0, 0.047, 0.538, 0.039, 10)
        drum(champagne, 0, 0.143, 0, 0.062, 0.131, 0.054, 12)
        plate(trim, 0, 0.47, 0, 1.144, 0.062, 0.061, 0.023)
        hinge(0, 0.47, 0.028, 0.091)
        gem(led, 0, 0.597, 0, 0.061, 0.137, 0.06)
        for (const t of sides) {
          const x = t * 0.495
          beam(trim, [0, 0.372, 0], [x, 0.462, 0], 0.039)
          lathe(
            champagne,
            x,
            0,
            [
              [0.137, 0.043],
              [0.169, 0.147],
              [0.197, 0.156],
              [0.197, 0.129, steel],
              [0.172, 0.064],
            ],
            14,
          )
          for (const k of sides) tube(trim, [x, 0.468, 0], [x + k * 0.137, 0.181, 0], 0.011)
          tube(champagne, [x, 0.468, 0.009], [x, 0.181, 0.139], 0.009)
          drum(signal, x, 0.484, 0, 0.036, 0.083, 0.033, 8)
        }
        for (const s of sides) {
          for (let j = 0; j < 3; j++) {
            const x = 0.495 * s + (j - 1) * 0.05
            drum(j === 1 ? signal : trim, x, 0.205, 0, 0.023, 0.073 - 0.019 * Math.abs(j - 1), 0.022, 8)
            drum(champagne, x, 0.249 - 0.009 * Math.abs(j - 1), 0, 0.011, 0.025, 0.01, 8)
          }
          for (let i = 0; i < 6; i++)
            plate(
              i % 3 ? body : led,
              (0.108 + i * 0.057) * s,
              0.473,
              0.034,
              0.011,
              i % 3 ? 0.026 : 0.049,
              0.01,
            )
        }
      }),
    )
    for (const t of sides) {
      // Column-mounted bid boards and a descending set of calibration weights.
      local(t * 0.74, 0, 0.897, () => {
        cover(trim, 0, 1.098, 0, 0.474, 0.764, 0.117, 0.049)
        cover(gap, 0, 1.113, 0.064, 0.418, 0.662, 0.031, 0.028)
        for (let j = 0; j < 5; j++) {
          const y = 0.891 + 0.113 * j
          const size = 0.087 + 0.101 * (0.5 + 0.5 * cos(j * 4 + t))
          plate(j === 3 ? warm : champagne, -0.166 + size * 0.5, y, 0.081, size, 0.044, 0.016)
          plate(steel, 0.122, y, 0.082, 0.082, 0.051, 0.019)
          for (let k = 0; k <= j % 3; k++)
            plate(j % 2 ? led : body, 0.152 - 0.031 * k, y, 0.094, 0.014, 0.04, 0.009)
        }
        for (const k of sides) plate(steel, k * 0.185, 1.076, -0.099, 0.067, 0.392, 0.145)
        plate(body, 0, 0.444, -0.025, 0.433, 0.363, 0.284, 0.052, 0.017)
        plate(trim, 0, 0.631, 0, 0.46, 0.061, 0.308, 0.042, 0.009)
        for (let j = -1; j <= 1; j++) {
          const r = 0.049 + j * 0.011,
            x = j * 0.132
          lathe(
            steel,
            x,
            0,
            [
              [0.656, r],
              [0.728 + j * 0.016, r, champagne],
              [0.739 + j * 0.016, r * 0.47],
              [0.772 + j * 0.016, r * 0.51],
            ],
            8,
          )
        }
      })
    }
    plate(enamel, 0, 1.709, 1.012, 0.942, 0.201, 0.068, 0.034, 0.012)
    for (const t of sides) bell(t * 0.314, 1.679, 1.037, 0.461)
    gem(led, 0, 1.706, 1.052, 0.113, 0.098, 0.032)
  }

  function kitchen() {
    // Exhaust hood and insulated side duct. The extractor keeps a clear
    // sweep above the hood and the stack is braced against its plinth.
    plate(steel, 0, 2.391, -0.159, 1.533, 0.378, 1.091, 0.073, 0.034)
    plate(body, 0, 2.571, -0.159, 1.454, 0.188, 1.014, 0.089, 0.036)
    plate(shell, 0, 2.661, -0.159, 1.506, 0.091, 1.052, 0.082, 0.021)
    vents(-0.174, 2.512, 0.392, 0.927, 0.203, 4)
    local(0, 2.542, -0.711, () => vents(0, 0, 0, 1.183, 0.147, 3), PI)
    local(-0.213, 2.713, -0.161, () => turbine(0, 0, 0, 0.379), 0, -PI / 2)
    for (const t of sides) {
      const z = -0.167 + t * 0.243
      local(0.523, 2.68, z, () => {
        const h = t === 1 ? 0.533 : 0.749
        lathe(
          steel,
          0,
          0,
          [
            [-0.053, 0.18],
            [0.096, 0.178, trim],
            [0.137, 0.136],
            [h - 0.17, 0.12, shell],
            [h - 0.126, 0.144, gap],
            [h - 0.027, 0.111],
          ],
          14,
        )
        radial(7, 0.119, h - 0.077, () => plate(alloy, 0, 0, 0, 0.023, 0.139, 0.047))
        drum(shell, 0, h, 0, 0.167, 0.071, 0.111, 12)
        drum(ice, 0, h + 0.039, 0, 0.136, 0.041, 0.09, 12)
        drum(champagne, 0, 0.224, 0, 0.144, 0.054, 0.143, 12)
      })
    }
    // A soup kettle on the left, stacks of bowls at the return hatch.
    for (const t of sides) {
      local(0.746 * t, 0.251, 0.833, () => {
        plate(enamel, 0, 0.233, 0, 0.483, 0.48, 0.389, 0.047, 0.023)
        plate(trim, 0, 0.485, 0, 0.512, 0.067, 0.411, 0.039, 0.012)
        plate(body, 0, 1.102, -0.034, 0.503, 0.076, 0.439, 0.045, 0.011)
        beam(steel, [0, 1.104, -0.148], [0, 1.417, -0.121], 0.046)
        ledStrip(0, 1.085, 0.184, 0.384, warm)
        if (t === -1) {
          lathe(
            alloy,
            0,
            0,
            [
              [0.511, 0.136, steel],
              [0.579, 0.165],
              [0.803, 0.171, trim],
              [0.829, 0.183],
              [0.83, 0.161, gap],
              [0.788, 0.149],
            ],
            16,
          )
          drum(color('ceramic', 0xd8781e), 0, 0.809, 0, 0.154, 0.014, 0.157, 16)
          tube(trim, [-0.123, 0.966, 0.021], [-0.071, 0.796, 0.028], 0.014)
          // A ladle and a pair of insulated loop handles. Keep the
          // white bowls of the return hatch hollow at the top.
          for (const s of sides) {
            tube(steel, [0.151 * s, 0.725, 0], [0.216 * s, 0.756, 0], 0.016)
            tube(steel, [0.156 * s, 0.789, 0], [0.216 * s, 0.756, 0], 0.014)
            tube(cable, [0.217 * s, 0.746, -0.043], [0.217 * s, 0.746, 0.043], 0.018)
          }
          for (let j = 0; j < 7; j++) {
            const x = 0.089 * sin(j * 2.4),
              z = 0.098 * cos(j * 2.4)
            gem(j % 2 ? body : signal, x, 0.816, z, 0.024, 0.009, 0.018)
          }
          drum(trim, -0.124, 0.959, 0.021, 0.016, 0.039, 0.022, 9)
          meter(0, 0.694, 0.158, 0.064)
          vents(0, 0.254, 0.198, 0.34, 0.149, 4)
        } else {
          for (const k of sides)
            for (let j = 0; j < (k === 1 ? 3 : 5); j++) {
              const x = 0.103 * k
              const y = 0.548 + 0.05 * j
              lathe(
                j === 0 ? trim : body,
                x,
                0,
                [
                  [y - 0.036, 0.046],
                  [y + 0.03, 0.092],
                  [y + 0.036, 0.092, enamel],
                  [y + 0.036, 0.082, body],
                  [y - 0.018, 0.042],
                ],
                16,
              )
            }
          hatch(0, 0.257, 0.199, 0.331, 0.284, shell)
        }
      })
    }
    cover(shell, 0, 1.702, 1.04, 0.892, 0.229, 0.127)
    for (const t of sides) ledStrip(0.27 * t, 1.699, 1.112, 0.137, warm, 0.026)
    // A bowl in relief with three trails of steam.
    local(
      0,
      1.74,
      1.121,
      () => {
        band(body, 0.129, 0, 0.044, 0.058, 12, -1.254, 2.508)
      },
      0,
      PI / 2,
    )
    for (let j = -1; j <= 1; j++)
      beam(warm, [j * 0.059, 1.706, 1.108], [j * 0.059 + 0.023, 1.789, 1.108], 0.021)
  }

  function lectureHall() {
    // A suspended bronze gong and a lecture scroll flank the stair.
    const silk = color('fabric', 0xe8d3a6)
    for (const t of sides) {
      const x = t * 0.742
      plate(trim, x, 1.526, 0.913, 0.534, 0.067, 0.074, 0.024)
      for (const k of sides)
        beam(steel, [x + k * 0.176, 1.524, 0.936], [x + k * 0.176, 1.483, 0.738], 0.051)
      plate(enamel, x, 0.613, 0.831, 0.424, 0.099, 0.211, 0.042, 0.014)
      if (t === -1) {
        local(
          x,
          1.135,
          0.923,
          () => {
            lathe(
              trim,
              0,
              0,
              [
                [-0.082, 0.201],
                [-0.041, 0.247],
                [0.042, 0.241, enamel],
                [0.046, 0.208, trim],
                [0.054, 0.084],
                [0.103, 0.051],
              ],
              20,
            )
            // A lunar chapter ring revolves around the fixed bronze gong.
            band(champagne, 0.184, 0.058, 0.012, 0.021, 32)
            band(steel, 0.156, 0.068, 0.039, 0.013, 36)
            radial(24, 0.155, 0.079, (i) =>
              plate(i % 6 ? trim : body, 0, 0, 0, 0.008, 0.012, i % 6 ? 0.016 : 0.036),
            )
            rotor(9, () => {
              band(champagne, 0.116, 0.089, 0.012, 0.017, 32)
              band(led, 0.108, 0.097, 0.01, 0.014, 10, 0, 1.186)
              radial(5, 0.116, 0.099, (i) => gem(i === 0 ? led : body, 0, 0, 0, i === 0 ? 0.023 : 0.012))
              radial(3, 0.084, 0.093, () => plate(trim, 0, 0, 0, 0.012, 0.015, 0.067))
            })
          },
          0,
          PI / 2,
        )
        for (const k of sides)
          tube(trim, [x + k * 0.14, 1.528, 0.921], [x + k * 0.082, 1.342, 0.927], 0.014)
        beam(body, [x - 0.14, 0.651, 0.846], [x + 0.127, 0.934, 1.056], 0.031)
        gem(signal, x + 0.127, 0.934, 1.056, 0.077)
      } else {
        for (const y of [0.731, 1.492])
          tube(champagne, [x - 0.242, y, 0.923], [x + 0.242, y, 0.923], 0.042)
        plate(silk, x, 1.107, 0.932, 0.373, 0.783, 0.023)
        for (const k of sides) plate(shell, x + 0.152 * k, 1.117, 0.947, 0.023, 0.764, 0.014)
        for (let j = -1; j <= 1; j++)
          for (let i = 0; i < 6; i++) {
            plate(
              i === 0 ? signal : enamel,
              x + j * 0.072,
              1.354 - i * 0.089,
              0.948,
              0.033 + 0.024 * Math.abs(sin(i + j)),
              0.041,
              0.012,
            )
          }
      }
    }
    // Radial fins project the lecture forward from the front soffit.
    cover(shell, 0, 1.696, 1.012, 0.599, 0.228, 0.128)
    for (let j = -3; j <= 3; j++) {
      const h = 0.247 - 0.046 * Math.abs(j)
      plate(trim, j * 0.071, 1.687, 1.112, 0.042, h, 0.079, 0.019, 0.008)
    }
    for (const t of sides) bell(t * 0.348, 1.694, 0.992, 0.481)
  }

  function hallServices() {
    if (snow) {
      // A rear pass with a draining shelf for collecting the used trays.
      shutter(-0.173, 0.599, 0, 0.996, 0.539)
      plate(steel, -0.173, 0.564, 0.128, 1.127, 0.069, 0.286, 0.032, 0.009)
      for (const t of sides) {
        beam(trim, [-0.173 + t * 0.367, 0.529, 0.231], [-0.173 + t * 0.367, 0.314, 0], 0.047)
        vents(0.564, 0.72 + t * 0.261, 0, 0.274, 0.199, 5)
      }
      for (let j = 0; j < 4; j++)
        plate(j % 2 ? trim : body, -0.327, 0.617 + j * 0.029, 0.137, 0.472, 0.032, 0.189, 0.019, 0.008)
      plate(steel, 0.562, 0.715, 0, 0.273, 0.133, 0.066, 0.012)
      ledStrip(0.562, 0.724, 0.034, 0.191, warm)
    } else if (dune) {
      // A reinforced safe for assay weights and settlement records.
      cover(steel, -0.123, 0.685, 0.013, 1.028, 1.127, 0.111, 0.113)
      cover(trim, -0.123, 0.685, 0.074, 0.941, 1.031, 0.06, 0.07)
      cover(enamel, -0.123, 0.685, 0.109, 0.87, 0.971, 0.067, 0.056)
      local(
        -0.117,
        0.692,
        0.139,
        () => {
          drum(steel, 0, 0.023, 0, 0.339, 0.089, 0.287, 16)
          band(champagne, 0.296, 0.066, 0.013, 0.023, 20)
          drum(trim, 0, 0.093, 0, 0.064, 0.087, 0.079, 12)
          radial(6, 0.137, 0.121, () => plate(trim, 0, 0, 0, 0.031, 0.032, 0.169))
          band(signal, 0.223, 0.119, 0.037, 0.047, 24)
          drum(steel, 0, 0.146, 0, 0.039, 0.031, 0.037, 6)
        },
        0,
        PI / 2,
      )
      for (const t of sides) {
        drum(champagne, -0.588, 0.671 + t * 0.314, 0.134, 0.058, 0.183, 0.057, 10)
        plate(steel, 0.315, 0.671 + t * 0.314, 0.116, 0.18, 0.053, 0.092, 0.012)
      }
      monitor(0.566, 0.818, 0.047, 0.283, 0.306)
      cover(steel, 0.566, 0.705, 0.007, 0.346, 0.609, 0.067)
      vents(0.566, 0.529, 0.045, 0.245, 0.122, 3)
    } else if (sky) {
      // Paper and gilt lattice in the lecture room's moon window.
      local(
        0,
        0.721,
        0,
        () => {
          drum(steel, 0, 0.016, 0, 0.503, 0.094, 0.488, 24)
          drum(pane, 0, 0.066, 0, 0.445, 0.027, 0.453, 24)
          band(trim, 0.456, 0.081, 0.038, 0.057, 24)
          band(champagne, 0.218, 0.092, 0.019, 0.033, 20)
          radial(8, 0.331, 0.088, () => plate(trim, 0, 0, 0, 0.022, 0.035, 0.245), PI / 8)
          for (const t of sides) plate(trim, 0, 0.093, 0.096 * t, 0.307, 0.029, 0.02)
          gem(led, 0, 0.08, 0, 0.037, 0.023, 0.097)
        },
        0,
        PI / 2,
      )
      for (const t of sides) {
        plate(shell, t * 0.629, 0.708, 0.013, 0.112, 0.989, 0.091, 0.033)
        for (let k = -2; k <= 2; k++) plate(trim, t * 0.626, 0.717 + k * 0.172, 0.066, 0.13, 0.026, 0.045)
      }
    } else {
      ribbon(-0.181, 0.949, 0, 1.04, 0.349, 5)
      ladder(0.58, 0.063, -0.007, 1.31)
      // A respirating locker of wound cloth bolts below the north light.
      cover(enamel, -0.18, 0.397, 0, 1.009, 0.498, 0.068, 0.043)
      for (let j = 0; j < 3; j++) {
        const y = 0.257 + 0.137 * j
        const cloth = color('fabric', [0x367c92, 0xe6af60, 0xb73934][j])
        tube(cloth, [-0.559, y, 0.077], [0.183, y, 0.077], 0.061, 0.061, 10)
        for (const t of sides) {
          const x = -0.188 + t * 0.388
          tube(trim, [x - 0.033, y, 0.077], [x + 0.033, y, 0.077], 0.052)
          plate(steel, x, y, 0.06, 0.038, 0.092, 0.132, 0.013)
        }
      }
    }
  }

  function shopApron() {
    if (river) {
      // The boiler and steamer share a water circuit behind this panel.
      vents(0.184, 0.531, 0.899, 0.34, 0.233)
      meter(-0.187, 0.537, 0.91, 0.143)
      circuit(
        trim,
        [
          [-0.324, 0.657, 0.884],
          [-0.324, 0.694, 0.966],
          [0.332, 0.694, 0.966],
          [0.332, 0.662, 0.884],
        ],
        0.018,
      )
    } else if (snow) {
      // Staggered drawers keep leather swatches in matching pairs.
      for (let i = 0; i < 3; i++) {
        const y = 0.394 + i * 0.141
        cover(i % 2 ? enamel : steel, 0, y, 0.901, 0.746, 0.128, 0.048, 0.028)
        plate(trim, 0.074, y, 0.936, 0.214, 0.038, 0.039, 0.014)
        plate(color('fabric', [0x955635, 0xc28c51, 0x593735][i]), -0.229, y, 0.929, 0.131, 0.069, 0.023)
      }
    } else if (dune) {
      // Dried seed pods hang in bunches from the stall rail.
      tube(trim, [-0.421, 0.711, 0.931], [0.421, 0.711, 0.931], 0.022)
      for (const t of sides) plate(steel, t * 0.389, 0.716, 0.899, 0.041, 0.063, 0.084)
      for (let i = -3; i <= 3; i++) {
        const h = 0.189 + 0.117 * cos(i * 1.594) ** 2
        const x = i * 0.109
        tube(champagne, [x, 0.715, 0.929], [x, 0.703 - h, 0.929], 0.009)
        for (let j = 0; j < 4; j++)
          local(
            x + (j % 2 ? 0.021 : -0.021),
            0.638 - h * 0.191 * j,
            0.942,
            () => {
              gem(i % 2 ? bud : color('leaf', 0xcb4821), 0, 0, 0, 0.037, 0.065, 0.038)
            },
            0,
            0,
            j % 2 ? 0.49 : -0.49,
          )
      }
    } else {
      cover(enamel, 0, 0.538, 0.892, 0.734, 0.329, 0.059, 0.08)
      for (const t of sides) {
        vents(t * 0.242, 0.542, 0.927, 0.161, 0.197, 4)
        local(t * 0.058, 0.567, 0.936, () => gem(bud, 0, 0, 0, 0.055, 0.121, 0.026), 0, 0, -t * 0.682)
        beam(champagne, [0, 0.457, 0.942], [t * 0.093, 0.609, 0.943], 0.018)
      }
      plate(trim, 0, 0.452, 0.926, 0.113, 0.044, 0.034, 0.012)
    }
  }

  // The utility cupboard backs onto the lane. Each family uses the
  // remaining depth of the annex differently, from log store to sun deck.
  function livingWing() {
    local(0.683, 0.251, -0.513, () => {
      plate(shell, 0, 0.443, 0.245, 0.657, 0.892, 0.474, 0.053, 0.019)
      local(0, 0, 0, () => cabinServices(0.657, 0.876, false), PI)
      plate(steel, 0, 0.89, 0.257, 0.708, 0.078, 0.524, 0.061)
      local(0.334, 0.437, 0.243, () => vents(0, 0, 0, 0.319, 0.418, 7), PI / 2)
    })
    if (river) {
      const planks = color('wood', 0xbc793c)
      ribbon(0.696, 0.807, -0.011, 0.522, 0.576, 3)
      plate(steel, 0.71, 0.308, 0.469, 0.847, 0.114, 1.072, 0.051)
      for (let i = 0; i < 9; i++) plate(planks, 0.71, 0.37, 0.018 + i * 0.115, 0.82, 0.05, 0.106, 0.006)
      for (const x of [0.398, 1.024]) {
        drum(trim, x, 0.857, 0.87, 0.036, 1.056, 0.032, 8)
        drum(shell, x, 0.501, 0.87, 0.068, 0.236, 0.057, 8)
        beam(steel, [x, 1.055, 0.87], [x, 1.33, 0.615], 0.051)
      }
      // Cantilevered slats over a sliding clothes rail.
      for (let i = 0; i < 7; i++) plate(enamel, 0.701, 1.345, -0.364 + i * 0.232, 0.889, 0.063, 0.198, 0.013)
      for (const x of [0.424, 0.982]) plate(steel, x, 1.274, 0.289, 0.096, 0.107, 1.595, 0.016)
      tube(trim, [0.381, 1.125, 0.87], [1.107, 1.125, 0.87], 0.029)
      const towels = [0xdd4a35, 0xf9d89e, 0x3eb2be]
      towels.forEach((shade, i) => {
        const x = 0.499 + i * 0.209,
          h = [0.405, 0.54, 0.331][i]
        cover(color('fabric', shade), x, 1.143 - h / 2, 0.894, 0.178, h, 0.043, 0.016)
        plate(champagne, x, 1.183 - h, 0.918, 0.168, 0.02, 0.014)
        for (const t of sides) plate(steel, x + t * 0.053, 1.12, 0.908, 0.022, 0.086, 0.042)
      })
      for (let i = 0; i < 6; i++) plate(trim, 1.04, 0.52, 0.061 + i * 0.157, 0.029, 0.285, 0.033)
      plate(shell, 1.04, 0.662, 0.423, 0.061, 0.055, 0.942, 0.014)
      plate(steel, 0.723, 1.231, 0.362, 0.499, 0.089, 0.139, 0.022)
      plate(warm, 0.723, 1.183, 0.362, 0.411, 0.023, 0.083, 0.022)
    } else if (dune) {
      // Two deep bays and a ventilated screen keep the room behind in shade.
      plate(body, 0.709, 1.014, 0.127, 0.662, 1.54, 1.195, 0.092, 0.033)
      plate(trim, 0.709, 1.818, 0.127, 0.796, 0.114, 1.366, 0.086, 0.023)
      plate(shell, 0.709, 1.914, 0.127, 0.757, 0.103, 1.291, 0.095)
      for (const s of sides) {
        local(
          1.04,
          0.836,
          0.134 + s * 0.251,
          () => {
            ribbon(0, 0.117, 0, 0.386, 0.811, 2)
            for (let j = -2; j <= 2; j++)
              beam(trim, [-0.192, 0.019 + j * 0.11, 0.104], [0.192, 0.149 + j * 0.11, 0.104], 0.03, 0.039)
            for (const t of sides) plate(body, t * 0.214, 0.089, 0.089, 0.069, 0.968, 0.204, 0.027)
          },
          PI / 2,
        )
      }
      ribbon(0.709, 0.923, 0.745, 0.528, 0.954, 3)
      for (const s of sides) plate(body, 0.709 + s * 0.284, 0.796, 0.876, 0.124, 1.115, 0.365, 0.024)
      local(
        0.709,
        1.313,
        0.897,
        () => {
          band(body, 0.282, 0, 0.132, 0.318, 18, PI / 2, PI)
          band(trim, 0.267, 0.154, 0.045, 0.049, 18, PI / 2, PI)
        },
        0,
        PI / 2,
      )
      plate(enamel, 0.71, 0.448, 0.885, 0.63, 0.317, 0.334, 0.049)
      plate(trim, 0.71, 0.598, 0.885, 0.718, 0.073, 0.385, 0.027)
      for (const j of [-1, 0, 1]) {
        const x = 0.709 + j * 0.168
        drum(color('ceramic', 0xab542b), x, 0.687, 0.939, 0.047, 0.126, 0.076, 8)
        drum(champagne, x, 0.739, 0.939, 0.078, 0.022, 0.079, 8)
        for (const t of [-1, 0, 1])
          local(
            x,
            0.752,
            0.939,
            () => gem(t ? leaf : bud, 0, 0.042, 0, 0.042, 0.099, 0.039),
            0,
            t * 0.187,
            t * 0.814,
          )
      }
      for (let j = -2; j <= 2; j++) plate(trim, 0.738 + j * 0.117, 1.972, 0.142, 0.073, 0.028, 1.05, 0.024)
      plate(shell, 0.709, 1.563, 0.724, 0.526, 0.092, 0.091, 0.021)
      ledStrip(0.709, 1.564, 0.772, 0.284)
    } else if (snow) {
      // Shared firebox, wood crib and insulated flue.
      const copper = color('metal', 0xd37e47)
      plate(steel, 0.756, 0.866, 0.432, 0.735, 1.225, 1.051, 0.089, 0.031)
      cover(shell, 0.753, 0.849, 0.974, 0.699, 1.095, 0.091, 0.079)
      cover(gap, 0.753, 0.975, 1.027, 0.532, 0.457, 0.052, 0.094)
      cover(warm, 0.753, 0.974, 1.053, 0.441, 0.322, 0.026, 0.068)
      for (let i = -2; i <= 2; i++) plate(steel, 0.753 + i * 0.086, 0.973, 1.072, 0.018, 0.35, 0.022)
      vents(0.654, 0.523, 1.029, 0.307, 0.176, 3)
      meter(0.941, 0.531, 1.024, 0.104)
      for (const s of sides) {
        plate(copper, 0.753 + s * 0.222, 1.291, 1.032, 0.045, 0.076, 0.072, 0.009)
        bolt(0.753 + s * 0.222, 0.731, 1.018, 0.037, trim)
      }
      tube(trim, [0.529, 1.288, 1.063], [0.977, 1.288, 1.063], 0.026)
      local(
        1.126,
        0.854,
        0.445,
        () => {
          ribbon(0, 0.238, 0.008, 0.706, 0.404, 3)
          for (let i = 0; i < 5; i++)
            for (let j = 0; j < 2; j++) {
              const x = (i - 2) * 0.147 + j * 0.064,
                y = -0.398 + j * 0.134
              tube(color('wood', 0x805231), [x, y, -0.023], [x, y, 0.103], 0.077)
              tube(color('wood', 0xdeaa6e), [x, y, 0.099], [x, y, 0.116], 0.058)
            }
          plate(trim, 0, -0.089, 0.053, 0.844, 0.048, 0.189, 0.01)
        },
        PI / 2,
      )
      plate(ice, 0.771, 1.514, 0.411, 0.866, 0.123, 1.228, 0.091, 0.021)
      lathe(copper, 0.912, 0.426, [
        [1.539, 0.199, steel],
        [1.683, 0.139],
        [2.305, 0.136],
        [2.338, 0.179, steel],
        [2.53, 0.172],
        [2.59, 0.22, ice],
        [2.699, 0.143],
      ])
      for (let i = 0; i < 3; i++) drum(trim, 0.912, 2.35 + i * 0.078, 0.426, 0.19, 0.028)
      circuit(
        copper,
        [
          [1.103, 1.278, 0.113],
          [1.18, 1.278, 0.113],
          [1.18, 0.992, -0.233],
          [0.978, 0.992, -0.233],
        ],
        0.051,
      )
    } else {
      // A quiet, open moon gate. Its lower arc carries the seat platform.
      ribbon(0.693, 0.813, -0.013, 0.532, 0.501, 3)
      plate(steel, 0.707, 0.319, 0.464, 0.847, 0.131, 1.101, 0.108)
      drum(trim, 0.727, 0.405, 0.574, 0.407, 0.092, 0.389, 24)
      drum(color('fabric', 0x2e8891), 0.727, 0.49, 0.557, 0.321, 0.117, 0.253, 20)
      for (const z of [0.136, 0.935]) {
        local(
          0.722,
          0.891,
          z,
          () => {
            band(shell, 0.475, 0, 0.103, 0.131, 28)
            band(trim, 0.47, 0.066, 0.054, 0.042, 28)
          },
          0,
          PI / 2,
        )
      }
      for (const s of sides) {
        beam(trim, [0.722 + s * 0.451, 1.012, 0.125], [0.722 + s * 0.451, 1.012, 0.962], 0.042)
        bell(0.722 + s * 0.451, 1.027, 0.281, 0.432)
      }
      local(
        0.722,
        0.891,
        0.536,
        () => {
          band(color('fabric', 0xcce9ed), 0.485, 0, 0.027, 0.78, 14, PI - 0.991, 1.982)
          for (const i of [-2, -1, 0, 1, 2]) {
            const a = PI + 0.489 * i
            band(i ? trim : signal, 0.498, 0, 0.037, 0.807, 1, a - 0.032, 0.064)
          }
        },
        0,
        PI / 2,
      )
      for (const z of [0.459, 0.676]) tube(warm, [0.693, 1.337, z], [0.748, 1.337, z], 0.026)
    }
  }

  // Type trays slide out beneath the press. The key block and its
  // registration marks are visible through the open sides of the gantry.
  function blockLibrary() {
    const board = color('wood', 0xa26039),
      grain = color('wood', 0xd9a364)
    plate(shell, 0.731, 0.794, -0.002, 0.553, 1.069, 1.586, 0.068, 0.021)
    local(
      1.01,
      0.842,
      0.005,
      () => {
        for (let j = -2; j <= 2; j++)
          for (const t of sides) {
            const x = t * 0.332,
              y = 0.184 * j
            cover((j + t) % 3 ? board : grain, x, y, 0.017, 0.635, 0.171, 0.064, 0.015)
            plate(trim, x, y, 0.054, 0.188, 0.09, 0.024, 0.01)
            plate(body, x, y, 0.071, 0.145, 0.052, 0.014)
            for (const k of sides) bolt(x + k * 0.237, y, 0.048, 0.022)
          }
      },
      PI / 2,
    )
    for (let i = 0; i < 5; i++) {
      plate(
        i === 2 ? grain : board,
        0.755,
        0.451 + 0.184 * i,
        0.784,
        0.444,
        0.162,
        i === 2 ? 0.277 : 0.117,
        0.021,
      )
      plate(trim, 0.755, 0.451 + 0.184 * i, i === 2 ? 0.92 : 0.845, 0.176, 0.047, 0.053, 0.016)
    }
    for (const x of [0.447, 0.995])
      for (const z of [-0.65, 0.733]) {
        plate(steel, x, 2.155, z, 0.107, 1.329, 0.107, 0.014)
        for (const y of [1.669, 2.626]) plate(trim, x, y, z, 0.175, 0.121, 0.162, 0.022)
        beam(steel, [x, 2.327, z], [x, 2.735, z * 0.556], 0.064)
      }
    plate(steel, 0.713, 2.757, 0.036, 0.741, 0.151, 1.644, 0.096, 0.013)
    plate(steel, 0.737, 1.649, 0.019, 0.677, 0.312, 1.649, 0.052)
    local(
      0.733,
      0.824,
      -0.794,
      () => {
        hatch(0, 0, 0.009, 0.36, 0.706, body)
        vents(0, 0.083, 0.052, 0.25, 0.245, 4)
      },
      PI,
    )
    ledStrip(0.731, 1.637, 0.843, 0.429)
    for (let j = -1; j <= 1; j++) {
      const z = 0.021 + j * 0.474
      plate(grain, 0.757, 1.852, z, 0.59, 0.107, 0.446, 0.02)
      plate(shell, 0.753, 2.113, z, 0.648, 0.109, 0.449, 0.036)
      drum(steel, 0.746, 2.383, z, 0.103, 0.534, 0.102, 10)
      for (let t = 0; t < 4; t++) drum(trim, 0.746, 2.237 + t * 0.108, z, 0.136, 0.044, 0.124, 10)
    }
    plate(steel, -0.173, 1.586, 0.864, 1.094, 0.149, 0.18, 0.019)
    plate(trim, -0.173, 1.675, 0.937, 1.027, 0.066, 0.074, 0.018)
    for (const x of [-0.439, 0.091]) beam(steel, [x, 1.568, 0.661], [x, 2.168, 0.828], 0.061)
    for (let i = 0; i < 2; i++)
      local(
        -0.423 + i * 0.5,
        1.943,
        0.863,
        () => {
          cover(board, 0, 0, 0, 0.473, 0.637, 0.078, 0.019)
          for (const t of sides) {
            plate(grain, t * 0.199, 0, 0.044, 0.023, 0.561, 0.023)
            plate(grain, 0, t * 0.27, 0.045, 0.392, 0.024, 0.024)
          }
          for (let k = 0; k < 4; k++)
            local(
              0,
              0,
              0.039,
              () => {
                gem(grain, 0, 0.107, 0, 0.084, 0.112, 0.033)
              },
              0,
              0,
              ((k + 0.5 * i) * PI) / 2,
            )
          bolt(0, 0, 0.047, 0.042)
          plate(trim, 0, -0.272, 0.076, 0.144, 0.067, 0.041)
        },
        0,
        -0.134,
      )
    // Top drawer weather hood.
    plate(trim, 0.757, 1.357, 0.031, 0.677, 0.108, 1.706, 0.051)
  }

  function surveyLibrary() {
    // A round reading room with a ribbon of glazing. On the terrace a relief
    // compass, roads and well markers face the caravan approach.
    local(-0.124, 1.49, -0.064, () => {
      lathe(
        shell,
        0,
        0,
        [
          [0, 0.817],
          [0.221, 0.778, body],
          [0.326, 0.708, pane],
          [0.987, 0.71, trim],
          [1.075, 0.777],
          [1.169, 0.772, steel],
          [1.217, 0.853],
        ],
        24,
      )
      radial(12, 0.688, 0.661, (i) => {
        plate(i % 3 ? trim : body, 0, 0, 0, i % 3 ? 0.038 : 0.145, 0.757, 0.099, 0.016)
        plate(trim, 0, 0.227, 0.012, 0.379, 0.038, 0.086)
        if (i % 3 === 0) plate(shell, 0, -0.051, 0.051, 0.081, 0.537, 0.045, 0.012)
      })
      band(champagne, 0.822, 0.176, 0.042, 0.056, 32)
      radial(8, 0.761, 0.178, () => plate(trim, 0, 0, 0.014, 0.04, 0.068, 0.121))
    })
    plate(body, 0.769, 0.846, -0.063, 0.519, 1.147, 1.58, 0.146, 0.018)
    local(
      1.031,
      0.848,
      -0.078,
      () => {
        cover(gap, 0, 0, 0, 1.292, 0.791, 0.07, 0.104)
        cover(glass, 0, 0, 0.036, 1.207, 0.687, 0.027, 0.076)
        for (let i = -1; i <= 1; i++) {
          plate(shell, i * 0.289, 0, 0.051, 0.012, 0.646, 0.014)
          plate(shell, 0, i * 0.158, 0.053, 1.106, 0.012, 0.015)
        }
        const route = [
          [-0.536, -0.206],
          [-0.253, 0.114],
          [0.11, -0.091],
          [0.31, 0.233],
          [0.524, 0.122],
        ]
        for (let i = 0; i < route.length; i++) {
          const [x, y] = route[i]
          if (i) beam(champagne, [...route[i - 1], 0.073], [x, y, 0.073], 0.029)
          tube(trim, [x, y, 0.044], [x, y, 0.083], 0.066)
          tube(i % 2 ? warm : led, [x, y, 0.08], [x, y, 0.091], 0.039)
        }
        plate(trim, 0, 0.437, 0.044, 1.293, 0.054, 0.127, 0.02)
      },
      PI / 2,
    )
    local(
      0.743,
      0.845,
      0.763,
      () => {
        drum(steel, 0, 0, 0, 0.397, 0.151, 0.383, 24)
        band(trim, 0.361, 0.097, 0.058, 0.066, 24)
        drum(glass, 0, 0.083, 0, 0.337, 0.039, 0.332, 24)
        radial(16, 0.284, 0.109, (i) => plate(i % 4 ? trim : led, 0, 0, 0, 0.018, 0.031, i % 4 ? 0.048 : 0.13))
        radial(4, 0, 0.127, (i) => {
          const d = i % 2 ? 0.16 : 0.244
          stitch(
            i ? champagne : signal,
            [
              [-0.031, -0.03, 0.021],
              [0.031, -0.03, 0.021],
              [0.03, 0.024, 0.021],
              [-0.03, 0.024, 0.021],
            ],
            [
              [-0.008, -0.004, d],
              [0.008, -0.004, d],
              [0.008, 0.004, d],
              [-0.008, 0.004, d],
            ],
            true,
            true,
          )
        })
        drum(trim, 0, 0.124, 0, 0.061, 0.077, 0.045, 8)
      },
      0,
      PI / 2,
      -0.32,
    )
    for (const t of sides) {
      plate(steel, 0.868, 1.48, t * 0.544, 0.271, 0.141, 0.327, 0.062)
      lathe(
        trim,
        0.871,
        t * 0.548,
        [
          [1.54, 0.12],
          [1.644, 0.059],
          [2.301, 0.036],
          [2.407, 0.086, warm],
          [2.548, 0.074, trim],
          [2.581, 0.097],
          [2.69, 0.038],
        ],
        10,
      )
      beam(trim, [0.868, 2.581, t * 0.548], [0.568, 2.695, t * 0.548], 0.047)
    }
    antenna(-0.697, 1.411, -0.832, 0.998)
  }

  function faultLibrary() {
    // Cross-section through the mine. Two lit galleries terminate at
    // the central lift. The steel gauge runs outside the relief.
    plate(steel, 0.724, 1.581, -0.083, 0.503, 2.614, 1.342, 0.058, 0.021)
    local(
      0.981,
      1.609,
      -0.083,
      () => {
        plate(gap, 0, 0, 0, 1.254, 2.437, 0.062, 0.016)
        const layers = [0x6a7479, 0xb8b9ad, 0x995838, 0xd48743, 0x7f969d, 0xb77551, 0x512e2c]
        for (let j = 0; j < layers.length; j++) {
          const p = color('stone', layers[j])
          for (const s of sides) {
            const edge = (t, z) => {
              const v = -1.002 + (j + t) * 0.292 - s * 0.066
              return [
                [s * 0.029, v - 0.056, z],
                [s * 0.366, v + 0.052, z],
                [s * 0.555, v - 0.012, z],
              ]
            }
            const a = edge(0, 0.022),
              b = edge(0, 0.091),
              c = edge(0.962, 0.091),
              d = edge(0.962, 0.022)
            // Individual blocks break at the fault line.
            for (let k = 0; k < 2; k++) {
              const face = (u, v) =>
                s === 1 ? [u[k], u[k + 1], v[k + 1], v[k]] : [u[k + 1], u[k], v[k], v[k + 1]]
              stitch(p, face(a, d), face(b, c), true, true)
            }
          }
        }
        plate(trim, 0, 0.029, 0.067, 0.052, 2.275, 0.113)
        for (const t of sides) {
          plate(gap, t * 0.205, t * 0.497, 0.102, 0.462, 0.109, 0.059)
          ledStrip(t * 0.219, t * 0.497, 0.13, 0.367)
        }
        for (const x of [-0.598, 0.598]) {
          plate(trim, x, 0, 0.062, 0.041, 2.325, 0.157)
          for (let j = -7; j <= 7; j++) plate(body, x, j * 0.145, 0.155, j % 2 ? 0.046 : 0.098, 0.019, 0.038)
        }
        local(0, 0.081, 0.142, () => {
          plate(steel, 0, 0, 0, 1.227, 0.08, 0.082)
          plate(signal, 0, 0, 0.041, 0.236, 0.213, 0.067, 0.017)
          bolt(0, 0, 0.075, 0.052)
        })
      },
      PI / 2,
    )
    for (const t of sides) {
      const z = -0.074 + t * 0.738
      plate(enamel, 0.787, 1.559, z, 0.572, 2.653, 0.166, 0.033)
      local(
        0.793,
        1.571,
        z + t * 0.087,
        () => {
          for (let j = -2; j <= 2; j++) {
            const y = j * 0.489
            plate(trim, 0, y - 0.245, 0, 0.506, 0.053, 0.043)
            beam(
              signal,
              [-0.234, y - 0.245 * (j % 2 ? 1 : -1), 0.013],
              [0.234, y + 0.245 * (j % 2 ? 1 : -1), 0.013],
              0.066,
            )
          }
          cover(steel, 0, 0.65, 0.056, 0.474, 0.491, 0.123)
          monitor(0, 0.665, 0.114, 0.363, 0.289)
          stripes(0, 0.472, 0.118, 0.362, 0.053)
        },
        t < 0 ? PI : 0,
      )
      beam(trim, [1.072, 2.648, z], [0.666, 3.059, z], 0.094)
    }
    plate(ice, 0.837, 2.909, -0.08, 0.711, 0.101, 1.734, 0.093, 0.024)
    plate(steel, 0.801, 0.31, -0.079, 0.688, 0.158, 1.78, 0.072)
  }

  function sutraLibrary() {
    // Scrolls are stored upright in two rings, leaving the reading
    // lantern and its smaller projecting eave visible behind the stacks.
    local(
      0.912,
      0.252,
      0.046,
      () => {
        const paper = color('fabric', 0xffdfa7)
        drum(steel, 0, 0.685, 0, 0.317, 1.379, 0.301, 16)
        for (const y of [0.089, 0.685, 1.295]) {
          drum(trim, 0, y, 0, 0.409, 0.084, 0.393, 16)
          drum(shell, 0, y + 0.051, 0, 0.38, 0.047, 0.376, 16)
        }
        for (let j = 0; j < 2; j++)
          radial(
            10,
            0.322,
            0.423 + j * 0.601,
            (i) => {
              lathe(
                trim,
                0,
                0,
                [
                  [-0.216, 0.089],
                  [-0.178, 0.086, i % 4 ? paper : signal],
                  [0.178, 0.081],
                  [0.216, 0.09],
                ],
                6,
              )
              plate(shell, 0, 0.018, 0.076, 0.046, 0.218, 0.022)
              plate(champagne, 0, 0.064, 0.092, 0.024, 0.115, 0.014)
            },
            (j * PI) / 10,
          )
        lathe(
          shell,
          0,
          0,
          [
            [1.294, 0.367],
            [1.468, 0.293, trim],
            [1.514, 0.284, pane],
            [1.95, 0.269, trim],
            [2.074, 0.368],
            [2.183, 0.081],
          ],
          16,
        )
        radial(8, 0.264, 1.729, () => plate(trim, 0, 0, 0, 0.038, 0.469, 0.047))
        drum(steel, 0, 2.183, 0, 0.091, 0.119, 0.048)
        gem(led, 0, 2.281, 0, 0.072, 0.157, 0.072)
      },
      0,
      0,
      0,
      0.849,
    )
    for (const z of [-0.718, 0.803]) {
      beam(trim, [0.227, 1.596, z], [0.863, 1.671, z * 0.237 + 0.046], 0.082)
      bell(0.453, 1.631, z * 0.729 + 0.016, 0.497)
    }
  }

  function floodShrine() {
    // The skiff signal above the entrance also serves as the flood alarm.
    // Its hull tapers to two upward rakes. Bells hang from the keel.
    const cinnabar = color('paint', 0xc13e23)
    local(0, 1.972, 0.577, () => {
      const keel = (x) => {
        const f = x * x
        return [
          [x, -0.139 + f * 0.373, -0.172 + f * 0.14],
          [x, 0.078 + f * 0.421, -0.282 + f * 0.213],
          [x, 0.078 + f * 0.421, 0.282 - f * 0.213],
          [x, -0.139 + f * 0.373, 0.172 - f * 0.14],
        ]
      }
      for (let i = 0; i < 12; i++) {
        const a = keel(i / 6 - 1),
          b = keel((i + 1) / 6 - 1)
        stitch(i === 0 || i === 11 ? cinnabar : enamel, a, b, i === 0, i === 11)
        for (const j of [1, 2]) beam(trim, a[j], b[j], 0.051)
        if (i > 0 && i < 11) beam(i % 2 ? trim : signal, a[2], a[3], 0.044)
      }
      plate(steel, 0, 0.121, 0, 0.503, 0.137, 0.353, 0.05)
      drum(trim, 0, 0.177, 0, 0.163, 0.196, 0.131)
      drum(cinnabar, 0, 0.61, 0, 0.039, 0.768, 0.027)
      tube(trim, [-0.433, 0.852, 0], [0.554, 0.852, 0], 0.027)
      // The two sails meet along the mast but bow in opposite directions.
      for (const s of sides) {
        const sailcloth = color('fabric', s === 1 ? 0xffdb92 : 0xd74e30)
        const edge = (v, z) => {
          const u = s * (0.679 - 0.405 * v),
            billow = 0.107 * sin(PI * v)
          return [
            [s * 0.014, 0.288 + 0.598 * v, z],
            [u, 0.221 + 0.644 * v, z + billow],
          ]
        }
        for (let j = 0; j < 5; j++) {
          const fan = (z) => {
            const a = edge(j / 5, z),
              b = edge((j + 1) / 5, z)
            return s === 1 ? [...a, b[1], b[0]] : [a[1], a[0], ...b]
          }
          stitch(sailcloth, fan(-0.025), fan(0.023), true, true)
          beam(trim, ...edge(j / 5, 0.029), 0.025)
        }
        beam(trim, edge(1, 0)[1], [s * 0.034, 0.853, 0], 0.045)
      }
      gem(warm, 0, 1.024, 0, 0.091, 0.138, 0.087)
    })
    for (const s of sides) {
      const x = 0.743 * s
      lathe(
        shell,
        x,
        0.563,
        [
          [0.246, 0.137],
          [0.386, 0.165, trim],
          [0.514, 0.102],
          [1.755, 0.071, steel],
          [1.949, 0.132],
          [2.16, 0.117],
        ],
        12,
      )
      for (let i = 0; i < 9; i++)
        plate(i % 3 ? steel : cinnabar, x, 1.113 + 0.092 * i, 0.643, i % 3 ? 0.126 : 0.205, 0.036, 0.047)
      beam(trim, [x, 1.892, 0.54], [x, 1.308, 0.117], 0.069)
      // Davits keep the rescue floats above the collection boxes.
      tube(trim, [x, 1.435, 0.562], [x, 1.435, 0.754], 0.044)
      local(
        x,
        1.245,
        0.739,
        () => {
          band(cinnabar, 0.193, 0, 0.095, 0.099, 24)
          radial(4, 0.192, 0, () => plate(body, 0, 0, 0, 0.073, 0.114, 0.114, 0.011), PI / 4)
        },
        0,
        PI / 2,
      )
      local(x, 0.632, 0.749, () => {
        plate(steel, 0, -0.163, 0, 0.42, 0.439, 0.316, 0.036, 0.019)
        plate(cinnabar, 0, 0.128, 0, 0.451, 0.178, 0.321, 0.03, 0.015)
        cover(body, 0, -0.041, 0.159, 0.386, 0.218, 0.043)
        plate(gap, 0, 0.079, 0.19, 0.192, 0.036, 0.025)
        for (const t of sides) bolt(t * 0.122, -0.066, 0.181, 0.019)
        plate(gap, 0, 0.218, 0, 0.263, 0.021, 0.044)
      })
      bell(s * 0.411, 1.909, 0.558, 0.585)
    }
  }

  function springShrine() {
    // A thin crescent picks up the two feed lines from the spring.
    // Both taps drain into their own footed basins, clear of the entrance.
    local(0, 2.854, 0.149, () => {
      const section = (u) => {
        const a = u * 2.169,
          s = sin(a),
          c = -cos(a),
          w = (1 - u * u) * 0.179 + 0.023
        return [
          [s * 0.876, c * 0.876, -0.078],
          [s * 0.876, c * 0.876, 0.078],
          [s * (0.876 - w), c * (0.876 - w), 0.078],
          [s * (0.876 - w), c * (0.876 - w), -0.078],
        ].reverse()
      }
      for (let i = -16; i < 16; i++)
        stitch(i % 4 === 0 ? champagne : trim, section(i / 16), section((i + 1) / 16), i === -16, i === 15)
      local(0, 0, 0, () => band(led, 0.854, 0.079, 0.029, 0.018, 32, -2.071, 4.142), 0, PI / 2)
      const pendant = color('glass', 0x26aaba)
      lathe(
        pendant,
        0,
        0,
        [
          [-0.343, 0.041],
          [-0.253, 0.187],
          [-0.133, 0.216],
          [0.02, 0.174],
          [0.332, 0.022],
        ],
        12,
      )
      band(trim, 0.215, -0.135, 0.023, 0.051, 12)
      gem(led, 0, 0.341, 0, 0.062, 0.085, 0.062)
    })
    for (const s of sides) {
      const x = 0.711 * s
      tube(trim, [s * 0.727, 3.316, 0.148], [0, 3.171, 0.149], 0.018)
      circuit(
        trim,
        [
          [s * 0.66, 2.31, 0.166],
          [x, 1.954, 0.305],
          [x, 1.314, 0.432],
          [x, 0.514, 0.432],
        ],
        0.079,
      )
      drum(shell, x, 1.031, 0.431, 0.144, 1.549, 0.089, 10)
      for (const y of [0.385, 1.223, 1.578]) drum(champagne, x, y, 0.432, 0.162, 0.069, 0.135, 10)
      local(x, 0.25, 0.752, () => {
        lathe(
          color('ceramic', 0x198686),
          0,
          0,
          [
            [-0.004, 0.201, trim],
            [0.067, 0.224],
            [0.212, 0.129],
            [0.369, 0.269, trim],
            [0.452, 0.265],
            [0.481, 0.24],
          ],
          16,
        )
        drum(water, 0, 0.482, 0, 0.214, 0.019, 0.221)
        circuit(
          trim,
          [
            [0, 0.742, -0.298],
            [0, 0.761, -0.087],
            [0, 0.689, 0],
          ],
          0.042,
        )
        tube(water, [0, 0.703, 0], [0, 0.482, 0], 0.021, 0.032)
        drum(champagne, 0, 0.498, 0, 0.063, 0.011, 0.065, 12)
        meter(0, 1.129, -0.196, 0.127)
        plate(steel, 0, 1.129, -0.269, 0.159, 0.165, 0.155, 0.038)
      })
      tube(trim, [x, 1.76, 0.39], [x, 1.63, -0.428], 0.053)
      gem(led, x, 1.707, 0.513, 0.055)
    }
  }

  function rollCallShrine() {
    // A lamp-room gate. The punch clock spans the mine entrance and
    // pairs of tag boards show which miners still have a tag underground.
    for (const s of sides) {
      const x = 0.737 * s
      truss(x, 0.274, 0.563, 0.29, 1.925, 5)
      plate(steel, x, 0.317, 0.561, 0.462, 0.147, 0.483, 0.053)
      plate(steel, x, 2.236, 0.561, 0.466, 0.172, 0.251, 0.041)
      beam(shell, [x, 2.216, 0.574], [s * 0.146, 2.754, 0.574], 0.177)
      beam(trim, [x, 2.219, 0.555], [x, 1.37, -0.326], 0.083)
      beam(ice, [x, 2.33, 0.575], [s * 0.186, 2.834, 0.575], 0.093, 0.224)
      tube(trim, [x, 2.157, 0.566], [x, 2.157, 0.751], 0.121, 0.087)
      bolt(x, 2.157, 0.748, 0.065)
      local(x, 1.08, 0.74, () => {
        plate(shell, 0, 0, -0.086, 0.152, 0.851, 0.263, 0.043)
        cover(steel, 0, 0, 0, 0.576, 1.113, 0.151, 0.057)
        cover(gap, 0, 0, 0.086, 0.496, 0.911, 0.053)
        for (let row = -2; row <= 2; row++)
          for (let col = -1; col <= 1; col++) {
            const u = col * 0.15,
              v = row * 0.169
            const absent = (row + 2 + (s + 1) * 2 + col * 2 + variant) % 5 === 0
            if (!absent) {
              cover(row === -1 ? signal : trim, u, v, 0.129, 0.123, 0.139, 0.043, 0.016)
              plate(gap, u, v - 0.023, 0.152, 0.067, 0.026, 0.018)
            }
            bolt(u, v + 0.038, absent ? 0.111 : 0.151, 0.019)
          }
        ledStrip(0, 0.496, 0.081, 0.387, s < 0 ? warm : led)
      })
    }
    plate(steel, 0, 2.026, 0.564, 1.876, 0.167, 0.247, 0.035)
    stripes(0, 2.027, 0.688, 1.009, 0.093, 11)
    local(0, 2.605, 0.56, () => {
      local(
        0,
        0,
        0.094,
        () => {
          drum(steel, 0, 0, 0, 0.433, 0.131, 0.425, 24)
          drum(glass, 0, 0.083, 0, 0.388, 0.054, 0.372, 24)
          band(trim, 0.396, 0.104, 0.045, 0.073, 24)
          radial(12, 0.324, 0.115, (i) =>
            plate(i % 3 ? alloy : led, 0, 0, 0, i % 3 ? 0.023 : 0.041, 0.024, i % 3 ? 0.056 : 0.091),
          )
          drum(trim, 0, 0.134, 0, 0.048, 0.082, 0.04, 8)
          local(0, 0.135, 0, () => plate(warm, 0, 0, 0.11, 0.025, 0.024, 0.317), 2.28 + variant * 0.517)
          local(0, 0.154, 0, () => plate(led, 0, 0, 0.063, 0.038, 0.028, 0.227), 4.643 + variant * 0.21)
        },
        0,
        PI / 2,
      )
      local(
        0,
        0,
        -0.051,
        () => {
          drum(steel, 0, 0, 0, 0.438, 0.059, 0.422, 24)
        },
        0,
        PI / 2,
      )
      local(0, 0, -0.071, () => vents(0, 0, 0.019, 0.453, 0.29), PI)
      drum(steel, 0, -0.435, 0, 0.086, 0.211, 0.112)
      local(0, 0, 0.029, () => band(shell, 0.445, 0, 0.094, 0.197, 24), 0, PI / 2)
      bell(0, -0.529, 0, 0.835)
    })
    // The fixture hangs just below the header.
    for (const s of sides) tube(trim, [s * 0.177, 1.971, 0.571], [0, 1.899, 0.574], 0.022)
  }

  function starShrine() {
    // A fixed star chart, unlike the motorised armillary at the observatory.
    // The chart's different inclinations are braced to a single pole.
    lathe(
      trim,
      0,
      -0.324,
      [
        [2.041, 0.168],
        [2.298, 0.118],
      ],
      12,
    )
    tube(trim, [0, 2.199, -0.324], [0, 2.559, -0.066], 0.101, 0.051)
    tube(trim, [0, 2.495, -0.066], [0, 3.794, -0.066], 0.046, 0.028)
    local(0, 3.027, -0.066, () => {
      local(
        0,
        0,
        0,
        () => {
          band(shell, 0.873, 0, 0.081, 0.132, 40)
          band(trim, 0.88, 0.071, 0.037, 0.039, 40)
          radial(16, 0.853, 0, (i) =>
            plate(i % 4 ? trim : signal, 0, 0, 0, i % 4 ? 0.028 : 0.081, 0.141, i % 4 ? 0.109 : 0.206),
          )
          const stars = [
            [-0.858, 0.151],
            [-0.537, 0.238],
            [-0.33, 0.024],
            [-0.076, 0.038],
            [0.149, -0.214],
            [0.534, -0.083],
            [0.437, 0.286],
            [-0.076, 0.038],
          ]
          for (let j = 1; j < stars.length; j++) {
            const pt = ([x, z]) => [x, 0.077, z]
            tube(champagne, pt(stars[j - 1]), pt(stars[j]), 0.017)
            if (j < 7) gem(led, ...pt(stars[j]), 0.069)
          }
        },
        0,
        1.187,
        0.209,
      )
      local(
        0,
        0,
        0,
        () => {
          band(trim, 0.986, 0, 0.042, 0.051, 32)
          radial(4, 0.978, 0, () => gem(signal, 0, 0, 0, 0.09, 0.083, 0.257))
          for (const s of sides) beam(trim, [0, 0, 0], [0.992 * s, 0, 0], 0.026)
        },
        0,
        0.19,
        0.413,
      )
      gem(champagne, 0, 0, 0, 0.129)
      gem(led, 0, 0.812, 0, 0.098, 0.176, 0.086)
    })
    for (const s of sides) {
      const x = s * 0.789
      lathe(
        shell,
        x,
        0.539,
        [
          [0.247, 0.18],
          [0.381, 0.153, trim],
          [0.573, 0.081],
          [1.752, 0.046],
          [1.859, 0.087],
          [1.945, 0.036],
        ],
        10,
      )
      gem(led, x, 1.955, 0.541, 0.062, 0.129, 0.061)
      beam(trim, [x, 1.777, 0.547], [x + s * 0.059, 1.63, -0.111], 0.061)
      tube(trim, [x - 0.218, 1.539, 0.539], [x + 0.218, 1.539, 0.539], 0.032)
      for (let i = -1; i <= 1; i++) {
        const u = x + i * 0.126,
          h = i === 0 ? 0.862 : 0.664
        plate(color('fabric', i ? primary : 0x20a394), u, 1.534 - h / 2, 0.568, 0.118, h, 0.033)
        plate(champagne, u, 1.562 - h, 0.574, 0.122, 0.057, 0.054)
        gem(body, u, 1.363, 0.589, 0.042, 0.106, 0.019)
        bell(u, 1.541 - h, 0.553, 0.256)
      }
    }
  }

  function campBay(i) {
    const sector = Math.min(i, 10 - i)
    if (!sector || (!snow && sector < 2) || (sky && sector < 4)) return
    plate(i % 3 ? body : shell, 0, 0.927, 0, 0.556, 1.329, 0.094, 0.029, 0.014)
    if (snow && sector === 1) return
    if (snow && (sector === 2 || sector === 3)) {
      vents(0, 0.573, 0.049, 0.374, 0.295, 5)
      return
    }
    // Side windows and roll-up storm flaps. The interior carries the
    // corresponding glass and mullions where the shelter is open.
    const sideWindow = sector === 5 || (sector === 3 && !river)
    if (sideWindow) {
      cover(steel, 0, 0.937, 0.039, 0.449, 0.862, 0.072, 0.056)
      cover(pane, 0, 0.937, 0.077, 0.385, 0.771, 0.033, 0.047)
      for (const t of sides) plate(trim, 0, 0.933 + 0.207 * t, 0.095, 0.431, 0.023, 0.032)
      plate(trim, 0, 0.937, 0.108, 0.022, 0.793, 0.032)
      if (!snow) {
        cover(pane, 0, 0.94, -0.046, 0.383, 0.756, 0.039, 0.045)
        for (const t of sides) plate(trim, t * 0.078, 0.942, -0.07, 0.027, 0.755, 0.024)
      }
    } else if (river) {
      cover(enamel, 0, 0.907, 0.061, 0.412, 0.984, 0.112, 0.127)
      cover(pane, 0, 0.902, 0.116, 0.349, 0.904, 0.03, 0.153)
      for (let j = -2; j <= 2; j++) {
        const h = 0.084 * Math.abs(j)
        beam(trim, [-0.176 + h, 0.897 + j * 0.144, 0.147], [0.176 - h, 0.897 + j * 0.144, 0.147], 0.027)
      }
      plate(trim, 0, 0.902, 0.142, 0.026, 0.913, 0.029)
    } else if (dune) {
      ribbon(0, 0.862, 0.057, 0.405, 0.692, 2)
      for (let j = 0; j < 3; j++)
        local(0, 1.171 - j * 0.139, 0.157, () => plate(trim, 0, 0, 0, 0.458, 0.03, 0.16, 0.014), 0, 0.378)
      for (const t of sides) beam(steel, [0.183 * t, 0.831, 0.066], [0.183 * t, 1.234, 0.203], 0.032)
    } else {
      vents(0, 1.176, 0.046, 0.431, 0.291)
      hatch(0, 0.698, 0.051, 0.371, 0.433)
    }
    tube(shell, [-0.235, 1.436, 0.094], [0.235, 1.436, 0.094], 0.058)
    for (const t of sides) tube(trim, [0.159 * t, 1.436, 0.089], [0.199 * t, 1.436, 0.089], 0.069)
  }

  function stageCamp() {
    const velvet = color('fabric', 0xb7242d)
    drum(color('wood', 0xad713e), 0, 0.316, 0, 1.007, 0.127, 1.035, 24)
    band(trim, 1.027, 0.357, 0.036, 0.042, 24, -0.817, 1.634)
    // A lit, fan-shaped backdrop behind the small stage.
    local(0, 0.48, -0.257, () => {
      cover(enamel, 0, 0.467, 0, 1.674, 1.194, 0.132, 0.148)
      local(
        0,
        0.084,
        0.083,
        () => {
          band(trim, 0.671, 0, 0.047, 0.076, 24, PI / 2, PI)
          for (let j = 0; j < 10; j++) {
            const a = PI / 2 + ((j + 0.031) * PI) / 10
            band(j % 2 ? velvet : color('fabric', 0xf6b048), 0.418, 0, 0.444, 0.047, 3, a, 0.296)
            beam(trim, [0, 0.022, 0], [0.655 * sin(a), 0.022, 0.655 * cos(a)], 0.023)
          }
          drum(trim, 0, 0, 0, 0.194, 0.095, 0.173, 16)
          drum(warm, 0, 0.05, 0, 0.114, 0.021, 0.105, 16)
        },
        0,
        PI / 2,
      )
    })
    for (const t of sides) {
      // Main curtain, cinched at the brass rings.
      for (let j = -1; j <= 1; j++) {
        const x = t * (0.632 + j * 0.098),
          z = 0.684 + j * 0.042
        tube(velvet, [x, 0.373, z], [t * 0.619, 0.791, 0.689], 0.087, 0.054, 8)
        tube(velvet, [t * 0.619, 0.791, 0.689], [x - 0.142 * t, 1.575, z], 0.054, 0.104, 8)
      }
      drum(champagne, t * 0.619, 0.797, 0.689, 0.094, 0.104, 0.107)
      gem(trim, t * 0.587, 0.722, 0.791, 0.044, 0.121, 0.034)
      plate(steel, t * 0.553, 1.572, 0.785, 0.071, 0.154, 0.383, 0.012)
      local(
        t * 0.605,
        1.57,
        0.918,
        () => {
          tube(steel, [0, 0, 0], [0, -0.157, 0], 0.024)
          tube(signal, [0, -0.158, -0.052], [0, -0.158, 0.092], 0.084, 0.111, 10)
          tube(warm, [0, -0.158, 0.092], [0, -0.158, 0.116], 0.091, 0.086, 10)
        },
        -t * 0.281,
      )
    }
    plate(enamel, 0, 1.507, 0.944, 1.632, 0.124, 0.143, 0.037, 0.012)
    plate(trim, 0, 1.574, 0.926, 1.688, 0.045, 0.148, 0.029)
    for (let i = -4; i <= 4; i++) gem(i % 2 ? champagne : warm, i * 0.133, 1.507, 1.018, 0.046, 0.061, 0.046)
    for (let j = -2; j <= 2; j++)
      local(
        0,
        0,
        0,
        () => {
          plate(steel, 0, 0.414, 0.957, 0.116, 0.088, 0.096, 0.016)
          ledStrip(0, 0.416, 1.003, 0.068, warm, 0.031)
        },
        j * 0.199,
      )
  }

  function tradeCamp() {
    // Two sample counters and an awning, with a lane between them.
    const cloth = [0x137673, 0xe97237, 0xe3b05f, 0xb13937, 0x3d6284]
    portal(0, 0.254, -0.386, 0.693, 1.274)
    plate(body, 0, 0.916, -0.469, 1.425, 1.313, 0.107, 0.032)
    for (const t of sides) {
      local(
        0.559 * t,
        0,
        0.519,
        () => {
          plate(enamel, 0, 0.43, 0, 0.53, 0.376, 0.651, 0.047)
          plate(trim, 0, 0.643, 0, 0.567, 0.079, 0.687, 0.034)
          for (let i = 0; i < 4; i++) {
            const x = (i - 1.5) * 0.123
            const p = color('fabric', cloth[(i + variant + (t === 1 ? 2 : 0)) % 5])
            const len = [0.291, 0.201, 0.33, 0.213][i]
            plate(p, x, 0.699, 0.139, 0.117, 0.046, 0.508)
            plate(p, x, 0.706 - len / 2, 0.381, 0.118, len, 0.033)
            plate(champagne, x, 0.745 - len, 0.399, 0.11, 0.023, 0.014)
            tube(p, [x - 0.059, 0.767, 0.152], [x + 0.059, 0.767, 0.152], 0.086)
          }
          for (let i = -1; i <= 1; i++) {
            const x = i * 0.135,
              h = 0.463 - i * 0.089 * t
            drum(color('fabric', cloth[i + 1]), x, 0.676 + h / 2, -0.219, 0.069, h, 0.072, 10)
            drum(trim, x, 0.81, -0.219, 0.073, 0.053, 0.075, 10)
            drum(steel, x, 0.692 + h, -0.219, 0.052, 0.052, 0.048, 8)
          }
        },
        t * 0.219,
      )
      const x = 0.801 * t
      beam(trim, [x, 0.25, 0.658], [x, 1.473, 0.99], 0.053)
      beam(steel, [x, 1.038, 0.426], [x, 1.471, 0.978], 0.052)
      lathe(
        body,
        x,
        0.664,
        [
          [0.24, 0.095],
          [0.331, 0.085],
          [0.488, 0.057],
        ],
        10,
      )
    }
    for (let i = -5; i <= 5; i++) {
      const p = color('fabric', i % 2 ? 0xe05e36 : 0xffd994)
      local(i * 0.158, 1.491, 0.915, () => plate(p, 0, 0, 0, 0.156, 0.046, 0.529, 0.013), 0, 0.316)
      cover(p, 0.158 * i, 1.353, 1.162, 0.156, 0.167, 0.056, 0.051)
      plate(champagne, 0.158 * i, 1.313, 1.191, 0.079, 0.027, 0.016)
    }
    tube(trim, [-0.872, 1.388, 1.132], [0.872, 1.388, 1.132], 0.029)
    tube(steel, [-0.794, 1.556, 0.664], [0.794, 1.556, 0.664], 0.047)
  }

  function geologyCamp() {
    // Twin extractors keep the rock cutting station under negative pressure.
    for (const t of sides) {
      local(
        0.912 * t,
        1.203,
        0,
        () => {
          cover(shell, 0, 0, 0.014, 0.545, 0.559, 0.141, 0.111)
          turbine(0, 0, 0.154, 0.205, 0, 0.107)
        },
        (t * PI) / 2,
      )
      local(
        t * 0.538,
        0,
        0.766,
        () => {
          cover(steel, 0, 0.731, 0.036, 0.497, 0.947, 0.183, 0.059)
          plate(shell, 0, 0.429, 0.175, 0.474, 0.299, 0.228, 0.044)
          plate(trim, 0, 0.584, 0.187, 0.518, 0.073, 0.279, 0.022)
          if (t < 0) {
            // Cylindrical cores in split trays with numbered end stops.
            for (let j = 0; j < 3; j++) {
              const x = (j - 1) * 0.128
              for (let k = 0; k < 3; k++)
                drum(
                  color('stone', [0x8e6857, 0xc08443, 0x93a5aa][(k + j + variant) % 3]),
                  x,
                  0.68 + 0.127 * k,
                  0.206,
                  0.057,
                  0.129,
                  0.056,
                )
              for (const y of [0.671, 0.926]) drum(signal, x, y, 0.21, 0.062, 0.036, 0.065, 8)
            }
            plate(steel, 0, 0.804, 0.152, 0.423, 0.051, 0.117)
            stripes(0, 0.443, 0.294, 0.326, 0.062)
          } else {
            monitor(0, 0.989, 0.143, 0.394, 0.291)
            vents(0, 0.452, 0.293, 0.368, 0.14, 4)
            for (let j = -1; j <= 1; j++)
              gem(color('stone', j ? 0x786357 : 0xf2b356), j * 0.124, 0.68, 0.196, 0.081, 0.109, 0.094)
          }
          plate(ice, 0, 1.204, 0.083, 0.502, 0.071, 0.314, 0.086)
        },
        (t * PI) / 5,
      )
      beam(trim, [t * 0.697, 1.673, -0.693], [t * 0.971, 0.249, -0.408], 0.038)
    }
    portal(0, 0.25, 0.889, 0.563, 1.224)
    local(-0.594, 1.657, -0.431, () => {
      drum(steel, 0, 0.289, 0, 0.071, 0.659, 0.049, 8)
      for (const t of sides) beam(trim, [0, 0.428, 0], [t * 0.191, 0.061, -0.178], 0.031)
      antenna(-0.314, 0.389, -0.066, 0.809)
      tube(trim, [0, 0.449, 0], [-0.314, 0.449, -0.066], 0.026)
      local(
        0,
        0.722,
        0,
        () => {
          lathe(
            ice,
            0,
            0,
            [
              [-0.158, 0.051],
              [-0.112, 0.177],
              [0.023, 0.318],
              [0.065, 0.314, glass],
              [0.023, 0.204],
              [0.015, 0.097],
            ],
            16,
          )
          drum(trim, 0, 0.101, 0, 0.023, 0.196, 0.024, 8)
          gem(led, 0, 0.213, 0, 0.048)
        },
        0.633,
        0.794,
      )
    })
  }

  function pilgrimCamp() {
    // An open exchange pavilion with a circle of seats around the atlas.
    const textile = color('fabric', 0x488f95)
    for (const t of sides) {
      for (let j = 0; j < 3; j++)
        local(
          0,
          0,
          0,
          () => {
            plate(shell, 0, 0.366, 0.676, 0.319, 0.244, 0.252, 0.043)
            plate(trim, 0, 0.489, 0.676, 0.355, 0.041, 0.283, 0.031)
            plate(textile, 0, 0.537, 0.676, 0.321, 0.076, 0.259, 0.043, 0.023)
          },
          t * (0.982 + j * 0.61),
        )
      local(0.893 * t, 0.943, 0.282, () => {
        tube(trim, [0, 0.517, -0.26], [0, 0.517, 0.244], 0.036)
        plate(textile, 0, 0.047, 0, 0.054, 0.964, 0.392, 0.019)
        for (let j = -1; j <= 1; j++) {
          plate(champagne, 0.026 * t, -0.274, 0.105 * j, 0.023, 0.169, 0.045)
          gem(body, 0.033 * t, 0.191, 0.101 * j, 0.031, 0.186 - Math.abs(j) * 0.052, 0.052)
        }
        tube(trim, [0, -0.419, -0.213], [0, -0.419, 0.214], 0.025)
      })
    }
    drum(steel, 0, 0.474, 0, 0.223, 0.449, 0.159, 12)
    drum(trim, 0, 0.697, 0, 0.37, 0.098, 0.393, 16)
    drum(glass, 0, 0.761, 0, 0.338, 0.047, 0.327, 16)
    for (const t of sides) {
      plate(color('fabric', 0xfde8ae), 0.109 * t, 0.796, 0, 0.232, 0.021, 0.335, 0.024)
      tube(trim, [0.214 * t, 0.818, -0.197], [0.214 * t, 0.818, 0.197], 0.037)
      for (let j = -1; j <= 1; j++)
        plate(shell, 0.107 * t, 0.809, j * 0.061, 0.099 + t * j * 0.021, 0.011, 0.022)
    }
    band(trim, 0.802, 2.066, 0.043, 0.045, 32)
    radial(5, 0.791, 2.064, () => {
      beam(trim, [0, 0, 0.026], [0, -0.287, -0.158], 0.034)
      bell(0, 0, 0.022, 0.411)
    })
  }

  function encampment() {
    disk()
    radial(
      10,
      0.971,
      0.25,
      (i) => {
        if (!snow && (i === 0 || i === 9)) return
        craneLeg(0, 0, 0, 1.423, 0.109)
      },
      PI / 10,
    )
    radial(10, 0.916, 0, campBay)
    lathe(
      steel,
      0,
      0,
      [
        [1.53, 0.969],
        [1.625, 1.021, trim],
        [1.669, 1.019],
        [1.763, 0.677],
      ],
      20,
    )
    if (snow) {
      lathe(
        color('fabric', primary),
        0,
        0,
        [
          [1.627, 1.132, steel],
          [1.731, 1.145],
          [1.964, 0.874, ice],
          [2.116, 0.583],
          [2.146, 0.461],
        ],
        12 + 2 * variant,
      )
      radial(
        8,
        0.851,
        1.934,
        () => {
          beam(trim, [0, -0.219, 0.279], [0, 0.171, -0.284], 0.052)
          plate(shell, 0, -0.201, 0.278, 0.184, 0.068, 0.067, 0.017)
        },
        PI / 8,
      )
      drum(steel, 0, 2.179, 0, 0.372, 0.119, 0.335)
      for (let j = -2; j <= 2; j++)
        plate(alloy, j * 0.109, 2.256, 0, 0.078, 0.054, 0.498 - 0.072 * Math.abs(j), 0.018)
      geologyCamp()
    } else {
      sail(0, 1.637, 0, 1.177, river ? 0.587 : dune ? 0.84 : 0.631)
      if (river) stageCamp()
      else if (dune) tradeCamp()
      else {
        lathe(
          shell,
          0,
          0,
          [
            [2.057, 0.345, steel],
            [2.217, 0.264, pane],
            [2.562, 0.218, trim],
            [2.633, 0.293],
            [2.911, 0.077],
          ],
          12,
        )
        radial(6, 0.244, 2.376, () => plate(trim, 0, 0, 0, 0.042, 0.426, 0.051))
        sail(0, 2.583, 0, 0.548, 0.264)
        pilgrimCamp()
      }
    }
  }

  const copper = color('metal', 0xcb7941)
  const redHeat = color('glow', 0xff541c)
  function pressDrive() {
    if (river) {
      // Staggered punches shear, form and eject the fasteners.
      plate(enamel, 0, 2.197, 0, 0.763, 0.155, 0.486, 0.047, 0.021)
      for (let j = -1; j <= 1; j++) {
        const x = j * 0.226
        lathe(
          steel,
          x,
          -0.046,
          [
            [2.252, 0.089],
            [2.347, 0.104, trim],
            [2.417, 0.073, alloy],
            [2.55 - 0.056 * j, 0.052],
            [2.627 - 0.056 * j, 0.063],
          ],
          10,
        )
        drum(signal, x, 2.631 - 0.056 * j, -0.046, 0.081, 0.062, 0.086, 10)
        beam(copper, [x, 2.35, -0.067], [x, 2.317, -0.322], 0.039)
      }
      tube(copper, [-0.391, 2.309, -0.328], [0.413, 2.309, -0.328], 0.042)
      tube(copper, [0.386, 2.309, -0.328], [0.433, 2.346, -0.331], 0.038)
      stripes(0, 2.196, 0.246, 0.51, 0.064, 6)
    } else if (dune) {
      // A broad copper dome houses the forming diaphragm.
      lathe(
        copper,
        0,
        0,
        [
          [2.127, 0.333, steel],
          [2.236, 0.368, trim],
          [2.28, 0.338],
          [2.477, 0.306],
          [2.567, 0.251],
          [2.636, 0.127, steel],
          [2.685, 0.095],
        ],
        20,
      )
      radial(10, 0.331, 2.292, () => {
        beam(trim, [0, -0.057, 0.019], [0, 0.193, -0.03], 0.038)
        drum(steel, 0, -0.033, 0.027, 0.026, 0.082, 0.026, 6)
      })
      local(0, 2.436, 0.293, () => meter(0, 0, 0, 0.123))
      tube(trim, [0, 2.674, 0], [0, 2.696, -0.439], 0.049)
      circuit(
        copper,
        [
          [0, 2.686, -0.426],
          [0.381, 2.659, -0.432],
          [0.399, 2.355, -0.431],
        ],
        0.031,
      )
    } else if (snow) {
      // Counterweight rails and heated vent strip under the ice hood.
      plate(steel, 0, 2.314, 0, 0.687, 0.391, 0.521, 0.048, 0.033)
      plate(shell, 0, 2.526, 0, 0.723, 0.129, 0.619, 0.074, 0.016)
      plate(ice, 0, 2.593, 0, 0.742, 0.087, 0.632, 0.086, 0.023)
      for (const t of sides) {
        plate(alloy, 0.267 * t, 2.318, 0.221, 0.077, 0.35, 0.16, 0.023)
        bolt(0.267 * t, 2.381, 0.304, 0.039)
      }
      vents(0, 2.347, 0.262, 0.376, 0.162, 3)
      ledStrip(0, 2.207, 0.263, 0.29, warm)
    } else {
      // A narrow guided ram clears the roof above the blade bath.
      lathe(
        trim,
        0,
        0.07,
        [
          [2.127, 0.234],
          [2.257, 0.255, shell],
          [2.343, 0.212, glass],
          [2.73, 0.157, trim],
          [2.821, 0.241],
          [2.923, 0.058],
        ],
        12,
      )
      local(0, 0, 0.07, () =>
        radial(6, 0.174, 2.544, () => {
          beam(champagne, [0, -0.247, 0.043], [0, 0.257, 0.017], 0.035)
          plate(led, 0, 0.013, 0.037, 0.019, 0.204, 0.042)
        }),
      )
      gem(signal, 0, 2.947, 0.064, 0.081, 0.129, 0.073)
      for (const t of sides) beam(trim, [0.436 * t, 2.137, 0.053], [0.178 * t, 2.361, 0.047], 0.047)
    }
  }

  function nailWorks() {
    // Continuously drawn wire is sheared and headed in a split die.
    // The finished hoops sit in a second, low rack alongside the press.
    plate(shell, -0.716, 1.073, -0.636, 0.629, 1.628, 0.664, 0.113, 0.024)
    local(
      -0.716,
      1.113,
      -0.963,
      () => {
        hatch(0, 0, 0, 0.476, 1.267, body)
        meter(0, 0.413, 0.062, 0.131)
        vents(0, -0.334, 0.061, 0.327, 0.249, 6)
        monitor(0, 0.046, 0.063, 0.341, 0.177)
      },
      PI,
    )
    local(
      -1.032,
      1.162,
      -0.612,
      () => {
        for (const x of [-0.173, 0, 0.173]) {
          cover(steel, x, 0, 0, 0.142, 0.863, 0.078)
          plate(glass, x, -0.028, 0.046, 0.077, 0.703, 0.024)
          for (let i = -3; i <= 3; i++) plate(i < 1 ? led : trim, x, i * 0.081, 0.067, 0.065, 0.039, 0.022)
        }
      },
      -PI / 2,
    )
    plate(steel, -0.725, 1.896, -0.646, 0.711, 0.111, 0.733, 0.129, 0.023)
    // Coils and return pipe for the hydraulic oil cooler.
    local(0.668, 0.364, -0.631, () => {
      lathe(enamel, 0, 0, [
        [0, 0.34],
        [0.216, 0.311],
        [0.412, 0.214, steel],
        [1.346, 0.213, trim],
        [1.401, 0.318],
        [1.579, 0.282],
        [1.633, 0.126],
      ])
      for (let i = 0; i < 7; i++) band(copper, 0.256, 0.456 + i * 0.129, 0.092, 0.084, 16)
      circuit(
        copper,
        [
          [0.214, 0.446, 0],
          [0.309, 0.456, 0],
          [0.308, 1.282, 0],
          [0.214, 1.306, 0],
        ],
        0.036,
      )
      tube(copper, [0, 1.598, 0], [0, 1.833, 0], 0.079)
    })
    circuit(
      copper,
      [
        [0.668, 2.163, -0.631],
        [0.656, 2.264, -0.63],
        [-0.71, 2.264, -0.632],
        [-0.712, 1.904, -0.628],
      ],
      0.071,
    )
    for (const x of [-0.651, 0.608]) tube(trim, [x - 0.031, 2.264, -0.63], [x + 0.034, 2.264, -0.63], 0.098)
    // Guarded input spool and paired straightening rollers.
    plate(steel, -0.796, 0.341, 0.737, 0.492, 0.189, 0.531, 0.038)
    for (const z of [0.551, 0.914]) {
      brace(shell, -0.815, 0.396, z, 0.297, 0.416, 0.091, 0, 0, 0.57)
      tube(trim, [-0.815, 0.759, z - 0.055], [-0.815, 0.759, z + 0.063], 0.057)
      bolt(-0.815, 0.758, z + 0.061, 0.04)
    }
    local(
      -0.815,
      0.768,
      0.735,
      () => {
        drum(gap, 0, 0, 0, 0.167, 0.379, 0.166, 16)
        for (let i = -3; i <= 3; i++) drum(copper, 0, i * 0.042, 0, 0.237 - 0.008 * cos(i), 0.039, 0.23, 20)
        for (const t of sides) drum(trim, 0, t * 0.165, 0, 0.275, 0.036, 0.271, 20)
      },
      0,
      PI / 2,
    )
    tube(copper, [-0.82, 1.003, 0.739], [-0.042, 0.961, 0.734], 0.02)
    for (const t of sides) {
      drum(steel, -0.453, 0.991, 0.74 + 0.071 * t, 0.055, 0.142, 0.056, 10)
      drum(trim, -0.453, 1.053, 0.74 + 0.071 * t, 0.042, 0.048, 0.041, 8)
    }
    plate(enamel, 0.814, 0.387, 0.691, 0.441, 0.281, 0.68, 0.034, 0.015)
    for (let i = -1; i <= 1; i++) {
      const z = 0.681 + i * 0.187
      local(
        0.821,
        0.752,
        z,
        () => {
          band(i ? alloy : trim, 0.253, 0, 0.044, 0.082, 20)
          plate(steel, 0, 0, -0.239, 0.126, 0.105, 0.066, 0.011)
          bolt(0, 0.055, -0.241, 0.028)
        },
        0,
        PI / 2,
      )
    }
    for (const x of [-0.194, 0.194]) plate(steel, x, 0.968, 0.353, 0.063, 0.077, 0.791, 0.018)
    for (let i = 0; i < 5; i++) {
      const z = 0.119 + i * 0.132
      tube(i ? alloy : redHeat, [-0.133, 0.981, z], [0.073, 0.981, z], 0.024, 0.025, 6)
      tube(steel, [0.061, 0.981, z], [0.14, 0.981, z], 0.026, 0.004, 6)
      tube(trim, [-0.156, 0.981, z], [-0.113, 0.981, z], 0.049, 0.05, 6)
    }
    for (let j = 0; j < 3; j++) plate(alloy, (j - 1) * 0.124, 1.113, 0.031, 0.068, 0.071, 0.313, 0.01)
  }

  function coppersmith() {
    // The annealer is fed from the narrow rear aisle; pinched seams and
    // pouring spouts distinguish drawn blanks from finished jugs.
    for (const t of sides) {
      plate(body, t * 0.671, 0.971, -0.669, 0.631, 1.298, 0.672, 0.078, 0.024)
      plate(copper, t * 0.672, 1.602, -0.661, 0.719, 0.156, 0.712, 0.081)
      local(0.677 * t, 1.662, -0.657, () => vault(0, 0.357, 0.363, 0.409))
      local(
        0.671 * t,
        1.026,
        -1.014,
        () => {
          cover(shell, 0, 0, 0, 0.504, 0.954, 0.088)
          cover(gap, 0, 0.081, 0.052, 0.384, 0.568, 0.05, 0.087)
          cover(redHeat, 0, 0.072, 0.078, 0.307, 0.443, 0.029, 0.08)
          for (let i = -1; i <= 1; i++) plate(copper, i * 0.084, 0.074, 0.098, 0.028, 0.462, 0.03)
          vents(0, -0.314, 0.053, 0.371, 0.12, 3)
        },
        PI,
      )
      local(
        0.985 * t,
        0.933,
        -0.682,
        () => {
          for (let j = -1; j <= 1; j++) {
            const x = 0.178 * j
            tube(copper, [x, -0.478, 0.034], [x, 0.509, 0.034], 0.062)
            for (const y of [-0.349, 0.391]) drum(steel, x, y, 0.039, 0.077, 0.056, 0.078)
          }
          plate(trim, 0, 0.504, 0.039, 0.558, 0.111, 0.122, 0.024)
        },
        (t * PI) / 2,
      )
      // Recessed circular die and opposed copper blanks.
      local(0.82 * t, 0.25, 0.725, () => {
        drum(steel, 0, 0.092, 0, 0.28, 0.192, 0.279, 12)
        drum(trim, 0, 0.207, 0, 0.284, 0.067, 0.274, 12)
        if (t < 0) {
          for (let i = 0; i < 4; i++) {
            const y = 0.264 + i * 0.043
            lathe(
              copper,
              0,
              0,
              [
                [y - 0.031, 0.102],
                [y + 0.005, 0.177],
                [y + 0.069, 0.224],
                [y + 0.073, 0.209, steel],
                [y + 0.022, 0.127],
              ],
              16,
            )
          }
        } else {
          lathe(
            copper,
            0,
            0,
            [
              [0.228, 0.133],
              [0.287, 0.217],
              [0.48, 0.244],
              [0.586, 0.169],
              [0.624, 0.089, trim],
              [0.66, 0.114],
              [0.699, 0.069],
            ],
            20,
          )
          gem(enamel, 0, 0.708, 0, 0.056)
          local(0, 0.562, 0, () => band(trim, 0.196, 0, 0.043, 0.059, 18, 1.418, 3.447), 0, PI / 2)
          circuit(
            copper,
            [
              [0.091, 0.367, 0.143],
              [0.149, 0.417, 0.256],
              [0.161, 0.561, 0.304],
              [0.19, 0.593, 0.352],
            ],
            0.038,
          )
          tube(trim, [0.177, 0.579, 0.329], [0.199, 0.598, 0.361], 0.04, 0.047)
          tube(gap, [0.198, 0.596, 0.357], [0.201, 0.601, 0.366], 0.03)
          band(champagne, 0.237, 0.457, 0.024, 0.028, 20)
        }
      })
    }
    lathe(
      copper,
      0,
      0.021,
      [
        [0.932, 0.203],
        [0.968, 0.211],
        [1.024, 0.161],
        [1.061, 0.079],
      ],
      16,
    )
    drum(alloy, 0, 1.103, 0.019, 0.109, 0.087, 0.196)
    for (const t of sides) drum(trim, 0, 0.968, t * 0.198 + 0.533, 0.182, 0.054, 0.19, 20)
    // Vaulted smoke collector between the two annealing ovens.
    plate(steel, 0, 1.847, -0.708, 0.797, 0.148, 0.466, 0.065)
    lathe(
      copper,
      0,
      -0.711,
      [
        [1.897, 0.223],
        [2.121, 0.318],
        [2.252, 0.301],
        [2.461, 0.122, trim],
        [2.736, 0.098],
        [2.779, 0.18],
        [2.863, 0.138],
      ],
      16,
    )
    drum(gap, 0, 2.866, -0.711, 0.107, 0.015, 0.113)
    band(enamel, 0.309, 2.165, 0.039, 0.081, 16)
    for (const x of [-0.49, 0.49]) tube(copper, [x, 1.962, -0.724], [0, 2.177, -0.723], 0.061)
  }

  function pickWorks() {
    // A finished pick has two tapered cheeks and a wooden haft through
    // the eye. The red-hot one emerges flat from the closing dies.
    function pick(p) {
      for (const t of sides) {
        const cross = (u, y, w, d) => {
          const x = t * u
          const loop = [
            [x, y - w, d],
            [x, y - w, -d],
            [x, y + w, -d],
            [x, y + w, d],
          ]
          return t > 0 ? loop : loop.reverse()
        }
        const root = cross(0.057, 0.017, 0.067, 0.069)
        const elbow = cross(0.231, -0.033, 0.043, 0.048)
        const tip = cross(0.355, -0.129, 0.006, 0.012)
        stitch(p, root, elbow, true)
        stitch(p, elbow, tip, false, true)
      }
      band(trim, 0.081, 0.014, 0.054, 0.152, 12)
    }
    for (const t of sides) {
      const x = 0.674 * t
      plate(enamel, x, 0.89, -0.667, 0.639, 1.188, 0.701, 0.071, 0.035)
      local(
        x,
        0.954,
        -1.023,
        () => {
          hatch(0, 0, 0, 0.518, 0.914, body)
          for (const y of [-0.259, 0.251]) vents(0, y, 0.054, 0.376, 0.19)
          stripes(0, 0, 0.056, 0.403, 0.053)
        },
        PI,
      )
      local(
        0.995 * t,
        0.851,
        -0.664,
        () => {
          for (let i = -2; i <= 2; i++) plate(trim, i * 0.118, 0, 0, 0.063, 0.832, 0.195, 0.024)
          for (const y of [-0.317, 0.331]) tube(alloy, [-0.277, y, 0.089], [0.277, y, 0.089], 0.036)
        },
        (t * PI) / 2,
      )
      plate(steel, x, 1.539, -0.674, 0.714, 0.236, 0.73, 0.049)
      plate(ice, x, 1.682, -0.68, 0.756, 0.094, 0.751, 0.048, 0.016)
      plate(steel, 0.794 * t, 0.372, 0.726, 0.463, 0.25, 0.693, 0.041)
    }
    // Horizontal heat exchanger. Tubes enter both side plenums.
    local(
      0,
      2.095,
      -0.693,
      () => {
        drum(steel, 0, 0, 0, 0.267, 1.889, 0.269, 16)
        for (let i = -5; i <= 5; i++) drum(i % 3 ? trim : shell, 0, i * 0.164, 0, 0.312, 0.113, 0.31)
        for (const t of sides) drum(ice, 0, t * 0.889, 0, 0.308, 0.085, 0.306)
      },
      0,
      0,
      PI / 2,
    )
    for (const t of sides) {
      for (let j = -1; j <= 1; j++) drum(steel, t * 0.703, 1.8, -0.699 + j * 0.137, 0.072, 0.317, 0.069, 10)
      local(0.951 * t, 2.095, -0.693, () => meter(0, 0, 0.024, 0.214), (t * PI) / 2)
    }
    for (let j = 0; j < 2; j++) {
      const x = 0.786 + j * 0.112,
        z = 0.826 - 0.314 * j,
        y = 1.456 + j * 0.147
      tube(color('wood', 0xbe8149), [x, 0.478, z], [x, y + 0.089, z], 0.041, 0.053)
      local(x, y, z, () => pick(alloy), -0.241)
      drum(signal, x, y - 0.133, z, 0.058, 0.098, 0.058, 10)
    }
    for (const y of [0.512, 0.899]) {
      plate(steel, 0.83, y, 0.651, 0.232, 0.089, 0.543, 0.031)
      plate(trim, 0.805, y, 0.948, 0.176, 0.047, 0.061)
    }
    beam(enamel, [0.767, 0.411, 0.441], [0.769, 0.918, 0.446], 0.099)
    for (let j = -1; j <= 1; j++) {
      plate(alloy, -0.793 + 0.132 * j, 0.575, 0.718, 0.114, 0.171, 0.508, 0.019)
      plate(steel, -0.796 + 0.132 * j, 0.747, 0.732, 0.113, 0.164, 0.44, 0.015)
    }
    plate(signal, -0.797, 0.652, 0.84, 0.408, 0.383, 0.048, 0.014)
    local(0, 0.978, 0.571, () => pick(redHeat), 0, PI / 2, 0, 0.993)
    drum(steel, 0, 1.102, 0.031, 0.088, 0.114, 0.113)
  }

  function bladeWorks() {
    // Slow-cooling bath with blade slots, and a hinged rack for finished
    // stock. The back shed protects the hilt assembly and honing stations.
    for (const t of sides) {
      plate(steel, t * 0.671, 1.249, -0.667, 0.638, 1.779, 0.62, 0.099, 0.023)
      local(
        0.675 * t,
        1.244,
        -0.974,
        () => {
          ribbon(0, 0.37, 0, 0.444, 0.614, 3)
          cover(body, 0, -0.393, 0.03, 0.497, 0.717, 0.068, 0.081)
          plate(shell, 0, -0.328, 0.073, 0.077, 0.523, 0.029)
          vents(0, -0.626, 0.069, 0.287, 0.092, 3)
        },
        PI,
      )
      local(
        0.986 * t,
        1.328,
        -0.663,
        () => {
          cover(shell, 0, 0, 0, 0.543, 1.309, 0.083, 0.109)
          cover(pane, 0, 0.191, 0.05, 0.374, 0.816, 0.042, 0.11)
          for (let i = -2; i <= 2; i++) plate(trim, 0, 0.173 + i * 0.133, 0.073, 0.416, 0.026, 0.038)
          plate(trim, 0, 0.183, 0.097, 0.024, 0.913, 0.044)
          vents(0, -0.43, 0.052, 0.337, 0.193)
        },
        (t * PI) / 2,
      )
    }
    plate(shell, 0, 2.118, -0.659, 2.167, 0.182, 0.713, 0.109, 0.026)
    roof(0, 2.305, -0.668, 2.32, 0.927, 0.393)
    plate(enamel, -0.792, 0.532, 0.717, 0.477, 0.578, 0.642, 0.065, 0.018)
    plate(trim, -0.796, 0.826, 0.717, 0.523, 0.093, 0.676, 0.038)
    plate(water, -0.796, 0.868, 0.717, 0.448, 0.033, 0.568, 0.044)
    for (let j = -1; j <= 1; j++) {
      const z = 0.709 + j * 0.168
      cover(alloy, -0.811, 1.119 - j * 0.075, z, 0.163, 0.524 - 0.151 * j, 0.043, 0.017)
      plate(steel, -0.811, 1.356 - j * 0.151, z, 0.059, 0.178, 0.061)
      tube(trim, [-0.928, 0.906, z + 0.073], [-0.668, 0.906, z + 0.073], 0.025)
    }
    plate(steel, 0.793, 0.409, 0.721, 0.476, 0.334, 0.655, 0.052)
    for (let j = 0; j < 2; j++) {
      const x = 0.768 + j * 0.108,
        z = 0.931 - j * 0.346
      chisel(x, 0.707 + j * 0.136, z, 0.695 + j * 0.083, -0.074 + j * 0.016)
      plate(trim, x, 0.591, z, 0.257, 0.075, 0.132, 0.031)
    }
    cover(steel, 0.821, 0.847, 0.457, 0.236, 0.565, 0.116)
    plate(trim, 0.82, 1.111, 0.759, 0.223, 0.064, 0.604, 0.018)
    // Longitudinal die, point toward the operator.
    plate(steel, 0, 0.959, 0.267, 0.289, 0.053, 1.075, 0.037)
    const blank = [
      [-0.066, -0.149],
      [0.066, -0.149],
      [0.066, 0.641],
      [0, 0.86],
      [-0.066, 0.641],
    ]
    const edge = (y) => blank.map(([x, z]) => [x, y, z]).reverse()
    stitch(redHeat, edge(0.979), edge(1.022), true, true)
    plate(warm, 0, 1.029, 0.273, 0.024, 0.021, 0.803)
    plate(alloy, 0, 1.101, 0.039, 0.184, 0.099, 0.362, 0.035)
  }

  function celadonKiln() {
    const glaze = color('ceramic', 0x61afa3),
      ivory = color('ceramic', 0xe6eee3)
    // Celadon tests cool on the shelves below the inspection gallery.
    // Throw the rim back toward the centre so every bowl has a hollow lip.
    function bowl(y, r, p) {
      local(
        0,
        y,
        0,
        () => {
          lathe(
            p,
            0,
            0,
            [
              [0, 0.35],
              [0.123, 0.38],
              [0.179, 0.571],
              [0.465, 0.885],
              [0.727, 1, ivory],
              [0.769, 0.942, p],
              [0.512, 0.793],
              [0.233, 0.382],
            ],
            14,
          )
        },
        0,
        0,
        0,
        r,
      )
    }
    for (const t of sides) {
      local(t * 0.697, 0.244, 0.749, () => {
        for (const x of [-0.192, 0.192]) {
          plate(steel, x, 0.532, -0.109, 0.046, 1.09, 0.067, 0.011)
          local(x, 0.117, 0.149, () => drum(gap, 0, 0, 0, 0.084, 0.075, 0.084, 10), 0, PI / 2)
          plate(trim, x, 0.138, 0.087, 0.029, 0.111, 0.209)
        }
        for (let j = 0; j < 3; j++) {
          const y = 0.198 + 0.299 * j
          plate(steel, 0, y, 0, 0.459, 0.052, 0.415, 0.038)
          plate(trim, 0, y, 0.207, 0.368, 0.032, 0.017)
          bowl(y + 0.024, 0.168, j === 1 ? ivory : glaze)
          if (j !== 2) bowl(y + 0.061, 0.152, j === 1 ? ivory : glaze)
        }
        plate(trim, 0, 1.037, -0.114, 0.431, 0.049, 0.054)
        plate(enamel, 0, 0.059, 0, 0.477, 0.123, 0.404, 0.034, 0.017)
      })
      local(
        t * 0.938,
        1.018,
        0,
        () => {
          cover(steel, 0, 0, -0.071, 0.548, 0.688, 0.184, 0.094)
          cover(copper, 0, 0.021, 0.024, 0.41, 0.431, 0.056, 0.097)
          cover(glass, 0, 0.021, 0.059, 0.341, 0.359, 0.056, 0.091)
          for (let j = -1; j <= 1; j++)
            plate(warm, 0, 0.044 + j * 0.077, 0.088, 0.184 + 0.056 * j, 0.026, 0.019)
          for (const y of [-0.219, 0.268]) plate(trim, 0, y, 0.034, 0.374, 0.043, 0.086)
        },
        (t * PI) / 2,
      )
    }
    // A low ring of glazed tile and a chimney with a rain cap.
    lathe(
      glaze,
      0,
      0,
      [
        [1.494, 0.914],
        [1.67, 0.918, steel],
        [1.776, 0.872],
        [1.803, 0.894, glaze],
        [1.951, 0.744],
        [2.083, 0.496],
        [2.121, 0.313, trim],
        [2.179, 0.309],
      ],
      24,
    )
    band(ivory, 0.877, 1.752, 0.043, 0.048, 24)
    radial(12, 0, 0, (i) => {
      beam(steel, [0, 1.805, 0.891], [0, 1.957, 0.746], 0.024)
      beam(steel, [0, 1.952, 0.748], [0, 2.091, 0.491], 0.026)
      if (i % 2 === 0) {
        plate(shell, 0, 1.622, 0.914, 0.243, 0.121, 0.033, 0.01)
        ledStrip(0, 1.622, 0.941, 0.152, warm, 0.03)
      }
    })
    lathe(
      steel,
      0,
      0,
      [
        [2.164, 0.29],
        [2.303, 0.214, body],
        [2.62, 0.225, trim],
        [2.679, 0.271],
        [2.726, 0.32],
      ],
      16,
    )
    radial(6, 0.213, 2.796, () => plate(trim, 0, 0, 0, 0.049, 0.192, 0.047))
    lathe(
      glaze,
      0,
      0,
      [
        [2.873, 0.387],
        [2.91, 0.378],
        [3.038, 0.143, trim],
        [3.081, 0.069],
      ],
      16,
    )
    circuit(
      trim,
      [
        [0, 2.441, 0],
        [0, 2.445, -0.476],
        [0.366, 2.433, -0.733],
        [0.592, 2.173, -0.671],
        [0.58, 1.4, -0.561],
      ],
      0.087,
    )
    band(enamel, 0.232, 2.444, 0.058, 0.106, 16)
    local(-0.391, 1.95, -0.66, () => {
      tube(steel, [0, -0.526, 0], [0, 0.056, 0], 0.099)
      drum(trim, 0, -0.104, 0, 0.15, 0.331, 0.137, 10)
      tube(steel, [0, 0, 0], [0.31, 0.074, 0.31], 0.089)
    })
  }

  function glassKiln() {
    // A tapered charging hopper is braced above the heated bowl.
    // The amber charge and finished panes use glass, never office light.
    const sand = color('stone', 0xe6ba64)
    lathe(
      copper,
      0,
      0,
      [
        [1.505, 0.926],
        [1.711, 0.873, body],
        [1.925, 0.711],
        [2.051, 0.551, steel],
        [2.096, 0.527],
      ],
      20,
    )
    band(trim, 0.869, 1.736, 0.066, 0.047, 20)
    radial(10, 0.621, 1.758, () => {
      beam(trim, [0, -0.053, 0.257], [0, 0.183, 0.093], 0.04)
      beam(trim, [0, 0.177, 0.093], [0, 0.296, -0.066], 0.04)
    })
    drum(redHeat, 0, 2.097, 0, 0.471, 0.035, 0.459, 20)
    lathe(
      enamel,
      0,
      0,
      [
        [2.097, 0.142],
        [2.418, 0.147, trim],
        [2.468, 0.192, shell],
        [2.804, 0.524, trim],
        [3.044, 0.564],
        [3.103, 0.531, steel],
        [3.071, 0.491],
        [2.902, 0.486],
      ],
      12,
    )
    drum(sand, 0, 2.993, 0, 0.492, 0.176, 0.147, 12)
    for (let i = 0; i < 12; i++)
      gem(
        i % 3 ? sand : champagne,
        0.318 * sin((i * tau) / 12),
        3.02,
        0.318 * cos((i * tau) / 12),
        0.075,
        0.086,
        0.068,
      )
    for (const t of sides) {
      const x = 0.804 * t
      beam(steel, [x, 1.487, 0], [x, 2.462, 0], 0.098)
      beam(steel, [x, 2.451, 0], [x * 0.621, 2.929, 0], 0.11)
      beam(trim, [x, 2.399, 0.015], [x * 0.559, 1.94, 0.006], 0.073)
      plate(steel, x, 2.44, 0, 0.187, 0.192, 0.164, 0.034)
      bolt(x, 2.441, 0.085, 0.048, trim)
    }
    plate(trim, 0, 2.331, -0.011, 1.645, 0.091, 0.091, 0.016)
    cover(body, 0, 2.341, 0.139, 0.413, 0.166, 0.164)
    ledStrip(0, 2.341, 0.224, 0.297)
    // A-sheet rack with coloured edges, crossbar and adjustable clamps.
    for (const t of sides) {
      local(
        t * 0.729,
        0.252,
        0.672,
        () => {
          plate(enamel, 0, 0.093, 0, 0.494, 0.193, 0.619, 0.051, 0.021)
          for (let j = -1; j <= 1; j++) {
            const z = j * 0.157,
              h = 1.027 - 0.166 * j
            const shade = [0x2dbfbe, 0xea7b36, 0x2571ba][t < 0 ? j + 1 : 1 - j]
            local(
              0,
              0.155,
              z,
              () => {
                cover(color('glass', shade), 0, h / 2, 0, 0.369, h, 0.059, 0.017)
                plate(color('paint', shade), 0, h - 0.012, 0, 0.38, 0.043, 0.071, 0.013)
                if (j === 1) {
                  for (const k of sides) {
                    for (const y of [0.203, h - 0.089]) {
                      plate(copper, k * 0.152, y, 0.039, 0.087, 0.087, 0.049, 0.013)
                      bolt(k * 0.151, y, 0.067, 0.019, steel)
                    }
                  }
                  beam(color('glass', 0x95dfdf), [-0.101, 0.411, 0.03], [0.084, 0.615, 0.03], 0.032, 0.009)
                  beam(color('glass', 0x87bfd1), [-0.099, 0.504, 0.031], [0.015, 0.63, 0.031], 0.017, 0.011)
                }
                for (const k of sides) plate(trim, 0.181 * k, h / 2, 0.003, 0.027, h + 0.018, 0.063, 0.007)
                plate(steel, 0, 0.118, 0, 0.423, 0.201, 0.11, 0.023)
              },
              0,
              -0.149,
            )
          }
          plate(trim, 0, 0.394, 0.219, 0.457, 0.039, 0.048)
          for (const k of sides) beam(steel, [k * 0.211, 0.157, -0.194], [k * 0.211, 0.403, 0.231], 0.043)
          for (const k of sides) beam(steel, [k * 0.209, 0.137, 0.253], [k * 0.209, 0.893, -0.184], 0.034)
        },
        t * 0.273,
      )
      local(t * 0.968, 0.847, -0.263, () => {
        lathe(
          steel,
          0,
          0,
          [
            [-0.588, 0.158],
            [-0.377, 0.117, glass],
            [0.331, 0.127, copper],
            [0.387, 0.143],
            [0.419, 0.076],
          ],
          10,
        )
        for (const y of [-0.262, 0.248]) band(trim, 0.121, y, 0.033, 0.068, 12)
        circuit(
          copper,
          [
            [0, 0.407, 0],
            [0, 0.711, 0],
            [-t * 0.251, 0.987, 0.027],
          ],
          0.043,
        )
      })
    }
    // The draw nozzle connects to the inspection bar at the mouth.
    tube(copper, [0, 0.893, 1.024], [0, 0.669, 1.133], 0.086, 0.051)
    gem(redHeat, 0, 0.657, 1.149, 0.089, 0.134, 0.084)
  }

  function charcoalKiln() {
    // The sealed retort vents through a separate gas return condenser.
    lathe(
      steel,
      0,
      0,
      [
        [1.494, 0.925],
        [1.701, 0.866, shell],
        [1.767, 0.886],
        [2.312, 0.813, steel],
        [2.399, 0.848],
        [2.53, 0.683, ice],
        [2.601, 0.368],
      ],
      20,
    )
    radial(10, 0.871, 1.793, (i) => {
      beam(trim, [0, -0.09, 0], [0, 0.538, -0.054], 0.047)
      bolt(0, 0.081, 0.009, 0.037, alloy)
      if (i % 2 === 0)
        local(
          0,
          0.198,
          -0.022,
          () => {
            cover(steel, 0, 0, 0, 0.299, 0.296, 0.116)
            vents(0, 0, 0.066, 0.241, 0.173, 4)
          },
          0,
          -0.13,
        )
    })
    band(trim, 0.849, 2.364, 0.05, 0.051, 20)
    lathe(
      enamel,
      -0.197,
      -0.061,
      [
        [2.536, 0.281],
        [2.67, 0.217],
        [3.178, 0.168, trim],
        [3.217, 0.192],
        [3.274, 0.228],
      ],
      12,
    )
    drum(gap, -0.197, 3.276, -0.061, 0.194, 0.034, 0.193, 12)
    for (let j = 0; j < 3; j++) drum(steel, -0.197, 2.794 + j * 0.13, -0.061, 0.217, 0.053, 0.212, 12)
    circuit(
      copper,
      [
        [-0.17, 2.943, -0.057],
        [0.416, 2.926, -0.059],
        [0.739, 2.912, -0.44],
        [0.787, 2.608, -0.636],
        [0.782, 1.55, -0.637],
        [0.651, 1.357, -0.536],
      ],
      0.078,
    )
    local(0.78, 2.183, -0.642, () => {
      drum(steel, 0, 0, 0, 0.184, 1.071, 0.174, 12)
      for (let j = -4; j <= 4; j++) drum(copper, 0, 0.11 * j, 0, 0.219, 0.041, 0.225, 12)
    })
    for (const s of sides) {
      turbine(s * 0.933, 0.931, 0.134, 0.273, (s * PI) / 2, 0.169)
      circuit(
        trim,
        [
          [s * 0.702, 0.397, 0.412],
          [s * 0.934, 0.58, 0.416],
          [s * 0.935, 1.185, 0.412],
          [s * 0.736, 1.396, 0.27],
        ],
        0.052,
      )
      beam(steel, [s * 0.342, 1.715, -0.613], [s * 0.622, 2.013, -0.584], 0.091)
    }
    ladder(-0.751, 0.359, -0.61, 1.918, -2.214)
    local(
      -0.751,
      0.359,
      -0.61,
      () => {
        for (const y of [0, 1.918])
          for (const t of sides) tube(steel, [0.135 * t, y, 0.01], [0.135 * t, y, -0.207], 0.043)
      },
      -2.214,
    )
    // Split logs keep their bark and end grain. The smaller bin holds
    // cooled charcoal beyond the discharge chute.
    local(-0.719, 0.252, 0.803, () => {
      plate(steel, 0, 0.113, 0, 0.526, 0.226, 0.422, 0.042, 0.019)
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 3 - (j % 2); i++) {
          const x = (i - 1 + 0.5 * (j % 2)) * 0.168,
            y = 0.301 + 0.138 * j,
            z = 0.183 + sin(i + j) * 0.036
          tube(color('wood', 0x73412a), [x, y, -0.193], [x, y, z], 0.094)
          tube(color('wood', 0xe4ae6a), [x, y, z - 0.016], [x, y, z + 0.013], 0.071)
        }
      }
      for (const t of sides) plate(trim, t * 0.248, 0.451, 0.024, 0.037, 0.61, 0.075, 0.008)
    })
    local(0.697, 0.252, 0.783, () => {
      plate(enamel, 0, 0.189, 0, 0.564, 0.391, 0.497, 0.051, 0.022)
      plate(trim, 0, 0.369, 0, 0.583, 0.074, 0.516, 0.046)
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const h = sin(3 * i + 2 * j) * 0.051
          gem(i === j ? cable : gap, i * 0.164, 0.438 + h, 0.144 * j, 0.139, 0.172, 0.137)
        }
      plate(steel, 0, 0.618, -0.21, 0.385, 0.486, 0.089)
      local(0, 0.684, -0.114, () => plate(steel, 0, 0, 0, 0.337, 0.057, 0.261, 0.016), 0, 0.442)
      stripes(0, 0.213, 0.254, 0.42, 0.074, 4)
    })
  }

  function elixirKiln() {
    // The sloped vapour pipes return condensate to two collection cups.
    // Blue inspection glass has no independent interior light.
    lathe(
      color('ceramic', 0x2e7772),
      0,
      0,
      [
        [1.496, 0.893],
        [1.715, 0.956],
        [1.839, 0.892],
        [1.994, 0.641, trim],
        [2.087, 0.482, glass],
        [2.41, 0.427, steel],
        [2.468, 0.514],
        [2.504, 0.399],
      ],
      24,
    )
    radial(8, 0.447, 2.249, () => plate(trim, 0, 0, 0, 0.044, 0.363, 0.087, 0.019))
    band(trim, 0.934, 1.684, 0.083, 0.041, 24)
    radial(12, 0, 0, (i) => {
      beam(copper, [0, 1.685, 0.961], [0, 1.849, 0.898], 0.027)
      beam(copper, [0, 1.841, 0.902], [0, 2.003, 0.653], 0.031)
      if (i % 3 !== 0) bolt(0, 1.771, 0.94, 0.022, champagne)
    })
    roof(0, 2.61, 0, 1.388, 1.224, 0.333)
    for (const t of sides) {
      const x = t * 0.973
      local(x, 0, 0.048, () => {
        lathe(
          copper,
          0,
          0,
          [
            [0.251, 0.184],
            [0.348, 0.212],
            [0.502, 0.132, glass],
            [1.422, 0.133, trim],
            [1.57, 0.173],
            [1.686, 0.141],
          ],
          14,
        )
        // Helical condenser around a sight tube.
        let last
        for (let i = 0; i <= 42; i++) {
          const a = (8 * PI * i) / 42
          const p = [0.156 * sin(a), 0.49 + 0.024 * i, 0.156 * cos(a)]
          if (last) beam(champagne, last, p, 0.053)
          last = p
        }
        circuit(
          copper,
          [
            [0, 1.574, 0],
            [0, 2.014, 0],
            [-t * 0.223, 2.182, 0],
            [-t * 0.573, 2.226, 0],
          ],
          0.053,
        )
        tube(copper, [0, 0.624, 0], [-t * 0.039, 0.632, 0.414], 0.034)
      })
      local(t * 0.712, 0.243, 0.751, () => {
        plate(steel, 0, 0.083, 0, 0.475, 0.173, 0.474, 0.038, 0.016)
        lathe(
          color('ceramic', t < 0 ? 0x358a87 : 0x684579),
          0,
          0,
          [
            [0.161, 0.156],
            [0.267, 0.191],
            [0.397, 0.245],
            [0.442, 0.232, trim],
            [0.456, 0.201],
            [0.411, 0.172],
          ],
          16,
        )
        for (let i = 0; i < 9; i++) {
          const a = (i * tau) / 9
          if (t < 0)
            local(
              0.127 * sin(a),
              0.463,
              0.121 * cos(a),
              () => gem(i % 2 ? leaf : bud, 0, 0.048, 0, 0.049, 0.132, 0.039),
              a,
              0.407,
            )
          else gem(i % 2 ? copper : champagne, 0.126 * sin(a), 0.428, 0.126 * cos(a), 0.061)
        }
        if (t > 0) gem(warm, 0, 0.448, 0, 0.064)
        circuit(
          copper,
          [
            [t * 0.217, 0.385, -0.293],
            [t * 0.18, 0.563, -0.192],
            [t * 0.063, 0.558, -0.071],
          ],
          0.032,
        )
      })
    }
  }

  // The bins stand on posts above the damp ground. A common covered
  // bucket elevator feeds both cones through valved branches.
  function riverGranary() {
    const rice = color('stone', 0xf5d88b)
    for (const t of sides) {
      const x = 0.487 * t
      local(x, 0, -0.249, () => {
        const h = t < 0 ? 2.539 : 2.213
        lathe(
          body,
          0,
          0,
          [
            [0.489, 0.104, trim],
            [0.596, 0.142, steel],
            [0.897, 0.441],
            [0.963, 0.446, body],
            [h - 0.234, 0.445, trim],
            [h - 0.172, 0.454, enamel],
            [h + 0.047, 0.157],
            [h + 0.109, 0.133],
          ],
          20,
        )
        radial(10, 0.446, 0, (i) => {
          plate(i % 5 ? shell : trim, 0, (h + 0.679) / 2, 0, 0.033, h - 1.065, 0.039)
          beam(trim, [0, h - 0.163, 0.011], [0, h + 0.055, -0.286], 0.025)
        })
        for (const y of [1.049, 1.557, h - 0.261]) band(steel, 0.448, y, 0.039, 0.063, 20)
        for (const y of [h - 0.244, h - 0.002]) band(trim, 0.476, y, 0.024, 0.035, 20)
        radial(10, 0.474, h - 0.111, () => plate(trim, 0, 0, 0, 0.027, 0.247, 0.029))
        pairs(0.277, 0.263, (u, v) => {
          plate(steel, u, 0.594, v, 0.123, 0.679, 0.121, 0.024)
          plate(trim, u, 0.31, v, 0.173, 0.127, 0.174, 0.033)
        })
        for (const s of sides) beam(trim, [0.254 * s, 0.373, -0.278], [-0.265 * s, 0.863, -0.263], 0.054)
        local(
          t * 0.448,
          1.532,
          0,
          () => {
            cover(enamel, 0, 0.062, 0.005, 0.241, 0.812, 0.074)
            plate(glass, 0, 0.046, 0.051, 0.155, 0.674, 0.037)
            for (let i = -3; i <= 3; i++)
              plate(i <= -t ? rice : trim, 0, 0.027 + 0.083 * i, 0.074, 0.112, 0.051, 0.018)
          },
          (t * PI) / 2,
        )
        local(
          0,
          1.37,
          -0.451,
          () => {
            hatch(0, 0.056, 0, 0.473, 0.501, body)
            vents(0, 0.106, 0.049, 0.312, 0.121, 3)
            stripes(0, -0.089, 0.05, 0.201, 0.042)
          },
          PI,
        )
        // The discharge chutes terminate just inside the covered conveyor.
        plate(steel, 0, 0.505, 0.066, 0.189, 0.124, 0.271, 0.025)
        beam(trim, [0, 0.508, 0.153], [0, 0.418, 0.55], 0.166, 0.107)
        tube(steel, [0, h + 0.075, 0], [-0.394 * t, 2.969, -0.592], 0.084)
      })
      turbine(x, 1.26, 0.244, 0.189, 0, 0.119)
      cover(enamel, x, 1.843, 0.199, 0.345, 0.261, 0.059)
      vents(x, 1.851, 0.233, 0.273, 0.156, 3)
      for (let j = -1; j <= 1; j++)
        plate(j ? steel : signal, x + j * 0.071, 1.694, 0.186, 0.041, 0.119, 0.059, 0.011)
    }
    local(0, 0, -0.876, () => {
      plate(enamel, 0, 1.663, 0, 0.394, 2.813, 0.333, 0.049, 0.026)
      truss(0, 0.311, -0.178, 0.284, 2.693, 8)
      plate(body, 0, 3.061, 0, 0.555, 0.261, 0.494, 0.098, 0.026)
      ledStrip(0, 3.056, 0.246, 0.319)
      for (const s of sides)
        local(
          0.195 * s,
          2.026,
          0.017,
          () => {
            cover(steel, 0, 0, 0, 0.296, 1.417, 0.076, 0.049)
            for (let i = -3; i <= 3; i++) {
              plate(shell, 0, i * 0.178, 0.039, 0.244, 0.15, 0.063, 0.013)
              plate(trim, 0, i * 0.178, 0.075, 0.172, 0.027, 0.021)
            }
            plate(steel, 0, 1.038, 0.094, 0.331, 0.144, 0.131, 0.021)
            bolt(0, 1.038, 0.156, 0.053)
          },
          (s * PI) / 2,
        )
      plate(steel, 0, 3.218, 0.012, 0.442, 0.092, 0.387, 0.094, 0.023)
      drum(trim, 0, 3.294, 0, 0.131, 0.074, 0.12, 12)
      drum(warm, 0, 3.378, 0, 0.083, 0.117, 0.069, 12)
      for (const t of sides) plate(trim, t * 0.196, 2.956, 0.051, 0.123, 0.116, 0.204, 0.01)
      local(0, 0.721, -0.191, () => shutter(0, -0.436, 0, 0.435, 0.795), PI)
    })
    // A covered weigh belt with a short cutaway for the grain samples.
    plate(steel, 0, 0.359, 0.557, 1.865, 0.227, 0.728, 0.057, 0.012)
    for (const s of sides) plate(shell, 0, 0.529, 0.559 + 0.308 * s, 1.895, 0.209, 0.115, 0.023)
    for (let j = -3; j <= 3; j++) bolt(j * 0.234, 0.537, 0.927, 0.023)
    for (let i = -6; i <= 6; i++) {
      const x = 0.131 * i
      tube(alloy, [x, 0.533, 0.27], [x, 0.533, 0.842], 0.064, 0.064, 8)
      for (let j = -1; j <= 1; j++)
        gem(rice, x, 0.592, 0.561 + j * 0.135, 0.117, 0.067 + 0.024 * cos(i + j), 0.118)
    }
    local(-0.021, 0.779, 0.925, () => {
      plate(trim, 0, -0.112, -0.036, 0.094, 0.215, 0.093, 0.018)
      monitor(0, 0, 0, 0.417, 0.172)
    })
    for (const t of sides) {
      const x = 0.487 * t
      beam(steel, [x, 0.576, 0.37], [x, 0.867, 0.212], 0.142)
      plate(enamel, x, 0.757, 0.312, 0.326, 0.074, 0.231, 0.034)
    }
  }

  function iceStore() {
    // The small interlocked doors lead to a shared airlock. All ice
    // and sealed cuts on the dispatch tables are clear of the air intake.
    plate(steel, 0, 0.995, -0.389, 2.058, 1.483, 1.155, 0.143, 0.035)
    plate(body, 0, 1.016, -0.383, 2.139, 1.242, 1.105, 0.136, 0.024)
    plate(shell, 0, 1.713, -0.371, 2.178, 0.179, 1.276, 0.137, 0.016)
    roof(0, 1.904, -0.314, 2.349, 1.534, 0.435)
    for (const t of sides) {
      turbine(t * 0.487, 1.26, 0.244, 0.189, 0, 0.119)
      plate(enamel, 0.728 * t, 0.961, 0.142, 0.537, 1.347, 0.158, 0.039)
      plate(ice, 0.734 * t, 1.597, 0.194, 0.614, 0.105, 0.262, 0.068)
      for (let i = 0; i < 4; i++)
        drum(ice, t * (0.693 + i * 0.081), 1.493 + 0.029 * sin(i), 0.317, 0.006, 0.219, 0.044, 6)
      plate(steel, 0.267 * t, 0.851, 0.223, 0.087, 1.098, 0.173, 0.024)
      local(
        t * 1.064,
        0.952,
        -0.388,
        () => {
          cover(shell, 0, 0, 0, 0.858, 0.968, 0.11, 0.101)
          if (t < 0) {
            hatch(0, 0.018, 0.065, 0.687, 0.797, body)
            vents(0, -0.229, 0.113, 0.46, 0.178, 4)
            meter(0, 0.111, 0.118, 0.171)
          } else {
            // Coolant sight blocks sit behind the hatch braces.
            for (const x of [-0.169, 0.169])
              for (const y of [-0.239, 0, 0.239])
                cover(color('glass', 0x83d2eb), x, y, 0.067, 0.301, 0.212, 0.129, 0.047)
            for (const s of sides) plate(trim, s * 0.313, 0, 0.132, 0.048, 0.819, 0.076)
          }
        },
        (t * PI) / 2,
      )
    }
    shutter(0, 0.255, 0.203, 0.511, 1.177)
    for (const s of sides) {
      const x = s * 0.722
      cover(steel, x, 0.886, 0.231, 0.322, 0.27, 0.089, 0.056)
      ledStrip(x, 0.938, 0.284, 0.164, led, 0.031)
      vents(x, 0.847, 0.281, 0.211, 0.074, 2)
      for (const k of sides) plate(alloy, x + k * 0.163, 0.591, 0.772, 0.052, 0.097, 0.625, 0.012)
    }
    plate(steel, 0, 0.277, 0.615, 0.546, 0.065, 0.689, 0.019)
    for (let i = 0; i < 5; i++) plate(alloy, 0, 0.311, 0.339 + i * 0.121, 0.47, 0.019, 0.052)
    stripes(0, 0.293, 0.961, 0.452, 0.036, 5)
    ledStrip(0, 1.599, 0.203, 0.392, warm)
    local(
      0,
      1.027,
      -0.981,
      () => {
        cover(enamel, 0, 0.032, 0, 1.746, 1.044, 0.134, 0.082)
        for (const x of [-0.76, 0.415]) drum(trim, x, 0.026, 0.084, 0.046, 0.971, 0.046, 10)
        for (let i = -3; i <= 3; i++) {
          const y = i * 0.117
          tube(alloy, [-0.744, y, 0.098], [0.431, y, 0.098], 0.04)
          plate(steel, -0.167, y, 0.067, 0.034, 0.123, 0.082)
        }
        meter(0.624, 0.229, 0.076, 0.128)
        vents(0.627, -0.149, 0.08, 0.276, 0.257)
        plate(ice, 0, 0.556, 0.018, 1.81, 0.107, 0.329, 0.061, 0.02)
      },
      PI,
    )
    for (const t of sides) {
      const x = 0.705 * t
      plate(enamel, x, 0.459, 0.671, 0.588, 0.426, 0.736, 0.043, 0.022)
      plate(trim, x, 0.665, 0.677, 0.662, 0.085, 0.758, 0.049)
      plate(ice, x, 0.721, 0.683, 0.564, 0.096, 0.707, 0.049, 0.017)
      vents(x, 0.47, 1.042, 0.352, 0.167, 4)
      local(x, 0, 0.667, () => {
        if (t < 0) {
          for (let i = -1; i <= 1; i++) {
            local(
              0,
              0.829,
              i * 0.184,
              () => {
                plate(color('fabric', i % 2 ? 0xb26c52 : 0xe6ae7f), 0, 0, 0, 0.448, 0.179, 0.176, 0.053, 0.028)
                for (const s of sides) plate(body, s * 0.096, 0, 0, 0.036, 0.196, 0.184, 0.019)
                cover(champagne, 0, 0.001, 0.09, 0.092, 0.071, 0.021, 0.012)
              },
              i * 0.016,
            )
          }
        } else {
          for (let j = 0; j < 3; j++)
            for (let k = 0; k < 2; k++)
              plate(
                color('glass', (j + k) % 2 ? 0x84cfdf : 0xadddec),
                k * 0.245 - 0.123,
                0.831,
                0.221 * j - 0.207,
                0.235,
                0.173,
                0.202,
                0.036,
                0.024,
              )
          plate(ice, 0, 0.91, -0.194, 0.437, 0.071, 0.176, 0.039)
        }
      })
    }
  }

  function desertGranary() {
    // Deep stepped retaining walls sit under both windcatchers. The
    // grating beside the lift protects the underground intake.
    plate(steel, 0, 0.801, -0.361, 1.979, 1.107, 1.339, 0.181, 0.035)
    plate(body, 0, 0.789, -0.366, 1.992, 0.887, 1.323, 0.129, 0.033)
    roof(0, 1.406, -0.343, 2.238, 1.556, 0.583)
    for (const t of sides) {
      plate(shell, t * 0.642, 0.818, 0.314, 0.617, 0.932, 0.093, 0.031)
      ribbon(t * 0.67, 0.899, 0.361, 0.391, 0.351, 2)
      local(
        0.96 * t,
        0.846,
        -0.382,
        () => {
          cover(trim, 0, 0.083, 0.026, 1.04, 0.764, 0.087, 0.097)
          cover(enamel, 0, 0.067, 0.065, 0.914, 0.659, 0.063, 0.071)
          for (const x of [-0.283, 0, 0.283]) vents(x, 0.056, 0.107, 0.236, 0.382, 5)
          for (let i = 0; i < 3; i++)
            plate(body, 0, i * 0.157 - 0.522, 0.137 - i * 0.047, 1.316, 0.172, 0.183, 0.051, 0.011)
        },
        (t * PI) / 2,
      )
    }
    local(
      0,
      0.838,
      -1.022,
      () => {
        shutter(0.259, -0.587, 0, 0.799, 0.904)
        monitor(-0.372, 0.012, 0.026, 0.311, 0.254)
        plate(shell, -0.381, -0.32, 0.009, 0.381, 0.215, 0.093, 0.032)
        for (const x of [-0.732, -0.614])
          circuit(
            trim,
            [
              [x, -0.48, -0.042],
              [x, -0.473, 0.065],
              [x, 0.313, 0.065],
              [x, 0.31, -0.042],
            ],
            0.041,
          )
      },
      PI,
    )
    shutter(0, 0.251, 0.319, 0.596, 0.908)
    // A sloped walk-in hatch with a safety rail along the loading path.
    for (const t of sides) {
      plate(trim, t * 0.303, 0.351, 0.693, 0.062, 0.204, 0.754, 0.017)
      beam(steel, [t * 0.298, 0.401, 0.421], [t * 0.298, 0.539, 1.069], 0.047)
      for (const z of [0.443, 0.927]) drum(steel, 0.301 * t, 0.476, z, 0.024, 0.456, 0.02, 8)
      tube(trim, [0.301 * t, 0.744, 0.363], [0.301 * t, 0.611, 1.034], 0.032)
    }
    for (let i = 0; i < 5; i++) {
      const h = 0.072 + i * 0.036,
        z = 0.472 + 0.129 * i
      plate(steel, 0, 0.249 + h / 2, z, 0.551, h, 0.127, 0.012)
      plate(trim, 0, 0.241 + h, z + 0.059, 0.423, 0.019, 0.019)
    }
    local(-0.77, 0.262, 0.723, () => {
      plate(steel, 0, 0.129, 0, 0.609, 0.289, 0.526, 0.041)
      for (const t of sides) plate(trim, 0.241 * t, 0.413, 0.051, 0.051, 0.572, 0.096, 0.023)
      lathe(
        shell,
        0,
        0,
        [
          [0.265, 0.063],
          [0.439, 0.119, trim],
          [0.511, 0.171, body],
          [0.865, 0.304],
          [1.041, 0.307, trim],
          [1.098, 0.318, steel],
          [1.094, 0.256],
          [0.938, 0.204],
        ],
        12,
      )
      const flour = color('stone', 0xfad591)
      drum(flour, 0, 0.992, 0, 0.236, 0.127, 0.146, 12)
      for (let i = 0; i < 9; i++)
        gem(flour, 0.171 * cos(i * 2.792), 1.023, 0.176 * sin(i * 2.792), 0.067, 0.077, 0.068)
      plate(trim, 0, 0.328, 0.077, 0.106, 0.056, 0.178, 0.01)
      tube(steel, [0, 0.32, 0.043], [0, 0.259, 0.296], 0.058)
      meter(0, 0.887, 0.302, 0.086)
    })
    plate(steel, 0.748, 0.332, 0.747, 0.631, 0.159, 0.559, 0.051, 0.016)
    for (let i = 0; i < 3; i++) {
      const x = 0.757 + 0.156 * (i - 1),
        z = i === 1 ? 0.899 : 0.655
      lathe(
        color('fabric', i === 1 ? 0xdfb476 : 0xe6cc9e),
        x,
        z,
        [
          [0.399, 0.126],
          [0.458, 0.138],
          [0.697, 0.122],
          [0.791, 0.063, trim],
          [0.837, 0.048, body],
          [0.904, 0.083],
          [0.921, 0.037],
        ],
        10,
      )
      drum(shell, x, 0.578, z, 0.137, 0.069, 0.134, 10)
      cover(champagne, x, 0.578, z + 0.133, 0.088, 0.051, 0.025, 0.006)
      tube(trim, [x - 0.078, 0.805, z + 0.031], [x + 0.064, 0.795, z + 0.071], 0.019)
    }
  }

  function jadeVault() {
    // Keep polished stones in separate felt-lined nests. Broken material
    // goes into narrow drawers on the opposite side of the lock.
    const pad = color('fabric', 0x5b326e)
    const jade = color('glass', 0x38c7ad)
    for (const t of sides) {
      local(
        t * 0.779,
        0.256,
        0.652,
        () => {
          plate(steel, 0, 0.237, 0, 0.52, 0.493, 0.627, 0.081, 0.024)
          plate(trim, 0, 0.503, 0, 0.561, 0.103, 0.684, 0.074, 0.021)
          if (t === 1) {
            for (let i = -1; i <= 1; i++) {
              cover(shell, 0, 0.248 + 0.122 * i, 0.314, 0.399, 0.109, 0.074, 0.014)
              plate(champagne, 0, 0.249 + 0.122 * i, 0.355, 0.137, 0.042, 0.028)
            }
            for (let i = -1; i <= 1; i++) {
              plate(pad, 0, 0.563, i * 0.182, 0.448, 0.063, 0.163, 0.029)
              for (let j = -1; j <= 1; j++)
                gem(
                  (i + j) % 2 ? jade : color('glass', 0x158373),
                  0.132 * j,
                  0.635,
                  0.182 * i,
                  0.082,
                  0.096 + 0.031 * sin(i + j),
                  0.082,
                )
            }
          } else {
            cover(shell, 0, 0.266, 0.314, 0.416, 0.349, 0.055, 0.052)
            monitor(0, 0.289, 0.348, 0.296, 0.141)
            drum(pad, 0, 0.589, 0, 0.227, 0.109, 0.199)
            gem(jade, 0, 0.783, 0, 0.237, 0.296, 0.19)
            for (let j = 0; j < 6; j++) {
              const a = (tau * j) / 6
              beam(
                trim,
                [0.206 * sin(a), 0.554, 0.206 * cos(a)],
                [0.161 * sin(a), 0.764, 0.161 * cos(a)],
                0.033,
              )
            }
          }
          for (const k of sides) plate(shell, k * 0.231, 0.775, -0.253, 0.064, 0.835, 0.064, 0.011)
          plate(enamel, 0, 1.164, -0.104, 0.542, 0.061, 0.394, 0.044)
          plate(led, 0, 1.128, -0.037, 0.329, 0.026, 0.157, 0.024)
        },
        t * 0.262,
      )
    }
    local(
      0,
      1.071,
      -0.932,
      () => {
        cover(steel, 0, 0, 0, 1.028, 1.255, 0.203, 0.173)
        cover(enamel, 0, -0.012, 0.116, 0.891, 1.082, 0.092, 0.121)
        for (let j = 0; j < 3; j++)
          for (let i = -1; i <= 1; i++) {
            const x = 0.242 * i,
              y = 0.25 - j * 0.289
            cover(pad, x, y, 0.161, 0.232, 0.264, 0.056, 0.041)
            gem(i === 0 ? jade : glass, x, y, 0.206, 0.097, 0.112, 0.077)
          }
        for (const t of sides) plate(champagne, 0.391 * t, 0, 0.172, 0.041, 0.91, 0.091)
        ledStrip(0, 0.448, 0.157, 0.489)
      },
      PI,
    )
    for (const t of sides) {
      local(
        0.853 * t,
        0.958,
        -0.158,
        () => {
          plate(enamel, 0, 0, -0.037, 0.448, 1.286, 0.179, 0.033)
          plate(trim, 0, 0, 0.051, 0.065, 1.118, 0.078)
          for (let j = -1; j <= 1; j++) {
            local(
              0,
              j * 0.296,
              0.087,
              () => {
                cover(steel, 0, 0, 0, 0.257, 0.258, 0.099)
                gem(jade, 0, 0, 0.071, 0.113, 0.112, 0.096)
              },
              0,
              0,
              PI / 4,
            )
          }
        },
        (t * PI) / 2,
      )
    }
  }

  // The vertical spindle shares flanges and an axle with the draw rolls.
  // The reeler winds a soft skein, the loom a pair of colour packages,
  // and the scriptorium runs an enclosed pigment mill in the same stand.
  function spindle(r, h, p) {
    if (river) {
      lathe(
        p,
        0,
        0,
        [
          [0, r * 0.622],
          [0.084, r * 0.861],
          [0.241, r * 0.742],
          [0.44, r * 0.719],
          [0.624, r * 0.852],
          [h, r * 0.668],
        ],
        16,
      )
      radial(10, r * 0.731, 0, () => {
        beam(body, [-0.036, 0.051, 0.013], [0.014, 0.377, 0.001], 0.016)
        beam(body, [0.014, 0.377, 0.001], [-0.045, 0.669, 0.01], 0.018)
      })
      for (const y of [0.155, 0.549]) band(champagne, 0.141, y, 0.03, 0.032, 16)
    } else if (dune) {
      drum(steel, 0, h * 0.5, 0, 0.068, h, 0.068, 12)
      for (const t of sides) {
        const y = h * 0.5 + t * 0.18
        const fibre = t === 1 ? p : color('fabric', 0x267b88)
        lathe(
          fibre,
          0,
          0,
          [
            [y - 0.149, 0.132],
            [y - 0.101, 0.16],
            [y + 0.123, 0.137],
            [y + 0.153, 0.096],
          ],
          16,
        )
        for (const i of [-1, 0, 1]) band(i ? fibre : body, 0.149 - i * 0.006, y + i * 0.062, 0.018, 0.025, 16)
      }
      drum(trim, 0, h * 0.5, 0, 0.169, 0.067, 0.162, 16)
    } else {
      lathe(
        steel,
        0,
        0,
        [
          [0.018, 0.121],
          [0.107, 0.139, shell],
          [0.187, 0.163, trim],
          [0.221, 0.143, glass],
          [0.496, 0.136, trim],
          [0.517, 0.147],
          [0.568, 0.157, shell],
          [0.633, 0.112],
          [h, 0.086],
        ],
        16,
      )
      radial(5, 0.136, 0.351, () => {
        plate(trim, 0, 0, 0, 0.023, 0.316, 0.037, 0.009)
        plate(led, 0, -0.041, 0.018, 0.016, 0.092, 0.018)
      })
      band(signal, 0.156, 0.183, 0.033, 0.044, 16)
      band(copper, 0.138, 0.619, 0.022, 0.046, 16)
    }
  }

  function benchSupports() {
    // Diagonals carry the rear roller, whilst the front shoes transfer
    // the forward thrust to the opposite side of the base.
    for (const t of sides) {
      const x = 0.529 * t
      beam(steel, [x, 0.248, -0.118], [x, 0.863, -0.147], 0.089)
      beam(trim, [x, 0.276, 0.416], [x, 0.749, 0.04], 0.062)
      plate(enamel, x, 0.296, 0.147, 0.17, 0.108, 0.737, 0.028)
      beam(steel, [x, 0.326, 0.774], [x, 0.424, 0.774], 0.089)
      plate(trim, x, 0.291, 0.784, 0.157, 0.081, 0.17, 0.028)
      local(0.575 * t, 0.512, -0.123, () => bolt(0, 0, 0, 0.039), (t * PI) / 2)
    }
  }

  function reelingBath() {
    // Individual cocoons soften in the water. Fine threads converge on
    // four porcelain eyes before crossing to the driven drawing rollers.
    const silk = color('fabric', 0xffeac1)
    const porcelain = color('ceramic', 0xbadbd4)
    plate(steel, 0, 0.445, 0.324, 1.293, 0.391, 1.178, 0.096, 0.026)
    plate(enamel, 0, 0.692, 0.33, 1.364, 0.193, 1.217, 0.129, 0.027)
    plate(water, 0, 0.788, 0.333, 1.24, 0.041, 1.099, 0.093)
    for (const t of sides) {
      plate(trim, t * 0.65, 0.802, 0.331, 0.061, 0.096, 1.041, 0.016)
      plate(trim, 0, 0.798, 0.337 + t * 0.561, 1.126, 0.093, 0.049, 0.011)
      plate(copper, t * 0.627, 1.103, 0.214, 0.077, 0.682, 0.068, 0.019)
      beam(trim, [t * 0.63, 1.304, 0.215], [t * 0.645, 0.871, 0.543], 0.039)
      circuit(
        copper,
        [
          [t * 0.587, 0.511, 0.354],
          [t * 0.77, 0.518, 0.381],
          [t * 0.737, 0.428, -0.586],
          [t * 0.608, 0.427, -0.841],
        ],
        0.059,
      )
      local(t * 0.655, 0.529, 0.019, () => vents(0, 0, 0, 0.317, 0.135, 4), (t * PI) / 2)
      // A bleeder valve above the return line.
      drum(steel, t * 0.761, 0.627, 0.277, 0.062, 0.226, 0.046, 8)
      drum(signal, t * 0.761, 0.744, 0.277, 0.104, 0.043, 0.107, 10)
    }
    tube(steel, [-0.691, 1.409, 0.211], [0.69, 1.409, 0.211], 0.033)
    tube(copper, [-0.657, 0.832, 0.049], [0.657, 0.832, 0.049], 0.032)
    cover(steel, 0, 0.569, 0.925, 1.018, 0.334, 0.093, 0.056)
    meter(-0.312, 0.568, 0.984, 0.121)
    monitor(0.099, 0.566, 0.976, 0.419, 0.172)
    for (let i = -1; i <= 1; i++) ledStrip(0.407, 0.564 + i * 0.075, 0.973, 0.083, i < 0 ? warm : led, 0.033)
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.266
      tube(trim, [x, 1.403, 0.213], [x, 1.332, 0.275], 0.027)
      local(x, 1.304, 0.293, () => band(porcelain, 0.055, 0, 0.029, 0.049, 14), 0, PI / 2)
      tube(silk, [x, 1.322, 0.28], [x, 1.445, -0.215], 0.014)
      tube(body, [x, 1.448, -0.22], [x, 0.886, -0.213], 0.015)
      for (let j = 0; j < 4; j++) {
        const u = x + 0.074 * cos(j * 2.127 + i * 1.94),
          z = 0.227 + 0.156 * j
        local(u, 0.823, z, () => gem(silk, 0, 0, 0, 0.073, 0.094, 0.115), 0.32 * sin(i + j))
        if (j < 3) tube(silk, [u, 0.849, z], [x, 1.331, 0.293], 0.008, 0.009, 5)
      }
    }
    // Low steam chest below the rear roller. Isolate the hose couplings
    // from both the moving drum and the outboard timing belt.
    local(
      0,
      0.574,
      -0.891,
      () => {
        plate(steel, 0, -0.107, 0, 1.523, 0.436, 0.329, 0.042, 0.016)
        for (const t of sides) {
          drum(shell, t * 0.592, 0.201, 0, 0.148, 0.371, 0.143, 12)
          drum(champagne, t * 0.592, 0.416, 0, 0.166, 0.091, 0.132, 12)
          tube(copper, [t * 0.607, 0.307, 0], [t * 0.239, 0.337, 0], 0.045)
        }
        plate(enamel, 0, 0.328, 0, 0.579, 0.219, 0.159, 0.032)
        vents(0, -0.089, 0.173, 0.767, 0.212)
        ledStrip(0, 0.335, 0.087, 0.255, warm)
      },
      PI,
    )
  }

  function tuftingFrame() {
    const cloth = color('fabric', 0xc85039)
    const cream = color('fabric', 0xffdc89)
    const teal = color('fabric', 0x1a7380)
    // Deep pile, woven stepped borders and the loose warp at the cut edge.
    plate(cloth, 0, 0.013, 0, 0.936, 0.057, 1.196, 0.014)
    for (const t of sides) {
      plate(cream, t * 0.397, 0.049, 0, 0.075, 0.024, 1.167)
      plate(teal, t * 0.397, 0.063, 0, 0.029, 0.014, 1.148)
      for (let j = -5; j <= 5; j++) {
        const k = t * (0.311 + (j % 2) * 0.016)
        local(k, 0.053, j * 0.101, () => plate(cream, 0, 0, 0, 0.061, 0.026, 0.063), PI / 4)
      }
    }
    for (let j = -1; j <= 1; j++) {
      const z = j * 0.372
      local(0, 0, z, () => {
        local(
          0,
          0.047,
          0,
          () => {
            plate(cream, 0, 0, 0, 0.259, 0.019, 0.261)
            plate(teal, 0, 0.018, 0, 0.197, 0.021, 0.197)
            plate(cloth, 0, 0.037, 0, 0.119, 0.018, 0.119)
          },
          PI / 4,
        )
        for (const s of sides) {
          plate(teal, s * 0.194, 0.054, 0, 0.112, 0.022, 0.089)
          plate(cream, 0, 0.093, s * 0.057, 0.034, 0.016, 0.071)
        }
        plate(cream, 0, 0.094, 0, 0.141, 0.017, 0.029)
      })
    }
    for (let i = -10; i <= 10; i++) {
      const x = i * 0.041
      tube(cream, [x, 0.026, 0.571], [x, 0.004, 0.714 + 0.022 * cos(i * 3)], 0.013, 0.016, 6)
    }
  }

  function rugService() {
    // Independent colour bobbins feed the jacquard selection comb.
    const palette = [0x6b2834, 0x0e7d88, 0xe37528, 0xfbe6bf, 0x25518d, 0xe14b24, 0xd5b151]
    plate(enamel, 0, 0.359, -0.889, 1.576, 0.214, 0.274, 0.043)
    plate(trim, 0, 0.474, -0.892, 1.681, 0.064, 0.296, 0.024)
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * 0.21,
        p = color('fabric', palette[i])
      drum(p, x, 0.682, -0.916, 0.083, 0.339, 0.079, 12)
      for (const h of [0.523, 0.847]) drum(champagne, x, h, -0.916, 0.099, 0.05, 0.097, 12)
      drum(steel, x, 0.883, -0.913, 0.031, 0.068, 0.028, 8)
      tube(p, [x, 0.879, -0.913], [x * 0.85, 0.992, -0.623], 0.011)
      tube(p, [x * 0.85, 0.992, -0.623], [x * 0.674, 1.114, -0.679], 0.012)
    }
    plate(steel, 0, 0.997, -0.632, 1.343, 0.061, 0.122, 0.022)
    for (let i = -11; i <= 11; i++) {
      const x = i * 0.056
      beam(i % 3 ? trim : body, [x, 1.615, -0.216], [x, 0.733, -0.218], 0.016)
      cover(i % 4 ? steel : signal, x, 1.233 + 0.061 * sin(i), -0.199, 0.034, 0.19, 0.043, 0.01)
    }
    plate(enamel, 0, 1.276, -0.176, 1.426, 0.048, 0.057, 0.013)
    for (const t of sides) {
      beam(trim, [0.703 * t, 1.281, -0.17], [0.882 * t, 1.46, -0.24], 0.049)
      beam(steel, [t * 0.586, 0.471, -0.072], [0.734 * t, 0.93, -0.263], 0.064)
      // Card hooks above the two shuttles.
      plate(steel, 0.662 * t, 1.177, -0.121, 0.038, 0.391, 0.051)
      tube(champagne, [0.664 * t, 1.368, -0.122], [0.884 * t, 1.511, -0.297], 0.026)
    }
    plate(shell, 0, 0.979, -0.122, 1.382, 0.124, 0.145, 0.024)
    ledStrip(0.103, 0.986, -0.043, 0.416, warm, 0.018)
    local(0, 0.891, -0.081, () => {
      for (const t of sides) {
        plate(steel, t * 0.276, 0, 0, 0.334, 0.067, 0.111, 0.028)
        plate(trim, t * 0.276, 0.017, 0.052, 0.237, 0.041, 0.061, 0.011)
      }
    })
  }

  function charmPlaten() {
    // Individual paper blanks beneath the travelling ink head and shear.
    // Lower slips are complete. The sheet nearest the feed is still bare.
    const paper = color('fabric', 0xf6e8c4)
    const ink = color('paint', 0x8b361e)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const z = 0.396 * j,
          x = 0.271 * i
        local(x, 0.022, z, () => {
          plate(paper, 0, 0, 0, 0.248, 0.026, 0.366, 0.014)
          if (j === -1) return
          plate(ink, 0, 0.018, -0.086, 0.169, 0.013, 0.025)
          plate(ink, -0.041, 0.019, -0.032, 0.022, 0.018, 0.096)
          plate(trim, 0.038, 0.018, -0.021, 0.026, 0.017, 0.122)
          if (i === 0 && j === 0) return
          plate(ink, 0.002, 0.021, 0.025, 0.143, 0.014, 0.023)
          local(0.007, 0.021, 0.089, () => plate(j > 0 ? led : signal, 0, 0, 0, 0.068, 0.024, 0.069), PI / 4)
          for (const t of sides) plate(ink, t * 0.073, 0.018, 0.117, 0.021, 0.016, 0.053)
        })
      }
    for (const t of sides) {
      plate(trim, t * 0.441, 0.019, 0, 0.048, 0.042, 1.278, 0.012)
      plate(steel, t * 0.492, 0.241, 0.012, 0.119, 0.511, 0.176, 0.024)
      plate(shell, t * 0.49, 0.413, 0.012, 0.17, 0.242, 0.227, 0.018)
      plate(steel, t * 0.479, 0.161, 0.585, 0.103, 0.299, 0.073, 0.013)
    }
    plate(steel, 0, 0.439, 0.021, 1.07, 0.111, 0.124, 0.018)
    plate(trim, 0, 0.433, 0.087, 0.973, 0.027, 0.027)
    plate(enamel, 0, 0.166, 0.581, 1.022, 0.094, 0.064)
    plate(alloy, 0, 0.108, 0.574, 0.896, 0.049, 0.039)
    for (let i = -6; i <= 6; i++) plate(i % 3 ? trim : led, i * 0.061, 0.168, 0.618, 0.017, 0.039, 0.016)
    local(0.012, 0, 0.021, () => {
      lathe(
        trim,
        0,
        0,
        [
          [0.043, 0.014],
          [0.119, 0.039, steel],
          [0.164, 0.064, shell],
          [0.372, 0.081, trim],
          [0.432, 0.119],
          [0.531, 0.119, glass],
          [0.641, 0.073],
          [0.671, 0.054],
        ],
        12,
      )
      band(led, 0.082, 0.227, 0.025, 0.039, 12)
      circuit(
        cable,
        [
          [0, 0.671, 0],
          [-0.212, 0.699, 0.011],
          [-0.436, 0.628, 0.013],
          [-0.498, 0.473, 0.015],
        ],
        0.024,
      )
    })
  }

  function inkService() {
    // Four suspended reservoirs meter pigment to the inscription head.
    const tones = [0xeaa14a, 0x8a3348, 0x176c7e, 0x322a57]
    plate(steel, 0, 0.332, -0.959, 1.542, 0.153, 0.342, 0.047, 0.018)
    plate(trim, 0, 0.907, -0.962, 1.41, 0.076, 0.173, 0.031)
    for (const t of sides) {
      beam(enamel, [0.675 * t, 0.388, -0.982], [0.674 * t, 1.132, -0.709], 0.067)
      plate(champagne, t * 0.663, 0.836, -0.936, 0.114, 0.081, 0.176, 0.014)
    }
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.304
      lathe(
        color('ceramic', tones[i]),
        x,
        -0.956,
        [
          [0.392, 0.113],
          [0.476, 0.133],
          [0.714, 0.131],
          [0.777, 0.098, trim],
          [0.824, 0.069],
          [0.927, 0.059],
        ],
        12,
      )
      cover(body, x, 0.598, -1.084, 0.127, 0.138, 0.028, 0.017)
      local(x, 0.607, -1.103, () => gem(gap, 0, 0, 0, 0.042, 0.063, 0.019), 0, 0, 0.304 + i * 0.293)
    }
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.231
      plate(color('fabric', 0xffefda), x, 1.196, -0.222, 0.211, 0.693, 0.025)
      plate(signal, x, 1.387, -0.201, 0.131, 0.067, 0.033)
    }
    circuit(
      trim,
      [
        [-0.657, 1.171, -0.693],
        [-0.773, 1.189, -0.284],
        [-0.76, 1.22, 0.022],
        [-0.494, 1.133, 0.487],
      ],
      0.03,
    )
  }

  function rockSeparator() {
    // Broken rock enters the rear hopper, then passes a bar screen and
    // two banks of wash nozzles. Fine particles reach the settling sump.
    const rock = color('stone', 0x94776a)
    plate(steel, 0, 1.079, -0.739, 1.236, 0.178, 0.517, 0.054)
    stitch(
      shell,
      outline(0, 1.13, -0.733, 1.041, 0.273, 0.053),
      outline(0, 1.519, -0.794, 1.406, 0.674, 0.041),
      true,
    )
    stitch(
      steel,
      outline(0, 1.521, -0.794, 1.329, 0.612, 0.039).reverse(),
      outline(0, 1.183, -0.752, 1.013, 0.257, 0.043).reverse(),
    )
    plate(trim, 0, 1.521, -1.112, 1.411, 0.055, 0.087, 0.018)
    for (const s of sides) {
      plate(trim, 0.684 * s, 1.526, -0.798, 0.063, 0.054, 0.657, 0.017)
      beam(steel, [0.681 * s, 1.072, -0.588], [0.665 * s, 1.51, -0.983], 0.061)
      beam(steel, [0.561 * s, 1.528, -0.788], [0.753 * s, 1.834, -0.751], 0.052)
    }
    plate(gap, 0, 1.312, -0.734, 1.143, 0.257, 0.457, 0.026)
    for (let j = 0; j < 2; j++)
      for (let i = -3; i <= 3; i++)
        gem(
          (j + i) % 2 ? rock : cable,
          i * 0.163,
          1.441 + 0.039 * sin(3 * i + j),
          -0.858 + j * 0.171,
          0.141,
          0.131,
          0.132,
        )
    local(0, 1.275, -1.01, () => stripes(0, 0, 0, 0.684, 0.113, 6), PI, -0.447)
    for (let i = -3; i <= 3; i++) {
      const x = 0.182 * i
      tube(trim, [x, 1.589, -0.224], [x, 1.456, -0.206], 0.045, 0.066, 10)
      beam(steel, [x, 1.144, -0.521], [x, 1.464, -0.397], 0.038)
      tube(water, [x, 1.488, -0.212], [x, 0.752, -0.109], 0.018, 0.034)
    }
    tube(steel, [-0.707, 1.315, 0.33], [0.704, 1.315, 0.33], 0.051)
    for (const s of sides) {
      beam(trim, [0.684 * s, 0.688, 0.297], [0.684 * s, 1.34, 0.348], 0.047)
      tube(steel, [0.694 * s, 1.314, 0.332], [0.882 * s, 1.48, 0.055], 0.056)
      circuit(
        trim,
        [
          [s * 0.736, 0.439, 0.781],
          [s * 0.754, 0.547, 0.438],
          [s * 0.692, 0.631, 0.287],
        ],
        0.038,
      )
    }
    for (let i = -2; i <= 2; i++) {
      const x = 0.213 * i
      tube(copper, [x, 1.336, 0.333], [x, 1.218, 0.341], 0.041, 0.066)
      tube(water, [x, 1.247, 0.342], [x, 0.522, 0.493], 0.014, 0.028)
    }
    // The low trough collects the wash and returns it through both pumps.
    for (const s of sides) {
      plate(steel, 0.727 * s, 0.374, 0.158, 0.087, 0.261, 1.14, 0.014)
      plate(trim, 0.729 * s, 0.492, 0.157, 0.108, 0.038, 1.179, 0.012)
    }
    // Screened catch bins sit below the lowest roller.
    for (const t of sides) {
      const x = 0.302 * t
      plate(steel, x, 0.344, 0.986, 0.569, 0.191, 0.357, 0.029)
      plate(trim, x, 0.431, 1.15, 0.549, 0.044, 0.061, 0.014)
      for (let j = -2; j <= 2; j++) plate(alloy, x + j * 0.089, 0.342, 1.167, 0.036, 0.14, 0.029)
      for (let i = -1; i <= 1; i++)
        gem(t === 1 ? rock : trim, x + 0.159 * i, 0.472 + 0.025 * sin(i), 1.047, 0.092, 0.099, 0.091)
    }
  }

  function dockLight(x, y, z, h) {
    lathe(
      steel,
      x,
      z,
      [
        [y, 0.104],
        [y + 0.081, 0.083],
        [y + 0.106, 0.039, trim],
        [y + h - 0.186, 0.039],
        [y + h - 0.149, 0.083, warm],
        [y + h, 0.076],
        [y + h + 0.03, 0.106],
        [y + h + 0.069, 0.028],
      ],
      8,
    )
    local(x, y + h - 0.072, z, () =>
      radial(4, 0.071, 0, () => plate(trim, 0, 0, 0, 0.021, 0.168, 0.022), PI / 4),
    )
  }
  function gardenSeat(x, z, angle) {
    const slat = color('wood', 0xb36237)
    local(
      x,
      0,
      z,
      () => {
        for (const s of sides) {
          plate(steel, s * 0.328, 0.417, 0, 0.087, 0.347, 0.29, 0.027)
          plate(trim, s * 0.328, 0.526, 0, 0.096, 0.043, 0.34, 0.021)
          beam(steel, [s * 0.328, 0.531, -0.116], [s * 0.328, 0.856, -0.193], 0.059)
        }
        for (let i = 0; i < 3; i++) plate(slat, 0, 0.603, -0.107 + 0.107 * i, 0.887, 0.056, 0.098, 0.011)
        for (let i = 0; i < 2; i++)
          plate(i ? shell : slat, 0, 0.725 + i * 0.102, -0.135 - i * 0.021, 0.909, 0.093, 0.063, 0.015)
        ledStrip(0, 0.562, 0.101, 0.654)
      },
      angle,
    )
  }
  function vineCourt() {
    deck(2.341, 2.289)
    const terracotta = color('ceramic', 0xb34725)
    plate(body, 0, 0.269, 0, 1.984, 0.067, 2.02, 0.167)
    for (let j = -2; j <= 2; j++)
      plate(
        j % 2 ? color('stone', 0xe5bb83) : color('stone', 0xf0d8b1),
        j * 0.355,
        0.307,
        0,
        0.342,
        0.038,
        1.885,
        0.052,
      )
    for (const s of sides) {
      gardenSeat(0.662 * s, 0.037, (-s * PI) / 2)
      plate(steel, 0.913 * s, 0.391, 0.011, 0.219, 0.284, 1.673, 0.055)
      tube(trim, [0.899 * s, 0.535, -0.725], [0.899 * s, 0.535, 0.724], 0.038)
      for (const t of sides) {
        const x = 0.913 * s,
          z = 0.718 * t
        craneLeg(x, 0.314, z, 1.916, 0.126)
        drum(terracotta, x, 0.536, z, 0.131, 0.32, 0.184, 8)
        drum(body, x, 0.68, z, 0.197, 0.041, 0.197, 8)
        rosette(x, 0.692, z, 7, 0.214, 0.292, 0.081, s + t)
        beam(trim, [x, 1.792, z], [x, 2.203, 0.281 * t], 0.056)
        beam(trim, [x, 1.873, z], [s * 0.576, 2.215, z], 0.056)
        const points = seq(15, (i) => [
          x + 0.096 * sin(i * 0.941),
          0.703 + 0.108 * i,
          z + 0.097 * cos(i * 0.941),
        ])
        circuit(leaf, points, 0.018)
        points.forEach(([u, h, v], i) =>
          local(u, h, v, () => frond(i % 2 ? bud : leaf, 0.172, 0.093, 0.074, 0.055), i * 0.941),
        )
      }
      plate(shell, s * 0.911, 2.188, 0, 0.132, 0.128, 2.016, 0.047, 0.02)
      plate(trim, 0, 2.229, s * 0.721, 2.165, 0.112, 0.148, 0.053)
      ledStrip(0, 2.195, s * 0.721 + 0.074, 1.423)
    }
    // Lattice windbreak and dimmable reading lights over each bench.
    for (const s of sides) {
      for (let j = -2; j <= 2; j++) plate(trim, 0.938 * s, 1.163, j * 0.258, 0.033, 1.312, 0.034)
      for (const y of [0.879, 1.756]) plate(shell, 0.934 * s, y, 0, 0.061, 0.066, 1.417, 0.015)
      for (let j = -2; j < 2; j++) {
        for (const t of sides)
          beam(trim, [0.916 * s, 1.16, j * 0.258], [0.916 * s, 1.16 + t * 0.401, j * 0.258 + 0.258], 0.022)
        local(
          0.943 * s,
          1.711,
          j * 0.258,
          () => frond(j % 2 ? leaf : bud, 0.196, -0.227, 0.089, 0.036),
          0.337 * s,
        )
      }
      plate(steel, 0.704 * s, 2.147, -0.022, 0.09, 0.143, 1.453, 0.028)
      for (const t of sides) drum(warm, 0.704 * s, 2.059, t * 0.329, 0.073, 0.049, 0.067, 8)
    }
    // Sun louvres carry the drip hose and a canopy of trailing blossoms.
    for (let j = -4; j <= 4; j++) {
      const z = j * 0.232
      local(0, 2.286, z, () => plate(j % 2 ? shell : body, 0, 0, 0, 2.196, 0.084, 0.171, 0.032, 0.01), 0, 0.192)
      for (const s of sides) {
        const x = s * (0.715 + 0.163 * cos(j * 1.479))
        tube(leaf, [s * 0.804, 2.361, z - 0.125], [x, 2.364, z + 0.123], 0.039, 0.033, 6)
        rosette(x, 2.352, z, 7, 0.227, 0.113, 0.092, j)
        if (j % 2 === 0) {
          const u = x - s * 0.188
          tube(leaf, [x, 2.359, z], [u, 2.278, z + 0.074], 0.028, 0.018, 6)
          tube(leaf, [u, 2.286, z + 0.074], [u, 1.856, z + 0.074], 0.018, 0.011, 6)
          for (let k = 0; k < 6; k++)
            gem(
              color('leaf', k % 2 ? 0xdb5797 : 0xa33779),
              u + 0.042 * sin(k * 2),
              2.2 - 0.066 * k,
              z + 0.074 + 0.039 * cos(k * 2),
              0.082 - k * 0.007,
              0.105,
              0.083 - k * 0.007,
            )
        }
      }
    }
    // A drinking fountain between the facing benches.
    lathe(
      terracotta,
      0,
      0,
      [
        [0.32, 0.247],
        [0.397, 0.211, trim],
        [0.613, 0.121],
        [0.705, 0.306],
        [0.76, 0.316],
      ],
      12,
    )
    drum(water, 0, 0.761, 0, 0.273, 0.023, 0.274, 12)
    drum(trim, 0, 0.832, 0, 0.043, 0.186, 0.064, 8)
    gem(led, 0, 0.941, 0, 0.056)
    local(0, 0, -0.818, () => utilityBox(0, 0.319, 0, 0.542, 0.507), PI)
    for (const s of sides)
      circuit(
        trim,
        [
          [s * 0.203, 0.605, -0.874],
          [s * 0.904, 0.605, -0.874],
          [s * 0.973, 2.187, -0.797],
        ],
        0.024,
      )
  }
  function nursery() {
    deck()
    // Open south face, sheltered north wall with a heat exchanger and pipe coil.
    plate(enamel, 0, 1.007, -0.833, 1.996, 1.522, 0.169, 0.072, 0.027)
    local(
      0,
      1.028,
      -0.913,
      () => {
        plate(body, 0, 0, 0.031, 1.786, 1.276, 0.101, 0.071, 0.023)
        for (const s of sides) {
          for (let i = 0; i < 4; i++)
            tube(trim, [s * (0.426 + i * 0.119), -0.528, 0.116], [s * (0.426 + i * 0.119), 0.553, 0.116], 0.046)
          for (const y of [-0.496, 0.482]) plate(steel, s * 0.597, y, 0.112, 0.513, 0.108, 0.164, 0.032)
        }
        cover(steel, 0, 0, 0.089, 0.618, 1.197, 0.151)
        meter(0, 0.25, 0.167, 0.205)
        vents(0, -0.236, 0.167, 0.471, 0.412, 8)
      },
      PI,
    )
    for (const s of sides) {
      craneLeg(0.95 * s, 0.255, -0.682, 1.558, 0.111)
      beam(trim, [s * 0.94, 0.267, 0.49], [s * 0.94, 1.699, -0.67], 0.059)
      beam(steel, [s * 0.937, 1.728, -0.719], [s * 0.937, 1.889, 0.294], 0.092)
      plate(ice, s * 0.941, 1.786, -0.745, 0.251, 0.118, 0.385, 0.059, 0.02)
      plate(shell, s * 0.946, 1.888, 0.265, 0.166, 0.153, 0.251, 0.035)
      hinge(s * 0.947, 1.881, 0.394, 0.062)
    }
    for (let j = -1; j <= 1; j++) {
      const z = -0.579 + j * 0.308
      local(
        0,
        1.817 + (z + 0.58) * 0.158,
        z,
        () => {
          plate(shell, 0, 0, 0, 1.982, 0.103, 0.281, 0.034)
          plate(ice, 0, 0.067, 0, 1.864, 0.064, 0.26, 0.051)
        },
        0,
        -0.156,
      )
    }
    for (const s of sides) {
      for (let i = 0; i < 3; i++) {
        const z = 0.726 - i * 0.574,
          H = 0.447 + 0.147 * i
        plate(trim, 0.946 * s, H - 0.087, z, 0.079, 0.065, 0.481, 0.014)
        plate(steel, 0.946 * s, H + 0.036, z, 0.051, 0.265, 0.083, 0.021)
        local(
          0.969 * s,
          H + 0.135,
          z,
          () => {
            plate(shell, 0, 0, 0, 0.241, 0.142, 0.069, 0.016)
            plate(led, 0, 0, 0.036, 0.172, 0.018, 0.02)
          },
          (s * PI) / 2,
        )
      }
      circuit(
        trim,
        [
          [s * 0.923, 0.387, 0.721],
          [s * 0.933, 0.628, -0.426],
          [s * 0.939, 0.632, -0.748],
        ],
        0.026,
      )
    }
    plate(steel, 0, 1.893, 0.282, 1.863, 0.091, 0.143, 0.033)
    plate(led, 0, 1.849, 0.286, 1.616, 0.029, 0.116, 0.013)
    for (let j = 0; j < 3; j++) {
      const z = 0.726 - j * 0.574,
        H = 0.447 + 0.147 * j
      plate(steel, 0, (0.242 + H) / 2, z, 1.845, H - 0.242, 0.541, 0.046, 0.021)
      plate(shell, 0, H - 0.074, z, 1.871, 0.128, 0.548, 0.054)
      plate(ice, 0, H, z, 1.809, 0.064, 0.496, 0.088)
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 0.451,
          h = 0.418 + j * 0.198 + 0.073 * sin(i * 2 + j)
        drum(body, x, H + 0.063, z, 0.152, 0.122, 0.177, 8)
        drum(leaf, x, H + 0.116, z, 0.138, 0.031, 0.14, 8)
        drum(color('wood', 0x72472c), x, H + 0.115 + h * 0.45, z, 0.032, h, 0.018, 6)
        local(x, H + 0.122, z, () => {
          for (let k = 0; k < 4; k++) {
            const r = (0.159 + j * 0.033) * (1 - 0.181 * k),
              y = h * (0.27 + 0.184 * k)
            drum(k % 2 ? color('leaf', 0x225145) : leaf, 0, y, 0, r, h * 0.347, 0.019, 8)
            if (k % 2) drum(ice, 0, y + h * 0.041, 0, r * 0.876, h * 0.298, 0.012, 8)
            if (!k)
              radial(
                7,
                0,
                y + 0.046,
                (b) => frond(b % 2 ? leaf : color('leaf', 0x388d73), r * 1.181, -0.102, 0.068, 0.029),
                i,
              )
          }
        })
        ledStrip(x, H - 0.069, z + 0.278, 0.162, i === j ? warm : led)
      }
    }
  }
  function trainedTree(x, z, h, phase) {
    const bark = color('wood', river ? 0x6c3028 : 0x57342c)
    const pale = color('leaf', river ? 0xff9eac : 0x5ecdaa),
      shade = color('leaf', river ? 0xdf3f67 : 0x198975)
    local(
      x,
      0.399,
      z,
      () => {
        const joints = [
          [0, 0, 0],
          [-0.111, 0.336, 0.06],
          [0.068, 0.533, 0.023],
          [0.018, 0.811, -0.045],
          [0.091, 1.003, -0.061],
        ]
        for (let j = 0; j < 4; j++) {
          tube(bark, joints[j], joints[j + 1], 0.079 - j * 0.013, 0.061 - j * 0.013, 7)
          gem(bark, ...joints[j + 1], 0.084 - 0.013 * j)
        }
        for (let i = 0; i < 8; i++) {
          const base = joints[Math.floor(i / 2) + 1],
            a = 2.397 * i + phase,
            r = 0.386 - 0.024 * i
          const fork = [base[0] + sin(a) * r, base[1] + 0.103, base[2] + cos(a) * r]
          tube(bark, base, fork, 0.032, 0.014, 6)
          local(...fork, () => {
            gem(shade, 0, 0.021, 0, 0.212, river ? 0.112 : 0.075, 0.194)
            for (let j = 0; j < 5; j++) {
              const b = 1.312 * j
              const u = 0.144 * sin(b),
                v = 0.143 * cos(b),
                Y = 0.022 + 0.043 * sin(j * 2 + i)
              gem(j % 2 ? pale : shade, u, Y, v, 0.124, river ? 0.118 : 0.071, 0.132)
              if (river) {
                local(
                  u * 1.517,
                  Y + 0.064,
                  v * 1.517,
                  () => {
                    radial(5, 0, 0, () =>
                      frond(color('leaf', j % 2 ? 0xffede4 : 0xdf2253), 0.081, 0.031, 0.038, 0.013, 0.019),
                    )
                    gem(champagne, 0, 0.023, 0, 0.032)
                  },
                  b,
                  -0.947,
                )
              }
            }
          })
        }
        radial(5, 0, 0.023, () => tube(bark, [0, 0.092, 0], [0, -0.031, 0.143], 0.044, 0.019, 6))
      },
      0,
      0,
      0,
      h,
    )
  }
  function whiteCrane() {
    local(
      0.447,
      0.331,
      0.178,
      () => {
        gem(body, 0, 0.559, 0, 0.152, 0.153, 0.286)
        for (const t of sides) {
          const x = 0.059 * t
          tube(steel, [x, 0, 0.031 * t], [x, 0.461, -0.017], 0.016, 0.023)
          gem(trim, x, 0.273, 0.003, 0.032)
          gem(body, t * 0.119, 0.598, -0.062, 0.085, 0.107, 0.197)
          for (let j = 0; j < 4; j++)
            tube(
              j % 2 ? steel : enamel,
              [t * 0.141, 0.615 - 0.025 * j, -0.108],
              [t * (0.12 - 0.026 * j), 0.58 - 0.03 * j, -0.355],
              0.044,
              0.008,
              6,
            )
        }
        circuit(
          body,
          [
            [0, 0.593, 0.128],
            [0, 0.805, 0.259],
            [0, 0.997, 0.171],
            [0, 1.153, 0.259],
          ],
          0.054,
        )
        gem(body, 0, 1.154, 0.274, 0.084, 0.083, 0.134)
        gem(color('paint', 0xd53126), 0, 1.207, 0.274, 0.059, 0.047, 0.067)
        for (const s of sides) gem(gap, s * 0.063, 1.164, 0.298, 0.016)
        tube(trim, [0, 1.152, 0.342], [0, 1.1, 0.639], 0.038, 0.004)
      },
      -0.75,
    )
  }
  function islandGarden() {
    disk()
    drum(water, 0, 0.301, 0, 0.987, 0.104, 0.987, 32)
    const rock = color('stone', river ? 0x726354 : 0x49607e)
    for (let j = 0; j < 5; j++) {
      const z = -0.717 + j * 0.319
      gem(rock, -0.362 + 0.146 * cos(j), 0.354, z, 0.331, 0.177, 0.279)
    }
    for (let i = 0; i < 4; i++)
      drum(body, 0.204 * cos(i * 1.871) + 0.156, 0.377, 0.813 - i * 0.204, 0.147, 0.104, 0.131, 7)
    if (sky) {
      // Offset moon gate, with anti-glare light on the inner band.
      local(
        0,
        1.349,
        -0.402,
        () => {
          band(trim, 1.008, 0, 0.054, 0.073, 48)
          band(shell, 1.081, 0, 0.084, 0.119, 48, 0.545, 5.15)
          radial(15, 1.008, 0, () => plate(led, 0, 0, 0, 0.047, 0.084, 0.058))
          radial(10, 1.078, 0.068, () => plate(steel, 0, 0, 0, 0.101, 0.052, 0.132, 0.014), PI / 10)
          band(trim, 1.12, 0.031, 0.023, 0.018, 48, 0.545, 5.15)
        },
        0,
        PI / 2,
      )
      for (const t of sides) beam(steel, [t * 0.46, 0.247, -0.397], [t * 0.75, 0.643, -0.397], 0.123)
      trainedTree(-0.389, -0.166, 1.481, 0.17)
      whiteCrane()
      for (const r of [0.157, 0.223, 0.304])
        local(0.447, 0.354, 0.178, () =>
          band(color('water', 0x7cdee7), r, 0, 0.016, 0.011, 24, 0.67 + r * 3, 3.47),
        )
      // Monitors at the rear of the rookery sense wind and water level.
      for (const t of sides)
        local(
          0.493 * t,
          0.489,
          -0.55,
          () => {
            drum(trim, 0, -0.135, 0, 0.106, 0.126, 0.106, 8)
            plate(steel, 0, 0.003, 0, 0.222, 0.276, 0.241, 0.048, 0.021)
            plate(shell, 0, 0.121, 0, 0.221, 0.096, 0.227, 0.047)
            meter(0, 0, 0.128, 0.083)
            circuit(
              trim,
              [
                [0, 0.106, 0.057],
                [-0.101 * t, 0.206, 0.057],
                [-0.194 * t, 0.243, -0.132],
              ],
              0.018,
            )
          },
          PI,
        )
      dockLight(0.758, 0.295, -0.278, 0.556)
      rosette(-0.46, 0.339, 0.513, 9, 0.272, 0.486, 0.069, 1.23)
    } else {
      trainedTree(-0.257, -0.291, 1.627, 0.541)
      trainedTree(-0.482, 0.349, 0.866, 1.1)
      gardenSeat(0.723, -0.089, -PI / 2)
      for (let j = 0; j < 4; j++) {
        const x = -0.046 + 0.102 * j,
          z = -0.132 + 0.16 * j
        drum(leaf, x, 0.361, z, 0.108, 0.024, 0.119, 8)
        if (j % 2 === 0)
          local(x, 0.364, z, () => radial(7, 0, 0, () => frond(color('leaf', 0xfaa5c6), 0.067, 0.077, 0.025)))
      }
      dockLight(0.44, 0.31, 0.692, 0.689)
      // A low retaining wall and a slotted drain on the rear bank.
      plate(steel, 0, 0.437, -0.78, 1.453, 0.318, 0.173, 0.061)
      plate(shell, 0, 0.594, -0.778, 1.466, 0.074, 0.223, 0.062)
      local(0, 0.432, -0.864, () => vents(0, 0, 0, 1.079, 0.143, 4), PI)
      for (const s of sides) {
        dockLight(0.615 * s, 0.458, -0.778, 0.589)
        rosette(s * 0.277, 0.341, -0.552, 8, 0.214, 0.278, 0.054, s)
      }
    }
  }
  function spout(x, y, z, base = 0.905, r = 0.052) {
    drum(trim, x, y, z, r * 1.387, r * 1.562, r * 1.297, 10)
    drum(steel, x, y - r * 0.736, z, r * 1.309, r * 0.527, r * 1.46, 10)
    tube(water, [x, y - r * 0.878, z], [x, base, z + 0.006], r * 0.82, r * 0.651, 8)
    local(x, base + 0.008, z, () => band(water, r * 1.626, 0, 0.019, 0.012, 16))
  }
  function drawWell() {
    const stone = color('stone', 0x789598)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 10; i++)
        band(
          i % 3 ? stone : color('stone', 0x96a8a6),
          0.694,
          0.521 + j * 0.136,
          0.083,
          0.129,
          3,
          ((i + j * 0.5) * tau) / 10,
          0.614,
        )
    for (const s of sides) {
      const x = s * 0.809
      craneLeg(x, 0.237, -0.062, 1.983, 0.18)
      plate(shell, x, 1.829, -0.061, 0.265, 0.43, 0.441, 0.054, 0.018)
      beam(trim, [x, 1.8, -0.061], [s * 0.394, 2.178, -0.066], 0.069)
      for (const t of sides) beam(steel, [x, 1.882, -0.062], [x, 2.194, 0.434 * t], 0.071)
      local(x, 1.523, -0.15, () => utilityBox(0, -0.552, 0, 0.304, 0.484), PI)
    }
    plate(steel, 0, 2.161, 0, 1.875, 0.119, 0.269, 0.028)
    roof(0, 2.196, 0, 1.987, 1.329, 0.389)
    // Exposed winding drum over the opening, with rope tangent to the front.
    local(
      0,
      1.817,
      -0.059,
      () => {
        drum(steel, 0, 0, 0, 0.079, 2.025, 0.079, 12)
        drum(enamel, 0, 0, 0, 0.131, 1.077, 0.131, 12)
        for (let i = -6; i <= 6; i++) drum(color('fabric', 0xb98044), 0, i * 0.046, 0, 0.17, 0.042, 0.17, 14)
        for (const s of sides) {
          drum(trim, 0, s * 0.327, 0, 0.219, 0.069, 0.219, 12)
          drum(shell, 0, s * 0.492, 0, 0.163, 0.109, 0.163, 12)
          drum(trim, 0, s * 0.961, 0, 0.141, 0.108, 0.123, 12)
        }
        beam(signal, [0, 1.014, 0], [-0.284, 1.014, 0.181], 0.073)
        drum(steel, -0.282, 1.1, 0.181, 0.046, 0.22, 0.042, 8)
      },
      0,
      0,
      -PI / 2,
    )
    tube(color('fabric', 0xb98044), [0, 1.824, 0.097], [0, 1.481, 0.097], 0.024)
    for (const s of sides) tube(trim, [0, 1.514, 0.097], [s * 0.192, 1.286, 0.097], 0.021)
    local(0, 0, 0.097, () => {
      lathe(
        shell,
        0,
        0,
        [
          [0.985, 0.146],
          [1.029, 0.179, trim],
          [1.074, 0.184, shell],
          [1.284, 0.213, trim],
          [1.327, 0.231],
        ],
        12,
      )
      drum(water, 0, 1.333, 0, 0.195, 0.022, 0.195, 12)
      radial(8, 0.187, 1.174, () => beam(steel, [0, -0.126, -0.014], [0, 0.115, 0.024], 0.029))
    })
    utilityBox(0.745, 0.233, 0.317, 0.324, 0.451)
    for (const s of sides) {
      // Bracket lights and drain spigots are clear of the bucket path.
      local(
        s * 0.367,
        0.663,
        0.594,
        () => {
          tube(trim, [0, 0, -0.073], [0, 0, 0.183], 0.041)
          drum(steel, 0, -0.042, 0.177, 0.053, 0.139, 0.065, 8)
          drum(steel, 0, 0.079, 0.089, 0.019, 0.109, 0.021, 8)
          plate(signal, 0, 0.13, 0.089, 0.145, 0.037, 0.046, 0.017)
        },
        s * 0.548,
      )
      plate(steel, s * 0.737, 1.991, 0.237, 0.091, 0.092, 0.532, 0.027)
      drum(trim, s * 0.737, 1.884, 0.434, 0.049, 0.197, 0.019, 8)
      drum(warm, s * 0.737, 1.76, 0.434, 0.078, 0.142, 0.079, 8)
      drum(steel, s * 0.737, 1.688, 0.434, 0.081, 0.036, 0.091, 8)
    }
    meter(0.807, 1.261, 0.048, 0.132)
    cover(steel, 0.807, 1.261, 0.019, 0.284, 0.306, 0.076)
  }
  function aquiferWell() {
    const sand = color('stone', 0xcf8543)
    // The side of the deep well exposes the strata and a level recorder.
    for (let i = 0; i < 3; i++) band(i % 2 ? trim : sand, 0.712, 0.526 + i * 0.125, 0.098, 0.118, 16)
    cover(steel, 0, 0.645, 0.716, 0.602, 0.322, 0.127)
    monitor(0, 0.645, 0.783, 0.476, 0.221)
    for (const s of sides) {
      beam(steel, [s * 0.182, 0.244, -0.947], [-0.12, 2.016, -0.471], 0.14)
      beam(body, [s * 0.641, 0.905, -0.224], [-0.12, 2.016, -0.471], 0.156)
      plate(steel, s * 0.644, 0.987, -0.226, 0.219, 0.121, 0.249, 0.042, 0.016)
      plate(trim, s * 0.644, 1.045, -0.226, 0.207, 0.043, 0.23, 0.029)
      beam(trim, [s * 0.661, 1.023, -0.287], [s * 0.421, 1.271, -0.319], 0.069)
    }
    plate(shell, -0.076, 1.376, -0.543, 0.639, 0.131, 0.499, 0.053)
    plate(steel, -0.12, 2.043, -0.463, 0.449, 0.333, 0.481, 0.058, 0.021)
    hinge(-0.12, 2.05, -0.203, 0.174)
    local(-0.12, 2.05, -0.714, () => hinge(0, 0, 0, 0.169), PI)
    // Counterbalanced walking beam, pump rod and service filter.
    local(
      -0.12,
      2.082,
      -0.456,
      () => {
        plate(body, 0.071, 0.092, 0, 1.909, 0.189, 0.219, 0.047, 0.016)
        plate(steel, 0.076, 0.157, 0, 1.969, 0.097, 0.27, 0.024)
        for (const t of sides) plate(signal, -0.63, 0.102, 0.135 * t, 0.182, 0.237, 0.084, 0.019)
        drum(steel, -0.788, -0.091, 0, 0.122, 0.424, 0.136, 8)
        for (let j = 0; j < 3; j++)
          plate(j % 2 ? trim : shell, -0.795, -0.062 - j * 0.098, 0, 0.413, 0.094, 0.388, 0.025, 0.009)
        cover(shell, 1.013, -0.048, 0, 0.246, 0.612, 0.417, 0.083)
        hinge(0.999, -0.079, 0.211, 0.093)
        ledStrip(0.436, 0.051, 0.111, 0.459)
      },
      0,
      0,
      -0.22,
    )
    tube(alloy, [0.846, 1.741, -0.456], [0.846, 1.164, -0.456], 0.049)
    lathe(
      steel,
      0.846,
      -0.456,
      [
        [0.241, 0.195],
        [0.334, 0.207, trim],
        [0.41, 0.169, shell],
        [1.095, 0.169, trim],
        [1.15, 0.206],
        [1.244, 0.193],
        [1.297, 0.089],
      ],
      12,
    )
    meter(0.846, 0.871, -0.275, 0.122)
    for (const s of sides) drum(trim, 0.846 + s * 0.167, 0.748, -0.418, 0.021, 0.831, 0.021, 6)
    circuit(
      trim,
      [
        [0.845, 1.123, -0.381],
        [0.845, 1.12, 0.061],
        [0.729, 1.221, 0.154],
        [0.394, 1.222, 0.154],
        [0.319, 1.147, 0.154],
      ],
      0.071,
    )
    spout(0.319, 1.142, 0.154)
    local(0, 0, -0.949, () => utilityBox(0, 0.241, 0, 0.584, 0.749), PI)
    // Closed hydraulic assist behind the counterweight.
    tube(steel, [-0.145, 0.866, -0.925], [-0.418, 1.645, -0.672], 0.103, 0.092, 10)
    tube(trim, [-0.401, 1.601, -0.686], [-0.642, 2.193, -0.553], 0.043, 0.043, 8)
    tube(enamel, [-0.376, 1.519, -0.721], [-0.426, 1.67, -0.672], 0.119, 0.098, 10)
    local(-0.642, 2.191, -0.592, () => hinge(0, 0, 0, 0.088), PI)
    for (const s of sides)
      circuit(
        steel,
        [
          [s * 0.327, 0.39, 0.696],
          [s * 0.327, 0.485, 0.881],
          [s * 0.326, 0.541, 0.893],
        ],
        0.032,
      )
    plate(trim, 0, 0.414, 0.855, 0.741, 0.048, 0.133, 0.03)
    for (let i = -4; i <= 4; i++) plate(steel, 0.063 * i, 0.442, 0.861, 0.036, 0.029, 0.117, 0.008)
    for (const t of sides)
      circuit(
        trim,
        [
          [0.851, 0.499 + t * 0.106, -0.49],
          [0.756, 0.499 + t * 0.106, -0.86],
          [0.208, 0.498 + t * 0.106, -0.932],
        ],
        0.038,
      )
  }
  function snowCatchment() {
    // Snow falls on two sloping heat mats and drains to a screened valley.
    for (const s of sides) {
      const x = s * 0.846
      brace(body, x, 0.243, 0, 0.29, 1.814, 0.393, -s * 0.076)
      beam(steel, [x, 1.487, 0], [s * 0.339, 1.877, 0], 0.159)
      plate(steel, 0.751 * s, 2.011, 0, 0.19, 0.112, 1.354, 0.036)
      meter(x * 0.932, 1.385, 0.16, 0.112)
      local(
        0.629 * s,
        2.134,
        0,
        () => {
          plate(steel, 0, 0, 0, 1.132, 0.164, 1.624, 0.052, 0.019)
          plate(shell, 0, 0.063, 0, 1.142, 0.1, 1.596, 0.049)
          for (let i = -3; i <= 3; i++) {
            tube(signal, [-0.519, 0.119, i * 0.201], [0.511, 0.119, i * 0.201], 0.024)
            if (i % 2) plate(ice, s * 0.193, 0.156, i * 0.201, 0.782, 0.101, 0.182, 0.041, 0.024)
          }
          plate(ice, s * 0.351, 0.197, 0, 0.366, 0.182, 1.555, 0.109, 0.043)
          plate(trim, s * 0.525, 0.163, 0, 0.093, 0.228, 1.546, 0.043)
          for (const t of sides) {
            plate(body, 0, 0.084, t * 0.761, 1.092, 0.243, 0.092, 0.038)
            plate(signal, 0, 0.039, t * 0.808, 0.605, 0.067, 0.045)
          }
        },
        0,
        0,
        0.358 * s,
      )
      local(x, 0, -0.187, () => utilityBox(0, 0.499, 0, 0.283, 0.632), PI)
      circuit(
        trim,
        [
          [x, 0.733, -0.186],
          [x, 0.811, -0.482],
          [x, 1.892, -0.482],
          [s * 0.623, 2.06, -0.482],
        ],
        0.039,
      )
      for (const t of sides) plate(signal, s * 0.789, 1.845, 0.595 * t, 0.078, 0.402, 0.091, 0.029)
    }
    plate(enamel, 0, 1.86, 0, 0.391, 0.224, 1.581, 0.064, 0.03)
    for (let i = -6; i <= 6; i++) plate(trim, 0, 1.978, i * 0.11, 0.27, 0.032, 0.046)
    for (const t of [-1, 0, 1]) {
      drum(steel, 0, 1.698, t * 0.384, 0.103, 0.276, 0.118, 10)
      drum(signal, 0, 1.624, t * 0.384, 0.122, 0.065, 0.122, 10)
      spout(0, 1.559, t * 0.384)
    }
    for (let k = 0; k < 5; k++) band(k % 2 ? trim : enamel, 0.697, 0.486 + k * 0.071, 0.077, 0.064, 24)
    cover(shell, 0, 0.661, 0.704, 0.562, 0.299, 0.118)
    vents(0, 0.666, 0.766, 0.448, 0.188, 4)
    local(0, 0.642, -0.714, () => monitor(0, 0, 0, 0.495, 0.276), PI)
  }
  function lotusWell() {
    const jade = color('ceramic', 0x49cabc)
    radial(8, 0.692, 0.667, (i) => {
      cover(i % 2 ? jade : body, 0, 0, 0, 0.37, 0.306, 0.068, 0.076)
      plate(trim, 0, 0, 0.04, 0.054, 0.241, 0.039, 0.012)
      gem(led, 0, 0.004, 0.057, 0.049, 0.079, 0.031)
    })
    // Two superposed scalloped leaf courses around the condensate sump.
    for (const s of sides) {
      beam(enamel, [s * 0.737, 0.315, -0.092], [s * 0.959, 1.509, -0.212], 0.146)
      beam(trim, [s * 0.959, 1.461, -0.212], [s * 0.436, 2.019, -0.067], 0.106)
      beam(body, [s * 0.669, 0.36, 0.039], [s * 0.744, 1.444, -0.054], 0.131)
      beam(shell, [s * 0.744, 1.404, -0.054], [s * 0.267, 1.921, -0.034], 0.139)
      for (let j = 0; j < 4; j++)
        beam(
          j === 3 ? led : trim,
          [s * (0.688 + j * 0.017), 0.669 + j * 0.241, 0.014 - 0.023 * j],
          [s * (0.81 + j * 0.043), 0.66 + j * 0.25, -0.132 - 0.023 * j],
          0.052,
        )
      hinge(s * 0.728, 1.414, 0.024, 0.131)
      tube(trim, [s * 0.934, 1.451, -0.198], [s * 0.731, 1.413, -0.049], 0.069)
    }
    lathe(
      body,
      0,
      0,
      [
        [1.716, 0.144],
        [1.849, 0.294, shell],
        [1.926, 0.456, trim],
        [2.024, 0.639],
        [2.094, 0.61],
      ],
      24,
    )
    drum(water, 0, 2.093, 0, 0.568, 0.061, 0.568, 24)
    lathe(
      trim,
      0,
      0,
      [
        [2.105, 0.162],
        [2.157, 0.15, jade],
        [2.199, 0.081],
        [2.228, 0.093],
      ],
      12,
    )
    gem(led, 0, 2.239, 0, 0.078, 0.131, 0.078)
    for (const r of [0.323, 0.481]) band(jade, r, 2.121, 0.019, 0.021, 24)
    radial(
      12,
      0,
      1.991,
      (i) => {
        local(0, 0, 0.383, () => {
          frond(i % 2 ? jade : body, i % 2 ? 0.676 : 0.797, i % 2 ? 0.592 : 0.384, 0.294, -0.079, 0.067)
          beam(trim, [0, 0, 0], [0, i % 2 ? 0.268 : 0.155, i % 2 ? 0.391 : 0.46], 0.039)
          beam(
            trim,
            [0, i % 2 ? 0.268 : 0.155, i % 2 ? 0.391 : 0.46],
            [0, i % 2 ? 0.584 : 0.372, i % 2 ? 0.671 : 0.791],
            0.029,
          )
          gem(led, 0, i % 2 ? 0.584 : 0.372, i % 2 ? 0.671 : 0.791, 0.037, 0.064, 0.039)
        })
      },
      PI / 12,
    )
    radial(6, 0.352, 1.843, () => {
      drum(trim, 0, -0.105, 0, 0.045, 0.317, 0.072, 8)
      drum(jade, 0, -0.193, 0, 0.109, 0.113, 0.057, 8)
      spout(0, -0.281, 0, 0.904 - 1.843, 0.032)
    })
    spout(0, 1.696, 0, 0.905, 0.111)
    local(
      0,
      0.517,
      -0.835,
      () => {
        lathe(
          steel,
          0,
          0,
          [
            [-0.278, 0.196],
            [-0.211, 0.214, trim],
            [-0.166, 0.172, jade],
            [0.217, 0.176, trim],
            [0.273, 0.194],
            [0.314, 0.158],
          ],
          12,
        )
        meter(0, 0.032, 0.177, 0.118)
        for (const s of sides)
          circuit(
            trim,
            [
              [s * 0.116, 0.119, 0],
              [s * 0.536, 0.123, -0.374],
              [s * 0.688, 0.392, -0.719],
            ],
            0.028,
          )
      },
      PI,
    )
  }
  function fishPond() {
    const cedar = color('wood', 0xae6536)
    // Narrow feeding jetty with a screened return and aerating waterfall.
    for (const s of sides) {
      plate(steel, -0.698, 0.552, 0.547 * s, 0.384, 0.302, 0.074, 0.024)
      beam(trim, [-0.74, 0.538, 0.566 * s], [-0.74, 0.306, 0.781 * s], 0.044)
    }
    for (const s of sides) plate(steel, -0.682 + s * 0.137, 0.647, -0.011, 0.057, 0.083, 1.448, 0.016)
    for (let i = 0; i < 10; i++) plate(cedar, -0.68, 0.702, -0.681 + i * 0.149, 0.478, 0.057, 0.139, 0.019)
    local(-0.668, 0.72, 0.475, () => {
      lathe(
        steel,
        0,
        0,
        [
          [0, 0.102],
          [0.232, 0.079, trim],
          [0.264, 0.124, shell],
          [0.443, 0.169, trim],
          [0.472, 0.174],
        ],
        10,
      )
      drum(color('stone', 0xd48a49), 0, 0.481, 0, 0.154, 0.034, 0.149, 10)
      for (let j = 0; j < 6; j++) gem(champagne, 0.095 * sin(j), 0.492, 0.096 * cos(j), 0.039)
      beam(steel, [0.048, 0.202, 0], [0.274, 0.146, 0], 0.091, 0.057)
      ledStrip(0, 0.342, 0.151, 0.082)
    })
    plate(steel, -0.127, 0.728, -0.748, 0.981, 0.619, 0.322, 0.082, 0.028)
    plate(shell, -0.124, 1.061, -0.744, 0.994, 0.137, 0.344, 0.083, 0.023)
    local(
      -0.135,
      0.776,
      -0.897,
      () => {
        cover(body, 0, 0, 0.034, 0.821, 0.423, 0.104)
        vents(-0.145, 0, 0.085, 0.401, 0.27, 6)
        meter(0.223, 0.019, 0.093, 0.144)
      },
      PI,
    )
    for (const s of sides) {
      const x = -0.119 + s * 0.319
      plate(trim, x, 1.111, -0.517, 0.059, 0.126, 0.41, 0.023)
      beam(steel, [x, 0.744, -0.628], [x, 1.077, -0.347], 0.058)
      tube(trim, [x, 0.935, -0.898], [x, 0.587, -0.937], 0.038)
    }
    plate(steel, -0.119, 1.069, -0.519, 0.669, 0.076, 0.396, 0.039)
    plate(water, -0.119, 1.131, -0.516, 0.583, 0.065, 0.449, 0.019)
    for (let i = 0; i < 7; i++) {
      const x = -0.364 + 0.082 * i
      beam(water, [x, 1.142, -0.317], [x, 0.516, -0.211 - 0.042 * sin(i)], 0.079, 0.06)
      gem(color('water', 0x95f5d4), x, 0.553, -0.189 - 0.042 * sin(i), 0.085, 0.042, 0.106)
    }
    circuit(
      trim,
      [
        [0.574, 1.164, -0.658],
        [0.422, 1.193, -0.658],
        [0.22, 1.026, -0.699],
      ],
      0.049,
    )
    rosette(-0.766, 0.705, -0.576, 9, 0.266, 0.65, 0.068, 1.32)
    rosette(0.743, 0.508, 0.131, 8, 0.179, 0.478, 0.042, 0.443)
    for (let i = 0; i < 5; i++) {
      const a = i * 1.192,
        r = i % 2 ? 0.547 : 0.296
      local(
        0.133 + r * sin(a),
        0.553,
        r * 0.713 * cos(a) + 0.217,
        () => {
          const vermilion = color('paint', 0xf24519)
          gem(i % 2 ? vermilion : body, 0, 0, 0, 0.071, 0.086, 0.195)
          gem(i % 2 ? body : vermilion, 0, 0.044, 0.061, 0.065, 0.052, 0.072)
          for (const s of sides) {
            gem(vermilion, s * 0.045, 0, -0.185, 0.046, 0.047, 0.072)
            gem(vermilion, s * 0.07, 0, 0.026, 0.056, 0.024, 0.061)
            gem(gap, s * 0.038, 0.022, 0.106, 0.014)
          }
        },
        a + PI / 2,
      )
    }
    for (const [x, z, r] of [
      [-0.315, 0.463, 0.125],
      [-0.239, 0.629, 0.113],
      [0.449, -0.129, 0.103],
    ]) {
      drum(leaf, x, 0.549, z, r, 0.029, r, 9)
      if (x < -0.27)
        local(x, 0.554, z, () =>
          radial(6, 0, 0, () => frond(color('leaf', 0xff95b2), 0.076, 0.104, 0.039, -0.008)),
        )
    }
  }
  function cistern() {
    // Raised rain catchment. The two wings slope into a central filter.
    plate(enamel, 0, 0.963, -0.108, 0.427, 1.165, 0.451, 0.071, 0.032)
    lathe(
      shell,
      0,
      -0.108,
      [
        [1.369, 0.257],
        [1.42, 0.311, trim],
        [1.552, 0.273, glass],
        [1.89, 0.273, trim],
        [1.968, 0.34],
        [2.048, 0.334],
      ],
      16,
    )
    local(0, 1.73, -0.108, () => radial(8, 0.278, 0, () => plate(trim, 0, 0, 0, 0.038, 0.421, 0.048)))
    plate(steel, 0, 2.062, -0.092, 0.443, 0.238, 1.748, 0.094, 0.039)
    for (let i = -7; i <= 7; i++) plate(trim, 0, 2.186, -0.086 + i * 0.101, 0.326, 0.034, 0.043)
    for (const s of sides) {
      const x = 0.649 * s
      beam(trim, [0, 1.387, -0.147], [x, 2.28, -0.086], 0.092)
      beam(alloy, [0, 1.717, -0.229], [s * 0.911, 2.447, -0.229], 0.069)
      local(
        x,
        2.374,
        -0.087,
        () => {
          plate(shell, 0, 0, 0, 1.053, 0.109, 1.693, 0.053, 0.023)
          for (let i = -3; i <= 3; i++)
            plate(i % 2 ? color('ceramic', 0x66c0b8) : glass, 0, 0.069, i * 0.22, 0.948, 0.045, 0.207, 0.033)
          for (const t of sides) {
            plate(trim, 0, 0.064, t * 0.815, 1.063, 0.168, 0.071, 0.029)
            plate(body, 0, 0.044, t * 0.848, 0.531, 0.112, 0.034, 0.01)
            tube(alloy, [-0.498, -0.051, t * 0.461], [0.488, -0.051, t * 0.461], 0.041)
          }
          plate(body, s * 0.496, 0.058, 0, 0.086, 0.214, 1.692, 0.031)
          plate(trim, s * 0.532, 0.103, 0, 0.046, 0.083, 1.727, 0.019)
          plate(led, s * 0.527, 0.034, 0, 0.037, 0.039, 1.353)
        },
        0,
        0,
        s * 0.455,
      )
      circuit(
        trim,
        [
          [s * 0.155, 1.431, 0.019],
          [0.416 * s, 1.406, 0.113],
          [s * 0.494, 1.282, 0.172],
          [s * 0.494, 1.161, 0.172],
        ],
        0.063,
      )
      spout(s * 0.494, 1.156, 0.172, 0.532, 0.061)
      circuit(
        trim,
        [
          [s * 0.196, 0.69, -0.11],
          [s * 0.363, 0.838, -0.642],
          [s * 0.603, 0.837, -0.684],
        ],
        0.057,
      )
    }
    // Level gauge and three outflow taps over a grated service apron.
    lathe(
      steel,
      -0.618,
      -0.667,
      [
        [0.258, 0.217],
        [0.427, 0.202, shell],
        [1.391, 0.173, trim],
        [1.424, 0.212],
        [1.517, 0.188],
      ],
      12,
    )
    for (const s of sides)
      local(
        -0.618,
        0.942,
        -0.667,
        () => {
          cover(trim, 0, 0, 0.177, 0.196, 0.825, 0.069)
          plate(glass, 0, 0, 0.216, 0.114, 0.754, 0.041)
          plate(water, 0, -0.116, 0.239, 0.089, 0.471, 0.016)
          for (let j = -3; j <= 3; j++) plate(body, 0.057, j * 0.092, 0.247, 0.104, 0.014, 0.028)
        },
        s === 1 ? 0 : PI,
      )
    plate(shell, 0, 0.772, 0.815, 1.065, 0.504, 0.236, 0.084, 0.034)
    plate(trim, 0, 1.033, 0.834, 1.149, 0.093, 0.265, 0.043)
    plate(steel, 0, 0.388, 1.06, 1.132, 0.131, 0.33, 0.064, 0.018)
    for (let j = -7; j <= 7; j++) plate(alloy, j * 0.065, 0.457, 1.118, 0.039, 0.028, 0.178)
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.331
      tube(trim, [x, 0.822, 0.916], [x, 0.822, 1.102], 0.046)
      drum(trim, x, 0.789, 1.102, 0.051, 0.141, 0.067, 8)
      drum(steel, x, 0.899, 1.055, 0.021, 0.119, 0.021, 8)
      plate(signal, x, 0.963, 1.055, 0.157, 0.041, 0.055, 0.018)
      ledStrip(x, 0.664, 0.936, 0.117)
    }
    meter(0, 1.046, 0.12, 0.145)
    local(0, 0.933, -0.352, () => utilityBox(0, -0.306, 0, 0.423, 0.615), PI)
  }
  function hotSpring() {
    const cedar = color('wood', 0x9e5736),
      rock = color('stone', 0x766766)
    radial(24, 1.032, 0.442, (i) =>
      plate(i % 2 ? cedar : color('wood', 0xbe8052), 0, 0, 0, 0.258, 0.343, 0.091, 0.021),
    )
    for (const h of [0.342, 0.554]) band(steel, 1.083, h, 0.038, 0.056, 36)
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.221,
        z = -0.758 + 0.298 * x * x
      const h = 0.688 + 0.192 * cos(3 * i)
      gem(rock, x, 0.674 + h * 0.291, z, 0.294, h * 0.647, 0.322)
      gem(ice, x, 0.686 + h * 0.748, z, 0.259, 0.109, 0.307)
    }
    for (const s of sides) {
      craneLeg(0.789 * s, 0.249, -0.544, 1.591, 0.143)
      plate(cedar, 0.79 * s, 1.722, -0.573, 0.131, 0.132, 0.755, 0.037)
      beam(trim, [s * 0.79, 1.211, -0.572], [s * 0.79, 1.724, -0.281], 0.062)
      local(s * 0.792, 1.246, -0.316, () => {
        lathe(
          steel,
          0,
          0,
          [
            [0, 0.084],
            [0.047, 0.098, warm],
            [0.236, 0.112],
            [0.294, 0.085, trim],
            [0.473, 0.013],
          ],
          8,
        )
        radial(4, 0.098, 0.147, () => plate(trim, 0, 0, 0, 0.024, 0.256, 0.018))
      })
    }
    plate(shell, 0, 1.446, -0.794, 1.543, 0.747, 0.152, 0.051, 0.017)
    local(
      0,
      1.39,
      -0.879,
      () => {
        for (let i = -4; i <= 4; i++) plate(cedar, 0.15 * i, 0, 0.018, 0.141, 0.675, 0.096, 0.025)
        plate(steel, 0, -0.271, 0.097, 1.325, 0.084, 0.083, 0.018)
        utilityBox(0, -0.419, 0.121, 0.557, 0.676)
        for (const t of sides)
          circuit(
            trim,
            [
              [0.266 * t, -0.034, 0.146],
              [0.476 * t, -0.034, 0.146],
              [0.481 * t, -0.608, 0.105],
            ],
            0.034,
          )
      },
      PI,
    )
    roof(0, 1.869, -0.65, 2.121, 1.046, 0.323)
    plate(steel, 0, 1.187, -0.455, 0.516, 0.148, 0.622, 0.046)
    plate(cedar, 0, 1.261, -0.457, 0.424, 0.046, 0.63, 0.021)
    plate(water, 0, 1.293, -0.393, 0.356, 0.049, 0.556, 0.012)
    beam(water, [0, 1.29, -0.153], [0, 0.518, -0.003], 0.352, 0.058)
    for (let j = 0; j < 7; j++)
      gem(color('water', 0xdfebef), -0.17 + 0.056 * j, 0.549, 0.014, 0.061, 0.044, 0.119 + 0.039 * sin(j))
    // Steps, grab handles and a folded towel on the dry landing.
    for (let i = 0; i < 3; i++) plate(cedar, 0, 0.315 + i * 0.14, 1.14 - i * 0.149, 0.814, 0.153, 0.181, 0.021)
    for (const t of sides)
      circuit(
        trim,
        [
          [0.364 * t, 0.311, 1.182],
          [0.364 * t, 0.71, 1.182],
          [0.364 * t, 0.953, 0.806],
          [0.364 * t, 0.551, 0.692],
        ],
        0.028,
      )
    plate(cedar, 0.818, 0.648, 0.166, 0.387, 0.083, 0.593, 0.052)
    for (let j = 0; j < 3; j++)
      plate(
        color('fabric', j % 2 ? 0xe56338 : 0xfff3d4),
        0.817,
        0.72 + j * 0.064,
        0.178,
        0.295,
        0.072,
        0.32,
        0.031,
        0.022,
      )
  }
  function quenchPool() {
    const basalt = color('stone', 0x495277)
    for (const [x, h, z] of [
      [-0.724, 1.388, -0.38],
      [-0.556, 2.082, -0.58],
      [-0.317, 2.431, -0.734],
      [0.014, 1.977, -0.738],
      [0.211, 1.445, -0.572],
    ]) {
      lathe(
        basalt,
        x,
        z,
        [
          [0.285, 0.213],
          [h * 0.755, 0.186],
          [h, 0.139],
        ],
        6,
      )
      drum(color('stone', 0x8888aa), x, h, z, 0.154, 0.097, 0.126, 6)
    }
    rosette(-0.472, 2.054, -0.598, 8, 0.202, 0.229, 0.068, 1.5)
    rosette(0.123, 1.942, -0.681, 6, 0.151, 0.227, 0.056, 0.226)
    circuit(
      trim,
      [
        [0.61, 1.166, -0.644],
        [0.529, 1.452, -0.891],
        [-0.194, 1.803, -0.879],
        [-0.242, 2.051, -0.624],
      ],
      0.06,
    )
    for (let j = 0; j < 3; j++) {
      const y = 2.077 - 0.547 * j,
        z = -0.361 + 0.163 * j,
        w = 0.428 + j * 0.084
      plate(enamel, -0.259, y - 0.068, z - 0.121, w + 0.067, 0.128, 0.43, 0.045)
      plate(water, -0.259, y, z - 0.123, w, 0.044, 0.433, 0.022)
      beam(water, [-0.259, y, z + 0.067], [-0.259, y - 0.568, z + 0.139], w - 0.047, 0.058)
      for (const s of sides) plate(trim, -0.259 + s * w * 0.5, y + 0.02, z - 0.115, 0.044, 0.102, 0.471, 0.021)
    }
    // Serviceable return line on the dry back of the cascade.
    local(
      -0.301,
      1.134,
      -0.928,
      () => {
        cover(enamel, 0, 0, 0.012, 0.48, 0.611, 0.133, 0.066)
        meter(0, 0.091, 0.089, 0.168)
        vents(0, -0.165, 0.084, 0.312, 0.107, 3)
        for (const t of sides) {
          circuit(
            trim,
            [
              [0.183 * t, -0.38, -0.091],
              [0.193 * t, 0, 0.018],
              [0.214 * t, 0.641, 0.011],
              [0.07 * t, 0.743, -0.115],
            ],
            0.031,
          )
          plate(steel, t * 0.213, 0.476, 0, 0.109, 0.076, 0.128, 0.021)
        }
      },
      PI,
    )
    rosette(-0.766, 1.394, -0.392, 8, 0.247, 0.248, 0.081, 2)
    rosette(0.081, 0.569, 0.081, 6, 0.122, 0.132, 0.042, 0.296)
    // The crossguards rest on a slotted rack; the tips sit in the stream.
    for (const s of sides) {
      const x = 0.696 * s
      plate(steel, x, 0.876, 0.331, 0.143, 1.066, 0.184, 0.043)
      plate(trim, x, 1.374, 0.336, 0.198, 0.153, 0.252, 0.024)
      beam(trim, [x, 0.694, 0.333], [x, 1.251, 0.641], 0.059)
      beam(steel, [x, 1.377, 0.342], [x, 1.369, 0.797], 0.104)
      hinge(x, 1.382, 0.783, 0.091)
    }
    for (const z of [0.331, 0.523]) {
      plate(shell, 0, 1.404, z, 1.429, 0.091, 0.082, 0.019)
      plate(trim, 0, 1.456, z, 1.411, 0.044, 0.093, 0.017)
    }
    for (const s of sides) {
      chisel(s * 0.344, 0.621, 0.429, 0.782)
      for (const t of sides) plate(body, s * 0.344 + t * 0.171, 1.486, 0.432, 0.066, 0.058, 0.269, 0.013)
    }
    monitor(0, 0.449, 1.042, 0.337, 0.17)
    for (const t of sides)
      local(0.34 * t, 0.537, 0.434, () => band(color('water', 0x7cdee7), 0.166, 0, 0.016, 0.012, 24))
  }
  switch (form) {
    case 'farm': {
      deck(2.35, 2.31)
      plantingBeds()
      farmServices()
      for (const s of sides) {
        plate(shell, s * 1.053, 0.548, 0, 0.074, 0.091, 2.11, 0.024)
        for (const t of sides) craneLeg(s * 1.054, 0.25, 0.789 * t, 0.381, 0.101)
      }
      for (const z of snow ? [-0.78, 0, 0.78] : [-0.28]) {
        for (const s of sides) {
          brace(body, s * 1.06, 0.56, z, 0.153, snow ? 0.726 : 1.38, 0.22, -s * 0.126)
          beam(trim, [s * 0.934, snow ? 1.286 : 1.94, z], [s * 0.352, snow ? 1.705 : 2.07, z], 0.079, 0.123)
          plate(steel, s * 1.056, 0.59, z, 0.211, 0.183, 0.345, 0.042, 0.022)
        }
        plate(shell, 0, snow ? 1.718 : 2.09, z, 0.847, 0.129, 0.245, 0.048, 0.022)
        ledStrip(0, snow ? 1.718 : 2.09, z + 0.124, 0.649)
      }
      const irrigationY = snow ? 1.718 : 2.09
      const irrigationZ = snow ? 0.78 : -0.28
      local(0, irrigationY, irrigationZ, () => {
        plate(steel, 0, 0.089, 0, 0.47, 0.121, 0.225, 0.021, 0.008)
        monitor(0, 0.097, 0.111, 0.291, 0.103)
        for (const t of sides) {
          const dialY = snow ? -0.387 : -0.158
          tube(steel, [t * 0.924, dialY, -0.024], [t * 0.867, dialY, 0.119], 0.071, 0.086, 10)
          meter(t * 0.867, dialY, 0.112, 0.094)
          circuit(
            cable,
            [
              [t * 0.197, 0.082, -0.038],
              [t * 0.586, 0.101, -0.074],
              [t * 0.958, snow ? -0.318 : -0.066, -0.113],
              [t * 1.028, 0.592 - irrigationY, -0.103],
            ],
            0.02,
          )
          circuit(
            trim,
            [
              [t * 0.198, 0.113, -0.011],
              [t * 0.597, 0.136, -0.036],
              [t * 0.984, snow ? -0.284 : -0.03, -0.071],
              [t * 1.079, 0.58 - irrigationY, -0.06],
            ],
            0.015,
          )
          for (const j of [0.574, 0.793]) plate(body, t * 1.046, j - irrigationY, 0, 0.201, 0.056, 0.183, 0.028)
        }
        // Alternating sprinkler heads. Staggered jets avoid each other
        // while the slide, monitor, supply lines and couplings stay fixed.
        for (let j = -1; j <= 1; j++) {
          const x = 0.291 * j
          drum(steel, x, -0.104, 0, 0.052, 0.11, 0.044, 8)
          drum(trim, x, -0.172, 0, 0.055, 0.033, 0.03, 8)
          drum(steel, x, -0.199, 0, 0.018, 0.061, 0.018, 8)
          local(x, -0.235, 0, () =>
            rotor(j ? 15 : -15, () => {
              drum(shell, 0, 0, 0, 0.048, 0.058, 0.047, 8)
              radial(
                2,
                0.071,
                0,
                () => {
                  beam(alloy, [0, 0, -0.055], [0.022, 0, 0.041], 0.023)
                  drum(trim, 0.022, -0.017, 0.041, 0.02, 0.05, 0.023, 8)
                  drum(led, 0.022, -0.041, 0.041, 0.012, 0.014, 0.011, 6)
                },
                j * 0.91,
              )
            }),
          )
        }
      })
      if (sky) {
        // A hanging circular grow lamp distributes light over the herb beds.
        local(0, 1.747, -0.026, () => {
          band(steel, 0.723, 0, 0.082, 0.082)
          band(trim, 0.759, 0.043, 0.037, 0.041)
          radial(8, 0.718, -0.046, () => {
            drum(signal, 0, 0, 0, 0.086, 0.095, 0.066, 8)
            drum(led, 0, -0.067, 0, 0.036, 0.048, 0.059, 8)
          })
          for (const s of sides) {
            beam(trim, [s * 0.692, 0.019, -0.227], [s * 0.621, 0.276, -0.252], 0.047)
            beam(alloy, [s * 0.536, 0.022, 0.437], [s * 0.561, 0.282, -0.226], 0.024)
            beam(steel, [s * 0.474, 0.289, -0.231], [s * 0.731, 0.233, -0.245], 0.06)
          }
        })
      } else if (river) {
        // A shallow supply manifold routes the water to the drowned beds.
        tube(alloy, [-0.923, 0.431, -1.087], [0.913, 0.431, -1.087], 0.054, 0.057, 10)
        for (const u of [-0.665, 0, 0.665]) {
          tube(trim, [u, 0.431, -1.093], [u, 0.431, -0.816], 0.061, 0.071, 8)
          drum(steel, u, 0.49, -1.083, 0.067, 0.123, 0.063, 8)
          drum(signal, u, 0.554, -1.083, 0.104, 0.036, 0.104, 12)
          plate(steel, u, 0.574, -1.083, 0.126, 0.021, 0.031)
        }
        circuit(
          trim,
          [
            [-0.882, 0.428, -1.089],
            [-1.049, 0.637, -1.089],
            [-1.053, 0.743, -0.372],
            [-1.057, 1.072, -0.332],
          ],
          0.034,
        )
      }
      if (snow) {
        for (const t of sides) {
          local(t * 0.645, 1.478, 0, () => plate(pane, 0, 0, 0, 0.702, 0.03, 1.593), 0, 0, -t * 0.612)
          plate(ice, 0, 1.792, t * 0.42, 0.671, 0.037, 0.632, 0.043)
        }
      }
      break
    }
    case 'garden': {
      if (dune) vineCourt()
      else if (snow) nursery()
      else islandGarden()
      break
    }
    case 'stable': {
      deck()
      pairs(0.876, 0.676, (x, z) => craneLeg(x, 0.25, z, 1.504))
      roof(0, 1.821, 0, 2.29, 1.921, 0.547)
      for (const t of sides) {
        for (let j = 0; j < 3; j++)
          plate(j === 2 ? shell : trim, t * 0.879, 0.516 + j * 0.209, 0, 0.061, 0.069, 1.485)
        beam(steel, [t * 0.868, 1.296, 0.653], [t * 0.868, 1.761, 0.111], 0.062)
        animal(t * 0.387, 0.251, 0.249, snow ? 0.847 : 0.899)
      }
      plate(body, 0, 0.665, -0.676, 1.814, 0.828, 0.125, 0.035)
      vents(0, 0.681, -0.607, 1.244, 0.48)
      // A rear supply aisle feeds both stalls without crossing the stock.
      local(
        0,
        0.251,
        -0.748,
        () => {
          const n = snow ? 4 : 2,
            pitch = 1.523 / n
          for (let i = 0; i < n; i++) {
            const u = (i - (n - 1) / 2) * pitch
            if (snow) shutter(u, 0.034, 0, pitch - 0.075, 0.593)
            else {
              hatch(u, 0.417, 0, pitch - 0.082, 0.502, shell)
              vents(u, 0.512, 0.049, 0.468, 0.144, 3)
              plate(steel, u, 0.139, 0.128, pitch - 0.065, 0.125, 0.377, 0.046, 0.016)
              for (const t of sides)
                beam(trim, [u + t * 0.297, 0.157, 0.288], [u + t * 0.297, 0.351, 0.041], 0.037)
              cover(body, u, 0.242, 0.297, pitch - 0.094, 0.187, 0.05)
              if (dune) cargo(u, 0.199, 0.167, 0.288, i === 1 ? trim : signal)
              else plate(sky ? water : leaf, u, 0.22, 0.146, pitch - 0.163, 0.068, 0.239, 0.022)
            }
          }
          plate(trim, 0, 0.805, 0.046, 1.657, 0.064, 0.131, 0.022)
          circuit(
            alloy,
            [
              [-0.859, 0.469, 0],
              [-0.854, 0.978, 0.065],
              [-0.787, 1.041, 0.065],
              [0.785, 1.041, 0.065],
              [0.85, 0.97, 0.065],
              [0.858, 0.475, 0],
            ],
            0.039,
          )
          for (const t of sides) {
            tube(steel, [t * 0.395, 0.816, 0.06], [t * 0.395, 1.055, 0.06], 0.044)
            drum(signal, t * 0.395, 0.936, 0.06, 0.057, 0.081, 0.056, 8)
          }
        },
        PI,
      )
      motor(-0.863, 0.253, 0.887, 0.197, 0.641, true)
      cargo(0.899, 0.25, 0.861, 0.361)
      for (const t of sides) {
        local(
          0.899 * t,
          0.57,
          0.013,
          () => {
            hatch(0, 0, 0, 0.611, 0.359, panel)
            monitor(0.021, 0.243, 0, 0.436, 0.133)
            loom(-0.37, -0.12, 0, 0.187, 0.376)
          },
          (t * PI) / 2,
        )
      }
      break
    }
    case 'well': {
      disk()
      lathe(
        steel,
        0,
        0,
        [
          [0.25, 0.766],
          [0.35, 0.841],
          [0.463, 0.683, shell],
          [0.832, 0.685, trim],
          [0.889, 0.737],
        ],
        24,
      )
      drum(water, 0, 0.893, 0, 0.664, 0.042, 0.664, 24)
      band(river ? color('stone', 0xa4b3ae) : body, 0.726, 0.938, 0.115, 0.089)
      motor(-0.781, 0.25, 0.493, 0.199, 0.514, true)
      circuit(
        alloy,
        [
          [-0.738, 0.478, 0.506],
          [-0.554, 0.486, 0.546],
          [-0.387, 0.493, 0.457],
        ],
        0.049,
      )
      if (river) drawWell()
      else if (dune) aquiferWell()
      else if (snow) snowCatchment()
      else lotusWell()
      break
    }
    case 'bath': {
      disk(1.209)
      band(steel, 0.972, 0.422, 0.152, 0.343)
      drum(water, 0, 0.491, 0, 0.936, 0.092, 0.936, 36)
      band(trim, 0.961, 0.586, 0.172, 0.069)
      if (!snow) {
        motor(0.588, 0.26, -0.667, 0.266, 1.431, true)
        radial(16, 1.034, 0.428, (i) => {
          if (i === 0 && sky) return
          cover(i % 2 ? enamel : shell, 0, 0, 0.008, 0.313, 0.212, 0.038)
          if (i % 4 === 1) vents(0, 0, 0.027, 0.211, 0.103, 3)
          else ledStrip(0, 0, 0.03, 0.127)
        })
        radial(16, 0.967, 0.622, (i) =>
          plate(i % 4 ? body : signal, 0, 0, 0, 0.311, 0.079, 0.181, 0.046, 0.013),
        )
      }
      if (river) fishPond()
      else if (dune) cistern()
      else if (snow) hotSpring()
      else quenchPool()
      break
    }
    case 'wind': {
      disk()
      if (river || dune) {
        cylinderTower(0, 0.251, -0.197, 0.665, 2.118)
        roof(0, 2.469, -0.197, 1.448, 1.312, 0.37)
        portal(0, 0.25, 0.412, 0.582, 0.857)
      } else {
        for (const t of sides) {
          brace(body, 0.617 * t, 0.262, -0.329, 0.339, 2.347, 0.671, -0.264 * t, 0, 0.653)
          beam(trim, [t * 0.684, 0.352, 0.132], [t * 0.363, 2.621, -0.122], 0.102)
          motor(0.623 * t, 0.256, 0.264, 0.251, 0.82)
        }
        truss(0, 0.342, -0.433, 0.721, 2.365, 5)
        plate(shell, 0, 2.584, -0.297, 1.193, 0.563, 0.82, 0.184, 0.059)
        antenna(0.401, 2.84, -0.348)
      }
      const y = snow || sky ? 2.553 : 2.026
      tube(steel, [0, y, -0.859], [0, y, 0.86], 0.19)
      tube(trim, [0, y, 0.456], [0, y, 0.669], 0.273)
      const rpm = sky ? 15 : snow ? 12 : dune ? 9 : 6
      vane(0, y, 0.821, 1.158, (sky ? 7 : dune ? 9 : 6) + [0, 1, -1, 2][variant], rpm)
      // The stator braces terminate at the rear of the shroud, out of
      // the rotating blade plane. The output shaft engages an external drive.
      local(
        0,
        y,
        0.583,
        () => {
          radial(
            sky ? 3 : 4,
            0.706,
            0,
            () => {
              beam(steel, [0, -0.141, -0.509], [0, 0.077, 0.405], 0.061, 0.057)
              plate(trim, 0, 0.084, 0.405, 0.122, 0.114, 0.081, 0.024)
            },
            sky ? 0 : PI / 4,
          )
        },
        0,
        PI / 2,
      )
      local(
        0,
        y,
        -0.838,
        () => {
          // Seen from the opposite end of the same shaft.
          gearbox(0, 0, dune ? 0.087 : 0.034, 0.307, -rpm)
          if (dune) tube(steel, [0, 0, 0.012], [0, 0, 0.081], 0.221, 0.205, 16)
          tube(steel, [0, 0, -0.224], [0, 0, 0.042], 0.247, 0.259, 16)
          if (snow || sky) {
            for (const t of sides) vents(t * 0.401, 0.014, -0.129, 0.157, 0.294, 6)
            // Paired hydraulic lines run down the stationary uprights.
            for (const t of sides) {
              circuit(
                t === 1 ? alloy : signal,
                [
                  [0.136 * t, -0.094, 0.009],
                  [0.219 * t, -0.286, 0.027],
                  [0.482 * t, -0.638, 0.027],
                  [0.576 * t, -1.584, -0.014],
                  [0.615 * t, -1.784, -0.149],
                  [0.637 * t, -1.793, -0.511],
                ],
                0.033,
              )
              for (const k of [0, 1]) {
                plate(steel, (0.498 + 0.078 * k) * t, -0.768 - k * 0.782, -0.085, 0.146, 0.106, 0.313, 0.023)
                plate(trim, (0.498 + 0.078 * k) * t, -0.768 - k * 0.782, 0.059, 0.084, 0.063, 0.035, 0.008)
              }
            }
          } else if (river) {
            circuit(
              trim,
              [
                [0, -0.139, -0.081],
                [0, -0.308, -0.017],
                [0, -0.436, 0.11],
                [0, -1.484, 0.11],
                [0, -1.553, -0.02],
                [0, -1.552, -0.153],
              ],
              0.086,
            )
            for (let j = 0; j < 3; j++) drum(steel, 0, -0.511 - 0.382 * j, 0.11, 0.126, 0.071, 0.122, 12)
            meter(0, -0.797, 0.181, 0.131)
          } else {
            cover(steel, 0, -0.787, -0.024, 0.437, 1.114, 0.217)
            for (const t of sides) plate(alloy, 0.138 * t, -0.748, 0.098, 0.043, 1.035, 0.064)
            hatch(0, -1.107, 0.091, 0.349, 0.367)
            vents(0, -0.643, 0.091, 0.229, 0.308)
          }
        },
        PI,
      )
      if (snow) {
        local(0, 0.709, 0.663, () => reel(0, -0.31, 0, 0.322, 0.62, alloy, 6), 0, 0, PI / 2)
        tube(steel, [-0.607, 0.709, 0.663], [0.607, 0.709, 0.663], 0.082, 0.082, 12)
        for (const t of sides) {
          plate(steel, t * 0.534, 0.482, 0.656, 0.135, 0.452, 0.26, 0.036, 0.022)
          tube(trim, [t * 0.473, 0.709, 0.663], [t * 0.61, 0.709, 0.663], 0.178, 0.157, 12)
          beam(body, [t * 0.54, 0.702, 0.688], [t * 0.574, 0.462, 0.243], 0.132)
        }
        circuit(
          cable,
          [
            [0.201, 1.019, 0.653],
            [0.203, 1.019, 1.076],
            [0.196, 0.877, 1.137],
            [0.182, 0.462, 1.149],
          ],
          0.025,
        )
        drum(trim, 0.182, 0.476, 1.149, 0.056, 0.114, 0.063, 8)
        // Captive fairlead keeps the fixed line tangent to the drum.
        beam(steel, [0.536, 0.644, 0.755], [0.536, 0.986, 1.046], 0.064)
        tube(alloy, [0.544, 0.957, 1.057], [0.132, 0.957, 1.057], 0.039, 0.037, 10)
        tube(trim, [0.24, 0.957, 1.057], [0.149, 0.957, 1.057], 0.061, 0.061, 12)
      }
      if (sky)
        local(
          0,
          y,
          0.821,
          () => {
            band(trim, 1.214, 0, 0.054, 0.13, 40)
            radial(4, 1.17, 0, () => plate(steel, 0, 0, 0, 0.093, 0.151, 0.13, 0.019))
          },
          0,
          PI / 2,
        )
      break
    }
    case 'mill': {
      deck()
      if (dune || sky) {
        lathe(
          steel,
          -0.349,
          0,
          [
            [0.252, 0.681],
            [0.39, 0.747],
            [0.419, 0.642, body],
            [0.677, 0.642],
            [0.754, 0.71, shell],
            [0.953, 0.684],
          ],
          20,
        )
        local(-0.349, 0.991, 0, () => {
          band(trim, 0.636, 0, 0.103, 0.078, 24)
          radial(8, 0.697, -0.135, (i) => {
            plate(steel, 0, 0, 0, 0.232, 0.104, 0.045, 0.018)
            for (const t of sides) bolt(t * 0.071, 0, 0.023, 0.021, trim)
            plate(i % 2 ? signal : led, 0, 0, 0.026, 0.071, 0.044, 0.024)
          })
          radial(16, 0.648, -0.388, (i) => plate(i % 4 ? trim : led, 0, 0, 0, 0.069, 0.192, 0.072))

          // Counter-rotating rollers take the tangent speed of the turntable
          // at the mean contact radius (.36 against the .265 runner).
          drum(steel, 0, 0.047, 0, 0.128, 0.175, 0.124, 20)
          rotor(9, () => {
            drum(glass, 0, 0.055, 0, 0.561, 0.056, 0.549, 24)
            radial(16, 0.473, 0.081, (i) => plate(i % 4 === 0 ? signal : trim, 0, 0, 0, 0.024, 0.007, 0.095))
          })
          tube(steel, [0, 0.352, -0.442], [0, 0.352, 0.442], 0.08)
          for (const t of sides) {
            rotor(
              -t * 12,
              () => {
                tube(body, [0, 0.352, t * 0.225], [0, 0.352, t * 0.496], 0.265, 0.265, 24)
                local(
                  0,
                  0.352,
                  t * 0.504,
                  () => {
                    hinge(0, 0, 0, 0.117)
                    local(
                      0,
                      0,
                      0,
                      () => {
                        band(steel, 0.232, -0.023, 0.061, 0.066, 20)
                        radial(8, 0.176, 0, () => drum(trim, 0, 0.01, 0, 0.023, 0.052, 0.026, 6))
                        radial(3, 0.179, 0.009, () => plate(shell, 0, 0, 0, 0.046, 0.023, 0.106))
                      },
                      0,
                      PI / 2,
                    )
                  },
                  t > 0 ? 0 : PI,
                )
              },
              [0, 0.352, 0],
              [0, 0, 1],
            )
          }
          motor(0, 0.11, 0, 0.193, 0.531)
        })
        if (dune) {
          turbine(-0.342, 0.638, 0.684, 0.204)
          circuit(
            trim,
            [
              [-0.811, 0.535, 0.424],
              [-0.82, 0.516, 0.736],
              [-0.788, 0.446, 0.801],
              [-0.557, 0.405, 0.816],
              [-0.548, 0.388, 0.571],
            ],
            0.039,
          )
          motor(0.771, 0.25, -0.676, 0.246, 0.927)
          animal(0.634, 0.253, 0.439, 1.014)
          beam(steel, [-0.347, 1.6, 0], [0.764, 1.486, 0], 0.07)
          beam(trim, [0.746, 1.49, 0], [0.668, 0.795, 0.401], 0.07)
        } else {
          cylinderTower(0.632, 0.25, -0.324, 0.417, 1.724)
          roof(0.632, 2.04, -0.324, 1.069, 1.174, 0.361)
          for (let i = 0; i < 5; i++)
            gem(led, 0.46 + i * 0.113, 0.39, 0.697 + 0.045 * cos(i), 0.088, 0.132, 0.104)
          plate(trim, 0.679, 0.282, 0.699, 0.707, 0.084, 0.385, 0.094, 0.016)
        }
        for (let i = 0; i < 3; i++) cargo(-0.774 + i * 0.43, 0.25, -0.833, 0.358)
      } else {
        cabin(0, 0.25, -0.438, 1.742, 1.289, 1.037, false)
        roof(0, 1.674, -0.431, 2.055, 1.502, 0.542)
        if (river) plate(water, 0, 0.268, 0.644, 1.922, 0.04, 0.778, 0.071)

        for (const t of sides) {
          beam(trim, [0.584 * t, 0.28, 0.269], [0, 1.253, 0.269], 0.097)
          if (snow) tube(trim, [t * 0.738, 0.37, 0.109], [t * 0.738, 0.37, 1.015], 0.112)
        }
        local(
          0,
          snow ? 1.232 : 1.179,
          0.585,
          () => {
            // The shaft runs behind the wheel and the rear A-frame. The
            // stationary saw fence bridges the rim outside the tooth circle.
            drum(steel, 0, -0.254, 0, 0.141, 0.714, 0.141, 16)
            if (snow) {
              for (const t of sides) {
                band(steel, 0.797, t * 0.168, 0.078, 0.083, 32)
                for (const k of sides) {
                  beam(trim, [t * 0.749, k * 0.168, 0.176], [t * 0.981, k * 0.168, 0.176], 0.057)
                  beam(trim, [t * 0.749, k * 0.168, -0.176], [t * 0.981, k * 0.168, -0.176], 0.057)
                }
                for (const k of sides) {
                  beam(steel, [t * 0.981, -0.171, k * 0.176], [t * 0.981, 0.171, k * 0.176], 0.063)
                  beam(trim, [t * 0.981, -0.168, k * 0.176], [t * 0.711, -0.531, k * 0.218], 0.046)
                }
              }
            }
            rotor(snow ? 24 : 6, () => {
              if (!snow) for (const t of sides) band(steel, 0.797, t * 0.168, 0.078, 0.083, 32)
              radial(snow ? 24 : 14, 0.814, 0, (i) => {
                plate(
                  i % 2 ? body : shell,
                  0,
                  0,
                  0,
                  snow ? 0.054 : 0.141,
                  snow ? 0.171 : 0.415,
                  snow ? 0.061 : 0.146,
                  0.019,
                )
                if (i % 2 === 0) plate(trim, 0, 0, -0.371, 0.064, 0.074, 0.777)
              })
              drum(steel, 0, 0.025, 0, 0.191, 0.418, 0.191, 16)
              drum(signal, 0, 0.254, 0, 0.26, 0.093, 0.198, 16)
              drum(trim, 0, 0.323, 0, 0.112, 0.062, 0.117, 8)
              band(enamel, 0.232, 0.291, 0.039, 0.046, 20)
              radial(8, 0.154, 0.289, () => drum(steel, 0, 0, 0, 0.024, 0.048, 0.023, 6))
              if (snow) {
                // Carbide teeth project past the guard, all facing the cut.
                radial(24, 0.781, 0, () => {
                  const tooth = [
                    [-0.076, -0.039, 0],
                    [0.087, -0.039, 0.144],
                    [0.089, -0.039, 0],
                  ]
                  stitch(
                    alloy,
                    tooth,
                    tooth.map(([x, , z]) => [x, 0.039, z]),
                    true,
                    true,
                  )
                  drum(gap, 0, 0.039, -0.08, 0.037, 0.036, 0.038, 10)
                })
                band(steel, 0.56, 0.035, 0.018, 0.021, 32)
                band(trim, 0.435, 0.036, 0.027, 0.019, 32)
              } else {
                radial(14, 0.794, 0.219, () => drum(trim, 0, 0, 0, 0.031, 0.065, 0.031, 6))
              }
              if (snow) drum(alloy, 0, 0, 0, 0.81, 0.051, 0.811, 32)
            })
          },
          0,
          PI / 2,
        )
      }
      break
    }
    case 'kiln': {
      disk()
      lathe(
        steel,
        0,
        0,
        [
          [0.25, 0.782],
          [0.34, 0.872],
          [0.514, 0.793],
          [0.6, 0.813, shell],
          [1.412, 0.886, trim],
          [1.456, 0.931],
          [1.527, 0.931],
        ],
        24,
      )
      radial(12, 0.792, 0, (i) => {
        plate(i % 3 ? trim : signal, 0, 0.518, 0.022, 0.195, 0.255, 0.096, 0.036)
        beam(steel, [0, 0.574, 0.018], [0, 1.481, 0.099], 0.081, 0.09)
      })
      cover(steel, 0, 0.834, 0.842, 0.814, 0.858, 0.248, 0.091)
      meter(0, 1.437, 0.954, 0.126)
      stripes(0, 1.19, 0.972, 0.438, 0.066, 6, signal)
      for (const s of sides) {
        for (const t of sides) bolt(s * 0.337, 0.833 + t * 0.314, 0.971, 0.027, trim)
        plate(steel, s * 0.337, 0.83, 0.968, 0.093, 0.315, 0.092, 0.016)
        drum(alloy, s * 0.344, 0.852, 1.017, 0.032, 0.27, 0.031, 8)
      }
      radial(12, 0.922, 1.479, (i) => {
        if (i !== 0) {
          cover(steel, 0, 0, 0, 0.158, 0.122, 0.053)
          bolt(0, 0, 0.024, 0.029, champagne)
        }
        if (i % 3) vents(0, -0.523, -0.044, 0.192, 0.249, 6)
      })
      plate(gap, 0, 0.824, 0.965, 0.661, 0.635, 0.083, 0.025)
      if (sky) {
        local(
          0,
          0.818,
          1.023,
          () => {
            drum(copper, 0, 0, 0, 0.29, 0.057, 0.284, 16)
            drum(warm, 0, 0.027, 0, 0.196, 0.025, 0.194, 16)
            band(trim, 0.226, 0.045, 0.033, 0.064, 16)
            radial(8, 0.138, 0.063, () => plate(steel, 0, 0, 0, 0.052, 0.054, 0.146))
            drum(trim, 0, 0.064, 0, 0.083, 0.107, 0.069, 8)
          },
          0,
          PI / 2,
        )
      } else if (snow) {
        // Restrict oxygen at the firebox. A narrow pyrometer aperture
        // remains open above the ash drawer.
        cover(enamel, 0, 0.931, 1.032, 0.541, 0.326, 0.129, 0.084)
        ledStrip(0, 0.94, 1.098, 0.346, redHeat, 0.069)
        for (const t of sides) bolt(0.229 * t, 0.909, 1.095, 0.028)
        cover(steel, 0, 0.634, 1.018, 0.533, 0.192, 0.107, 0.034)
        plate(trim, 0, 0.642, 1.092, 0.28, 0.05, 0.083, 0.014)
      } else {
        plate(warm, 0, 0.797, 1.014, 0.529, 0.451, 0.029)
        for (let i = -2; i <= 2; i++) {
          if (dune) plate(copper, 0, 0.803 + i * 0.091, 1.046, 0.597, 0.04, 0.046)
          else plate(steel, i * 0.11, 0.796, 1.044, 0.032, 0.526, 0.039)
        }
      }
      if (river) celadonKiln()
      else if (dune) glassKiln()
      else if (snow) charcoalKiln()
      else elixirKiln()
      // Forced-air inlet or coolant regulator at the cold side of the kiln.
      local(
        0,
        1.012,
        -0.889,
        () => {
          cover(steel, 0, 0, 0, 0.603, 0.711, 0.187, 0.092)
          if (snow || dune) turbine(0, 0.047, 0.105, 0.217)
          else {
            hatch(0, 0.039, 0.106, 0.457, 0.487, body)
            meter(-0.044, 0.104, 0.137, 0.118)
          }
          stripes(0, -0.259, 0.099, 0.377, 0.057, 5)
          for (const t of sides) {
            circuit(
              sky ? trim : alloy,
              [
                [t * 0.207, 0.244, 0.038],
                [t * 0.356, 0.317, 0.058],
                [t * 0.489, 0.423, 0.049],
                [t * 0.498, 0.699, -0.132],
                [t * 0.446, 0.727, -0.393],
              ],
              0.038,
            )
          }
        },
        PI,
      )
      break
    }
    case 'forge': {
      deck()
      for (const t of sides) {
        turbine(t * 0.826, 1.872, 0, 0.216, (t * PI) / 2)
        circuit(
          alloy,
          [
            [t * 0.423, 2.101, 0.084],
            [t * 0.428, 2.352, 0.065],
            [t * 0.426, 2.353, -0.519],
            [t * 0.527, 1.585, -0.511],
          ],
          0.031,
        )
        plate(signal, t * 0.37, 0.53, 0.85, 0.046, 0.271, 0.057)
      }
      meter(-0.477, 1.962, 0.355, 0.144)
      // Telescopic punch, quick-change die and twin insulated umbilicals.
      for (let i = 0; i < 4; i++) drum(i % 2 ? steel : trim, 0, 1.462 + 0.079 * i, 0, 0.193, 0.042, 0.193, 16)
      for (const s of sides) {
        circuit(
          cable,
          [
            [0.483 * s, 1.751, 0],
            [0.502 * s, 1.537, 0.113],
            [0.409 * s, 1.302, 0.146],
            [0.224 * s, 1.27, 0.132],
          ],
          0.034,
        )
        drum(signal, 0.483 * s, 1.726, 0, 0.052, 0.091, 0.052, 10)
        plate(steel, 0.324 * s, 0.926, 0.218, 0.132, 0.041, 0.917, 0.018)
        for (const t of sides) drum(trim, 0.324 * s, 0.961, 0.214 + t * 0.345, 0.035, 0.045, 0.035, 6)
        bolt(0.678 * s, 1.973, 0.341, 0.025)
      }
      stripes(0, 0.861, 0.961, 0.714, 0.069, 8, signal)
      stripes(0, 1.209, 0.264, 0.385, 0.031, 6, body)
      loom(0.678, 0.732, 0.293, -0.096, 0.504)
      monitor(-0.107, 2.009, 0.361, 0.313, 0.154)
      plate(trim, -0.125, 1.863, 0.354, 0.251, 0.018, 0.024)
      for (const t of sides) {
        brace(body, t * 0.769, 0.25, 0.077, 0.298, 1.617, 0.422, -0.151 * t)
        circuit(
          trim,
          [
            [0.749 * t, 0.458, 0.292],
            [0.602 * t, 1.81, 0.292],
            [0.419 * t, 2.132, 0.091],
            [t * 0.037, 2.132, 0.091],
          ],
          0.051,
        )
        hinge(0.687 * t, 1.314, 0.268, 0.132)
      }
      plate(steel, 0, 1.95, 0, 1.628, 0.404, 0.684, 0.123, 0.042)
      vents(0.419, 1.956, 0.351, 0.47, 0.207)
      pressDrive()
      drum(alloy, 0, 1.512, 0, 0.17, 0.662, 0.183)
      plate(shell, 0, 1.282, 0, 0.611, 0.307, 0.519, 0.072, 0.029)
      ledStrip(0, 1.299, 0.271, 0.401, warm)
      plate(steel, 0, 0.519, 0.314, 0.864, 0.549, 1.104, 0.111, 0.047)
      plate(trim, 0, 0.849, 0.314, 1.067, 0.142, 1.278, 0.059, 0.028)
      plate(steel, 0, 0.929, 0.31, 0.46, 0.044, 0.994, 0.032)
      for (const t of sides) plate(warm, 0.209 * t, 0.951, 0.31, 0.017, 0.013, 0.869)
      for (let i = 0; i < 5; i++) plate(steel, 0, 0.374 + i * 0.08, 0.873, 0.602, 0.033, 0.044)
      // The common pressure accumulator sits between the service bays.
      local(
        0,
        0.251,
        -0.754,
        () => {
          plate(steel, 0, 0.264, 0, 0.519, 0.563, 0.326, 0.054, 0.028)
          vents(0, 0.326, 0.173, 0.371, 0.27, 5)
          plate(shell, 0, 0.064, 0.157, 0.322, 0.052, 0.052, 0.012)
          lathe(
            body,
            0,
            0,
            [
              [0.433, 0.194],
              [0.604, 0.258, trim],
              [0.671, 0.252],
              [0.731, 0.19],
              [1.323, 0.19, steel],
              [1.386, 0.225],
              [1.442, 0.124],
            ],
            12,
          )
          for (const t of sides) {
            circuit(
              t === 1 ? trim : alloy,
              [
                [0, 1.364, 0.013],
                [t * 0.353, 1.366, 0.019],
                [t * 0.463, 1.192, 0.047],
                [t * 0.563, 1.061, -0.061],
                [t * 0.608, 0.965, -0.169],
              ],
              0.05,
            )
            const dy = t === 1 ? 0.304 : 0.123
            circuit(
              cable,
              [
                [t * 0.091, 1.413, 0],
                [t * 0.138, 1.471 + dy, 0.016],
                [t * 0.233, 1.526 + dy, -0.072],
                [t * 0.331, 1.613 + dy, -0.458],
              ],
              0.032,
            )
          }
          meter(0, 1.163, 0.178, 0.124)
          for (let i = 0; i < 4; i++) band(steel, 0.186, 0.768 + i * 0.056, 0.044, 0.026, 12)
        },
        PI,
      )
      for (const t of sides) plate(steel, t * 0.671, 0.33, -0.65, 0.746, 0.176, 0.784, 0.086, 0.016)
      if (river) nailWorks()
      else if (dune) coppersmith()
      else if (snow) pickWorks()
      else bladeWorks()
      break
    }
    case 'yard': {
      deck()
      for (const t of sides) {
        craneLeg(0.889 * t, 0.25, -0.432, 1.705, 0.223)
        beam(steel, [0.887 * t, 0.258, 0.632], [0.88 * t, 1.669, -0.439], 0.1)
        hinge(0.889 * t, 1.563, -0.299)
      }
      roof(0, 2.031, -0.451, 2.238, 1.234, 0.371)
      if (snow) {
        plate(water, 0, 0.322, 0.214, 1.487, 0.129, 1.542, 0.106)
        local(
          0,
          0.711,
          0.126,
          () => {
            for (const t of sides) plate(shell, t * 0.724, 0, 0, 0.147, 0.212, 1.691, 0.062, 0.016)
            for (let i = 0; i < 12; i++)
              tube(alloy, [-0.684, 0, i * 0.131 - 0.751], [0.684, 0, i * 0.131 - 0.751], 0.059)
            for (let i = 0; i < 11; i++)
              gem(
                i % 2 ? color('stone', 0xa0846c) : color('stone', 0x5e6b80),
                0.47 * cos(i * 1.713),
                0.117,
                0.593 * sin(i * 4),
                0.148,
                0.113,
                0.128,
              )
          },
          0,
          0.395,
        )
        motor(-0.836, 0.25, 0.769, 0.242, 1.086)
        motor(0.844, 0.257, 0.75, 0.232, 0.641)
        // Flow and pressure readings at the wash manifold.
        meter(-0.836, 1.006, 0.954, 0.114)
        cover(enamel, 0.878, 1.264, 0.349, 0.344, 0.212, 0.122, 0.021)
        monitor(0.878, 1.264, 0.424, 0.291, 0.157)
        circuit(
          steel,
          [
            [0.844, 0.842, 0.692],
            [0.868, 1.104, 0.509],
            [0.868, 1.236, 0.352],
          ],
          0.036,
        )
        for (const t of sides) {
          circuit(
            trim,
            [
              [t * 0.909, 0.776, 0.742],
              [t * 0.909, 1.327, 0.089],
              [t * 0.913, 1.653, 0.018],
              [t * 0.909, 1.646, -0.379],
            ],
            0.046,
          )
          turbine(0.874 * t, 0.457, 1.012, 0.154, 0, 0.148)
        }
        // Feed drive and the return line from the washing trough.
        tube(steel, [-0.981, 1.027, -0.574], [0.981, 1.027, -0.574], 0.055, 0.061, 10)
        tube(steel, [-0.851, 1.027, -0.516], [-0.851, 1.027, -0.764], 0.097, 0.137, 12)
        local(-0.851, 1.027, -0.766, () => gearbox(0, 0, 0, 0.199, -18), PI)
        plate(steel, 0.033, 0.544, -0.741, 1.48, 0.467, 0.219, 0.072, 0.031)
        for (const t of sides) plate(body, t * 0.578, 0.329, -0.736, 0.18, 0.197, 0.272, 0.041, 0.019)
        local(
          0,
          0.571,
          -0.854,
          () => {
            vents(0.207, 0, 0.009, 0.716, 0.234)
            hatch(-0.401, 0, 0, 0.367, 0.282, shell)
            circuit(
              trim,
              [
                [-0.613, -0.074, -0.051],
                [-0.708, 0.128, 0.095],
                [-0.831, 0.314, 0.084],
                [-0.847, 0.397, -0.177],
              ],
              0.043,
            )
          },
          PI,
        )
        tube(alloy, [-0.856, 1.576, -0.224], [0.856, 1.576, -0.224], 0.062)
        rockSeparator()
      } else {
        for (const t of sides) {
          local(
            0,
            1.177 + t * 0.449,
            -0.479,
            () => reel(0, -0.657, 0, 0.185, 1.314, color('fabric', dune ? 0xc3713f : 0xebe4ca), -12),
            0,
            0,
            PI / 2,
          )
          drum(steel, 0.888 * t, 0.326, 0.824, 0.209, 0.163, 0.192, 12)
          drum(trim, 0.888 * t, 0.412, 0.824, 0.044, 0.092, 0.043, 10)
          reel(
            0.888 * t,
            0.479,
            0.824,
            0.181,
            0.749,
            color('fabric', t === 1 ? (river ? 0xe7c789 : accent) : hull),
            t * 9,
            spindle,
          )
          tube(alloy, [-1.105, 1.177 + t * 0.449, -0.479], [1.052, 1.177 + t * 0.449, -0.479], 0.044, 0.044, 10)
          tube(trim, [-0.89, 1.177 + t * 0.274, -0.214], [0.89, 1.177 + t * 0.274, -0.214], 0.027, 0.027, 10)
          for (const s of sides)
            beam(steel, [s * 0.886, 1.177 + t * 0.274, -0.184], [s * 0.886, 1.177 + t * 0.274, -0.393], 0.048)
          // A guide arm carries the thread or the ink supply back to the head.
          circuit(
            sky ? copper : river ? body : t === 1 ? signal : body,
            [
              [0.888 * t, 1.239, 0.824],
              [0.888 * t, 1.438, 0.824],
              [0.798 * t, 1.478, 0.501],
              [0.609 * t, 1.451, -0.214],
            ],
            sky ? 0.027 : 0.012,
          )
          drum(steel, 0.888 * t, 1.323, 0.824, 0.031, 0.151, 0.027, 8)
          gem(trim, 0.888 * t, 1.43, 0.824, 0.044)
        }
        // Exposed timing belt and pulleys on the non-operator's side.
        local(
          -1.111,
          1.177,
          -0.479,
          () => {
            for (const t of sides) {
              rotor(
                -12,
                () => {
                  tube(trim, [0, t * 0.449, -0.027], [0, t * 0.449, 0.043], 0.133, 0.132, 24)
                  hinge(0, t * 0.449, 0.052, 0.119, body)
                  bolt(0, t * 0.449 + 0.066, 0.093, 0.016, signal)
                },
                [0, t * 0.449, 0],
                [0, 0, 1],
              )
              plate(gap, 0.151 * t, 0, 0, 0.028, 0.912, 0.061)
              tube(steel, [0.124 * t, 0, -0.167], [0.124 * t, 0, 0.026], 0.03, 0.03, 8)
              plate(steel, 0.067 * t, 0, -0.151, 0.185, 0.093, 0.072, 0.016)
              bolt(0.124 * t, 0, 0.027, 0.019, trim)
              local(
                0,
                t * 0.449,
                0,
                () => band(gap, 0.151, 0, 0.028, 0.061, 12, t === 1 ? 0 : PI, PI),
                0,
                -PI / 2,
              )
            }
          },
          -PI / 2,
        )
        local(
          0,
          1.157,
          -0.611,
          () => {
            plate(steel, 0, 0, 0, 1.763, 0.184, 0.194, 0.021, 0.012)
            cover(enamel, 0.387, 0, 0.088, 0.557, 0.321, 0.101)
            monitor(0.383, 0.021, 0.135, 0.402, 0.187)
            hinge(-0.464, 0, 0.103, 0.108)
            tube(alloy, [-0.464, 0, 0.142], [-0.263, -0.142, 0.152], 0.03, 0.035, 8)
            tube(trim, [-0.263, -0.142, 0.132], [-0.263, -0.142, 0.316], 0.049, 0.042, 10)
            for (let i = -3; i <= 3; i++) plate(trim, 0.044 * i, 0, 0.103, 0.023, 0.168, 0.063)
          },
          PI,
        )
        if (river) reelingBath()
        else {
          if (sky) inkService()
          else rugService()
          benchSupports()
          local(
            0,
            0.632,
            0.356,
            () => {
              plate(sky ? enamel : steel, 0, 0, 0, 0.954, 0.025, 1.319)
              for (const t of sides) {
                plate(steel, t * 0.519, -0.032, 0, 0.091, 0.087, 1.369, 0.018)
                tube(trim, [-0.592, -0.049, t * 0.605], [0.592, -0.049, t * 0.605], 0.057, 0.057, 12)
                beam(steel, [t * 0.523, -0.056, 0.556], [t * 0.732, -0.133, 0.452], 0.065)
              }
              if (sky) charmPlaten()
              else tuftingFrame()
            },
            0,
            0.387,
          )
        }
      }
      break
    }
    case 'store': {
      deck()
      if (sky) {
        cylinderTower(0, 0.259, -0.152, 0.927, 1.539)
        roof(0, 1.851, -0.15, 1.984, 1.836, 0.439)
        local(
          0,
          0.938,
          0.657,
          () => {
            drum(steel, 0, 0, 0, 0.565, 0.266, 0.559, 24)
            drum(body, 0, 0.166, 0, 0.498, 0.107, 0.446, 24)
            band(trim, 0.361, 0.222, 0.049, 0.074, 24)
            radial(8, 0.423, 0.199, () => plate(shell, 0, 0, 0, 0.106, 0.125, 0.203, 0.021, 0.019))
            drum(trim, 0, 0.231, 0, 0.187, 0.092, 0.158, 8)
            radial(12, 0.266, 0.231, (i) => {
              drum(steel, 0, 0, 0, 0.022, 0.033, 0.024, 6)
              plate(i % 3 ? trim : led, 0, 0.021, 0.039, 0.028, 0.023, 0.036)
            })
            band(enamel, 0.207, 0.227, 0.023, 0.033, 24)
            gem(led, 0, 0.291, 0, 0.112)
          },
          0,
          PI / 2,
        )
        jadeVault()
      } else if (dune) desertGranary()
      else if (river) riverGranary()
      else iceStore()
      break
    }
    case 'tower': {
      if (snow) {
        deck()
        for (const t of sides) {
          truss(0, 0.28, 0.483 * t, 1.196, 2.991, 6)
          for (const s of sides) {
            beam(shell, [s * 0.831, 0.254, t * 0.757], [s * 0.492, 3.251, t * 0.422], 0.128)
            plate(trim, s * 0.686, 1.676, t * 0.588, 0.197, 0.151, 0.183, 0.037)
          }
        }
        plate(steel, 0, 3.281, 0, 1.643, 0.218, 1.437, 0.16, 0.033)
        roof(0, 3.471, 0, 1.811, 1.612, 0.516)

        // Independent head sheave on a stationary pillow block. The cable
        // follows the outer groove, and the suspended basket remains level.
        plate(steel, 0, 2.618, 0.461, 1.286, 0.157, 0.154, 0.026, 0.011)
        tube(trim, [0, 2.618, 0.431], [0, 2.618, 0.733], 0.085, 0.082, 12)
        local(
          0,
          2.618,
          0.743,
          () => {
            rotor(9, () => {
              band(shell, 0.418, 0, 0.078, 0.137, 36)
              band(trim, 0.374, 0.051, 0.037, 0.079, 36)
              radial(8, 0.221, 0, () => plate(steel, 0, 0, 0, 0.044, 0.063, 0.351))
              radial(4, 0.413, 0.072, () => plate(signal, 0, 0, 0, 0.09, 0.03, 0.047))
              drum(signal, 0, 0, 0, 0.122, 0.209, 0.125, 10)
            })
            band(cable, 0.478, 0, 0.033, 0.038, 32, PI / 2, PI)
          },
          0,
          PI / 2,
        )
        for (const s of sides) {
          tube(alloy, [s * 0.478, 2.618, 0.743], [s * 0.478, 1.601, 0.743], 0.017)
          beam(steel, [s * 0.478, 1.684, 0.743], [s * 0.429, 1.308, 0.566], 0.065)
        }
        plate(shell, 0, 1.115, 0.502, 0.957, 0.615, 0.705, 0.083, 0.037)
        plate(steel, 0, 1.4, 0.502, 1.028, 0.096, 0.778, 0.054)
        stripes(0, 1.399, 0.896, 0.716, 0.062, 9, signal)
        for (const t of sides) {
          local(0.478 * t, 1.085, 0.501, () => hatch(0, 0, 0, 0.513, 0.327, body), (t * PI) / 2)
          tube(trim, [0.435 * t, 1.494, 0.223], [0.435 * t, 1.494, 0.879], 0.022)
          for (const q of sides)
            tube(steel, [0.435 * t, 1.34, 0.529 + q * 0.296], [0.435 * t, 1.504, 0.529 + q * 0.296], 0.018)
        }
        for (let i = -2; i <= 2; i++) plate(trim, 0.165 * i, 1.112, 0.856, 0.05, 0.44, 0.063)
        motor(0.75, 0.25, -0.024, 0.311, 1.017)
        ladder(-0.626, 0.336, 0.515, 2.843)
        for (const s of sides) turbine(0.676 * s, 3.23, 0.854, 0.177, 0, 0.186)
        plate(gap, 0, 0.264, 0.163, 0.959, 0.045, 1.423, 0.093)
        for (let j = -3; j <= 3; j++) plate(trim, 0, 0.294, 0.163 + j * 0.184, 0.822, 0.023, 0.035)
      } else if (dune) {
        disk()
        cylinderTower(0, 0.25, 0, 0.702, 2.083)
        portal(0, 0.257, 0.61, 0.501, 0.952)
        drum(steel, 0, 2.368, 0, 0.744, 0.19, 1.082, 12)
        drum(trim, 0, 2.489, 0, 1.087, 0.087, 1.093, 12)
        radial(8, 0.797, 2.514, (i) => {
          craneLeg(0, 0, 0, 0.816, 0.108)
          if (i % 2 === 0) bell(0.32, 0.799, 0, 0.862)
        })
        roof(0, 3.361, 0, 1.934, 1.93, 0.629)
      } else {
        disk()
        const count = sky ? 3 : 4
        for (let i = 0; i < count; i++) {
          const y = 0.25 + i * (sky ? 1.183 : 0.916),
            r = 0.764 - i * 0.092
          const h = sky ? 0.72 : 0.583
          // Each setback has a transfer tray, with its supports landing on
          // the sloping roof below rather than on the narrow decorative ridge.
          if (i) {
            plate(steel, 0, y - 0.084, 0, r * 1.876, 0.14, r * 1.737, 0.114, 0.017)
            plate(trim, 0, y - 0.018, 0, r * 1.891, 0.043, r * 1.788, 0.134)
            if (sky) {
              pairs(r * 0.737, r * 0.682, (x, z) => {
                plate(enamel, x, y - 0.189, z, 0.131, 0.232, 0.138, 0.026)
                plate(trim, x, y - 0.151, z, 0.162, 0.039, 0.157, 0.022)
              })
            }
          }
          if (sky) {
            pairs(r * 0.737, r * 0.682, (x, z) => craneLeg(x, y, z, h, 0.108))
            bell(0, y + h, 0, 1.142)
          } else {
            plate(body, 0, y + h / 2, 0, r * 1.68, h, r * 1.498, 0.125, 0.021)
            for (const t of sides)
              local(
                0,
                y + h * 0.52,
                t * r * 0.749,
                () => ribbon(0, 0, 0, r * 1.192, h * 0.478, 4),
                t === 1 ? 0 : PI,
              )
            for (const t of sides) plate(shell, r * 0.822 * t, y + h / 2, 0, 0.115, h * 0.89, 0.275)
          }
          roof(0, y + h + 0.056, 0, 2.219 - i * 0.291, 1.897 - i * 0.19, 0.291)
        }
        if (river) {
          // Clear both eaves and tie the gauge pile back to the quay.
          local(0.683, 0, 1.11, () => {
            beam(steel, [-0.181, 0.116, -0.269], [0, 0.116, 0], 0.148, 0.119)
            drum(shell, 0, 0.134, 0, 0.133, 0.268, 0.136, 10)
            plate(trim, 0, 0.234, 0, 0.196, 0.061, 0.211, 0.046)
            plate(steel, 0, 1.077, 0, 0.174, 1.675, 0.121, 0.031)
            monitor(0, 1.929, -0.006, 0.258, 0.159)
            for (let j = 0; j < 13; j++)
              plate(j % 4 ? body : signal, 0, 0.348 + j * 0.121, 0.071, j % 4 ? 0.067 : 0.138, 0.037, 0.031)
          })
        }
        antenna(0, sky ? 3.766 : 3.973, 0, sky ? 0.567 : 0.396)
      }
      break
    }
    case 'gate': {
      for (const t of sides) {
        const x = 0.871 * t
        plate(steel, x, 0.132, 0, 0.72, 0.264, 1.381, 0.102, 0.022)
        stripes(x, 0.14, 0.695, 0.425, 0.069, 5 + variant, signal)
        for (const s of sides) {
          local(
            x + 0.346 * s,
            0.125,
            0,
            () => {
              cover(steel, 0, 0, 0.008, 0.976, 0.169, 0.054)
              for (let j = -3; j <= 3; j++) bolt(j * 0.125, 0, 0.037, 0.027, trim)
            },
            (s * PI) / 2,
          )
        }
        local(
          x - 0.281 * t,
          1.029,
          0,
          () => {
            hatch(0, 0.047, 0.007, 0.553, 0.911, shell)
            monitor(0, 0.31, 0.042, 0.385, 0.188)
            loom(0.28, -0.241, 0.026, -0.144, 0.571)
            stripes(0, -0.323, 0.051, 0.418, 0.072)
          },
          (-t * PI) / 2,
        )
        brace(body, x, 0.24, 0, 0.671, 1.657, 1.224, 0.048 * t, 0, 0.743)
        plate(shell, x + 0.023 * t, 1.011, 0.488, 0.342, 1.411, 0.247, 0.067, 0.027)
        vents(x + 0.023 * t, 0.659, 0.627, 0.211, 0.421, 6)
        ledStrip(x + 0.022 * t, 1.311, 0.622, 0.125, led, 0.453)
        for (const k of sides)
          beam(trim, [x + 0.248 * k, 0.28, 0.579], [x + 0.044 * t + 0.17 * k, 1.91, 0.461], 0.049)
        plate(steel, x, 1.921, 0, 0.693, 0.213, 1.183, 0.083, 0.026)
        local(
          x + 0.247 * t,
          0,
          0,
          () => {
            plate(steel, 0, 1.13, 0, 0.819, 1.447, 0.117, 0.061, 0.027)
            plate(shell, 0, 1.572, 0.056, 0.723, 0.431, 0.086, 0.029, 0.015)
            vents(0, 1.569, 0.108, 0.593, 0.282)
            turbine(0, 0.879, 0.057, 0.263)
            for (const k of sides) plate(trim, k * 0.327, 0.851, 0.068, 0.032, 0.618, 0.042)
          },
          (t * PI) / 2,
        )
        utilityBox(x, 0.272, 0.626, 0.437, 0.354)
        hinge(x, 1.919, 0.602, 0.147)
        for (const j of sides) plate(alloy, x + 0.238 * j, 1.918, 0.599, 0.057, 0.119, 0.034)
        for (const k of sides)
          circuit(
            trim,
            [
              [x + 0.232 * k, 0.631, -0.474],
              [x + 0.232 * k, 0.672, -0.722],
              [x + 0.223 * k, 1.583, -0.718],
              [x + 0.221 * k, 1.641, -0.437],
            ],
            0.032,
          )
        if (dune || sky) {
          const h = sky ? 1.703 : 1.082
          brace(shell, x, 2.019, 0, 0.583, h, 0.992, t * 0.121, 0, 0.534)
          beam(trim, [x, 2.081, 0.476], [x + t * 0.125, 2.048 + h, 0.253], 0.079)
          if (dune) {
            drum(body, x + 0.122 * t, 3.191, 0, 0.294, 0.194, 0.198, 12)
            antenna(x + 0.123 * t, 3.255, 0, 0.53)
          } else gem(led, x + t * 0.125, 3.852, 0, 0.109, 0.241, 0.102)
        }
      }
      plate(steel, 0, 2.062, 0, 2.296, 0.302, 1.104, 0.112, 0.037)
      for (const t of sides) beam(trim, [t * 0.539, 1.511, 0], [t * 0.187, 1.991, 0], 0.158, 0.893)
      if (sky) {
        local(0, 1.423, 0, () => band(trim, 0.841, 0, 0.077, 0.135, 32, -1.62, 3.24), 0, -PI / 2)
        roof(0, 2.433, 0, 2.381, 1.534, 0.387)
        drum(steel, 0, 2.893, 0, 0.177, 0.162, 0.127, 10)

        drum(trim, 0, 2.99, 0, 0.093, 0.121, 0.072, 10)
        armillary(0, 3.417, 0, 0.337)
      } else {
        cabin(0, 2.154, 0, dune ? 1.14 : 1.931, 0.577, 0.905, false)
        roof(0, 2.851, 0, dune ? 1.36 : 2.43, 1.524, 0.457)
      }
      cover(shell, 0, 1.998, 0.596, 1.087, 0.314, 0.149, 0.051)
      cover(gap, 0, 2.013, 0.674, 0.851, 0.219, 0.023, 0.033)
      pairs(0.477, 0.082, (u, v) => bolt(u, 2 + v, 0.672, 0.023, trim))
      for (const t of sides)
        local(
          0.883 * t,
          0.327,
          -0.594,
          () => {
            cover(steel, 0, 0.704, 0, 0.341, 1.289, 0.161)
            hatch(0, 0.438, 0.084, 0.306, 0.622, shell)
            stripes(0, 0.251, 0.137, 0.206, 0.061, 3)
            cover(body, 0, 0.998, 0.091, 0.302, 0.327, 0.112)
            monitor(0, 1.033, 0.157, 0.247, 0.157)
            ledStrip(0, 0.896, 0.151, 0.137, t === 1 ? led : warm, 0.037)
            loom(t * 0.151, 0.373, 0.041, -0.051 * t, 0.546)
          },
          PI,
        )
      for (let i = -2; i <= 2; i++) plate(i % 2 ? trim : led, 0.161 * i, 2.013, 0.693, 0.075, 0.164, 0.048)
      if (river) plate(water, 0, 0.042, 0, 1.078, 0.084, 2.39, 0.054)
      if (snow) {
        for (const t of sides) {
          plate(ice, 0.872 * t, 0.053, 0.733, 0.778, 0.106, 0.638, 0.106, 0.025)
          hinge(0.893 * t, 1.622, 0.635, 0.132)
          tube(steel, [0.933 * t, 2.176, -0.536], [0.933 * t, 3.228, -0.536], 0.036)
          drum(signal, 0.933 * t, 3.185, -0.536, 0.081, 0.273, 0.08, 10)
          drum(led, 0.933 * t, 3.353, -0.536, 0.071, 0.087, 0.071, 10)
        }
      }
      break
    }
    case 'dock': {
      if (snow) {
        deck()
        for (const t of sides) {
          truss(t * 0.749, 0.25, -0.074, 0.319, 2.593, 5)
          beam(shell, [t * 0.892, 0.325, -0.774], [t * 0.846, 2.846, -0.032], 0.133)
          plate(steel, t * 0.36, 2.718, 0, 0.127, 0.181, 2.491)
          tube(alloy, [t * 0.346, 2.586, -1.261], [t * 0.346, 2.586, 1.261], 0.022)
        }
        plate(body, 0, 2.872, 0, 1.928, 0.185, 0.84, 0.088, 0.043)
        ladder(-0.802, 0.321, 0.017, 2.401)
        motor(0.834, 0.251, 0.586, 0.216, 0.552)
        for (const t of sides) {
          hinge(t * 0.761, 2.863, 0.439, 0.145)
          turbine(t * 0.786, 1.769, 0.126, 0.156, 0, 0.132)
          plate(steel, t * 0.269, 0.316, 0, 0.077, 0.135, 2.013)
        }
        utilityBox(0.873, 0.279, -0.535, 0.343, 0.754)
        roof(0, 3.042, 0, 2.059, 1.336, 0.434)
        // Carriage wheels clamp around each track, with a second pair on
        // the departure side and independent pivots at the suspension bar.
        for (const t of sides) {
          for (const z of [-0.189, 0.503]) {
            local(
              t * 0.346,
              2.601,
              z,
              () => {
                hinge(0, 0, 0.019, 0.108)
                plate(shell, 0, 0.069, -0.047, 0.211, 0.108, 0.123, 0.018)
              },
              (t * PI) / 2,
            )
          }
          beam(steel, [t * 0.346, 2.582, -0.193], [t * 0.346, 2.582, 0.511], 0.057)
          beam(trim, [t * 0.34, 2.563, -0.167], [t * 0.176, 2.082, 0.046], 0.066)
          plate(steel, t * 0.183, 2.104, 0.158, 0.145, 0.117, 0.336, 0.036, 0.016)
          hinge(0.34 * t, 2.602, 0.436, 0.131)
          beam(trim, [t * 0.345, 2.571, 0.273], [t * 0.186, 2.115, 0.249], 0.057)
        }
        local(0, 0.881, 0.213, () => {
          plate(shell, 0, 0.643, 0, 1.164, 1.204, 1.112, 0.183, 0.086)
          plate(pane, 0, 0.782, 0, 1.172, 0.568, 1.128, 0.19, 0.03)
          plate(steel, 0, 1.123, 0, 1.18, 0.121, 1.143, 0.189)
          plate(trim, 0, 0.448, 0, 1.181, 0.069, 1.143, 0.187)
          for (let i = -1; i <= 1; i++) plate(steel, 0.365 * i, 0.766, 0.566, 0.043, 0.582, 0.046)
          ledStrip(0, 0.272, 0.56, 0.595)
          for (const t of sides) {
            local(
              t * 0.585,
              0.572,
              0,
              () => {
                cover(steel, 0, 0, 0, 0.667, 0.891, 0.041)
                cover(pane, 0, 0.187, 0.029, 0.562, 0.427, 0.04)
                cover(shell, 0, -0.216, 0.029, 0.581, 0.337, 0.044)
                plate(alloy, 0, 0, 0.052, 0.026, 0.832, 0.031)
                for (const j of sides) bolt(j * 0.24, -0.305, 0.054, 0.018)
              },
              (t * PI) / 2,
            )
            meter(t * 0.377, 0.307, 0.557, 0.066)
          }
          stripes(0, 0.129, 0.557, 0.495, 0.04, 7, trim)
          local(
            0,
            0,
            -0.566,
            () => {
              for (const t of sides) {
                plate(steel, t * 0.212, 0.782, 0.002, 0.042, 0.574, 0.047)
                ledStrip(t * 0.317, 0.272, 0.002, 0.087, warm, 0.077)
              }
              hatch(0, 0.277, -0.005, 0.364, 0.231, shell)
            },
            PI,
          )
        })
      } else {
        if (river || dune) plate(water, 0, 0.051, 0, 2.482, 0.102, 2.253, 0.186)
        else disk()
        const y = sky ? 0.249 : 0.102
        const lift = sky ? 0.474 : river ? 0.161 : 0
        const hook = y + lift
        if (sky) {
          // Stations hover on the outrigger beams, clear of the flight corridor.
          for (const t of sides)
            for (const z of [-0.918, 0.922]) {
              beam(steel, [t * 0.443, 0.165, z * 0.791], [t * 0.941, 0.248, z], 0.146, 0.109)
              tube(trim, [t * 0.593, 0.216, z * 0.827], [t * 0.852, 0.219, z], 0.035)
            }
        }
        for (const x of [-0.858, 0.858]) {
          for (const z of [-0.918, -0.031, 0.922]) drum(steel, x, y + 0.168, z, 0.123, 0.337, 0.116, 10)
          plate(steel, x, y + 0.353, 0, 0.398, 0.138, 2.282, 0.093, 0.023)
          for (let i = -5; i <= 5; i++)
            plate(i % 4 ? body : signal, x, y + 0.446, i * 0.199, 0.373, 0.067, 0.176, 0.026)
          for (const t of sides) {
            drum(steel, x, y + 0.566, 0.893 * t, 0.065, 0.194, 0.054, 10)
            drum(trim, x, y + 0.671, 0.893 * t, 0.083, 0.064, 0.083, 10)
          }
        }
        for (const t of sides) {
          for (let i = -4; i <= 4; i++) {
            const x = t * 0.858,
              z = i * 0.199
            for (const k of sides) drum(steel, x + k * 0.127, y + 0.485, z, 0.021, 0.024, 0.018, 6)
          }
          cover(steel, t * 0.873, y + 0.332, 1.135, 0.312, 0.108, 0.071)
          stripes(t * 0.873, y + 0.334, 1.173, 0.243, 0.044, 5)
        }
        for (const t of sides) {
          for (const k of sides) {
            local(t * 0.899, y + 0.226, k * 0.681, () => {
              drum(steel, 0, 0, 0, 0.124, 0.349, 0.129, 12)
              drum(trim, 0, 0.049, 0, 0.154, 0.078, 0.153, 12)
              drum(signal, 0, 0.139, 0, 0.134, 0.067, 0.136, 12)
            })
          }
          tube(trim, [t * 1.084, y + 0.377, -0.968], [t * 1.084, y + 0.377, 0.968], 0.028)
          plate(steel, t * 0.873, y + 0.401, 1.104, 0.407, 0.239, 0.113, 0.036, 0.013)
          ledStrip(t * 0.873, y + 0.413, 1.171, 0.233)
        }
        if (!sky) {
          motor(0.898, y + 0.459, -0.52, 0.181, 0.615)
          circuit(
            trim,
            [
              [0.896, y + 0.923, -0.552],
              [0.899, y + 1.296, -0.548],
              [0.899, y + 1.296, -0.763],
              [0.914, y + 0.401, -0.763],
            ],
            0.035,
          )
        }
        utilityBox(-0.873, y + 0.473, sky ? 0.546 : 0.272, 0.327, 0.613)

        // Shift the skyport hoist aft to clear the left engine and wing.
        local(0, 0, sky ? -0.602 : 0, () => {
          plate(steel, -0.888, y + 0.49, -0.312, 0.413, 0.121, 0.415, 0.054, 0.013)
          truss(-0.887, y + 0.492, -0.313, 0.284, 1.803 + lift)
          // Traction winch, cable return and secondary pier hardware.
          ladder(-0.887, y + 0.602, -0.343, 1.586 + lift, PI)
          turbine(-0.881, hook + 2.346, -0.108, 0.145)
          plate(steel, -0.329, hook + 2.155, -0.316, 0.916, 0.127, 0.244, 0.041)
          // Travelling hoist and the cheek plates over its return pulley.
          for (const t of sides) {
            plate(steel, 0.111, hook + 2.17, -0.307 + t * 0.11, 0.24, 0.21, 0.059, 0.018)
            hinge(0.111, hook + 2.15, -0.307 + t * 0.143, 0.097)
            drum(trim, 0.111 + t * 0.044, hook + 1.991, -0.297, 0.027, 0.119, 0.023, 8)
            beam(alloy, [0.111, hook + 1.862, -0.292], [0.111 + t * 0.142, hook + 1.687, -0.292], 0.023)
          }
          meter(0.109, hook + 2.328, -0.118, 0.09)
          stripes(-0.58, hook + 2.324, -0.117, 0.196, 0.086, 4 + variant)
          cover(steel, -0.422, hook + 2.464, -0.321, 0.63, 0.095, 0.129, 0.031)
          circuit(
            cable,
            [
              [-0.891, y + 0.842, -0.206],
              [-0.888, hook + 1.614, -0.218],
              [-0.729, hook + 2.168, -0.216],
              [-0.143, hook + 2.144, -0.239],
              [-0.136, hook + 2.29, -0.232],
            ],
            0.023,
          )
          for (let j = -1; j <= 1; j++)
            plate(trim, -0.357 + j * 0.142, hook + 2.321, -0.122, 0.061, 0.149, 0.031)
          plate(shell, -0.405, hook + 2.324, -0.311, 1.356, 0.221, 0.369, 0.057, 0.033)
          beam(trim, [-0.906, hook + 1.663, -0.33], [-0.251, hook + 2.221, -0.33], 0.067)
          tube(steel, [0.111, hook + 2.26, -0.292], [0.111, hook + 1.712, -0.292], 0.022)
          cargo(0.108, hook + 1.367, -0.292, 0.396)

          local(
            -0.411,
            hook + 2.322,
            -0.497,
            () => {
              vents(0, 0, 0, 0.547, 0.147, 4)
              for (const t of sides) plate(trim, t * 0.38, 0, 0.008, 0.082, 0.165, 0.036, 0.012)
            },
            PI,
          )
        })
        if (dune) {
          plate(steel, 0, 0.449, 0, 1.29, 0.274, 2.116, 0.134)
          for (const t of sides) {
            plate(shell, t * 0.416, 0.213, 0, 0.414, 0.276, 1.817, 0.111, 0.035)
            for (const k of sides) plate(alloy, t * 0.416, 0.196, k * 0.581, 0.445, 0.273, 0.136, 0.043)
          }
          hatch(0, 0.453, 1.033, 0.623, 0.224, body)
          for (const s of sides) {
            plate(trim, s * 0.591, 0.625, 0, 0.063, 0.144, 1.863, 0.016)
            for (const z of [-0.823, -0.255, 0.255, 0.823]) {
              tube(steel, [s * 0.587, 0.563, z], [s * 0.587, 1.034, z], 0.033)
              drum(trim, s * 0.587, 1.043, z, 0.05, 0.074, 0.047, 8)
            }
            turbine(s * 0.442, 0.453, 1.067, 0.122)
          }
          for (let i = -1; i <= 1; i++) for (const t of sides) cargo(t * 0.274, 0.585, i * 0.618, 0.536, body)
          local(
            0,
            0.449,
            -1.061,
            () => {
              cover(enamel, 0, 0, 0, 0.932, 0.186, 0.063)
              stripes(0, 0, 0.034, 0.478, 0.059, 6)
              for (const t of sides) ledStrip(t * 0.351, 0, 0.036, 0.108, warm, 0.044)
            },
            PI,
          )
          cargo(0.875, 0.577, 0.652, 0.372)
        } else {
          if (sky) {
            // Transfer the hull load into two independent docking cradles.
            for (const s of sides) {
              plate(steel, 0.029, 0.344, 0.486 * s, 0.897, 0.219, 0.251, 0.049, 0.021)
              for (const t of sides) {
                brace(body, 0.029 + 0.319 * t, 0.409, 0.486 * s, 0.237, 0.581, 0.213, -0.043 * t, 0, 0.628)
                beam(trim, [0.029 + 0.414 * t, 0.379, 0.486 * s], [0.029 + 0.32 * t, 0.894, 0.486 * s], 0.061)
                plate(enamel, 0.029 + 0.276 * t, 0.974, 0.486 * s, 0.194, 0.136, 0.248, 0.036, 0.017)
              }
            }
          }
          local(0.029, sky ? 0.867 : 0.081, sky ? 0.082 : 0, () => {
            const hullPoints = (r, h, s) => [
              [-0.094, h + s, -1.144],
              [0.094, h + s, -1.144],
              [r, h, -0.736],
              [r, h, 0.567],
              [0.131, h + s, 1.157],
              [-0.131, h + s, 1.157],
              [-r, h, 0.567],
              [-r, h, -0.736],
            ]
            // Bow to stern; order reverses for the outward faces.
            stitch(
              shell,
              hullPoints(0.261, 0, 0.203).reverse(),
              hullPoints(0.442, 0.36, 0.19).reverse(),
              true,
              true,
            )
            stitch(
              trim,
              hullPoints(0.449, 0.361, 0.19).reverse(),
              hullPoints(0.461, 0.417, 0.19).reverse(),
              true,
              true,
            )
            plate(steel, 0, 0.446, 0, 0.698, 0.161, 1.476, 0.171)
            plate(body, 0, 0.516, 0.469, 0.489, 0.044, 0.404, 0.085, 0.012)
            ledStrip(0, 0.477, 1.163, 0.118)
            for (const t of sides) {
              beam(trim, [0.13 * t, 0.388, 1.119], [0.38 * t, 0.247, 0.665], 0.027)
              bolt(0.062 * t, 0.402, 1.159, 0.023)
            }
            plate(pane, 0, 0.656, -0.134, 0.61, 0.394, 0.992, 0.184, 0.082)
            cover(shell, 0, 0.531, 0.344, 0.417, 0.108, 0.092)
            ledStrip(0, 0.536, 0.392, 0.283)
            plate(trim, 0, 0.646, 0.359, 0.033, 0.282, 0.042)
            for (const t of sides) {
              for (const q of sides) plate(steel, t * 0.296, 0.666, -0.134 + q * 0.259, 0.048, 0.316, 0.041)
              beam(steel, [t * 0.429, 0.38, 0.511], [t * 0.111, 0.586, 1.116], 0.043)
              drum(trim, t * 0.228, 0.553, 0.561, 0.041, 0.129, 0.037, 8)
              beam(trim, [t * 0.228, 0.604, 0.56], [t * 0.104, 0.664, 1.114], 0.031)
            }
            for (const t of sides) {
              plate(trim, t * 0.302, 0.661, -0.18, 0.029, 0.384, 0.051)
              if (sky) {
                beam(body, [t * 0.301, 0.372, 0.349], [t * 0.884, 0.647, -0.416], 0.254, 0.128)
                tube(steel, [t * 0.765, 0.579, -0.708], [t * 0.765, 0.579, 0.139], 0.151, 0.116, 12)
                tube(led, [t * 0.765, 0.579, 0.135], [t * 0.765, 0.579, 0.203], 0.079)
                local(
                  t * 0.765,
                  0.579,
                  0.138,
                  () => {
                    for (const i of [0, 0.241, 0.562]) band(trim, 0.14 + i * 0.018, -i, 0.04, 0.043, 12)
                    radial(6, 0.134, -0.357, () => plate(signal, 0, 0, 0, 0.036, 0.459, 0.039))
                  },
                  0,
                  PI / 2,
                )
                local(
                  t * 0.765,
                  0.579,
                  -0.691,
                  () => {
                    band(trim, 0.147, 0.025, 0.043, 0.068, 16)
                    band(steel, 0.121, 0.071, 0.026, 0.063, 16)
                    drum(gap, 0, 0.029, 0, 0.112, 0.036, 0.111, 16)
                    drum(steel, 0, 0.058, 0, 0.018, 0.042, 0.018, 10)
                    rotor(t * 45, () => {
                      radial(7, 0.067, 0.071, (i) =>
                        local(
                          0,
                          0,
                          0,
                          () => plate(i % 3 ? alloy : signal, 0, 0, 0, 0.019, 0.027, 0.063),
                          0.193,
                        ),
                      )
                      drum(led, 0, 0.086, 0, 0.043, 0.061, 0.038, 10)
                    })
                  },
                  0,
                  -PI / 2,
                )
                plate(trim, t * 0.298, 0.646, -0.153, 0.039, 0.033, 0.711)
                beam(trim, [t * 0.137, 0.212, 0.518], [t * 0.844, 0.483, -0.166], 0.053)
                beam(steel, [t * 0.282, 0.507, -0.493], [t * 0.743, 0.539, -0.433], 0.078)
              }
            }
            local(
              0,
              0.62,
              -0.628,
              () => {
                plate(steel, 0, 0.021, 0, 0.037, 0.272, 0.047)
                plate(shell, 0, 0.174, -0.034, 0.398, 0.069, 0.131, 0.031)
              },
              PI,
            )
            if (sky) {
              // Opaque sun shield follows the cockpit chamfer.
              plate(steel, 0, 0.843, -0.134, 0.575, 0.063, 0.953, 0.172, 0.017)
              plate(shell, 0, 0.876, -0.141, 0.512, 0.046, 0.867, 0.146, 0.016)
              for (const t of sides) plate(trim, 0.174 * t, 0.899, -0.121, 0.022, 0.021, 0.539, 0.008)
              plate(enamel, 0, 0.899, -0.347, 0.264, 0.027, 0.252, 0.033)
              for (let j = -1; j <= 1; j++) plate(alloy, 0, 0.916, -0.349 + j * 0.058, 0.199, 0.021, 0.029)
            }
            if (river) {
              roof(0, 0.956, -0.157, 0.843, 1.226, 0.171)
              local(
                0,
                0.273,
                -1.124,
                () => {
                  tube(steel, [0, 0, -0.123], [0, 0, 0.092], 0.067, 0.061, 8)
                  plate(trim, 0, -0.036, 0.072, 0.057, 0.372, 0.084, 0.019)
                  plate(enamel, 0, -0.131, 0.103, 0.042, 0.178, 0.099, 0.021)
                  for (const s of sides) ledStrip(s * 0.076, 0.179, 0.022, 0.041, s === 1 ? led : warm, 0.034)
                },
                PI,
              )
            }
          })
        }
      }
      break
    }
    case 'beacon': {
      disk()
      const tall = river ? 2.256 : dune ? 1.519 : snow ? 2.05 : 1.869
      if (dune || river) {
        lathe(
          body,
          0,
          0,
          [
            [0.25, 0.817],
            [0.416, 0.816, steel],
            [0.529, 0.698],
            [0.643, 0.647, body],
            [tall, 0.471],
            [tall + 0.125, 0.701],
          ],
          16,
        )
        radial(8, 0, 0, (i) => {
          beam(i % 2 ? shell : trim, [0, 0.622, 0.626], [0, tall, 0.469], i % 2 ? 0.198 : 0.064, 0.071)
        })
        portal(0, 0.25, 0.674, 0.515, 0.794)
        // Two-part tapered cladding with a level break and alternating slit windows.
        for (const t of [0.45, 0.861]) {
          const r = 0.647 - 0.176 * t,
            y = 0.643 + (tall - 0.643) * t
          band(steel, r, y, 0.068, 0.048, 16)
          band(trim, r, y + 0.029, 0.044, 0.015, 16)
        }
        radial(
          8,
          0,
          0,
          (i) => {
            const span = tall - 0.643
            if (i === 0 || i === 7) return
            local(
              0,
              0.643 + span * 0.221,
              0.594,
              () => {
                if (i % 2 === 0) hatch(0, 0, 0, 0.229, span * 0.346, body)
                else vents(0, 0, 0.01, 0.181, span * 0.19, 4)
              },
              0,
              Math.atan(0.176 / span),
            )
            local(
              0,
              0.643 + span * 0.668,
              0.518,
              () => {
                cover(steel, 0, 0, 0, 0.111, span * 0.267, 0.039, 0.033)
                cover(pane, 0, 0, 0.019, 0.082, span * 0.245, 0.031, 0.013)
                plate(i % 2 ? warm : trim, 0, 0, 0.037, 0.023, span * 0.157, 0.013)
              },
              0,
              Math.atan(0.176 / span),
            )
          },
          PI / 8,
        )
        ladder(-0.282, 0.433, -0.519, tall - 0.369, -2.633)
      } else {
        motor(0, 0.256, 0, 0.409, tall - 0.107)
        radial(
          4,
          0.663,
          0.253,
          () => {
            brace(body, 0, 0, 0, 0.287, tall - 0.253, 0.296, 0, -0.167)
            beam(trim, [0, 0.085, 0.14], [0, tall - 0.287, -0.064], 0.064)
          },
          PI / 4,
        )
      }
      local(0, tall + 0.106, 0, () => {
        drum(steel, 0, 0.112, 0, 0.719, 0.244, 0.925, 16)
        band(trim, 0.909, 0.249, 0.089, 0.08, 24)
        radial(12, 0.861, 0.22, () => plate(signal, 0, 0, 0, 0.114, 0.141, 0.173))
        band(trim, 0.881, 0.532, 0.026, 0.034, 36)
        band(steel, 0.881, 0.419, 0.021, 0.022, 36)
        radial(12, 0.881, 0.409, () => drum(steel, 0, 0, 0, 0.021, 0.297, 0.02, 6))
        if (sky || dune) {
          local(
            0,
            1.004,
            0,
            () => {
              band(trim, 0.848, 0, 0.081, 0.118, 38, 0.349, 5.59)
              band(shell, 0.941, 0, 0.108, 0.229, 32, 0.659, 4.965)
              for (let j = 0; j <= 16; j++) {
                const a = 0.689 + j * 0.307
                local(
                  0.946 * sin(a),
                  0.107,
                  0.946 * cos(a),
                  () => {
                    cover(steel, 0, 0, 0, 0.097, 0.061, 0.111, 0.009)
                    drum(j % 4 ? trim : led, 0, 0.049, 0, 0.029, 0.054, 0.023, 8)
                  },
                  a,
                )
              }
            },
            0,
            PI / 2,
          )
          drum(steel, 0, 0.422, 0, 0.287, 0.432, 0.191, 12)
          for (let j = 0; j < 5; j++)
            drum(j % 2 ? trim : led, 0, 0.311 + j * 0.089, 0, 0.431 - 0.038 * j, 0.066, 0.408 - 0.038 * j, 16)

          drum(steel, 0, 0.674, 0, 0.148, 0.294, 0.117, 12)
          rotor(sky ? 6 : 3, () => {
            drum(trim, 0, 0.76, 0, 0.287, 0.058, 0.261, 16)
            gem(dune ? warm : led, 0, 1.211, 0, 0.316, 0.544, 0.316)
            radial(6, 0.442, 1.144, () => {
              gem(trim, 0, 0, 0, 0.074, 0.161, 0.074)
              tube(champagne, [0, -0.062, 0], [0, -0.367, -0.155], 0.014)
              tube(trim, [0, -0.367, -0.155], [0, -0.388, -0.179], 0.021)
            })
          })
        } else {
          // Back-to-back rotating optics. The six stanchions and roof are
          // outside the sweep of the reflector and remain bolted down.
          drum(steel, 0, 0.698, 0, 0.093, 0.96, 0.091, 16)
          rotor(river ? 6 : 9, () => {
            drum(led, 0, 0.703, 0, 0.394, 0.807, 0.39, 24)
            for (let i = 0; i < 4; i++) band(trim, 0.404, 0.364 + i * 0.226, 0.043, 0.039, 24)
            for (const a of [0, PI]) {
              band(enamel, 0.437, 0.702, 0.029, 0.705, 12, a + 0.549, PI - 1.098)
              band(trim, 0.444, 0.699, 0.031, 0.033, 12, a + 0.543, PI - 1.086)
            }
          })
          radial(6, 0.507, 0.699, () => plate(steel, 0, 0, 0, 0.064, 0.932, 0.079))
          drum(steel, 0, 1.179, 0, 0.647, 0.117, 0.653, 16)
          drum(shell, 0, 1.389, 0, 0.69, 0.312, 0.25, 16)
          radial(8, 0, 0, () => {
            beam(trim, [0, 1.233, 0.691], [0, 1.552, 0.239], 0.024)
            cover(steel, 0, 1.193, 0.639, 0.217, 0.098, 0.026, 0.013)
            ledStrip(0, 1.191, 0.661, 0.108, warm, 0.024)
          })
          band(steel, 0.242, 1.55, 0.048, 0.058, 16)
          antenna(0, 1.544, 0, 0.335)
        }
      })
      break
    }
    case 'observatory': {
      disk()
      cylinderTower(0, 0.251, 0, 0.942, 1.037)
      portal(0, 0.251, 0.819, 0.544, 0.83)
      drum(steel, 0, 1.362, 0, 0.921, 0.191, 1.139, 20)
      band(trim, 1.087, 1.47, 0.112, 0.063, 32)
      radial(20, 1.022, 1.522, (i) => plate(i % 5 ? signal : led, 0, 0, 0, 0.038, 0.063, i % 5 ? 0.124 : 0.24))
      if (sky || dune) motor(0, 1.432, 0, 0.413, 0.535)

      if (sky || dune) {
        armillary(0, sky ? 3.125 : 2.993, 0, sky ? 1.075 : 0.876)
      } else {
        // Slow azimuth bearing; leave the graduated fixed ring on the deck.
        drum(steel, 0, 1.563, 0, 0.624, 0.231, 0.578, 24)
        drum(trim, 0, 1.697, 0, 0.287, 0.114, 0.286, 24)
        const sight = snow ? 2.897 : 2.522
        rotor(
          snow ? 6 : 3,
          () => {
            drum(shell, 0, 1.773, 0, 0.624, 0.154, 0.599, 24)
            band(trim, 0.612, 1.753, 0.041, 0.035, 24)
            tube(alloy, [-0.491, sight, 0], [0.491, sight, 0], 0.106, 0.109, 12)
            for (const t of sides) {
              brace(body, t * 0.473, 1.818, 0, 0.275, sight - 1.789, 0.512, -t * 0.079)
              local(0.471 * t, sight, 0, () => hinge(0, 0, 0, 0.205), (t * PI) / 2)
            }
            local(
              0,
              sight,
              0,
              () => {
                if (!snow) {
                  // Maritime optical head with a focus collar and recessed eye cup.
                  drum(steel, 0, -0.899, 0, 0.284, 0.052, 0.281, 20)
                  drum(body, 0, -0.952, 0, 0.143, 0.094, 0.247, 16)
                  band(trim, 0.132, -1.019, 0.058, 0.064, 16)
                  drum(glass, 0, -1.006, 0, 0.109, 0.027, 0.105, 16)
                  radial(8, 0.275, -0.923, () => drum(trim, 0, 0, 0, 0.023, 0.027, 0.027, 6))
                  radial(12, 0.163, -1.015, () => plate(steel, 0, 0, 0, 0.029, 0.046, 0.022))
                }
                lathe(
                  shell,
                  0,
                  0,
                  [
                    [-0.892, 0.32],
                    [-0.78, 0.34, steel],
                    [-0.56, 0.243],
                    [0.276, 0.241, body],
                    [0.554, 0.389],
                    [0.666, 0.403],
                  ],
                  20,
                )
                if (snow) {
                  drum(steel, 0, 0.768, 0, 0.289, 0.31, 0.924, 24)
                  drum(body, 0, 0.93, 0, 0.924, 0.036, 0.91, 24)
                  band(signal, 0.892, 0.953, 0.043, 0.059, 24)
                  radial(3, 0.828, 0.934, () => beam(trim, [0, 0, 0], [0, 0.461, -0.828], 0.031))
                  drum(signal, 0, 1.421, 0, 0.083, 0.171, 0.064, 10)
                } else {
                  drum(glass, 0, 0.682, 0, 0.366, 0.047, 0.337, 20)
                  band(trim, 0.377, 0.707, 0.055, 0.139, 24)
                  drum(led, 0, 0.71, 0, 0.125, 0.026, 0.12, 16)
                }
                for (let i = 0; i < 6; i++) band(trim, 0.248, -0.514 + i * 0.103, 0.032, 0.039, 16)
              },
              0,

              snow ? 0.434 : 1.023,
            )
          },
          [0, 1.78, 0],
        )
      }
      break
    }

    case 'house': {
      deck()
      cabin(-0.281, 0.251, -0.125, 1.269, 1.241, 1.633)
      roof(-0.281, 1.594, -0.125, 1.811, 2.036, 0.589)
      livingWing()
      local(-0.286, 0, 0, () => stair(0.834, 1.133))
      break
    }
    case 'hall': {
      deck(2.433, 2.217)
      cabin(0, 0.25, -0.292, 1.983, 1.449, 1.306)
      for (const x of [-0.928, -0.557, 0.557, 0.928]) {
        craneLeg(x, 0.258, 0.72, 1.448, 0.133)
        beam(trim, [x, 1.263, 0.728], [x, 1.649, 0.962], 0.072)
      }
      plate(steel, 0, 1.711, 0, 2.241, 0.176, 1.995, 0.146, 0.021)
      roof(0, 1.91, 0, 2.478, 2.193, 0.493)
      if (dune) bargainHall()
      else if (snow) kitchen()
      else {
        if (river) silkHall()
        else lectureHall()
        plate(shell, 0, 2.459, 0, 1.238, 0.382, 0.761, 0.099)
        ribbon(0, 2.471, 0.391, 1.095, 0.273)
        local(0, 2.471, -0.389, () => ribbon(0, 0, 0, 1.079, 0.252, 4), PI)
        roof(0, 2.753, 0, 1.714, 1.169, 0.381)
      }
      stair(0.866, 1.154)
      break
    }
    case 'archive': {
      deck(2.325, 2.074)
      cabin(-0.17, 0.25, -0.079, 1.384, 1.061, 1.43)
      plate(steel, -0.171, 1.427, 0, 1.983, 0.208, 1.844, 0.169, 0.039)
      for (const t of sides) plate(trim, t * 0.511 - 0.182, 1.456, 0.933, 0.468, 0.043, 0.058)
      if (dune) surveyLibrary()
      else {
        const x = sky ? -0.382 : -0.17
        cabin(x, 1.527, -0.079, sky ? 0.986 : 1.23, 1.061, 1.313, false)
        if (sky) {
          roof(-0.401, 1.626, -0.03, 1.591, 2.094, 0.225)
          sutraLibrary()
        } else if (snow) faultLibrary()
        else blockLibrary()
        plate(steel, x, 2.753, 0, sky ? 1.279 : 1.851, 0.208, 1.844, 0.169, 0.039)
      }
      if (dune) drum(steel, -0.124, 2.742, -0.064, 0.819, 0.188, 0.894, 24)
      roof(sky ? -0.382 : -0.169, dune ? 2.921 : 2.931, 0, sky ? 1.613 : 2.167, 1.988, 0.53)
      local(-0.173, 0, 0, () => stair(0.791, 1.082))
      break
    }
    case 'shrine': {
      disk(1.22)
      cabin(0, 0.254, -0.318, 1.345, 1.303, 1.063)
      roof(0, 1.699, -0.319, 1.796, 1.576, 0.394)
      if (river) floodShrine()
      else if (dune) springShrine()
      else if (snow) rollCallShrine()
      else starShrine()
      break
    }
    case 'shop': {
      deck()
      cabin(0, 0.25, -0.488, 1.758, 1.223, 0.892, false)
      roof(0, 1.592, -0.489, 2.105, 1.276, 0.45)
      shopCanopy()
      plate(shell, 0, 0.537, 0.651, 1.631, 0.567, 0.481, 0.079, 0.036)
      plate(trim, 0, 0.833, 0.651, 1.826, 0.085, 0.581, 0.049, 0.017)
      shopApron()
      for (const t of sides) {
        hatch(0.577 * t, 0.543, 0.897, 0.273, 0.322, panel)
        stripes(t * 0.543, 0.338, 0.896, 0.201, 0.04, 5, champagne)
      }
      monitor(0.731, 0.956, 0.905, 0.227, 0.14)
      plate(steel, 0.731, 0.871, 0.895, 0.046, 0.105, 0.047)
      local(0, 0.873, 0, () => {
        if (snow) leatherCounter()
        else if (dune) spiceCounter()
        else teaCounter()
      })
      if (snow) antenna(0.675, 1.74, -0.286, 0.914)
      break
    }
    case 'pavilion': {
      disk()
      const n = (dune ? 8 : 6) + (variant === 2 ? 2 : 0)
      radial(
        n,
        0.915,
        0.25,
        () => {
          craneLeg(0, 0, 0, 1.656, 0.123)
          beam(trim, [0, 1.198, 0.051], [0, 1.676, 0.237], 0.063)
          beam(shell, [0, 1.302, -0.013], [0, 1.676, -0.391], 0.096)
        },
        PI / n,
      )
      drum(steel, 0, 1.928, 0, 1.05, 0.167, 1.106, 16)
      band(led, 1.084, 1.973, 0.084, 0.034, 24)
      roof(0, 2.091, 0, 2.286, 2.24, 0.637)
      shelterBays(n)
      if (river) rainBowl()
      else if (snow) stove()
      else if (dune) fountain()
      else weatherDial()
      radial(
        n,
        0.915 * cos(PI / n),
        0.382,
        (i) => {
          if (i === n - 1) return
          plate(enamel, 0, 0, 0, 0.417, 0.213, 0.106, 0.023, 0.012)
          for (const t of sides) bolt(0.142 * t, 0, 0.057, 0.019)
        },
        tau / n,
      )
      radial(
        n,
        0.864,
        1.776,
        () => {
          plate(steel, 0, 0, 0, 0.213, 0.177, 0.183, 0.029, 0.013)
          ledStrip(0, -0.019, 0.091, 0.111, warm)
        },
        tau / n,
      )
      if (sky) bell(0, 1.89, 0, 1.186)
      break
    }
    case 'tent': {
      encampment()
      break
    }
    case 'arena': {
      disk(1.226)
      drum(snow ? water : body, 0, 0.27, 0, 0.973, 0.062, 0.971, 36)
      band(signal, 0.644, 0.306, 0.033, 0.013, 40)
      band(trim, 0.279, 0.308, 0.053, 0.018, 24)
      radial(24, 0.6, 0.304, (i) =>
        plate(i % 6 ? enamel : signal, 0, 0, 0, i % 6 ? 0.012 : 0.037, 0.009, i % 6 ? 0.046 : 0.121),
      )
      for (const t of sides) {
        for (let j = 0; j < 8; j++) {
          const a = t * (0.819 + 0.259 * j)
          local(
            1.071 * sin(a),
            0.661,
            1.071 * cos(a),
            () => {
              plate(j % 3 ? body : panel, 0, 0, 0, 0.202, 0.043, 0.151, 0.017, 0.007)
              if (!snow || j % 2 === 0) {
                cover(enamel, 0, 0.059, 0.062, 0.207, 0.133, 0.057, 0.023)
                plate(steel, 0, 0.037, 0.093, 0.055, 0.113, 0.027)
                bolt(0, 0.06, 0.106, 0.014)
              }
            },
            a,
          )
        }
      }
      for (const t of sides) {
        const a = t === 1 ? 0.679 : PI + 0.364
        for (let i = 0; i < 3; i++) {
          // Offset the exposed ends of adjacent courses at the aisles.
          const end = a + 0.013 * i
          band(
            i === 1 ? shell : steel,
            0.838 + i * 0.116,
            0.302 + i * 0.116,
            0.15,
            0.152,
            16,
            end,
            PI - 1.043 - 0.026 * i,
          )
          band(
            i === 1 ? signal : trim,
            0.84 + i * 0.116,
            0.397 + i * 0.116,
            0.117,
            0.045,
            16,
            end + 0.004,
            PI - 1.051 - 0.026 * i,
          )
        }
        craneLeg(t * 0.757, 0.611, -0.756, 1.114)
        plate(steel, 0.754 * t, 1.746, -0.755, 0.451, 0.286, 0.209, 0.066, 0.032)
        for (let i = -1; i <= 1; i++) ledStrip(t * 0.751 + i * 0.125, 1.745, -0.649, 0.071, led, 0.157)
      }
      if (!snow) {
        cover(steel, 0, 0.728, -0.864, 0.756, 0.944, 0.219, 0.064)
        plate(glass, 0, 0.856, -0.746, 0.687, 0.572, 0.049)
        for (let i = -1; i <= 1; i++) ledStrip(0, 0.859 + i * 0.114, -0.714, 0.356 + i * 0.113)
        plate(steel, 0, 1.238, -0.858, 0.695, 0.146, 0.312, 0.031, 0.017)
        roof(0, 1.381, -0.842, 1.196, 0.764, 0.288)
      } else {
        plate(shell, 0, 1.663, -0.921, 1.227, 0.55, 0.159, 0.048, 0.037)
        ribbon(0, 1.686, -0.83, 0.991, 0.368, 3)
        for (const t of sides) {
          beam(trim, [t * 0.546, 1.636, -0.921], [t * 0.756, 1.634, -0.752], 0.091)
          beam(steel, [t * 0.476, 1.424, -0.921], [t * 0.756, 1.233, -0.752], 0.054)
        }
      }
      // Rear side of the scoreboard carries the display driver and power rail.
      local(
        0,
        snow ? 1.672 : 0.78,
        snow ? -1.004 : -0.976,
        () => {
          if (snow) {
            hatch(0, 0, 0.003, 0.53, 0.348, shell)
            for (const t of sides) vents(t * 0.406, 0, 0, 0.192, 0.274)
            loom(-0.41, -0.208, -0.016, 0.813, 0.041)
          } else {
            hatch(0, 0.096, 0.003, 0.531, 0.481, body)
            vents(-0.033, 0.174, 0.047, 0.345, 0.121, 3)
            stripes(0, -0.035, 0.045, 0.381, 0.048, 5)
            loom(-0.216, -0.366, -0.022, 0.394, 0.147)
            for (const t of sides) plate(trim, 0.316 * t, -0.036, 0.012, 0.042, 0.703, 0.063, 0.011)
          }
        },
        PI,
      )
      if (sky)
        for (const t of sides) {
          chisel(0.729 * t, 0.81, -0.172, 0.678, t * 0.146)
          drum(steel, 0.759 * t, 0.577, -0.172, 0.104, 0.214, 0.098, 8)
          drum(trim, 0.759 * t, 0.687, -0.172, 0.116, 0.034, 0.094, 8)
        }
      if (dune) motor(0, 0.31, 0, 0.308, 0.61)
      if (river) radial(4, 0.37, 0.31, (i) => cargo(0, 0, 0, 0.274, i % 2 ? signal : body), 0.634)
      break
    }
    default:
      throw new Error('未知科技建筑 ' + building.id)
  }
  return finishModel(building.name, batches, 'tech')
}
