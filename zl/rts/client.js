import {
  kinds,
  army,
  time,
  openings,
  descriptions,
  SPAWNS,
  structures,
  teamName,
  inside,
  W,
  H,
} from './rules.js'
import { battlefield } from './world.js'
import { sprite } from './art.js'

const $ = (s) => document.querySelector(s)
const field = $('#field'),
  modal = $('dialog'),
  map = battlefield(field, $('#mini'))
const icons = new Map()
function icon(name) {
  if (!icons.has(name)) {
    const id = name
      .split('-')
      .map((s) => s[0].toUpperCase() + s.slice(1))
      .join('')
    const el = window.lucide.createElement(window.lucide.icons[id])
    el.setAttribute('aria-hidden', 'true')
    icons.set(name, el.outerHTML)
  }
  return icons.get(name)
}
window.lucide.createIcons()
function put(el, html) {
  if (el.last === html) return
  el.last = html
  el.innerHTML = html
}
const cmd = (act, label, ico = '', value = '', css = '') =>
  `<button class="${css}" data-act="${act}" data-value="${value}">${ico ? icon(ico) : ''}${label}</button>`
const meter = (n, total) => `<div class="bar"><i style="width:${(100 * n) / total}%"></i></div>`
const seat = (s) => (config.human === s ? '你' : s === 0 ? '沈听澜' : '韩峥')
let squads = {},
  lastSquad = {},
  replaying = false,
  trace = true,
  seeking = false
const observer = () => replaying || config.human === null
let socket,
  game,
  config = { human: null, styles: ['突袭', '重装'], seed: 10 },
  paused = false,
  view = null,
  speed = 1,
  selection = [],
  mode = '',
  hintId,
  focusKey = '',
  tempPaused = false,
  selectedOre,
  group = null
const send = (message) => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}
function say(text, delay = 2400) {
  clearTimeout(hintId)
  $('#hint').textContent = text
  if (delay)
    hintId = setTimeout(() => {
      $('#hint').textContent = ''
    }, delay)
}
function start(c) {
  send({ kind: 'start', config: c })
}
function connect() {
  socket = new WebSocket('ws://' + location.host + '/battle')
  socket.onopen = () => start(config)
  socket.onclose = () => {
    say('本机裁判已断开，点击重新连接', 0)
    $('#status').textContent = '离线'
    put($('#result'), cmd('connect', '重新连接', 'refresh-cw', '', 'primary'))
  }
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.kind === 'error') {
      say(m.error)
      return
    }
    if (m.kind === 'tape') {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
      link.download = '裂湾前线-' + m.config.seed + '-' + Date.now() + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 5000)
      return
    }
    if (m.kind === 'new') {
      map.reset()
      game = null
      squads = {}
      lastSquad = {}
      selection = []
      focusKey = ''
      selectedOre = null
      setMode('')
      put($('#result'), '')
      say('')
      return
    }
    if (m.kind === 'ok') {
      if (m.action.op === 'build') say('已派出采集艇，抵达后开始施工')
      if (m.action.op === 'train') say(kinds[m.action.type].name + ' 已进入生产队列', 1200)
      if (m.action.x != null) map.ping(m.action)
      return
    }
    if (m.kind !== 'frame') return
    const fresh = !game,
      prev = game
    game = m.state
    config = m.config
    replaying = !!m.duration
    paused = m.paused
    view = m.view
    speed = m.speed
    if (fresh) seeking = false
    if (fresh && !observer()) {
      const h = config.human
      selection = [game.units.find((u) => u.team === h && u.type === 'core').id]
      map.center(SPAWNS[h])
      say('你指挥' + teamName(h) + '。采集艇已自动开采，选中一艘即可建造机兵营。', 6200)
    }
    if (!fresh && (prev.side !== game.side || Math.abs(game.tick - prev.tick) > 10)) map.reset()
    selection = selection.filter((id) => game.units.some((u) => u.id === id))
    if (!selection.length && mode) setMode('')
    map.update({ ...game, halted: paused || !!game.end, trace: observer() && trace })
    $('#timeline').hidden = !replaying
    if (replaying) {
      const range = $('#seek')
      range.max = m.duration
      if (!seeking) {
        range.value = game.tick
        $('#position').textContent = time(game.tick) + ' / ' + time(m.duration)
      }
      if (!game.end && prev?.end) put($('#result'), '')
    }
    map.highlight(selection)
    hud()
    if (game.end && !prev?.end) finish()
  }
}
function hud() {
  $('#clock').textContent = time(game.tick)
  put(
    $('#status'),
    game.end ? '已结束' : paused ? '已暂停' : replaying ? '回放中' : observer() ? 'AI 对战' : '人机实战',
  )
  put($('#pause'), icon(paused ? 'play' : 'pause'))
  $('#pause').setAttribute('aria-label', paused ? '继续' : '暂停')
  $('#rate').textContent = speed + '×'
  for (const el of [$('#pause'), $('#rate')]) el.disabled = !!game.end
  $('#views').hidden = $('#orders').hidden = !observer()
  for (const b of document.querySelectorAll('#views button'))
    b.classList.toggle('active', b.dataset.value === (view === null ? 'all' : String(view)))
  for (let s = 0; s < 2; s++) {
    const bank = game.sides[s],
      base = game.units.find((u) => u.type === 'core' && u.team === s)
    const sub = bank
      ? `<span title="晶矿">${icon('gem')}${bank.ore}</span><span title="人口 / 上限">${icon('users')}${bank.pop}/${bank.cap}</span><span title="击毁">${icon('crosshair')}${bank.kills}</span>`
      : '<span>战争迷雾</span>'
    put(
      $('#a' + s),
      `<div class="mug"></div><div class="teamData"><div class="who"><b>${seat(s)}</b><span>${config.human === s ? teamName(s) : 'AI · ' + config.styles[s]}</span></div><div class="resources">${sub}</div>${base ? meter(base.hp, kinds.core.hp) : ''}</div>`,
    )
  }
  const events = game.events.slice(-3).reverse()
  put($('#feed'), events.map((row) => news(row)).join(''))
  focus()
}
function news(row) {
  return `<button data-act="alert" data-value="${row.x},${row.y}" class="side${row.team}"><time>${time(row.tick)}</time><i></i>${row.text}</button>`
}
const thumbs = new Map()
function thumb(type, team) {
  const k = type + team
  if (!thumbs.has(k)) {
    const { cv } = sprite(type, team, team ? 2.82 : -0.37)
    thumbs.set(k, cv.toDataURL())
  }
  return `<img src="${thumbs.get(k)}" alt="">`
}
const shortcuts = {
  camp: 'B',
  grid: 'E',
  forge: 'F',
  tower: 'T',
  relay: 'R',
  worker: 'Q',
  scout: 'Q',
  rifle: 'E',
  tank: 'Q',
  mortar: 'E',
}
function hot(act, type, team) {
  const k = kinds[type]
  return `<button data-act="${act}" data-value="${type}" class="skill" title="${k.name} · ${k.time / 10}秒${k.pop ? ' · ' + k.pop + '人口' : ''}${k.requires ? ' · 需机兵营' : ''}">${thumb(type, team)}<kbd>${shortcuts[type]}</kbd>${k.name}<small>${icon('gem')} ${k.cost}</small></button>`
}
const selected = () => game?.units.filter((u) => selection.includes(u.id)) || []
function choose(group, ore = null) {
  setMode('')
  selection = group.map((u) => u.id)
  selectedOre = ore?.id
  map.highlight(selection)
  focusKey = ''
  focus()
}
function focus() {
  const spectator = observer()
  const units = selected(),
    u = units[0],
    el = $('#focus'),
    ore = game.nodes.find((n) => n.id === selectedOre)
  const key = [config.human, game.side, selection.join(','), selectedOre, u?.done, !!game.end].join('|')
  if (key !== focusKey) {
    focusKey = key
    const controls = spectator
      ? cmd('join', '亲自上场', 'gamepad-2', '', 'primary')
      : cmd('army', '全选部队', 'swords') +
        cmd('workers', '选采集艇', 'pickaxe') +
        cmd('home', '回基地', 'house')
    if (ore)
      el.innerHTML = `<div class="brief"><h2>${icon('gem')} 晶矿脉</h2><p id="detail"></p></div><div class="shortcuts">${controls}</div>`
    else if (!u)
      el.innerHTML = `<div class="brief"><h2>${icon(spectator ? 'eye' : 'mouse-pointer-2')} ${spectator ? '战术观战' : '指挥席 · ' + teamName(config.human)}</h2><p id="detail"></p><small>${spectator ? '点击单位查看 · 滚轮缩放 · 拖动平移' : '框选作战单位 · 右键移动或攻击 · A 键推进'}</small></div><div class="shortcuts">${controls}</div>`
    else {
      const k = kinds[u.type],
        own = !spectator && config.human === u.team && u.done && !game.end
      let buttons = ''
      if (own) {
        if (k.produces) buttons = k.produces.map((t) => hot('train', t, u.team)).join('')
        else if (u.type === 'worker') buttons = structures.map((t) => hot('build', t, u.team)).join('')
        else if (army(u))
          buttons =
            cmd('push', '攻击移动 A', 'crosshair') +
            cmd('stop', '停止 X', 'octagon') +
            cmd('army', '全军 G', 'swords')
      }
      el.innerHTML = `<div class="selected side${u.team}">${thumb(u.type, u.team)}<div><h2>${units.length > 1 ? '编队 × ' + units.length : k.name}</h2><div id="detail"></div></div></div>
        <div class="shortcuts">${buttons || controls}${!spectator && own && k.building && k.produces ? cmd('workers', '选采集艇', 'pickaxe') : ''}</div>
        <button class="clear" data-act="clear" aria-label="取消选择">${icon('x')}</button>`
    }
  }
  const line = $('#detail')
  if (ore)
    put(
      line,
      ore.amount == null ? '矿量未知，派单位靠近侦察。' : '剩余 ' + ore.amount + ' 晶矿 · 派采集艇右键采集',
    )
  else if (!u) {
    const txt = game.intent
      .map((str, i) => (str ? `<span class="side${i}">${teamName(i)} · ${str}</span>` : ''))
      .filter(Boolean)
      .join('　')
    put(line, spectator ? txt : '选采集艇建造，或点击生产建筑训练部队。')
  } else {
    const k = kinds[u.type],
      q = u.queue?.[0]
    const job = !u.done
      ? '施工 ' + Math.round((100 * u.progress) / k.time) + '%'
      : q
        ? '生产 ' +
          kinds[q.type].name +
          ' · ' +
          (q.left / 10).toFixed(1) +
          ' 秒' +
          (u.queue.length > 1 ? '　+' + (u.queue.length - 1) : '')
        : game.side !== null && game.side !== u.team
          ? '敌方单位'
          : u.mark
            ? '交战中'
            : u.order
              ? {
                  move: '移动',
                  push: '攻击移动',
                  gather: u.cargo ? '运矿' : '采矿',
                  attack: '攻击',
                  build: '前往建造',
                }[u.order.op]
              : k.produces
                ? '待命 · 右键集结'
                : k.cap
                  ? '人口上限 +' + k.cap
                  : '待命'
    const label =
      units.length > 1
        ? Object.entries(
            units.reduce((a, v) => {
              a[v.type] = (a[v.type] || 0) + 1
              return a
            }, {}),
          )
            .map(([type, n]) => kinds[type].name + ' ×' + n)
            .join('　')
        : u.hp + ' / ' + k.hp + '　' + job
    put(
      line,
      `<span>${label}</span>${meter(
        units.reduce((s, v) => s + v.hp, 0),
        units.reduce((s, v) => s + kinds[v.type].hp, 0),
      )}`,
    )
  }
}
function setMode(next) {
  mode = next
  map.tool(mode)
  field.classList.toggle('aim', !!mode)
  put(
    $('#mode'),
    next ? `${next === 'push' ? '攻击移动' : '建造' + kinds[next].name} · 点击目标　Esc 取消` : '',
  )
}
function command(op, group, data = {}) {
  if (!group.length) {
    say(op === 'build' ? '请选择一艘空闲采集艇' : '没有可用单位')
    return
  }
  send({ kind: 'command', action: { op, ids: group.map((u) => u.id), ...data } })
}
function chooseAll(isArmy) {
  if (observer()) return
  const units = game.units.filter(
    (u) =>
      u.team === config.human &&
      u.done &&
      (isArmy ? army(u) : u.type === 'worker' && u.order?.op !== 'build'),
  )
  if (!units.length) {
    say(isArmy ? '当前没有可用部队' : '当前没有可用采集艇')
    return
  }
  choose(isArmy ? units : units.slice(0, 1))
}
function clickMap(p, secondary = false, add = false, double = false) {
  if (!game) return
  const hit = map.clickTarget(p),
    own = selected().filter((u) => u.team === config.human && u.done)
  if (!secondary && !mode) {
    if (!hit || !hit.type) {
      choose([], hit)
      return
    }
    if (double && !kinds[hit.type].building) {
      choose(game.units.filter((v) => v.team === hit.team && v.type === hit.type))
      return
    }
    if (
      add &&
      selected()[0]?.team === hit.team &&
      !kinds[selected()[0].type].building &&
      !kinds[hit.type].building
    )
      choose(selection.includes(hit.id) ? selected().filter((u) => u !== hit) : [...selected(), hit])
    else choose([hit])
    return
  }
  if (secondary && mode) {
    setMode('')
    return
  }
  if (observer()) {
    map.center(p)
    return
  }
  if (!inside(p.x, p.y)) {
    say('目标超出战场')
    return
  }
  if (!own.length) {
    say('请先选择己方单位')
    return
  }
  if (kinds[mode]?.building) {
    const u = own
      .filter((u) => u.type === 'worker' && u.order?.op !== 'build')
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]
    command('build', u ? [u] : [], { ...p, type: mode })
  } else if (mode === 'push') command('push', own.filter(army), p)
  else if (kinds[own[0].type].produces) command('rally', [own[0]], p)
  else if (hit?.team === 1 - config.human && own.some(army))
    command('attack', own.filter(army), { target: hit.id })
  else if (hit?.id < 0 && own.some((u) => u.type === 'worker'))
    command(
      'gather',
      own.filter((u) => u.type === 'worker'),
      { target: hit.id },
    )
  else
    command(
      'move',
      own.filter((u) => kinds[u.type].speed),
      p,
    )
  setMode('')
}

function show(title, inner) {
  if (!modal.open) {
    tempPaused = !paused && !game.end
    if (tempPaused) send({ kind: 'pause', value: true })
  }
  modal.innerHTML = `<div class="spread"><h1>${title}</h1>${cmd('close', '<span class=sr>关闭</span>', 'x')}</div>${inner}`
  if (!modal.open) modal.showModal()
}
function setup(seatValue) {
  show(
    '新对局',
    `<p>开局资源相同，摧毁对方指挥枢纽获胜。4 分钟内未分胜负则平局。</p>
  <label>你的席位</label><div class="modes">${[
    ['all', 'AI 对战'],
    ['0', '我方 · 苍岚'],
    ['1', '我方 · 赤焰'],
  ]
    .map(
      ([val, title]) =>
        `<label><input type="radio" name="seat" value="${val}" ${val === seatValue ? 'checked' : ''}><b>${title}</b></label>`,
    )
    .join('')}</div>
  ${config.styles
    .map(
      (style, i) => `<section id="row${i}" class="setting side${i}"><label>${teamName(i)} · AI 开局</label>
    <select id="style${i}">${openings.map((v) => `<option ${v === style ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <p id="ex${i}"></p></section>`,
    )
    .join('')}
  <p class="warning">开始新对局会替换当前战场，关闭窗口可继续原局。</p>
  <div class="actions">${cmd('retry', '原局重开', 'rotate-cw')}${cmd('start', '开始对战', 'play', '', 'primary')}</div>`,
  )
  updateSetup()
}
function updateSetup() {
  const s = $('[name=seat]:checked').value
  for (let i = 0; i < 2; i++) {
    $('#row' + i).hidden = s === String(i)
    $('#ex' + i).textContent = descriptions[$('#style' + i).selectedIndex]
  }
}
function help() {
  show(
    '战场手册',
    `<h3>摧毁对方的指挥枢纽</h3>
   <p>每方起始有 245 晶矿、5 艘采集艇、1 辆追风车和 3 台突击机兵。最多 4 分钟，同时失去枢纽或超时为平局。全图只向观战与赛后回放开放。观战时可打开「指令」查看选手的实际操作，点击战场动态可定位。</p>
   <h3>第一次接手</h3>
   <p>按 C 选一艘采集艇，按 B 在基地旁空地部署机兵营。选中完工的机兵营，按 E 训练突击机兵。人口紧张时选采集艇按 E 建供能塔。集结后按 G，再按 A 点向敌方基地。</p>
   <h3>扩大生产</h3><p>采集艇自动往返，右键晶矿可换矿。晶矿耗尽后会转场。派艇到外矿，按 R 在视野内建前线矿站以缩短运距。机兵营完工后可造重工厂和哨戒炮。炮击落点有预警，移动可以避开。</p>
   <h3>操作与公平</h3>
   <p>左键选择或拖框，Shift 加选，双击选同类。右键移动、攻击、采矿或设置集结点。触屏选兵后再次点地面下令。Ctrl 加数字 1–5 保存编队，按数字召回，连按两次定位。方向键可移镜头，A 用于攻击移动。中键拖动或点小地图定位，滚轮缩放，空格暂停。</p>
   <p>双方通过同一个裁判接受指令，每秒上限 5 条，编队可以一起行动。AI 每半秒读取自己的可见信息。跟踪弹出手后持续追踪，重复指令无法缩短冷却。</p>`,
  )
}
function finish() {
  const end = game.end,
    text = end.winner === null ? '平局' : teamName(end.winner) + ' 获胜'
  put(
    $('#result'),
    `<strong>${text}</strong><p>${end.reason === 'time' ? '已达时间上限' : '指挥枢纽被摧毁'} · ${time(game.tick)}</p><div class="actions">${cmd('review', '回放', 'rewind')}${cmd('tape', '记录', 'download')}${cmd('rematch', '再来一局', 'rotate-cw', '', 'primary')}</div>`,
  )
}
modal.onclose = () => {
  if (tempPaused) send({ kind: 'pause', value: false })
  tempPaused = false
}
modal.addEventListener('change', updateSetup)
function invoke(action, value) {
  if (action === 'connect') {
    connect()
    return
  }
  if (!game) return
  if (action === 'help') help()
  if (action === 'rematch') start({ ...config, seed: (config.seed + 1) % 1000000 })
  if (action === 'review') send({ kind: 'review' })
  if (action === 'orders') {
    trace = !trace
    $('#orders').setAttribute('aria-pressed', String(trace))
    map.trace(trace)
  }
  if (action === 'setup' || action === 'join')
    setup(action === 'join' ? '0' : config.human === null ? 'all' : String(config.human))
  if (action === 'retry' || action === 'start') {
    if (action === 'start') {
      const raw = $('[name=seat]:checked').value
      config = {
        human: raw === 'all' ? null : Number(raw),
        styles: [$('#style0').value, $('#style1').value],
        seed: (config.seed + 1) % 1000000,
      }
    }
    tempPaused = false
    modal.close()
    start(config)
  }
  if (action === 'close') modal.close()
  if (action === 'pause' && !game.end) send({ kind: 'pause', value: !paused })
  if (action === 'speed') send({ kind: 'speed', value: speed === 1 ? 2 : speed === 2 ? 4 : 1 })
  if (action === 'view') send({ kind: 'view', value: value === 'all' ? null : Number(value) })
  if (action === 'plus' || action === 'minus') map.zoomAt(action === 'plus' ? 1.24 : 1 / 1.24)
  if (action === 'fit') map.zoomAt(0.01)
  if (action === 'home' && config.human !== null) {
    const core = game.units.find((u) => u.team === config.human && u.type === 'core')
    if (core) {
      map.center(core)
      choose([core])
    }
  }
  if (action === 'events')
    show('最近战场动态', `<div class="news">${game.events.slice().reverse().map(news).join('')}</div>`)
  if (action === 'alert') {
    modal.close()
    const [x, y] = value.split(',').map(Number)
    map.center({ x, y })
    map.ping({ x, y })
  }
  if (action === 'clear') choose([])
  if (action === 'army' || action === 'workers') chooseAll(action === 'army')
  if (action === 'push' || action === 'build') setMode(action === 'push' ? 'push' : value)
  if (action === 'train') command('train', selected(), { type: value })
  if (action === 'stop') command('stop', selected().filter(army))
  if (action === 'tape') send({ kind: 'tape' })
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]')
  if (b) invoke(b.dataset.act, b.dataset.value)
})
document.addEventListener('keydown', (e) => {
  if (modal.open) return
  const key = e.key.toLowerCase()
  if (/^[1-5]$/.test(key) && game && config.human !== null && !replaying && !e.altKey) {
    e.preventDefault()
    if (e.repeat) return
    if (e.ctrlKey || e.metaKey) {
      const ids = selected()
        .filter((u) => u.team === config.human)
        .map((u) => u.id)
      if (ids.length) {
        squads[key] = ids
        say('已保存编队 ' + key + ' · ' + ids.length + ' 个单位', 1100)
      } else say('先选择己方单位')
    } else {
      const list = game.units.filter((u) => squads[key]?.includes(u.id))
      if (list.length) {
        if (performance.now() - lastSquad.time < 380 && lastSquad.key === key) map.center(list[0])
        lastSquad = { key, time: performance.now() }
        choose(list)
      } else say('编队 ' + key + ' 为空，按 Ctrl + ' + key + ' 保存当前选择', 1800)
    }
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key.startsWith('Arrow') || ['w', 's', 'd'].includes(key)) {
    map.press.add({ arrowleft: 'a', arrowup: 'w', arrowright: 'd', arrowdown: 's' }[key] || key)
    e.preventDefault()
    return
  }
  if (e.repeat || !game) return
  if (key === ' ') {
    e.preventDefault()
    invoke('pause')
    return
  }
  if (key === 'escape') {
    if (mode) setMode('')
    else choose([])
    return
  }
  if (key === 'g') invoke('army')
  if (key === 'c') invoke('workers')
  if (key === 'h') invoke('home')
  if (key === 'a' && !observer() && selected().some(army)) invoke('push')
  if (key === 'x' && !observer() && selected().some(army)) invoke('stop')
  const skill = [...document.querySelectorAll('.skill')].find(
    (el) => shortcuts[el.dataset.value].toLowerCase() === key,
  )
  if (skill) invoke(skill.dataset.act, skill.dataset.value)
})
document.addEventListener('keyup', (e) =>
  map.press.delete(
    { arrowleft: 'a', arrowup: 'w', arrowright: 'd', arrowdown: 's' }[e.key.toLowerCase()] ||
      e.key.toLowerCase(),
  ),
)
window.addEventListener('blur', () => map.press.clear())
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !game.end) send({ kind: 'pause', value: true })
})
const local = (e) => {
  const r = field.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}
field.oncontextmenu = (e) => e.preventDefault()
field.onwheel = (e) => {
  e.preventDefault()
  const p = local(e)
  map.zoomAt(Math.exp(-e.deltaY * 0.0017), p.x, p.y)
}
const seek = $('#seek')
seek.oninput = () => {
  seeking = true
  $('#position').textContent = time(+seek.value) + ' / ' + time(+seek.max)
}
seek.onchange = () => {
  seeking = false
  send({ kind: 'seek', tick: +seek.value })
}
seek.onblur = () => {
  seeking = false
}
field.onpointerdown = (e) => {
  const p = local(e)
  if (!game) return
  if (e.button === 2) {
    clickMap(map.point(p.x, p.y), true)
    return
  }
  field.setPointerCapture(e.pointerId)
  group = { ...p, pan: e.button === 1 || observer() || e.pointerType === 'touch', drag: false }
}
field.onpointermove = (e) => {
  const p = local(e)
  map.cursor(map.point(p.x, p.y))
  if (!group) return
  if (Math.hypot(p.x - group.x, p.y - group.y) > 5) group.drag = true
  if (!group.drag) return
  if (group.pan) {
    map.pan(p.x - group.x, p.y - group.y)
    Object.assign(group, p)
  } else if (!mode) map.box({ ...group, b: p.x, c: p.y })
}
let recent = { time: 0 }
field.onpointerup = (e) => {
  if (!group || e.button === 2) return
  const p = local(e),
    a = map.point(p.x, p.y),
    b = map.point(group.x, group.y)
  if (group.drag && !group.pan && !mode) {
    const us = game.units.filter(
      (u) =>
        u.team === config.human &&
        kinds[u.type].speed &&
        (u.x - a.x) * (u.x - b.x) <= 0 &&
        (u.y - a.y) * (u.y - b.y) <= 0,
    )
    choose(us.some(army) ? us.filter(army) : us)
  } else if (!group.drag) {
    const target = map.clickTarget(a)
    const touch =
      e.pointerType === 'touch' &&
      !mode &&
      !observer() &&
      selected().some((u) => u.team === config.human) &&
      target?.team !== config.human
    clickMap(a, touch, e.shiftKey, target?.id === recent.id && Date.now() - recent.time < 255)
    recent = { time: Date.now(), id: target?.id }
  }
  map.box(null)
  group = null
}
field.onpointerleave = () => map.cursor(null)
field.onpointercancel = () => {
  group = null
  map.box(null)
}
$('#mini').onpointerdown = (e) => {
  const r = e.target.getBoundingClientRect()
  map.center({ x: (W * (e.clientX - r.left)) / r.width, y: (H * (e.clientY - r.top)) / r.height })
}
connect()
