import { readDrawing, componentsAt } from './blueprints.js'
import { bridgeRecipe, fitPier, firstTrial, benchAt } from './workbench.js'
import { stations } from './river.js'
import { gateState } from './gate.js'

const flags = ['beam', 'pier', 'raised']

// Adapt the use of the drawing, not the old measurements. Trial inventory
// contains loose materials only, even if regular construction permits logging.
export function fitDrawing(
  world,
  input,
  { load, boat = false, noPier = false, noBeam = false, movePier = false } = {},
) {
  const drawing = readDrawing(input)
  if (drawing.kind !== 'bridge') throw new Error('只能改搭桥梁图纸。')
  const minimum = drawing.cart ? 1200 : 80
  if (load === undefined) load = minimum
  if (!Number.isInteger(load) || load < minimum || load > 1600)
    throw new Error('载荷需为 ' + minimum + ' 至 1600 之间的整数。')
  if ([boat, noPier, noBeam, movePier].some((value) => typeof value !== 'boolean'))
    throw new Error('请确认通船和梁墩条件。')
  const needBoat = drawing.boat || boat
  const inventory = benchAt(world)
  const site = world.bridge
  const locked = !!(site.stock || site.delivered || site.placed || site.dug || site.built)
  const rows = stations.map((row) => {
    const variants = []
    const pierAt = componentsAt(drawing, row.width)?.pierAt
    for (let mask = 0; mask < 8; mask++) {
      let components = { beam: !!(mask & 1), pier: !!(mask & 2), raised: !!(mask & 4) }
      if (components.pier && pierAt !== undefined) components.pierAt = pierAt
      if (movePier && !noPier) components = fitPier(row.width, components, load, needBoat)
      const recipe = bridgeRecipe(row.width, components, true)
      const changes = drawing.components
        ? flags.filter((k) => drawing.components[k] !== components[k])
        : []
      if (drawing.components?.pier && components.pier && components.pierAt !== pierAt)
        changes.push('pierAt')
      const reasons = []
      if (noPier && components.pier) reasons.push('需要桥墩')
      if (noBeam && components.beam) reasons.push('需要横梁')
      if (recipe.load < load) reasons.push('承重差 ' + (load - recipe.load) + ' kg')
      if (needBoat && recipe.channel < 3) reasons.push('航道窄 ' + (3 - recipe.channel) + ' 米')
      if (needBoat && recipe.clearance < 1.5) reasons.push('净空差 ' + (1.5 - recipe.clearance) + ' 米')
      if (recipe.wood > inventory.wood) reasons.push('缺 ' + (recipe.wood - inventory.wood) + ' 旧木')
      if (recipe.stone > inventory.stone) reasons.push('缺 ' + (recipe.stone - inventory.stone) + ' 石')
      if (locked) reasons.push('请先回收当前桥梁工地')
      else if (
        row.station === world.station &&
        site.plan &&
        [...flags, 'pierAt'].some((k) => site.plan.components?.[k] !== components[k])
      )
        reasons.push('当前工地已有不同方案')
      const parts = reasons.length
        ? null
        : {
            ...firstTrial({ ...inventory, station: row.station }),
            boards: 0,
            deck: row.width,
            ...components,
          }
      variants.push({ mask, recipe, changes, parts, reasons })
    }
    variants.sort(
      (a, b) =>
        a.reasons.length - b.reasons.length ||
        a.changes.length - b.changes.length ||
        Number(b.changes.includes('pierAt')) - Number(a.changes.includes('pierAt')) ||
        a.recipe.wood - b.recipe.wood ||
        a.recipe.stone - b.recipe.stone ||
        a.mask - b.mask,
    )
    return { ...row, variants, count: variants.filter((v) => v.parts).length }
  })
  return { rows, minimum, load, needBoat, closed: needBoat && gateState(world).closed, locked }
}
