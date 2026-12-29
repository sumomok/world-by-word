import { pairViewer } from './layout-3d.js'
import { layoutFrames } from './layout-film.js'
import { layoutReading } from './layout-run.js'
import { sketch } from './layout-sketch.js'

function events(actions) {
  const count = (key) => actions.filter((step) => step === key).length
  const rise = count('rise'),
    fall = count('fall')
  const moves = actions.length - rise - fall - count('tick')
  return (
    [
      rise && '涨 ' + rise * 500 + ' L',
      fall && '退 ' + fall * 500 + ' L',
      moves && '调整 ' + moves + ' 次',
    ]
      .filter(Boolean)
      .join(' · ') || '无调整'
  )
}

function draw(node, key, site, run, actions) {
  const { parts, water } = run
  const status = layoutReading(site, run)
  node.querySelector('b').textContent = key + ' · 内水 ' + water.actual.inner + ' L'
  node.querySelector('.filmArt').innerHTML =
    sketch('boards', parts, status, water) + sketch('deck', parts, status, water)
  node.querySelector('span').textContent =
    '挡板 ' + parts.boards + ' · 桥板 ' + parts.deck + '/' + status.width
  node.querySelector('strong').textContent = status.cart
    ? '可通车'
    : status.walk
      ? '行人可过'
      : '不能通行'
  node.querySelector('strong').classList.toggle('closed', !status.walk)
  node.querySelector('div:last-child').textContent = events(actions)
  return status
}

export function layoutPlayback(library, site, parts, leaky, pause) {
  const root = document.createElement('details')
  root.className = 'layoutFilm'
  const card =
    '<div class="filmCard"><b></b><div class="filmArt" aria-hidden="true"></div><span></span><strong></strong><div></div></div>'
  root.innerHTML = `
  <summary>逐秒对照</summary>
  <div class="filmBody">
   <div class="filmMode">
    <select aria-label="对照视图"><option value="flat">二维剖面</option><option value="both">三维全景</option><option value="channel">三维水槽</option><option value="bridge">三维桥面</option></select>
    <span role="status"></span>
   </div>
   <div class="filmCards">${card}${card}</div>
   <div class="filmControl"><button>播放对照</button><input type="range" aria-label="逐秒对照" min="0" step="1"/><b></b></div>
   <div class="layoutHint">只读预览。虚线表示始终不挪板的水位，箭头表示下一秒的水流方向。涨退水和部件调整按两次计时之间的操作统计。</div>
  </div>`
  library.querySelector('.layoutConclusion').after(root)
  const [a, b] = root.querySelectorAll('.filmCard')
  const play = root.querySelector('button'),
    scrub = root.querySelector('input'),
    label = root.querySelector('.filmControl b')
  const mode = root.querySelector('select'),
    message = root.querySelector('.filmMode span')
  const hint = root.querySelector('.layoutHint')
  const flatHint = hint.textContent
  let viewer
  function leave() {
    viewer?.dispose()
    viewer = null
    mode.value = 'flat'
    root.classList.remove('film3d')
    hint.textContent = flatHint
    message.textContent = ''
  }
  function fallback() {
    leave()
    message.textContent = '三维视图不可用，已返回二维剖面。'
  }
  mode.onchange = () => {
    stop()
    pause()
    if (mode.value === 'flat') {
      leave()
      render()
      return
    }
    try {
      viewer ??= pairViewer([a, b], fallback)
      root.classList.add('film3d')
      message.textContent = '拖动任一画面同步旋转 · 方向键微调 · Home 复位'
      hint.textContent =
        '只读预览。水槽左侧为内水，右侧为外水。每格 0.5 米。桥面单独测试通行，桥下水面不随试验渠变化。'
      render()
      root.scrollIntoView({ block: 'nearest' })
    } catch {
      fallback()
    }
  }
  let frames = [],
    timer,
    context
  function stop() {
    clearInterval(timer)
    timer = null
    play.textContent = '播放对照'
  }
  function render() {
    const frame = frames[scrub.valueAsNumber]
    if (!frame) return
    const readings = [
      draw(a, 'A', context, frame.a, frame.actionsA),
      draw(b, 'B', context, frame.b, frame.actionsB),
    ]
    if (viewer) {
      for (const [card, run] of [
        [a, frame.a],
        [b, frame.b],
      ])
        card.querySelector('b').textContent += ' · 外水 ' + run.water.actual.outer + ' L'
      viewer.draw(readings, frame, mode.value)
    }
    const t = frame.a.water.seconds
    label.textContent = frame.after ? '收尾' : t ? '第 ' + t + ' 秒末' : '起点'
    scrub.setAttribute('aria-valuetext', label.textContent)
  }
  play.onclick = () => {
    pause()
    if (timer !== null) return stop()
    if (scrub.value === scrub.max) scrub.value = 0
    render()
    play.textContent = '暂停对照'
    timer = setInterval(() => {
      if (!root.isConnected || document.hidden) return stop()
      scrub.stepUp()
      render()
      if (scrub.value === scrub.max) stop()
    }, 1000)
  }
  scrub.onpointerdown = stop
  scrub.oninput = () => {
    pause()
    stop()
    render()
  }
  root.ontoggle = () => {
    stop()
    if (!root.open) leave()
    if (root.open) {
      pause()
      render()
      root.scrollIntoView({ block: 'nearest' })
    }
  }
  const shelf = library.closest('.layoutShelf')
  shelf.addEventListener('toggle', () => {
    stop()
    if (!shelf.open) leave()
  })
  library.closest('.layoutBoard').addEventListener('layoutclose', () => {
    stop()
    leave()
  })
  library.closest('.layoutBoard').addEventListener('click', (event) => {
    if (!root.contains(event.target)) stop()
  })
  return (record, original = false, open = false) => {
    stop()
    frames = []
    root.hidden = !record
    if (!record) return leave()
    context = original ? record.site : site
    frames = layoutFrames(
      context,
      original ? record.parts : parts,
      original ? record.leaky : leaky,
      record,
    )
    root.querySelector('summary').textContent =
      '逐秒对照 · ' +
      (original ? '仅看原试摆' : '本次起点') +
      ' · ' +
      frames.at(-1).a.water.seconds +
      ' 秒'
    scrub.max = frames.length - 1
    scrub.value = open ? Math.min(3, frames.length - 1) : 0
    if (open) root.open = true
    if (root.open) render()
  }
}
