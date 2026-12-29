import { sweepPier } from './pier-trial.js'
import { checkMass, bridgeRecipe, trial, benchAt, checkCrossing } from './workbench.js'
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
  const drawing = { version: 1, kind, name, station, cart, boat }
  if (item.components !== undefined) {
    if (kind !== 'bridge') throw new Error('水门图纸不能包含桥梁部件')
    const recipe = bridgeRecipe(crossing(station).width, item.components)
    if (recipe.cart !== cart || recipe.boat !== boat) throw new Error('部件图纸通行条件不匹配')
    drawing.components = recipe.components
  }
  return drawing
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
    components: site.plan.components,
  })
}
export function describe(input) {
  const d = readDrawing(input)
  const width = d.kind === 'gate' ? 6 : crossing(d.station).width
  const origin = d.kind === 'gate' ? '上游闸址' : stationTitle(d.station)
  const recipe = design(d.kind, { width }, d)
  return { width, origin, recipe, type: title(d.kind, recipe) }
}
// A custom pier is anchored to the nearer bank. If centred, follow the
// new centre. A legacy drawing has no explicit joint and stays automatic.
export function componentsAt(drawing, width) {
  const parts = drawing.components
  if (parts?.pierAt === undefined) return parts
  const original = crossing(drawing.station).width
  const left = parts.pierAt,
    right = original - left
  const pierAt = left === right ? Math.floor(width / 2) : left < right ? left : width - right
  return { ...parts, pierAt }
}
export function estimate(world, input, protect = false) {
  const d = readDrawing(input),
    site = world[d.kind]
  const original = describe(d)
  const options = { cart: d.cart, boat: d.boat, protect: !!(protect || site.plan?.protect) }
  const components = componentsAt(d, site.width)
  const recipe = design(d.kind, site, { ...options, components })
  const extra = recipe.wood - original.recipe.wood
  const need = site.placed ? 0 : Math.max(0, recipe.wood - site.stock - site.delivered)
  const cut = Math.max(0, need - world.salvage)
  const shortage = Math.max(0, cut - (options.protect ? 0 : world.forest))
  const stoneShort = site.placed ? 0 : Math.max(0, recipe.stone - world.stone)
  const detail = { recipe, original, extra, cut, shortage, stoneShort }
  if (d.components && ((d.cart && !recipe.cart) || (d.boat && !recipe.boat)))
    return {
      ...detail,
      reason:
        '原部件在新桥址无法保持' +
        (d.cart && !recipe.cart ? '货车承重' : '通船宽度') +
        '，请在实验台调整。',
    }
  if (
    site.plan &&
    (site.plan.components || d.components) &&
    JSON.stringify(site.plan.components) !== JSON.stringify(components)
  )
    return { ...detail, reason: '已有不同的工程方案，请先手动回收。' }
  if (site.verified) return { ...detail, reason: '工地已有验收通过的设施。复建前请手动拆除。' }
  if (site.placed && (recipe.cart !== site.plan.cart || recipe.boat !== site.plan.boat))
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
    { protect: options.protect, components },
  )
  return { ...detail, ...result }
}

export function commission(world, parts, protect = false, kg, limits) {
  const test = trial(benchAt(world), parts, parts.pierAt)
  if (!test.walk) return { reason: '先铺满桥面，再预演正式施工。' }
  if (kg !== undefined) {
    const result = checkCrossing(test, parts, kg, limits)
    if (!result.ok) return { reason: result.failures.join('') + ' 请调整部件或试载目标。' }
  }
  const { beam, pier, raised } = parts
  return estimate(
    world,
    {
      version: 1,
      name: '实验台试搭',
      kind: 'bridge',
      station: world.station,
      cart: test.cart,
      boat: test.boat,
      components: { beam, pier, raised, pierAt: parts.pierAt },
    },
    protect,
  )
}

// Always rebuild the sample from inputs. No UI result can grant materials,
// clearance or capacity, and this path never permits logging.
export function commissionPier(world, request, limits = {}) {
  const sample = sweepPier(benchAt(world), request)
  const position = sample.positions.find((row) => row.left === request.pierAt)
  if (!position) throw new Error('请选择两岸之间的有效墩位。')
  if (limits.minimum !== undefined && position.result.load < checkMass(limits.minimum))
    return { reason: '承重不足，原目标至少需要 ' + limits.minimum + ' kg。' }
  return commission(world, { ...sample.parts, pierAt: position.left }, true, request.kg, limits)
}
