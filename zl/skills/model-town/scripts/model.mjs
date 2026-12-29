import { streetLayout } from '../../../sandbox/town-routes.js'
import { parseArgs } from 'node:util'
import { readFileSync, writeFileSync } from 'node:fs'
import {
  readPlan,
  mergePlan,
  townPrompt,
  exhibitionPlan,
  partNotes,
  rotorReport,
  shapes,
  partCatalog,
  partGuides,
  partExample,
} from '../../../skill-engine/town-plan.js'
import { towns, evaluateTown } from '../../../skill-engine/towns.js'

const [mode, file, option, style] = process.argv.slice(2)
const load = (path) => readPlan(readFileSync(path, 'utf8'))
const empty = (theme) => ({ version: 1, theme, buildings: [] })
try {
  if (mode === 'parts') {
    const kinds = file ? [file] : shapes
    const rows = kinds.map((kind) => ({
      row: partExample(kind),
      name: partCatalog[kind][0],
      mount: partGuides[kind],
    }))
    console.log(JSON.stringify(rows, null, 2))
  } else if (mode === 'expand') {
    console.log(JSON.stringify(load(file), null, 2))
  } else if (mode === 'prompt') {
    const town = towns.find((t) => t.id === file)
    const plan = town ? { ...empty(file), buildings: town.starter } : load(file)
    if (style) plan.style = style
    console.log(townPrompt(plan, option ?? '设计一个有联动的街区'))
  } else if (mode === 'exhibit') {
    const town = towns.find((t) => t.id === file)
    if (!town) throw Error('请指定 river、dune、snow 或 sky。')
    console.log(JSON.stringify(exhibitionPlan(town, option), null, 2))
  } else if (mode === 'glb') {
    const { values, positionals } = parseArgs({
      args: process.argv.slice(4),
      allowPositionals: true,
      options: {
        animated: { type: 'boolean', default: false },
        streets: { type: 'boolean', default: false },
        base: { type: 'string' },
        plot: { type: 'string' },
      },
    })
    const [path, look] = positionals
    if (!path?.toLowerCase().endsWith('.glb') || positionals.length > 2)
      throw Error(
        'glb <图纸.json> <新文件.glb> [storybook|tech|real] [--base 原图.json] [--plot A1 | --streets] [--animated]',
      )
    const patch = load(file)
    const layout = values.base ? mergePlan(load(values.base), patch) : patch
    if (look) layout.style = look
    const plan = readPlan(layout)
    if (!plan.buildings.length) throw Error('图纸中没有建筑。')
    if (values.plot !== undefined) {
      if (values.streets) throw Error('整图街景 --streets 与单栋 --plot 不能同时使用。')
      const cell = values.plot.toUpperCase()
      if (!/^[A-G][1-7]$/.test(cell)) throw Error('坐标范围为 A1 到 G7。')
      plan.buildings = plan.buildings.filter((b) => 'ABCDEFG'[b.x] + (b.z + 1) === cell)
      if (!plan.buildings.length) throw Error(cell + ' 地块没有建筑。')
    }
    const town = towns.find((t) => t.id === plan.theme)
    const { glb } = await import('./node-glb.mjs')
    const streets = values.streets ? streetLayout(evaluateTown(town, plan.buildings).active).sites : []
    if (values.streets && !streets.length) throw Error('图纸没有联动街景。请调整布局或移除 --streets。')
    const bytes = await glb(town, plan, values.animated, streets)
    const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    const channels = json.animations?.[0]?.channels ?? []
    const streetTracks = channels.filter((c) =>
      json.nodes[c.target.node].name?.startsWith('StreetJoint_'),
    ).length
    try {
      writeFileSync(path, bytes, { flag: 'wx' })
    } catch (e) {
      if (e.code === 'EEXIST') throw Error('输出文件已存在，请提供新路径。')
      throw e
    }
    console.log(
      JSON.stringify(
        {
          path,
          style: plan.style ?? 'storybook',
          theme: plan.theme,
          buildings: plan.buildings.length,
          axes: channels.length - streetTracks,
          streetSites: streets.length,
          streetTracks,
          textures: json.images?.length ?? 0,
          bytes: bytes.length,
        },
        null,
        2,
      ),
    )
  } else if (mode === 'fit') {
    const input = load(file)
    if (option) input.style = option
    const plan = readPlan(input)
    const { assemblyScan } = await import('../../../sandbox/town-clearance.js')
    const buildings = []
    const town = towns.find((t) => t.id === plan.theme)
    for (const _ of assemblyScan(plan, buildings, town, { drops: true })) {
    }
    console.log(
      JSON.stringify(
        {
          style: plan.style ?? 'storybook',
          buildings,
          note: '按静止姿态检查网格表面与地面的连接，容差 0.01 厘米。同一构件作为整体。groups 为未连到地面的构件组。from 和 to 指最近的两个构件序号，ground 为地面，base 为默认模型。pointsCm 是整栋旋转前的局部坐标，gapCm 为表面间距。drop.cm 是可试落的竖直距离，drop.reason 说明无法试落的原因。完全内嵌和悬浮装饰需人工判断。不判断承重或运动间隙。',
        },
        null,
        2,
      ),
    )
  } else if (mode === 'drop') {
    const [look, ...extra] = process.argv.slice(6)
    if (!/^[A-G][1-7]$/i.test(option ?? '') || !/^[1-9]\d?$/.test(style ?? '') || extra.length)
      throw Error('请指定地块和构件序号，例如 drop draft.json A1 2 real。')
    const source = load(file)
    const plan = readPlan(look ? { ...source, style: look } : source)
    const site = plan.buildings.findIndex((b) => 'ABCDEFG'[b.x] + (b.z + 1) === option.toUpperCase())
    if (site < 0 || !plan.buildings[site].parts?.[Number(style) - 1])
      throw Error('地块或构件序号不存在。')
    const { assemblyScan, landedBuilding } = await import('../../../sandbox/town-clearance.js')
    const town = towns.find((t) => t.id === plan.theme)
    const report = []
    for (const _ of assemblyScan({ ...plan, buildings: [plan.buildings[site]] }, report, town, {
      drops: true,
    })) {
    }
    const issue = report[0].groups.find((g) => g.parts.includes(Number(style)))
    if (!issue) throw Error('此构件已接地。')
    const moved = landedBuilding(plan, site, issue, town)
    const result = readPlan({
      ...plan,
      buildings: plan.buildings.map((b, i) => (i === site ? moved : b)),
    })
    console.log(JSON.stringify(result))
  } else if (mode === 'sweep') {
    const plan = load(file)
    if (option) plan.style = option
    const valid = readPlan(plan)
    const { motionSweep } = await import('../../../sandbox/town-clearance.js')
    const crossings = []
    for (const step of motionSweep(valid, crossings)) {
    }
    console.log(
      JSON.stringify(
        {
          style: valid.style ?? 'storybook',
          rotors: rotorReport(valid),
          crossings,
          note: '按 20 秒循环采样 127 个时刻。检查不同转轴间及转动与固定自定义构件间的表面穿插。水面与轴承接合可能符合设计。未覆盖构件完全包含、共面接触、默认建筑和采样间的情况。',
        },
        null,
        2,
      ),
    )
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
          partNotes: partNotes(patch),
          rotors: rotorReport(patch),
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
      'prompt <river|dune|snow|sky|existing.json> [goal] [storybook|tech|real] 或 exhibit <river|dune|snow|sky> [storybook|tech|real] 或 parts [形状] 或 check proposed.json [existing.json] 或 expand proposed.json 或 fit proposed.json [storybook|tech|real] 或 drop proposed.json A1 2 [storybook|tech|real] 或 sweep proposed.json [storybook|tech|real] 或 glb proposed.json new.glb [storybook|tech|real] [--base original.json] [--plot A1 | --streets] [--animated]',
    )
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
