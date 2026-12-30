import { designParts } from './town-design.js'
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
// Name, paint, width, height, depth, finish. These are the same starter
// parts in the browser's component viewer and in the provider-neutral CLI.
export const partCatalog = Object.freeze({
  arch: ['拱墙', '#cc945e', 180, 164, 28, 'stone'],
  lattice: ['格窗', '#92432d', 126, 119, 9, 'wood'],
  railing: ['栏杆', '#914729', 188, 65, 13, 'wood'],
  stairs: ['台阶', '#a6a18e', 162, 54, 114, 'stone'],
  door: ['镶板门', '#8e3925', 101, 184, 16, 'wood'],
  shutter: ['百叶', '#26635b', 96, 132, 13, 'paint'],
  tiledHip: ['四坡瓦顶', '#265568', 212, 69, 174, 'tile'],
  tiledGable: ['双坡瓦顶', '#714535', 205, 75, 148, 'tile'],
  ribDome: ['肋拱穹顶', '#1a7573', 198, 102, 198, 'ceramic'],
  axle: ['法兰轮轴', '#915e3d', 52, 52, 114, 'metal'],
  rim: ['轮圈', '#965931', 170, 170, 19, 'wood'],
  impeller: ['叶轮', '#2f8891', 152, 152, 32, 'metal'],
  bayWindow: ['飘窗', '#b9774a', 118, 94, 38, 'wood'],
  awning: ['遮篷', '#b34f36', 160, 46, 69, 'fabric'],
  balcony: ['挑廊', '#8e5633', 155, 77, 65, 'wood'],
  arcade: ['连拱廊', '#cc9661', 218, 116, 30, 'stone'],
  truss: ['桁架', '#99613c', 210, 47, 17, 'wood'],
  bracket: ['檐撑', '#99583b', 19, 52, 51, 'wood'],
  chimney: ['烟囱', '#9c6243', 38, 115, 38, 'stone'],
  vent: ['通风器', '#587c86', 86, 49, 64, 'metal'],
  tank: ['立式水罐', '#477d77', 84, 141, 86, 'metal'],
  box: ['长方体', '#bb8569', 126, 94, 110, 'plaster'],
  pillar: ['圆柱', '#884c30', 40, 193, 40, 'wood'],
  dome: ['穹顶', '#318881', 171, 96, 171, 'ceramic'],
  cone: ['圆锥', '#bd853d', 100, 144, 100, 'metal'],
  gable: ['双坡顶', '#38596a', 202, 66, 145, 'tile'],
  hip: ['四坡顶', '#3a6d70', 218, 78, 151, 'tile'],
})
// Kept alongside the starter dimensions so the CLI and the visual
// reference show the same mounting instructions, even when offline.
export const partGuides = Object.freeze({
  arch: '沿 Z 留出通道。两侧拱脚都要落在台基上。',
  lattice: '置于墙面外，背后可夹一片 window 材质的薄板点灯。',
  railing: '栏杆沿 X 展开。转 90° 可封住挑台侧边。',
  stairs: '从 +Z 向 −Z 上升，最高一级接平台。',
  door: '把手朝 +Z。底边平接踏步或地坪。',
  shutter: '叶片之间可透视，背板放在 −Z 一侧。',
  tiledHip: '四边出檐。宽和深应包含两侧挑出的部分。',
  tiledGable: '沿 X 起脊。转 90° 可让山墙朝街。',
  ribDome: '穹顶底圈压住墙头，给檐口和收顶留足位置。',
  axle: '默认沿 Z 穿过轴心，宽高为外径。转 90° 改为沿 X。',
  rim: '默认正面朝 +Z。另加辐条把外圈连到轴上。',
  impeller: '轮毂正对 +Z，中心 Y 等于底高加一半高度。',
  bayWindow: '背面贴墙，向 +Z 外挑。检查窗下净高与两侧余量。',
  awning: '高边靠墙，遮住 +Z 侧。下沿应高于门头。',
  balcony: '靠 −Z 墙布置，三面围栏。平台顶面接门槛。',
  arcade: '多孔沿 X 排列，沿 Z 通行。支柱落在整条台基上。',
  truss: '两端沿 X 落座。长跨两头都要有支点。',
  bracket: '背靠 −Z 墙，顶面托住伸向 +Z 的檐口或挑台。',
  chimney: '底部接炉体，出口伸过屋面，烟道朝上。',
  vent: '底座放在平台上，百叶周围留进风空间。',
  tank: '支脚落在整块底座上。管线前方留出检修空间。',
  box: '适合基础、墙体、楼板和窗片。避免两层可见表面重合。',
  pillar: '竖直沿 Y。宽和深相等时为正圆柱。',
  dome: '以底面为赤道的半椭球，适合小型附顶。',
  cone: '竖直向上收尖，宽和深决定底面直径。',
  gable: '双坡顶沿 X 起脊，适合作为瓦面下的山墙。',
  hip: '四边收坡，适合简洁的配楼或檐下深色内衬。',
})
export const shapes = Object.freeze(Object.keys(partCatalog))
export function partExample(shape) {
  if (!Object.hasOwn(partCatalog, shape)) throw Error('未知构件。')
  const [, paint, w, h, d, finish] = partCatalog[shape]
  return [shape, paint, 0, 0, 0, w, h, d, finish, 0]
}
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
// A rigid building turn rotates every part together. For an individual
// part use its own local axes. Dimensions here are always in centimetres.
function footprint([, , x, y, z, w, h, d, , yaw = 0]) {
  const a = (yaw * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a)
  const u = [c, -s],
    v = [s, c]
  return { x, y, z, top: y + h, u, v, w: w / 2, d: d / 2 }
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
function extent(b, axis) {
  return b.w * Math.abs(dot(b.u, axis)) + b.d * Math.abs(dot(b.v, axis))
}
function touches(a, b) {
  if (a.y > b.top || b.y > a.top) return false
  const delta = [a.x - b.x, a.z - b.z]
  return [a.u, a.v, b.u, b.v].every(
    (axis) => Math.abs(dot(delta, axis)) <= extent(a, axis) + extent(b, axis) + 1e-9,
  )
}

// Advisory only. A bounding box can include an opening under an arch or
// space above a sloping roof. Do not mistake it for a load-bearing test.
export function partNotes(plan) {
  const notes = []
  for (const [i, b] of plan.buildings.entries()) {
    if (!b.parts) continue
    const boxes = b.parts.map(footprint)
    const label = '建筑 ' + (i + 1) + ' · ' + b.id
    const seen = new Map()
    for (const [j, row] of b.parts.entries()) {
      const key = JSON.stringify([row[0], ...row.slice(2, 8), (((row[9] ?? 0) % 360) + 360) % 360])
      if (seen.has(key))
        notes.push(label + ' 的构件 ' + seen.get(key) + ' 和 ' + (j + 1) + ' 形状与位置重合，可能闪烁。')
      else seen.set(key, j + 1)
    }
    if (!b.replace) continue
    const connected = new Set(boxes.filter((x) => x.y === 0))
    for (const a of connected)
      for (const box of boxes) {
        if (!connected.has(box) && touches(a, box)) connected.add(box)
      }
    const detached = boxes.flatMap((box, index) => (connected.has(box) ? [] : [index + 1]))
    if (detached.length)
      notes.push(label + ' 的构件 ' + detached.join('、') + ' 外框与接地结构分离，请检查高度和支撑。')
  }
  return notes
}

function piece(row, i) {
  const err = (message) => {
    throw Error('第 ' + (i + 1) + ' 个构件' + message)
  }
  if (!Array.isArray(row) || row.length < 8 || row.length > 10)
    err('应有 8 项，可追加第 9 项材质和第 10 项转角。')
  if (row.length >= 9 && !finishes.includes(row[8])) err('材质不在名录内。')
  if (row.length === 10 && !integer(-360, 360, row[9])) err('转角须为 -360 到 360 范围的整数度。')
  const [shape, paint, x, y, z, w, h, d] = row
  if (!shapes.includes(shape) || typeof paint !== 'string' || !color.test(paint))
    err('需要有效形状和 #RRGGBB 色号。')
  if (!row.slice(2, 8).every(Number.isInteger) || Math.min(w, h, d) < 1)
    err('坐标应为整数，尺寸应为正整数。')
  // Conservative oriented-box bounds also work for recessed and open
  // surfaces. Allow only floating point roundoff at a quarter turn.
  const box = footprint(row)
  const u = Math.abs(x) + extent(box, [1, 0]),
    v = Math.abs(z) + extent(box, [0, 1])
  if (u > 130 + 1e-9 || v > 130 + 1e-9 || y < 0 || y + h > 450)
    err('越界。检查转向后的宽深、中心位置和高度。')
  return [...row]
}
// Account for the entire sweep before admitting a spinning part. A box
// reaches its maximum radius at a corner. Aligned round parts stay inside
// their elliptical cylinder, which avoids charging for imaginary corners.
const horizontalDrums = ['axle', 'rim', 'impeller']
function distanceFromAxis(part, { pivot, axis }) {
  const box = footprint(part),
    [px, py, pz] = pivot
  const x = box.x - px,
    z = box.z - pz,
    y = (box.top + box.y) / 2 - py
  if (axis === 'y') {
    if (['cone', 'pillar', 'dome'].includes(part[0])) return Math.hypot(x, z) + Math.max(box.w, box.d)
    let max = 0
    for (const u of [-box.w, box.w])
      for (const v of [-box.d, box.d])
        max = Math.max(max, Math.hypot(x + u * box.u[0] + v * box.v[0], z + u * box.u[1] + v * box.v[1]))
    return max
  }
  const alongZ = axis === 'z'
  const delta = alongZ ? x : z
  const yaw = Math.abs((part[9] ?? 0) % 180)
  if (horizontalDrums.includes(part[0]) && yaw === (alongZ ? 0 : 90))
    return Math.hypot(delta, y) + Math.max(box.w, (box.top - box.y) / 2)
  return Math.hypot(
    Math.abs(delta) + extent(box, alongZ ? [1, 0] : [0, 1]),
    Math.max(Math.abs(box.top - py), Math.abs(box.y - py)),
  )
}

function spaceAtAxis({ pivot: [x, y, z], axis }) {
  const dx = 130 - Math.abs(x),
    dz = 130 - Math.abs(z),
    dy = Math.min(y, 450 - y)
  return axis === 'y' ? Math.min(dx, dz) : Math.min(axis === 'x' ? dz : dx, dy)
}

function readRotors(rotors, parts) {
  if (!parts || !Array.isArray(rotors) || !integer(1, 4, rotors.length))
    throw Error('转轴需要已有 parts，并且每座限 1 至 4 组。')
  const used = new Set()
  return rotors.map((r, i) => {
    const name = '转轴 ' + (i + 1)
    fields(r, ['axis', 'pivot', 'rpm', 'parts'], name)
    if (!['x', 'y', 'z'].includes(r.axis)) throw Error(name + ' 的 axis 请选择 x、y 或 z。')
    const p = r.pivot
    if (
      !Array.isArray(p) ||
      p.length !== 3 ||
      !integer(-130, 130, p[0]) ||
      !integer(0, 450, p[1]) ||
      !integer(-130, 130, p[2])
    )
      throw Error(name + ' 的 pivot 需要地块范围内的 [X,Y,Z] 整数厘米。')
    if (!integer(-60, 60, r.rpm) || !r.rpm || r.rpm % 3 !== 0)
      throw Error(name + ' 的 rpm 必须是非零的 3 倍数，绝对值不超过 60。')
    if (!Array.isArray(r.parts) || !integer(1, parts.length, r.parts.length))
      throw Error(name + ' 的 parts 需要一个或多个构件序号。')
    const limit = spaceAtAxis(r)
    for (const n of r.parts) {
      if (!integer(1, parts.length, n))
        throw Error(name + ' 的构件序号应在 1 到 ' + parts.length + ' 之间。')
      if (used.has(n)) throw Error(name + ' 重复指定了构件 ' + n + '。')
      used.add(n)
      const radius = distanceFromAxis(parts[n - 1], r)
      if (radius > limit + 1e-8)
        throw Error(
          name +
            ' 的构件 ' +
            n +
            ' 旋转时越界。所需半径 ' +
            Math.ceil(radius * 10) / 10 +
            ' 厘米，可用 ' +
            limit +
            ' 厘米。',
        )
    }
    return { axis: r.axis, pivot: [...p], rpm: r.rpm, parts: [...r.parts] }
  })
}

// A JSON-only summary is shared by the CLI and interactive preview.
export function rotorReport(plan) {
  return plan.buildings.flatMap((b, index) =>
    (b.rotors ?? []).map((r, i) => ({
      building: index + 1,
      id: b.id,
      rotor: i + 1,
      axis: r.axis,
      rpm: r.rpm,
      radiusCm:
        Math.ceil(Math.max(...r.parts.map((n) => distanceFromAxis(b.parts[n - 1], r))) * 10 - 1e-8) / 10,
      limitCm: spaceAtAxis(r),
    })),
  )
}

function readBuilding(b, town) {
  fields(
    b,
    ['id', 'x', 'z', 'turn', 'variant', 'accent', 'parts', 'replace', 'rotors', 'design'],
    '建筑',
  )
  if (!town.buildings.some((v) => v.id === b.id)) throw Error('请使用本场景建筑 ID。')
  if (!integer(0, 6, b.x) || !integer(0, 6, b.z)) throw Error('x、z 必须是 0 至 6 的整数。')
  if (b.design !== undefined) {
    if (['variant', 'accent', 'replace', 'parts', 'rotors'].some((key) => Object.hasOwn(b, key)))
      throw Error('使用 design 时只需 id、x、z 和可选的 turn。先展开构件再加零件或转轴。')
    const { id, x, z, turn } = b
    // Shorthand is an input format. Re-validate every generated row and
    // save the explicit result so future generator changes cannot alter it.
    return readBuilding({ id, x, z, turn, replace: true, parts: designParts(town.id, b.design) }, town)
  }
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
  if (b.rotors !== undefined) item.rotors = readRotors(b.rotors, item.parts)
  return item
}
export function readPlan(value, expected) {
  return readDraft(value, expected).plan
}
// Retain an editable shorthand alongside the fully validated layout for
// the workshop. Saved files and GLB exports always consume the latter.
export function readDraft(value, expected) {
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
  return { plan, source: value.buildings.some((b) => b.design) ? value : plan }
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
    '住宅、店铺、客栈、工坊等多层建筑优先用简写 design，自动生成台基、门窗、侧面、照明、屋面与支撑。例如 ' +
      JSON.stringify({
        id: town.buildings.find((b) => b.form === 'house').id,
        x: 3,
        z: 3,
        design: { floors: 2, front: 'arcade', roof: 'tiledHip' },
      }) +
      '。按目标替换 id 和位置。用 design 时建筑只填 id、x、z、design 和可选 turn，勿加 variant、accent、parts、replace 或 rotors。',
    'design 的字段均可省略，默认为当地造型。floors 为 1..3 层，width 160..208、depth 116..160 为墙体整厘米，front 选 awning、arcade、truss，roof 选 tiledHip、tiledGable、ribDome、terrace，windows 选 bayWindow、lattice、shutter。wall、trim、roofColor 可填 #RRGGBB。每座至多占 48 个构件。特殊地标和机械可改用下方 parts 手工建模。',
    'parts 每项 [形状,"#RRGGBB",中心X,底高Y,中心Z,宽,高,深]，坐标和尺寸为整数厘米，尺寸为正数，左右前后边界 -130..130，顶部不超过450，正面朝+Z，完全自建时至少一件底高0。形状 box 长方体、pillar 圆柱、cone 圆锥、dome 半球、gable 双坡顶、hip 四坡顶。每座最多48件，全图384件。注意门窗、支撑、飞檐、材料层次。优先少量精致建筑。',
    '构件数组可增加第 9 项材质名，例如 ["box","#746048",0,0,0,210,26,190,"stone"]。可选材质 ' +
      finishes.join('、') +
      '。window 为夜间透光的室内窗，glass 用于普通玻璃和仪表，glow 用于灯芯或灯带。不写时依风格和构件形状匹配。',
    '精细形状可直接用一件构造。arch 是带拱石和拱脚的通透拱墙，lattice 是镂空格窗，railing 是带立柱的护栏，stairs 是从 +Z 向 -Z 上升的台阶，door 是有把手的镶板门，shutter 是百叶。窗格后可加一片薄的 window 材质，拱洞内不要再填整块实墙。',
    'tiledHip 四坡瓦顶与 tiledGable 双坡瓦顶沿 X 起脊，ribDome 是分瓣带拱肋的穹顶。主屋面可用精细屋顶，内衬和小附房用基础形状即可，避免重叠同尺寸的顶面。',
    '第 9 项材质后可追加第 10 项绕 Y 轴的转角，整数度 -360..360，默认 0。正面 +Z，90 度朝 +X，-90 朝 -X，180 朝 -Z。在原地旋转后再由整栋 turn 带动。转 90 度时宽深互换。例 ["railing","#875b37",85,80,0,130,43,8,"wood",90]。',
    '临街细部 bayWindow 飘窗、awning 遮篷、balcony 三面栏杆挑廊、bracket 檐撑，均背靠 −Z 侧墙面，向 +Z 伸出。若墙面在 Z=60，挑廊深 40，则中心 Z=80。撑件顶部接平台底面。沿 X 设 arcade 多孔连拱廊或 truss 桁架，拱间沿 Z 通行，桁架两端都要落座。',
    '设备可用 chimney 烟囱、vent 百叶通风器、tank 立式水罐。烟口高过屋面，通风器四周留空，罐脚要有完整底座。每件只占一行。',
    '机械构件 axle 法兰轮轴、rim 中空轮圈、impeller 带轮毂叶轮。三者默认沿 Z，宽高控制直径，深为厚度，转角 90 度改为沿 X。轮圈需另加辐条或连接件。',
    '有运动需求时，建筑可选 rotors 数组，最多4组。例 "rotors":[{"axis":"z","pivot":[0,190,110],"rpm":9,"parts":[3,4]}]。axis 为 x、y 或 z，pivot 为局部轴心 [X,Y,Z] 整数厘米，rpm 为正负3到60且是3的倍数。parts 只填这座建筑中随轴运动的构件序号，从1起，不可重复。固定基座、轴承和外壳留在转轴以外。按完整一圈检查边界与间隙，整栋 turn 最后执行。',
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
    '- house - - - store -',
    'kiln well - - - wind mill',
    'shop pavilion garden - - farm archive',
    '- tent - - stable bath yard',
    'arena shrine - - - hall -',
    '- - gate tower - dock -',
    '- - - beacon observatory forge -',
  ],
  dune: [
    '- - garden bath farm - -',
    '- pavilion shrine well stable store -',
    'yard shop - - - mill forge',
    'house tent - - - wind kiln',
    'arena dock - - beacon tower -',
    '- hall - archive - gate -',
    '- - observatory - - - -',
  ],
  snow: [
    '- - gate archive - wind -',
    '- observatory tent dock tower shrine -',
    'beacon shop pavilion - - yard -',
    'stable arena - - kiln - -',
    '- - - forge well mill -',
    '- bath farm store - garden -',
    '- - house hall - - -',
  ],
  sky: [
    '- - stable garden farm - -',
    'archive shop tower kiln bath well -',
    'tent hall house arena - forge pavilion',
    '- gate - - dock wind -',
    '- - - observatory beacon - -',
    '- - shrine yard - - -',
    '- - - mill store - -',
  ],
}

// Front doors face the local quay, spring, rail approach or mountain path.
// An unlisted facade keeps its default south-facing entrance.
const orientations = {
  river: {
    well: 1,
    tent: 1,
    shop: 1,
    house: 1,
    shrine: 1,
    hall: 3,
    dock: 3,
    yard: 3,
    bath: 3,
    gate: 1,
    tower: 2,
    farm: 3,
  },
  dune: {
    pavilion: 1,
    house: 1,
    shop: 1,
    tent: 1,
    wind: 3,
    mill: 3,
    tower: 3,
    archive: 2,
    dock: 1,
    kiln: 3,
    gate: 3,
  },
  snow: { pavilion: 1, stable: 1, forge: 3, yard: 3, mill: 1, bath: 2, farm: 2, store: 1, observatory: 1 },
  sky: {
    gate: 1,
    tent: 1,
    shop: 1,
    tower: 1,
    dock: 3,
    shrine: 3,
    beacon: 1,
    pavilion: 3,
    house: 1,
    yard: 2,
    store: 1,
  },
}
export function exhibitionPlan(town, style = 'storybook') {
  const buildings = []
  exhibitions[town.id].forEach((row, z) => {
    row.split(' ').forEach((form, x) => {
      if (form === '-') return
      const turn = orientations[town.id][form]
      buildings.push({ id: town.id + '-' + form, x, z, ...(turn && { turn }) })
    })
  })
  return readPlan({ version: 1, theme: town.id, style, buildings })
}
