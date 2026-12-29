import { checkpoint, readPoint, restore, overview } from './checkpoints.js'

const key = 'wbw-checkpoints-v1'
function el(parent, tag, text, cls = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  parent.append(node)
  return node
}
function button(parent, label, fn, primary = false) {
  const b = el(parent, 'button', label, primary ? 'primary' : '')
  b.onclick = fn
  return b
}

export function openSaves(modal, state, load) {
  let raw, items
  try {
    raw = localStorage.getItem(key)
    const data = JSON.parse(raw ?? '[]')
    if (!Array.isArray(data)) throw new Error()
    items = data
  } catch {
    return modal('暂时无法读取存档', '存储不可用或记录损坏。原有存档和当前河谷保持不变。')
  }
  modal('河谷存档', '')
  const root = el(document.getElementById('content'), 'section', '', 'drawings saves')
  const current = overview(state.w)
  const dialog = root.closest('dialog')
  function page(label) {
    document.getElementById('dialogTitle').textContent = label
    root.replaceChildren()
    dialog.scrollTop = 0
    el(root, 'div', '', 'drawingError').role = 'alert'
  }
  function checkShelf() {
    if (localStorage.getItem(key) !== raw) throw new Error('其他页面已更改存档，请关闭后重新打开。')
  }
  function write(next) {
    checkShelf()
    const json = JSON.stringify(next)
    localStorage.setItem(key, json)
    raw = json
    items = next
    shelf()
  }
  function attempt(fn) {
    try {
      fn()
    } catch (e) {
      root.querySelector('.drawingError').textContent =
        e instanceof DOMException ? '本机存储写入失败，请检查空间。' : e.message
    }
  }
  function shelf() {
    page('河谷存档')
    const info = el(root, 'div', '', 'saveInfo')
    el(info, 'b', '当前 · ' + current.桥址)
    el(info, 'div', current.桥梁 + ' / 水门' + current.水门)
    const field = el(root, 'input', '')
    field.maxLength = 32
    field.placeholder = '给这次实验起个名字'
    field.setAttribute('aria-label', '存档名')
    const save = () =>
      attempt(() => {
        const entry = checkpoint(state, field.value)
        if (items.some((item) => item?.name === entry.name) || entry.name === '上次切换前')
          throw new Error('名称已使用，请换个名字，或打开同名存档选择覆盖。')
        write([entry, ...items])
      })
    field.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) save()
    }
    button(root, '新建存档', save, true)
    el(root, 'small', '只保存在本浏览器。打开存档可以对照两次实验，确认后才恢复。')
    function link(value, index) {
      let item
      try {
        item = readPoint(value)
      } catch {
        el(
          root,
          'div',
          (index < 0 ? '上次切换前' : '第 ' + (index + 1) + ' 份存档') + '无法读取，已保留原记录。',
          'drawingWarning',
        )
        return
      }
      const row = button(root, '', () => compare(item, index))
      row.className = 'saveRow'
      el(row, 'b', item.name)
      const other = overview(item.w)
      el(row, 'small', other.桥址 + ' · ' + other.桥梁 + ' / 水门' + other.水门)
    }
    if (state.returnPoint) link(state.returnPoint, -1)
    items.forEach(link)
  }
  function compare(item, index) {
    page('对照河谷')
    el(root, 'b', item.name, 'saveName')
    const data = overview(item.w)
    const table = el(root, 'table', '')
    const head = el(table, 'tr', '')
    for (const heading of ['项目', '当前', '存档']) el(head, 'th', heading)
    for (const [key, value] of Object.entries(current)) {
      const row = el(table, 'tr', '', data[key] === value ? '' : 'different')
      el(row, 'th', key)
      el(row, 'td', value)
      el(row, 'td', data[key])
    }
    const controls = el(root, 'div', '', 'drawingButtons')
    button(controls, '返回', shelf)
    const bar = el(root, 'div', '', 'drawings')
    function confirm(label, description, fn) {
      bar.replaceChildren()
      el(bar, 'div', description, 'drawingWarning')
      button(bar, label, () => attempt(fn), true).scrollIntoView({ block: 'nearest' })
    }
    if (index >= 0) {
      button(controls, '删除', () =>
        confirm('确认删除', '永久删除这份存档，当前河谷保持不变。', () =>
          write(items.filter((_, i) => i !== index)),
        ),
      )
      button(controls, '覆盖', () =>
        confirm('确认覆盖', '用当前河谷替换这份存档，原记录无法找回。', () =>
          write(items.map((v, i) => (i === index ? checkpoint(state, item.name) : v))),
        ),
      )
    }
    button(
      controls,
      '恢复',
      () =>
        confirm(
          '确认恢复',
          '切换后可用「上次切换前」返回。原回退点将被替换，待执行步骤、记录和对话会清空。图纸、技能和设置保留。',
          () => {
            checkShelf()
            const next = restore(state, item)
            load(next)
            dialog.close()
          },
        ),
      true,
    )
  }
  shelf()
}
