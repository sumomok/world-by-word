import { towns } from './towns.js'
import { looks } from './town-plan.js'
import { portrait } from './town-portrait.js'
import { exportGLB } from './town-kit.js'

const frame = `
 <div class="studyBar">
  <div class="studioBrand"><i data-lucide="box"></i> 模型展厅</div>
  <div class="slide">
   <select id="region" aria-label="选择场景"></select>
   <button id="prev" title="上一栋"><i data-lucide="chevron-left"></i></button>
   <select id="sample" aria-label="选择建筑"></select>
   <button id="next" title="下一栋"><i data-lucide="chevron-right"></i></button>
   <small id="counter"></small>
  </div>
  <button id="exitStudio" title="关闭展厅" autofocus><i data-lucide="x"></i></button>
 </div>
 <div class="studyLooks">
  <div id="studyStyles" aria-label="选用风格"></div>
  <button id="compare"><i data-lucide="columns-3"></i>三风格对照</button>
 </div>
 <div id="turntable">
  <canvas aria-label="拖动旋转，滚轮或双指缩放三维模型"></canvas>
  <div class="sampleLabels" aria-live="polite"></div>
  <button id="markPair" hidden></button>
  <div id="motionTools" hidden>
    <button id="runMotion" aria-pressed="false" title="播放或暂停机械运转"><i data-lucide="play"></i><i data-lucide="pause"></i><span>运转</span></button>
    <input id="motionTime" aria-label="运转时间，单位为秒" title="拖动查看机构位置" type="range" min="0" max="20" step=".01" value="0">
    <button id="slowMotion" aria-pressed="false" title="四分之一速度" aria-label="慢放到四分之一速度">¼×</button>
    <button id="clipMotion" title="导出含运转动画的单栋 GLB"><i data-lucide="download"></i>动画 GLB</button>
  </div>
 </div>
 <div class="studyTools">
   <div class="studyCamera">
     <button id="isometric" title="恢复初始视角"><i data-lucide="scan"></i>复位</button>
     <button id="front">正面</button><button id="rear">背面</button><button id="overhead">俯视</button>
     <button id="smaller" title="缩小模型"><i data-lucide="minus"></i></button>
     <button id="bigger" title="放大模型"><i data-lucide="plus"></i></button>
     <button id="dusk" aria-pressed="false" title="黄昏灯光"><i data-lucide="sunset"></i><span>黄昏</span></button>
     <button id="night" aria-pressed="false" title="夜间灯光"><i data-lucide="moon"></i><span>夜景</span></button>
   </div>
   <small class="helpRotate">拖动旋转 · 右键平移 · 滚轮缩放</small>
   <div id="finishing">
     <small>变体</small>
     <div id="variants"></div>
     <label title="指定装饰色"><input type="color" aria-label="装饰色" id="tint" /></label>
     <button id="untint" title="恢复原配色"><i data-lucide="rotate-ccw"></i></button>
   </div>
 </div>
 <div class="studyBottom">
  <div class="studyName"><b id="studyName"></b><small id="studyInfo"></small></div>
  <div class="studyFiles">
    <button id="picture" title="导出当前高清图片"><i data-lucide="camera"></i>PNG</button>
    <button id="blueprint" title="导出单栋图纸">JSON</button>
    <button id="binary" title="导出选用风格的单栋模型"><i data-lucide="download"></i>GLB</button>
    <button id="bring" title="切换全景风格，再选地块试放">试放到沙盘<i data-lucide="arrow-up-right"></i></button>
  </div>
 </div>
 <div id="studyError" role="alert" hidden></div>`

function choice(text, handler) {
  const b = document.createElement('button')
  b.textContent = text
  b.onclick = handler
  return b
}

export function openStudio({
  town,
  first,
  data,
  look,
  phase = 'day',
  compare,
  play = false,
  crossing,
  fixtures,
  download,
  updateAddress,
  use,
  place,
}) {
  const dialog = document.createElement('dialog')
  dialog.id = 'studio'
  dialog.setAttribute('aria-label', '模型展厅')
  dialog.innerHTML = frame
  document.body.append(dialog)
  const find = (s) => dialog.querySelector(s)
  const $ = (id) => find('#' + id)
  if (fixtures) {
    dialog.setAttribute('aria-label', '联动街景展厅')
    find('.studioBrand').textContent = '联动街景'
    for (const id of ['region', 'blueprint', 'bring']) $(id).hidden = true
    $('binary').title = '按原尺寸导出当前街景设施'
    $('clipMotion').title = '导出当前街景设施的循环动画'
    $('sample').setAttribute('aria-label', '选择街景设施')
    $('prev').title = '上一件'
    $('next').title = '下一件'
    if (fixtures.length === 1) $('next').hidden = $('prev').hidden = true
  }
  const collection = () => fixtures ?? town.buildings
  const table = $('turntable')
  const observer = new ResizeObserver(() => {
    table.classList.toggle('stack', table.clientWidth < 710 && table.clientHeight > table.clientWidth)
  })
  observer.observe(table)
  let view
  dialog.onclose = () => {
    observer.disconnect()
    view?.dispose()
    dialog.remove()
  }
  // The native close event runs on a later task. Restore the map URL now,
  // before a quick reload or a second gallery open can race that event.
  function exitStudio() {
    updateAddress()
    dialog.close()
  }
  dialog.oncancel = () => updateAddress()
  $('exitStudio').onclick = exitStudio
  dialog.showModal()
  function error(e) {
    $('studyError').hidden = false
    $('studyError').textContent = e.message
  }
  try {
    view = portrait(find('canvas'))
  } catch (e) {
    error(e)
    return
  }
  view.lighting(phase)
  const ids = Object.keys(looks)
  let part,
    playing = false,
    slow = false
  function run(play, time) {
    playing = play
    $('runMotion').setAttribute('aria-pressed', String(play))
    $('runMotion').querySelector('span').textContent = play ? '暂停' : '运转'
    view.motion(play ? (slow ? 0.25 : 1) : 0, time, (t) => {
      $('motionTime').value = String(t)
    })
  }
  $('runMotion').onclick = () => run(!playing)
  $('motionTime').oninput = () => run(false, $('motionTime').valueAsNumber)
  $('slowMotion').onclick = () => {
    slow = !slow
    $('slowMotion').setAttribute('aria-pressed', String(slow))
    if (playing) run(true)
  }
  const choices = new Map()
  function current() {
    return collection().find((b) => b.id === $('sample').value)
  }
  function label() {
    for (const id of ['dusk', 'night']) $(id).setAttribute('aria-pressed', String(phase === id))
    updateAddress(town.id, {
      time: phase,
      style: look,
      model: current().form,
      ...(compare ? { compare: '1' } : {}),
    })
    for (const [id, btn] of choices) btn.setAttribute('aria-pressed', String(id === look))
    $('motionTools').hidden = !view.movable()
    $('clipMotion').hidden = !view.movable(look)
    $('compare').setAttribute('aria-pressed', String(compare))
    $('studyName').textContent = current().name + ' · ' + looks[look]
    $('studyInfo').textContent = part.rotors?.length
      ? part.rotors
          .map((r) => r.axis.toUpperCase() + ' 轴 ' + (r.rpm > 0 ? '+' : '') + r.rpm + ' rpm')
          .join(' · ')
      : part.replace
        ? '手工图纸 · 自定义模型'
        : current().effect
    for (const btn of find('.sampleLabels').children)
      btn.setAttribute('aria-pressed', String(btn.dataset.style === look))
  }
  const measuredStyle = look
  const fit = !!crossing?.pointsCm
  let marked = !!crossing
  $('markPair').onclick = () => {
    const time = $('motionTime').valueAsNumber
    marked = !marked
    update()
    if (view.movable()) run(false, time)
  }
  function update() {
    $('studyError').hidden = true
    const styles = compare ? ids : [look]
    const specimen = { ...current(), ...part }
    const show =
      crossing &&
      part.id === first.id &&
      (fit
        ? !compare &&
          look === measuredStyle &&
          (part.variant ?? 0) === (data?.variant ?? first.variant ?? 0)
        : part.rotors)
    $('markPair').hidden = !show
    if (show) {
      const [a, b] = crossing.parts
      $('markPair').textContent = fit
        ? (marked ? '还原' : '间隙') + ' · ' + crossing.gapCm + ' cm'
        : (marked ? '还原配色' : '标出构件') + ' · ' + a + ' / ' + b
      $('markPair').setAttribute('aria-pressed', String(marked))
      // Only the specimen receives a temporary paint overlay. The blueprint
      // and GLB continue to use the author's materials and original colours.
      if (marked) {
        specimen.replace = !fit || b !== 'base'
        specimen.emphasis = true
        if (fit) {
          specimen.gap = crossing.pointsCm
          // A contact measurement is valid only in the audited rest pose.
          delete specimen.rotors
        }
        specimen.parts = part.parts.map((row, i) => {
          const changed = [...row]
          const detached = fit ? crossing.component.includes(i + 1) : i + 1 === a
          changed[1] = detached ? '#ff3154' : i + 1 === b ? '#14e7ff' : '#536871'
          changed[8] = detached ? 'glass' : i + 1 === b ? 'paint' : 'plaster'
          return changed
        })
      }
    }
    const resume = fixtures && playing
    const time = fixtures && $('motionTime').valueAsNumber
    const counts = view.load(town.id, specimen, styles)
    playing = false
    $('runMotion').setAttribute('aria-pressed', 'false')
    $('runMotion').querySelector('span').textContent = '运转'
    $('motionTime').value = '0'
    const labels = styles.map((id, i) => {
      const b = choice(looks[id], () => select(id))
      b.dataset.style = id
      const count = document.createElement('span')
      count.textContent = counts[i].toLocaleString('zh-CN') + ' 三角面'
      if (view.movable(id)) count.textContent += ' · 可动'
      b.append(count)
      return b
    })
    find('.sampleLabels').replaceChildren(...labels)
    $('tint').value = part.accent ?? '#ba713e'
    $('untint').disabled = !part.accent
    $('finishing').hidden = !!fixtures || !!part.replace
    for (const [i, b] of Array.from($('variants').children).entries())
      b.setAttribute('aria-pressed', String(i === part.variant))
    label()
    if (show && marked && fit)
      $('studyInfo').textContent =
        '第 ' + crossing.from + ' 件 → ' + crossing.targetName + ' · ' + crossing.gapCm + ' cm'
    if (show && view.movable()) run(false, crossing.firstSeconds)
    if (fixtures && view.movable()) run(!!resume, time)
  }
  function select(id) {
    look = id
    if (compare) label()
    else update()
  }
  function change() {
    const b = current()
    part = { id: b.id, variant: b.variant }
    if (b.id === first.id && data) {
      for (const field of ['turn', 'variant', 'accent', 'parts', 'replace', 'rotors'])
        if (data[field] !== undefined) part[field] = data[field]
    }
    $('counter').textContent =
      String($('sample').selectedIndex + 1).padStart(2, '0') + ' / ' + collection().length
    view.camera()
    update()
  }
  function region(t, form) {
    town = t
    const list = $('sample')
    list.replaceChildren()
    const categories = new Map()
    for (const b of collection()) {
      if (!categories.has(b.category)) {
        const group = document.createElement('optgroup')
        group.label = b.category
        list.append(group)
        categories.set(b.category, group)
      }
      const name =
        fixtures && fixtures.some((other) => other !== b && other.name === b.name)
          ? b.name + ' ' + b.id.split('-').slice(0, 2).join('/')
          : b.name
      categories.get(b.category).append(new Option(name, b.id))
    }
    list.value = fixtures
      ? first.id
      : (t.buildings.find((b) => b.form === form)?.id ?? t.buildings[0].id)
    change()
  }
  for (const id of ids) {
    const b = choice(looks[id], () => select(id))
    b.dataset.style = id
    choices.set(id, b)
    $('studyStyles').append(b)
  }
  for (const i of [0, 1, 2, 3]) {
    $('variants').append(
      choice(String(i + 1), () => {
        part.variant = i
        update()
      }),
    )
  }
  $('tint').onchange = () => {
    part.accent = $('tint').value
    update()
  }
  $('untint').onclick = () => {
    delete part.accent
    update()
  }
  for (const t of towns) $('region').add(new Option(t.name, t.id))
  $('region').value = town.id
  $('region').onchange = () => region(towns[$('region').selectedIndex], current().form)
  $('sample').onchange = change
  function step(n) {
    const list = $('sample')
    list.selectedIndex = (list.selectedIndex + n + list.length) % list.length
    change()
  }
  $('prev').onclick = () => step(-1)
  $('next').onclick = () => step(1)
  dialog.onkeydown = (e) => {
    if (e.target.matches('select,input') || e.altKey || e.metaKey || e.ctrlKey) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      step(e.key === 'ArrowLeft' ? -1 : 1)
    }
  }
  $('compare').onclick = () => {
    compare = !compare
    update()
  }
  for (const id of ['dusk', 'night'])
    $(id).onclick = () => {
      phase = phase === id ? 'day' : id
      view.lighting(phase)
      label()
    }
  $('isometric').onclick = () => view.camera()
  $('front').onclick = () => view.camera(0, 0.07)
  $('rear').onclick = () => view.camera(Math.PI, 0.1)
  $('overhead').onclick = () => view.camera(0, 1.565)
  $('bigger').onclick = () => view.scale(1.22)
  $('smaller').onclick = () => view.scale(1 / 1.22)
  function plan() {
    return { version: 1, theme: town.id, style: look, buildings: [{ ...part, x: 3, z: 3 }] }
  }
  const name = () =>
    fixtures
      ? town.id + '-street-' + part.id + '-' + look
      : part.id + '-' + look + '-v' + (part.variant + 1)
  $('picture').onclick = () => {
    try {
      const bytes = atob(view.capture().split(',')[1])
      const buffer = new Uint8Array(bytes.length)
      for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i)
      download(buffer, 'image/png', name() + (compare ? '-compare' : '') + '.png')
    } catch (e) {
      error(e)
    }
  }
  $('blueprint').onclick = () =>
    download(JSON.stringify(plan(), null, 2), 'application/json', name() + '.json')
  async function saveModel(animated) {
    const button = $(animated ? 'clipMotion' : 'binary')
    button.disabled = true
    const filename = name() + (animated ? '-motion' : '') + '.glb'
    try {
      const fixture = current().fixture
      const bytes = fixture
        ? await exportGLB(
            town,
            { style: look, buildings: [] },
            { animated, streets: [fixture.site], streetSide: fixture.side },
          )
        : await exportGLB(town, plan(), { animated })
      download(bytes, 'model/gltf-binary', filename)
    } catch (e) {
      error(e)
    } finally {
      button.disabled = false
    }
  }
  $('binary').onclick = () => saveModel(false)
  $('clipMotion').onclick = () => saveModel(true)
  if (place) {
    const preview = choice('试放沙盘', () => {
      exitStudio()
      place(look, part, town, phase)
    })
    preview.id = 'tryBoard'
    preview.title = '带入当前配色、变体和光照，选址并确认后才会建造'
    $('bring').after(preview)
  }
  $('bring').onclick = () => {
    exitStudio()
    use(look, part, town, phase)
  }
  window.lucide?.createIcons()
  region(town, first.form)
  if (play && view.movable()) run(true, 0)
}
