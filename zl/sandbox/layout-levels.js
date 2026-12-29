import { layoutActions, layoutLevels } from './layout-run.js'

const level = (n) => (n / 2).toFixed(1)
const kinds = { lower: '↓ 降低', same: '＝ 持平', higher: '↑ 升高', blocked: '× 越界' }
function effect(row, key) {
  if (row.reason) return 'blocked'
  const delta = row.b[key] - row.a[key]
  return delta === 0 ? 'same' : delta < 0 ? 'lower' : 'higher'
}

export function levelPanel(panel, site, original, leaky, pause, curves) {
  const root = document.createElement('details')
  root.className = 'layoutLevels'
  root.hidden = true
  root.innerHTML = `
    <summary>换水位复验 · 49 种起点</summary>
    <div class="levelBody">
      <div>
        <div class="levelToolbar">
          <select aria-label="对照指标"><option value="peak">内水峰值</option><option value="inner">最终内水量</option></select>
          <label><input type="checkbox"/>板缝渗漏</label>
        </div>
        <p>行是内侧，列是外侧。起始水位单位为米。</p>
        <div class="levelGrid"></div>
      </div>
      <div>
        <b>方案 B 相对 A 的变化</b>
        <div class="levelCounts" role="status"></div>
        <div class="levelDetail" aria-live="polite"></div>
        <p>只在副本中调整起始水位和两组板缝。部件、搬板次序和外水输入各自沿用原记录。越界的起点不参与比较。</p>
      </div>
    </div>`
  panel.append(root)
  const get = (s) => root.querySelector(s)
  const grid = get('.levelGrid'),
    counts = get('.levelCounts'),
    detail = get('.levelDetail')
  const metric = get('select'),
    leak = get('input')
  let token = 0,
    left,
    tail,
    cases = [],
    chosen
  const location = (row) => '内 ' + level(row.inner) + ' m · 外 ' + level(row.outer) + ' m'
  function select(index) {
    chosen = index
    const row = cases[index]
    for (const b of grid.querySelectorAll('button')) {
      const active = Number(b.dataset.index) === index
      b.setAttribute('aria-pressed', active)
      b.tabIndex = active ? 0 : -1
    }
    detail.textContent =
      location(row) + (row.inner === original.inner && row.outer === original.outer ? ' · 原水位' : '')
    if (row.reason) {
      detail.append(document.createElement('br'), row.reason)
      return
    }
    const { a, b } = row
    const amount = (key) => a[key] + ' → ' + b[key] + ' L'
    const delta = b[metric.value] - a[metric.value]
    const diff = delta === 0 ? '持平' : (delta > 0 ? '升高 ' : '降低 ') + Math.abs(delta) + ' L'
    const values = document.createElement('div')
    values.textContent =
      metric.selectedOptions[0].textContent +
      ' · ' +
      diff +
      '\n峰值 ' +
      amount('peak') +
      '\n最终 ' +
      amount('inner')
    const graph = document.createElement('div')
    graph.className = 'layoutCurves'
    graph.innerHTML = curves(a, b)
    detail.append(values, graph, '按秒对照 · A 紫色虚线 / B 蓝色实线')
  }
  function render() {
    if (cases.length !== 49) return
    grid.replaceChildren()
    const axis = (text) => {
      const el = document.createElement('span')
      el.textContent = text
      grid.append(el)
    }
    axis('米')
    for (let i = 0; i <= 6; i++) axis(level(i))
    const totals = { lower: 0, same: 0, higher: 0, blocked: 0 }
    for (const [i, row] of cases.entries()) {
      if (!row.outer) axis(level(row.inner))
      const kind = effect(row, metric.value)
      totals[kind]++
      const button = document.createElement('button')
      button.className = kind
      button.textContent = kinds[kind][0]
      button.dataset.index = i
      button.title = location(row) + ' · ' + kinds[kind]
      button.setAttribute('aria-label', button.title)
      button.onclick = () => select(i)
      grid.append(button)
    }
    counts.replaceChildren()
    for (const [key, label] of Object.entries(kinds)) {
      const badge = document.createElement('span')
      badge.className = key
      badge.textContent = label + ' ' + totals[key]
      counts.append(badge)
    }
    select(chosen)
  }
  async function calculate() {
    pause()
    const version = ++token
    cases = []
    grid.replaceChildren()
    detail.textContent = ''
    counts.textContent = '正在复验…'
    let time = performance.now()
    try {
      for (const row of layoutLevels(site, original, leaky, left, layoutActions(tail), leak.checked)) {
        cases.push(row)
        if (performance.now() - time > 12) {
          counts.textContent = '复验 ' + cases.length + ' / 49'
          await new Promise((resolve) => setTimeout(resolve, 0))
          if (version !== token || !root.isConnected) return
          time = performance.now()
        }
      }
      render()
    } catch (e) {
      counts.textContent = e.message
    }
  }
  root.ontoggle = async () => {
    if (!root.open || root.hidden) {
      token++
      return
    }
    await calculate()
    if (root.open && root.isConnected) root.scrollIntoView({ block: 'nearest' })
  }
  grid.onkeydown = (event) => {
    const offsets = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 }
    if (!Object.hasOwn(offsets, event.key)) return
    event.preventDefault()
    if (
      (chosen % 7 === 0 && event.key === 'ArrowLeft') ||
      (chosen % 7 === 6 && event.key === 'ArrowRight')
    )
      return
    const index = chosen + offsets[event.key]
    if (!cases[index]) return
    select(index)
    grid.querySelector('[aria-pressed=true]').focus()
  }
  metric.onchange = render
  leak.onchange = calculate
  return {
    clear() {
      token++
      cases = []
      grid.replaceChildren()
      counts.replaceChildren()
      detail.replaceChildren()
      left = tail = null
      root.open = false
      root.hidden = true
    },
    offer(a, log) {
      if (!root.hidden) return
      chosen = original.inner * 7 + original.outer
      leak.checked = leaky
      metric.value = 'peak'
      left = a
      tail = log
      root.hidden = false
    },
  }
}
