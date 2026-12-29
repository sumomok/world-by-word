// Blueprints are data-only recipes. Do not serialize world state, commands, or model text.
import { design, title } from './engine.js'
import { crossing, stationTitle } from './river.js'
import { simulate } from './planner.js'

export function readDrawing(item) {
  if (!item || item.version !== 1 || !['bridge', 'gate'].includes(item.kind))
    throw new Error('无法识别这张图纸')
  const name = typeof item.name === 'string' ? item.name.trim() : ''
  if (!name || name.length > 32 || /[\u0000-\u001f]/u.test(name))
    throw new Error('请输入 1 到 32 个字符的名称')
  const { kind, station, cart, boat } = item
  if (typeof cart !== 'boolean' || typeof boat !== 'boolean') throw new Error('通行条件不完整')
  if (kind === 'bridge') crossing(station)
  else if (station !== null || cart || boat) throw new Error('水门图纸不能包含桥梁参数')
  return { version: 1, kind, name, station, cart, boat }
}
export function draw(world, kind, name) {
  const site = world[kind]
  if (!site?.verified || !site.built || !site.plan) throw new Error('只有验收通过的设施才能记录图纸')
  return readDrawing({
    version: 1,
    kind,
    name,
    station: kind === 'bridge' ? world.station : null,
    cart: site.plan.cart,
    boat: site.plan.boat,
  })
}
export function describe(input) {
  const d = readDrawing(input)
  const width = d.kind === 'gate' ? 6 : crossing(d.station).width
  const origin = d.kind === 'gate' ? '上游闸址' : stationTitle(d.station)
  const recipe = design(d.kind, { width }, d)
  return { width, origin, recipe, type: title(d.kind, recipe) }
}
export function estimate(world, input, protect = false) {
  const d = readDrawing(input),
    site = world[d.kind]
  const original = describe(d)
  const options = { cart: d.cart, boat: d.boat, protect: !!(protect || site.plan?.protect) }
  const recipe = design(d.kind, site, options)
  const extra = recipe.wood - original.recipe.wood
  const need = site.placed ? 0 : Math.max(0, recipe.wood - site.stock - site.delivered)
  const cut = Math.max(0, need - world.salvage)
  const shortage = Math.max(0, cut - (options.protect ? 0 : world.forest))
  const stoneShort = site.placed ? 0 : Math.max(0, recipe.stone - world.stone)
  const detail = { recipe, original, extra, cut, shortage, stoneShort }
  if (site.verified) return { ...detail, reason: '工地已有验收通过的设施。复建前请手动拆除。' }
  if (site.placed && (d.cart !== site.plan.cart || d.boat !== site.plan.boat))
    return { ...detail, reason: '已安放部件与图纸不符，请先手动回收。' }
  if (shortage || stoneShort)
    return {
      ...detail,
      reason:
        [
          shortage && '还差 ' + shortage + ' 份' + (options.protect ? '旧木' : '木料'),
          stoneShort && '还差 ' + stoneShort + ' 份石料',
        ]
          .filter(Boolean)
          .join('，') + '。',
    }
  const action = { id: d.kind === 'gate' ? 'build-water-gate' : 'build-bridge', kind: d.kind, options }
  const result = simulate(
    world,
    { summary: '按图复建', actions: [action] },
    { protect: options.protect },
  )
  return { ...detail, ...result }
}
