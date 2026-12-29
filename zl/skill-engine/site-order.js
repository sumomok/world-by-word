import { protectForest } from './engine.js'
import { stations, stationTitle } from './river.js'
import { compareSites } from './site-options.js'

export const chooseSite = 'select-bridge-site'
const names = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一']
const numberPattern = /[0-9零〇一二两三四五六七八九十百]+号/g

function stationOf(token) {
  const key = token
    .slice(0, -1)
    .replace(/^[〇零](?=[一二三四五六七八九]$)/, '')
    .replace('两', '二')
  const n = /^(?:0?[1-9]|1[01])$/.test(key) ? Number(key) : names.indexOf(key)
  return n > 0 && n <= stations.length ? n - 1 : null
}

// The selection is authorized by the current request, never by model output or history.
export function siteIntent(goal = '') {
  const text = goal.normalize('NFKC').replace(/\s+/g, '')
  const numbers = text.match(numberPattern) || []
  const station = numbers.length === 1 ? stationOf(numbers[0]) : null
  const named = numbers.length > 0
  const mentioned =
    named ||
    /选址|选桥址|找.*(?:地方|位置|窄|河段|桥址)|换.*(?:址|位置|河段|地方)|迁址|移到|自选|择址|选.*(?:位置|河段|窄|地方)/.test(
      text,
    )
  const ambiguous =
    named &&
    (station === null ||
      /(?:[.\-+]|[0-9一二三四五六七八九十][至到或、与和])[0-9一二三四五六七八九十]+号/.test(text))
  const inquiry =
    mentioned &&
    /[?吗么]|如果|假如|能否|是否|可否|只看|先看|比较|对比|怎么样|多少|可行|哪个|哪处|哪儿|哪里|如何|需要几|有多宽/.test(
      text,
    )
  const blocked =
    ambiguous ||
    inquiry ||
    /不要动工|不施工|不.{0,4}(换址|选址|更换|移动|迁移|改址|换位置)|别.{0,3}(换|动|选)|原地|沿用此处|(?:不|别|禁止|勿|取消|放弃|避开|排除)[^,。;]{0,6}号/.test(
      text.replace(/(?:不要|别|不|禁止)砍树/g, ''),
    )
  return { mentioned, named, station, inquiry, allowed: mentioned && !blocked }
}

export function validateSiteOrder(actions, goal, current) {
  const picks = actions.filter((a) => a.id === chooseSite)
  const intent = siteIntent(goal)
  if (picks.length) {
    if (!intent.allowed) throw new Error('尚未授权改变桥址，请明确一个 01 至 11 号桥址或要求自选地点')
    if (picks.length !== 1) throw new Error('一次只能选一个桥址')
    if (intent.named && intent.station !== picks[0].options.station)
      throw new Error('选中的位置与玩家指定编号不符，编号从 1 开始')
  }
  const work = actions.find(
    (a) =>
      a.kind === 'bridge' &&
      ![
        chooseSite,
        'observe-world',
        'analyze-terrain',
        'survey-resources',
        'test-cart',
        'test-boat',
        'test-walk',
      ].includes(a.id),
  )
  if (!work) return
  if (intent.inquiry) throw new Error('玩家在询问桥址，请说明选择，不要施工')
  if (picks.length && actions.indexOf(picks[0]) > actions.indexOf(work))
    throw new Error('请先选址再施工')
  if (intent.named && (!intent.allowed || (picks[0]?.options.station ?? current) !== intent.station))
    throw new Error('请先确认桥址编号，不得在其他位置施工')
}

// Local mode recognizes a deliberately narrow order. It never guesses a
// different location or relaxes a requested crossing when the budget fails.
export function localSitePlan(world, goal, locked = false) {
  const intent = siteIntent(goal)
  const text = goal.normalize('NFKC').replace(/\s+/g, '')
  if (
    !intent.allowed ||
    /拆|重置|闸|水门|先不|暂不|别建|不要建|不要修|不建|不要造|试航|试车|试走/.test(text)
  )
    throw new Error('请明确一个可用桥址，例如「在 02 号建通船桥」，也可点击勘测桥址比较。')
  const protect = locked || protectForest(text) || /不.*(?:砍|伐)|保护|旧木|旧料/.test(text)
  const boat = /船|高桥/.test(text),
    cart = /货车|马车|车行|通车|过车|车桥/.test(text)
  const planning = /规划|制图|方案/.test(text)
  const build = /(?:修|建|搭|架|造).{0,14}桥/.test(text)
  const onlyPick = /只选址|只选桥址/.test(text)
  const residue = text
    .replace(numberPattern, '')
    .replace(
      /不要砍树|别砍树|不砍树|禁止砍树|不伐木|不砍伐|不砍|保护林木|保护树林|护林|只用旧木|只用旧料/g,
      '',
    )
  if (
    /不|别|禁止|取消|停止|放弃|不要|暂缓|无需|不能|不用|仅看/.test(residue) ||
    (!planning && !build && !intent.named)
  )
    throw new Error('本地选址请说明建桥条件，例如「帮我选址，只用旧木建通船桥」。')
  const { rows } = compareSites(world, { cart, boat, protect })
  const narrow = !intent.named && /窄|省木|最少木/.test(text)
  if (narrow)
    rows.sort(
      (a, b) =>
        Number(!!a.reason) - Number(!!b.reason) || a.recipe.wood - b.recipe.wood || a.detour - b.detour,
    )
  const row = intent.named ? rows.find((row) => row.station === intent.station) : rows[0]
  const { station, recipe } = row
  const actions = [{ id: chooseSite, kind: 'bridge', options: { station } }]
  if (!onlyPick && (planning || build)) {
    if (row.reason)
      throw new Error(stationTitle(station) + ' · ' + row.reason + '。请勘测桥址，比较其他方案。')
    actions.push({
      id: planning ? 'plan-construction' : 'build-bridge',
      kind: 'bridge',
      options: { boat, cart, protect: recipe.protect },
    })
  }
  return {
    summary: intent.named
      ? '按指定编号预演。'
      : narrow
        ? '优先选木料需求最低、同样用料时绕行最短的常规方案。'
        : '按通行和材料要求，优先选择绕行最短的常规方案。',
    actions,
  }
}
