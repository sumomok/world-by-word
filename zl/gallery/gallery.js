import { towns } from 'gallery/towns.js'
import { looks } from 'gallery/town-plan.js'
import { openStudio } from 'gallery/town-studio.js'
import { portrait } from 'gallery/town-portrait.js'

const $ = (id) => document.getElementById(id)
const catalogue = JSON.parse($('catalogue').textContent)
const styles = Object.keys(looks)
let town = towns[0],
  style = 'real',
  batch = 0,
  preview,
  canvas
const all = Object.values(catalogue)
$('total').textContent = all.length
$('activeCount').textContent = all.filter((o) => o.moving).length
$('message').hidden = true
function message(text) {
  $('message').textContent = text
  $('message').hidden = false
}
function el(tag, text, cls) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (cls) node.className = cls
  return node
}
function save(data, type, name) {
  const a = el('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

// A complete file can carry pre-rendered cards. The small build instead
// generates them using a single WebGL context and yields between cards.
function frame() {
  return new Promise((r) => requestAnimationFrame(r))
}
async function drawCards(jobs, token) {
  if (!jobs.length) return
  try {
    if (!preview) {
      canvas = el('canvas')
      canvas.id = 'thumbs'
      document.body.append(canvas)
      preview = portrait(canvas)
    }
    for (const { item, record, pic } of jobs) {
      if (token !== batch) return
      while (document.querySelector('#studio')) {
        await new Promise((r) => setTimeout(r, 250))
        if (token !== batch) return
      }
      preview.load(town.id, item, [style])
      await frame()
      if (token !== batch) return
      pic.src = record.image = canvas.toDataURL('image/jpeg', 0.9)
    }
  } catch {
    message('请在支持 WebGL 2 的浏览器中启用硬件加速，再重新打开图鉴。')
  } finally {
    if (token === batch && preview) {
      preview.dispose()
      canvas.remove()
      preview = canvas = undefined
    }
  }
}
function card(item, id, label) {
  const record = catalogue[item.id + '-' + id]
  const box = el('button', null, 'card')
  const frame = el('div', null, 'picture ' + id)
  const pic = el('img')
  pic.alt = ''
  if (record.image) pic.src = record.image
  frame.append(pic)
  if (record.moving) frame.append(el('span', '可动', 'motion'))
  const line = el('div', null, 'line')
  line.append(el('b', label), el('small', record.faces.toLocaleString('zh-CN') + ' 面'))
  box.append(frame, line)
  box.setAttribute('aria-label', label + '，' + looks[id] + (record.moving ? '，可动' : ''))
  return { box, pic, record, item }
}

function open(item) {
  openStudio({
    town,
    first: item,
    look: style,
    compare: $('trio').checked,
    updateAddress: () => {},
    download: save,
    place: (look, part, region, lighting) => enterBoard('place', region, look, part, lighting),
    use(look, part, region) {
      town = region
      style = look
      if (!catalogue[part.id + '-' + look].moving) $('moving').checked = false
      render()
      const tile = $(part.id)
      tile.scrollIntoView({ block: 'center' })
      tile.focus({ preventScroll: true })
    },
  })
  const locate = $('bring')
  locate.textContent = '定位'
  locate.title = '返回此场景并定位所选建筑'
}
function menu(id, items, selected, choose) {
  $(id).replaceChildren(
    ...items.map(([key, label]) => {
      const button = el('button', label)
      button.setAttribute('aria-pressed', String(key === selected))
      button.onclick = () => {
        choose(key)
        render()
      }
      return button
    }),
  )
}
function render() {
  const token = ++batch
  menu(
    'regions',
    towns.map((t) => [t.id, t.name]),
    town.id,
    (key) => (town = towns.find((t) => t.id === key)),
  )
  menu(
    'styles',
    styles.map((key) => [key, looks[key]]),
    style,
    (key) => (style = key),
  )
  $('title').textContent = town.name + ' · ' + looks[style]
  const jobs = []
  const cards = town.buildings
    .filter((b) => !$('moving').checked || catalogue[b.id + '-' + style].moving)
    .map((b) => {
      const data = card(b, style, b.name)
      data.box.id = b.id
      data.box.onclick = () => open(b)
      if (!data.record.image) jobs.push(data)
      return data.box
    })
  $('count').textContent = cards.length + ' 座'
  $('cards').replaceChildren(...cards)
  if (!jobs.length && preview) {
    preview.dispose()
    canvas.remove()
    preview = canvas = undefined
  }
  drawCards(jobs, token)
}
// Only one interface is visible at a time. Keep the live canvas and the
// workshop's draft in place instead of reloading a file: URL on navigation.
let board, bookmark
function showBoard(on) {
  $('townStyle').media = on ? 'all' : 'not all'
  $('galleryStyle').media = on ? 'not all' : 'all'
  $('townRoot').hidden = !on
  $('collection').hidden = on
  document.title = on ? '四境营造 · 离线沙盘' : '四境营造 · 三维建筑图鉴'
}
function returnToGallery(e) {
  e.preventDefault()
  if (!board) return
  const current = board.boardSelection()
  const changed = town !== current.town || style !== current.style
  town = current.town
  style = current.style
  showBoard(false)
  render()
  scrollTo(0, changed ? 0 : bookmark.scroll)
  const target = changed ? $('openTown') : bookmark.target
  target?.focus({ preventScroll: true })
}
async function enterBoard(mode, region = town, look = style, part, lighting) {
  bookmark = { scroll: scrollY, target: document.activeElement }
  ++batch
  if (preview) {
    preview.dispose()
    canvas.remove()
    preview = canvas = undefined
  }
  try {
    const root = $('townRoot')
    if (!root.childElementCount) {
      root.append($('boardMarkup').content)
      for (const back of root.querySelectorAll('a[href="#gallery"]')) back.onclick = returnToGallery
    }
    showBoard(true)
    board ??= await import('gallery/town.js')
    board.openBoard(region, look, mode, part, lighting)
    $('townRoot')
      .querySelector(mode === 'ai' ? '#goal' : '[data-tab][aria-pressed="true"]')
      ?.focus({ preventScroll: true })
  } catch (e) {
    showBoard(false)
    render()
    message('打开离线沙盘失败。' + e.message)
  }
}
$('openDesign').onclick = () => enterBoard('ai')
$('openTown').onclick = () => enterBoard('town')
window.lucide?.createIcons()
$('moving').onchange = render
render()
