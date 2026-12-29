import { design, relocate } from './engine.js'
import { gateState } from './gate.js'
import { stations } from './river.js'
import { firstTrial, benchAt, fitPier } from './workbench.js'

// Compare fresh sites only. Loose material is used independently for each option.
// The component bench cannot harvest timber, even when the forestry lock is off.
export function compareSites(
  world,
  { cart = false, boat = false, protect = false, bench = false } = {},
) {
  const closed = boat && gateState(world).closed
  const rows = stations.map((row) => {
    const candidate = relocate(world, row.station)
    const options = { cart, boat, protect: !!(protect || bench || candidate.bridge.plan?.protect) }
    // On these spans only a reinforced, split deck can carry a cart.
    // Additional components never improve clearance or reduce material cost.
    if (bench)
      options.components = fitPier(
        row.width,
        { beam: cart, pier: cart, raised: boat },
        cart ? 1200 : 80,
        boat,
      )
    const recipe = design('bridge', candidate.bridge, options)
    const remaining = Math.max(0, recipe.wood - world.salvage)
    const cut = options.protect ? 0 : Math.min(remaining, world.forest)
    const wood = remaining - cut,
      stone = Math.max(0, recipe.stone - world.stone)
    const problems = []
    if (cart && !recipe.cart) problems.push('承重仅 ' + recipe.load + ' kg')
    if (boat && !recipe.boat) problems.push('航道仅 ' + recipe.channel + ' 米')
    if (wood) problems.push('缺 ' + wood + (options.protect ? ' 旧木' : ' 木'))
    if (stone) problems.push('缺 ' + stone + ' 石')
    const plan = candidate.bridge.plan
    if (plan && JSON.stringify(plan.components) !== JSON.stringify(recipe.components))
      problems.push('需先回收原图')
    const parts =
      bench && !problems.length
        ? { ...firstTrial(benchAt(candidate)), boards: 0, deck: row.width, ...recipe.components }
        : null
    return { ...row, recipe, cut, parts, reason: problems.join(' · ') }
  })
  rows.sort(
    (a, b) =>
      Number(!!a.reason) - Number(!!b.reason) ||
      a.detour - b.detour ||
      a.cut - b.cut ||
      a.width - b.width ||
      a.station - b.station,
  )
  return { closed, rows }
}
