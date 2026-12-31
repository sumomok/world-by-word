import {
  W,
  H,
  HZ,
  LIMIT,
  VERSION,
  at,
  inside,
  kinds,
  TERRAIN,
  SPAWNS,
  oreFields,
  army,
  capOf,
  popOf,
  canSee,
  footprint,
  structures,
  distance,
} from './rules.js'

const round = (x) => Math.round(x * 1000) / 1000
const point = (o) => ({ x: o.x, y: o.y })
const legalPoint = (p) =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && inside(p.x, p.y) && !!TERRAIN[at(p.x, p.y)]
const owned = (g, s) => g.units.filter((u) => u.team === s && u.hp > 0)
function event(g, s, msg, pt) {
  g.events.push({ tick: g.tick, team: s, text: msg, ...point(pt) })
  if (g.events.length > 120) g.events.shift()
}
function add(g, team, type, x, y, done = true) {
  const spec = kinds[type]
  const u = {
    // Separate sequences keep hidden production out of the other player's ID stream.
    id: g.next[team]++,
    team,
    type,
    x,
    y,
    heading: team ? Math.PI : 0,
    hp: done ? spec.hp : Math.ceil(spec.hp * 0.12),
    done,
    progress: 0,
    cargo: 0,
    mining: 0,
    queue: [],
    order: null,
    cool: 0,
    wind: null,
    mark: null,
    lastHit: -100,
  }
  g.units.push(u)
  if (spec.building) invalidate(g)
  return u
}
function invalidate(g) {
  g.grid = null
  g.routes.clear()
}
export function match(seed = 4) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed >= 1e6) throw Error('种子非法')
  const g = {
    version: VERSION,
    seed,
    tick: 0,
    next: [1, 11],
    exhausted: [new Set(), new Set()],
    units: [],
    nodes: structuredClone(oreFields),
    sides: [],
    events: [],
    shots: [],
    effects: [],
    log: [],
    routes: new Map(),
    end: null,
  }
  for (let s = 0; s < 2; s++) {
    const home = SPAWNS[s],
      d = s ? -1 : 1
    g.sides.push({ ore: 245, income: 0, kills: 0, lost: 0, commands: 0, issued: 0, spent: 0 })
    add(g, s, 'core', home.x, home.y)
    for (let i = 0; i < 5; i++) {
      const u = add(g, s, 'worker', home.x - (3 + (i % 2)) * d, home.y + (i - 2) * 1.5 * d)
      u.order = { op: 'gather', target: g.nodes[(i < 3 ? 0 : 2) + s].id }
    }
    add(g, s, 'scout', home.x + d * 4, home.y - d * 4)
    for (let i = 0; i < 3; i++) add(g, s, 'rifle', home.x + d * 5, home.y + (i - 1) * 1.6 * d)
    event(g, s, '基地上线，采集艇开始作业', home)
  }
  // Preserve the 1–20 starting roster. Later actors use disjoint ranges.
  g.next = [10000, 20000]
  return g
}
// Projection is a value object. There is no world reference or opponent order in it.
export function snapshot(g, s = null) {
  const full = s === null,
    own = full ? g.units : owned(g, s)
  const sight = (p) => full || canSee(own, p)
  const units = []
  for (const u of g.units) {
    if (!full && u.team !== s && !sight(u)) continue
    const visible = {
      id: u.id,
      team: u.team,
      type: u.type,
      ...point(u),
      hp: u.hp,
      done: u.done,
      heading: u.heading,
      lastHit: u.lastHit,
      progress: u.progress,
      firing: !!u.wind,
      moving: !!u.moving,
    }
    if (full || u.team === s)
      Object.assign(visible, {
        queue: u.queue.map((item) => ({ ...item })),
        rally: u.rally && point(u.rally),
        order: u.order && { ...u.order },
        cargo: u.cargo,
        cool: u.cool,
        mining: u.mining || 0,
        mark: u.mark,
      })
    units.push(visible)
  }
  const ids = new Set(units.map((u) => u.id))
  for (const u of units) if (u.mark && !ids.has(u.mark)) u.mark = null
  return {
    version: VERSION,
    tick: g.tick,
    side: s,
    units,
    nodes: g.nodes.map((n) => (sight(n) ? { ...n } : { ...point(n), id: n.id })),
    sides: g.sides.map((p, i) => {
      if (!full && i !== s) return null
      const us = owned(g, i)
      return {
        ...p,
        pop: popOf(us),
        cap: capOf(us),
        workers: us.filter((u) => u.type === 'worker').length,
        soldiers: us.filter(army).length,
      }
    }),
    effects: g.effects.filter((e) => sight(e)).map((e) => ({ ...e })),
    shots: g.shots.filter((q) => sight(q) && sight({ x: q.tx, y: q.ty })).map((q) => ({ ...q })),
    events: g.events
      .filter((e) => full || e.team === s)
      .slice(-16)
      .map((e) => ({ ...e })),
    end: g.end && { ...g.end },
  }
}
const fields = {
  train: ['type'],
  build: ['type', 'x', 'y'],
  gather: ['target'],
  move: ['x', 'y'],
  push: ['x', 'y'],
  attack: ['target'],
  stop: [],
  rally: ['x', 'y'],
}
function slots(g, u) {
  return owned(g, u.team).filter((w) => w.type === u.type && w.done).length
}
// Entire batches of unit IDs are checked before changing inventory or orders.
export function issue(g, s, a) {
  if (g.end || !(s === 0 || s === 1)) return '本局已结束'
  if (
    !a ||
    typeof a.op !== 'string' ||
    !Object.hasOwn(fields, a.op) ||
    !Array.isArray(a.ids) ||
    !a.ids.length ||
    a.ids.length > 62 ||
    new Set(a.ids).size !== a.ids.length
  )
    return '请选择有效的单位'
  const keys = ['op', 'ids', ...fields[a.op]]
  if (Object.keys(a).length !== keys.length || !keys.every((k) => Object.hasOwn(a, k)))
    return '指令字段不匹配'
  const list = owned(g, s),
    us = a.ids.map((i) => list.find((u) => u.id === i)),
    side = g.sides[s]
  if (us.some((u) => !u?.done)) return '只能指挥自己的已完工单位'
  if (side.issued >= 5) return '指令过快，每秒最多五条'
  const u = us[0],
    spec = kinds[u.type],
    { op, type } = a
  if (keys.includes('x') && !legalPoint(a)) return '请选择可通行的地面'
  if (op === 'train' || op === 'rally') {
    if (us.length !== 1 || !spec.produces) return '请选择一座生产建筑'
    if (op === 'train') {
      if (!spec.produces.includes(type)) return '这里无法生产该兵种'
      if (u.queue.length >= 5) return '生产队列已满'
      if (popOf(list) + kinds[type].pop > capOf(list)) return '人口不足，请建造供能塔'
    }
  } else {
    if (us.some((v) => !kinds[v.type].speed)) return '建筑不能移动'
    if (us.some((v) => v.order?.op === 'build')) return '采集艇正在部署建筑'
    if (
      op === 'attack' &&
      (!us.every(army) || !g.units.find((v) => v.id === a.target && v.team !== s && canSee(list, v)))
    )
      return '需要战斗单位和可见敌人'
    if (op === 'push' && !us.every(army)) return '请选择战斗单位'
    if (op === 'gather' && (us.some((v) => v.type !== 'worker') || !g.nodes.some((n) => n.id === a.target)))
      return '请用采集艇选择矿区'
    if (op === 'build') {
      if (us.length !== 1 || u.type !== 'worker' || !structures.includes(type)) return '请用一艘采集艇建造'
      if (kinds[type].requires && !slots(g, { team: s, type: kinds[type].requires }))
        return '需要先完成机兵营'
      if (
        !canSee(list, a) ||
        !footprint(
          type,
          a.x,
          a.y,
          g.units.filter((v) => v.team === s || canSee(list, v)),
          g.nodes,
        )
      )
        return '需在视野内空地，避开河岸、矿区和建筑'
      if (type !== 'relay' && !list.some((t) => kinds[t.type].building && t.done && distance(t, a) < 13))
        return '请在己方建筑附近扩建'
    }
  }
  if (op === 'train' || op === 'build') {
    const cost = kinds[type].cost
    if (cost > side.ore) return '晶矿不足，还缺 ' + (cost - side.ore)
    side.ore -= cost
    side.spent += cost
  }
  if (op === 'train') u.queue.push({ type, left: kinds[type].time })
  else if (op === 'rally') u.rally = point(a)
  else if (op === 'build') {
    const site = add(g, s, type, a.x, a.y, false)
    site.builder = u.id
    u.order = { op, target: site.id }
    event(g, s, '部署' + kinds[type].name, site)
  } else
    for (const v of us) {
      v.order = op === 'stop' ? null : keys.includes('x') ? { op, ...point(a) } : { op, target: a.target }
      if (op === 'attack') Object.assign(v.order, point(g.units.find((x) => x.id === a.target)))
      if (op === 'stop' || op === 'move' || (op === 'attack' && a.target !== v.wind?.id)) v.wind = null
      v.mining = 0
    }
  side.issued++
  side.commands++
  const aim = keys.includes('x')
    ? a
    : op === 'gather'
      ? g.nodes[-a.target - 1]
      : op === 'attack'
        ? g.units.find((v) => v.id === a.target)
        : u
  g.log.push({ tick: g.tick, s, ...point(aim), action: { ...a, ids: [...a.ids] } })
  return null
}
function grid(g) {
  if (!g.grid) {
    const mask = TERRAIN.slice()
    for (const u of g.units)
      if (kinds[u.type].building && (u.done || u.progress > 0)) {
        const r = kinds[u.type].r
        for (let y = Math.max(0, Math.floor(u.y - r)); y <= Math.min(H - 1, u.y + r); y++)
          for (let x = Math.max(0, Math.floor(u.x - r)); x <= Math.min(W - 1, u.x + r); x++)
            if ((x + 0.5 - u.x) ** 2 + (y + 0.5 - u.y) ** 2 < (r - 0.12) ** 2) mask[at(x, y)] = 0
      }
    g.grid = mask
  }
  return g.grid
}
// Walkable cells route traffic across two actual crossings. A flow field is
// shared by all units with the same goal, independent of render speed.
const dirs = [-1, 1, -W, W, -W - 1, W + 1, -W + 1, W - 1]
function edge(mask, i, d) {
  const j = i + d
  if (!mask[j] || Math.abs((i % W) - (j % W)) > 1) return false
  return (
    Math.abs(d) === 1 || Math.abs(d) === W || (mask[i + Math.sign(d) * W] && mask[i + d - Math.sign(d) * W])
  )
}
function flow(g, target) {
  const dest = at(target.x, target.y)
  if (g.routes.has(dest)) return g.routes.get(dest)
  const mask = grid(g),
    route = new Int16Array(W * H).fill(30000),
    q = new Int16Array(W * H)
  let h = 0,
    t = 0
  for (let r = 0; r < 5 && !t; r++)
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const i = dest + y * W + x
        if (mask[i] && Math.abs((dest % W) - (i % W)) <= r && route[i]) {
          q[t++] = i
          route[i] = 0
        }
      }
  while (h < t) {
    const i = q[h++]
    for (const d of dirs)
      if (route[i + d] === 30000 && edge(mask, i, d)) {
        q[t++] = i + d
        route[i + d] = route[i] + 1
      }
  }
  if (g.routes.size > 72) g.routes.clear()
  g.routes.set(dest, route)
  return route
}
function moveBy(g, u, dx, dy) {
  let x = round(u.x + dx),
    y = round(u.y + dy)
  if (!inside(x, y)) return
  const mask = grid(g)
  if (mask[at(x, y)] || !mask[at(u.x, u.y)]) {
    u.x = x
    u.y = y
  } else if (mask[at(x, u.y)]) u.x = x
  else if (mask[at(u.x, y)]) u.y = y
}
function walk(g, u, target, range) {
  const dist = distance(u, target)
  if (dist <= range) return true
  const mask = grid(g)
  let tx = target.x,
    ty = target.y
  let path = false
  for (let k = 0.35; k < dist - Math.min(1, range); k += 0.48) {
    if (!mask[at(u.x + ((tx - u.x) * k) / dist, u.y + ((ty - u.y) * k) / dist)]) {
      path = true
      break
    }
  }
  if (path) {
    const route = flow(g, target),
      i = at(u.x, u.y)
    let best = Infinity
    for (const d of dirs) {
      const j = i + d
      if (!edge(mask, i, d)) continue
      const x = (j % W) + 0.5,
        y = Math.floor(j / W) + 0.5
      const cost =
        route[j] * 4 + Math.hypot(target.x - x, target.y - y) + 0.22 * Math.hypot(u.x - x, u.y - y)
      if (cost < best) {
        best = cost
        tx = x
        ty = y
      }
    }
  }
  u.heading = Math.atan2(ty - u.y, tx - u.x)
  const speed = Math.min(kinds[u.type].speed / HZ, dist)
  moveBy(g, u, speed * Math.cos(u.heading), speed * Math.sin(u.heading))
  u.moving = true
  return false
}
function assignOre(g, u) {
  // Depleted deposits are remembered only after discovery.
  const mine = g.nodes
    .filter((n) => !g.exhausted[u.team].has(n.id))
    .sort((a, b) => distance(u, a) - distance(u, b))[0]
  u.order = mine ? { op: 'gather', target: mine.id } : null
}
function work(g, u, base) {
  const action = u.order
  if (action?.op === 'build') {
    const site = g.byId.get(action.target)
    if (!site) {
      u.order = null
      assignOre(g, u)
      return
    }
    if (walk(g, u, site, kinds[site.type].r + 1)) {
      if (
        !footprint(
          site.type,
          site.x,
          site.y,
          g.units.filter(
            (v) => v.id !== site.id && v.hp > 0 && v.team !== site.team && (v.done || v.progress),
          ),
          g.nodes,
        )
      ) {
        site.hp = 0
        invalidate(g)
        event(g, u.team, '施工位置被敌方占据', site)
        const bank = g.sides[u.team]
        bank.ore += kinds[site.type].cost
        bank.spent -= kinds[site.type].cost
        assignOre(g, u)
        return
      }
      site.builder = null
      site.progress = 1
      invalidate(g)
      u.order = null
      assignOre(g, u)
    }
  } else if (action?.op === 'gather') {
    if (u.cargo && base) {
      for (const b of g.units)
        if (b.team === u.team && b.type === 'relay' && b.done && distance(u, b) < distance(u, base))
          base = b
      if (walk(g, u, base, kinds[base.type].r + 0.95)) {
        const bank = g.sides[u.team]
        bank.ore += u.cargo
        bank.income += u.cargo
        u.cargo = 0
      }
    } else {
      const n = g.nodes[-action.target - 1]
      if (n.amount <= 0 && canSee([u], n)) {
        g.exhausted[u.team].add(n.id)
        assignOre(g, u)
        return
      }
      if (walk(g, u, n, 1.72)) {
        if (++u.mining >= 17) {
          u.cargo = Math.min(9, n.amount)
          n.amount -= u.cargo
          u.mining = 0
        }
      } else u.mining = 0
    }
  } else if (action?.op === 'move' && walk(g, u, action, 0.5)) u.order = null
}
function production(g, u, jobs) {
  const k = kinds[u.type]
  if (!u.done) {
    if (u.builder) {
      if (!g.byId.has(u.builder)) {
        u.hp = 0
        invalidate(g)
        event(g, u.team, '部署中断，建造者已损失', u)
      }
      return
    }
    u.progress++
    u.hp = Math.min(k.hp, u.hp + Math.ceil((k.hp * 0.88) / k.time))
    if (u.progress >= k.time) {
      u.done = true
      event(g, u.team, k.name + ' 完工', u)
    }
    return
  }
  const item = u.queue[0]
  if (!item || --item.left > 0) return
  u.queue.shift()
  jobs.push([u, item.type])
}
function produce(g, u, type) {
  const r = kinds[u.type].r + 1
  const map = grid(g)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + (u.team ? Math.PI : 0)
    const x = u.x + Math.cos(a) * r,
      y = u.y + Math.sin(a) * r
    if (!inside(x, y) || !map[at(x, y)]) continue
    const v = add(g, u.team, type, x, y)
    if (type === 'worker') assignOre(g, v)
    if (u.rally) v.order = { op: type === 'worker' ? 'move' : 'push', ...u.rally }
    event(g, u.team, kinds[type].name + ' 已出列', v)
    return
  }
}

function nearest(u, units, range) {
  let target = null,
    best = Infinity
  for (const v of units) {
    const d = distance(u, v) - kinds[v.type].r
    if (d > range) continue
    const priority = (kinds[v.type].power ? 0 : 2) + (v.type === 'core' ? -1.5 : 0)
    const score = d + priority
    if (score < best) {
      target = v
      best = score
    }
  }
  return target
}
function launch(g, u, v) {
  const k = kinds[u.type]
  const arc = u.type === 'mortar'
  const span = arc ? 8 : Math.max(1, Math.ceil(distance(u, v) * 0.29))
  g.shots.push({ x: u.x, y: u.y, tx: v.x, ty: v.y, id: v.id, team: u.team, type: u.type, span, left: span })
  u.cool = k.rate
  u.wind = null
}
function fight(g, u, enemies) {
  const k = kinds[u.type],
    cmd = u.order
  const locked = cmd?.op === 'attack' ? enemies.find((v) => v.id === cmd.target) : null
  if (locked) Object.assign(cmd, point(locked))
  else if (cmd?.op === 'attack') u.order = { op: 'push', ...point(cmd) }
  if (u.cool > 0) u.cool--
  if (cmd?.op === 'move') {
    if (walk(g, u, cmd, 0.48)) u.order = null
    return
  }
  if (u.wind) {
    const v = enemies.find((t) => t.id === u.wind.id)
    if (v && distance(u, v) <= k.range + kinds[v.type].r + 0.2) {
      if (--u.wind.left <= 0) launch(g, u, v)
      return
    }
    u.wind = null
  }
  const target = locked || nearest(u, enemies, k.range + (cmd?.op === 'push' ? 2.7 : 0))
  if (target) {
    u.heading = Math.atan2(target.y - u.y, target.x - u.x)
    u.mark = target.id
    const range = k.range + kinds[target.type].r
    if (distance(u, target) > range) {
      if (k.speed) walk(g, u, target, range - 0.05)
    } else if (!u.cool) u.wind = { id: target.id, left: k.wind }
  } else if (cmd && walk(g, u, cmd, 0.6)) u.order = null
}
function settle(g) {
  const damage = new Map()
  for (const q of g.shots) {
    const v = g.byId.get(q.id),
      arc = q.type === 'mortar'
    if (v && !arc) {
      q.tx = v.x
      q.ty = v.y
    }
    if (--q.left > 0) continue
    const center = { x: q.tx, y: q.ty }
    for (const hit of arc ? g.units : v ? [v] : []) {
      if (hit.team === q.team || (arc && distance(center, hit) > 1.85 + kinds[hit.type].r * 0.6)) continue
      const bonus =
        arc && kinds[hit.type].building ? 1.55 : q.type === 'scout' && hit.type === 'worker' ? 1.5 : 1
      const value = Math.round(kinds[q.type].power * bonus)
      damage.set(hit, (damage.get(hit) || 0) + value)
    }
    g.effects.push({ ...center, tick: g.tick, kind: arc ? 'blast' : 'spark' })
  }
  g.shots = g.shots.filter((s) => s.left > 0)
  for (const [v, d] of damage) {
    v.hp -= d
    if (v.type === 'core' && g.tick - v.lastHit > 40) event(g, v.team, '指挥枢纽遭到攻击', v)
    v.lastHit = g.tick
    if (v.hp <= 0) {
      g.effects.push({ ...point(v), tick: g.tick, kind: kinds[v.type].building ? 'ruin' : 'wreck' })
      if (kinds[v.type].building) {
        invalidate(g)
        event(g, v.team, kinds[v.type].name + ' 已被摧毁', v)
      }
      g.sides[1 - v.team].kills++
      g.sides[v.team].lost++
    }
  }
}
function separate(g) {
  const units = g.units.filter((u) => kinds[u.type].speed)
  for (let i = 0; i < units.length; i++)
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i],
        b = units[j]
      const dx = b.x - a.x,
        dy = b.y - a.y
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) continue
      const min = (kinds[a.type].r + kinds[b.type].r) * 0.98
      const d = Math.hypot(dx, dy)
      if (d >= min) continue
      const k = Math.min(0.22, (min - d) * 0.47),
        x = d ? (k * dx) / d : k,
        y = d ? (k * dy) / d : 0
      moveBy(g, a, -x, -y)
      moveBy(g, b, x, y)
    }
}
export function step(g) {
  if (g.end) return
  g.tick++
  if (g.tick % HZ === 0) for (const s of g.sides) s.issued = 0
  g.effects = g.effects.filter(
    (f) => g.tick - f.tick < (f.kind === 'ruin' ? 120 : f.kind === 'wreck' ? 26 : 8),
  )
  g.byId = new Map(g.units.map((u) => [u.id, u]))
  const soldiers = [owned(g, 0), owned(g, 1)]
  const bases = soldiers.map((list) => list.find((u) => u.type === 'core'))
  for (let s = 0; s < 2; s++)
    for (const n of g.nodes) if (!n.amount && canSee(soldiers[s], n)) g.exhausted[s].add(n.id)
  const spotted = soldiers.map((list, i) => soldiers[1 - i].filter((u) => canSee(list, u)))
  const jobs = []
  for (const u of g.units) {
    u.moving = false
    u.mark = null
    if (kinds[u.type].building) production(g, u, jobs)
    if (!u.done) continue
    if (u.type === 'worker') work(g, u, bases[u.team])
    else if (kinds[u.type].power) fight(g, u, spotted[u.team])
  }
  separate(g)
  settle(g)
  g.units = g.units.filter((u) => u.hp > 0)
  for (const [u, type] of jobs) if (u.hp > 0) produce(g, u, type)
  const alive = bases.map((v) => v.hp > 0)
  if (!alive[0] || !alive[1]) g.end = { winner: alive[0] ? 0 : alive[1] ? 1 : null, reason: 'core' }
  else if (g.tick >= LIMIT) g.end = { winner: null, reason: 'time' }
}
// A replay is driven by accepted player inputs, with no bot or remote calls.
export function playback(seed, log) {
  const g = match(seed)
  let cursor = 0
  function advance() {
    if (g.end) return
    while (log[cursor]?.tick === g.tick) {
      const entry = log[cursor++]
      const reason = issue(g, entry.s, entry.action)
      if (reason) throw Error(reason)
    }
    step(g)
  }
  return { world: g, advance }
}
export function replay(seed, log, tick) {
  const { world, advance } = playback(seed, log)
  while (world.tick < tick && !world.end) advance()
  return world
}
