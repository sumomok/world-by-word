import { gateBoards, gateState, capacity } from './gate.js'
import { bridgeRecipe, verifyRecipe, loadProbe } from './workbench.js'
import { defaultStation, crossing, stationTitle } from './river.js'
// All simulation state is JSON. No dependency on the UI, renderer or a model provider.
const site = (width) => ({
  width,
  terrain: false,
  surveyed: false,
  plan: null,
  stock: 0,
  delivered: 0,
  dug: false,
  placed: false,
  joined: false,
  built: false,
  verified: false,
})
export const names = { bridge: '木桥', gate: '水门' }
export const initial = () => ({
  revision: 0,
  forest: 24,
  salvage: 8,
  stone: 16,
  observed: false,
  station: defaultStation,
  bridge: site(crossing(defaultStation).width),
  gate: { ...site(capacity), boards: 0 },
  opened: false,
})
export const title = (kind, p) =>
  kind === 'gate'
    ? '引水闸'
    : p?.components
      ? (p.components.pier ? '双跨' : '单跨') + (p.components.raised ? '高桥' : '板桥')
      : (p?.cart ? '车行' : '人行') + (p?.boat ? '高桥' : '木桥')
const requireThat = (ok, message) => {
  if (!ok) throw new Error(message)
}
export function design(kind, s, options) {
  if (kind === 'bridge' && options.components)
    return bridgeRecipe(s.width, options.components, options.protect)
  const bridge = kind === 'bridge'
  const cart = bridge && !!options.cart,
    boat = bridge && !!options.boat
  return {
    cart,
    boat,
    protect: !!options.protect,
    wood: s.width + (cart ? 4 : 0) + (boat ? 2 : 0),
    stone: (bridge ? 4 : 6) + (cart ? 2 : 0) + (boat ? 2 : 0),
    load: cart ? 1500 : 300,
    clearance: boat ? 3 : 1,
  }
}
export function relocate(world, station) {
  const section = crossing(station)
  if (station === world.station) return world
  const s = world.bridge
  requireThat(
    !s.placed && !s.dug && !s.stock && !s.delivered && !s.built,
    '此处已备料或开挖，请先手动回收桥梁工地。',
  )
  return { ...world, station, bridge: site(section.width), revision: world.revision + 1 }
}
export function validateStation(world) {
  const station = world.station ?? defaultStation
  const boards = gateBoards(world.gate)
  requireThat(!world.opened || boards > 0, '空槽不能升降')
  world = { ...world, gate: { ...world.gate, boards } }
  requireThat(world.bridge.width === crossing(station).width, '桥址与实测跨度不匹配')
  if (world.bridge.plan?.components) {
    const plan = verifyRecipe(world.bridge.width, world.bridge.plan)
    return { ...world, station, bridge: { ...world.bridge, plan } }
  }
  return { ...world, station }
}
const registry = []
function register(id, name, hint, run) {
  registry.push({ id, name, hint, run })
}
register('observe-world', '观察世界', '查看两岸、河水与工地现状', ({ w }) => {
  w.observed = true
  return (
    '河谷有两处工地。上游可设水门，下游适合架桥。' +
    (w.gate.built
      ? '水门' + gateState(w).label + '，装有 ' + gateBoards(w.gate) + ' 块闸板。'
      : '河水畅通。')
  )
})
register('analyze-terrain', '分析地形', '测量当前工地的跨度与岸高', ({ w, s, kind }) => {
  s.terrain = true
  return (
    (kind === 'bridge' ? stationTitle(w.station) + '，' : '') +
    '河宽 ' +
    s.width +
    ' 米，' +
    (kind === 'bridge' ? '两岸等高，桥台各需 2 米。' : '两岸收窄，适合安装升降闸板。')
  )
})
register('survey-resources', '调查资源', '清点林木、旧料与可用石材', ({ w }) => {
  return '林木 ' + w.forest + '，可回收木料 ' + w.salvage + '，石料 ' + w.stone + '。'
})
register(
  'plan-construction',
  '规划建造',
  '按场地、通行条件和资源生成方案',
  ({ w, s, kind, options }) => {
    requireThat(s.terrain && s.surveyed, '请先分析地形并调查资源')
    requireThat(!s.placed, '已安放材料，请先拆除再调整方案')
    const p = design(kind, s, options)
    requireThat(
      p.wood <= s.stock + s.delivered + w.salvage + (p.protect ? 0 : w.forest),
      '旧木不足。可先拆除闲置设施回收木料，或允许使用林木。',
    )
    requireThat(p.stone <= w.stone, '石料不够，请先回收其他工程的石料')
    s.plan = p
    return (
      title(kind, p) +
      '需要木料 ' +
      p.wood +
      '、石料 ' +
      p.stone +
      '。' +
      (p.protect ? '只使用回收木料。' : '优先使用旧木。')
    )
  },
)
register('gather-material', '采集材料', '优先回收旧木，按缺口采伐林木', ({ w, s, p }) => {
  const n = Math.max(0, p.wood - s.stock - s.delivered)
  const recycled = Math.min(w.salvage, n),
    cut = n - recycled
  requireThat(!p.protect || !cut, '保护林木时旧料不足，请重新规划')
  requireThat(cut <= w.forest, '可采木料不足')
  w.salvage -= recycled
  w.forest -= cut
  s.stock += n
  return '回收 ' + recycled + ' 份旧木，采伐 ' + cut + ' 份林木。料场现有 ' + s.stock + ' 份。'
})
register('transport-material', '运输材料', '将已备好的木料从料场送到工地', ({ s, p }) => {
  requireThat(s.stock + s.delivered >= p.wood, '请先采集材料')
  s.delivered += s.stock
  s.stock = 0
  return '木料已送到河岸，现场共 ' + s.delivered + ' 份。'
})
register('dig-terrain', '开挖地基', '在两岸开挖基础槽，准备安装支座', ({ s }) => {
  s.dug = true
  return '已开挖两岸基槽，深 0.6 米。'
})
register('place-material', '放置材料', '铺设石基，将木梁与板材就位', ({ w, s, p, kind }) => {
  requireThat(s.dug && s.delivered >= p.wood, '需要先运齐木料、开挖地基')
  requireThat(!s.placed && w.stone >= p.stone, '材料已就位或石料不足')
  w.stone -= p.stone
  w.salvage += s.delivered - p.wood
  s.delivered = 0
  s.placed = true
  if (kind === 'gate') s.boards = capacity
  return p.stone + ' 份石料筑基，' + p.wood + ' 份木料就位。'
})
register('connect-parts', '连接部件', '将承重部件固定在两岸基座上', ({ s, kind }) => {
  requireThat(s.placed, '请先放置材料')
  s.joined = true
  return kind === 'bridge' ? '已固定桥台与桥面横梁。' : '已连接滑槽、闸架与升降杆。'
})
register('build-bridge', '建造桥梁', '完成桥面、护栏及两岸引道', ({ s, kind, p }) => {
  requireThat(kind === 'bridge' && s.joined, '请先连接桥梁部件')
  s.built = true
  return title(kind, p) + '已合龙，等待通行验收。'
})
register('build-water-gate', '建造水门', '安装可升降的闸板，调节上游水位', ({ w, s, kind }) => {
  requireThat(kind === 'gate' && s.joined, '请先连接水门部件')
  s.built = true
  w.opened = false
  return '闸板安装完成，水门关闭，上游蓄水。'
})
register('verify-construction', '建造验收', '检查基础、连接、材料与通行条件', ({ s, p, kind, w }) => {
  if (kind === 'bridge' && p.components) verifyRecipe(s.width, p)
  const need = design(kind, s, p)
  requireThat(s.built && s.dug && s.placed && s.joined, '结构尚未完工')
  requireThat(p.wood >= need.wood && p.stone >= need.stone, '用料未达到方案要求')
  if (kind === 'bridge')
    requireThat(p.load >= need.load && p.clearance >= need.clearance, '桥梁未满足通行条件')
  s.verified = true
  return (
    '验收通过 · ' +
    (kind === 'bridge'
      ? '设计载荷 ' + p.load + ' kg，净空 ' + p.clearance + ' 米。'
      : '已安装 ' + gateBoards(w.gate) + ' 块闸板，当前' + gateState(w).label + '。')
  )
})
export const skills = registry.map(({ run, ...info }) => info)
export function execute(world, { id, kind, options = {} }) {
  const skill = registry.find((a) => a.id === id)
  requireThat(skill && Object.hasOwn(names, kind), '未知操作或工地')
  const w = structuredClone(world),
    s = w[kind]
  if (id === 'build-bridge' || id === 'build-water-gate') requireThat(!s.built, '工程已完成，请直接验收')
  if (registry.indexOf(skill) >= 4) requireThat(s.plan, '请先规划建造')
  if (id === 'survey-resources') s.surveyed = true
  const result = skill.run({ w, s, kind, options, p: s.plan })
  w.revision++
  return { world: w, result }
}
export function dismantle(world, kind) {
  const w = structuredClone(world),
    s = w[kind]
  w.salvage += s.stock + s.delivered + (kind === 'gate' ? gateBoards(s) : s.placed ? s.plan.wood : 0)
  if (s.placed) w.stone += s.plan.stone
  w[kind] = site(s.width)
  if (kind === 'gate') {
    w.opened = false
    w.gate.boards = 0
  }
  w.revision++
  return w
}
export function toggle(world) {
  requireThat(world.gate.verified, '请先建造并验收水门')
  requireThat(gateBoards(world.gate) > 0, '水门是空槽，请先插入闸板。')
  return { ...world, opened: !world.opened, revision: world.revision + 1 }
}
// Return only the missing prerequisites. An inspection alone never starts a build.
export function sequence(w, kind, target, options = {}) {
  const end = skills.findIndex((a) => a.id === target),
    s = w[kind]
  requireThat(end >= 0 && Object.hasOwn(names, kind), '未知技能或工地')
  requireThat(!((end === 9 && kind !== 'bridge') || (end === 10 && kind !== 'gate')), '技能与工地不匹配')
  if (end < 3 || end === 11) return [target]
  const steps = []
  const add = (i) => steps.push(skills[i].id)
  if (!w.observed) add(0)
  if (!s.terrain) add(1)
  if (!s.surveyed) add(2)
  const p = design(kind, s, options)
  if (!s.plan || JSON.stringify(s.plan) !== JSON.stringify(p) || (end === 3 && !s.placed)) add(3)
  if (end >= 4 && !s.placed && s.delivered + s.stock < p.wood) add(4)
  if (end >= 5 && !s.placed && s.delivered < p.wood) add(5)
  if (end >= 6 && !s.dug) add(6)
  if (end >= 7 && !s.placed) add(7)
  if (end >= 8 && !s.joined) add(8)
  if (end >= 9) {
    if (!s.built) add(kind === 'bridge' ? 9 : 10)
    add(11)
  }
  return steps.length ? steps : []
}
// A user's forest constraint applies even when a model omits or reverses the flag.
export function protectForest(text = '') {
  const t = text.normalize('NFKC').replace(/\s+/g, '')
  return /(?:不(?:要|准|许|可|能|允许|需要)?|别|禁止|勿|不能够|避免)(?:再|去|随便)?(?:砍|伐|采伐|动(?:一棵|任何)?树|(?:使)?用林木)|(?:树|林木)[^，。；,;]{0,8}(?:别|不|禁止|勿)(?:动|砍|伐)|保留.*树|保护.*(?:树|林)|护林|只(?:使)?用(?:旧木|旧料|回收)|不破坏.*林/.test(
    t,
  )
}
export function parse(text, selected, defaults = {}) {
  const t = text.trim()
  requireThat(
    !/拆除|拆掉|拆桥|拆闸|重置|不要建|别建/.test(t),
    '请通过工地下方的拆除按钮或右上角重置按钮确认操作。',
  )
  const kind = /水门|水闸|闸门|闸坝/.test(t)
    ? 'gate'
    : /桥|过河|对岸|马车|行船|通船/.test(t)
      ? 'bridge'
      : selected
  const options = { ...defaults }
  if (/马车|车行|重载|货车/.test(t)) options.cart = true
  if (/人行|不需要马车|不用过马车/.test(t)) options.cart = false
  if (/行船|通船|高桥|船只|过船/.test(t)) options.boat = true
  if (/低桥|不需.*船/.test(t)) options.boat = false
  const protectedGoal = protectForest(t)
  if (protectedGoal || /不.*砍|旧木|旧料/.test(t)) options.protect = true
  else if (/允许.*砍|使用林木/.test(t) && !/不允许|不要|禁止/.test(t)) options.protect = false
  if (/开闸|关闸|打开水门|关闭水门/.test(t)) return { kind: 'gate', open: /开闸|打开/.test(t) }
  const matches = [
    /观察|勘察|探索|看看/,
    /地形|河宽|测量/,
    /调查|资源|库存/,
    /规划|方案/,
    protectedGoal ? /采集/ : /采集|采伐/,
    /搬运|运输/,
    /挖掘|开挖/,
    /放置|铺设/,
    /连接|拼接/,
    null,
    null,
    /验收|检查/,
  ]
  let i = matches.findIndex((re) => re?.test(t))
  if (i < 0 && /桥|过河|对岸|水门|水闸|闸门|马车|行船|通船|建造/.test(t)) i = kind === 'gate' ? 10 : 9
  requireThat(i >= 0, '暂时没识别出目标。试试「造一座能过马车的桥」或点选技能。')
  return { kind, id: skills[i].id, options }
}

// A route probe is separate from structural acceptance. A sound footbridge can still block a boat.
export function passage(w, mode, kg) {
  const b = w.bridge
  requireThat(b.verified, '请先完成桥梁验收')
  if (mode === 'load') return loadProbe(b.plan.load, kg)
  if (mode === 'walk') return { ok: true, message: '行人可以通过。' }
  if (mode === 'cart') {
    if (b.plan.load < 1200)
      return { ok: false, message: '货车重 1200 kg，超过这座桥的设计载荷。可拆除后建一座马车桥。' }
    return { ok: true, message: '载货车可沿加宽的桥面通过。' }
  }
  requireThat(mode === 'boat', '未知通行方式')
  if (b.plan.components && b.plan.channel < 3)
    return { ok: false, message: '桥墩挤占航道，剩余宽度 ' + b.plan.channel + ' 米，小船需要 3 米。' }
  if (b.plan.clearance < 1.5)
    return { ok: false, message: '船高 1.5 米，桥下净空不足。可拆除后建一座通船高桥。' }
  if (gateState(w).closed) return { ok: false, message: '小船可穿过桥洞，但上游水门关闭。请先开闸。' }
  return { ok: true, message: '航线畅通，小船可沿河上行。' }
}
