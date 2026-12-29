import { sketch } from './layout-sketch.js'
import { layoutCompare } from './layout-compare.js'
import { beginLayout, layoutReading, stepLayout, appendLayoutAction } from './layout-run.js'

const names = { boards: '石槽', deck: '两岸', pile: '木料堆' }
// The horizontal axis matches undo operations, including moves that take no
// simulation time. Never join water samples across a reset.
function trace(history, cursor) {
  const samples = history.map((entry) => entry.run.water)
  const values = samples.flatMap((s) => [s.actual.inner, s.reference.inner])
  const lo = Math.max(0, Math.min(...values) - 120)
  const hi = Math.min(3000, Math.max(...values) + 120)
  const x = (i) => 9 + (i * 282) / Math.max(1, samples.length - 1)
  const y = (value) => 50 - (44 * (value - lo)) / (hi - lo)
  const path = (key) =>
    samples.map((s, i) => (i && !history[i].reset ? 'L' : 'M') + x(i) + ' ' + y(s[key].inner)).join(' ')
  return `<svg viewBox="0 0 300 56" role="img" aria-label="按操作顺序显示内侧水量，实线为试摆，虚线为对照">
    <path d="M9 6H291M9 28H291M9 50H291" stroke="#d6e2d6" stroke-dasharray="3 3"/>
    <path d="${path('actual')}" stroke="#147067" stroke-width="2.5" fill="none"/>
    <path d="${path('reference')}" stroke="#b36127" stroke-width="2" fill="none" stroke-dasharray="5 4"/>
    <path d="M${x(cursor)} 2V54" stroke="#365648" opacity=".5"/>
    <circle cx="${x(cursor)}" cy="${y(samples[cursor].reference.inner)}" r="3.5" fill="#b36127"/>
    <circle cx="${x(cursor)}" cy="${y(samples[cursor].actual.inner)}" r="4.5" fill="#147067" stroke="white" stroke-width="1.5"/>
  </svg>`
}

export function freeLayout(bench, site, original, accept, trigger, leaky = false) {
  const dialog = bench.closest('dialog')
  const title = document.getElementById('dialogTitle')
  const panel = document.createElement('section')
  panel.className = 'layoutBoard drawings'
  panel.innerHTML = `
    <div class="drawings layoutWork">
    <div class="layoutHead"><b>移动一块木板</b><span></span></div>
    <div class="layoutZones"><button data-zone="boards"></button><button data-zone="pile"></button><button data-zone="deck"></button></div>
    <div class="layoutMessage" role="status"></div>
    <div class="drawingButtons layoutParts"><button data-part="beam">梁 · 2 木</button><button data-part="pier">墩 · 4 石</button><button data-part="raised">垫高 · 2 石</button></div>
    </div>
    <div class="drawings layoutTest">
    <div class="layoutHead"><b>水位对照</b><span data-time></span></div>
    <div class="layoutReadout" aria-live="polite"></div>
    <div class="layoutBaseline"></div>
    <div class="drawingButtons"><button data-water="fall">退水 500 L</button><button data-water="rise">涨水 500 L</button></div>
    <div class="drawingButtons"><button data-water="tick">走一秒</button><button data-play>连续计时</button></div>
    <label class="layoutScrub"><span></span><span class="layoutTrace"></span><input type="range" aria-label="摆放历史" min="0" step="1"/></label>
    <div class="drawingButtons"><button data-undo>撤回</button><button data-redo>重做</button><button data-reset>回到起点</button></div>
    <div class="layoutCompare"></div>
    <div class="layoutHint">仅带回部件。实验台保留原始水位，试验渠从零秒开始。</div>
    <div class="drawingButtons"><button data-exit>放弃试摆</button><button class="primary" data-use>带回实验台</button></div></div>`
  const get = (s) => panel.querySelector(s)
  const zones = [...panel.querySelectorAll('[data-zone]')]
  const parts = [...panel.querySelectorAll('[data-part]')]
  const play = get('[data-play]'),
    scrub = get('.layoutScrub input')
  const start = beginLayout(site, original, leaky)
  const history = [{ run: start, label: '起点' }]
  let cursor = 0,
    timer = null,
    source = null,
    gesture = null
  const run = () => history[cursor].run
  const available = (zone) => (zone === 'pile' ? layoutReading(site, run()).wood : run().parts[zone])
  function pause() {
    clearInterval(timer)
    timer = null
    play.textContent = '连续计时'
    play.setAttribute('aria-pressed', 'false')
  }
  document.addEventListener('visibilitychange', pause)
  bench.hidden = true
  bench.after(panel)
  title.textContent = '自由摆放'
  dialog.scrollTop = 0
  function exit(next) {
    panel.dispatchEvent(new Event('layoutclose'))
    pause()
    document.removeEventListener('visibilitychange', pause)
    dialog.removeEventListener('keydown', keydown)
    dialog.removeEventListener('cancel', cancel)
    dialog.removeEventListener('close', close)
    panel.remove()
    bench.hidden = false
    title.textContent = '部件实验台'
    if (next) accept(next)
    if (dialog.open) {
      trigger.focus({ preventScroll: true })
      dialog.scrollTop = 0
    }
  }
  function close() {
    exit()
  }
  function cancel(e) {
    e.preventDefault()
    if (source || gesture) {
      clearDrag()
      source = null
      paint()
    } else exit()
  }
  function keydown(e) {
    if (e.key === 'Escape') cancel(e)
  }
  dialog.addEventListener('keydown', keydown)
  dialog.addEventListener('cancel', cancel)
  dialog.addEventListener('close', close, { once: true })
  const compare = layoutCompare(get('.layoutCompare'), site, original, leaky, pause, change, restore)
  function restore(entries) {
    const labels = {
      beam: '梁',
      pier: '墩',
      raised: '垫高',
      tick: '走一秒',
      rise: '涨水 500 L',
      fall: '退水 500 L',
    }
    for (const entry of entries) {
      const { action, run } = entry
      if (!action) {
        entry.run = start
        entry.label = '起点'
      } else if (action.includes('>'))
        entry.label = action
          .split('>')
          .map((key) => names[key])
          .join(' → ')
      else
        entry.label = (action in run.parts ? (run.parts[action] ? '安装' : '移除') : '') + labels[action]
    }
    history.splice(0, history.length, ...entries)
    seek(history.length - 1)
  }
  function paint(note = '') {
    const { parts: current, water } = run()
    const { actual, reference, seconds } = water
    const t = layoutReading(site, run())
    get('.layoutHead span').textContent = '余 ' + t.wood + ' 木 / ' + t.stone + ' 石'
    for (const button of zones) {
      const zone = button.dataset.zone
      const count = zone === 'pile' ? t.wood : current[zone]
      button.setAttribute('aria-label', names[zone])
      button.setAttribute('aria-description', count + ' 块木板')
      button.setAttribute('aria-pressed', zone === source)
      button.innerHTML =
        '<span>' + names[zone] + ' · ' + count + ' 块</span>' + sketch(zone, current, t, water)
      button.querySelector('svg').setAttribute('aria-hidden', 'true')
    }
    for (const button of parts) button.setAttribute('aria-pressed', current[button.dataset.part])
    get('[data-time]').textContent = seconds + ' 秒 · ' + (leaky ? '板缝渗漏' : '密合')
    get('.layoutReadout').textContent =
      t.flow +
      (t.outward ? ' · ' + Math.abs(t.outward) + ' L/s' : '') +
      '\n内 ' +
      actual.inner +
      ' L / 外 ' +
      actual.outer +
      ' L' +
      '\n承重 ' +
      t.load +
      ' kg · 净宽 ' +
      t.channel +
      ' m · 净高 ' +
      t.clearance +
      ' m'
    get('.layoutReadout').title =
      '水流为下一秒的预计流量。外河累计变化 ' +
      water.exchange +
      ' L，当前总水量 ' +
      (actual.inner + actual.outer) +
      ' L。'
    get('.layoutBaseline').textContent =
      '虚线 · 不挪板时内侧 ' +
      reference.inner +
      ' L，' +
      (t.delta === 0
        ? '两组相同。'
        : '本次' + (t.delta > 0 ? '多 ' : '少 ') + Math.abs(t.delta) + ' L。')
    get('.layoutMessage').textContent =
      note ||
      (source
        ? '从' + names[source] + '取一块，点放置位置。再点原处取消。'
        : '先点来源，再点去处。也可以拖动。')
    get('[data-undo]').disabled = cursor === 0
    get('[data-redo]').disabled = cursor === history.length - 1
    scrub.max = history.length - 1
    scrub.value = cursor
    scrub.disabled = history.length === 1
    get('.layoutTrace').innerHTML = trace(history, cursor)
    const marker = '内侧水量 · ' + history[cursor].label + ' · ' + cursor + ' / ' + (history.length - 1)
    get('.layoutScrub span').textContent = marker
    scrub.setAttribute('aria-valuetext', marker)
    get('[data-use]').disabled = Object.keys(original).every((k) => original[k] === current[k])
    get('[data-reset]').disabled = run() === start
    compare(history[cursor].log)
  }
  function change(action, label) {
    if (action !== 'tick') source = null
    try {
      const next = action === 'reset' ? start : stepLayout(site, run(), action)
      history.splice(cursor + 1)
      const log = appendLayoutAction(history[cursor].log, action)
      history.push({ run: next, label, reset: action === 'reset', log })
      if (history.length > 61) history.shift()
      cursor = history.length - 1
      paint()
    } catch (e) {
      pause()
      paint(e.message)
    }
  }
  function move(from, to) {
    change(from + '>' + to, names[from] + ' → ' + names[to])
  }
  function choose(zone) {
    if (source && source !== zone) {
      const from = source
      return move(from, zone)
    }
    if (!source && !available(zone)) return paint('这里没有木板。')
    source = source ? null : zone
    paint()
  }
  const ghost = document.createElement('div')
  ghost.className = 'plankGhost'
  ghost.hidden = true
  panel.append(ghost)
  function clearDrag() {
    ghost.hidden = true
    gesture = null
    for (const b of zones) b.classList.remove('hoverDrop')
  }
  const hit = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-zone]')
  for (const b of zones) {
    const zone = b.dataset.zone
    b.onclick = (e) => {
      if (e.detail === 0) choose(zone)
    }
    b.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return
      gesture = { x: e.clientX, y: e.clientY, id: e.pointerId }
      b.setPointerCapture(e.pointerId)
    }
    b.onpointermove = (e) => {
      if (gesture?.id !== e.pointerId) return
      if (!gesture.moved && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 7) return
      gesture.moved = true
      if (!available(zone)) return
      ghost.hidden = false
      ghost.style.left = e.clientX + 'px'
      ghost.style.top = e.clientY + 'px'
      const target = hit(e)
      for (const button of zones) button.classList.toggle('hoverDrop', button === target && button !== b)
    }
    b.onpointerup = (e) => {
      if (gesture?.id !== e.pointerId) return
      const drag = gesture.moved
      const target = hit(e)?.dataset.zone
      clearDrag()
      if (!drag && target === zone) return choose(zone)
      if (target && target !== zone) move(zone, target)
    }
    b.onpointercancel = b.onlostpointercapture = clearDrag
  }
  for (const b of parts) {
    const key = b.dataset.part
    b.onclick = () => change(key, (run().parts[key] ? '移除' : '安装') + b.textContent.split(' · ')[0])
  }
  function seek(index) {
    pause()
    source = null
    clearDrag()
    cursor = index
    paint()
  }
  for (const b of panel.querySelectorAll('[data-water]')) {
    b.onclick = () => {
      if (b.dataset.water === 'tick') pause()
      change(b.dataset.water, b.textContent)
    }
  }
  play.onclick = () => {
    if (timer !== null) return pause()
    play.textContent = '暂停计时'
    play.setAttribute('aria-pressed', 'true')
    timer = setInterval(() => change('tick', '走一秒'), 1000)
  }
  scrub.onpointerdown = pause
  scrub.oninput = () => seek(scrub.valueAsNumber)
  get('[data-undo]').onclick = () => seek(cursor - 1)
  get('[data-redo]').onclick = () => seek(cursor + 1)
  get('[data-reset]').onclick = () => {
    pause()
    change('reset', '回到起点')
  }
  get('[data-exit]').onclick = close
  get('[data-use]').onclick = () => exit(run().parts)
  paint()
  zones[0].focus({ preventScroll: true })
}
