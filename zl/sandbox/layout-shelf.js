import { layoutLesson } from './layout-lesson.js'
import { readLayoutRecord, revisitLayout, layoutHistory } from './layout-records.js'
import { stationTitle } from './river.js'

const key = 'wbw-layout-pairs-v1'
const limit = 12
const numbers = ({ a, b }) =>
  '峰值 ' + a.peak + ' / ' + b.peak + ' L · 行人可过 ' + a.walking + ' / ' + b.walking + ' 秒'
function conditions(site, parts, leaky) {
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
    (leaky ? '渗漏' : '密合')
  )
}
export function layoutShelf(panel, site, parts, leaky, pause, collect, restore) {
  const root = document.createElement('details')
  root.className = 'layoutShelf'
  root.innerHTML = `
 <summary>试摆本 · 保存与重演</summary>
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
  const lesson = layoutLesson(library, site, parts, leaky, pause, check, restore)
  let items = [],
    snapshot
  function say(text) {
    message.textContent = text
  }
  function preview() {
    pause()
    remove.textContent = '删除记录'
    use.disabled = true
    lesson(null)
    memo.hidden = true
    evidence.textContent = conclusion.textContent = ''
    if (!items.length) return
    try {
      const raw = items[select.selectedIndex]
      let result, failure
      try {
        result = revisitLayout(raw, site, parts, leaky)
      } catch (e) {
        // When the new site fails, still show the original conditions.
        failure = e
        result = readLayoutRecord(raw)
      }
      const { record, source, target } = result
      lesson(record)
      memo.hidden = !record.note
      memo.textContent = record.note
      evidence.textContent =
        '原试摆 · ' +
        conditions(record.site, record.parts, record.leaky) +
        '\nA / B · ' +
        numbers(source) +
        '\n本次 · ' +
        conditions(site, parts, leaky) +
        '\n'
      if (failure) throw failure
      evidence.append('A / B · ' + numbers(target))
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
      select.replaceChildren()
      items.forEach((entry, i) => {
        const title = typeof entry?.name === 'string' ? entry.name.slice(0, 32) : '无法读取'
        select.add(new Option(i + 1 + ' · ' + title, i))
      })
      library.hidden = !items.length
      preview()
    } catch {
      items = null
      say('无法读取本机试摆，原记录未改动。')
    }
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
    refresh()
    root.scrollIntoView({ block: 'nearest' })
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
      check()
      const { record } = revisitLayout(items[select.selectedIndex], site, parts, leaky)
      const entries = layoutHistory(site, parts, leaky, record.b)
      restore(record.a, entries)
      say('已在本次起点重演 · ' + record.name)
      panel.querySelector('.layoutResult').scrollIntoView({ block: 'nearest' })
    } catch (e) {
      say(e.message)
    }
  }
  remove.onclick = () => {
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
    save.disabled = !matched
    save.textContent = matched ? '保存 A 和 B' : '先完成同场试摆'
  }
}
