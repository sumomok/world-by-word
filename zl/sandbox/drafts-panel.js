import { readDraft, adaptDraft, compareWater, reviewDraftSites } from './drafts.js'
import { stationTitle } from './river.js'

const key = 'wbw-drafts-v1'
function el(parent, tag, label, cls = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = label
  parent.append(node)
  return node
}
function status(t) {
  return t.walk
    ? t.load +
        ' kg · ' +
        (t.cart ? '标准货车可过' : '标准货车受阻') +
        ' · ' +
        (t.boat ? '可通船' : '船受阻')
    : '桥面未合龙'
}
function outcome(probe) {
  if (!probe.ok) return probe.failures.join('')
  return probe.margin ? '通过，余量 ' + probe.margin + ' kg' : '通过，恰好达到上限'
}
function draftLoad(body, draft, site) {
  const { kg, boat, noPier, noBeam, enabled } = draft.load
  const label = [
    (enabled ? '试载目标 ' : '试载记录 ') + kg + ' kg',
    boat && '通船',
    noPier && '不设墩',
    noBeam && '不加梁',
  ]
    .filter(Boolean)
    .join(' · ')
  el(body, 'b', label)
  const details = el(body, 'details', '', 'draftSites')
  const head = el(details, 'summary', '按此处库存复验 11 个桥址')
  details.ontoggle = () => {
    if (!details.open || details.childElementCount > 1) return
    const rows = reviewDraftSites(draft, site)
    head.textContent =
      '当前库存 · ' + rows.filter((row) => row.ok).length + ' / ' + rows.length + ' 处通过'
    el(details, 'p', '同时检查对照材料和水渠每步用料。试载只要求本次试搭通过。')
    for (const row of rows) {
      const entry = el(details, 'div', '', 'draftSite')
      if (row.station === site.station) entry.setAttribute('aria-current', 'location')
      el(
        entry,
        'b',
        stationTitle(row.station) +
          ' · ' +
          row.width +
          ' 米' +
          (row.station === site.station ? ' · 此处' : ''),
      )
      el(
        entry,
        'div',
        row.reason ? '无法复验 · ' + row.reason : outcome(row),
        row.ok ? 'draftFixed' : 'lessonWarning',
      )
    }
  }
}
function chart(container, comparison) {
  const { saved, fixed, series } = comparison
  const row = (key, label, state) => {
    const peak = Math.max(...series.map((t) => t[key]))
    return (
      label +
      ' · ' +
      state.original +
      ' 块起步，' +
      (state.leaky ? '渗漏' : '密封') +
      ' · 峰值 ' +
      peak +
      ' L · 最终 ' +
      state.actual.inner +
      ' L'
    )
  }
  el(
    container,
    'div',
    '沿用草稿起始水位和每次涨退水，固定点击时试验渠的挡板数与板缝设置。对比 ' +
      saved.seconds +
      ' 秒内的内渠水量。',
  )
  const points = (key) =>
    series
      .map((point, i) => [46 + (304 * i) / saved.seconds, 112 - point[key] * 0.034].join(','))
      .join(' ')
  const svg = el(container, 'div', '', 'draftGraph')
  svg.innerHTML = `<svg viewBox="0 0 360 136" role="img" aria-label="草稿与当前挡板的内渠水量变化">
    <g font-size="11" fill="#496656"><text x="4" y="14">3000 L</text><text x="4" y="65">1500 L</text><text x="4" y="116">0 L</text><text x="46" y="130">0 秒</text><text x="350" y="130" text-anchor="end">${saved.seconds} 秒</text></g>
    <path d="M46 10H350M46 61H350M46 112H350" stroke="#cbd8d2"/>
    <polyline points="${points('fixed')}" fill="none" stroke="#096c63" stroke-width="3"/>
    <polyline points="${points('saved')}" fill="none" stroke="#a8511a" stroke-dasharray="5 4" stroke-width="2"/>
    </svg>`
  el(container, 'div', row('saved', '草稿虚线', saved), 'draftSaved')
  el(container, 'div', row('fixed', '此次实线', fixed), 'draftFixed')
}
export function draftsPanel(root, site, collect, apply, live) {
  root.innerHTML = `
    <summary>实验草稿 · 保存与复验</summary>
    <div class="drawings draftBody">
      <div>未合龙的桥面、失败的试验也能保存。草稿记录部件、对照、试载条件和试验渠操作，只在本机使用。</div>
      <input aria-label="草稿名" maxlength="32" placeholder="草稿名"/>
      <input aria-label="实验笔记" maxlength="120" placeholder="记下发现或下次想试的改法（可选）"/>
      <button class="primary">保存实验草稿</button>
      <div role="status"></div>
      <div class="drawings draftList"></div>
    </div>`
  const [name, note] = root.querySelectorAll('input')
  const message = root.querySelector('[role=status]'),
    list = root.querySelector('.draftList')
  function say(text, error = false) {
    message.classList.toggle('drawingError', error)
    message.textContent = text
    message.scrollIntoView({ block: 'nearest' })
  }
  function read() {
    const items = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(items)) throw new Error()
    return items
  }
  function write(items) {
    localStorage.setItem(key, JSON.stringify(items))
    display()
  }
  function display() {
    list.replaceChildren()
    let items
    try {
      items = read()
    } catch {
      say('无法读取本机草稿，原记录未改动。', true)
      return
    }
    for (const [i, raw] of items.entries()) {
      let draft
      try {
        draft = readDraft(raw)
      } catch {
        el(list, 'div', '第 ' + (i + 1) + ' 份草稿损坏或版本不匹配，已保留。', 'drawingWarning')
        continue
      }
      const card = el(list, 'details', '', 'draftCard')
      card.setAttribute('name', 'openDraft')
      el(card, 'summary', draft.name + ' · ' + stationTitle(draft.site.station))
      const body = el(card, 'div', '', 'drawings')
      el(
        body,
        'small',
        new Date(draft.time).toLocaleString('zh-CN', { hour12: false }) +
          ' · ' +
          (draft.pinned ? '有对照' : '无对照') +
          ' · ' +
          draft.water.actions.length +
          ' 步水渠操作',
      )
      if (draft.note) el(body, 'div', draft.note, 'draftNote')
      el(
        body,
        'div',
        '原址 ' +
          draft.site.wood +
          ' 木 / ' +
          draft.site.stone +
          ' 石 → 此处 ' +
          site.wood +
          ' 木 / ' +
          site.stone +
          ' 石',
      )
      if (draft.load) draftLoad(body, draft, site)
      try {
        const { parts, flow, original, result, checks } = adaptDraft(draft, site)
        if (checks) {
          el(
            body,
            'div',
            [
              '原址 · ' + outcome(checks.original),
              '此处 · ' + outcome(checks.result),
              checks.pinned && '此处对照 · ' + outcome(checks.pinned),
            ]
              .filter(Boolean)
              .join('\n'),
            checks.result.ok ? 'benchStatus' : 'benchStatus warning',
          )
        }
        const s = flow.state
        el(
          body,
          'div',
          '原址 · ' +
            status(original) +
            '\n此处 · ' +
            status(result) +
            '\n桥面 ' +
            draft.parts.deck +
            ' → ' +
            parts.deck +
            ' 块，试验渠 ' +
            s.seconds +
            ' 秒，内渠 ' +
            s.actual.inner +
            ' L，外河 ' +
            s.actual.outer +
            ' L。',
          'benchStatus',
        )
        el(
          body,
          'div',
          '铺满的桥面按新跨度调整，未铺满的保留原板数。载入会替换试搭、对照和试载条件，并清空规划输入，不扣河谷库存。',
        )
        el(body, 'button', '载入实验台', 'primary').onclick = () => {
          apply(adaptDraft(draft, site))
          name.value = ''
          note.value = draft.note
          say('已载入「' + draft.name + '」，试验渠保持暂停。')
        }
      } catch (e) {
        el(body, 'div', '此处无法复验 · ' + e.message, 'drawingWarning')
      }
      if (draft.water.actions.includes('tick')) {
        const compare = el(body, 'button', '用当前挡板对比水位')
        const result = el(body, 'div', '', 'waterComparison')
        compare.onclick = () => {
          result.replaceChildren()
          const now = live()
          try {
            chart(result, compareWater(draft, site, { ...now.parts, boards: now.boards }, now.leaky))
          } catch (e) {
            el(result, 'div', e.message, 'drawingWarning')
          }
          result.scrollIntoView({ block: 'nearest' })
        }
      }
      const remove = el(body, 'button', '删除草稿')
      remove.onclick = () => {
        remove.hidden = true
        const actions = el(body, 'div', '', 'drawingButtons')
        el(actions, 'button', '取消删除').onclick = () => {
          actions.remove()
          remove.hidden = false
        }
        el(actions, 'button', '确认删除草稿').onclick = () => {
          try {
            const fresh = read()
            if (JSON.stringify(fresh[i]) !== JSON.stringify(raw)) {
              display()
              return say('草稿已变动，请重新选择。', true)
            }
            fresh.splice(i, 1)
            write(fresh)
            say('已删除草稿。')
          } catch {
            say('本机存储不可用，未能删除。', true)
          }
        }
        actions.scrollIntoView({ block: 'nearest' })
      }
    }
  }
  root.querySelector('button').onclick = () => {
    try {
      const sample = collect()
      const draft = readDraft({
        version: sample.load ? 2 : 1,
        time: Date.now(),
        name: name.value,
        note: note.value,
        site,
        ...sample,
      })
      const items = read()
      if (items.some((item) => item?.name === draft.name))
        throw new Error('名称已使用，请给新分支换个名字。')
      write([draft, ...items])
      name.value = note.value = ''
      say('已保存「' + draft.name + '」。')
    } catch (e) {
      say(
        e instanceof DOMException || e instanceof SyntaxError
          ? '本机存储不可用，原记录未覆盖。'
          : e.message,
        true,
      )
    }
  }
  root.ontoggle = () => {
    if (root.open) display()
  }
}
