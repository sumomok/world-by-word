import { names, lanes, createGame, observe, limit } from './engine.js'
import { pilot, presets } from './policy.js'
import { connect } from './wire.js'
import { chart } from './map.js'
import { replay } from './replay.js'

const $ = (id) => document.getElementById(id)
const draw = chart($('field'))
const room = new URLSearchParams(location.hash.slice(1))
const guest = room.has('room')
const address =
  (location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/duel/socket'
const verbs = {
  focus: '集中冲击',
  spread: '分汊压制',
  wait: '蓄潮待机',
  hold: '按兵不动',
  brace: '加固',
  reserve: '增援下一关',
  sally: '出击截粮',
  reclaim: '回夺旧关',
}
const fmt = (n) => String(n).padStart(2, '0')
const describe = (o) => verbs[o.type] + (o.lane === undefined ? '' : ' · ' + lanes[o.lane])
let role = guest && room.get('side') === 'attack' ? 'attack' : 'defend'
let state = 'setup',
  socket,
  agent,
  frame,
  queued,
  submitted,
  issued = -6,
  tape,
  frames,
  partner
let lastTape
try {
  lastTape = JSON.parse(localStorage.getItem('wbw-replay-1'))
} catch {}
const cfg = () =>
  Object.fromEntries(
    ['priority', 'weight', 'threshold', 'risk'].map((k) => [k, Number($(k).value)]),
  )
function note(s, error = false) {
  $('hint').textContent = s
  $('hint').className = error ? 'error' : ''
}
function log(turn, s, major = false) {
  const li = document.createElement('li'),
    t = document.createElement('time')
  t.textContent = turn ? fmt(turn) : '·'
  li.append(t, document.createTextNode(s))
  if (major) li.className = 'major'
  $('log').prepend(li)
  $('log').scrollTop = 0
}

function board(s) {
  const post = state === 'replay'
  $('turn').textContent = fmt(s.tick)
  $('tide').textContent =
    (s.tide >= 4 ? '大潮' : s.tide <= 1 ? '低潮' : '涨潮') + ' ' + s.tide + ' / 5'
  $('gauge').innerHTML = [0, 1, 2, 3, 4]
    .map(
      (i) =>
        '<i style="height:' + (5 + 2 * i) + 'px" class="' + (i < s.tide ? 'fill' : '') + '"></i>',
    )
    .join('')
  $('fog').textContent = post ? '战后复盘' : role === 'attack' ? '攻方视野' : '守方视野'
  draw(s)
  $('ramparts').innerHTML = s.walls
    .map((w, i) => {
      const status = w.fallen ? '已失守' : w.attackable ? '接敌中' : s.result ? '守住' : '待战'
      const label = w.integrity === undefined ? '未知' : w.integrity + '%'
      const bars = (w.hp ?? [0, 0, 0])
        .map(
          (v, n) =>
            '<span title="' +
            lanes[n] +
            ' ' +
            (w.hp ? v + '%' : '不可见') +
            '"><i style="width:' +
            v +
            '%"></i></span>',
        )
        .join('')
      const detail = w.slots
        ? '驻' + w.garrison + ' · 设施 ' + w.slots.filter(Boolean).length + '/' + w.capacity
        : w.hp
          ? '驻军未知'
          : '未侦察'
      return (
        '<div class="wall ' +
        (w.fallen ? 'fallen' : w.attackable ? 'active' : '') +
        '"><div><b>' +
        names[i] +
        '</b><strong>' +
        label +
        '</strong></div><div class="bars">' +
        bars +
        '</div><small>' +
        status +
        '　' +
        detail +
        '</small></div>'
      )
    })
    .join('')
  $('supplyLabel').textContent = post ? '守方补给' : '我方补给'
  $('supply').textContent = s.supply
  $('supplyCap').textContent = ' / ' + s.initial
  $('stock').max = s.initial
  $('stock').value = s.supply
  $('stat').textContent =
    (s.side === 'defend' ? '预备队 ' + s.reserve + ' 队' : '蓄潮 ' + s.charge + ' / 2') +
    '　下轮潮势 ' +
    s.nextTide
}
function eventLabel(s) {
  const m = s.last
  if (!m) return '初始部署'
  if (m.event === 'breach') return names[m.wall] + '失守'
  if (m.event === 'reclaim') return '夺回' + names[s.front]
  return ''
}
function situation(s, order) {
  if (!s.last) return
  const m = s.last
  const hits = m.impacts.map((n, i) => (n ? lanes[i] + ' −' + n : '')).filter(Boolean)
  const note = eventLabel(s)
  const text =
    names[m.wall] +
    '　' +
    (hits.length ? hits.join(' / ') : '未受损') +
    (m.sortie ? ' · 守方出击' : '')
  log(s.tick, [order, text, note].filter(Boolean).join('　｜　'), !!note)
}
function refresh() {
  const attack = role === 'attack'
  for (const k of ['risk', 'threshold', 'weight']) $(k + 'Value').value = $(k).value + '%'
  const c = cfg()
  $('guidance').textContent = attack
    ? '倾向' +
      lanes[c.priority] +
      '。补给降到 ' +
      c.threshold +
      '% 时，若时限允许，优先等涨潮再冲击。'
    : '优先守护' +
      names[c.priority] +
      '。本关耐久降到 ' +
      c.threshold +
      '% 时，尝试将预备队调往下一关。'
}
function preset(index) {
  for (const key of ['risk', 'weight', 'threshold', 'priority'])
    $(key).value = presets[role][index][key]
  refresh()
}
const options = (list) =>
  list.map((name, i) => '<option value="' + i + '">' + name + '</option>').join('')
function setup() {
  state = 'setup'
  const attack = role === 'attack'
  for (const b of document.querySelectorAll('[data-role]')) {
    b.disabled = guest && role !== b.dataset.role
    b.setAttribute('aria-pressed', role === b.dataset.role)
  }
  $('style').innerHTML =
    options(presets[role].map((p) => p.name)) + '<option value="custom" disabled>自定策略</option>'
  $('priority').innerHTML = options(attack ? lanes : names)
  $('priorityLabel').textContent = attack ? '偏好河口' : '优先守护'
  $('riskLabel').textContent = attack ? '抢攻倾向' : '出击倾向'
  $('weightLabel').textContent = attack ? '集火权重' : '加固权重'
  $('thresholdLabel').textContent = attack ? '保守阈值' : '预备队阈值'
  preset(0)
  $('config').hidden = false
  $('report').hidden = $('invite').hidden = true
  $('mode').hidden = guest
  $('parameters').disabled = false
  $('start').disabled = $('archive').disabled = false
  $('start').textContent = guest ? '加入对战' : '开始对战'
  $('policyTag').textContent = '开局配置'
  $('title').textContent = attack ? '趁潮破关，直取镇潮府' : '守住三关，待潮势耗尽'
  $('badge').textContent = guest ? '应邀' : '布阵中'
  $('badge').className = ''
  $('log').replaceChildren()
  $('visibility').textContent = '仅显示己方决策和已发生的战况'
  log(
    0,
    attack
      ? '先攻捍海关，冲开任意一处河口即可推进。守军调度不可见。'
      : '北汊、中闸、南渠三处接敌。每层最弱的河口决定防线耐久。',
  )
  modeHint()
  board(observe(createGame(7), role))
}
function modeHint() {
  note(
    guest
      ? '入场后双方代理自动决策。'
      : {
          rules: '在本机进行一局脚本对战，约 45 秒。',
          friend: '生成邀请链接，在同一服务的另一个窗口加入。',
          dsh: '调用本机 DeepSeek，每关至多一次。失败时由脚本接管。',
        }[$('mode').value],
  )
}
function updateControls() {
  const next = Math.max(0, issued + 6 - frame.tick)
  $('start').textContent = queued ? '已传令' : next ? '再等 ' + next + ' 轮' : '更新策略'
  $('start').disabled = !!queued || next > 0
  $('parameters').disabled = !!queued
  $('policyTag').textContent = next ? '执行中' : '可调整'
}
function cleanup() {
  const ws = socket
  socket = null
  ws?.close()
}
function fail(reason) {
  cleanup()
  setup()
  note(reason, true)
}
function start() {
  if (state === 'playing') {
    queued = cfg()
    updateControls()
    note('策略将在下一回合生效。')
    return
  }
  if (state === 'pending') {
    cleanup()
    setup()
    return
  }
  if (state !== 'setup') return
  state = 'pending'
  $('badge').textContent = '候战'
  $('title').textContent = '等待另一方入席'
  $('archive').disabled = true
  $('parameters').disabled = true
  $('invite').hidden = true
  for (const b of document.querySelectorAll('[data-role]')) b.disabled = true
  $('mode').hidden = true
  $('start').textContent = '取消等候'
  partner = guest ? 'friend' : $('mode').value
  agent = pilot(role, cfg())
  issued = -6
  queued = submitted = null
  note('正在连接裁判…')
  const query = new URLSearchParams(location.search)
  const seed = query.has('seed') ? Number(query.get('seed')) : Math.floor(Math.random() * 8)
  const hello = guest
    ? { type: 'join', code: room.get('room') }
    : { type: 'create', side: role, seed }
  const client = connect(
    address,
    hello,
    {
      decide(s, list) {
        submitted = agent.decide(s, list)
        return submitted
      },
    },
    async (m) => {
      if (client !== socket) return
      if (m.type === 'seat') {
        if (m.side !== role) return fail('邀请阵营有误，请使用原链接')
        if (guest) return
        if (partner === 'friend') {
          const invite = new URL('/duel', location.origin)
          invite.hash = new URLSearchParams({
            room: m.code,
            side: role === 'attack' ? 'defend' : 'attack',
          })
          $('invite').hidden = false
          $('link').value = invite.href
          note('邀请 5 分钟内有效。当前服务仅限本机访问。')
        } else {
          try {
            const res = await fetch('/api/duel/spar', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-wbw': 'valley' },
              body: JSON.stringify({ code: m.code, partner }),
            })
            if (!res.ok && socket === client) fail((await res.json()).error)
          } catch {
            if (socket === client) fail('陪练连接失败')
          }
        }
      } else if (m.type === 'turn') {
        if (state === 'pending') {
          state = 'playing'
          $('invite').hidden = true
          $('badge').textContent = '交战中'
          $('badge').className = 'live'
          $('parameters').disabled = false
          $('log').replaceChildren()
          log(
            0,
            partner === 'dsh'
              ? '对方启用 DSH 阶段决策，等待期间由规则执行。'
              : '双方代理已入场，每轮独立封令。',
          )
          note('可每 6 回合更新一次策略。具体动作由代理决定。')
        }
        frame = m.state
        if (queued) {
          agent.update(queued)
          queued = null
          issued = frame.tick
          note('策略已生效，可提前调整下次指令。')
          log(frame.tick + 1, '新的代理策略已生效。', true)
        }
        $('title').textContent =
          names[frame.front] + '接敌 · ' + (frame.side === 'attack' ? '冲破河口' : '守住水门')
        updateControls()
        board(frame)
        situation(frame, submitted ? '己方' + describe(submitted) : '')
      } else if (m.type === 'over') {
        lastTape = m.replay
        try {
          localStorage.setItem('wbw-replay-1', JSON.stringify(lastTape))
        } catch {}
        cleanup()
        openTape(lastTape, true)
      } else if (['closed', 'offline', 'network', 'reject'].includes(m.type)) {
        fail(m.reason ?? '对局连接中断，请重开一局')
      }
    },
  )
  socket = client
}

function openTape(data, finished = false, calls = []) {
  const decoded = replay(data)
  frames = decoded
  tape = data
  state = 'replay'
  $('config').hidden = true
  $('report').hidden = false
  $('badge').textContent = '复盘'
  $('badge').className = ''
  $('archive').disabled = false
  $('visibility').textContent = '对局已结束 · 双方指令可见'
  $('outcome').textContent = '第 ' + (frames.length - 1) + ' 回合结束'
  const win = data.result.winner === 'attack'
  $('title').textContent =
    (win ? '攻方破城' : '守方胜出') +
    (finished ? (win === (role === 'attack') ? ' · 我方获胜' : ' · 我方落败') : '')
  const reason = {
    core: '三重河口全部告破，潮水进入镇潮府。',
    time: '时限已到，仍有防线矗立。',
    supply: '进攻补给不足 4 点，已无力发动下一轮冲击。',
  }
  $('verdict').textContent = reason[data.result.reason] + ' 可拖动回合或选择下方关键事件。'
  $('cursor').max = frames.length - 1
  const path = (side) =>
    frames
      .map((f, i) => [(i * 300) / (frames.length - 1), 104 - f.supply[side] * 0.68].join(','))
      .join(' ')
  $('chart').innerHTML =
    '<svg viewBox="0 0 300 110" role="img" aria-label="攻守补给曲线"><path stroke="#d3d8cf" d="M0 36H300 M0 70H300 M0 104H300"/>' +
    ['attack', 'defend']
      .map(
        (side, i) =>
          '<polyline fill="none" stroke="' +
          (i ? '#186759' : '#ad492f') +
          '" points="' +
          path(side) +
          '" stroke-width="2.5"/>',
      )
      .join('') +
    '<path id="needle" d="M0 0V110" stroke-dasharray="4 3" stroke="#1c3434"/></svg>'
  $('events').replaceChildren()
  frames.forEach((f, i) => {
    if (!i || f.state.last.event) {
      const b = document.createElement('button')
      b.textContent = fmt(i) + ' ' + eventLabel(f.state)
      b.onclick = () => scrub(i)
      $('events').append(b)
    }
  })
  if (calls.length) {
    const applied = calls.filter((c) => c.applied !== null)
    const total = calls.reduce((n, c) => n + (c.total ?? c.input + c.output), 0)
    $('verdict').textContent +=
      ' DeepSeek 生效 ' + applied.length + ' / ' + calls.length + ' 次，共 ' + total + ' token。'
    for (const c of applied) {
      const b = document.createElement('button')
      b.textContent = 'AI · 第 ' + (c.applied + 1) + ' 轮 · ' + c.ms + ' ms'
      b.onclick = () => scrub(c.applied + 1)
      $('events').append(b)
    }
  }
  scrub(frames.length - 1)
}
function scrub(index) {
  const i = Math.max(0, Math.min(index, frames.length - 1))
  $('cursor').value = i
  const f = frames[i]
  board(f.state)
  $('red').textContent = f.supply.attack
  $('green').textContent = f.supply.defend
  $('needle').setAttribute('transform', 'translate(' + (i * 300) / (frames.length - 1) + ' 0)')
  const pair = (item) =>
    '攻 · ' +
    describe(item.actions[0]) +
    '　守 · ' +
    describe(item.actions[1]) +
    (item.late?.length ? '（超时托管）' : '')
  $('orderPair').textContent = i ? pair(f) : '开局 · 双方尚未接敌'
  $('log').replaceChildren()
  for (let j = 1; j <= i; j++) situation(frames[j].state, pair(frames[j]))
  if (!i) log(0, '双方初始部署')
}
for (const b of document.querySelectorAll('[data-role]'))
  b.onclick = () => {
    role = b.dataset.role
    setup()
  }
$('style').onchange = () => preset(+$('style').value)
for (const key of ['priority', 'risk', 'weight', 'threshold'])
  $(key).oninput = () => {
    $('style').value = 'custom'
    refresh()
  }
$('mode').onchange = modeHint
$('start').onclick = start
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('link').value)
    note('已复制，等待对方加入。')
  } catch {
    $('link').select()
    note('链接已选中，请复制到另一个窗口。')
  }
}
$('cursor').oninput = () => scrub(+$('cursor').value)
$('back').onclick = () => scrub(+$('cursor').value - 1)
$('forward').onclick = () => scrub(+$('cursor').value + 1)
$('save').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(tape, null, 2)], { type: 'application/json' }),
  )
  a.download = '陈塘关-战报-' + tape.seed + '-' + tape.rounds.length + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 500)
}
$('reset').onclick = () => {
  if (guest) location.assign('/duel')
  else setup()
}
$('rules').onclick = () => $('help').showModal()
$('archive').onclick = () => {
  $('recent').hidden = !lastTape
  $('fileError').textContent = ''
  $('records').showModal()
}
for (const b of document.querySelectorAll('[data-close]'))
  b.onclick = () => b.closest('dialog').close()
async function loadRecord(fn) {
  try {
    const data = await fn()
    if (data?.tape && Array.isArray(data.calls)) openTape(data.tape, false, data.calls)
    else openTape(data)
    $('records').close()
  } catch {
    $('fileError').textContent = '战报数据无效或与本版本不符。'
  }
}
$('recent').onclick = () => loadRecord(() => lastTape)
$('sample').onclick = () => loadRecord(async () => (await fetch('/duel/proof/dsh.json')).json())
$('file').onchange = () =>
  loadRecord(async () => {
    const file = $('file').files[0]
    $('file').value = ''
    if (!file || file.size > 98304) throw Error()
    return JSON.parse(await file.text())
  })
lucide.createIcons()
setup()
if (location.hash === '#dsh') $('sample').click()
