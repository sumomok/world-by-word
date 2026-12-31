import { SPAWNS, BRIDGES, kinds, distance, footprint, canSee, army } from './rules.js'

// One process per competitor is not required for these first-party policies.
// There is no reference to the match or opponent in this module.
const byDist = (p) => (a, b) => distance(p, a) - distance(p, b)
const ids = (group) => group.map((u) => u.id)
const point = (p) => ({ x: p.x, y: p.y })

export function player(side, style, seed) {
  const home = SPAWNS[side],
    enemy = SPAWNS[1 - side],
    sign = side ? -1 : 1
  const rel = (x, y) => ({ x: home.x + sign * x, y: home.y + sign * y })
  const opener = style === '突袭',
    heavy = style === '重装'
  // Paired seeds keep the lane relative to home and exchange opening
  // variations, so a smaller early-wave threshold doesn't favor one seat.
  const pair = Math.floor(seed / 2)
  const mainBridge = (pair + side + (heavy ? 1 : 0)) % 2
  const variant = (pair * 7919 + ((side ^ seed % 2) + 3) * 677) % 13
  const forward = (v) => v.nodes[4 + side + (variant % 2) * 2]
  let expandTime = 0
  let sawForge = false
  let phase = 0,
    lastContact = -500,
    lastWave = -600,
    scout = 0,
    raid = 0,
    plans = 0,
    lastDefense = -60
  const committed = new Set()
  const known = new Map()
  let order = '布置矿线'
  function decide(v) {
    const us = v.units.filter((u) => u.team === side),
      seen = v.units.filter((u) => u.team !== side)
    const count = (type) => us.filter((u) => u.type === type).length
    const units = (type) => us.filter((u) => u.type === type && u.done)
    const core = units('core')[0],
      workers = units('worker'),
      force = us.filter(army)
    const bank = v.sides[side],
      t = v.tick
    const cmds = []
    let ore = bank.ore,
      room = bank.cap - bank.pop
    if (!core) return []
    for (const [id, k] of known) {
      if (!seen.some((u) => u.id === id) && (canSee(us, k) || (!kinds[k.type].building && t - k.tick > 90)))
        known.delete(id)
    }
    for (const u of seen) known.set(u.id, { ...u, tick: t })
    const near = seen.filter((u) => distance(u, home) < 15 && army(u)).sort(byDist(core))
    if (near.length) lastContact = t
    const threat = near.length > 0
    const free = workers.filter((u) => u.order?.op !== 'build')
    const build = (type, spots) => {
      if (kinds[type].cost > ore || !free.length) return false
      for (const [x, y] of spots) {
        const p = rel(x, y)
        if (
          !canSee(us, p) ||
          !footprint(type, p.x, p.y, v.units, v.nodes) ||
          (type !== 'relay' && !us.some((u) => u.done && kinds[u.type].building && distance(u, p) < 13))
        )
          continue
        const worker = free.sort(byDist(p)).shift()
        cmds.push({ op: 'build', type, ids: [worker.id], ...p })
        ore -= kinds[type].cost
        return true
      }
      return false
    }
    const train = (u, type, save = 0) => {
      const k = kinds[type]
      if (!u || u.queue.length || ore < k.cost + save || room < k.pop) return false
      cmds.push({ op: 'train', type, ids: [u.id] })
      ore -= k.cost
      room -= k.pop
      return true
    }
    const supply = [
      [0, 6],
      [-4, 8],
      [4, 8],
      [0, -9],
      [4, -10],
      [-5, -9],
      [-8, 9],
      [7, -2],
    ]
    const workshops = [
      [4, 4],
      [1, -5],
      [-5, -5],
      [7, -5],
      [7, 6],
    ]
    const towers = [
      [8, -1],
      [5, -5],
      [9, 5],
      [-2, -4],
    ]
    const camps = [
      [4, -3],
      [5, 1],
      [7, 3],
      [0, -5],
    ]
    if (seen.some((u) => ['forge', 'tank', 'mortar'].includes(u.type))) sawForge = true
    const needForge =
      units('camp').length && !count('forge') && (heavy || sawForge || t > (opener ? 300 : 305))
    const needTower = units('camp').length && !count('tower') && (threat || (!heavy && !opener) || t > 760)
    let save = 0
    const mine = forward(v)
    const homeOre = v.nodes.filter((n) => distance(n, home) < 10).reduce((v, n) => v + (n.amount || 0), 0)
    const expanding = workers.filter((u) => u.order?.op === 'gather' && u.order.target === mine.id)
    if (
      !threat &&
      homeOre < (opener ? 1200 : 990) + variant * 35 &&
      t - expandTime > 85 &&
      !expanding.length &&
      homeOre > 0 &&
      free.length > 3
    ) {
      const pioneers = free.sort(byDist(mine)).splice(0, 2)
      cmds.push({ op: 'gather', target: mine.id, ids: ids(pioneers) })
      expandTime = t
    }
    const postX = (mine.x - home.x) * sign - 3,
      postY = (mine.y - home.y) * sign
    const putRelay =
      expanding.length > 0 && canSee(us, mine) && !count('relay') && ore >= 90 && t - expandTime > 21

    if (!count('camp')) build('camp', camps)
    else if (
      putRelay &&
      build('relay', [
        [postX, postY],
        [postX, postY - 2],
        [postX, postY + 2],
      ])
    )
      expandTime = t
    else if (room <= 4 && bank.cap < 62 && count('grid') === units('grid').length) {
      if (!build('grid', supply)) save = 60
    } else if (needTower && (!opener || !needForge)) {
      if (!build('tower', towers) && !threat) save = 80
    } else if (needForge) {
      if (!build('forge', workshops)) save = heavy || sawForge ? 155 : 115
    } else if (t > 520 && count('camp') < 2 && ore > 170) build('camp', camps)
    else if (ore > 225 && count('tower') < (!opener && !heavy ? 3 : 2) && t > 590) build('tower', towers)
    else if (ore > 310 && count('forge') < 2 && t > 790) build('forge', workshops)
    if (workers.length < (opener && t < 250 ? 8 : 9) && (workers.length < 3 || ore >= 90))
      train(core, 'worker', workers.length < 6 ? 0 : save)
    for (const u of units('forge')) {
      const type =
        count('tank') > 0 &&
        (count('mortar') < Math.ceil(count('tank') / 2) ||
          ([...known.values()].some((x) => x.type === 'tower') && count('mortar') < 3))
          ? 'mortar'
          : 'tank'
      if (!train(u, type, save) && !u.queue.length && !threat && count('rifle') >= 3)
        save = Math.max(save, kinds[type].cost)
    }
    for (const u of units('camp'))
      train(u, opener && count('scout') < 1 && count('rifle') >= 2 && t < 650 ? 'scout' : 'rifle', save)

    const send = (group, op, target) => {
      if (group.length) cmds.push({ op, ids: ids(group), ...point(target) })
    }
    const vanguard = force.find((u) => u.id === scout)
    if (phase === 0) {
      const unit = force.find((u) => u.type === 'scout')
      if (unit) {
        scout = unit.id
        send([unit], 'move', { x: 40, y: BRIDGES[mainBridge] })
        phase = 1
        order = '侦察' + (mainBridge ? '南桥' : '北桥')
      }
    } else if (phase === 1 && vanguard && Math.abs(vanguard.x - 40) < 2) {
      send([vanguard], 'push', { x: enemy.x - 9 * sign, y: enemy.y + (mainBridge ? 5 : -5) })
      phase = 2
    }
    // Avoid overwriting the scout's approach or the chosen bridge within
    // the same decision. Only retask a unit after a fresh observation.
    const available = (u) => !cmds.some((a) => a.ids.includes(u.id))
    const guard = force.filter((u) => !committed.has(u.id) && available(u))
    if (threat && t - lastDefense >= 16) {
      const counter = force
        .filter(available)
        .filter((u) => distance(u, home) < 19 || near.length > guard.length + 2 || core.hp < 650)
      for (const u of counter) committed.delete(u.id)
      if (counter.length) cmds.push({ op: 'attack', ids: ids(counter), target: near[0].id })
      order = '回防 · 截击入侵'
      lastDefense = t
    } else if (!threat) {
      const grouped = guard.filter((u) => u.id !== scout || phase > 1 || t > 140)
      const countReady = grouped.reduce((v, u) => v + kinds[u.type].pop, 0)
      const goal = (opener ? (t > 500 ? 13 : 8) : heavy ? 15 : 17) + (variant % 5) - 2
      const enough =
        countReady >= goal ||
        (countReady >= 5 && t - lastWave > (opener && t > 500 ? 350 : 270) && t > 230) ||
        (t > 1730 && countReady > 0)
      if (grouped.length && enough && t - lastWave > 65) {
        const contacts = [...known.values()].filter((u) => army(u) && Math.abs(u.x - 40) < 20)
        let route = (mainBridge + raid++) % 2
        if (
          contacts.length > 2 &&
          contacts.filter((c) => Math.abs(c.y - BRIDGES[route]) < 9).length >= contacts.length / 2
        )
          route = 1 - route
        send(grouped, 'push', { x: 40 + 5 * sign, y: BRIDGES[route] })
        for (const u of grouped) committed.add(u.id)
        order = (route ? '南桥' : '北桥') + ' · 集结推进'
        lastWave = t
      } else if (t - lastContact === 5 || t - lastDefense === 20) order = '整编增援'
    }
    const strike = force.filter((u) => committed.has(u.id) && available(u))
    const crossed = strike.filter((u) => (u.x - 40) * sign > 3.5 || !u.order)
    if (crossed.length && t - plans >= 10) {
      const exposed = seen.filter((u) => u.type === 'worker').sort(byDist(crossed[0]))[0]
      const turret = seen.filter((u) => u.type === 'tower').sort(byDist(crossed[0]))[0]
      const forwardCamp = [...known.values()].find(
        (u) => u.type === 'relay' && distance(crossed[0], u) < 20,
      )
      // Scouts alternate between the two far deposits. They
      // only focus a worker when it actually enters friendly vision.
      const raiders = opener ? crossed.filter((u) => u.type === 'scout') : []
      const outer = v.nodes.filter((n) => (n.x - 40) * sign > 0 && distance(n, enemy) > 10)
      const skirt = outer.sort(byDist(crossed[0]))[0]
      if (raiders.length) {
        if (exposed) {
          const hunters = raiders.filter((u) => u.order?.target !== exposed.id)
          if (hunters.length) cmds.push({ op: 'attack', ids: ids(hunters), target: exposed.id })
        } else {
          const sweep = raiders.filter((u) => !u.order || u.order.x === 40 + 5 * sign)
          const flank = sweep.filter((u) => distance(u, skirt) > 3)
          send(flank, 'push', skirt)
          send(
            sweep.filter((u) => !flank.includes(u)),
            'push',
            outer[1],
          )
        }
      }
      const aim =
        opener && exposed && distance(exposed, crossed[0]) < 10 ? exposed : forwardCamp || turret || enemy
      const group = crossed
        .filter((u) => !raiders.includes(u))
        .filter((u) => !u.order || distance(u.order, aim) > 1.5 || u.order.op !== 'push')
      if (group.length) send(group, 'push', aim)
      if (!threat)
        order = raiders.length
          ? '游击外矿'
          : aim === enemy
            ? '压向指挥枢纽'
            : aim === turret
              ? '拔除哨戒炮'
              : aim === forwardCamp
                ? '切断前线矿站'
                : '袭扰采集艇'
      plans = t
    }
    // Rejoin the offensive after a retreat even if the first rally order was delayed.
    const idle = strike.filter((u) => !u.order && sign * (u.x - 40) < 3.5 && available(u))
    if (idle.length) send(idle, 'push', enemy)
    return cmds.slice(0, 5 - bank.issued)
  }
  return { decide, intent: () => order }
}
