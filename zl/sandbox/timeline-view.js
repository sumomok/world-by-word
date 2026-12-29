import { actionName } from './assistant.js'
import { overview } from './checkpoints.js'
import { names } from './engine.js'
import { alignTimelines } from './planner.js'
import { crossing } from './river.js'

const describe = ({ kind, id }) => (id ? names[kind] + ' · ' + actionName(id) : '河谷原状')
function metrics(world) {
  return { ...overview(world), 两岸绕行: crossing(world.station).detour + ' 米' }
}
export function showTimeline(modal, scene, current, reference, remember) {
  modal(current.readOnly ? '三维预演 · 只读试算' : '三维预演 · 尚未施工', '')
  const dialog = document.querySelector('dialog')
  const canvas = document.getElementById('valley')
  const parent = canvas.parentNode
  const root = document.createElement('div')
  root.className = 'timeline'
  root.innerHTML = `
    <div class="timeScene">
      <div class="timeFocus"><button>全景</button><button>桥址</button><button>水门</button></div>
    </div>
    <section>
      <div class="timeChoices"><button><b>A · 对照</b><span></span><small></small></button><button><b>B · 当前</b><span></span><small></small></button></div>
      <div class="timeCaption"><b></b><span></span></div>
      <input aria-label="预演进度" type="range" min="0" step="1" />
      <div class="timeNav"><button>原状</button><button>上一步</button><button>下一步</button><button>结果</button></div>
      <p aria-live="polite"></p>
      <small class="timeLegend"></small>
      <div class="timeStats"></div>
      <div class="timeFooter"><button class="timePin"></button><button class="timeBack">返回方案</button></div>
      <small class="timeNote" role="status"></small>
    </section>`
  document.getElementById('content').append(root)
  const get = (selector) => root.querySelector(selector)
  const slider = get('input')
  const [start, prev, next, end] = root.querySelectorAll('.timeNav button')
  const tabs = [...root.querySelectorAll('.timeChoices button')]
  const pin = get('.timePin')
  const initial = metrics(current.frames[0].world)
  const stats = get('.timeStats')
  const cells = Object.keys(initial).map((label) => {
    const row = document.createElement('div')
    const name = document.createElement('span')
    const value = document.createElement('strong')
    name.textContent = label
    row.append(name, value)
    stats.append(row)
    return { label, value }
  })
  get('.timeScene').prepend(canvas)
  const replay = scene.replay()
  dialog.addEventListener(
    'close',
    () => {
      parent.prepend(canvas)
      replay.leave()
      root.remove()
    },
    { once: true },
  )
  get('.timeBack').onclick = () => dialog.close()
  root.querySelectorAll('.timeFocus button').forEach((button, i) => {
    button.onclick = () => replay.focus(['all', 'bridge', 'gate'][i])
  })

  let rows,
    last,
    active = 1
  function configure(index) {
    const compare = !!reference && reference !== current
    rows = compare ? alignTimelines(reference.frames, current.frames) : null
    last = (rows ?? current.frames).length - 1
    slider.max = last
    get('.timeChoices').hidden = !compare
    get('.timeLegend').textContent = compare
      ? '对照 A → 当前 B · 按同一工地和技能对齐'
      : '原状 → 所选步骤'
    pin.textContent = reference ? '清除对照' : '留下对照'
    get('.timeNote').textContent = compare
      ? current.readOnly
        ? '点击 A 或 B 切换画面。只读试算不会执行。'
        : '点击 A 或 B 切换画面。返回后只能执行当前方案 B。'
      : reference
        ? '已留在本页。返回修改目标，再次预演即可比较。现场变化后清除。'
        : '留下本方案后，可与下一份方案比较。'
    if (compare)
      tabs.forEach((button, i) => {
        const item = i ? current : reference
        button.querySelector('span').textContent = item.goal
        button.title = item.goal
        button.onclick = () => {
          active = i
          seek(slider.valueAsNumber)
        }
      })
    active = 1
    seek(index ?? last)
  }
  function seek(index) {
    slider.value = index
    const [a, b] = rows?.[index] ?? [0, index]
    const frames = active ? current.frames : reference.frames
    const at = active ? b : a
    const { world, id, kind, result } = frames[at]
    const waiting = (i) => rows && index > 0 && rows[index][i] === rows[index - 1][i]
    const label = waiting(active) ? '停在第 ' + at + ' 步' : describe(frames[at])
    if (rows)
      tabs.forEach((button, i) => {
        const list = i ? current.frames : reference.frames
        const n = rows[index][i]
        button.setAttribute('aria-pressed', active === i)
        button.querySelector('small').textContent =
          n + '/' + (list.length - 1) + ' · ' + (waiting(i) ? '保持原位' : describe(list[n]))
      })
    get('.timeCaption b').textContent = (rows ? (active ? 'B · ' : 'A · ') : '') + label
    get('.timeCaption span').textContent = index + ' / ' + last
    slider.setAttribute('aria-valuetext', '第 ' + index + ' 步，' + label)
    start.disabled = prev.disabled = index === 0
    end.disabled = next.disabled = index === last
    get('p').textContent = waiting(active) ? '这份方案没有对应步骤，现场保持不变。' : result
    const left = rows ? metrics(reference.frames[a].world) : initial
    const right = metrics(current.frames[b].world)
    for (const { label, value } of cells) {
      const before = left[label],
        after = right[label]
      value.classList.toggle('changed', before !== after)
      value.textContent = before === after ? after : before + ' → ' + after
    }
    if (waiting(active)) replay.display(world, world)
    else replay.display(world, frames[Math.max(0, at - 1)].world, id, kind)
  }
  pin.onclick = () => {
    const index = slider.valueAsNumber
    reference = reference ? null : current
    remember(reference)
    configure(rows?.[index][1] ?? index)
  }
  start.onclick = () => seek(0)
  prev.onclick = () => seek(slider.valueAsNumber - 1)
  next.onclick = () => seek(slider.valueAsNumber + 1)
  end.onclick = () => seek(last)
  slider.oninput = () => seek(slider.valueAsNumber)
  configure()
  replay.focus('all')
  dialog.scrollTop = 0
}
