import { pierLab } from './pier-lab.js'
import { loadPanel } from './load-test.js'
import { freeLayout } from './free-layout.js'
import { draftsPanel } from './drafts-panel.js'
import { gateState } from './gate.js'
import { flumePanel } from './flume-panel.js'
import { commission } from './blueprints.js'
import { experimentGuide } from './guide.js'
import { notebook } from './notebook.js'
import { benchAt, firstTrial, trial, replaySites } from './workbench.js'
import { stationTitle } from './river.js'

// The two cuts share a stock of one-metre planks. Only validated numbers enter the diagram.
function section(p, t) {
  const rect = (x, y, w, h, color) =>
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" rx="1" fill="' +
    color +
    '"/>'
  const water = '#70bdc5',
    rock = '#657b75',
    wood = '#ad622a'
  const row = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
  const y = p.raised ? 40 : 62
  const unit = 24,
    left = 335 - (t.width * unit) / 2
  return (
    '<svg viewBox="0 0 488 130" role="img" aria-label="挡板和桥面的实时剖面">' +
    '<g fill="#375c51" font-size="13" text-anchor="middle"><text x="38" y="20">内渠</text><text x="138" y="20">外河</text><text x="335" y="20">桥面 ' +
    p.deck +
    ' / ' +
    t.width +
    ' 米</text></g>' +
    (t.flow === '静水'
      ? ''
      : '<path transform="translate(88 25) scale(' +
        (p.inner > p.outer ? 1 : -1) +
        ' 1)" d="M-17 0H17L10 -6M17 0L10 6" stroke="#177687" stroke-width="3" fill="none"/>') +
    rect(9, 108 - 12 * p.inner, 77, 12 * p.inner, water) +
    rect(90, 108 - 12 * p.outer, 77, 12 * p.outer, water) +
    rect(6, 108, 164, 9, rock) +
    row(p.boards, (i) => rect(77, 97 - i * 12, 22, 11, wood)) +
    '<path d="M183 10v110" stroke="#c4d4c7" stroke-dasharray="3 4"/>' +
    rect(left, 94, t.width * unit, 23, water) +
    rect(195, y, left - 195, 117 - y, rock) +
    rect(670 - left, y, left - 193, 117 - y, rock) +
    (p.pier ? rect(left + Math.floor(t.width / 2) * unit - 12, y, 24, 117 - y, rock) : '') +
    (p.beam ? rect(left - 3, y + 1, t.width * unit + 6, 7, '#734528') : '') +
    row(t.width, (i) => rect(left + i * unit, y - 10, 23, 10, i < p.deck ? wood : '#d8ded3')) +
    '</svg>'
  )
}
export function openBench(
  modal,
  world,
  scene,
  protect,
  build,
  { preset, testMass, goalText, limits } = {},
) {
  const site = benchAt(world)
  // A joint-specific plan belongs to the movable sample only. Do not let
  // generic bench edits, drafts or guides turn it into a central pier.
  const pierPreset = preset?.pierAt === undefined ? undefined : { ...preset, kg: testMass }
  const pierLimits = pierPreset ? limits : undefined
  if (pierPreset) {
    preset = undefined
    limits = undefined
    testMass = undefined
  }
  let parts = preset ?? firstTrial(site),
    pinned,
    targetKg
  modal('部件实验台', '')
  const root = document.createElement('section')
  root.className = 'bench drawings'
  document.getElementById('content').append(root)
  root.innerHTML = `
 <div class="benchHead"><b></b><span></span></div>
 <div class="cut"></div>
 <div class="benchSliders"></div>
 <div class="benchParts"></div>
 <div class="benchStatus" aria-live="polite"></div>
 <div class="benchCompare" hidden></div>
 <div class="drawingButtons"><button>记下对照</button><button>还原对照</button><button>重来</button></div>
 <details class="pierLab"></details>
 <details class="drafts"></details>
 <details class="flume"></details>
 <details class="commission"><summary>把试搭方案建到河谷</summary><div></div><button class="primary">确认建桥</button></details>
 <details class="guide"></details>
 <details class="notebook"></details>
 <details class="replay"><summary>换一处河段，方案还管用吗？</summary>
 <p>保留挡板、连接方式和总库存，按河宽调整桥面板数量。每处独立复验。</p>
 <div></div></details>
 <details><summary>怎么玩 · 仅模拟，不扣库存</summary>
 把 1 米长的木板横插在试验渠的石槽里，或平铺在桥面上。两侧水位不同，较高一侧超过挡板时才会漫流。每块板增高 0.5 米。试试先抽板，再把它铺到桥上。<br>
 石槽用 2 石，桥台用 4 石。加梁用 2 木，承重翻倍。加墩用 4 石，缩短最长跨度，但占用 1 米航道。垫高用 2 石，净空增加 1 米。<br>
 游戏载荷为 2400 除以最长跨度并向下取整，行人需 80 kg，货车需 1200 kg。小船需 3 米宽、1.5 米高的桥洞。本实验只测桥洞，忽略上游水门。关闭后只保留已保存的记录。
 </details>`
  const get = (s) => root.querySelector(s)
  const [pin, restore, reset] = get('.drawingButtons').querySelectorAll('button')
  const water = flumePanel(get('.flume'), site, update)
  draftsPanel(
    get('.drafts'),
    site,
    () => ({ parts, pinned, water: water.record(), load: load.snapshot(limits) }),
    (draft) => {
      limits = draft.load?.enabled ? draft.load : undefined
      guide.reset(limits)
      load.restore(draft.load)
      pinned = draft.pinned
      update(draft.parts)
      water.restore(draft.water, draft.flow)
      get('.flume').open = !!draft.water.actions.length
    },
    () => ({ parts, ...water.settings() }),
  )
  const guide = experimentGuide(
    get('.guide'),
    site,
    () => parts,
    (next, kg, nextLimits) => {
      if (kg !== undefined) limits = nextLimits
      pinned = { ...parts }
      update(next)
      if (kg !== undefined) load.setGoal(kg)
    },
    () => targetKg,
    (sample) => {
      water.stop()
      pier.loadSample(sample)
    },
  )
  const showLessons = notebook(
    get('.notebook'),
    site,
    (parts) => update(parts),
    () => targetKg,
  )
  const dialog = root.closest('dialog')
  const canvas = document.getElementById('valley')
  const stage = document.createElement('div')
  stage.className = 'benchStage'
  stage.hidden = true
  stage.innerHTML =
    '<div class="stageViews"><button>斜视</button><button>俯视</button><button>侧视</button></div><div class="stageHint">仅预览桥梁 · 拖动旋转，滚轮缩放</div>'
  get('.cut').before(stage)
  const toggle = document.createElement('button')
  toggle.className = 'stageToggle'
  toggle.textContent = '三维试搭'
  toggle.disabled = !scene
  const place = document.createElement('button')
  place.textContent = '自由摆放'
  place.className = 'placeToggle'
  place.onclick = () => {
    water.stop()
    freeLayout(
      root,
      site,
      parts,
      (next) => {
        pinned ??= { ...parts }
        update(next)
      },
      place,
      water.settings().leaky,
    )
  }
  get('.benchHead').append(place, toggle)
  const controls = document.createElement('div')
  controls.className = 'drawingButtons stageProbes'
  controls.hidden = true
  const probes = {}
  for (const [mode, label] of [
    ['walk', '试走'],
    ['cart', '试车'],
    ['boat', '试航'],
  ]) {
    const btn = document.createElement('button')
    btn.textContent = label
    btn.onclick = () => scene.probe(mode)
    controls.append(btn)
    probes[mode] = btn
  }
  stage
    .querySelectorAll('button')
    .forEach((b, i) => (b.onclick = () => scene.angle(['orbit', 'top', 'side'][i])))
  get('.benchStatus').after(controls)
  function displayModel(t) {
    scene.stage(parts, t)
    for (const [mode, btn] of Object.entries(probes)) btn.disabled = !t[mode]
    get('.stageHint').textContent = !t.walk
      ? '虚线表示缺板 · 拖动旋转'
      : (t.boat ? '浅绿' : '橙色') +
        '虚线为 3 米航道 · ' +
        (t.boat ? '可通船' : t.channel < 3 ? '航道不足' : '净空不足')
  }
  function leave() {
    if (stage.hidden) return
    document.getElementById('world').prepend(canvas)
    dialog.classList.remove('modelView')
    stage.hidden = controls.hidden = true
    if (root.classList.contains('pierView')) {
      root.classList.remove('pierView')
      pier.refresh()
    }
    toggle.textContent = '三维试搭'
    document.getElementById('dialogTitle').textContent = '部件实验台'
    scene.leaveStage()
    dialog.scrollTop = 0
  }
  const pier = pierLab(
    get('.pierLab'),
    site,
    scene,
    () => enter(true),
    () => root.classList.contains('pierView'),
    { world, preset: pierPreset, limits: pierLimits, build: finishBuild },
  )
  toggle.onclick = () => (stage.hidden ? enter(false) : leave())
  function enter(moving) {
    water.stop()
    dialog.classList.add('modelView')
    stage.hidden = controls.hidden = false
    stage.prepend(canvas)
    toggle.textContent = '返回剖面'
    document.getElementById('dialogTitle').textContent = '三维试搭 · 不改变河谷'
    dialog.scrollTop = 0
    if (moving) {
      root.classList.add('pierView')
      document.getElementById('dialogTitle').textContent = '三维移墩 · 独立样桥'
      get('.stageHint').textContent = '拖动旋转 · 虚线标出 3 米航道'
      pier.refresh()
    } else displayModel(trial(site, parts))
  }
  const onCancel = (e) => {
    if (!stage.hidden) {
      e.preventDefault()
      leave()
    }
  }
  // Repeated native dialog cancellations may be non-cancelable in Chromium.
  const keydown = (event) => {
    if (event.key === 'Escape' && !stage.hidden) onCancel(event)
  }
  dialog.addEventListener('keydown', keydown)
  dialog.addEventListener('cancel', onCancel)
  dialog.addEventListener(
    'close',
    () => {
      dialog.removeEventListener('keydown', keydown)
      dialog.removeEventListener('cancel', onCancel)
      leave()
    },
    { once: true },
  )
  const load = loadPanel(
    root,
    scene
      ? (kg) => {
          if (stage.hidden) toggle.click()
          scene.probe('load', kg)
          dialog.scrollTop = 0
        }
      : null,
    testMass,
    () => {
      if (!stage.hidden) scene.probe(null)
    },
    (kg) => {
      if (Object.is(kg, targetKg)) return
      targetKg = kg
      budget()
      guide.clear()
      showLessons(pinned, parts)
    },
  )
  get('.pierLab').before(get('.loadLab'))
  const width = trial(site, parts).width
  get('b').textContent = stationTitle(site.station) + ' · ' + width + ' 米'
  const fields = []
  for (const [key, label, max] of [
    ['boards', '挡板', 6],
    ['deck', '桥面', width],
    ['inner', '内水', 6],
    ['outer', '外水', 6],
    ['beam', '加梁'],
    ['pier', '加墩'],
    ['raised', '垫高'],
  ]) {
    const wrap = document.createElement('label')
    const input = document.createElement('input')
    input.setAttribute('aria-label', label)
    input.type = max ? 'range' : 'checkbox'
    if (max) {
      input.min = 0
      input.max = max
    }
    const out = document.createElement('span')
    wrap.append(label, input, out)
    get(max ? '.benchSliders' : '.benchParts').append(wrap)
    fields.push(() => {
      if (max) {
        input.value = parts[key]
        out.textContent = key === 'inner' || key === 'outer' ? parts[key] / 2 + ' m' : parts[key] + ' 块'
      } else input.checked = parts[key]
    })
    input.oninput = () => update({ ...parts, [key]: max ? input.valueAsNumber : input.checked })
  }
  function summary(t) {
    return [
      t.flow,
      t.walk ? '行人可过' : '未合龙',
      t.cart ? '标准货车可过' : '标准货车受阻',
      t.boat ? '可通船' : '船只未通过',
    ].join(' · ')
  }
  function budget() {
    const text = get('.commission div'),
      button = get('.commission button')
    button.hidden = true
    try {
      const info = commission(world, parts, protect, targetKg, limits)
      if (info.reason) {
        text.textContent = info.reason
        return
      }
      const { recipe, steps, world: after } = info
      text.textContent =
        (targetKg !== undefined
          ? '试载 ' +
            targetKg +
            ' kg' +
            (limits?.boat ? '、通船' : '') +
            (limits?.noPier ? '、不设墩' : '') +
            (limits?.noBeam ? '、不加梁' : '') +
            ' 已通过。'
          : '') +
        '将按当前桥址建造 ' +
        recipe.wood +
        ' 木 / ' +
        recipe.stone +
        ' 石的部件桥。' +
        '本次 ' +
        steps.length +
        ' 步，消耗旧木 ' +
        Math.max(0, world.salvage - after.salvage) +
        '、石料 ' +
        (world.stone - after.stone) +
        '，采伐 ' +
        (world.forest - after.forest) +
        '。' +
        '只建桥，试验渠、挡板和水位不带入河谷。' +
        (recipe.boat && gateState(world).closed ? '上游水门关闭，仍需开闸才能全程通航。' : '')
      button.hidden = false
    } catch (e) {
      text.textContent = e.message
    }
  }
  get('.commission button').onclick = () => {
    const info = commission(world, parts, protect, targetKg, limits)
    if (info.reason) return budget()
    finishBuild(info)
  }
  function finishBuild(info) {
    water.stop()
    leave()
    dialog.close()
    build(info)
  }
  function update(next) {
    let t,
      note = ''
    try {
      t = trial(site, next)
      parts = next
    } catch (e) {
      note = e.message
      t = trial(site, parts)
    }
    if (!stage.hidden) displayModel(t)
    fields.forEach((fn) => fn())
    get('.benchHead span').textContent = '余 ' + t.wood + ' 木 / ' + t.stone + ' 石'
    get('.cut').innerHTML = section(parts, t)
    const status = get('.benchStatus')
    status.classList.toggle('warning', !!note)
    const reasons = []
    if (!t.walk) reasons.push('桥面还差 ' + (width - parts.deck) + ' 块板')
    else {
      reasons.push('承重 ' + t.load + ' kg' + (t.cart ? '' : '，货车需 1200 kg'))
      if (t.clearance < 1.5) reasons.push('净空缺 0.5 米')
      if (t.channel < 3) reasons.push('航道太窄')
    }
    status.textContent = (note ? note + '\n' : '') + summary(t) + '\n' + reasons.join(' · ')
    const results = replaySites(site, parts)
    const base = pinned && trial(site, pinned)
    load.update(t, base, results)
    get('.replay div').textContent = results.length
      ? results
          .map((result) => {
            const effect = result.missing
              ? '缺 ' + result.missing + ' 块板'
              : result.load +
                ' kg · ' +
                (result.cart ? '可通车' : '限行人') +
                ' · ' +
                (result.boat ? '可通船' : '船受阻')
            return stationTitle(result.station) + ' · ' + result.width + ' 米　' + effect
          })
          .join('\n')
      : '先铺满当前桥面，再比较各地的承重和通航结果。'
    if (!note) water.reset(parts)
    budget()
    guide.clear()
    showLessons(pinned, parts)
    restore.disabled = !pinned
    const compare = get('.benchCompare')
    compare.hidden = !pinned
    if (pinned) {
      const diff = t.load - base.load
      compare.textContent =
        '对照 · ' +
        summary(base) +
        '\n原承重 ' +
        base.load +
        ' kg，本次 ' +
        (diff > 0 ? '+' : '') +
        diff +
        ' kg'
    }
  }
  pin.onclick = () => {
    pinned = { ...parts }
    update(parts)
  }
  restore.onclick = () => update(pinned)
  reset.onclick = () => {
    pinned = null
    update(firstTrial(site))
  }
  update(parts)
  if (limits) {
    guide.reset(limits)
    load.setGoal(testMass)
  }
  if (goalText) guide.preview(goalText)
  if (pierPreset) get('.pierLab').scrollIntoView({ block: 'start' })
}
