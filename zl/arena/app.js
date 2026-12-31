import { simulate, evaluate, train, firstDifference } from './sim.js'
import { presets } from '../duel/policy.js'
import { names } from '../duel/engine.js'
import { parseLesson, examples } from './language.js'
import { mountField } from './field.js'
import {
  rules,
  createClub,
  restoreClub,
  keys,
  attributes,
  valueOfKey,
  orderName,
  score,
  outcome,
  checkpoints,
  record,
  fork,
  differences,
  blindPairs,
} from './club.js'

const $ = (s) => document.querySelector(s)
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const icon = (name) => `<i data-lucide="${name}"></i>`
const drawIcons = () => window.lucide.createIcons({ attrs: { 'stroke-width': 1.8, 'aria-hidden': 'true' } })
const pad = (n) => String(n).padStart(2, '0')
const vn = (id) => 'V' + (id + 1)
const attackName = (s) => presets.attack[s.attack].name
const sceneName = (s) => attackName(s) + ' · 潮相 ' + pad(s.seed)
const tag = (m) => `<span class="tag ${m.winner === 'attack' ? 'red' : ''}">${score(m)}</span>`
const vOptions = (p, id) =>
  p.versions
    .slice()
    .reverse()
    .map(
      (v) =>
        `<option value="${v.id}" ${v.id === id ? 'selected' : ''}>${vn(v.id)}　${esc(v.label)}${p.active === v.id ? ' · 首发' : ''}</option>`,
    )
    .join('')
const library = 'arena:club:' + rules
let club,
  maySave = true
try {
  club = restoreClub(localStorage.getItem(library))
} catch {
  club = createClub()
  maySave = false
}
const player = () => club.players[club.selected]
const ver = (id) => player().versions[id]
const dialog = $('#modal')
let screen = 'practice',
  lesson = 'text',
  scenario = { attack: 0, seed: 2 },
  current = player().active,
  second = player().versions.length - 1,
  first = ver(second).parent ?? 0
let speed = 1,
  tick = 6,
  games = [],
  boards = [],
  playing = false,
  clock,
  compare,
  fieldDiff = 0,
  trainingKey = 'reserve',
  draft = null,
  noteText = '',
  chipSet = 0,
  quiz,
  toastTimer,
  started = Date.now()

const notify = (text) => {
  if (dialog.open) {
    let error = dialog.querySelector('[role="alert"]')
    if (!error) {
      error = document.createElement('div')
      error.setAttribute('role', 'alert')
      error.className = 'orange'
      dialog.querySelector('.modal-body').append(error)
    }
    error.textContent = text
    return
  }
  $('#toast').textContent = text
  $('#toast').classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), 2600)
}
function save() {
  try {
    if (!maySave) throw Error()
    localStorage.setItem(library, JSON.stringify(club))
  } catch {
    $('#storage').textContent = '临时档案'
    notify('本机存档不可用，离开前请导出记录')
  }
}
function modal(title, content, wide = false) {
  pause()
  dialog.className = wide ? 'wide' : ''
  dialog.innerHTML = `<header class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="square" data-do="close" aria-label="关闭">${icon('x')}</button></header><div class="modal-body">${content}</div>`
  drawIcons()
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function showHelp() {
  modal(
    '怎么玩',
    `<div class="guide">
    <h3>你是教练，选手负责守关</h3>
    <p>第一场已自动推演，停在第 6 回合。拖动时间轴或点击关键回合，看选手为什么这样做。观看期间的修改只会用于新版本。</p>
    <h3>给选手上一堂课</h3>
    <p>用「晚一点增援」这样的短句，或在战术板上改一项。先检查触发条件，再创建候选版。自主训练会自行筛选参数，不会替你换掉首发。</p>
    <h3>换一个局面再看</h3>
    <p>对比页同步重演两局，双方从头各自决策。试试更换陪练和潮相，或挑战隐藏版本名的盲测。对手会根据局势变化调整打法。</p>
    <h3>三道防线，最多 36 回合</h3>
    <p>当前关任一河口完整度降为 0 就失守。预备队提前进驻下一关，出击消耗敌方补给，反夺可尝试夺回失地。三关尽失则败，守到时限或敌方补给不足则胜。</p>
    <details><summary>训练范围与数据</summary><p>这是本机规则训练。只解析增援、加固、出击、重点防线和反夺五类中文教法。赛中双方只使用各自视野，赛后回放可见已经结算的敌方动作和补给。无模型权重更新，无联网推理。选手档案保存在本浏览器。</p></details>
  </div>`,
  )
}
function switchPlayer(index) {
  club.selected = index
  current = player().active
  second = player().versions.length - 1
  first = ver(second).parent ?? 0
  resetLesson()
  save()
  openPractice(current, 6)
}
function resetLesson() {
  lesson = 'text'
  noteText = ''
  chipSet = 0
  draft = null
  trainingKey = 'reserve'
}
function toolbar() {
  return `<div class="toolbar">
    <button class="control" data-do="scene">${icon('swords')}${attackName(scenario)}<i class="rule"></i>潮相 ${pad(scenario.seed)}${icon('chevron-down')}</button>
    <button class="control" data-do="shuffle" title="换个陪练与潮相">${icon('shuffle')}<span>换一局</span></button>
  </div>`
}
function scenePicker() {
  modal(
    '选择训练对手',
    `<div class="choices">${presets.attack.map((a, i) => `<label class="choice"><input type="radio" name="rival" value="${i}" ${i === scenario.attack ? 'checked' : ''}><section><b>${a.name}</b><p>${['等待涨潮，在蓄势与突破之间切换。', '更频繁地集中冲击同一个河口。', '分散压制，削弱驻军后再寻找突破口。'][i]}</p></section></label>`).join('')}</div><h3>开局潮相</h3><p class="muted">潮相决定潮汐周期的起点。相同对手、潮相与战术可以复现同一场比赛。</p><div class="seed-grid">${Array.from({ length: 8 }, (_, i) => `<label><input type="radio" name="tide" value="${i}" ${i === scenario.seed ? 'checked' : ''}><span>${pad(i)}</span></label>`).join('')}</div><button class="primary block" data-do="start">${icon('swords')}${screen === 'compare' ? '重新对比' : '开始训练赛'}</button>`,
  )
}
function refreshScenario(s, autoplay = false) {
  scenario = { ...s }
  if (screen === 'compare') openCompare(first, second)
  else {
    openPractice(current, 0)
    if (autoplay) play()
  }
}
function render() {
  document.body.classList.remove('expanded')
  pause()
  for (const board of boards) board.destroy()
  boards = []
  const tabs = [
    ['practice', 'flag', '训练场'],
    ['compare', 'columns-2', '版本对比'],
    ['archive', 'users-round', '选手档案'],
  ]
  $('#nav').innerHTML = tabs
    .map(
      ([id, ico, name]) =>
        `<button data-do="nav" data-id="${id}" ${id === screen ? 'aria-current="page"' : ''}>${icon(ico)}${name}</button>`,
    )
    .join('')
  $('#main').innerHTML = screen === 'practice' ? home() : screen === 'compare' ? comparison() : archive()
  boards = Array.from(document.querySelectorAll('.field'), (el) => mountField(el))
  if (boards.length) seek(tick)
  if (screen === 'practice') drawEditor()
  drawIcons()
}
function openPractice(id = player().active, t = 6) {
  screen = 'practice'
  current = id
  tick = t
  games = [simulate(ver(id).config, scenario)]
  fieldDiff = 0
  render()
}
function home() {
  const v = ver(current),
    p = player()
  return `<div class="heading"><div class="hgroup"><h1>陈塘关</h1><span class="seal">守城训练</span></div>${toolbar()}</div>
  <div class="practice">
    <div class="theater">
      <section class="card cinema">
        <div class="stage"><div class="field" role="img" aria-label="陈塘关三重防线战况"></div>
        <div class="hud" id="hud"></div>
        <button class="expand" data-do="expand" title="放大战图" aria-label="放大战图">${icon('maximize')}</button>
        </div>
        ${playerBar()}
      </section>
      <section class="card recap" id="recap"></section>
    </div>
    <aside class="card sideline">
      <div class="bio portrait-${club.selected}"><div class="heroart"></div>
        <button class="tiny switch" data-do="choose" aria-label="切换指挥官">${icon('repeat-2')} 换人</button>
        <div class="bio-text"><div class="eyebrow">${icon('shield-check')} 我的指挥官</div>
        <h2>${esc(p.name)}</h2>
        <div class="identity"><span>${p.style}</span><i></i><b>${vn(v.id)}</b> ${p.active === current ? '首发' : '试训'}</div></div>
      </div>
      <div class="coach-body">
        <div class="quote" id="insight"></div>
        <div id="editor"></div>
      </div>
    </aside>
  </div>`
}
function playerBar() {
  const len = Math.max(...games.map((g) => g.turns))
  const marks =
    screen === 'compare'
      ? [fieldDiff].filter(Boolean)
      : checkpoints(games[0])
          .map((o) => o.t)
          .filter((t) => t < len)
  return `<div class="controls"><button class="play" id="play" data-do="play" aria-label="播放"></button>
    <button class="square rewind" data-do="begin" title="从头播放" aria-label="从头播放">${icon('rotate-ccw')}</button>
    <button class="square" data-do="prev" aria-label="上一回合">${icon('step-back')}</button>
    <div class="scrub"><div class="ticks">${marks.map((t) => `<i style="left:${(100 * t) / len}%"></i>`).join('')}</div><input aria-label="回合进度" id="timeline" type="range" min="0" max="${len}" value="${Math.min(tick, len)}"></div>
    <button class="square" data-do="next" aria-label="下一回合">${icon('step-forward')}</button>
    <span class="time"><b id="pos"></b> / ${pad(len)}</span>
    <button class="speed" data-do="speed" title="切换播放速度">${speed}×</button>
    <button class="plain end" data-do="end" title="查看终局战报">战报 ${icon('file-text')}</button>
  </div>`
}
function playbackStatus() {
  const el = $('#play')
  if (!el) return
  const ended = tick === Number($('#timeline').max)
  el.innerHTML = icon(playing ? 'pause' : ended ? 'rotate-ccw' : 'play')
  el.title = playing ? '暂停' : ended ? '重播' : '播放'
  el.setAttribute('aria-label', el.title)
  if ($('#hud'))
    $('#hud').innerHTML =
      `<span class="dot ${playing ? 'live' : ''}"></span>${playing ? '推演中' : '战局回放'}<i></i>第 ${pad(tick)} 回合`
  drawIcons()
}
function pause() {
  clearTimeout(clock)
  if (playing) {
    playing = false
    playbackStatus()
  }
}
function play() {
  if (playing) {
    pause()
    return
  }
  if (tick >= +$('#timeline').max) seek(0)
  playing = true
  playbackStatus()
  const advance = () => {
    if (!playing) return
    seek(tick + 1)
    if (playing) clock = setTimeout(advance, 1350 / speed)
  }
  clock = setTimeout(advance, 1350 / speed)
}
function eventText(f) {
  if (!f.tick) return '三关列阵'
  if (f.last.event === 'breach') return names[f.last.wall] + '失守'
  if (f.last.event === 'reclaim') return '收复' + names[f.front]
  const dmg = f.last.impacts.reduce((a, b) => a + b, 0)
  return dmg ? names[f.last.wall] + ' −' + dmg : '本回合无战损'
}
function seek(t) {
  const slider = $('#timeline')
  tick = Math.min(Math.max(t, 0), +slider.max)
  slider.value = tick
  slider.style.setProperty('--progress', (tick * 100) / +slider.max + '%')
  $('#pos').textContent = pad(tick)
  games.forEach((m, i) => {
    const f = m.frames[Math.min(m.turns, tick)]
    boards[i].update(f)
    if (screen === 'practice') roundRecap(m, f)
    else {
      $('#state' + i).innerHTML =
        `<div class="spread"><b>${f.result ? score(m) + ' · ' + m.turns + ' 回合' : orderName(f.order)}</b><span>${eventText(f)}</span></div>
      <p>${esc(f.why)}</p><div class="info-line">${icon('package')} 我方补给 ${f.supply}　 ·　预备队 ${f.reserve}　 ·　敌方补给 ${f.enemySupply}</div>`
    }
  })
  if (tick === +slider.max) pause()
  playbackStatus()
}
function roundRecap(m, f) {
  const last = f.tick === m.turns,
    mark = f.last?.event
  const history = checkpoints(m)
  const prompt = last
    ? outcome(m) +
      '。' +
      (m.winner === 'defend' ? '换个对手，看我能否再守住一次。' : '换个打法，我们再守一次。')
    : f.why
  $('#insight').innerHTML =
    `<div class="speaker"><span>${icon('message-square-text')} 决策自述</span><span>第 ${pad(tick)} 回合</span></div><p>${esc(prompt)}</p>`
  $('#recap').innerHTML =
    `<div class="recap-head"><h3>${icon('history')} 战局复盘</h3><button class="link" data-do="log">全部回合 ${icon('chevron-right')}</button></div>
    <div class="points">${history.map((o) => `<button class="point ${o.t === tick ? 'active' : ''}" data-do="jump" data-id="${o.t}"><span>${pad(o.t)}</span>${o.label}</button>`).join('')}</div>
    <div class="orders"><section><span class="jade">${icon('shield')} 守方</span><b>${orderName(f.order)}</b></section><section><span class="orange">${icon('swords')} 攻方</span><b>${orderName(f.offense)}</b></section><section><span>${icon('waves')} ${last ? '终局' : '战况'}</span><b class="${mark === 'breach' ? 'orange' : ''}">${last ? score(m) : eventText(f)}</b></section></div>
    <div class="inventory"><span>己方补给 <b>${f.supply}</b> / 94</span><span>预备队 <b>${f.reserve}</b> / 4</span><span>敌方补给 <b>${f.enemySupply}</b> / 136</span><span>潮位 <b>${f.last?.tide ?? f.tide}</b> / 5</span></div>`
}

function parameterEditor(key, config) {
  const val = config[key]
  if (key === 'reclaim' || key === 'priority') {
    return `<div class="options">${(key === 'reclaim' ? [true, false] : [0, 1, 2]).map((x) => `<label><input type="radio" name="value" value="${Number(x)}" ${val === x ? 'checked' : ''}><span>${valueOfKey(key, x)}</span></label>`).join('')}</div>`
  }
  return `<div class="slider"><input aria-label="参数滑块" type="range" id="parameter" min="0" max="100" value="${val}"><input type="number" aria-label="策略值" min="0" max="100" value="${val}" id="amount"></div>`
}
function drawEditor() {
  const v = ver(current),
    c = v.config
  const labels = [
    ['text', '教练指令'],
    ['plan', '战术板'],
    ['auto', '自主训练'],
  ]
  const pro = lesson === 'auto',
    samples = examples(c)
  const opts = keys
    .map(
      (k) =>
        `<option value="${k}" ${trainingKey === k ? 'selected' : ''}>${attributes[k][0]}　·　${valueOfKey(k, c[k])}</option>`,
    )
    .join('')
  const manual = `<label class="entry"><textarea id="words" aria-label="教练指令" rows="3" maxlength="90" placeholder="教我一条战术，比如「等城墙耐久降到 20% 再增援」">${esc(noteText)}</textarea><span>${icon('feather')} 一次教一条</span></label>
    <div class="samples">${(chipSet ? [1, 4] : [0, 2, 3]).map((i) => `<button class="chip" data-do="example" data-id="${i}">${samples[i]}</button>`).join('')}<button class="square" data-do="cycle" title="换一组示例" aria-label="换一组示例">${icon('refresh-cw')}</button></div>`
  $('#editor').innerHTML =
    `<div class="tabs">${labels.map(([k, t]) => `<button data-do="editor" data-id="${k}" aria-pressed="${lesson === k}">${t}</button>`).join('')}</div>
    ${
      lesson === 'text'
        ? manual
        : `<div class="param">
      <label>${pro ? '以提高守城胜场为目标，只允许调整' : '修改一项当前策略'}<select id="key">${opts}</select></label>
      ${pro ? '' : parameterEditor(trainingKey, c)}
      <p>${pro ? '3 种陪练 × 4 种潮相，自动筛选最多 5 个候选。再换 12 组条件复测，其他战术不动。' : attributes[trainingKey][1]}</p></div>`
    }
    <div role="alert" id="issue"></div>
    <button class="primary block" data-do="preview">${icon(pro ? 'scan-search' : 'sparkles')}${pro ? '开始自主训练' : '预览战术'} ${icon('arrow-right')}</button>
    <div class="footnote">${icon('lock-keyhole')} ${pro ? '只在本机搜索参数，首发由你决定' : '先预览，再生成新版本。原版始终保留。'}</div>`
  drawIcons()
}
function preview() {
  pause()
  const c = ver(current).config
  let key = trainingKey,
    value,
    label,
    training = null
  if (lesson === 'text') {
    const r = parseLesson(noteText, c)
    if (!r.ok) {
      $('#issue').textContent = r.error
      return
    }
    ;({ key, value } = r)
    label = noteText.trim()
  } else if (lesson === 'auto') {
    training = train(c, key)
    value = training.config[key]
    label = '自主训练 · ' + attributes[key][0]
  } else {
    value = $('#amount') ? $('#amount').valueAsNumber : Number($('[name=value]:checked').value)
    if (key === 'reclaim') value = !!value
    else if (!Number.isInteger(value) || value < 0 || value > 100) {
      $('#issue').textContent = '请输入 0 到 100 之间的整数'
      return
    }
    if (c[key] === value) {
      $('#issue').textContent = '这个数值与原版相同，请先调整。'
      return
    }
    label = attributes[key][0] + '改为' + valueOfKey(key, value)
  }
  const config = { ...c, [key]: value }
  draft = { label, config, training }
  const effect =
    key === 'reserve' || key === 'brace'
      ? value === 0
        ? key === 'reserve'
          ? '不再向下一关预置预备队。'
          : '关闭强制加固，仍可按敌情常规加固。'
        : `满足补给等前提时，最弱处剩 ${value}% 就${key === 'reserve' ? '预置援军' : '优先加固'}。${value < 100 ? '剩 ' + (value + 1) + '% 时，这条规则不触发。' : ''}`
      : attributes[key][1]
  modal(
    training ? '自主训练结果' : '预览战术',
    `<div class="review-title">${esc(player().name)} · ${vn(current)}　/　${esc(label)}</div>
    <div class="patch"><span>${attributes[key][0]}</span><div><b>${valueOfKey(key, c[key])}</b>${icon('arrow-right')}<strong>${valueOfKey(key, value)}</strong></div></div>
    <p>${effect}</p>
    ${
      training
        ? trainingReport(training, key)
        : `<div class="locked">${icon('lock-keyhole')} 其他四项保持不变</div><div class="chips">${keys
            .filter((k) => k !== key)
            .map((k) => `<span>${attributes[k][0]} · ${valueOfKey(k, c[k])}</span>`)
            .join('')}</div>`
    }
    <p class="hint">保留 ${vn(current)}，生成候选 ${vn(player().versions.length)}。先看同一局怎么变化，再决定是否设为首发。</p>
    <label class="blind-option"><input type="checkbox" id="firstTest">先盲测后看结果</label>
    <div class="actions"><button data-do="close" class="control">继续修改</button><button class="primary" data-do="confirm">${icon('columns-2')} 训练并对比</button></div>`,
  )
}
function trainingReport(tr, key) {
  return `<div class="train-grid"><div>练习胜场<b>${tr.trainA} → ${tr.trainB} / 12</b></div><div>复测胜场<b>${tr.testA} → ${tr.testB} / 12</b></div></div><p class="${tr.recommend ? 'jade' : 'orange'}">${esc(tr.summary)}</p>
    <details><summary>候选明细 · ${(tr.candidates.length + 3) * 12} 局推演</summary><p>按偶数潮相的练习胜场排序，同分取改动最小。仅第一名与原版进入奇数潮相复测。重复训练会复用样本。</p>
    ${tr.candidates.map((row) => `<div class="spread stat-row"><b>${valueOfKey(key, row.value)}</b><span>${row.wins} 胜 / 12 局</span></div>`).join('')}</details>`
}
function openCompare(a, b, readAt = null) {
  if (!ver(b) || a === b) {
    modal(
      '先训练一个新版本',
      `<p>${esc(player().name)} 目前只有初始战术。试着调整增援时机，下一场就能看到两个版本在相同局势下的选择。</p><button class="primary block" data-do="nav" data-id="practice">去训练场 ${icon('arrow-right')}</button>`,
    )
    return
  }
  first = a
  second = b
  screen = 'compare'
  const ca = ver(a).config,
    cb = ver(b).config
  games = [simulate(ca, scenario), simulate(cb, scenario)]
  fieldDiff = firstDifference(...games)
  compare = evaluate(ca, cb)
  tick = readAt ?? (fieldDiff || games[0].turns)
  render()
}
function comparison() {
  const p = player(),
    a = ver(first),
    b = ver(second),
    delta = differences(a.config, b.config)
  const desc =
    delta
      .map((k) => attributes[k][0] + ' ' + valueOfKey(k, a.config[k]) + ' → ' + valueOfKey(k, b.config[k]))
      .join('　·　') || '两版配置完全相同'
  let info = fieldDiff
    ? `第 ${fieldDiff} 回合，${orderName(games[0].frames[fieldDiff].order)} → ${orderName(games[1].frames[fieldDiff].order)}`
    : '本局动作完全相同'
  const c = compare
  return `<div class="heading"><div class="hgroup"><h1>版本对比</h1><span class="sub">${esc(p.name)}</span></div>${toolbar()}</div>
  <div class="card split">
    <div class="explain"><section><span>${icon('git-fork')} ${desc}</span><button class="link" data-do="jump" data-id="${fieldDiff || 0}">${fieldDiff ? '首次分歧 · ' : ''}${info} ${icon('locate-fixed')}</button></section>
      <div class="actions">
      <button class="control" data-do="blind">${icon('eye-off')} 盲测</button>
      <button class="primary" data-do="pick">${icon('flag')} 选择首发</button>
      </div>
    </div>
    <div class="pair">${games
      .map(
        (m, i) => `<div class="half">
      <div class="vers"><span>${i ? 'B' : 'A'}</span><select aria-label="版本 ${i ? 'B' : 'A'}" data-version="${i}">${vOptions(p, i ? second : first)}</select>${tag(m)}</div>
      <div class="field" role="img" aria-label="${i ? '右' : '左'}侧战局"></div>
      <div class="readout" id="state${i}"></div>
      </div>`,
      )
      .join('')}</div>
    ${playerBar()}
  </div>
  <section class="card detail">
    <div class="spread"><h2>${icon('chart-column')} 换个对手，还有效吗？</h2>
    <button class="link" data-do="continue" data-id="${second}">用 ${vn(second)} 继续训练 ${icon('arrow-right')}</button></div>
    <p>同一批 24 种条件下，守城从 <b>${c.winsA} 胜</b> 变为 <b>${c.winsB} 胜</b>。${c.changed} 局打法有变化，<b class="jade">${c.gains} 局翻胜</b>，<b class="orange">${c.losses} 局转败</b>。</p>
    <div class="analytics"><div>
    ${presets.attack
      .map(
        (a, i) =>
          `<div class="heat"><span>${a.name}</span>${c.rows
            .filter((r) => r.attack === i)
            .map(
              (r) =>
                `<button title="潮相 ${pad(r.seed)} · ${score({ winner: r.a })} → ${score({ winner: r.b })}${r.first ? ' · 第 ' + r.first + ' 回合分歧' : ' · 动作相同'}" class="${r.a === r.b ? (r.a === 'defend' ? 'win' : 'loss') : r.b === 'defend' ? 'gain' : 'drop'} ${r.attack === scenario.attack && r.seed === scenario.seed ? 'selected' : ''}" data-do="cell" data-id="${r.attack * 8 + r.seed}">${pad(r.seed)}</button>`,
            )
            .join('')}</div>`,
      )
      .join('')}
    <div class="legend"><span class="gain">翻胜</span><span class="drop">转败</span><span class="win">均胜</span><span class="loss">均败</span> 点击潮相对比</div>
    </div>
    <div>${['首次增援', '出击次数', '失守次数', '对局长度'].map((key, i) => `<div class="spread stat-row"><span>${key}</span><b>${games.map((m) => [m.firstReserve ? '第 ' + m.firstReserve + ' 回合' : '未增援', m.sallies + ' 次', m.breaches + ' 次', m.turns + ' 回合'][i]).join('　→　')}</b></div>`).join('')}</div></div>
    ${b.training ? `<details><summary>${vn(second)} 自主训练记录</summary>${trainingReport(b.training, differences(ver(b.parent).config, b.config)[0])}</details>` : ''}
    <p class="muted">三种陪练各 8 个潮相，每个条件两版各跑一局。这里展示固定样本，胜场变化无法代表所有未来对手。</p>
  </section>`
}
function profile(p, i) {
  return `<button class="profile portrait-${i} ${i === club.selected ? 'selected' : ''}" data-do="choosePlayer" data-id="${i}"><span class="heroart"></span>
    <span class="bio-text"><b>${esc(p.name)}</b><span>${p.style}　·　${vn(p.active)} 首发</span><small>${i === club.selected ? '当前指挥官' : '切换指挥官'} ${icon(i === club.selected ? 'check' : 'arrow-right')}</small></span></button>`
}
function archive() {
  const p = player()
  return `<div class="heading"><div class="hgroup"><h1>选手档案</h1></div><button class="control" data-do="export">${icon('download')}导出训练记录</button></div>
    <div class="roster">${club.players.map(profile).join('')}</div>
    <section class="card detail">
      <div class="spread"><h2>${esc(p.name)} <button data-do="rename" class="square" aria-label="重命名">${icon('pencil')}</button></h2>
        <button class="primary" data-do="practice" data-id="${p.active}">训练首发 ${icon('arrow-right')}</button></div>
      <p class="muted">${p.versions.length} 个版本 · ${p.history.length} 条训练记录 · ${p.challenges.length} 次盲测。切换首发不会丢失任何版本。</p>
      ${p.versions
        .slice()
        .reverse()
        .map(
          (v) => `<div class="entry-row"><div>
        <b>${vn(v.id)}　${esc(v.label)}</b> ${v.id === p.active ? '<span class="tag">当前首发</span>' : ''}
        <p>${v.parent === null ? '初始版本' : '基于 ' + vn(v.parent)}　·　${keys.map((k) => attributes[k][0] + ' ' + valueOfKey(k, v.config[k])).join('　')}</p></div>
        <div class="actions">
          ${v.id !== p.active ? `<button class="link" data-do="activate" data-id="${v.id}">设为首发</button>` : ''}
          ${v.id !== 0 ? `<button class="control" data-do="compareV" data-id="${v.id}">对比父版</button>` : ''}
          <button class="control" data-do="practice" data-id="${v.id}">试训</button>
        </div></div>`,
        )
        .join('')}
    </section><section class="card detail"><h2>训练记录</h2>
    <p class="muted">${p.history.length ? '记录最近 150 场主动发起的对练与版本试训。切换回放不计入战绩。' : '第一场为示例回放。换一局或完成一次战术训练后，这里会记录结果。'}</p>
    ${p.history.map((r, i) => `<div class="entry-row"><div>${tag(r)}　<b>${vn(r.id)}　${sceneName(r.scenario)}</b> · ${r.turns} 回合</div><button class="link" data-do="past" data-id="${i}">回看 ${icon('play')}</button></div>`).join('')}
    ${p.challenges.map((q) => `<p>${vn(q.id)} · 盲测辨认 ${q.correct} / ${q.answers.length} · ${Math.round(q.duration / 1000)} 秒</p>`).join('')}
    </section>`
}
function startQuiz(beforeReveal = false) {
  const pairs = blindPairs(
    ver(first),
    ver(second),
    club.players[1 - club.selected].versions[club.players[1 - club.selected].active],
    scenario,
  )
  if (!pairs.length) {
    modal('暂时无法盲测', '<p>其余条件下，两版的行动没有区别。试试改变另一条规则，再进行盲测。</p>')
    return
  }
  const { frames, side, t } = pairs[0],
    old = frames[1 - side]
  const testAt = [t]
  if (t > 1) testAt.push(t - 1)
  if (Math.random() > 0.5) testAt.reverse()
  document.body.classList.add('blinded')
  quiz = { beforeReveal, pairs, index: 0, answers: [], time: Date.now(), prediction: [], testAt }
  modal(
    '盲测 · 先预测',
    `<p>${sceneName(pairs[0].scene)}。对照 ${vn(first)}，判断 ${vn(second)} 在以下局面会不会改变原行动。只看决策前的情报。</p>
    ${testAt.map((j, i) => `<section class="predict"><b>${names[old[j - 1].front]} · 完整度 ${old[j - 1].walls[old[j - 1].front].integrity}% · 补给 ${old[j - 1].supply}</b><p>预备队 ${old[j - 1].reserve}，潮位 ${old[j - 1].tide}，原选择为${orderName(old[j].order)}。</p><div class="options">${['继续原行动', '改变行动'].map((s, n) => `<label><input type="radio" name="predict${i}" value="${n}"><span>${s}</span></label>`).join('')}</div></section>`).join('')}
    <p class="muted">两个版本都不会看到对手未执行的行动。答完后还要辨认实际行动片段。</p><button data-do="predict" class="primary block">提交预测，开始辨认</button>`,
  )
}
function quizRound() {
  const { frames, t, scene } = quiz.pairs[quiz.index]
  const prev = frames[0][t - 1]
  modal(
    '盲测 · 辨认选手 ' + (quiz.index + 1) + ' / ' + quiz.pairs.length,
    `<p>${sceneName(scene)} · 第 ${t} 回合，${names[prev.front]} 剩余 ${prev.walls[prev.front].integrity}%。哪段行动来自${esc(player().name)}的 ${vn(second)}？另一段来自${quiz.index ? '另一位指挥官' : '对照版'}。</p>
    <div class="test-split">${frames
      .map(
        (arr, k) =>
          `<section><h3>片段 ${k ? '乙' : '甲'}</h3>${arr
            .slice(Math.max(1, t - 1), t + 3)
            .map((f) => `<p><b>${pad(f.tick)}</b>　${orderName(f.order)}</p>`)
            .join('')}</section>`,
      )
      .join('')}</div>
    <label class="tip">你是从哪一步认出来的？<input id="evidence" maxlength="80" placeholder="写下判断依据，如先加固再增援"></label>
    <div class="actions full"><button data-do="answer" data-id="0" class="control">我选甲</button><button data-do="answer" data-id="1" class="control">我选乙</button></div>`,
  )
}
function answer(choice) {
  const why = $('#evidence').value.trim()
  if (!why) {
    $('#evidence').focus()
    notify('先写下你看到的行动差异')
    return
  }
  const { side, scene, t, frames } = quiz.pairs[quiz.index++]
  quiz.answers.push({
    choice,
    side,
    scene,
    t,
    why,
    newOrder: orderName(frames[side][t].order),
    otherOrder: orderName(frames[1 - side][t].order),
  })
  if (quiz.index < quiz.pairs.length) {
    quizRound()
    return
  }
  const { answers, prediction } = quiz
  const correct = answers.filter((r) => r.side === r.choice).length
  const result = {
    beforeReveal: quiz.beforeReveal,
    id: second,
    against: first,
    other: club.players[1 - club.selected].active,
    answers,
    prediction,
    correct,
    duration: Date.now() - quiz.time,
    sessionMs: Date.now() - started,
  }
  document.body.classList.remove('blinded')
  player().challenges.push(result)
  save()
  modal(
    '盲测结果',
    `<h3>行动预测 ${prediction.filter((x) => x.correct).length} / ${prediction.length}　·　辨认 ${correct} / ${answers.length}</h3>
    ${prediction.map((x) => `<p>第 ${x.t} 回合 · ${x.correct ? '预测正确' : '预测有误'}，${x.changed ? '改变了行动' : '沿用原行动'}。</p>`).join('')}
    ${answers.map((r, i) => `<section class="predict"><b>${i + 1}　${sceneName(r.scene)}　${r.side === r.choice ? '辨认正确' : '未认出'}</b><p>第 ${r.t} 回合，${vn(second)} 是${r.side ? '乙' : '甲'}，选择${r.newOrder}。另一方选择${r.otherOrder}。</p><p>你的判断依据　${esc(r.why)}</p></section>`).join('')}
    <p class="muted">${answers.length < 2 ? '找不到可区分的第二组片段。' : ''}完成本机自测。书面依据需人工评判，重复潮相不等同于新的独立样本。</p>
    <button data-do="reviewTest" class="primary block">回看第一段</button>`,
  )
}
function battleReport() {
  modal(
    '终局战报',
    games
      .map((m, i) => {
        const id = screen === 'practice' ? current : i ? second : first
        return `<div class="report"><div class="spread"><b>${vn(id)} · ${sceneName(scenario)}</b>${tag(m)}</div>
      <p>第 ${m.turns} 回合，${outcome(m)}。${m.firstReserve ? '第 ' + m.firstReserve + ' 回合首次增援' : '全程未增援'}，主动出击 ${m.sallies} 次。</p>
      <div class="trace">${m.frames.map((f) => `<button data-do="jump" data-id="${f.tick}" title="第 ${f.tick} 回合 · 我方补给 ${f.supply} · 敌方 ${f.enemySupply}" style="--me:${(100 * f.supply) / 94}%;--them:${(100 * f.enemySupply) / 136}%"><i></i><i></i></button>`).join('')}</div>
      <div class="legend"><span class="jade">我方补给 94 → ${m.frames.at(-1).supply}</span><span class="orange">敌方 136 → ${m.frames.at(-1).enemySupply}</span></div>
      ${checkpoints(m)
        .map(
          (r) =>
            `<button class="logrow" data-do="jump" data-id="${r.t}"><b>${pad(r.t)}</b><span>${r.label}　·　${eventText(m.frames[r.t])}</span>${icon('chevron-right')}</button>`,
        )
        .join('')}</div>`
      })
      .join('') +
      '<button class="primary block" data-do="saveTape">' +
      icon('download') +
      '导出本局回放数据</button>',
  )
}
function exportJSON(name, object) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(object, null, 2)], { type: 'application/json' }))
  a.download = 'Agent-Arena-' + name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function pick(id) {
  player().active = id
  save()
  resetLesson()
  openPractice(id, 6)
  window.scrollTo(0, 0)
  notify(vn(id) + ' 已设为首发，历史版本仍可试训')
}
function showRoster() {
  modal(
    '切换指挥官',
    `<div class="choose">${club.players.map(profile).join('')}</div><p class="muted">每位指挥官都有独立的战术、版本和训练记录。未提交的教练指令不会转移。</p>`,
  )
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-do]')
  if (!btn) return
  const action = btn.dataset.do,
    id = btn.dataset.id,
    n = Number(id)
  if (
    ['jump', 'start', 'pickOne', 'choosePlayer', 'confirm', 'reviewTest', 'nav', 'close'].includes(action)
  )
    dialog.close()
  switch (action) {
    case 'nav':
      if (screen === id) return
      if (id === 'practice') openPractice(current)
      else if (id === 'compare') openCompare(first, second)
      else {
        screen = id
        render()
      }
      break
    case 'help':
      showHelp()
      break
    case 'scene':
      scenePicker()
      break
    case 'shuffle':
      refreshScenario(
        {
          attack: (scenario.attack + 1 + Math.floor(Math.random() * 2)) % 3,
          seed: (scenario.seed + 1 + Math.floor(Math.random() * 7)) % 8,
        },
        true,
      )
      break
    case 'start':
      refreshScenario(
        { attack: Number($('[name=rival]:checked').value), seed: Number($('[name=tide]:checked').value) },
        true,
      )
      break
    case 'play':
      play()
      break
    case 'prev':
      pause()
      seek(tick - 1)
      break
    case 'next':
      pause()
      seek(tick + 1)
      break
    case 'begin':
      pause()
      seek(0)
      play()
      break
    case 'jump':
      pause()
      seek(n)
      break
    case 'speed':
      speed = speed === 1 ? 2 : speed === 2 ? 4 : speed === 4 ? 0.5 : 1
      btn.textContent = speed + '×'
      break
    case 'end':
      pause()
      seek(+$('#timeline').max)
      battleReport()
      break
    case 'expand':
      toggleWide()
      break
    case 'log':
      modal(
        '回合记录',
        `<p>${sceneName(scenario)}　·　${vn(current)}　·　点击跳转</p>${games[0].frames
          .slice(1)
          .map(
            (f) =>
              `<button class="logrow" data-do="jump" data-id="${f.tick}"><b>${pad(f.tick)}</b><span>${orderName(f.order)} · ${eventText(f)}</span>${icon('chevron-right')}</button>`,
          )
          .join('')}`,
      )
      break
    case 'editor':
      lesson = id
      drawEditor()
      break
    case 'cycle':
      chipSet = 1 - chipSet
      drawEditor()
      break
    case 'example':
      noteText = examples(ver(current).config)[n]
      $('#words').value = noteText
      $('#issue').textContent = ''
      $('#words').focus()
      break
    case 'preview':
      preview()
      break
    case 'confirm': {
      if (!draft) return
      const { config, label, training } = draft
      const v = fork(player(), current, config, label, scenario, training)
      record(player(), v.id, scenario, simulate(v.config, scenario))
      save()
      const beforeReveal = $('#firstTest').checked
      resetLesson()
      openCompare(current, v.id)
      window.scrollTo(0, 0)
      if (beforeReveal) startQuiz(true)
      break
    }
    case 'cell':
      refreshScenario({ attack: Math.floor(n / 8), seed: n % 8 })
      window.scrollTo(0, 0)
      break
    case 'blind':
      startQuiz()
      break
    case 'predict': {
      const ans = quiz.testAt.map((_, i) => $('[name=predict' + i + ']:checked')?.value)
      if (ans.includes(undefined)) {
        notify('请先完成所有预测')
        return
      }
      quiz.prediction = quiz.testAt.map((t, i) => ({
        t,
        changed: t === quiz.pairs[0].t,
        correct: (ans[i] === '1') === (t === quiz.pairs[0].t),
      }))
      quizRound()
      break
    }
    case 'answer':
      answer(n)
      break
    case 'reviewTest':
      refreshScenario(quiz.pairs[0].scene)
      break
    case 'continue':
    case 'practice':
      resetLesson()
      openPractice(n)
      window.scrollTo(0, 0)
      break
    case 'pick':
      modal(
        '选择首发',
        `<p>选择下次出战的策略，所有版本均可在选手档案中重新启用。</p><div class="stack">${[first, second].map((i) => `<button data-do="pickOne" data-id="${i}" class="control">${vn(i)} · ${esc(ver(i).label)} ${i === player().active ? '（当前）' : ''} ${icon('arrow-right')}</button>`).join('')}</div>`,
      )
      break
    case 'pickOne':
    case 'activate':
      pick(n)
      break
    case 'choose':
      showRoster()
      break
    case 'choosePlayer':
      switchPlayer(n)
      window.scrollTo(0, 0)
      break
    case 'past': {
      const r = player().history[n]
      scenario = r.scenario
      resetLesson()
      openPractice(r.id, 0)
      window.scrollTo(0, 0)
      break
    }
    case 'compareV':
      scenario = ver(n).scenario
      openCompare(ver(n).parent, n)
      window.scrollTo(0, 0)
      break
    case 'rename':
      modal(
        '指挥官姓名',
        `<label class="tip">最多 8 个字符<input type="text" id="newname" maxlength="8" value="${esc(player().name)}"></label><button class="primary block" data-do="name">保存</button>`,
      )
      break
    case 'name': {
      const name = $('#newname').value.trim()
      if (!name) {
        notify('请填写姓名')
        return
      }
      player().name = name
      save()
      dialog.close()
      render()
      break
    }
    case 'export':
      exportJSON('训练档案', club)
      break
    case 'saveTape':
      exportJSON('回放-' + scenario.attack + '-' + scenario.seed, {
        rules,
        scenario,
        configs: (screen === 'practice' ? [current] : [first, second]).map((i) => ver(i).config),
        games,
        evaluation: screen === 'compare' ? compare : null,
      })
      break
  }
  if ((action === 'start' || action === 'shuffle') && screen === 'practice') {
    record(player(), current, scenario, games[0])
    save()
  }
})
function toggleWide() {
  const state = $('.cinema').classList.toggle('wide')
  document.body.classList.toggle('expanded', state)
  const btn = $('.expand')
  btn.innerHTML = icon(state ? 'minimize' : 'maximize')
  btn.title = state ? '还原战图' : '放大战图'
  btn.setAttribute('aria-label', btn.title)
  drawIcons()
}
document.addEventListener('input', (e) => {
  const el = e.target
  if (el.id === 'timeline') {
    pause()
    seek(Number(el.value))
    return
  }
  if ($('#issue')) $('#issue').textContent = ''
  if (el.id === 'words') noteText = el.value
  if (el.id === 'parameter') $('#amount').value = el.value
  if (el.id === 'amount') $('#parameter').value = el.value
})
document.addEventListener('change', (e) => {
  const el = e.target
  if (el.id === 'key') {
    trainingKey = el.value
    drawEditor()
  }
  if (el.dataset.version) {
    const side = Number(el.dataset.version),
      v = Number(el.value)
    if (v === (side ? first : second)) openCompare(second, first)
    else if (side) openCompare(first, v)
    else openCompare(v, second)
  }
})
document.addEventListener('keydown', (e) => {
  if (dialog.open) return
  if (e.key === 'Escape' && $('.cinema.wide')) {
    toggleWide()
    return
  }
  if (
    e.target.closest('input,textarea,select,button,a') ||
    !$('#timeline') ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey
  )
    return
  if (e.key === ' ') {
    e.preventDefault()
    play()
  }
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    pause()
    seek(tick + (e.key === 'ArrowRight' ? 1 : -1))
  }
})
dialog.addEventListener('close', () => {
  if (!dialog.open) document.body.classList.remove('blinded')
})
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      dialog.close()
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
save()
openPractice(current)
