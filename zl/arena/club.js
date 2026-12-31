// The club owns identity and immutable versions. A battlefield supplies the rule set.
import { DEFAULT, simulate, firstDifference } from './sim.js'
import { names, lanes } from '../duel/engine.js'
export const rules = 'chengtang-g0.1'
export const attributes = {
  reserve: ['增援阈值', '最弱河口完整度达到或低于此值时，向下一关预置兵力。0 表示不派援军。'],
  brace: ['加固阈值', '完整度不高于阈值时，优先加固危险河口。预置和反夺优先，常规加固仍可触发。'],
  sortie: ['出击意愿', '数值越高，越愿意消耗己方补给主动出击。0 表示从不出击。'],
  priority: ['重点防线', '加强这道防线的防守意愿，调整提前驻军的上限。'],
  reclaim: ['反夺失地', '允许在失守后短时间内消耗预备队，尝试夺回前一道城墙。'],
}
export const keys = Object.keys(attributes)
export function valueOfKey(key, value) {
  return key === 'priority'
    ? names[value]
    : key === 'reclaim'
      ? value
        ? '允许'
        : '禁止'
      : value + (key === 'sortie' ? ' / 100' : '%')
}
export function orderName(a) {
  if (!a) return '准备迎战'
  const lane = lanes[a.lane] || ''
  return {
    brace: '加固' + lane,
    reserve: '增援' + names[a.wall + 1],
    sally: '主动出击',
    hold: '按兵不动',
    reclaim: '反夺' + names[a.wall - 1],
    spread: '分散压制',
    focus: '集中突破' + lane,
    wait: '蓄势待潮',
  }[a.type]
}
export function createClub() {
  const player = (name, style, config) => ({
    name,
    style,
    active: 0,
    versions: [{ id: 0, parent: null, label: '初始战术', config: { ...config } }],
    history: [],
    challenges: [],
  })
  return {
    rules,
    selected: 0,
    players: [
      player('沈听澜', '稳守反击', DEFAULT),
      player('韩峥', '主动截击', { ...DEFAULT, sortie: 85, reserve: 20, brace: 25, priority: 0 }),
    ],
  }
}
export function validConfig(c) {
  return (
    c &&
    Object.keys(c).length === keys.length &&
    keys.every((k) =>
      k === 'reclaim'
        ? typeof c[k] === 'boolean'
        : Number.isInteger(c[k]) && c[k] >= 0 && c[k] <= (k === 'priority' ? 2 : 100),
    )
  )
}
export function restoreClub(raw) {
  if (!raw) return createClub()
  const c = JSON.parse(raw)
  if (
    c.rules !== rules ||
    ![0, 1].includes(c.selected) ||
    c.players?.length !== 2 ||
    !c.players.every(
      (p) =>
        Number.isInteger(p.active) &&
        p.versions[p.active] &&
        typeof p.name === 'string' &&
        Array.isArray(p.history) &&
        Array.isArray(p.challenges) &&
        p.versions.every(
          (v, i) =>
            v.id === i &&
            validConfig(v.config) &&
            (!i || (Number.isInteger(v.parent) && v.parent >= 0 && v.parent < i)),
        ),
    )
  )
    throw Error('档案格式不兼容')
  return c
}
export function differences(a, b) {
  return keys.filter((k) => a[k] !== b[k])
}
export function fork(player, parent, config, label, scenario, training = null) {
  const base = player.versions[parent]
  if (!base || !validConfig(config) || differences(base.config, config).length !== 1)
    throw Error('每次只训练一项有变化的战术')
  const v = {
    id: player.versions.length,
    parent,
    label,
    config: { ...config },
    scenario: { ...scenario },
    training,
    created: Date.now(),
  }
  player.versions.push(v)
  return v
}
export function record(player, id, scenario, match) {
  const log = {
    id,
    scenario: { ...scenario },
    winner: match.winner,
    turns: match.turns,
    reason: match.reason,
    time: Date.now(),
  }
  player.history.unshift(log)
  player.history.length = Math.min(150, player.history.length)
}
export function checkpoints(match) {
  const out = []
  for (const f of match.frames.slice(1)) {
    // One tide can both send the first reserves and cost a wall.
    const labels = []
    if (f.tick === match.firstReserve) labels.push('首次增援')
    if (f.last.event === 'breach') labels.push('失守')
    if (f.last.event === 'reclaim') labels.push('收复')
    if (f.result) labels.push('终局')
    if (labels.length) out.push({ t: f.tick, label: labels.join(' · ') })
  }
  return out
}
export const score = (m) => (m.winner === 'defend' ? '守城成功' : '城防失守')
export const outcome = (m) =>
  ({ time: '守到最后一潮', supply: '敌方补给不足', core: '第三道防线被突破' })[m.reason]

// A blinded observer never sees names, results, explanations or identifying versions.
// We only use questions where the two policies actually took different actions.
export function blindPairs(oldV, newV, other, origin, random = Math.random) {
  const scenarios = []
  for (let a = 0; a < 3; a++)
    for (let seed = 0; seed < 8; seed++)
      if (a !== origin.attack || seed !== origin.seed) scenarios.push({ attack: a, seed })
  for (let i = scenarios.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[scenarios[i], scenarios[j]] = [scenarios[j], scenarios[i]]
  }
  scenarios.sort((a, b) => Number(a.attack === origin.attack) - Number(b.attack === origin.attack))
  const pairs = []
  for (const opponent of [oldV, other]) {
    for (const scene of scenarios) {
      if (pairs.some((p) => p.scene === scene)) continue
      const a = simulate(newV.config, scene),
        b = simulate(opponent.config, scene)
      const t = firstDifference(a, b)
      if (!t) continue
      const side = random() < 0.5 ? 0 : 1
      pairs.push({ scene, t, side, frames: side ? [b.frames, a.frames] : [a.frames, b.frames] })
      break
    }
    if (!pairs.length) break
  }
  return pairs
}
