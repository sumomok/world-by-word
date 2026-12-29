import { compareSites } from './site-options.js'
import { stationTitle } from './river.js'
import { title } from './engine.js'

export function pickSite(modal, world, locked, filters, choose) {
  modal('比较桥址', '')
  const root = document.createElement('section')
  root.className = 'sitePicker drawings'
  document.getElementById('content').append(root)
  root.innerHTML = `
    <div class="drawingButtons"><button>常规图纸</button><button>部件试搭</button></div>
    <div class="siteFilters"><label><input type="checkbox" name="cart">通车</label><label><input type="checkbox" name="boat">通船</label><label><input type="checkbox" name="protect">只用旧木</label></div>
    <div class="siteSummary" role="status"></div>
    <div class="siteRows"></div>`
  const tabs = root.querySelectorAll('button')
  const inputs = root.querySelectorAll('input')
  const list = root.querySelector('.siteRows')
  tabs.forEach(
    (tab, i) =>
      (tab.onclick = () => {
        filters.bench = !!i
        render()
      }),
  )
  for (const input of inputs)
    input.onchange = () => {
      filters[input.name] = input.checked
      render()
    }
  function render() {
    const { bench } = filters
    const protect = !!(locked || filters.protect || bench)
    tabs.forEach((tab, i) => {
      tab.classList.toggle('primary', !!i === bench)
      tab.setAttribute('aria-pressed', !!i === bench)
    })
    for (const input of inputs) {
      input.checked = input.name === 'protect' ? protect : filters[input.name]
      input.disabled = input.name === 'protect' && (locked || bench)
    }
    const { closed, rows } = compareSites(world, { ...filters, protect })
    const count = rows.filter((r) => !r.reason).length
    root.querySelector('.siteSummary').textContent =
      '现有 ' +
      world.salvage +
      ' 旧木 · ' +
      world.stone +
      ' 石' +
      (protect ? '' : ' · ' + world.forest + ' 林木') +
      '。' +
      (bench ? '实验台只用旧木。' : locked ? '护林锁已开启。' : '') +
      (count
        ? count + ' 处可搭建，按绕行距离排序。点选后回到河面预览。'
        : '暂无合适桥址，试试调整条件或切换方案。') +
      (closed ? ' 上游水门关闭，试航前还需开闸。' : '')
    list.replaceChildren()
    for (const row of rows) {
      const { station, width, detour, recipe, cut, reason } = row
      const button = document.createElement('button')
      button.disabled = !!reason
      button.innerHTML = '<span><b></b><small></small></span><span><b></b><small></small></span>'
      const [name, travel, cost, detail] = button.querySelectorAll('b,small')
      name.textContent = stationTitle(station) + (station === world.station ? ' · 当前' : '')
      travel.textContent = width + ' 米宽 · ' + (detour ? '绕行 ' + detour + ' 米' : '直达')
      cost.textContent = recipe.wood + ' 木 · ' + recipe.stone + ' 石'
      detail.textContent =
        reason ||
        (bench
          ? [
              recipe.components.beam && '加梁',
              recipe.components.pierAt
                ? '墩位 ' + recipe.components.pierAt + ' 米'
                : recipe.components.pier && '加墩',
              recipe.components.raised && '垫高',
            ]
              .filter(Boolean)
              .join(' + ') || '平铺桥面'
          : title('bridge', recipe) + (cut ? ' · 伐 ' + cut + ' 木' : ' · 免伐'))
      button.onclick = () => {
        root.closest('dialog').close()
        choose(row)
      }
      list.append(button)
    }
  }
  render()
}
