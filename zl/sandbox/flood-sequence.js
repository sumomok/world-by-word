// Simulation ticks are independent of display rate, camera and visual effects.
// On backwards scrubs restore the original city and reintegrate in the same order.
const hz = 30
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export function createRun(sim, damage, voyage) {
  const final = Math.round(sim.duration * hz)
  let frame = 0,
    carry = 0,
    destination = null
  function toFrame(t) {
    return clamp(Math.round(t * hz), 0, final)
  }
  function seek(t) {
    if (!Number.isFinite(t)) return
    destination = toFrame(t)
    carry = 0
  }
  function integrate(to, budget) {
    if (to < frame) {
      sim.reset()
      damage.reset()
      voyage.reset()
      frame = 0
    }
    const deadline = performance.now() + budget
    while (frame < to) {
      sim.step(1 / hz)
      damage.step(1 / hz)
      voyage.step(1 / hz)
      frame++
      if (frame % 8 === 0 && performance.now() >= deadline) break
    }
  }
  function advance(dt, budget = Infinity) {
    const start = frame
    if (destination !== null) {
      integrate(destination, budget)
      if (frame === destination) destination = null
    } else if (dt > 0 && Number.isFinite(dt)) {
      carry += dt * hz
      const n = Math.floor(carry + 1e-9)
      carry -= n
      integrate(Math.min(frame + n, final), Infinity)
    }
    return (frame - start) / hz
  }
  return {
    seek,
    advance,
    get time() {
      return frame / hz
    },
    get target() {
      return destination === null ? null : destination / hz
    },
    get finished() {
      return frame === final && destination === null
    },
  }
}

// Cuts follow the two actual breaches and the later arrival of the surge
// upstream. Only the framing is scripted, never the collapse of a house.
export const chapters = [
  [0, '东海涌潮'],
  [7.4, '双关决口'],
  [14, '逆流九湾'],
  [26, '水漫长街'],
  [41, '潮入深城'],
  [51, '孤城浮塔'],
]
// Frames are expressed in world units: point of interest, then eye position.
const track = [
  [0, [0, 1.7, 18], [28, 42, 93], [1, 1.7, 24], [16, 25, 67]],
  [7.4, [8, 2.74, 22.7], [12.2, 6.26, 10.1], [8, 2.32, 20.3], [10, 5.85, 9.1]],
  [10.12, [-9, 2.47, 22.15], [-7.2, 4.08, 13.15], [-9, 2.72, 19.82], [-9.5, 6.46, 7.6]],
  [14, [3.85, 2.1, 17.16], [10, 5.86, 12.2], [4.26, 1.85, 16.37], [11.6, 6.3, 12.08]],
  [18.63, [10.26, 1.51, 13.43], [13.26, 5.45, 7.55], [10.32, 1.72, 12.66], [11.9, 5.44, 6.07]],
  [21.25, [2, 1.1, 5], [3, 55, 36], [-2, 1.35, 2], [13, 51, 30]],
  [26, [-10.95, 2, 14.58], [-4, 5.32, 9.34], [-12.1, 2.08, 15.2], [-6.98, 5.32, 8.53]],
  [33, [1, 2.8, 17], [22, 20.4, 40], [-7, 3.9, 16], [10, 17.4, 40]],
  [41, [-24, 2.15, -6.75], [-32.2, 7.88, -14.5], [-22.2, 2.97, -8.5], [-27.9, 8.1, -17.8]],
  [46.8, [-9, 5.55, -13.6], [4.3, 10.85, -1.23], [-8, 6.05, -15.16], [-0.5, 9.17, 0.09]],
  [51, [6, 5.3, -7], [41, 28, 38], [0, 4.2, 2], [16, 48, 83]],
]
export const viewpoints = [
  ['跟随', null, null],
  ['全城', [0, 2, 2], [19, 58, 92]],
  ['水关', [8, 2.72, 21], [13.1, 6.07, 9.5]],
  ['南门', [-9, 2.7, 21.4], [-6, 4.55, 11]],
  ['九湾河', [5.1, 1.51, 6.7], [17, 13.9, 19]],
  ['长街', [-9, 1.84, 12.8], [-6, 6.86, -1.41]],
  ['总兵府', [-9, 6.13, -15.25], [1.6, 13, 0.41]],
]
export function frameAt(time, view, aspect, sim) {
  const idx = track.findLastIndex(([at]) => time >= at)
  const [start, target, eye, to, end] = track[idx]
  const u = clamp((time - start) / ((track[idx + 1]?.[0] ?? sim.duration) - start), 0, 1)
  const k = u * 0.5 + u * u * (1.5 - u)
  const lerp = (a, b) => a.map((n, i) => n + k * (b[i] - n))
  const focus = view ? viewpoints[view][1].slice() : lerp(target, to)
  const from = view ? viewpoints[view][2].slice() : lerp(eye, end)
  const wide = view === 1 || (!view && (start === 0 || start === 21.25 || idx === track.length - 1))
  const fov = aspect < 0.84 ? 52 : 36
  const scale = clamp(((wide ? 1.48 : 1.02) / aspect) * (fov === 52 ? 0.64 : 1), 1, 1.96)
  if (!wide) {
    const local = sim.sample(focus[0], focus[2])
    if (local.depth > 0.05) {
      const rise = Math.max(0, local.surface + 0.53 - focus[1])
      focus[1] += rise
      from[1] += rise
    }
  }
  for (let j = 0; j < 3; j++) from[j] = focus[j] + (from[j] - focus[j]) * scale
  // Small impulse decay at the actual breach, only in the close tracking shot.
  if (!view && (idx === 1 || idx === 2)) {
    const gate = sim.gates[idx === 1 ? 1 : 0]
    if (gate.broken) {
      const t = time - gate.brokenAt
      from[0] += Math.exp(-3.5 * t) * Math.sin(t * 41) * 0.097
      from[1] += Math.exp(-3.7 * t) * Math.sin(t * 64) * 0.068
    }
  }
  return { focus, from, fov, cut: view ? -view : idx }
}
