import { sweepPier } from './pier-trial.js'
import { crossing, stationTitle } from './river.js'
import { commissionPier } from './blueprints.js'
import { gateState } from './gate.js'

function profile(sample, row) {
  const { width, parts } = sample
  const { left, right, result, side } = row
  const unit = 280 / width
  const x = 40 + left * unit
  const deck = parts.raised ? 49 : 73
  const lane = side === '左' ? 40 : x + unit / 2
  const w = result.channel * unit
  const color = result.boat ? '#157754' : '#ac532a'
  const plank = Array.from(
    { length: width },
    (_, i) =>
      '<rect x="' +
      (40 + i * unit) +
      '" y="' +
      (deck - 10) +
      '" width="' +
      (unit - 1) +
      '" height="10" fill="#ba712e"/>',
  ).join('')
  return `<svg viewBox="0 0 360 148" role="img" aria-label="从左岸到右岸的试验桥剖面">
 <rect x="0" y="109" width="360" height="39" fill="#b4e0de"/>
 <path fill="#89968a" d="M0 ${deck - 10}H40V148H0ZM320 ${deck - 10}H360V148H320Z"/>
 <rect x="${x - unit / 2}" y="${deck}" width="${unit}" height="${148 - deck}" fill="#697b73"/>
 ${parts.beam ? '<rect x="40" y="' + deck + '" width="280" height="7" fill="#7b431c"/>' : ''}
 ${plank}
 <g font-size="13" text-anchor="middle" fill="#28483e">
 <text x="${(40 + x) / 2}" y="22">左 ${left} m</text>
 <text x="${(320 + x) / 2}" y="22">右 ${right} m</text>
 <path d="M${x} 12v${deck - 25}" stroke="#354838" stroke-dasharray="3 2"/>
 <path d="M${lane + 2} 113v8m0-4h${w - 4}m0-4v8" stroke="${color}" stroke-width="2"/>
 <text x="${lane + w / 2}" y="138" fill="${color}">航道 ${result.channel} m</text></g></svg>`
}
export function pierLab(root, site, scene, enter, active, { world, build, preset, limits }) {
  const { width } = crossing(site.station)
  root.innerHTML = `<summary>移动桥墩 · 试承重与通船</summary>
 <div class="pierBody">
 <div class="pierIntro">独立样桥用库存铺满 ${width} 米桥面。移动同一座石墩，观察较宽桥洞与最长跨度。不替换试搭，不扣库存。</div>
 <div class="pierProfile"></div>
 <label>墩位 <input type="range" aria-label="距左岸米数" min="1" max="${width - 1}" value="${Math.floor(width / 2)}"><output></output></label>
 <div class="pierControls"><label>总重 <input type="number" aria-label="样桥试载总重" min="80" max="2000" value="600">kg</label><label><input type="checkbox">样桥加梁</label><label><input type="checkbox" checked>样桥垫高</label></div>
 <div class="pierRead" role="status"></div>
 <div class="pierOptions"></div>
 <div class="drawingButtons pierActions"><button>恢复中墩</button><button class="primary">三维移墩</button><button>样桥试车</button><button>样桥试航</button></div>
 <button class="pierEstimate">核算样桥施工</button>
 <div class="pierBudget" hidden><div role="status"></div><button class="primary">确认按此墩位建桥</button></div>
 </div>`
  const [position, weight, beam, raised] = root.querySelectorAll('input')
  const [reset, view, truck, boat] = root.querySelectorAll('button')
  const get = (selector) => root.querySelector(selector)
  const info = get('.pierRead'),
    options = get('.pierOptions'),
    diagram = get('.pierProfile')
  const estimate = get('.pierEstimate'),
    budget = get('.pierBudget'),
    message = get('.pierBudget div'),
    confirm = get('.pierBudget button')
  function setPreset(next, constraints) {
    preset = next
    limits = constraints
    position.value = preset.pierAt
    weight.value = preset.kg
    beam.checked = preset.beam
    raised.checked = preset.raised
    limits = { ...limits, minimum: Math.max(preset.kg, limits?.minimum ?? 0) }
    get('.pierIntro').textContent = '可移动桥墩、改变试车总重。施工仍需满足选定目标。'
    root.open = true
  }
  if (preset) setPreset(preset, limits)
  const request = () => ({
    pierAt: position.valueAsNumber,
    kg: weight.valueAsNumber,
    beam: beam.checked,
    raised: raised.checked,
  })
  let row, reviewed
  function evaluate(final) {
    const input = request()
    const token = JSON.stringify(input)
    budget.hidden = false
    confirm.hidden = true
    try {
      const info = commissionPier(world, input, limits)
      if (info.reason) throw new Error(info.reason)
      if (final && reviewed === token) {
        reviewed = null
        build(info)
        return
      }
      reviewed = token
      const r = info.recipe
      const heading = stationTitle(site.station) + ' · 桥墩距左岸 ' + input.pierAt + ' 米'
      const passage = r.boat
        ? gateState(world).closed
          ? '桥洞可通船，上游仍需开闸。'
          : '桥洞可通船。'
        : '桥洞不通船。'
      message.className = 'drawingBudget'
      message.textContent =
        heading +
        '。承重 ' +
        r.load +
        ' kg，试载 ' +
        input.kg +
        ' kg 通过。' +
        passage +
        '施工 ' +
        info.steps.length +
        ' 步，使用 ' +
        r.wood +
        ' 旧木 / ' +
        r.stone +
        ' 石，不砍树。'
      confirm.hidden = false
    } catch (e) {
      reviewed = null
      message.className = 'drawingWarning'
      message.textContent = e.message
    }
    budget.scrollIntoView({ block: 'nearest' })
  }
  estimate.onclick = () => evaluate(false)
  confirm.onclick = () => evaluate(true)
  function refresh() {
    reviewed = null
    budget.hidden = true
    const at = position.valueAsNumber
    get('output').textContent = '距左岸 ' + at + ' 米'
    const live = active()
    view.hidden = live || !scene
    truck.hidden = boat.hidden = !live
    options.replaceChildren()
    let sample
    try {
      sample = sweepPier(site, { kg: weight.valueAsNumber, beam: beam.checked, raised: raised.checked })
    } catch (error) {
      row = null
      diagram.replaceChildren()
      info.className = 'pierRead drawingWarning'
      const wood = width + (beam.checked ? 2 : 0),
        stone = 8 + (raised.checked ? 2 : 0)
      info.textContent =
        '样桥需 ' +
        wood +
        ' 木 / ' +
        stone +
        ' 石，库存 ' +
        site.wood +
        ' 木 / ' +
        site.stone +
        ' 石。' +
        error.message
      view.disabled = truck.disabled = boat.disabled = estimate.disabled = true
      if (live)
        scene.stage(
          { deck: 0, beam: false, pier: false, raised: false },
          { width, walk: false, clearance: 1 },
        )
      return
    }
    row = sample.positions[at - 1]
    const t = row.result
    const base = sample.positions[sample.center - 1].result
    diagram.innerHTML = profile(sample, row)
    if (live) scene.stage(sample.parts, t)
    view.disabled = estimate.disabled = false
    truck.disabled = !row.truck.ok
    boat.disabled = !t.boat
    info.className = 'pierRead ' + (row.both ? 'drawingBudget' : 'drawingWarning')
    info.textContent =
      (preset
        ? '最低承重 ' +
          limits.minimum +
          ' kg' +
          (limits.boat ? ' · 通船' : '') +
          (limits.noBeam ? ' · 不加梁' : '') +
          '\n'
        : '') +
      '样桥用料 ' +
      (site.wood - t.wood) +
      ' 木 / ' +
      (site.stone - t.stone) +
      ' 石\n' +
      '中墩 ' +
      base.load +
      ' → 当前 ' +
      t.load +
      ' kg · 最长跨 ' +
      t.span +
      ' 米\n' +
      row.truck.message +
      '\n' +
      row.side +
      '孔宽 ' +
      t.channel +
      ' 米 · 净空 ' +
      t.clearance +
      ' 米 · ' +
      (t.boat ? '可通船' : t.clearance < 1.5 ? '净空不足' : '航道不足')
    const description = document.createElement('div')
    description.textContent =
      '兼顾试载与通船 · ' + sample.options.length + ' / ' + sample.positions.length + ' 个墩位'
    options.append(description)
    const list = document.createElement('div')
    list.className = 'pierJoints'
    for (const item of sample.positions) {
      const b = document.createElement('button')
      b.textContent = item.left
      b.title = item.result.load + ' kg · 航道 ' + item.result.channel + ' 米'
      b.setAttribute(
        'aria-label',
        '距左岸 ' + item.left + ' 米，' + (item.both ? '车船均可通过' : '未满足两项要求'),
      )
      b.setAttribute('aria-pressed', String(item.left === at))
      if (item.both) b.className = 'primary'
      b.onclick = () => {
        position.value = item.left
        refresh()
        get('.pierJoints').children[item.left - 1].focus({ preventScroll: true })
      }
      list.append(b)
    }
    options.append(list)
  }
  for (const input of [position, weight, beam, raised]) input.oninput = refresh
  reset.onclick = () => {
    position.value = Math.floor(width / 2)
    refresh()
  }
  view.onclick = enter
  truck.onclick = () => {
    if (row?.truck.ok) scene.probe('load', weight.valueAsNumber)
  }
  boat.onclick = () => {
    if (row?.result.boat) scene.probe('boat')
  }
  refresh()
  return {
    refresh,
    loadSample({ recipe, kg, limits }) {
      setPreset({ ...recipe.components, kg }, limits)
      refresh()
      root.scrollIntoView({ block: 'start' })
    },
  }
}
