import { initial, design, validateStation, title, passage } from './engine.js'
import { gateState, capacity } from './gate.js'
import { stationTitle } from './river.js'

function check(ok, message = '存档格式无效') {
  if (!ok) throw new Error(message)
}
function integer(value) {
  check(Number.isSafeInteger(value) && value >= 0)
  return value
}
function flag(value) {
  check(typeof value === 'boolean')
  return value
}
function readSite(source, kind) {
  const site = {
    width: integer(source.width),
    stock: integer(source.stock),
    delivered: integer(source.delivered),
    plan: null,
  }
  for (const name of ['terrain', 'surveyed', 'dug', 'placed', 'joined', 'built', 'verified'])
    site[name] = flag(source[name])
  if (kind === 'gate') {
    check(site.width === capacity)
    site.boards = integer(source.boards)
  }
  if (source.plan !== null) {
    check(site.terrain && site.surveyed, '缺少勘测记录')
    const recipe = design(kind, site, source.plan)
    for (const [name, value] of Object.entries(recipe)) {
      if (name !== 'components') check(source.plan[name] === value, '工地配方或载荷不符')
    }
    site.plan = recipe
  }
  check(!(site.dug || site.delivered || site.stock) || site.plan, '备料前应先规划')
  check(!site.placed || (site.dug && !site.delivered), '材料尚未放置或重复入账')
  for (const [stage, prior] of [
    ['joined', 'placed'],
    ['built', 'joined'],
    ['verified', 'built'],
  ])
    check(!site[stage] || site[prior], '施工记录缺少前置步骤')
  return site
}

// Read only game parameters. Recompute all recipes, including component capacities.
// A checkpoint never contains a conversation, queued command or nested checkpoint.
export function readWorld(value) {
  const old = validateStation(value)
  const w = {
    revision: integer(old.revision),
    forest: integer(old.forest),
    salvage: integer(old.salvage),
    stone: integer(old.stone),
    observed: flag(old.observed),
    station: old.station,
    opened: flag(old.opened),
    bridge: readSite(old.bridge, 'bridge'),
    gate: readSite(old.gate, 'gate'),
  }
  const base = initial()
  check(!w.opened || w.gate.verified, '水门尚未验收')
  const held = (site) => site.stock + site.delivered
  const wood =
    w.forest +
    w.salvage +
    held(w.bridge) +
    held(w.gate) +
    (w.bridge.placed ? w.bridge.plan.wood : 0) +
    w.gate.boards
  const stone =
    w.stone + (w.bridge.placed ? w.bridge.plan.stone : 0) + (w.gate.placed ? w.gate.plan.stone : 0)
  check(
    w.forest <= base.forest && wood === base.forest + base.salvage && stone === base.stone,
    '木石总量与河谷初始库存不符',
  )
  return w
}

export function checkpoint({ w, kind }, label) {
  check(kind === 'bridge' || kind === 'gate')
  const name = typeof label === 'string' ? label.trim() : ''
  check(name && name.length <= 32 && !/[\u0000-\u001f]/.test(name), '请输入 1 至 32 个字符的存档名')
  return { version: 1, name, kind, w: readWorld(w) }
}
export function readPoint(value) {
  check(value?.version === 1, '存档版本不支持')
  return checkpoint(value, value.name)
}
export function restore(state, item) {
  const { w, kind } = readPoint(item)
  const returnPoint = checkpoint(state, '上次切换前')
  w.revision = integer(Math.max(state.w.revision, w.revision) + 1)
  return { w, kind, returnPoint, history: ['恢复河谷 · ' + stationTitle(w.station)] }
}
function progress(s) {
  if (s.verified) return '已验收'
  if (s.built) return '待验收'
  if (s.joined) return '已连接'
  if (s.placed) return '已安放'
  if (s.dug) return '已开挖'
  if (s.delivered) return '已送达'
  if (s.stock) return '已备料'
  if (s.plan) return '已制图'
  return s.terrain || s.surveyed ? '勘测中' : '未开工'
}
export function overview(w) {
  const { bridge, gate } = w
  const bridgeName = bridge.plan ? title('bridge', bridge.plan) + ' · ' : ''
  const flow = gateState(w)
  const routes = bridge.verified
    ? ['行人', passage(w, 'cart').ok && '货车', passage(w, 'boat').ok && '小船']
        .filter(Boolean)
        .join('、')
    : '未开放'
  return {
    桥址: stationTitle(w.station) + ' · ' + bridge.width + ' 米',
    桥梁: bridgeName + progress(bridge),
    水门: gate.built
      ? flow.label + ' · ' + flow.count + ' 块' + (gate.verified ? '' : ' · 待验收')
      : progress(gate),
    通行: routes,
    林木: w.forest,
    旧木: w.salvage,
    石料: w.stone,
    工地备木: bridge.stock + bridge.delivered + gate.stock + gate.delivered,
  }
}
