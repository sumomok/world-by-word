// All water levels and damage are integral, with one simultaneous resolution
// per tide. Only the server holds the unredacted battle and the decision tape.
export const names = ['捍海关', '回澜郭', '镇潮府']
export const lanes = ['北汊', '中闸', '南渠']
export const roles = ['attack', 'defend']
export const limit = 36
export const stock = { attack: 136, defend: 94 }
const cost = { focus: 5, spread: 4, wait: 0, brace: 3, reserve: 6, sally: 4, reclaim: 13, hold: 0 }
export const integrity = (w) => Math.min(...w.hp)
const tide = (seed, turn) => [1, 2, 4, 5, 3, 1, 0, 0][(seed + turn) % 8]

export function createGame(seed = 7) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 999999) throw Error('种子超出范围')
  return {
    seed,
    tick: 0,
    front: 0,
    stock: { ...stock },
    charge: 0,
    reserve: 4,
    lastFall: -10,
    reclaimed: false,
    last: null,
    result: null,
    walls: names.map((name, i) => ({
      name,
      hp: [100, 100, 100],
      garrison: 1,
      slots: [0, 0, 0],
      water: [0, 0, 0],
      built: 0,
      capacity: 2 + Number(i === 2),
      flooded: false,
    })),
  }
}

// A finite, state-dependent schema. Equality is exact, including field names
// and types. Each order explicitly addresses the contour observed this turn.
export function legalActions(game, side) {
  if (!roles.includes(side) || game.result) return []
  const { front: wall, walls, tick, lastFall, reserve, reclaimed } = game
  const here = walls[wall],
    next = walls[wall + 1]
  const list = []
  function offer(type, lane) {
    if (cost[type] <= game.stock[side])
      list.push(lane === undefined ? { type, wall } : { type, wall, lane })
  }
  if (side === 'attack') {
    offer('wait')
    lanes.forEach((_, i) => offer('focus', i))
    offer('spread')
  } else {
    offer('hold')
    lanes.forEach((_, i) => offer('brace', i))
    if (reserve && next && next.garrison < 4) offer('reserve')
    offer('sally')
    if (reserve && wall > 0 && tick - lastFall < 3 && integrity(here) >= 70 && !reclaimed)
      offer('reclaim')
  }
  return list
}
export function validate(game, side, action) {
  const actions = legalActions(game, side)
  if (!action || typeof action !== 'object' || Array.isArray(action)) return '动作必须是 JSON 对象'
  if (!actions.length) return '对局已结束或阵营无效'
  if (action.wall !== game.front) return '只能对当前接敌的城墙下令'
  if (!actions.some((a) => a.type === action.type)) return '动作不可用，检查阵营、补给与时机'
  if (
    !actions.some(
      (a) =>
        Object.keys(a).length === Object.keys(action).length &&
        Object.keys(a).every((k) => Object.hasOwn(action, k) && action[k] === a[k]),
    )
  )
    return '字段或河口编号不符合动作枚举'
  return null
}

// No opponent orders, free-text logs, future garrisons, private reserve or seed
// enter the other socket. Impacts are public only after both orders resolve.
export function observe(g, side) {
  if (!roles.includes(side)) throw Error('阵营无效')
  return {
    side,
    tick: g.tick,
    limit,
    front: g.front,
    supply: g.stock[side],
    initial: stock[side],
    tide: tide(g.seed, g.tick),
    nextTide: tide(g.seed, g.tick + 1),
    ...(side === 'attack' ? { charge: g.charge } : { reserve: g.reserve, reclaimed: g.reclaimed }),
    walls: g.walls.map((w, i) => {
      const info = { name: w.name, fallen: w.flooded, attackable: !g.result && i === g.front }
      if (side === 'defend' || i <= g.front)
        Object.assign(info, { integrity: integrity(w), hp: [...w.hp], water: [...w.water] })
      if (side === 'defend')
        Object.assign(info, { garrison: w.garrison, slots: [...w.slots], capacity: w.capacity })
      return info
    }),
    last: structuredClone(g.last),
    result: structuredClone(g.result),
  }
}

export function step(g, attack, defend) {
  for (const [i, a] of [attack, defend].entries()) {
    const reason = validate(g, roles[i], a)
    if (reason) throw Error(reason)
  }
  const index = g.front,
    w = g.walls[index],
    next = g.walls[index + 1]
  const level = tide(g.seed, g.tick),
    a = attack.type,
    d = defend.type
  const impacts = [0, 0, 0],
    hit = attack.lane
  g.stock.attack -= cost[a]
  g.stock.defend -= cost[d]
  if (d === 'reserve') {
    next.garrison++
    g.reserve--
  }
  if (d === 'brace') {
    const i = defend.lane
    if (!w.slots[i] && w.built < w.capacity) {
      w.slots[i] = 3
      w.built++
    } else if (w.slots[i]) w.slots[i] = 3
    w.water[i] = Math.max(0, w.water[i] - 3)
  }
  // A sortie catches a waiting battery off guard. Dispersed waves screen it.
  if (d === 'sally')
    g.stock.attack = Math.max(0, g.stock.attack - (a === 'wait' ? 6 : a === 'focus' ? 2 : 1))
  for (let i = 0; i < 3; i++) {
    const braced = d === 'brace' && defend.lane === i
    const wet = a === 'spread' || hit === i
    const pulse = wet ? (a === 'spread' ? 8 + Math.floor(level / 2) : 17 + level + 5 * g.charge) : 0
    const barrier = (braced ? 7 : 0) + (w.slots[i] ? 2 : 0)
    const flow = wet ? Math.max(0, pulse + Math.floor(w.water[i] / 3) - barrier - w.garrison) : 0
    impacts[i] = Math.min(w.hp[i], flow)
    w.hp[i] -= impacts[i]
    w.water[i] = Math.min(
      12,
      Math.max(0, w.water[i] + (wet && flow ? (a === 'spread' ? 2 : 3) : -2)),
    )
    if (w.slots[i] > 0) {
      w.slots[i]--
      if (!w.slots[i]) w.built--
    }
  }
  if (a === 'spread') w.garrison = Math.max(0, w.garrison - 1)
  g.charge = a === 'wait' ? Math.min(2, g.charge + 1) : 0
  g.tick++
  let event = null
  // The breach takes precedence over a simultaneous counterstroke. No
  // overkill, stored wave or same-frame strike can bleed into the next ring.
  if (!integrity(w)) {
    w.flooded = true
    g.front++
    g.lastFall = g.tick
    if (next && w.garrison > 0) next.garrison = Math.min(4, next.garrison + 1)
    w.garrison = 0
    event = 'breach'
  } else if (d === 'reclaim') {
    const old = g.walls[--g.front]
    old.hp = old.hp.map((n) => Math.max(32, n))
    old.flooded = false
    old.water.fill(0)
    old.garrison = 1
    g.reclaimed = true
    g.reserve--
    event = 'reclaim'
  }
  g.last = { tick: g.tick, wall: index, tide: level, impacts, event, sortie: d === 'sally' }
  if (g.front === 3) g.result = { winner: 'attack', reason: 'core' }
  else if (g.stock.attack < cost.spread) g.result = { winner: 'defend', reason: 'supply' }
  else if (g.tick >= limit) g.result = { winner: 'defend', reason: 'time' }
  return g
}
