import { capacity, gateState, setBoards } from './gate.js'

export function manageBoards(world, modal, commit) {
  const before = gateState(world)
  let selected = before.count
  modal('调节闸板', '')
  const root = document.createElement('section')
  root.className = 'sluice drawings'
  root.innerHTML = `
 <div class="sluiceHead"></div>
 <div class="sluiceDiagram"><div class="pool"></div><div class="slots"></div></div>
 <div class="drawingButtons">
 <button data-op="less">抽一块</button><button data-op="more">插一块</button><button data-op="empty">全部抽出</button></div>
 <div class="sluiceEffect" role="status"></div>
 <div class="note">点击任一板位调整保留高度。抽出的木料可用于桥面，补板只用旧木。开闸升降不会回收材料。</div>
 <button class="primary" data-op="commit">确认调节</button>`
  document.getElementById('content').append(root)
  const get = (selector) => root.querySelector(selector)
  const confirm = get('[data-op=commit]')
  const slots = []
  for (let i = capacity; i >= 1; i--) {
    const b = document.createElement('button')
    b.textContent = '0' + i
    b.setAttribute('aria-label', '保留 ' + i + ' 块闸板')
    b.onclick = () => show(i)
    get('.slots').append(b)
    slots[i] = b
  }
  function show(n) {
    selected = n
    const released = before.count - n
    get('.sluiceHead').textContent =
      '闸板 ' +
      before.count +
      ' → ' +
      n +
      ' 块　·　旧木 ' +
      world.salvage +
      ' → ' +
      (released + world.salvage < 0 ? '不足' : world.salvage + released)
    get('.pool').style.height = (world.opened ? 0 : n * 12) + '%'
    slots.forEach((b, i) => {
      b.className = i <= n ? 'installed' : i <= before.count ? 'removed' : ''
      b.setAttribute('aria-pressed', String(i <= n))
    })
    get('[data-op=less]').disabled = get('[data-op=empty]').disabled = n === 0
    get('[data-op=more]').disabled = n === capacity
    const output = get('.sluiceEffect')
    confirm.disabled = !released
    try {
      const next = setBoards(world, n)
      const state = gateState(next)
      const message = !n
        ? '闸槽清空，水位回落，船能穿过水门。'
        : state.closed
          ? '闸板落下，船不能穿过水门。蓄水高度为满挡的 ' + Math.round(state.hold * 100) + '%。'
          : '闸板保持升起，船能穿过水门。'
      output.textContent =
        (released > 0
          ? '回收 ' + released + ' 份旧木。'
          : released < 0
            ? '使用 ' + -released + ' 份旧木。'
            : '') + message
      output.classList.remove('lessonWarning')
    } catch (e) {
      confirm.disabled = true
      output.textContent = e.message
      output.classList.add('lessonWarning')
    }
  }
  get('[data-op=less]').onclick = () => show(selected - 1)
  get('[data-op=more]').onclick = () => show(selected + 1)
  get('[data-op=empty]').onclick = () => show(0)
  confirm.onclick = () => {
    const next = setBoards(world, selected)
    root.closest('dialog').close()
    commit(next, get('.sluiceEffect').textContent)
  }
  show(selected)
}
