import { learn, readLesson, reviewLesson } from './lessons.js'
import { stationTitle } from './river.js'

const storage = 'wbw-lessons-v1'
export function savedLessons() {
  try {
    const records = JSON.parse(localStorage.getItem(storage) ?? '[]')
    return Array.isArray(records) ? records : []
  } catch {
    return []
  }
}

export function notebook(root, site, run, mass = () => undefined) {
  const el = (tag, text, cls = '') => {
    const node = document.createElement(tag)
    node.className = cls
    node.textContent = text
    return node
  }
  const head = el('summary', '我的实验技能')
  const box = el('section', '', 'lessonBody')
  const feedback = el('div', '', 'lessonFeedback')
  feedback.role = 'status'
  const name = el('input', '')
  name.maxLength = 24
  name.placeholder = '给调整方法取个名字'
  name.setAttribute('aria-label', '技能名称')
  const learnBtn = el('button', '学会', 'primary')
  const student = el('div', '', 'drawingButtons')
  student.append(name, learnBtn)
  const hint = el('div', '', 'lessonHint')
  root.append(head, hint, student, feedback, box)
  let source,
    items,
    current,
    baseline,
    selected = -1
  function read() {
    source = localStorage.getItem(storage)
    items = JSON.parse(source ?? '[]')
    if (!Array.isArray(items)) throw new Error('格式异常')
  }
  function write(list) {
    if (localStorage.getItem(storage) !== source)
      throw new Error('技能记录已在其他页面更改，请重新打开实验台。')
    const text = JSON.stringify(list)
    localStorage.setItem(storage, text)
    source = text
    items = list
  }
  try {
    read()
  } catch {
    root.replaceChildren(head, el('p', '实验技能暂时无法读取，请检查本地存储。已有记录不会被覆盖。'))
    return () => {}
  }
  function button(text, fn, cls = '') {
    const b = el('button', text, cls)
    b.onclick = fn
    return b
  }
  function render() {
    head.textContent = '我的实验技能 · ' + items.length
    box.replaceChildren()
    items.forEach((raw, i) => {
      let item
      try {
        item = readLesson(raw)
      } catch {}
      const row = button(
        '',
        () => {
          selected = selected === i ? -1 : i
          render()
        },
        'drawingRow',
      )
      row.append(el('b', item?.name || '记录已失效'), el('span', selected === i ? '收起' : '复验 ›'))
      row.setAttribute('aria-expanded', String(selected === i))
      box.append(row)
      if (selected !== i) return
      const card = el('div', '', 'lessonCard')
      const buttons = el('div', '', 'drawingButtons')
      if (item) {
        const r = reviewLesson(item, site, current)
        card.append(
          el('b', r.targets.join('、')),
          el('div', stationTitle(item.site.station) + ' 学得 · ' + r.actions.join('，')),
        )
        if (r.reason) card.append(el('div', r.reason, 'lessonWarning'))
        else {
          const t = r.after
          card.append(el('div', '复验通过 · ' + t.flow + ' · 余 ' + t.wood + ' 木 / ' + t.stone + ' 石'))
          if (r.losses.length)
            card.append(el('div', '将失去原有效果 · ' + r.losses.join('、'), 'lessonWarning'))
          buttons.append(
            button(
              '在实验台重演',
              () => {
                const ready = reviewLesson(item, site, current)
                if (!ready.reason) run(ready.parts)
              },
              'primary',
            ),
          )
        }
        const other = el('details', '')
        const passed = r.examples.filter((v) => !v.reason).length
        other.append(el('summary', '按当前布置复验 · ' + passed + ' / ' + r.examples.length + ' 处可用'))
        other.append(el('p', '保持水位和总库存。原来铺满的桥面随河宽调整，未铺满的最多保留到对岸。'))
        for (const v of r.examples)
          other.append(
            el(
              'div',
              stationTitle(v.station) +
                ' · ' +
                (v.reason || (v.losses.length ? '通过，失去' + v.losses.join('、') : '通过')),
            ),
          )
        const proof = el('details', '', 'proof')
        proof.append(el('summary', '原始对照 · 少改一项会怎样？'))
        const { from, to, site: origin } = item
        proof.append(
          el(
            'p',
            '内水 ' +
              from.inner / 2 +
              ' 米，外水 ' +
              from.outer / 2 +
              ' 米。总计 ' +
              origin.wood +
              ' 木 / ' +
              origin.stone +
              ' 石。每次只把一项改回原状。',
          ),
        )
        function describe(p) {
          const extra = [p.beam && '横梁', p.pier && '桥墩', p.raised && '高支座'].filter(Boolean)
          return ['挡板 ' + p.boards, '桥面 ' + p.deck, ...extra].join(' · ')
        }
        proof.append(el('div', '原来　' + describe(from)), el('div', '后来　' + describe(to)))
        for (const row of r.evidence) {
          const message = row.reason
            ? '材料不够，无法单独验证'
            : row.lost.length
              ? '失去' + row.lost.join('、')
              : '仍能达到目标'
          proof.append(el('div', '跳过「' + row.action + '」 · ' + message))
        }
        card.append(other, proof)
      } else card.append(el('div', '原始对照未通过校验，无法重演。'))
      const remove = button('删除', () => {
        buttons.replaceChildren(
          button('取消', render),
          button('确认删除', () => {
            try {
              write(items.filter((_, n) => n !== i))
              selected = -1
              feedback.textContent = '记录已删除。'
              render()
            } catch (e) {
              feedback.textContent = e.message
            }
          }),
        )
      })
      buttons.append(remove)
      card.append(buttons)
      box.append(card)
    })
  }
  learnBtn.onclick = () => {
    try {
      const item = learn(site, baseline, current, name.value, mass())
      if (items.some((x) => x?.name === item.name)) throw new Error('该名称已使用，请换个名字。')
      write([item, ...items])
      selected = 0
      name.value = ''
      feedback.textContent = '已保存在本机。可还原对照或改变布置，重新验证。'
      render()
    } catch (e) {
      feedback.textContent = e.message
    }
  }
  name.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) learnBtn.click()
  }
  return (before, after) => {
    current = after
    baseline = before
    feedback.textContent = ''
    try {
      const item = learn(site, before, after, '试验', mass())
      const proof = reviewLesson(item, site, before)
      hint.textContent =
        '新增效果 · ' +
        proof.targets.join('、') +
        (proof.losses.length ? '。将失去 ' + proof.losses.join('、') : '')
      student.hidden = false
    } catch (e) {
      student.hidden = true
      hint.textContent = e.message
    }
    render()
  }
}
