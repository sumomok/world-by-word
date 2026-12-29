import { readAdvice } from './advice.js'

// DSH can move the preview selector only. Application stays behind the
// ordinary trial button, which replays the paired input again.
export function layoutAdvisor(root, choice, apply, check, request, show) {
  const box = document.createElement('details')
  box.className = 'layoutAdvisor'
  box.hidden = true
  box.innerHTML = `
  <summary>请 DSH 帮我挑时机</summary>
  <div class="drawings draftBody">
   <small>每次推荐请求一次模型，会使用本机额度。模型只接收偏好、当前条件和匿名候选数值，不接收笔记、名称或操作记录。</small>
   <input maxlength="240" aria-label="试摆时机偏好" placeholder="例如，在峰值不超过 1250 升时让行人尽量多走几秒"/>
   <div class="drawingButtons"><button>推荐时机</button><button hidden>取消推荐</button></div>
   <div role="status"></div>
  </div>`
  root.querySelector('.lessonPlan').before(box)
  const input = box.querySelector('input'),
    message = box.querySelector('[role=status]')
  const [ask, cancel] = box.querySelectorAll('button')
  let pending
  function stop() {
    if (pending) {
      pending.abort()
      pending = null
      apply.disabled = choice.selectedIndex < 0
    }
    ask.disabled = false
    cancel.hidden = true
    message.textContent = ''
  }
  for (const section of [box, root, root.closest('.layoutShelf')]) {
    section.addEventListener('toggle', () => {
      if (!section.open) stop()
    })
  }
  root.closest('.layoutBoard').addEventListener('layoutclose', stop)
  cancel.onclick = input.oninput = stop
  ask.onclick = async () => {
    stop()
    const preference = input.value.trim()
    if (!preference) {
      message.textContent = '请写下想优先保留的条件。'
      input.focus()
      return
    }
    const controller = new AbortController()
    pending = controller
    apply.disabled = ask.disabled = true
    cancel.hidden = false
    message.textContent = '正在比较可行时机…'
    try {
      check()
      const payload = JSON.stringify(request(preference))
      const response = await fetch('/api/layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WBW': 'valley' },
        signal: controller.signal,
        body: payload,
      })
      const data = await response.json()
      if (pending !== controller || !box.isConnected) return
      check()
      if (pending !== controller || payload !== JSON.stringify(request(input.value.trim()))) return
      if (!response.ok) throw new Error(data.error || '模型暂不可用。')
      const { index, reason } = readAdvice(data, choice.options.length)
      choice.selectedIndex = index ?? -1
      show()
      message.textContent =
        index === null
          ? '需要确认 · ' + reason + ' 请手动选择时机。'
          : 'DSH 推荐 · ' + reason + ' 请核对下方预览。'
    } catch (e) {
      if (pending === controller) message.textContent = '未完成推荐。' + e.message + ' 仍可手动选择。'
    } finally {
      if (pending === controller) {
        pending = null
        ask.disabled = false
        cancel.hidden = true
        apply.disabled = choice.selectedIndex < 0
      }
    }
  }
  return {
    stop,
    offer(available) {
      stop()
      box.hidden = !available
    },
  }
}
