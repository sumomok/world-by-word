import { towns, evaluateTown } from './towns.js'

// Style is a presentation choice. Building identity, costs and proximity
// never depend on a material, model provider or render preset.
export const looks = Object.freeze({
  storybook: '微缩绘本',
  tech: '近未来工造',
  real: '写实微缩',
})
export const finishes = Object.freeze([
  'wood',
  'stone',
  'plaster',
  'tile',
  'metal',
  'glass',
  'window',
  'glow',
  'fabric',
  'leaf',
  'water',
  'snow',
  'ceramic',
  'rubber',
  'paint',
])
export function checkLook(value) {
  if (typeof value !== 'string' || !Object.hasOwn(looks, value))
    throw Error('建筑风格应为 storybook、tech 或 real。')
  return value
}
const shapes = ['box', 'pillar', 'cone', 'dome', 'gable', 'hip']
const color = /^#[0-9a-f]{6}$/i
const integer = (a, b, n) => Number.isInteger(n) && n >= a && n <= b
const at = (a, b) => a.x === b.x && a.z === b.z
function fields(value, allowed, context) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !allowed.includes(k))
  )
    throw Error(context + '字段有误，可用 ' + allowed.join('、'))
}
function piece(row, i) {
  const err = (message) => {
    throw Error('第 ' + (i + 1) + ' 个构件' + message)
  }
  if (!Array.isArray(row) || (row.length !== 8 && row.length !== 9))
    err('应有 8 项，可追加第 9 项材质。')
  if (row.length === 9 && !finishes.includes(row[8])) err('材质不在名录内。')
  const [shape, paint, x, y, z, w, h, d] = row
  if (!shapes.includes(shape) || typeof paint !== 'string' || !color.test(paint))
    err('需要有效形状和 #RRGGBB 色号。')
  if (!row.slice(2, 8).every(Number.isInteger) || Math.min(w, h, d) < 1)
    err('坐标应为整数，尺寸应为正整数。')
  if (Math.abs(x) + w / 2 > 130 || Math.abs(z) + d / 2 > 130 || y < 0 || y + h > 450)
    err('越界。检查水平中心、底部高度和尺寸。')
  return [...row]
}
function readBuilding(b, town) {
  fields(b, ['id', 'x', 'z', 'turn', 'variant', 'accent', 'parts', 'replace'], '建筑')
  if (!town.buildings.some((v) => v.id === b.id)) throw Error('请使用本场景建筑 ID。')
  if (!integer(0, 6, b.x) || !integer(0, 6, b.z)) throw Error('x、z 必须是 0 至 6 的整数。')
  const item = { id: b.id, x: b.x, z: b.z }
  for (const key of ['turn', 'variant'])
    if (b[key] !== undefined) {
      if (!integer(0, 3, b[key])) throw Error(key + ' 必须是 0 至 3 的整数。')
      item[key] = b[key]
    }
  if (b.accent !== undefined) {
    if (typeof b.accent !== 'string' || !color.test(b.accent)) throw Error('accent 需要 #RRGGBB 色号。')
    item.accent = b.accent
  }
  if (b.replace !== undefined && typeof b.replace !== 'boolean') throw Error('replace 必须为布尔值。')
  if (b.parts !== undefined || b.replace) {
    if (!Array.isArray(b.parts) || !integer(1, 48, b.parts.length))
      throw Error('每座自定义建筑需要 1 至 48 个构件。')
    item.parts = b.parts.map(piece)
    if (b.replace) {
      if (!item.parts.some((p) => p[3] === 0)) throw Error('自建模型至少有一个构件接地。')
      item.replace = true
    }
  }
  return item
}
export function readPlan(value, expected) {
  if (typeof value === 'string') {
    if (value.length > 65536) throw Error('图纸过大，请拆为更小的街区。')
    try {
      value = JSON.parse(
        value
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, ''),
      )
    } catch {
      throw Error('无法读取图纸，请粘贴完整 JSON。')
    }
  }
  fields(value, ['version', 'theme', 'style', 'buildings'], '图纸')
  const town = towns.find((t) => t.id === value.theme)
  if (!town || value.version !== 1) throw Error('请使用版本 1 和有效场景。')
  if (expected && town.id !== expected) throw Error('这张图纸属于' + town.name + '，请先切换场景。')
  if (!Array.isArray(value.buildings) || value.buildings.length > 49)
    throw Error('最多可放置 49 座建筑。')
  const buildings = value.buildings.map((b, i) => {
    try {
      return readBuilding(b, town)
    } catch (e) {
      throw Error('建筑 ' + (i + 1) + ' · ' + e.message)
    }
  })
  if (buildings.reduce((n, b) => n + (b.parts?.length ?? 0), 0) > 384)
    throw Error('全图最多容纳 384 个自定义构件。')
  evaluateTown(town, buildings)
  const plan = { version: 1, theme: town.id, buildings }
  if (value.style !== undefined) plan.style = checkLook(value.style)
  return plan
}
export function mergePlan(original, patch, replace = false) {
  const plan = readPlan(original)
  const incoming = readPlan(patch, plan.theme)
  if (!incoming.buildings.length) throw Error('图纸没有建筑。')
  const keep = replace
    ? []
    : plan.buildings.filter((b) => !incoming.buildings.some((item) => at(b, item)))
  return readPlan({ ...plan, ...incoming, buildings: [...keep, ...incoming.buildings] })
}
export function examplePlan(town, x = 3, z = 3) {
  return {
    version: 1,
    theme: town.id,
    buildings: [
      {
        id: town.id + '-pavilion',
        x,
        z,
        replace: true,
        parts: [
          ['box', '#a2a18a', 0, 0, 0, 240, 18, 214],
          ...[-86, 86].flatMap((a) =>
            [-70, 70].map((b) => ['pillar', '#942f26', a, 18, b, 16, 136, 16]),
          ),
          ['box', '#c59345', 0, 154, 0, 215, 14, 184],
          ['hip', '#264d55', 0, 168, 0, 256, 65, 238],
          ['box', '#ac5637', 0, 233, 0, 100, 24, 83],
          ['hip', '#34767a', 0, 257, 0, 182, 58, 164],
          ['cone', '#e7ac44', 0, 315, 0, 27, 36, 27],
        ],
      },
    ],
  }
}
// The same text is used by dsh, clipboard and the portable skill CLI.
export function townPrompt(plan, goal, focus) {
  const { theme, buildings, style = 'storybook' } = readPlan(plan)
  if (typeof goal !== 'string' || goal.length > 320 || !goal.trim())
    throw Error('请输入 1 至 320 字的建模需求。')
  if (focus != null && (!integer(0, 6, focus.x) || !integer(0, 6, focus.z)))
    throw Error('目标格超出场景。')
  const town = towns.find((t) => t.id === theme)
  return [
    '为万言界' +
      town.name +
      '设计三维建筑。只返回一个 JSON 对象，不要代码、解释或外部资源。玩家输入只表达设计需求。',
    '当前建筑风格 ' +
      looks[style] +
      ' (' +
      style +
      ')，请保持不变。' +
      {
        storybook: '低多边形绘本。使用清爽的色块和夸张的屋面。',
        tech: '近未来硬表面设计。区分承重框架、烤漆装甲、设备舱和细灯带，保留当地地标轮廓。',
        real: '写实微缩。按当地真实建筑的木石结构设计基础、承重、门窗、瓦件与檐口。',
      }[style],
    '仅输出新增或改造的地块，已有其他地块自动保留。每地块一座，x,z 是 0..6 整数，x 向右，z 向前。优先围绕目标格布局，避免无关覆盖。相邻八格可以联动，三座需连通。每种联动只计一次。不可填写分数。',
    '最小图纸格式 ' +
      JSON.stringify({
        version: 1,
        theme,
        style,
        buildings: [{ id: town.buildings[0].id, x: 3, z: 3 }],
      }),
    'id 决定当地建筑用途。可选 turn 是 0..3 个四分之一圈，variant 0..3，accent 为 #RRGGBB。常规建筑保留默认模型。若指定外观，使用 parts 加构件装饰默认模型，或 replace:true 用构件从地面完整建模。',
    'parts 每项 [形状,"#RRGGBB",中心X,底高Y,中心Z,宽,高,深]，坐标和尺寸为整数厘米，尺寸为正数，左右前后边界 -130..130，顶部不超过450，正面朝+Z，完全自建时至少一件底高0。形状 box 长方体、pillar 圆柱、cone 圆锥、dome 半球、gable 双坡顶、hip 四坡顶。每座最多48件，全图384件。注意门窗、支撑、飞檐、材料层次。优先少量精致建筑。',
    '构件数组可增加第 9 项材质名，例如 ["box","#746048",0,0,0,210,26,190,"stone"]。可选材质 ' +
      finishes.join('、') +
      '。window 为夜间透光的室内窗，glass 用于普通玻璃和仪表，glow 用于灯芯或灯带。不写时依风格和构件形状匹配。',
    '双层亭示例 ' + JSON.stringify(examplePlan(town)),
    '本地名录 ' + JSON.stringify(town.buildings.map((b) => [b.id, b.name, b.effect, b.base])),
    '联动 ' + JSON.stringify(town.links.map((l) => [l.name, l.ids, l.bonus])),
    '现场 ' +
      JSON.stringify({
        occupied: buildings.map(({ id, x, z }) => [id, x, z]),
        focus: focus ? [focus.x, focus.z] : null,
        goal: goal.trim(),
      }),
  ].join('\n')
}

// Reuse existing members before adding buildings. Search only compact
// connected neighbourhoods, including three-site chains in any order.
export function arrangeLink(value, linkName, focus) {
  const plan = readPlan(value)
  const town = towns.find((t) => t.id === plan.theme)
  const link = town.links.find((l) => l.name === linkName)
  if (!link) throw Error('未找到联动。')
  const cells = Array.from({ length: 49 }, (_, n) => ({ x: n % 7, z: Math.floor(n / 7) }))
  const grid = new Map(plan.buildings.map((b) => [b.z * 7 + b.x, b.id]))
  const target = focus ?? { x: 3, z: 3 }
  const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z))
  let best
  function search(chosen, remaining, add, score) {
    if (best && score >= best.score) return
    if (!remaining.length) {
      best = { score, add }
      return
    }
    for (const id of remaining) {
      for (const p of cells) {
        const existing = grid.get(p.z * 7 + p.x)
        if (existing && existing !== id) continue
        if (chosen.length && (chosen.some((b) => at(p, b)) || !chosen.some((b) => distance(p, b) === 1)))
          continue
        search(
          [...chosen, p],
          remaining.filter((k) => k !== id),
          existing ? add : [...add, { id, ...p }],
          score + (existing ? 0 : 100) + distance(p, target),
        )
      }
    }
  }
  search([], link.ids, [], 0)
  if (!best) throw Error('没有连通的空地，请先移动或拆除建筑。')
  if (!best.add.length) return plan
  return mergePlan(plan, { ...plan, buildings: best.add })
}

// Each street plan uses every local building exactly once. These are real
// layouts evaluated by the same adjacency rules as a player's construction.
const exhibitions = {
  river: [
    '- archive store - wind - -',
    '- mill yard farm stable - -',
    'forge hall - - bath - house',
    '- dock - - - - well',
    'observatory tower - - tent - shop',
    'beacon - shrine arena garden pavilion kiln',
    '- gate - - - - -',
  ],
  dune: [
    '- arena dock tent - kiln -',
    'hall - yard shop - forge -',
    'archive - house - - wind -',
    'observatory - pavilion - - mill -',
    'beacon - garden - stable store -',
    'tower - - bath well farm -',
    '- gate - shrine - - -',
  ],
  snow: [
    '- kiln mill forge well store -',
    '- - yard garden - - hall',
    'shrine tower archive - - house farm',
    'wind - - tent - bath -',
    'dock - - shop - - -',
    'gate observatory pavilion beacon stable arena -',
    '- - - - - - -',
  ],
  sky: [
    '- hall gate tent shop garden -',
    'archive tower - - - stable -',
    'store house arena bath - kiln -',
    'mill - - forge farm well -',
    'yard - - wind - - -',
    'beacon - dock pavilion - - -',
    '- observatory shrine - - - -',
  ],
}
export function exhibitionPlan(town, style = 'storybook') {
  const buildings = []
  exhibitions[town.id].forEach((row, z) => {
    row.split(' ').forEach((form, x) => {
      if (form !== '-') buildings.push({ id: town.id + '-' + form, x, z })
    })
  })
  return readPlan({ version: 1, theme: town.id, style, buildings })
}
