import { actionName } from './assistant.js'
import { overview } from './checkpoints.js'
import { names } from './engine.js'

export function showTimeline(modal, scene, frames) {
  modal('三维预演 · 尚未施工', '')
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
      <div class="timeCaption"><b></b><span></span></div>
      <input aria-label="预演进度" type="range" min="0" step="1" />
      <div class="timeNav"><button>原状</button><button>上一步</button><button>下一步</button><button>结果</button></div>
      <p aria-live="polite"></p>
      <div class="timeStats"></div>
      <button class="timeBack">返回方案</button>
    </section>`
  document.getElementById('content').append(root)
  const get = (selector) => root.querySelector(selector)
  const slider = get('input')
  const last = frames.length - 1
  slider.max = last
  const [start, prev, next, end] = root.querySelectorAll('.timeNav button')
  const initial = overview(frames[0].world)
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
  function seek(index) {
    slider.value = index
    const frame = frames[index]
    const { world, id, kind, result } = frame
    const label = index ? names[kind] + ' · ' + actionName(id) : '河谷原状'
    get('.timeCaption b').textContent = label
    get('.timeCaption span').textContent = index + ' / ' + last
    slider.setAttribute('aria-valuetext', '第 ' + index + ' 步，' + label)
    start.disabled = prev.disabled = index === 0
    end.disabled = next.disabled = index === last
    get('p').textContent = result
    const current = overview(world)
    for (const { label, value } of cells) {
      const before = initial[label],
        after = current[label]
      value.classList.toggle('changed', before !== after)
      value.textContent = before === after ? after : before + ' → ' + after
    }
    replay.display(world, frames[Math.max(0, index - 1)].world, id, kind)
  }
  start.onclick = () => seek(0)
  prev.onclick = () => seek(slider.valueAsNumber - 1)
  next.onclick = () => seek(slider.valueAsNumber + 1)
  end.onclick = () => seek(last)
  slider.oninput = () => seek(slider.valueAsNumber)
  seek(last)
  replay.focus('all')
  dialog.scrollTop = 0
}
