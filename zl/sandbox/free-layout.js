import { trial, movePlank } from './workbench.js'

const names = { boards: '石槽', deck: '两岸', pile: '木料堆' }
const repeat = (count, render) => Array.from({ length: count }, (_, i) => render(i)).join('')
const plank = (x, y, w, h, filled) =>
  filled
    ? `<rect x="${x}" y="${y + 3}" width="${w}" height="${h}" rx="2" fill="#773e22"/>
   <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#df9851" stroke="#a15a2c"/>
   <path d="M${x + 2} ${y + 2}h${w - 4} M${x + 5} ${y + h - 3}h${w * 0.4}" stroke="#ffcf86" stroke-linecap="round"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" stroke="#627f6a" stroke-dasharray="3 3" fill="#fff6"/>`

function sketch(zone, p, t) {
  if (zone === 'pile')
    return `<svg viewBox="0 0 144 106">
    <ellipse cx="72" cy="93" rx="65" ry="6" fill="#c4d4b8"/>
    <path d="M6 42V94H138V42 M23 95V99 M121 95V99" stroke="#7e8970" fill="none" stroke-width="5" stroke-linecap="round"/>
    <g opacity=".42">${repeat(3, (i) => plank(10, 72 - 11 * i, 124, 8, false))}</g>
    ${repeat(Math.max(4, t.wood), (i) => plank(9 + 32 * (i % 4), 83 - 11 * Math.floor(i / 4), 30, 8, i < t.wood))}
    </svg>`
  if (zone === 'boards') {
    const water = (
      x,
      h,
    ) => `<rect x="${x}" y="${89 - h * 12}" width="72" height="${h * 12}" fill="#69bdc4"/>
    <path d="M${x + 4} ${89 - h * 12} h63" stroke="#34878e" stroke-width="2" stroke-dasharray="24 4 8 5"/>`
    return `<svg viewBox="0 0 160 106">
      ${water(4, p.inner)}${water(84, p.outer)}
      <path d="M4 30V92H156V30" fill="none" stroke="#738775" stroke-width="7"/>
      ${p.boards ? '<rect x="59" y="83" width="42" height="10" fill="#526b5b"/>' : ''}
      ${repeat(6, (i) => plank(64, 75 - i * 12, 32, 9, i < p.boards))}
      ${t.flow === '静水' ? '' : `<path d="M-15 0H15L8 -5M15 0L8 5" transform="translate(80 8) scale(${p.inner > p.outer ? 1 : -1} 1)" fill="none" stroke="#166675" stroke-width="3"/>`}
    </svg>`
  }
  const y = p.raised ? 34 : 54
  const left = 180 - t.width * 14
  return `<svg viewBox="0 0 360 112">
    <rect x="0" y="78" width="360" height="34" fill="#69bdc4"/>
    <path d="M0 78h360 M0 89h360 M0 103h360" stroke="#d2f6ed" stroke-width="2" stroke-dasharray="25 10 8 12"/>
    ${[0, 360 - left].map((x) => `<rect x="${x}" y="${y + 5}" width="${left}" height="80" fill="#728375"/><rect x="${x}" y="${y}" width="${left}" height="9" rx="2" fill="#a3bb76"/>`).join('')}
    ${p.pier ? `<path d="M${left + 28 * Math.floor(t.width / 2)} ${y}V108" stroke="#56685c" stroke-width="28" stroke-dasharray="13 1"/>` : ''}
    ${p.beam ? `<rect x="${left - 4}" y="${y}" width="${t.width * 28 + 8}" height="8" fill="#82401f"/>` : ''}
    ${repeat(t.width, (i) => plank(left + 28 * i, y - 14, 26, 12, i < p.deck))}
  </svg>`
}

export function freeLayout(bench, site, original, accept, trigger) {
  const dialog = bench.closest('dialog')
  const title = document.getElementById('dialogTitle')
  const panel = document.createElement('section')
  panel.className = 'layoutBoard drawings'
  panel.innerHTML = `
    <div class="layoutHead"><b>移动一块木板</b><span></span></div>
    <div class="layoutZones"><button data-zone="boards"></button><button data-zone="pile"></button><button data-zone="deck"></button></div>
    <div class="layoutMessage" role="status"></div>
    <div class="drawingButtons layoutParts"><button data-part="beam">梁 · 2 木</button><button data-part="pier">墩 · 4 石</button><button data-part="raised">垫高 · 2 石</button></div>
    <div class="layoutReadout" aria-live="polite"></div>
    <div class="drawingButtons"><button data-undo>撤回</button><button data-redo>重做</button><button data-reset>回到起点</button></div>
    <div class="layoutHint">试摆不影响河谷。带回后试验渠从零秒开始。</div>
    <div class="drawingButtons"><button data-exit>放弃试摆</button><button class="primary" data-use>带回实验台</button></div>`
  const get = (s) => panel.querySelector(s)
  const zones = [...panel.querySelectorAll('[data-zone]')]
  const parts = [...panel.querySelectorAll('[data-part]')]
  const undo = [],
    redo = []
  let current = { ...original },
    source = null,
    gesture = null
  bench.hidden = true
  bench.after(panel)
  title.textContent = '自由摆放'
  dialog.scrollTop = 0
  function exit(next) {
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
  function paint(note = '') {
    const t = trial(site, current)
    get('.layoutHead span').textContent = '余 ' + t.wood + ' 木 / ' + t.stone + ' 石'
    for (const button of zones) {
      const zone = button.dataset.zone
      const count = zone === 'pile' ? t.wood : current[zone]
      button.setAttribute('aria-label', names[zone])
      button.setAttribute('aria-description', count + ' 块木板')
      button.setAttribute('aria-pressed', zone === source)
      button.innerHTML = '<span>' + names[zone] + ' · ' + count + ' 块</span>' + sketch(zone, current, t)
      button.querySelector('svg').setAttribute('aria-hidden', 'true')
    }
    for (const button of parts) button.setAttribute('aria-pressed', current[button.dataset.part])
    get('.layoutReadout').textContent =
      t.flow +
      ' · 内 ' +
      current.inner / 2 +
      ' m / 外 ' +
      current.outer / 2 +
      ' m\n' +
      '承重 ' +
      t.load +
      ' kg · 净宽 ' +
      t.channel +
      ' m · 净高 ' +
      t.clearance +
      ' m'
    get('.layoutMessage').textContent =
      note ||
      (source
        ? '从' + names[source] + '取一块，点放置位置。再点原处取消。'
        : '先点来源，再点去处。也可以拖动。')
    get('[data-undo]').disabled = !undo.length
    get('[data-redo]').disabled = !redo.length
    const same = Object.keys(original).every((k) => original[k] === current[k])
    get('[data-reset]').disabled = get('[data-use]').disabled = same
  }
  function change(make) {
    source = null
    try {
      const next = make()
      trial(site, next)
      undo.push(current)
      if (undo.length > 60) undo.shift()
      redo.length = 0
      current = next
      paint()
    } catch (e) {
      paint(e.message)
    }
  }
  function choose(zone) {
    if (source && source !== zone) {
      const from = source
      return change(() => movePlank(site, current, from, zone))
    }
    if (!source && !(zone === 'pile' ? trial(site, current).wood : current[zone]))
      return paint('这里没有木板。')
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
      if (!(zone === 'pile' ? trial(site, current).wood : current[zone])) return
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
      if (target && target !== zone) change(() => movePlank(site, current, zone, target))
    }
    b.onpointercancel = b.onlostpointercapture = clearDrag
  }
  for (const b of parts) {
    const key = b.dataset.part
    b.onclick = () => change(() => ({ ...current, [key]: !current[key] }))
  }
  function rewind(from, to) {
    source = null
    to.push(current)
    current = from.pop()
    paint()
  }
  get('[data-undo]').onclick = () => rewind(undo, redo)
  get('[data-redo]').onclick = () => rewind(redo, undo)
  get('[data-reset]').onclick = () => change(() => ({ ...original }))
  get('[data-exit]').onclick = close
  get('[data-use]').onclick = () => exit(current)
  paint()
  zones[0].focus({ preventScroll: true })
}
