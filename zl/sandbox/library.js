import { readDrawing, draw, describe, estimate } from './blueprints.js'
import { fitDrawing } from './drawing-fit.js'
import { stationTitle } from './river.js'
import { title } from './engine.js'

const key = 'wbw-drawings-v1'
const $ = (id) => document.getElementById(id)
const el = (parent, tag, text, cls = '') => {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  parent.append(node)
  return node
}
const button = (p, label, cb, primary = false) => {
  const b = el(p, 'button', label, primary ? 'primary' : '')
  b.onclick = cb
  return b
}
function read() {
  const list = JSON.parse(localStorage.getItem(key) || '[]')
  if (!Array.isArray(list)) throw new Error('图纸库格式异常')
  return list.map(readDrawing)
}
function figure(parent, d) {
  const { width, recipe, type } = describe(d)
  const card = el(parent, 'div', '', 'drawing')
  // All SVG coordinates are bounded design parameters. Display names are separate text nodes.
  const h = d.boat ? 8 : 40
  const elevation = recipe.components?.raised ? 34 : 57
  const at = recipe.components?.pierAt ?? Math.floor(width / 2)
  const pierX = 14 + (131 * at) / width
  const shape = recipe.components
    ? '<path d="M9 ' +
      elevation +
      'H151v9H9ZM14 ' +
      elevation +
      'V81M145 ' +
      elevation +
      'V81' +
      (recipe.components.pier
        ? 'M' + (pierX - 6) + ' ' + elevation + 'V81H' + (pierX + 6) + 'V' + elevation
        : '') +
      '"/>' +
      (recipe.components.beam ? '<path d="M14 ' + (elevation + 14) + 'H145" stroke-width="4"/>' : '')
    : d.kind === 'gate'
      ? '<path d="M27 80V22H133V80M18 20H142M38 37H122V77H38ZM38 47H122M38 57H122M38 67H122M80 22V37"/>'
      : '<path d="M8 71Q80 ' +
        h +
        ' 152 71M8 59Q80 ' +
        (h - 12) +
        ' 152 59M8 57V80M152 57V80M80 ' +
        ((71 + h) / 2 - 14) +
        'v14" stroke-width="' +
        (d.cart ? 4 : 2) +
        '"/>'
  const img = el(card, 'div', '', 'schematic')
  img.innerHTML =
    '<svg viewBox="0 0 160 100" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2">' +
    shape +
    '<path stroke-dasharray="4 3" d="M6 88H154M6 83H154"/></svg>'
  const info = el(card, 'div', '')
  el(info, 'b', type + ' · ' + width + ' 米')
  el(info, 'div', recipe.wood + ' 木 / ' + recipe.stone + ' 石')
  if (recipe.components)
    el(info, 'div', '航道 ' + recipe.channel + ' 米 · ' + (recipe.components.beam ? '加梁' : '无横梁'))
  if (recipe.components?.pierAt !== undefined) el(info, 'div', '桥墩距左岸 ' + at + ' 米')
  if (d.kind === 'bridge') el(info, 'div', recipe.load + ' kg · 净空 ' + recipe.clearance + ' 米')
}
export function openLibrary({ modal, world, protect, run, adapt }) {
  let list
  try {
    list = read()
  } catch {
    return modal('图纸库暂不可用', '请检查浏览器本地存储。原有记录未被覆盖。')
  }
  modal('我的图纸', '')
  const root = $('content')
  function page(label) {
    $('dialogTitle').textContent = label
    root.replaceChildren()
    const p = el(root, 'section', '', 'drawings')
    const msg = el(p, 'div', '', 'drawingError')
    msg.role = 'alert'
    return p
  }
  function write(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      list = next
      shelf()
    } catch {
      root.querySelector('.drawingError').textContent = '保存失败，请检查浏览器可用空间。'
    }
  }
  function nameSheet(kind, index) {
    const p = page(index === undefined ? '保存工程图纸' : '重命名图纸')
    const original = index === undefined ? draw(world, kind, title(kind, world[kind].plan)) : list[index]
    figure(p, original)
    const input = el(p, 'input', '')
    input.placeholder = '图纸名称'
    input.setAttribute('aria-label', '图纸名称')
    input.maxLength = 32
    input.value = original.name
    const save = () => {
      const next = list.slice()
      try {
        const item = readDrawing({ ...original, name: input.value })
        if (next.some((d, i) => d.name === item.name && i !== index))
          throw new Error('名称已使用，请换一个名称')
        if (index === undefined) next.unshift(item)
        else next[index] = item
        write(next)
      } catch (e) {
        p.querySelector('.drawingError').textContent = e.message
      }
    }
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) save()
    }
    const row = el(p, 'div', '', 'drawingButtons')
    button(row, '返回', shelf)
    button(row, '保存', save, true)
    input.select()
  }
  function view(i) {
    const item = list[i]
    const p = page(item.name)
    figure(p, item)
    const info = estimate(world, item, protect)
    el(p, 'div', '原址 · ' + info.original.origin, 'note')
    const s = world[item.kind]
    const place = item.kind === 'gate' ? '上游闸址' : stationTitle(world.station)
    el(p, 'b', '当前工地 · ' + place + ' · ' + s.width + ' 米')
    const change =
      info.extra === 0
        ? '与原图相同'
        : '比原图' + (info.extra > 0 ? '多' : '少') + Math.abs(info.extra) + ' 木'
    el(p, 'div', '新用量 ' + info.recipe.wood + ' 木 / ' + info.recipe.stone + ' 石，' + change)
    if (info.recipe.components?.pierAt !== undefined) {
      el(
        p,
        'div',
        '新墩位距左岸 ' +
          info.recipe.components.pierAt +
          ' 米 · 承重 ' +
          info.recipe.load +
          ' kg · 航道 ' +
          info.recipe.channel +
          ' 米',
        'drawingBudget',
      )
    }
    if (info.reason) el(p, 'div', info.reason, 'drawingWarning')
    else {
      const w = info.world
      el(
        p,
        'div',
        '本次预演 ' +
          info.steps.length +
          ' 步，消耗旧木 ' +
          Math.max(0, world.salvage - w.salvage) +
          '，采伐 ' +
          info.cut +
          '，消耗石料 ' +
          (world.stone - w.stone) +
          '。' +
          (info.recipe.protect ? '已启用护林。' : ''),
        'drawingBudget',
      )
      button(
        p,
        '按图复建',
        () => {
          document.querySelector('dialog').close()
          run(item, info)
        },
        true,
      )
    }
    if (item.kind === 'bridge') button(p, '按用途改搭', () => adaptPage(i))
    const row = el(p, 'div', '', 'drawingButtons')
    button(row, '返回', shelf)
    button(row, '重命名', () => nameSheet(item.kind, i))
    button(row, '删除', () => {
      const card = page('删除图纸？')
      el(card, 'p', '将删除「' + item.name + '」。河谷中的建筑不会改变。')
      const bar = el(card, 'div', '', 'drawingButtons')
      button(bar, '取消', () => view(i))
      button(bar, '确认删除', () => write(list.filter((_, n) => n !== i)), true)
    })
  }
  function adaptPage(i) {
    const item = list[i]
    const p = page('按用途改搭')
    p.classList.add('drawingFit')
    const original = describe(item).recipe
    const minimum = item.cart ? 1200 : 80
    el(
      p,
      'div',
      '原图「' +
        item.name +
        '」 · ' +
        original.load +
        ' kg · ' +
        original.wood +
        ' 木 / ' +
        original.stone +
        ' 石',
    )
    el(
      p,
      'div',
      '保留' +
        (item.cart ? '货车' : '行人') +
        (item.boat ? '和船只' : '') +
        '通行，承重可另设。仅用库存 ' +
        world.salvage +
        ' 旧木 / ' +
        world.stone +
        ' 石，不改原图。',
      'note',
    )
    const controls = el(p, 'div', '', 'fitFilters')
    const load = el(el(controls, 'label', '最低承重 (kg)'), 'input', '')
    Object.assign(load, { type: 'number', min: minimum, max: 1600, value: minimum })
    function check(label, required = false) {
      const field = el(controls, 'label', '')
      const box = el(field, 'input', '')
      Object.assign(box, { type: 'checkbox', checked: required, disabled: required })
      field.append(label)
      return box
    }
    const boat = check('通船', item.boat)
    const noPier = check('不设墩')
    const noBeam = check('不加梁')
    const movePier = check('允许移墩')
    function select(label) {
      const field = el(p, 'select', '')
      field.setAttribute('aria-label', label)
      return field
    }
    const site = select('改搭桥址')
    const variant = select('改搭部件')
    const result = el(p, 'div', '', 'fitResult')
    result.setAttribute('aria-live', 'polite')
    const bar = el(p, 'div', '', 'drawingButtons')
    button(bar, '返回图纸', () => view(i))
    const next = button(bar, '预览桥址与部件', preview, true)
    let fit
    function refresh() {
      movePier.disabled = noPier.checked
      const station = site.value || String(world.station)
      result.replaceChildren()
      next.disabled = site.disabled = variant.disabled = true
      try {
        fit = fitDrawing(world, item, {
          load: load.valueAsNumber,
          boat: boat.checked,
          noPier: noPier.checked,
          noBeam: noBeam.checked,
          movePier: movePier.checked && !noPier.checked,
        })
      } catch (e) {
        el(result, 'div', e.message, 'drawingWarning')
        return
      }
      site.replaceChildren()
      for (const row of fit.rows)
        el(
          site,
          'option',
          stationTitle(row.station) + ' · ' + row.width + ' 米 · 可搭 ' + row.count + ' 种',
        ).value = row.station
      site.disabled = variant.disabled = false
      site.value = station
      chooseSite()
    }
    function chooseSite() {
      variant.replaceChildren()
      for (const { parts, recipe, mask } of fit.rows[site.value].variants) {
        const { beam, pier, raised } = recipe.components
        const label = [beam ? '加梁' : '无梁', pier ? '加墩' : '无墩', raised ? '垫高' : '低座'].join(
          ' / ',
        )
        el(variant, 'option', (parts ? '✓ ' : '× ') + label + ' · ' + recipe.load + ' kg').value = mask
      }
      show()
    }
    function current() {
      return fit.rows[site.value].variants.find((v) => v.mask === Number(variant.value))
    }
    function show() {
      result.replaceChildren()
      const { recipe, changes, reasons, parts } = current()
      const { components, cart, boat } = recipe
      figure(result, { ...item, station: Number(site.value), components, cart, boat })
      const labels = {
        beam: components.beam ? '加梁' : '去梁',
        pier: components.pier ? '加墩' : '去墩',
        pierAt: '移墩到距左岸 ' + components.pierAt + ' 米',
        raised: components.raised ? '垫高' : '降低支座',
      }
      const delta = item.components
        ? changes.map((k) => labels[k]).join('、') || '沿用原部件'
        : '常规桥转为部件桥'
      el(
        result,
        'div',
        delta + ' · ' + (parts ? '满足要求。' : reasons.join('，')),
        parts ? 'drawingBudget' : 'drawingWarning',
      )
      if (fit.closed) el(result, 'div', '水门仍关闭，实船试行前请开闸。', 'drawingWarning')
      next.disabled = !parts
    }
    function preview() {
      const chosen = current()
      if (!chosen.parts) return
      const station = Number(site.value)
      document.querySelector('dialog').close()
      adapt({
        station,
        load: fit.load,
        limits: { boat: fit.needBoat, noPier: noPier.checked, noBeam: noBeam.checked },
        find: (n) => (n === station ? chosen : fit.rows[n].variants[0]),
        back(n) {
          modal('按用途改搭', '')
          root.replaceChildren(p)
          if (n !== station) {
            site.value = n
            chooseSite()
          }
        },
      })
    }
    controls.oninput = refresh
    site.onchange = chooseSite
    variant.onchange = show
    refresh()
  }
  function shelf() {
    const p = page('我的图纸')
    const finished = ['bridge', 'gate'].filter((k) => world[k].verified)
    if (finished.length) {
      const row = el(p, 'div', '', 'drawingButtons')
      for (const k of finished)
        button(row, '保存' + (k === 'bridge' ? '桥梁' : '水门') + '图纸', () => nameSheet(k), true)
    }
    if (!list.length)
      el(
        p,
        'p',
        finished.length
          ? '记录这次建造方案，换址后可按新跨度复建。'
          : '造好一座桥或水门并通过验收后，就可以在这里保存图纸。',
      )
    list.forEach((item, i) => {
      const b = button(p, '', () => view(i))
      b.className = 'drawingRow'
      el(b, 'b', item.name)
      const meta = describe(item)
      el(b, 'span', meta.type + ' · ' + meta.width + ' 米  ›')
    })
    el(p, 'div', '图纸保存在当前浏览器。重置河谷仍会保留图纸。', 'note')
  }
  shelf()
}
