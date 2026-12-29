import { capacity, gateBoards } from './gate.js'

export const boardAction = 'adjust-boards'
export function mentionsBoards(text) {
  return /闸板|门板|抽板|插板|水门.{0,4}木板/.test(text)
}
export function boardIntent(text) {
  return mentionsBoards(text) && /抽|插|补齐|补回|保留|调到|调整为|补满/.test(text)
}
const number = (x) => (/^[0-6]$/.test(x) ? Number(x) : '零一二三四五六'.indexOf(x.replace('两', '二')))

// The model chooses a sequence, but only a single explicit, quantified board
// instruction can authorize a target. Never infer a count from model prose.
export function requestedBoards(world, goal = '') {
  if (!mentionsBoards(goal) || !world.gate.verified) return null
  const text = goal
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/(?:不要|别|禁止|不允许)砍树/g, '不砍树')
  if (
    /[?吗么]|假如|如果|能否|是否|可否|怎么|多少|只看|只规划|只预演|别|禁止|不要|不准|不能|不许|不动|不抽|不插|暂缓|先不|无需|不用|请勿|不必|不允许|取消|暂不|不执行|不改变/.test(
      text,
    )
  )
    return null
  const parts = text
    .split(/[,。;！!、]/)
    .filter((s) => /闸板|门板|抽|插|补回|保留/.test(s) && !/^保留.*树/.test(s))
  if (text.indexOf('桥') >= 0 && text.indexOf('桥') < text.search(/闸板|门板|木板/)) return null
  if (parts.length !== 1 || !/闸板|门板|水门.*木板/.test(parts[0])) return null
  const op = parts[0]
    .replace(/^(?:请|帮我|先|再|然后|把|将|从|上游|水门|的|里|上)+/, '')
    .replace(/水门的?|闸板|门板|木板/g, '')
  const count = gateBoards(world.gate)
  let target
  if (/^(?:(?:全部|全都|都)抽(?:出|掉|走|下|空)?|抽(?:出|掉|走|下)?全部|抽空)$/.test(op)) target = 0
  else if (/^(?:全部插回|全部插入|补齐|插满|补满)$/.test(op)) target = capacity
  else {
    const match =
      /^(抽出|抽走|抽掉|抽下|抽|插入|插回|插|补回|补上|保留|留|调到|调整为)([0-6零一二三四五六两])块$/.exec(
        op,
      )
    if (!match) return null
    const n = number(match[2])
    target = match[1].startsWith('抽') ? count - n : /^[插补]/.test(match[1]) ? count + n : n
  }
  return target >= 0 && target <= capacity ? target : null
}
export function localBoardPlan(world, goal, protect = false) {
  const boards = requestedBoards(world, goal)
  if (boards === null)
    throw new Error(
      '请先验收水门，再明确数量，例如「抽出两块闸板」或「把水门闸板全部抽出，不砍树搭一座人行桥」。',
    )
  const actions = [{ id: boardAction, kind: 'gate', options: { boards } }]
  const rest = goal
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .split(/[,。;！!、]/)
    .filter((s) => s && !mentionsBoards(s))
    .join('')
  const build = rest.replace(/(?:不要|别|禁止|不允许)砍树|不砍树|不砍伐|不伐木|保护林木|只用旧木/g, '')
  if (build) {
    if (
      !/^(?:请|帮我|再|然后|用旧木|用回收的木料)*(?:建造|架设|搭建|修建|造|建|搭|架|修)(?:一座|座)?(?:可|能|让|过|通|船|货车|马车|人行|木|车行|高|的)*桥$/.test(
        build,
      )
    )
      throw new Error('本地组合支持先调节闸板再建桥。请把其他目标分开操作。')
    if (world.bridge.built) throw new Error('桥梁已经完工，未调节闸板。')
    actions.push({
      id: 'build-bridge',
      kind: 'bridge',
      options: {
        cart: /货车|马车|车行/.test(build),
        boat: /船|高桥/.test(build),
        protect:
          protect ||
          /不砍|不伐|保护|只用旧木|不要砍|别砍|禁止砍|不允许砍/.test(goal) ||
          !!world.bridge.plan?.protect,
      },
    })
  }
  return { summary: '按指定数量调整闸板' + (build ? '，再用现有材料建桥。' : '。'), actions }
}
