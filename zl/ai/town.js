import { askCompatible } from './town-provider.js'
import { infer } from './dsh.js'
import { RequestError } from './agent.js'
import { readPlan, mergePlan, townPrompt } from '../skill-engine/town-plan.js'

export async function townTurn(payload, { signal, ask = infer, compatible = askCompatible } = {}) {
  let plan, prompt
  try {
    if (![undefined, 'dsh', 'compatible'].includes(payload?.provider))
      throw Error('请选择可用的建模方式。')
    plan = readPlan(payload?.plan)
    prompt = townPrompt(plan, payload.goal, payload.focus)
  } catch (e) {
    throw new RequestError(400, e.message)
  }
  signal?.throwIfAborted()
  const invoke = payload.provider === 'compatible' ? compatible : ask
  const answer = await invoke(prompt, { signal })
  signal?.throwIfAborted()
  try {
    const patch = readPlan(answer, plan.theme)
    mergePlan(plan, patch)
    return patch
  } catch (e) {
    throw new RequestError(422, '模型图纸未通过校验。' + e.message)
  }
}
