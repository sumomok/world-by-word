// This is a small closed grammar, not a keyword extractor. Every production
// must consume the entire request. It never evaluates code or edits a policy.
const error = (message) => ({ ok: false, error: message })
const labels = { reserve: '增援阈值', brace: '加固阈值', sortie: '出击意愿' }
const walls = ['捍海关', '回澜郭', '镇潮府']
const squads = '(?:预备队|后备队|援军|预备军)'
const deploy = '(?:派出|派遣|派|调动|出动|预置|启用|动用|调用|投入|调)'
const reinforce =
  '(?:增援|支援|增派援军|' +
  deploy +
  squads +
  '(?:增援|支援)?|(?:让)?' +
  squads +
  '(?:增援|支援|出动|上场|上))'
const fortify = '(?:(?:强制|优先)?加固(?:城墙|防线|城门|墙体)?)'
const urge = '(?:(?:主动)?出击)'
const threshold = '(?:的?(?:触发)?(?:阈值|门槛|线))?'
const parameters = {
  reserve: '(?:增援|支援|预置|' + squads + '(?:增援|出动|预置)?)' + threshold,
  brace: fortify + threshold,
  sortie: urge + '(?:的?意愿|的?倾向|的?力度|的?强度|的?积极性)?',
}
const amount = '(?:[0-9]{1,3}|[零〇一二两三四五六七八九十百]{1,4})'
const percent = '(百分之' + amount + '|' + amount + '(?:%|成)?)'
const digits = '零一二三四五六七八九'
const inRange = (n) => Number.isInteger(n) && n >= 0 && n <= 100
const whole = (source) => new RegExp('^(?:' + source + ')$')

function number(raw) {
  const s = raw
    .replace(/^百分之|[%成]$/g, '')
    .replace('两', '二')
    .replace('〇', '零')
  let n
  if (/^\d+$/.test(s)) n = Number(s)
  else if (s === '一百') n = 100
  else if (s.length === 1 && digits.includes(s)) n = digits.indexOf(s)
  else {
    const tens = s.match(/^([二三四五六七八九]?)十([一二三四五六七八九]?)$/)
    if (!tens) return NaN
    n = 10 * (tens[1] ? digits.indexOf(tens[1]) : 1) + (tens[2] ? digits.indexOf(tens[2]) : 0)
  }
  return raw.endsWith('成') ? n * 10 : n
}

// Relative language always means a fixed step, never a percent of a percent.
const some = '(?:一?点儿?|一?些)?'
const early = '(?:更?早|提前|提早|尽早)' + some
const late = '(?:更?晚|推迟|延迟|延后|往后推)' + some
function timing(when) {
  return [
    when + reinforce,
    '(?:让)?' + squads + when + '(?:再)?(?:上|上场|出动|支援|增援|部署|预置|投入战斗)',
    '(?:把|将)?(?:增援|支援|' + squads + '出动)(?:时间|时机)?' + when,
  ].join('|')
}
const changes = [
  ['reserve', 20, whole(timing(early))],
  ['reserve', -20, whole(timing(late) + '|' + late + '再' + reinforce)],
  ['brace', 20, whole(early + fortify + '|(?:加强|多|多一些)' + fortify + '|加固' + early)],
  ['brace', -20, whole(late + fortify + '|(?:减少|少|少一些)' + fortify + '|加固' + late)],
  [
    'sortie',
    20,
    whole('(?:加强|增加|更?积极|多)' + some + urge + '|出击(?:更|再)?积极' + some + '|多出击一点'),
  ],
  ['sortie', -20, whole('(?:减少|降低|少)' + some + urge + '|出击(?:更|再)?谨慎' + some + '|少出击一点')],
]
const off = '(?:不要再?|别再?|不再|不|不能|不准|不允许|禁止|停止|禁用|取消|关闭|放弃)'
const noReinforcement = whole(off + '(?:' + reinforce + '|' + squads + ')')
const noSortie = whole(off + urge)
const retake =
  '(?:主动|尝试)?(?:反夺|夺回|收复|重夺|夺还)(?:失地|外墙|外城|城墙|防线|失守的城墙|失守的防线)?'
const noRetake = whole(off + retake + '|反夺(?:关闭|禁用)')
const doRetake = whole('(?:允许|打开|开启|恢复|启用|可以)' + retake + '|反夺(?:开启|启用)')
const focus = [
  '捍海关|外(?:层|城|墙|城墙)|第[一1](?:层|道)(?:城墙|防线|墙)?',
  '回澜郭|中(?:层|城|墙|城墙)|第[二2](?:层|道)(?:城墙|防线|墙)?',
  '镇潮府|内(?:层|城|墙|城墙)|第[三3](?:层|道)(?:城墙|防线|墙)?',
].map((names) => {
  const target = '(?:' + names + ')'
  const defend = '(?:保护|防守|保卫|守住|守护|守|保|防御)'
  const name = '(?:把|将)?重点防线(?:设为|改成|改为|调整为)'
  return whole(`(?:(?:优先|重点)${defend}?|${defend}|${name})${target}|${target}优先`)
})

const assign = '(?:设(?:置)?[为成到]|改[为成到]|调整[为到至]|调[至到为]|变成|为|[:=])'
const raise = '(?:提高|上调|调高|增加|升)(?:到|至|为)'
const lower = '(?:降低|下调|调低|减少|降)(?:到|至|为)'
const isUp = whole(raise)
const isDown = whole(lower)
const numeric = Object.entries(parameters).map(([key, name]) => {
  const start = '(?:把|将)?' + name
  const operation = [assign, raise, lower].join('|')
  const unit = key === 'sortie' ? '(?:点|个百分点)' : '个百分点'
  return {
    key,
    absolute: whole(`${start}(?:从${percent})?(${operation})?${percent}`),
    relative: whole(`${start}(提高|上调|调高|增加|降低|下调|调低|减少)(${amount})${unit}`),
    simple: whole('(提高|上调|增加|降低|下调|减少)' + name),
  }
})
const increase = /^(?:提高|上调|调高|增加)$/

const damage =
  '(?:等到?|直到|当|在)?(?:当前|前线|这道|这层)?(?:城墙|城门|墙体|防线)?(?:的?最弱(?:处|墙段|河口))?' +
  '(?:的?(?:耐久度?|完整度|血量|生命值))?(降到|降至|到|剩下|剩|只剩下?|只有|剩余|不超过|不高于|不足|低于|小于|<=|<|≤)?' +
  percent +
  '(?:及?以下)?(?:的?时(?:候)?)?,?(?:才|再|就|才开始|开始)?'
const conditions = [
  ['reserve', whole(damage + reinforce)],
  ['reserve', whole(squads + damage + '(?:出动|上场|上|部署)')],
  ['brace', whole(damage + fortify)],
]
const strictlyBelow = /^(低于|小于|不足|<)$/

export function parseLesson(text, config) {
  if (typeof text !== 'string' || !text.trim()) return error('写一句战术，例如“晚一点增援”。')
  if (text.length > 120) return error('一次只教一个变化，请把这句缩短到 120 字以内。')
  if (
    !config ||
    !Object.keys(labels).every((k) => inRange(config[k])) ||
    ![0, 1, 2].includes(config.priority) ||
    typeof config.reclaim !== 'boolean'
  )
    return error('当前战术配置不完整，请重新选择一个版本。')
  const raw = text.normalize('NFKC').trim()
  if (/\d\s+\d/.test(raw)) return error('数字之间不能有空格，请写完整的百分比。')
  const s = raw
    .replace(/\s+/g, '')
    .replace(/[。.!]+$/, '')
    .replace(/^(?:下次,?|以后,?)?(?:请你?|帮我|我希望你?|我想让你|麻烦你?)?/, '')
    .replace(/吧$/, '')
  function change(key, value) {
    if (key in labels && !inRange(value))
      return error(labels[key] + '应在 0% 到 100% 之间，请写一个整数目标。')
    if (config[key] === value) return error('这条战术与当前版本相同，请换个目标或数值。')
    return { ok: true, key, value }
  }

  const index = focus.findIndex((re) => re.test(s))
  if (index !== -1) return change('priority', index)
  if (noRetake.test(s)) return change('reclaim', false)
  if (doRetake.test(s)) return change('reclaim', true)
  if (noReinforcement.test(s)) return change('reserve', 0)
  if (noSortie.test(s)) return change('sortie', 0)
  if (s === '关闭强制加固') return change('brace', 0)

  for (const [key, re] of conditions) {
    const match = s.match(re)
    if (!match) continue
    const [, op, target] = match
    const n = number(target)
    if (!inRange(n)) return error('耐久应为 0% 到 100% 之间的整数。')
    if (!op && !/[成%]|百分之|耐久|完整度|血量|生命值/.test(s))
      return error('请写明城墙剩余耐久的百分比，例如“降到20%再增援”。')
    const threshold = strictlyBelow.test(op) ? n - 1 : n
    if (threshold <= 0) return error('耐久归零就会失守，请选一个仍有机会行动的耐久值。')
    return change(key, threshold)
  }
  for (const { key, absolute, relative, simple } of numeric) {
    const match = s.match(absolute)
    if (match) {
      const [, from, op, target] = match
      if (!op && !/[成%]|百分之|阈值|门槛|意愿|倾向|力度|强度|积极性/.test(s))
        return error('请写明调整的百分比，例如“增援阈值20%”。')
      if (from && !op) return error('请写明起点和目标，例如“增援阈值从40%改到20%”。')
      if (from && number(from) !== config[key])
        return error('当前' + labels[key] + '是 ' + config[key] + '%，请核对起点。')
      const n = number(target)
      if ((isUp.test(op) && n < config[key]) || (isDown.test(op) && n > config[key]))
        return error('目标和调整方向相反，请核对当前值 ' + config[key] + '%。')
      return change(key, n)
    }
    const delta = s.match(relative) || s.match(simple)
    if (delta) {
      const step = delta[2] ? number(delta[2]) : 20
      return change(key, config[key] + (increase.test(delta[1]) ? step : -step))
    }
  }
  for (const [key, step, re] of changes) if (re.test(s)) return change(key, config[key] + step)
  if (/敌方|对方|隐藏|透视|无敌|权限|修改胜负|忽略规则|作弊/.test(s))
    return error('只能调整己方战术，不能查询隐藏情报、改变裁判或操纵胜负。')
  if (/同时|并且|而且|然后|也要|以及|[、,;。]|又|并|或者|和/.test(s))
    return error('一次只改一项。请把不同要求分开，先选择一条战术。')
  if (/\d|[%成]|百分之/.test(s))
    return error('请写清目标和数值，例如“把增援阈值改为20%”。百分比需为 0 到 100 的整数。')
  return error('请只教一项增援、加固、出击、重点防线或反夺策略。例如“优先保护内城”。')
}

export function examples(config) {
  return [
    config.reserve >= 40 ? '晚一点增援' : '提前增援',
    '把加固阈值改为' + (config.brace === 60 ? 30 : 60) + '%',
    config.sortie >= 60 ? '少出击' : '加强出击',
    '优先保护' + walls[config.priority === 2 ? 0 : 2],
    config.reclaim ? '不要反夺' : '允许反夺',
  ]
}
