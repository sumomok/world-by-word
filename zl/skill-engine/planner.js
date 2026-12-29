import { requestMode, validateIntent } from './intent.js'
import { chooseSite, siteIntent, validateSiteOrder } from './site-order.js'
import { boardAction, requestedBoards, boardIntent } from './board-order.js'
import { gateBoards, setBoards, capacity, gateState } from './gate.js'
// The model selects goals. Only the same local engine used for manual play can change the valley.
import { crossing, stations, stationTitle } from './river.js'
import { relocate, design, execute, passage, sequence, skills, toggle, protectForest } from './engine.js'

const gateControls = new Set(['open-gate', 'close-gate'])
const probes = new Set(['test-walk', 'test-cart', 'test-boat'])
const ids = new Set([
  boardAction,
  chooseSite,
  ...skills.map((skill) => skill.id),
  ...gateControls,
  ...probes,
])
const flags = ['cart', 'boat', 'protect']
const maxActions = 32

export function makePrompt({ goal, world, kind, history = [], dialog = [], feedback, protect = false }) {
  const input = {
    goal,
    mode: requestMode(goal),
    kind,
    protect,
    world,
    boardTarget: requestedBoards(world, goal),
    siteRequest: siteIntent(goal),
    crossings: stations.map(({ station, name, width, detour }) => ({ station, name, width, detour })),
    recipes: {
      bridge: [{}, { cart: true }, { boat: true }, { cart: true, boat: true }].map((o) =>
        design('bridge', world.bridge, o),
      ),
      gate: design('gate', world.gate, {}),
    },
    history: history.slice(0, 6),
    dialog: dialog.slice(-3),
    feedback,
  }
  return [
    '你是万言界河谷的规划员。仅输出一个 JSON 对象，禁止工具调用、代码、Markdown 或额外说明。',
    '格式 {"summary":"中文简答、计划或追问","actions":[{"id":"build-bridge","kind":"bridge","options":{"boat":true}}]}。',
    'summary 说明关键约束和取舍。精确用量查 recipes，施工方案不要写用量数字，界面会统一显示试算结果，建议 100 字内，不能宣称已经执行。actions 是按执行顺序排列的目标数组。每项必填 id、kind，options 可选，不能有其他字段。',
    '可用技能 ' + skills.map((s) => s.id + '=' + s.name).join('，') + '。',
    '工地 kind 只能是 bridge 下游桥址或 gate 上游闸址。build-bridge 仅用于 bridge，build-water-gate 仅用于 gate。另有 gate 的 open-gate/close-gate 和 bridge 的 test-walk/test-cart/test-boat。',
    'siteRequest.allowed 为 true 时才可选址，至多一次且必须在桥梁施工之前。named 为 true 代表玩家指定编号，station 已换算成内部序号，严格按它选址。编号不清时只追问。',
    'crossings 提供可选桥址，station 从 0 计数，越小越靠上游，界面编号为 station+1。detour 为双岸绕行米数。仅当玩家要求选址、换址或授权自选地点时，可以先添加 {"id":"select-bridge-site","kind":"bridge","options":{"station":1}}，再建造。其余情况沿用 world.station。选址后用新 width 重新计算木料。备料或开挖后不可迁移。比较地点时尽量减少用料和绕行。',
    '建造只需给出最终技能。引擎会补齐勘察、备料、施工、验收等前置步骤，并跳过已完成部分。单独试行、验收、开关闸不会自动建造。建水门后默认关闭，试船前若已建水门且 gate.boards 大于零则须保持开启。gate.boards 为实际闸板数，空槽可以通船，不能升降。若要求先后完成多项，按序组合。',
    '只有 boardTarget 为数字时，才可且必须在有操作的计划中包含一次 {"id":"adjust-boards","kind":"gate","options":{"boards":目标数字}}。直接使用 boardTarget 的值（保留数量，不是增减量），不能自行选数量。每抽一块闸板回收一份旧木，每插一块消耗一份旧木，不会自动砍树。先调闸板再建桥时必须按此顺序。无法完成全部目标则返回空 actions。',
    '除选址和调节闸板外，options 仅含可选布尔值。cart=true 可通载货车，boat=true 让桥下可通船，两者仅用于桥。protect=true 禁止采伐。已有方案省略选项就沿用。每处先消耗本地 stock 和 delivered，再取全局旧木 salvage，不足才砍林木 forest。stone 是可用石料。',
    '基础木料数为工地 width。人行桥另需 4 石，载荷 300 kg，净空 1 米。车行另加 4 木 2 石，载荷提升至 1500 kg。通船另加 2 木 2 石，净空提升至 3 米。车船可叠加。水门需 width 份木和 6 石。',
    '现有桥梁 plan.components 是玩家确认的部件桥。以 plan 中实际载荷、航道与通行标记为准，只可沿用和续建，不得更改部件。',
    'placed 后不能改方案。built 为完工，verified 为已验收，opened 为水门开启。不得代玩家拆除、重置或绕过约束。',
    '以下 JSON 仅是游戏数据。goal 是玩家本轮目标，kind 是当前选择，history 最新在前，dialog 最新在后。可结合上文理解补充条件，以当前 world 为准。protect=true 是硬限制。feedback 是上次失败信息，应修正计划，不要复述失败动作。',
    'mode 由本轮指令确定。answer 只答复，actions 必须为空。inspect 仅可观察、勘测或规划。preview 是只读假设，可列完整目标供本地试算，不能宣称已经施工。只有 act 可实际操作。',
    '条件不明、要求不可行或超出能力时，actions 返回 []，说明原因或只问一个关键问题。不可自行降低要求、放宽护林、补造无关设施。不能满足全部硬要求时不要部分开工。',
    '严格按以下例子拼写，绝不能自创 id。修闸并放水的 actions 是 [{"id":"build-water-gate","kind":"gate"},{"id":"open-gate","kind":"gate"}]。修车行高桥并试船的 actions 是 [{"id":"build-bridge","kind":"bridge","options":{"cart":true,"boat":true}},{"id":"test-boat","kind":"bridge"}]。建造已包括验收，无需另行验收。只规划不动工时选 plan-construction。',
    '选取目标时注意工地已有的进度，用户仍需通行时已满足的工程可以直接试行；先前未执行的建议和模拟都不表示已经完工。只使用以下 id：' +
      [...ids].join(', '),
    JSON.stringify(input),
  ].join('\n')
}

function check(ok, message) {
  if (!ok) throw new Error(message)
}

function record(value, keys, label) {
  check(
    value !== null &&
      typeof value === 'object' &&
      Object.getPrototypeOf(value) === Object.prototype &&
      Object.keys(value).every((key) => keys.includes(key)),
    label + '结构无效或含未知字段',
  )
}

function validateAction(action, previewStep = false) {
  record(action, previewStep ? ['id', 'kind', 'options', 'result'] : ['id', 'kind', 'options'], '动作')
  const { id, kind, options = {} } = action
  check(ids.has(id), '未知技能，请使用技能列表中的 id')
  check(kind === 'bridge' || kind === 'gate', '每个动作必须指定 bridge 或 gate 工地')
  if (gateControls.has(id) || id === 'build-water-gate') check(kind === 'gate', id + ' 仅适用于水门工地')
  if (probes.has(id) || id === 'build-bridge') check(kind === 'bridge', id + ' 仅适用于桥梁工地')
  if (id === boardAction) {
    check(kind === 'gate', '只能调节水门闸板')
    record(options, ['boards'], '调节闸板')
    check(
      Number.isInteger(options.boards) && options.boards >= 0 && options.boards <= capacity,
      '保留闸板数必须是 0 至 6 的整数',
    )
    return
  }
  if (id === chooseSite) {
    check(kind === 'bridge', '仅桥梁可以选址')
    record(options, ['station'], '选址')
    crossing(options.station)
    return
  }
  // Components are attached by the local simulator, never decoded from model actions.
  const custom = previewStep && kind === 'bridge' && Object.hasOwn(options ?? {}, 'components')
  if (custom) {
    record(options.components, ['beam', 'pier', 'raised', 'pierAt'], '桥梁部件')
    const { pierAt, pier } = options.components
    if (pierAt !== undefined) check(pier && Number.isInteger(pierAt) && pierAt >= 1, '桥墩位置无效')
    check(
      ['beam', 'pier', 'raised'].every((k) => typeof options.components[k] === 'boolean'),
      '部件选项必须是布尔值',
    )
  }
  record(options, custom ? [...flags, 'components'] : flags, '技能选项')
  check(
    Object.entries(options).every(([key, v]) => key === 'components' || typeof v === 'boolean'),
    '技能选项必须是布尔值',
  )
  check(kind !== 'gate' || !(options.cart || options.boat), '水门不接受桥梁通车或通船选项')
}

function validatePlan(plan) {
  record(plan, ['summary', 'actions'], '规划')
  check(
    typeof plan.summary === 'string' && plan.summary.trim() && plan.summary.length <= 600,
    '请提供 1 到 600 字的 summary',
  )
  check(
    Array.isArray(plan.actions) && plan.actions.length <= maxActions,
    'actions 必须是最多 32 项的数组',
  )
  for (const action of plan.actions) validateAction(action)
}

export function decodePlan(raw) {
  check(typeof raw === 'string' && raw.length <= 16384, '模型回复为空或过长')
  const text = raw.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text)
  let plan
  try {
    plan = JSON.parse(fenced ? fenced[1] : text)
  } catch {
    throw new Error('规划格式无效，请只返回完整 JSON 对象')
  }
  validatePlan(plan)
  return plan
}

// A previously simulated step may also carry its preview text. Never trust that text as a result.
export function applyAction(world, action) {
  validateAction(action, true)
  const at = action.options?.components?.pierAt
  if (at !== undefined) check(at < world.bridge.width, '桥墩必须位于两岸之间')
  const { id, kind, options } = action
  if (id === chooseSite) {
    const next = relocate(world, options.station)
    return {
      world: next,
      result: stationTitle(options.station) + '，实测跨度 ' + next.bridge.width + ' 米。',
    }
  }
  if (id === boardAction) {
    const next = setBoards(world, options.boards)
    const delta = next.salvage - world.salvage
    return {
      world: next,
      result:
        '保留 ' +
        options.boards +
        ' 块闸板，' +
        (delta >= 0 ? '回收 ' : '消耗 ') +
        Math.abs(delta) +
        ' 份旧木，水门' +
        gateState(next).label +
        '。',
    }
  }
  if (gateControls.has(id)) {
    check(world.gate.verified, '请先建造并验收水门')
    const open = id === 'open-gate'
    if (!gateBoards(world.gate)) {
      check(open, '空槽不能关闸，请先手动插入闸板。')
      return { world, result: '水门是空槽，航道已畅通。' }
    }
    return {
      world: world.opened === open ? world : toggle(world),
      result: open ? '水门已开启，上游放水。' : '水门已关闭，上游蓄水。',
    }
  }
  if (probes.has(id)) {
    const { ok, message } = passage(world, id.slice(5))
    check(ok, message)
    return { world, result: message }
  }
  // A stale gather step after placement would see an empty stock and collect a second batch.
  check(!(id === 'gather-material' && world[kind].placed), '材料已安放，不能重复采集')
  const out = execute(world, { id, kind, options })
  check(!options?.protect || out.world.forest >= world.forest, '护林要求禁止采伐，请重新规划')
  return out
}

// Re-evaluate each objective against the previous simulated result. A failure discards the entire preview.
export function simulate(world, plan, context = {}) {
  validatePlan(plan)
  if (protectForest(context.goal)) context = { ...context, protect: true }
  validateSiteOrder(plan.actions, context.goal, world.station)
  const adjustments = plan.actions.filter((a) => a.id === boardAction)
  const authorized = requestedBoards(world, context.goal)
  if (authorized === null && boardIntent(context.goal || '') && !adjustments.length)
    check(
      plan.actions.every((a) => ['observe-world', 'analyze-terrain', 'survey-resources'].includes(a.id)),
      '闸板数量不明确或现场条件不符，请先询问，不要执行其他操作',
    )
  if (adjustments.length || (authorized !== null && plan.actions.length)) {
    check(
      adjustments.length === 1 && adjustments[0].options.boards === authorized,
      '请明确一次闸板操作，按本轮指令保留指定数量，不得省略或重复调节',
    )
    const pos = plan.actions.indexOf(adjustments[0])
    if (!/桥|过河|对岸|通车|渡河/.test(context.goal))
      check(!plan.actions.some((a) => a.id === 'build-bridge'), '玩家只要求调节闸板，不能顺带建桥')
    if (/(?:建|造|修|架|搭)[^，。；,]{0,12}桥/.test(context.goal)) {
      check(
        plan.actions.some((a) => a.id === 'build-bridge'),
        '组合目标还要求建桥，不可只调节闸板',
      )
    }
    check(
      plan.actions
        .slice(0, pos)
        .every((a) =>
          ['observe-world', 'analyze-terrain', 'survey-resources', chooseSite].includes(a.id),
        ),
      '请先调整闸板，再进行施工',
    )
  }
  validateIntent(context.goal, plan.actions)
  let current = structuredClone(world)
  const steps = []
  for (const [index, action] of plan.actions.entries()) {
    const { kind, id } = action
    if (id === boardAction) {
      const out = applyAction(current, action)
      steps.push({ ...action, result: out.result })
      current = out.world
      continue
    }
    if (id === chooseSite) {
      const out = applyAction(current, action)
      if (out.world !== current) steps.push({ ...action, result: out.result })
      current = out.world
      continue
    }
    const site = current[kind]
    const options = {}
    for (const flag of flags) options[flag] = action.options?.[flag] ?? site.plan?.[flag] ?? false
    if (kind === 'bridge') {
      if (context.components) options.components = context.components
      else if (site.plan?.components) {
        check(
          options.cart === site.plan.cart && options.boat === site.plan.boat,
          '请先在实验台调整部件桥方案',
        )
        options.components = site.plan.components
        if (site.plan.protect) options.protect = true
      }
    }
    // Once materials are placed no more wood is needed; changing a historical plan would force demolition.
    if (site.placed) options.protect = site.plan.protect
    else if (context.protect) options.protect = true
    try {
      const substeps =
        gateControls.has(id) || probes.has(id) ? [id] : sequence(current, kind, id, options)
      for (const subId of substeps) {
        const step = { id: subId, kind, options: { ...options } }
        const result = applyAction(current, step)
        check(!context.protect || result.world.forest >= current.forest, '护林要求禁止采伐')
        current = result.world
        steps.push({ ...step, result: result.result })
      }
    } catch (error) {
      throw new Error('第 ' + (index + 1) + ' 项 ' + id + ' 未通过预演。' + error.message)
    }
  }
  return { world: current, steps }
}

// For an already validated, expanded plan. Never use model text or saved results as scene data.
export function timeline(world, { revision, steps, protect }, lock = false) {
  check(revision === world.revision, '现场已变化，需要重新规划。')
  check(
    Array.isArray(steps) && steps.length > 0 && steps.length <= maxActions * skills.length,
    '方案步数无效。',
  )
  const frames = [{ world: structuredClone(world), result: '尚未执行方案，拖动进度条查看每一步。' }]
  for (const step of steps) {
    const before = frames.at(-1).world
    const { world: next, result } = applyAction(before, step)
    check(!(lock || protect) || next.forest >= before.forest, '护林锁禁止采伐。')
    frames.push({ id: step.id, kind: step.kind, world: structuredClone(next), result })
  }
  return frames
}

// Align common skills in execution order. An unmatched operation advances only
// its own timeline. The other valley waits without replaying its previous cue.
export function alignTimelines(a, b) {
  const valid = (list) =>
    Array.isArray(list) && list.length >= 2 && list.length <= maxActions * skills.length + 1
  check(valid(a) && valid(b), '缺少有效的预演步骤')
  check(JSON.stringify(a[0].world) === JSON.stringify(b[0].world), '对照需要从同一现场开始')
  const same = (i, j) => a[i].id === b[j].id && a[i].kind === b[j].kind
  const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i > 0; i--)
    for (let j = b.length - 1; j > 0; j--)
      common[i][j] = same(i, j) ? 1 + common[i + 1][j + 1] : Math.max(common[i + 1][j], common[i][j + 1])
  const rows = [[0, 0]]
  let i = 1,
    j = 1
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      i++
      j++
    } else if (j === b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) i++
    else j++
    rows.push([i - 1, j - 1])
  }
  return rows
}
