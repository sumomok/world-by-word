import { makePrompt, decodePlan, simulate } from '../skill-engine/planner.js'
import { initial, validateStation } from '../skill-engine/engine.js'
import { infer, HarnessError } from './dsh.js'

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
function check(ok) {
  if (!ok) throw new RequestError(400, '请求格式无效，请刷新场景后重试。')
}
function str(value, max) {
  check(typeof value === 'string' && value.length <= max)
  return value
}
const planShape = { cart: false, boat: false, protect: false, wood: 0, stone: 0, load: 0, clearance: 0 }
// Only the public game fields may reach the planner. Reject any string in numeric fields.
function copyShape(value, template) {
  if (template === null) return value === null ? null : copyShape(value, planShape)
  if (typeof template === 'boolean') {
    check(typeof value === 'boolean')
    return value
  }
  if (typeof template === 'number') {
    check(Number.isSafeInteger(value) && value >= 0)
    return value
  }
  check(value && typeof value === 'object' && !Array.isArray(value))
  return Object.fromEntries(Object.entries(template).map(([k, t]) => [k, copyShape(value[k], t)]))
}
export function contextOf(payload) {
  check(payload && typeof payload === 'object')
  const { kind, history = [], dialog = [] } = payload
  const goal = str(payload.goal, 480).trim()
  check(
    goal && (kind === 'bridge' || kind === 'gate') && Array.isArray(history) && Array.isArray(dialog),
  )
  let world
  try {
    const checked = validateStation(payload.world)
    world = copyShape(checked, initial())
    if (checked.bridge.plan?.components) world.bridge.plan = checked.bridge.plan
  } catch {
    throw new RequestError(400, '桥址或存档格式无效，请刷新沙盘。')
  }
  const context = {
    kind,
    goal,
    world,
    protect:
      payload.protect === true ||
      /不(?:要|准|许|可|能|允许)?(?:再|去|随便)?(?:砍|伐|采伐|动树)|禁止(?:采伐|砍)|别砍|保留.*树|保护.*(?:树|林)|只用旧木|不破坏.*林/.test(
        goal,
      ),
    history: history.slice(0, 6).map((t) => str(t, 360)),
    dialog: dialog
      .slice(-3)
      .map((turn) => ({ user: str(turn?.user, 480), reply: str(turn?.reply, 600) })),
  }
  if (payload.feedback) context.feedback = str(payload.feedback, 350)
  return context
}
export async function planTurn(payload, { signal, ask = infer } = {}) {
  const ctx = contextOf(payload)
  let feedback = ctx.feedback
  // Never apply a partly valid proposal. Retry once on a malformed response or failed simulation.
  for (let i = 0; i < (ctx.feedback ? 1 : 2); i++) {
    signal?.throwIfAborted()
    let raw
    try {
      raw = await ask(makePrompt({ ...ctx, feedback }), { signal })
    } catch (e) {
      if (!i && !ctx.feedback && e instanceof HarnessError && ['network', 'timeout'].includes(e.code))
        continue
      throw e
    }
    signal?.throwIfAborted()
    try {
      const plan = decodePlan(raw)
      if (
        /只(?:需|要)?(?:规划|给方案|看方案|做方案|出方案|调查|勘察|分析|观察)|先不(?:要)?(?:建|施工|动工|开工)|别(?:开工|动工)|不要(?:开工|动工|施工)/.test(
          ctx.goal,
        ) &&
        plan.actions.some(
          (a) =>
            !['plan-construction', 'survey-resources', 'analyze-terrain', 'observe-world'].includes(
              a.id,
            ),
        )
      )
        throw new Error('玩家要求先查看或规划，不得开始施工或操作设施。')
      const preview = simulate(ctx.world, plan, ctx)
      if (preview.steps.length > 48) throw new Error('本次最多执行 48 步，请简化操作。')
      return { plan, revision: ctx.world.revision, protect: ctx.protect, attempts: i + 1 }
    } catch (e) {
      if (i || ctx.feedback) throw new RequestError(422, '预演未通过，未改变沙盘。' + e.message)
      feedback = e.message + '。上次输出（仅供修正，禁止执行）' + raw.slice(0, 950)
    }
  }
}
