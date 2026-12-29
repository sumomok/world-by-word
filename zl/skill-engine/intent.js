import { overview } from './checkpoints.js'
import { parse, protectForest } from './engine.js'
import { siteIntent } from './site-order.js'
import { mentionsBoards } from './board-order.js'

// Decide authority from this turn, never from model output or a previous proposal.
// A dry run may use the full simulation but has no route to the execution queue.
export function stopRequest(goal) {
  return /^(?:请|先|马上|立即|帮我)*(?:取消|停工|停止|暂缓|放弃|算了|住手|停下|到此为止)(?:一下|所有|当前|这个|任务|操作|指令|方案|施工|建造|工程|执行|吧|了|[!。])*$/u.test(
    goal.normalize('NFKC').replace(/\s+/g, ''),
  )
}
export function requestMode(goal = '') {
  const t = goal.normalize('NFKC').replace(/\s+/g, '')
  const stop = /取消|停工|停止|暂停|暂缓|放弃|算了|住手|停下|到此为止/
  const deny =
    /(?:不(?:要|准|许|可|能|允许|需要|想|用|必)?|别|勿|禁止|无需|避免)(?:再|去|给我|帮我|直接|自动|真的|实际|继续|随意|擅自|马上)*(?:开闸|关闸|开水门|关水门|打开|关闭|升闸|落闸|抽|插|补板|(?:动|碰|把|将|改)[^,。;]{0,8}(?:桥|闸|水门)|换址|选址|建|修|造|搭|架|拆|挖|采集|搬运|改动|改变|操作|执行|启动|开始)/
  if (stop.test(t) || deny.test(t.replace(/能不能|可不可以|要不要|会不会/g, ''))) return 'answer'
  if (/只(?:需|要|想)?(?:规划|给方案|看方案|做方案|出方案|调查|勘察|分析|观察)|仅规划/.test(t))
    return 'inspect'
  const noWork =
    /(?:不(?:要|准|许|可|能|允许|需要|想|用|必)?|别|勿|禁止|无需)(?:直接|实际|真的|马上|自动|开始|继续)*(?:施工|动工|开工)/
  if (
    /预演|试算|试搭|模拟|假设|假如|如果|想看|看看|只看|先看|先试试|只试试|先试一下|试建|试造|试着建|试着修|试着搭|看一下|看一看|看下效果/.test(
      t,
    )
  )
    return 'preview'
  if (noWork.test(t)) return 'answer'
  const question =
    /[?吗]|么[呢啊呀嘛。!]*$|能不能|可不可以|行不行|能否|可否|是否|有没有|如何|怎么|为什么|多少|哪[里儿个处种座]|什么|几[份块米棵步]|会不会|够不够|要不要|请问|想知道|了解|询问|可行|怎样|花费|成本|开销|建议|解释|比较|对比/
  if (question.test(t)) {
    const hypothetical =
      /(?:建|造|搭|修|架|开闸|关闸|打开水门|关闭水门|过河|(?:桥|水门).*(?:木料|石料|成本|开销|用料))/
    return hypothetical.test(t) && !/建好|修好|造好|建完|已经|现在|目前|为什么|怎么|如何/.test(t)
      ? 'preview'
      : 'answer'
  }
  return 'act'
}

export function validateIntent(goal, actions) {
  const mode = requestMode(goal)
  if (mode === 'answer' && actions.length) throw new Error('本轮只答复现场情况，请勿操作。')
  if (
    mode === 'inspect' &&
    actions.some(
      (a) =>
        !['plan-construction', 'survey-resources', 'analyze-terrain', 'observe-world'].includes(a.id),
    )
  )
    throw new Error('玩家只要求查看或规划，不得开始施工或操作设施。')
}

export function localInquiry(world, goal, selected, defaults = {}) {
  const mode = requestMode(goal)
  if (mode === 'act') throw new Error('请使用施工指令入口。')
  const info = overview(world)
  const current =
    '桥址 ' +
    info.桥址 +
    '，桥梁' +
    info.桥梁 +
    '，水门' +
    info.水门 +
    '。通行状况为' +
    info.通行 +
    '。旧木 ' +
    info.旧木 +
    ' 份，林木 ' +
    info.林木 +
    ' 份，石料 ' +
    info.石料 +
    ' 份。'
  const reply = (note) => ({ summary: current + '\n' + note, actions: [] })
  if (mode === 'answer') return reply('未执行新操作。可输入「只预演建通船桥」查看假设结果。')
  if (mentionsBoards(goal))
    return reply('只读查看不会抽插闸板。水门验收后，可从「调节闸板」查看不同板数的用料和水流。')
  if (siteIntent(goal).mentioned)
    return reply('本地只读试算使用当前工地。如需比较其他位置，可从勘测桥址进入。')
  const gate = /水闸|水门|闸门|开闸|关闸/.test(goal)
  const bridge = /桥|过河|对岸|马车|通船/.test(goal)
  if (gate && bridge) return reply('本地只读试算一次只看一处工地。请说明先看木桥还是水门。')
  if (!gate && !bridge && mode !== 'inspect') return reply('请说明想看木桥还是水门。')
  const kind = gate ? 'gate' : bridge ? 'bridge' : selected
  // Asking how much reclaimed wood a design uses does not require reclaimed wood only.
  const target = goal.replace(/(多少|几份)(旧木|旧料)/g, '$1木料')
  const request = parse(target, kind, defaults[kind] || {})
  if (request.open !== undefined) {
    if (mode === 'inspect') return reply('只查看现状，未升降闸板。')
    return {
      summary: '仅模拟闸板升降。',
      actions: [{ kind: 'gate', id: request.open ? 'open-gate' : 'close-gate' }],
    }
  }
  if (world[kind].built && mode === 'preview') return reply('这里已经建成。试算不会拆除或替换现有工程。')
  const { cart, boat, protect } = request.options
  const id =
    mode === 'inspect'
      ? ['observe-world', 'survey-resources', 'analyze-terrain'].includes(request.id)
        ? request.id
        : 'plan-construction'
      : kind === 'bridge'
        ? 'build-bridge'
        : 'build-water-gate'
  const options = { cart: !!cart, boat: !!boat, protect: !!protect || protectForest(goal) }
  return { summary: '在当前工地按本地规则试算。', actions: [{ kind, id, options }] }
}
