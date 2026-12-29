import { layoutExample } from './layout-film.js'
import { layoutPlayback } from './layout-playback.js'
import { layoutLesson } from './layout-lesson.js'
import { readLayoutRecord, revisitLayout, layoutHistory } from './layout-records.js'
import { stationTitle } from './river.js'

const key = 'wbw-layout-pairs-v1'
const limit = 12
const numbers = ({ a, b }) =>
  '峰值 ' + a.peak + ' / ' + b.peak + ' L · 行人可过 ' + a.walking + ' / ' + b.walking + ' 秒'
function conditions(site, parts, leaky) {
  const extras = [parts.beam && '梁', parts.pier && '墩', parts.raised && '垫高'].filter(Boolean)
  return (
    stationTitle(site.station) +
    ' · ' +
    parts.boards +
    ' 挡板 / ' +
    parts.deck +
    ' 桥板 · 内 ' +
    parts.inner / 2 +
    ' m / 外 ' +
    parts.outer / 2 +
    ' m · ' +
    (leaky ? '渗漏' : '密合') +
    (extras.length ? ' · ' + extras.join('、') : '') +
    ' · ' +
    site.wood +
    ' 木 / ' +
    site.stone +
    ' 石'
  )
}
export function layoutShelf(panel, site, parts, leaky, pause, collect, restore) {
  const root = document.createElement('details')
  root.className = 'layoutShelf'
  root.innerHTML = `
 <summary>试摆本 · 示例、保存与重演</summary>
 <div class="drawings draftBody">
  <div>在本机保存两次试摆的操作。换桥址或布置后，可以用新起点复验。</div>
  <div class="drawingButtons">
   <input aria-label="试摆名" maxlength="32" placeholder="试摆名"/>
   <button data-store class="primary">保存 A 和 B</button>
  </div>
  <input aria-label="试摆笔记" maxlength="120" placeholder="记下发现或想验证的猜测（可选）"/>
  <div role="status"></div>
  <div class="drawings" data-library hidden>
    <select aria-label="已保存的试摆"></select>
    <div class="draftNote" hidden></div>
    <div class="layoutEvidence"></div>
    <b class="layoutConclusion"></b>
    <small>重演将替换当前自由摆放和撤回历史，保留本次起点，不改实验台。</small>
    <div class="drawingButtons"><button data-revisit>在此重演</button><button data-delete>删除记录</button></div>
  </div>
 </div>`
  panel.append(root)
  const get = (s) => root.querySelector(s)
  const [name, note] = root.querySelectorAll('input')
  const message = get('[role=status]'),
    library = get('[data-library]'),
    select = get('select'),
    evidence = get('.layoutEvidence'),
    memo = get('.draftNote'),
    conclusion = get('.layoutConclusion'),
    use = get('[data-revisit]'),
    remove = get('[data-delete]'),
    save = get('[data-store]')
  const playback = layoutPlayback(library, site, parts, leaky, pause)
  const lesson = layoutLesson(library, site, parts, leaky, pause, checkSelected, restore)
  const example = layoutExample()
  const isExample = () => select.value === 'example'
  const selected = () => (isExample() ? example : items[select.selectedIndex])
  let openExample = false
  const intro = document.createElement('div')
  intro.className = 'layoutIntro'
  intro.innerHTML =
    '<div><b>先铺桥，还是先挡水？</b><div>同一批木板，换个时机看差别。</div></div><button>看 6 秒示例</button>'
  panel.querySelector('.layoutWork').append(intro)
  intro.querySelector('button').onclick = () => {
    pause()
    if (root.open) showExample()
    else {
      openExample = true
      root.open = true
    }
  }
  function showExample() {
    select.value = 'example'
    preview(true)
    select.focus({ preventScroll: true })
    library.scrollIntoView({ block: 'nearest' })
  }
  let items = [],
    snapshot
  function say(text) {
    message.textContent = text
  }
  function preview(demo = false) {
    pause()
    remove.textContent = '删除记录'
    remove.hidden = isExample()
    playback(null)
    use.disabled = true
    lesson(null)
    memo.hidden = true
    evidence.textContent = conclusion.textContent = ''
    try {
      const raw = selected()
      let result, failure
      try {
        result = revisitLayout(raw, site, parts, leaky)
      } catch (e) {
        // When the new site fails, still show the original conditions.
        failure = e
        result = readLayoutRecord(raw)
      }
      const { record, source, target } = result
      playback(record, !!failure, demo)
      lesson(record)
      memo.hidden = !record.note
      memo.textContent = record.note
      const start = conditions(record.site, record.parts, record.leaky)
      const here = conditions(site, parts, leaky)
      const label = isExample() ? '示例' : '原试摆'
      const same = here === start
      evidence.textContent =
        label + (same ? '与本次起点相同' : '') + ' · ' + start + '\nA / B · ' + numbers(source)
      if (!same) evidence.append('\n本次 · ' + here + '\n')
      if (failure) throw failure
      if (!same) evidence.append('A / B · ' + numbers(target))
      const before = source.b.peak - source.a.peak
      const after = target.b.peak - target.a.peak
      const flipped = before * after < 0
      conclusion.classList.toggle('drawingWarning', flipped)
      conclusion.textContent =
        (flipped ? '峰值反转 · ' : '') +
        (after === 0
          ? '本次内水峰值持平'
          : '本次 B 的内水峰值比 A ' + (after > 0 ? '高 ' : '低 ') + Math.abs(after) + ' L')
      use.disabled = false
    } catch (e) {
      evidence.append('无法重演 · ' + e.message)
    }
  }
  function refresh() {
    library.hidden = true
    try {
      snapshot = localStorage.getItem(key)
      items = JSON.parse(snapshot ?? '[]')
      if (!Array.isArray(items) || items.length > limit) throw new Error()
    } catch {
      items = null
      say('无法读取本机试摆，原记录未改动。仍可查看示例。')
    }
    select.replaceChildren()
    items?.forEach((entry, i) => {
      const title = typeof entry?.name === 'string' ? entry.name.slice(0, 32) : '无法读取'
      select.add(new Option(i + 1 + ' · ' + title, i))
    })
    select.add(new Option('示例 · ' + example.name, 'example'))
    library.hidden = false
    if (openExample) {
      openExample = false
      showExample()
    } else preview()
  }
  function checkSelected() {
    if (isExample()) pause()
    else check()
  }
  function check() {
    pause()
    if (!items) throw new Error('无法读取本机试摆。')
    if (localStorage.getItem(key) !== snapshot) {
      refresh()
      throw new Error('本机记录有变化，已重新读取，请重新选择。')
    }
  }
  function write(list) {
    try {
      localStorage.setItem(key, JSON.stringify(list))
    } catch {
      throw new Error('本机存储不可用或空间不足，原记录未改动。')
    }
    refresh()
  }
  root.ontoggle = () => {
    if (!root.open) return
    pause()
    say('')
    const requested = openExample
    refresh()
    if (!requested) root.scrollIntoView({ block: 'nearest' })
  }
  select.onchange = () => {
    say('')
    preview()
  }
  save.onclick = () => {
    try {
      check()
      if (items.length >= limit) throw new Error('已存满 12 组，请先删除不用的记录。')
      const { record } = readLayoutRecord({
        version: 1,
        name: name.value,
        note: note.value,
        site,
        parts,
        leaky,
        ...collect(),
      })
      write([record, ...items])
      name.value = note.value = ''
      say('已保存 · ' + record.name)
    } catch (e) {
      say(e.message)
    }
  }
  use.onclick = () => {
    try {
      checkSelected()
      const { record } = revisitLayout(selected(), site, parts, leaky)
      const entries = layoutHistory(site, parts, leaky, record.b)
      restore(record.a, entries, isExample() ? '正在重演示例。' : '')
      say('已在本次起点重演 · ' + record.name)
      panel.querySelector('.layoutResult').scrollIntoView({ block: 'nearest' })
    } catch (e) {
      say(e.message)
    }
  }
  remove.onclick = () => {
    if (isExample()) return
    try {
      check()
      if (remove.textContent === '删除记录') {
        remove.textContent = '确认删除'
        return
      }
      write(items.filter((_, i) => i !== select.selectedIndex))
      say('已删除这组记录。')
    } catch (e) {
      say(e.message)
    }
  }
  return (matched) => {
    intro.hidden = matched
    save.disabled = !matched
    save.textContent = matched ? '保存 A 和 B' : '先完成同场试摆'
  }
}
