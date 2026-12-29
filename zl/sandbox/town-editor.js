import { portrait } from './town-portrait.js'
import { looks, shapes, partCatalog, partExample, finishes } from './town-plan.js'
import { revisions, revisionSource } from './town-revision.js'

export const materialNames = {
  wood: '木材',
  stone: '石料',
  plaster: '灰泥',
  tile: '瓦片',
  metal: '金属',
  glass: '玻璃',
  window: '窗光',
  glow: '灯带',
  fabric: '织物',
  leaf: '枝叶',
  water: '水面',
  snow: '积雪',
  ceramic: '陶瓷',
  rubber: '橡胶',
  paint: '烤漆',
}

const layout = `
<section class="peStage">
  <div class="pePhoto">
    <canvas id="peCanvas" aria-label="轻点选件，拖动旋转，滚轮或双指缩放"></canvas>
    <div class="peBadge"><span id="peStyle"></span><b id="peSummary"></b></div>
    <div id="peHint">轻点选件 · 拖动旋转 · 滚轮或双指缩放</div>
  </div>
  <div class="peViews">
    <button id="peHome">复位</button><button id="peFront">正面</button><button id="peBack">背面</button>
    <button id="peNight">夜景</button><button id="peSolo">只看此件</button>
  </div>
</section>
<section class="pePanel">
  <div class="peTarget">
    <select id="peSite" aria-label="建筑地块"></select>
    <select id="pePart" aria-label="构件序号"></select>
  </div>
  <div id="peFields">
    <div class="peFinish">
      <label>形状<select id="peShape"></select></label>
      <label>材质<select id="peFinish"></select></label>
      <label>颜色<input type="color" id="pePaint"></label>
    </div>
    <div class="peHead"><strong>位置与尺寸</strong><small>局部坐标 · 厘米</small></div>
    <div id="peNumbers"></div>
    <div class="peCommands">
      <label>转角 <input type="number" id="peAngle" min="-360" max="360" step="1" required> °</label>
      <button id="peCopy" title="原位复制，之后可调整坐标">复制</button>
      <button id="peRemove">移除</button>
    </div>
  </div>
  <div id="peEmpty">选一种构件加到原建筑上，再调整位置和大小。原模型会作为整体保留。</div>
  <div class="peAdd"><select id="peKind" aria-label="新增构件类型"></select><button id="peAdd">添加构件</button></div>
  <small id="peBinding"></small>
</section>
<footer class="peBottom">
  <div id="peError" role="alert" hidden></div>
  <div class="peActions">
    <button id="peUndo" title="撤销编辑">撤销</button>
    <button id="peRedo" title="重做编辑">重做</button>
    <button id="peMore" hidden>更多 ↓</button>
    <small id="peNotice"></small>
    <button id="pePreview" class="primary">预览图纸</button>
  </div>
</footer>`

export function openEditor({
  town,
  style,
  phase,
  plan,
  source,
  site,
  index,
  trial,
  check,
  showDialog,
  apply,
}) {
  const root = document.createElement('div')
  root.className = 'partEditor'
  root.innerHTML = layout
  const $ = (name) => root.querySelector('#pe' + name)
  const history = revisions(plan, check)
  const getBuilding = () => history.current.plan.buildings[history.current.site]
  if (site >= 0) history.select(site, plan.buildings[site].parts ? (index ?? 0) : -1)
  if (trial) history.revise({ kind: 'land', building: trial.building })
  const landed = trial ? history.current.plan : null
  let isolate = false,
    lighting = phase,
    invalid = false,
    session = null,
    frame = 0,
    rendered
  const panel = root.querySelector('.pePanel')
  const atEnd = () => panel.scrollHeight - panel.clientHeight - panel.scrollTop < 2
  const showScroll = () => {
    $('More').hidden = panel.scrollHeight <= panel.clientHeight + 1
    $('More').textContent = atEnd() ? '上方 ↑' : '更多 ↓'
  }
  panel.onscroll = showScroll
  $('More').onclick = () => {
    panel.scrollTop = atEnd() ? 0 : panel.scrollTop + Math.max(72, panel.clientHeight - 32)
  }
  const view = portrait($('Canvas'), (index) => {
    if (!invalid && !isolate) select(history.current.site, index)
  })
  $('Style').textContent = looks[style]
  const entry = (b) => town.buildings.find((t) => t.id === b.id)
  for (const [i, b] of plan.buildings.entries()) {
    $('Site').add(new Option('ABCDEFG'[b.x] + (b.z + 1) + ' · ' + entry(b).name, i))
  }
  for (const kind of shapes)
    for (const key of ['Kind', 'Shape']) $(key).add(new Option(partCatalog[kind][0], kind))
  $('Kind').value = 'door'
  $('Finish').add(new Option('自动', ''))
  for (const mat of finishes) $('Finish').add(new Option(materialNames[mat], mat))
  const numbers = []
  for (const [i, title] of ['中心 X', '底高 Y', '中心 Z', '宽度', '高度', '进深'].entries()) {
    const label = document.createElement('label')
    label.textContent = title
    const input = document.createElement('input')
    input.type = 'number'
    input.id = 'pe' + ['X', 'Y', 'Z', 'W', 'H', 'D'][i]
    input.min = i > 2 ? 1 : i === 1 ? 0 : -130
    input.max = i > 2 ? (i === 4 ? 450 : 368) : i === 1 ? 449 : 130
    input.step = 1
    input.required = true
    label.append(input)
    $('Numbers').append(label)
    numbers.push(input)
  }
  function paint() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (!root.isConnected || !root.closest('dialog')?.open) return
      showScroll()
      const b = getBuilding()
      if (b !== rendered) {
        view.load(town.id, { ...entry(b), ...b }, [style])
        rendered = b
      }
      if (b.parts) view.select(history.current.index, isolate)
    })
  }
  function camera(angle) {
    const offset = ((getBuilding().turn ?? 0) * Math.PI) / 2
    if (angle === undefined) view.camera(0.56 + offset)
    else view.camera(angle + offset, 0.035)
  }
  function light() {
    view.lighting(lighting)
    $('Night').setAttribute('aria-pressed', String(lighting === 'night'))
  }
  $('Home').onclick = () => camera()
  $('Front').onclick = () => camera(0)
  $('Back').onclick = () => camera(Math.PI)
  $('Night').onclick = () => {
    lighting = lighting === 'night' ? 'day' : 'night'
    light()
  }
  $('Solo').onclick = () => {
    isolate = !isolate
    camera()
    refresh()
  }

  function refresh() {
    const b = getBuilding()
    const parts = b.parts ?? []
    const i = history.current.index
    const row = parts[i]
    const count = parts.length
    const total = history.current.plan.buildings.reduce((sum, b) => sum + (b.parts?.length ?? 0), 0)
    const full = count >= 48 || total >= 384
    const axis = b.rotors?.find((r) => r.parts.includes(i + 1))
    $('Summary').textContent = count + ' / 48 件'
    $('Solo').setAttribute('aria-pressed', String(isolate))
    $('Solo').textContent = isolate ? '看整栋' : '只看此件'
    $('Solo').disabled = !row
    $('Part').disabled = invalid || !row
    $('Site').disabled = invalid || plan.buildings.length === 1
    $('Add').disabled = $('Copy').disabled = full || invalid
    $('Add').title = full ? '已达构件上限，请先移除一件' : '按图册默认尺寸加入'
    $('Remove').disabled = invalid || (count === 1 && b.replace)
    $('Undo').disabled = !invalid && !history.canUndo
    $('Undo').textContent = invalid ? '还原' : '撤销'
    $('Redo').disabled = invalid || !history.canRedo
    $('Preview').disabled = invalid || !history.canUndo
    $('Notice').textContent = source.buildings.some((b) => b.design)
      ? '修改过的建筑将展开为构件'
      : '应用图纸后才会保存'
    $('Binding').textContent = axis
      ? axis.axis.toUpperCase() +
        ' 轴 · ' +
        axis.rpm +
        ' rpm · ' +
        (axis.parts.length === 1 ? '移除此件也会移除转轴' : '复制件跟随原轴转动')
      : full
        ? '已达构件上限，移除后可新增。'
        : '正面朝 +Z，转角绕 Y 轴。'
    if (landed && history.current.plan === landed && site === history.current.site) {
      $('Summary').textContent =
        '已接地 · ' + trial.issue.parts.length + ' 件 ↓' + trial.issue.drop.cm + ' cm'
      $('Binding').textContent =
        '第 ' +
        trial.issue.parts.join('、') +
        ' 件已下移 ' +
        trial.issue.drop.cm +
        ' cm，复检已接地。可撤销。'
    }
    $('Hint').textContent = invalid
      ? '预览保留最后一次有效结果'
      : row
        ? '#' +
          (i + 1) +
          ' ' +
          partCatalog[row[0]][0] +
          ' · ' +
          (isolate ? '拖动旋转 · 滚轮或双指缩放' : '轻点选件 · 拖动旋转')
        : '拖动旋转 · 滚轮或双指缩放'
    paint()
  }
  function sync() {
    invalid = false
    session = null
    $('Error').hidden = true
    const { site, index } = history.current
    const b = getBuilding()
    $('Site').value = site
    const row = b.parts?.[index]
    $('Fields').hidden = !row
    $('Empty').hidden = !!row
    $('Part').replaceChildren()
    for (const [i, [kind]] of (b.parts ?? []).entries())
      $('Part').add(new Option(i + 1 + ' · ' + partCatalog[kind][0], i))
    if (row) {
      $('Part').value = index
      $('Shape').value = row[0]
      $('Paint').value = row[1]
      $('Finish').value = row[8] ?? ''
      $('Angle').value = row[9] ?? 0
      numbers.forEach((n, i) => (n.value = row[2 + i]))
    } else {
      $('Part').add(new Option('暂无构件', ''))
      if (isolate) camera()
      isolate = false
    }
    refresh()
  }
  function select(site, index) {
    if (invalid) return
    const changed = site !== history.current.site
    history.select(site, index)
    if (changed || isolate) camera()
    sync()
  }
  $('Site').onchange = () => {
    const i = Number($('Site').value)
    select(i, history.current.plan.buildings[i].parts ? 0 : -1)
  }
  $('Part').onchange = () => select(history.current.site, Number($('Part').value))
  function fail(error, blocked) {
    invalid = blocked
    $('Error').textContent = error.message
    $('Error').hidden = false
    refresh()
  }
  function edit() {
    try {
      const coords = numbers.map((n) => n.valueAsNumber)
      const angle = $('Angle').valueAsNumber
      if (![...coords, angle].every(Number.isInteger)) throw Error('请填写完整的整数坐标、尺寸与转角。')
      const shape = $('Shape').value
      const before = getBuilding().parts[history.current.index]
      const color = $('Paint').value
      const row = [shape, color === before[1].toLowerCase() ? before[1] : color, ...coords]
      if (angle && !$('Finish').value) throw Error('设置转角时，请先选定材质。')
      if ($('Finish').value) {
        row.push($('Finish').value)
        if (angle || before.length === 10) row.push(angle)
      }
      history.revise({ kind: 'set', row }, session)
      invalid = false
      $('Error').hidden = true
      $('Part').selectedOptions[0].text = history.current.index + 1 + ' · ' + partCatalog[shape][0]
      refresh()
    } catch (e) {
      fail(e, true)
    }
  }
  for (const field of $('Fields').querySelectorAll('input,select')) {
    field.onfocus = () => (session = {})
    field.oninput = edit
    field.onchange = () => {
      edit()
      session = null
    }
    field.onblur = () => (session = null)
  }
  function mutate(action) {
    try {
      history.revise(action)
      sync()
      if (action.kind === 'copy') {
        $('X').focus()
        $('X').select()
        $('Binding').textContent = '已在原位复制，请调整新件坐标。'
      }
    } catch (e) {
      fail(e, false)
    }
  }
  $('Remove').onclick = () => mutate({ kind: 'remove' })
  $('Copy').onclick = () => mutate({ kind: 'copy' })
  $('Add').onclick = () => {
    const row = partExample($('Kind').value)
    row[4] = Math.floor(124 - row[7] / 2)
    mutate({ kind: 'add', row })
  }
  $('Undo').onclick = () => {
    if (!invalid) history.undo()
    sync()
  }
  $('Redo').onclick = () => {
    history.redo()
    sync()
  }
  $('Preview').onclick = () => {
    if (invalid) return
    try {
      apply(revisionSource(source, plan, history.current.plan), getBuilding(), history.current.index)
    } catch (e) {
      fail(e, false)
    }
  }
  showDialog(trial ? '构件编辑 · 试落位' : '构件编辑', root)
  const dialog = root.closest('dialog')
  const scrolling = new ResizeObserver(showScroll)
  scrolling.observe(panel)
  dialog.addEventListener(
    'close',
    () => {
      cancelAnimationFrame(frame)
      scrolling.disconnect()
      view.dispose()
      root.remove()
    },
    { once: true },
  )
  light()
  camera()
  sync()
}
