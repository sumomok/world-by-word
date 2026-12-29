import { requestedMass, boatRequired, excludesPier, excludesBeam } from './load-order.js'
import { siteIntent } from './site-order.js'
import { mentionsBoards } from './board-order.js'
import { passage } from './engine.js'
import { fitDrawing } from './drawing-fit.js'
import { stationTitle } from './river.js'

// A typed weight gets a read-only comparison before any site or component
// choice. Only the player can select a site and commission the trial bridge.
export function loadOptions(world, goal) {
  const kg = requestedMass(goal)
  if (kg === undefined) return
  const boat = boatRequired(goal)
  const intent = siteIntent(goal)
  if (intent.named && (intent.station === null || (!intent.allowed && !intent.inquiry)))
    throw new Error('请指定一个 01 至 11 号桥址。')
  if (mentionsBoards(goal) || /开闸|关闸|拆除|拆掉|重置|水门|闸门/.test(goal))
    throw new Error('试载不会操作水门或拆除工程，请分开下达指令。')
  const site = intent.station ?? world.station
  const current = site === world.station
  const title = stationTitle(site)
  if (world.bridge.verified && current) {
    const load = passage(world, 'load', kg)
    const summary =
      title +
      ' · 现桥承重 ' +
      world.bridge.plan.load +
      ' kg。' +
      load.message +
      (boat ? ' ' + passage(world, 'boat').message : '')
    return { kg, summary }
  }
  if (kg > 1600) return { kg, summary: '总重 ' + kg + ' kg 超过所有部件桥的承重上限 1600 kg。' }
  const noPier = excludesPier(goal),
    noBeam = excludesBeam(goal)
  const fit = fitDrawing(
    world,
    { version: 1, kind: 'bridge', name: '试载', station: site, cart: false, boat },
    { load: kg, noPier, noBeam, movePier: true },
  )
  if (fit.locked) return { kg, summary: '已有工程占用桥址，无法重新试搭。请先验收或手动回收。' }
  const viable = fit.rows.filter((row) => row.count)
  const recommended = viable
    .slice()
    .sort((a, b) => a.detour - b.detour || a.variants[0].recipe.wood - b.variants[0].recipe.wood)[0]
  const chosen = fit.rows[site].variants[0]
  const r = chosen.recipe
  const where = chosen.parts ? site : recommended?.station
  const summary = [
    '试载 ' +
      kg +
      ' kg' +
      (boat ? ' · 通船' : '') +
      (noPier ? ' · 不设墩' : '') +
      (noBeam ? ' · 不加梁' : '') +
      ' · 仅用库存材料。',
    title +
      ' · ' +
      (chosen.parts
        ? '可承载 ' + r.load + ' kg，需 ' + r.wood + ' 木 / ' + r.stone + ' 石。'
        : chosen.reasons.join('，') + '。'),
    chosen.parts?.pierAt ? '桥墩距左岸 ' + chosen.parts.pierAt + ' 米，航道 ' + r.channel + ' 米。' : '',
    viable.length
      ? '可用桥址 ' + viable.map((row) => String(row.station + 1).padStart(2, '0')).join('、') + ' 号。'
      : '11 处桥址均无可用组合。',
    fit.closed ? '上游水门关闭，通船还需要开闸。' : '',
  ]
    .filter(Boolean)
    .join('\n')
  return {
    kg,
    summary,
    canPlan: current && !intent.named && goal.length <= 240,
    survey:
      where === undefined
        ? undefined
        : {
            station: intent.named ? site : where,
            load: kg,
            limits: { boat, noPier, noBeam },
            find: (n) => fit.rows[n].variants[0],
          },
  }
}
