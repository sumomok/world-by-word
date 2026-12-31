import { paintGround, tilt, entity, crystal, line, shadow, fx, color } from './art.js'
import { W, H, kinds, footprint, canSee, distance } from './rules.js'

const clamp = (n, l, h) => Math.max(l, Math.min(h, n))
export function battlefield(canvas, mini) {
  const c = canvas.getContext('2d'),
    m = mini.getContext('2d')
  const map = paintGround(),
    fog = document.createElement('canvas'),
    fc = fog.getContext('2d')
  let w = 0,
    h = 0,
    scale = 0,
    zoom = 1,
    dpr = 1,
    world = null,
    old = new Map(),
    last = 0
  const eye = { x: W / 2, y: H / 2 },
    press = new Set()
  let select = [],
    drag = null,
    hover = null,
    tool = '',
    beacon = null
  function fit() {
    const b = canvas.getBoundingClientRect()
    w = b.width
    h = b.height
    dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    fog.width = canvas.width
    fog.height = canvas.height
    lock()
  }
  function lock() {
    scale =
      Math.max(Math.min(w / (W + 2), h / ((H + 2) * tilt)), w / (W + 22), h / ((H + 20) * tilt)) * zoom
    const dx = Math.max(0, (W - w / scale) / 2 + 1.5),
      dy = Math.max(0, (H - h / (scale * tilt)) / 2 + 1.5)
    eye.x = clamp(eye.x, W / 2 - dx, W / 2 + dx)
    eye.y = clamp(eye.y, H / 2 - dy, H / 2 + dy)
  }
  function point(x, y) {
    return { x: (x - w / 2) / scale + eye.x, y: (y - h / 2) / (scale * tilt) + eye.y }
  }
  function zoomAt(f, x = w / 2, y = h / 2) {
    const p = point(x, y)
    zoom = clamp(zoom * f, 1, 3.25)
    lock()
    const q = point(x, y)
    eye.x += p.x - q.x
    eye.y += p.y - q.y
    lock()
  }
  function center(p, close = true) {
    if (close) zoom = Math.max(1.65, zoom)
    eye.x = p.x
    eye.y = p.y
    lock()
  }
  function clickTarget(p, nodes = true) {
    if (!world) return null
    let best = Infinity,
      v
    for (const u of world.units) {
      const k = kinds[u.type],
        d = Math.hypot(p.x - u.x, p.y - u.y + (k.building ? 0.68 : 0.48))
      const score = d / (k.r + 0.5) + (k.building ? 0.18 : 0)
      if (d < k.r + Math.max(0.48, 8 / scale) && score < best) {
        v = u
        best = score
      }
    }
    if (nodes && !v) v = world.nodes.find((n) => distance(p, n) < 1.77)
    return v
  }
  function radar() {
    const mw = mini.width,
      mh = mini.height
    m.setTransform(1, 0, 0, 1, 0, 0)
    m.drawImage(
      map.image,
      (map.padX / map.w) * map.image.width,
      (map.padY / map.h) * map.image.height,
      (W / map.w) * map.image.width,
      (H / map.h) * map.image.height,
      0,
      0,
      mw,
      mh,
    )
    m.fillStyle = '#07172890'
    m.fillRect(0, 0, mw, mh)
    for (const node of world.nodes) {
      m.fillStyle = node.amount === 0 ? '#544932' : '#ffcc54'
      m.fillRect((node.x * mw) / W - 3, (node.y * mh) / H - 3, 6, 6)
    }
    for (const u of world.units) {
      const r = kinds[u.type].building ? 6 : 3.5
      m.fillStyle = color[u.team]
      m.fillRect((u.x * mw) / W - r, (u.y * mh) / H - r, r * 2, r * 2)
    }
    const a = point(0, 0),
      b = point(w, h)
    const x = Math.max(1, (a.x * mw) / W),
      y = Math.max(1, (a.y * mh) / H)
    m.strokeStyle = '#ffffffd0'
    m.lineWidth = 2
    m.strokeRect(x, y, Math.min(mw - 1, (b.x * mw) / W) - x, Math.min(mh - 1, (b.y * mh) / H) - y)
  }
  function circle(x, y, r, col, width = 0.08) {
    c.strokeStyle = col
    c.lineWidth = width
    c.beginPath()
    c.ellipse(x, y * tilt, r, r * tilt, 0, 0, Math.PI * 2)
    c.stroke()
  }
  const transform = (ctx) =>
    ctx.setTransform(
      dpr * scale,
      0,
      0,
      dpr * scale,
      dpr * (w / 2 - eye.x * scale),
      dpr * (h / 2 - eye.y * scale * tilt),
    )
  function vision(units) {
    const { width, height } = fog
    fc.resetTransform()
    fc.globalCompositeOperation = 'source-over'
    fc.fillStyle = '#051325cb'
    fc.clearRect(0, 0, width, height)
    fc.fillRect(0, 0, width, height)
    fc.globalCompositeOperation = 'destination-out'
    transform(fc)
    fc.scale(1, tilt)
    for (const u of units)
      if (u.team === world.side && (u.done || u.progress > 0)) {
        const r = u.done ? kinds[u.type].sight : 3
        const g = fc.createRadialGradient(u.x, u.y, r - 0.92, u.x, u.y, r + 0.3)
        g.addColorStop(0, '#000')
        g.addColorStop(1, '#0000')
        fc.fillStyle = g
        fc.fillRect(u.x - r - 0.4, u.y - r - 0.4, r * 2 + 0.8, r * 2 + 0.8)
      }
    c.resetTransform()
    c.drawImage(fog, 0, 0)
    transform(c)
  }
  function showOrders(units) {
    const labels = []
    // Link the selected squad to the actual destination at command time.
    for (const order of world.orders) {
      const { s, x, y, tick, ids, label } = order,
        dy = y * tilt
      const age = world.tick - tick,
        fade = clamp((16 - age) / 5, 0, 1)
      const group = units.filter((u) => ids.includes(u.id))
      c.save()
      c.globalAlpha = 0.86 * fade
      c.setLineDash([0.35, 0.31])
      for (const u of group) {
        circle(u.x, u.y, kinds[u.type].r + 0.18, color[s], 0.085)
      }
      if (group.length) {
        const avg = (k) => group.reduce((n, u) => n + u[k], 0) / group.length
        line(
          c,
          [
            [avg('x'), avg('y') * tilt],
            [x, dy],
          ],
          color[s],
          0.105,
        )
      }
      c.setLineDash([])
      circle(x, y, 0.53 + (age % 10) * 0.071, color[s], 0.12)
      c.restore()
      const px = w / 2 + (x - eye.x) * scale,
        py = h / 2 + (y - eye.y) * scale * tilt
      if (px < 0 || py < 0 || px > w || py > h) continue
      const lx = clamp(px, 52, w - 52)
      let ly = clamp(py - 2.7 * scale, 64, h - 16)
      while (labels.some((p) => Math.abs(p.x - lx) < 100 && Math.abs(p.y - ly) < 24)) ly += 24
      if (ly > h - 12) continue
      labels.push({ x: lx, y: ly })
      c.save()
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      c.globalAlpha = fade
      c.font = 'bold 12px "PingFang SC", sans-serif'
      const width = c.measureText(label).width + 20
      c.fillStyle = '#07141eee'
      c.strokeStyle = color[s]
      c.lineWidth = 1
      c.beginPath()
      c.roundRect(lx - width / 2, ly - 10, width, 20, 5)
      c.fill()
      c.stroke()
      c.fillStyle = color[s]
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(label, lx, ly + 0.5)
      c.restore()
    }
  }
  function draw(now) {
    requestAnimationFrame(draw)
    if (!world || !w) return
    if (press.size) {
      const d = 17 / scale
      eye.x += d * (+press.has('d') - press.has('a'))
      eye.y += d * (+press.has('s') - press.has('w'))
      lock()
    }
    transform(c)
    c.imageSmoothingEnabled = true
    c.drawImage(map.image, -map.padX, -map.padY * tilt, map.w, map.h * tilt)
    const lerp = Math.min(1, (now - last) / 95)
    const units = world.units
      .map((u) => {
        const prev = old.get(u.id)
        return prev ? { ...u, x: prev.x + (u.x - prev.x) * lerp, y: prev.y + (u.y - prev.y) * lerp } : u
      })
      .sort((a, b) => a.y - b.y)
    for (const n of world.nodes) if (n.amount !== 0) crystal(c, n)
    for (const u of units) shadow(c, u)
    if (world.side !== null) vision(units)
    for (const u of units)
      if (select.includes(u.id)) {
        const target = u.rally || u.order
        const dest = target?.target
          ? units.find((v) => v.id === target.target) || world.nodes.find((v) => v.id === target.target)
          : target
        if (dest?.x != null) {
          c.setLineDash([0.34, 0.3])
          line(
            c,
            [
              [u.x, u.y * tilt],
              [dest.x, dest.y * tilt],
            ],
            '#faffbe90',
            0.085,
          )
          c.setLineDash([])
        }
        if (kinds[u.type].range && select.length === 1) {
          c.setLineDash([0.26, 0.24])
          circle(u.x, u.y, kinds[u.type].range, '#ffffd990', 0.052)
          c.setLineDash([])
        }
      }
    const target = hover && clickTarget(hover, false)
    const freeze = world.halted ? world.tick * 100 : now
    for (const u of units)
      entity(c, u, freeze, select.includes(u.id), u.id === target?.id || u.type === 'core')
    fx(c, world, freeze)
    if (world.trace) showOrders(units)
    if (hover && kinds[tool]?.building) {
      const ghost = { ...hover, type: tool, heading: 0, team: world.side, hp: kinds[tool].hp, done: true }
      const own = world.units.filter((u) => u.team === world.side)
      const ok =
        footprint(tool, hover.x, hover.y, world.units, world.nodes) &&
        canSee(own, hover) &&
        (tool === 'relay' || own.some((u) => u.done && kinds[u.type].building && distance(u, hover) < 13))
      c.globalAlpha = 0.66
      entity(c, ghost, 0, false, false)
      c.globalAlpha = 1
      circle(hover.x, hover.y, kinds[tool].r + 0.2, ok ? '#bbff87' : '#ff6445', 0.18)
    }
    if (beacon && now - beacon.time < 620) {
      const r = (now - beacon.time) / 620
      c.globalAlpha = 1 - r
      circle(beacon.x, beacon.y, 0.4 + 1.3 * r, '#e9ff93', 0.15)
      c.globalAlpha = 1
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (drag) {
      c.fillStyle = '#acf7ac30'
      c.strokeStyle = '#c8ffc8'
      c.lineWidth = 1.3
      const rect = [drag.x, drag.y, drag.b - drag.x, drag.c - drag.y]
      c.fillRect(...rect)
      c.strokeRect(...rect)
    }
    radar()
  }
  new ResizeObserver(fit).observe(canvas)
  fit()
  requestAnimationFrame(draw)
  return {
    point,
    zoomAt,
    center,
    press,
    clickTarget,
    reset() {
      zoom = 1
      eye.x = W / 2
      eye.y = H / 2
      lock()
      beacon = null
      drag = null
      old.clear()
      world = null
    },
    pan(dx, dy) {
      eye.x -= dx / scale
      eye.y -= dy / (tilt * scale)
      lock()
    },
    update(next) {
      old = new Map((world?.units || []).map((u) => [u.id, u]))
      world = next
      last = performance.now()
    },
    trace(value) {
      if (world) world.trace = value
    },
    highlight(ids) {
      select = ids
    },
    cursor(p) {
      hover = p
    },
    box(d) {
      drag = d
    },
    tool(t) {
      tool = t
    },
    ping(p) {
      beacon = { ...p, time: performance.now() }
    },
  }
}
