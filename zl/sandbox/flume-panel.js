import { waterGuide } from './water-guide.js'
import { waterNotebook } from './water-notebook.js'
import { draftActionLimit } from './drafts.js'
import { beginFlume, adjustFlume, flux, forecast } from './flume.js'
import { trial } from './workbench.js'

const metres = (n) => (n / 1000).toFixed(3)
const sign = (n) => (n > 0 ? '+' + n : String(n))
function chart(s, history) {
  const { actual: a, reference: r, boards } = s
  const f = flux(a, boards, s.leaky)
  const level = (vol) => 132 - vol * 0.036
  const inner = level(a.inner),
    outer = level(a.outer)
  const flow =
    f.outward === 0
      ? ''
      : `<path d="M-24 0H24L16 -6M24 0L16 6" stroke="#045e6e" fill="none" stroke-width="3" transform="translate(200 14) scale(${Math.sign(f.outward)} 1)"/>`
  const wood = Array.from(
    { length: boards },
    (_, i) =>
      `<rect x="185" y="${115 - i * 18}" width="30" height="17" rx="2" fill="${i % 2 ? '#b7723d' : '#a9602e'}"/>`,
  ).join('')
  const line = (key) =>
    history
      .map((p, i) =>
        [14 + (372 * i) / Math.max(10, history.length - 1), 203 - p[key].inner * 0.014].join(','),
      )
      .join(' ')
  return `<svg viewBox="0 0 400 214" role="img" aria-label="试验渠剖面及内渠水位对照曲线">
 <g font-size="14" fill="#23483c" text-anchor="middle">
 <text x="96" y="18">内渠 ${metres(a.inner)} 米</text>
 <text x="304" y="18">外河 ${metres(a.outer)} 米</text></g>
 <rect x="12" y="${inner}" width="${boards ? 174 : 188}" height="${132 - inner}" fill="#60b9bd"/>
 <rect x="${boards ? 214 : 200}" y="${outer}" width="${boards ? 174 : 188}" height="${132 - outer}" fill="#69acd0"/>
 <path d="M9 23V135H391V23" fill="none" stroke="#698375" stroke-width="6"/>
 ${wood}${flow}
 <path d="M12 ${level(r.inner)}H182 M218 ${level(r.outer)}H388" stroke="#a54c17" stroke-width="2.2" stroke-dasharray="6 4"/>
 <g font-size="12"><text x="14" y="154" fill="#216d66">内渠水位 · 实线</text><text x="136" y="154" fill="#9d4719">原挡板 · 虚线</text><text x="383" y="154" text-anchor="end" fill="#54675a">最近 ${history.length - 1} 秒</text></g>
 <path d="M14 162H386M14 203H386" stroke="#cbdbd1"/>
 <polyline points="${line('actual')}" fill="none" stroke="#137e79" stroke-width="3"/>
 <polyline points="${line('reference')}" fill="none" stroke="#a54c17" stroke-width="2" stroke-dasharray="5 3"/>
 </svg>`
}

export function flumePanel(root, site, apply) {
  root.innerHTML = `
 <summary>试验渠 · 抽板放水</summary>
 <div class="waterBox">
 <div class="waterLine"><b></b><label><input type="checkbox"/>板缝渗漏</label></div>
 <div class="waterChart"></div>
 <div class="waterReadout"></div>
 <details class="waterForecast"><summary>比较 10 秒后的内渠水位</summary><div></div></details>
 <div class="waterNote" role="status"></div>
 <div class="drawingButtons"><button data-act="remove">抽一块</button><button data-act="insert">插一块</button><button data-act="tick">走一秒</button></div>
 <div class="drawingButtons"><button data-act="rise">涨水 500 L</button><button data-act="fall">退水 500 L</button></div>
 <div class="drawingButtons"><button class="primary" data-act="run">连续推演</button><button data-act="undo">退一步</button><button data-act="reset">重置水槽</button></div>
 <details class="waterPlan"></details>
 <details class="waterSkills"></details>
 <button data-act="adopt">只采用挡板布置</button>
 <div>两侧水池各 1 平方米。对照组保留起始挡板，涨退水同时作用于两组外河。切换渗漏或调整上方部件会重新计时。采用布置只更新挡板数量，推演水位不会带入上方剖面或施工。</div>
 </div>`
  const get = (q) => root.querySelector(q)
  const run = get('[data-act=run]'),
    message = get('.waterNote'),
    leak = get('input')
  let original, s, history, timer, undo, actions, overflow
  function stop() {
    clearInterval(timer)
    timer = null
    run.textContent = '连续推演'
  }
  function draw() {
    invalidate()
    clearPlan()
    const { actual, reference, boards, seconds } = s
    const next = flux(actual, boards, s.leaky)
    const diff = actual.inner - reference.inner
    const direction = next.outward === 0 ? '静水' : next.outward > 0 ? '向外排水' : '外水倒灌'
    const budget = trial(site, { ...original, boards })
    get('.waterLine b').textContent = seconds + ' 秒 · 挡板 ' + boards + ' 块 · 余木 ' + budget.wood
    get('.waterChart').innerHTML = chart(s, history)
    get('.waterReadout').textContent =
      direction +
      ' · 下秒越流 ' +
      next.spill +
      ' L，渗漏 ' +
      next.leak +
      ' L\n' +
      '内渠比对照 ' +
      sign(diff) +
      ' L · 总水量 ' +
      (actual.inner + actual.outer) +
      ' L\n' +
      '初始 ' +
      s.initial +
      ' L · 外河累计增减 ' +
      sign(s.exchange) +
      ' L'
    const labels = { remove: '抽一块', hold: '不动', insert: '插一块' }
    get('.waterForecast div').textContent =
      forecast(site, original, s)
        .map(
          (r) =>
            labels[r.action] +
            ' · ' +
            (r.reason ||
              metres(r.inner) +
                ' 米，' +
                (r.delta > 0
                  ? '流入 ' + r.delta + ' L'
                  : r.delta < 0
                    ? '排出 ' + -r.delta + ' L'
                    : '水量不变')),
        )
        .join('\n') + '\n从现在起，假设没有新的涨水或退水。'
    get('[data-act=undo]').disabled = !undo.length
    get('[data-act=adopt]').disabled = boards === s.original
    get('[data-act=remove]').disabled = boards === 0
    get('[data-act=insert]').disabled = boards === 6
  }
  function reset(parts) {
    stop()
    original = parts
    s = beginFlume(site, parts, leak.checked)
    history = [s]
    undo = []
    actions = []
    overflow = 0
    message.textContent = ''
    draw()
  }
  function advance(action) {
    message.textContent = ''
    try {
      const next = adjustFlume(site, original, s, action)
      if (actions.length >= draftActionLimit) overflow++
      else actions.push(action)
      undo = [...undo.slice(-59), history]
      s = next
      if (action === 'tick') history = [...history.slice(-60), s]
      else history = [...history.slice(0, -1), s]
      draw()
      if (
        timer &&
        !flux(s.actual, s.boards, s.leaky).outward &&
        !flux(s.reference, s.original, s.leaky).outward
      ) {
        stop()
        message.textContent = '两组水位都已稳定。'
      }
    } catch (e) {
      stop()
      message.textContent = e.message
    }
  }
  root.querySelectorAll('button').forEach(
    (b) =>
      (b.onclick = () => {
        const action = b.dataset.act
        if (action === 'undo') {
          stop()
          if (overflow) overflow--
          else actions.pop()
          history = undo.pop()
          s = history.at(-1)
          message.textContent = ''
          draw()
          return
        }
        if (action === 'reset') return reset(original)
        if (action === 'adopt') {
          const boards = s.boards,
            freed = boards < s.original
          stop()
          apply({ ...original, boards })
          message.textContent = freed
            ? '已抽出挡板。现在可以把余木铺到桥面上。'
            : '挡板已经插入，余木已更新。'
          return
        }
        if (action === 'run') {
          if (timer) return stop()
          timer = setInterval(() => advance('tick'), 1000)
          run.textContent = '暂停推演'
          return
        }
        if (action === 'tick') stop()
        advance(action)
      }),
  )
  leak.onchange = () => reset(original)
  root.ontoggle = () => {
    if (!root.open) stop()
  }
  root.closest('dialog').addEventListener('close', stop, { once: true })
  function restore(record, flow) {
    stop()
    leak.checked = record.leaky
    actions = [...record.actions]
    overflow = 0
    s = flow.state
    history = flow.history
    undo = flow.undo
    draw()
  }
  function record() {
    if (overflow) throw new Error('水渠记录超过 4096 步，请重置水槽再保存新试验。')
    return { leaky: s.leaky, actions: [...actions] }
  }
  const clearPlan = waterGuide(
    get('.waterPlan'),
    site,
    () => ({ parts: original, water: record() }),
    stop,
    restore,
  )
  const invalidate = waterNotebook(
    get('.waterSkills'),
    site,
    () => ({ parts: original, water: record() }),
    stop,
    restore,
  )
  return { reset, stop, restore, record, settings: () => ({ boards: s.boards, leaky: s.leaky }) }
}
