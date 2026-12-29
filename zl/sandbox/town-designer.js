// Keep a private draft. The host owns plan validation, placement and saving.
export function openDesigner({ town, style, id, x, z, initial, renderSample, apply, showDialog }) {
  const el = (tag, cls, text) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  const button = (cls, label, run) => {
    const b = el('button', cls, label)
    b.type = 'button'
    b.onclick = run
    return b
  }
  const root = el('div', 'townDesigner')
  const panel = el('div', 'tdPanel')
  const stage = el('div', 'tdStage')
  const fields = el('div', 'tdFields')
  const footer = el('div', 'tdFooter')
  const theme = { storybook: '微缩绘本', real: '写实微缩', tech: '近未来工造' }[style]
  const seed = initial.design
  const controls = {}
  const resets = []
  const read = () => {
    const { id, turn, ...design } = Object.fromEntries(
      Object.entries(controls).map(([key, get]) => [key, get()]),
    )
    return { id, turn, design }
  }
  const row = (title, control) => {
    const line = el('div', 'tdRow')
    line.append(el('span', 'tdLabel', title), control)
    return line
  }
  const caption = el('div', 'tdCaption')
  const address = 'ABCDEFG'[x] + (z + 1)
  caption.append(el('strong', '', town.name + ' · ' + address), el('span', '', theme))
  const photo = el('img')
  photo.id = 'designerSample'
  photo.width = 272
  photo.height = 229
  const info = el('div', 'tdInfo')
  const name = el('strong')
  const count = el('span')
  count.setAttribute('role', 'status')
  info.append(name, count)
  stage.append(caption, photo, info)
  const error = el('p', 'tdError')
  error.setAttribute('role', 'alert')
  error.hidden = true
  const reset = button('tdReset', '重置', () => {
    for (const restore of resets) restore()
    update()
  })
  reset.id = 'designerReset'
  const preview = button('primary', '预览图纸', () => {
    if (!valid) return
    try {
      apply(read())
    } catch (e) {
      fail(e)
    }
  })
  preview.id = 'designerPreview'
  const note = el('small', 'tdNote', '应用图纸后才会保存')
  footer.append(note, reset, preview)
  const purpose = el('select')
  purpose.id = 'designer-id'
  purpose.setAttribute('aria-label', '建筑用途')
  for (const b of town.buildings) purpose.add(new Option(b.name, b.id))
  purpose.onchange = update
  controls.id = () => purpose.value
  resets.push(() => {
    purpose.value = initial.id ?? id
  })
  fields.append(row('用途', purpose))

  function choices(key, title, options) {
    const group = el('div', 'tdOptions')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', title)
    let current
    function select(value) {
      current = value
      for (const b of group.children)
        b.setAttribute('aria-pressed', String(b.dataset.value === String(value)))
    }
    for (const [value, label] of options) {
      const b = button('', label, () => {
        if (value === current) return
        select(value)
        update()
      })
      b.dataset.key = key
      b.dataset.value = value
      group.append(b)
    }
    controls[key] = () => current
    resets.push(() => select(key === 'turn' ? initial.turn : seed[key]))
    return row(title, group)
  }
  const turn = choices(
    'turn',
    '转角',
    [0, 1, 2, 3].map((i) => [i, i * 90 + '°']),
  )
  panel.append(stage, turn)
  fields.append(
    choices(
      'floors',
      '层数',
      [1, 2, 3].map((n) => [n, n + ' 层']),
    ),
  )
  function measure(key, title, min, max) {
    const control = el('div', 'tdMeasure')
    const range = el('input')
    range.type = 'range'
    const number = el('input')
    number.type = 'number'
    number.inputMode = 'numeric'
    number.id = 'designer-' + key
    for (const input of [number, range]) {
      input.min = min
      input.max = max
      input.step = 1
      input.setAttribute('aria-label', title + '（厘米）' + (input === range ? '滑块' : ''))
    }
    function set(value) {
      range.value = number.value = String(value)
      number.removeAttribute('aria-invalid')
    }
    range.oninput = () => {
      set(range.valueAsNumber)
      schedule()
    }
    range.onchange = update
    number.oninput = () => {
      if (number.validity.valid && Number.isInteger(number.valueAsNumber)) {
        range.value = number.value
        number.removeAttribute('aria-invalid')
      }
      schedule()
    }
    controls[key] = () => {
      if (!number.validity.valid || !Number.isInteger(number.valueAsNumber)) {
        number.setAttribute('aria-invalid', 'true')
        throw Error(title + '请输入 ' + min + ' 至 ' + max + ' 的整数')
      }
      return number.valueAsNumber
    }
    resets.push(() => set(seed[key]))
    control.append(range, number, el('span', '', 'cm'))
    fields.append(row(title, control))
  }
  measure('width', '面宽', 160, 208)
  measure('depth', '进深', 116, 160)
  const forms = el('div', 'tdForms')
  forms.append(
    choices('front', '门面', [
      ['awning', '遮篷'],
      ['arcade', '拱廊'],
      ['truss', '桁架'],
    ]),
    choices('roof', '屋顶', [
      ['tiledHip', '四坡'],
      ['tiledGable', '双坡'],
      ['ribDome', '穹顶'],
      ['terrace', '露台'],
    ]),
    choices('windows', '窗式', [
      ['bayWindow', '飘窗'],
      ['lattice', '格窗'],
      ['shutter', '百叶'],
    ]),
  )
  const colors = el('div', 'tdColors')
  for (const [key, title] of [
    ['wall', '墙面'],
    ['trim', '饰边'],
    ['roofColor', '屋顶'],
  ]) {
    const label = el('label')
    const swatch = el('input')
    swatch.type = 'color'
    swatch.id = 'designer-' + key
    swatch.setAttribute('aria-label', title + '颜色')
    const code = el('span')
    const select = (value) => {
      swatch.value = value
      code.textContent = swatch.value.toUpperCase()
    }
    swatch.oninput = () => {
      select(swatch.value)
      schedule()
    }
    swatch.onchange = () => {
      select(swatch.value)
      update()
    }
    controls[key] = () => swatch.value.toUpperCase()
    resets.push(() => select(seed[key]))
    label.append(swatch, el('b', '', title), code)
    colors.append(label)
  }
  fields.append(forms, colors)
  const bottom = el('div', 'tdBottom')
  bottom.append(error, footer)
  root.append(panel, fields, bottom)

  // Coalesce slider and native colour-picker updates without caching a player's edits.
  let pending = 0,
    valid = false,
    last = ''
  function schedule() {
    valid = false
    preview.disabled = true
    if (!pending)
      pending = requestAnimationFrame(() => {
        pending = 0
        if (root.isConnected && root.closest('dialog')?.open !== false) update()
      })
  }
  function fail(e) {
    valid = false
    preview.disabled = true
    if (!photo.src) photo.hidden = true
    error.textContent = e?.message || '暂时无法生成模型，请调整参数。'
    error.hidden = false
    stage.classList.add('tdInvalid')
    count.textContent = '请调整参数'
  }
  function update() {
    cancelAnimationFrame(pending)
    pending = 0
    try {
      const input = read()
      const stamp = JSON.stringify(input)
      if (!valid || stamp !== last) {
        const sample = renderSample(input)
        if (!sample?.url || !Number.isInteger(sample.count)) throw Error('未能生成缩略图，请调整参数。')
        name.textContent = purpose.selectedOptions[0].text
        photo.alt = name.textContent + ' · ' + theme + ' · ' + input.turn * 90 + '°'
        photo.hidden = false
        photo.src = sample.url
        count.textContent = sample.count + ' 个构件'
        last = stamp
      }
      valid = true
      preview.disabled = false
      error.hidden = true
      stage.classList.remove('tdInvalid')
    } catch (e) {
      fail(e)
    }
  }
  for (const restore of resets) restore()
  update()
  showDialog('参数建模', root)
}
