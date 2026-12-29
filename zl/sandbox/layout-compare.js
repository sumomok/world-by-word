import { layoutShelf } from './layout-shelf.js'
import { levelPanel } from './layout-levels.js'
import { layoutActions, replayLayout, compareLayouts } from './layout-run.js'

const weather = { tick: '走一秒', rise: '涨水 500 L', fall: '退水 500 L' }
const rows = [
  ['seconds', '经历时间', '秒'],
  ['peak', '内水峰值', 'L'],
  ['inner', '最终内水', 'L'],
  ['walking', '行人可过', '秒'],
  ['driving', '货车可过', '秒'],
  ['load', '最终承重', 'kg'],
  ['moves', '部件调整', '次'],
]
function curves(a, b) {
  const lo = Math.min(...a.levels, ...b.levels) - 50,
    hi = Math.max(...a.levels, ...b.levels) + 50
  const points = ({ levels, seconds }) =>
    levels.map((n, i) => [6 + (328 * i) / seconds, 55 - (50 * (n - lo)) / (hi - lo)].join(',')).join(' ')
  return `<svg viewBox="0 0 340 63" role="img" aria-label="同一水情下每秒内侧水量，A 为紫色虚线，B 为蓝色实线">
    <path d="M6 5H334M6 30H334M6 55H334" stroke="#d5dfd3" stroke-dasharray="3 3"/>
    <polyline points="${points(b)}" fill="none" stroke="#136885" stroke-width="2.5"/>
    <polyline points="${points(a)}" fill="none" stroke="#8657a1" stroke-width="2" stroke-dasharray="5 4"/>
    </svg>`
}
export function layoutCompare(root, site, original, leaky, pause, change, restore) {
  root.innerHTML = `
   <div class="drawingButtons"><button data-pin>固定 A，重试 B</button><button data-follow hidden></button></div>
   <div class="layoutVerdict" role="status"></div>
   <div class="layoutResult" hidden>
    <table><thead><tr><th>同场试摆</th><th>A · 虚线</th><th>B · 实线</th></tr></thead><tbody></tbody></table>
    <div class="layoutCurves"></div>
    <div class="layoutHint">内水量按秒对齐。仅在走一秒时统计通行，未连通或承重不足的时段不计入。</div>
   </div>`
  const get = (selector) => root.querySelector(selector)
  const pin = get('[data-pin]'),
    follow = get('[data-follow]'),
    verdict = get('.layoutVerdict'),
    result = get('.layoutResult')
  const panel = root.closest('.layoutBoard')
  panel.append(result)
  const levels = levelPanel(panel, site, original, leaky, pause, curves)
  let left = null,
    next,
    tail
  const shelf = layoutShelf(
    panel,
    site,
    original,
    leaky,
    pause,
    () => ({ a: left, b: layoutActions(tail) }),
    (a, entries, notice) => {
      left = a
      levels.clear()
      restore(entries)
      if (notice) verdict.textContent = notice + verdict.textContent
    },
  )
  pin.onclick = () => {
    pause()
    if (left) {
      left = null
      render(tail)
      return
    }
    try {
      const actions = layoutActions(tail)
      const a = replayLayout(site, original, leaky, actions)
      if (!a.seconds) throw new Error('先走一秒，再记录水位变化。')
      left = actions
      change('reset', 'B 起点')
    } catch (error) {
      verdict.textContent = error.message
    }
  }
  follow.onclick = () => {
    pause()
    if (next) change(next, weather[next])
  }
  function render(log) {
    shelf(false)
    if (tail !== log || !left) levels.clear()
    tail = log
    next = undefined
    follow.hidden = result.hidden = true
    pin.textContent = left ? '清除 A' : '固定 A，重试 B'
    if (!left) {
      verdict.textContent = tail?.overflow
        ? '超过 4096 步，回到起点后可重新记录。'
        : '固定后从原始布置重试，可在试摆本保存两组。'
      return
    }
    try {
      const {
        a,
        b,
        matched,
        next: action,
      } = compareLayouts(site, original, leaky, left, layoutActions(log))
      if (!matched) {
        if (!action) {
          verdict.textContent = '涨退水顺序或计时与 A 不同，无法同场比较。可撤回或回到起点。'
          return
        }
        next = action
        follow.hidden = false
        follow.textContent = '跟随 A · ' + weather[next]
        verdict.textContent =
          'B 已走 ' +
          b.seconds +
          ' / ' +
          a.seconds +
          ' 秒。自由移动部件，用「跟随 A」逐步复现外水和计时。'
        return
      }
      verdict.textContent = '水情和时长一致，见「同场试摆」。可继续调整部件，或回到起点再试。'
      result.hidden = false
      shelf(true)
      levels.offer(left, log)
      result.querySelector('tbody').innerHTML = rows
        .map(
          ([key, name, unit]) =>
            `<tr><td>${name}</td><td>${a[key]} ${unit}</td><td class="${a[key] !== b[key] ? 'changed' : ''}">${b[key]} ${unit}</td></tr>`,
        )
        .join('')
      result.querySelector('.layoutCurves').innerHTML = curves(a, b)
    } catch (error) {
      verdict.textContent = error.message
    }
  }
  return render
}
