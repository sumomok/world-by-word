import { readFileSync } from 'node:fs'
import { readPlan, mergePlan, townPrompt, exhibitionPlan } from '../../../skill-engine/town-plan.js'
import { towns, evaluateTown } from '../../../skill-engine/towns.js'

const [mode, file, option, style] = process.argv.slice(2)
const load = (path) => readPlan(readFileSync(path, 'utf8'))
const empty = (theme) => ({ version: 1, theme, buildings: [] })
try {
  if (mode === 'prompt') {
    const town = towns.find((t) => t.id === file)
    const plan = town ? { ...empty(file), buildings: town.starter } : load(file)
    if (style) plan.style = style
    console.log(townPrompt(plan, option ?? '设计一个有联动的街区'))
  } else if (mode === 'exhibit') {
    const town = towns.find((t) => t.id === file)
    if (!town) throw Error('请指定 river、dune、snow 或 sky。')
    console.log(JSON.stringify(exhibitionPlan(town, option), null, 2))
  } else if (mode === 'check') {
    const patch = load(file)
    const original = option ? load(option) : empty(patch.theme)
    const merged = mergePlan(original, patch)
    const town = towns.find((t) => t.id === merged.theme)
    const before = evaluateTown(town, original.buildings)
    const after = evaluateTown(town, merged.buildings)
    const replaced = original.buildings.filter((b) =>
      patch.buildings.some((c) => b.x === c.x && b.z === c.z),
    )
    console.log(
      JSON.stringify(
        {
          theme: town.name,
          style: merged.style ?? 'storybook',
          buildings: merged.buildings.length,
          replaced,
          before: before.total,
          after: after.total,
          links: after.active.map((a) => a.link.name),
        },
        null,
        2,
      ),
    )
  } else
    throw Error(
      'prompt <river|dune|snow|sky|existing.json> [goal] [storybook|tech|real] 或 exhibit <river|dune|snow|sky> [storybook|tech|real] 或 check proposed.json [existing.json]',
    )
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
