import { infer } from '../ai/dsh.js'
import { pilot, presets } from './policy.js'

function briefing(state, legal, orders) {
  return [
    '你是水淹陈塘关的' +
      (state.side === 'attack' ? '攻方潮师' : '守方城防使') +
      '，只根据下方私有视角进行本层一次战略规划。剩余回合 ' +
      (state.limit - state.tick) +
      ' 。',
    '三墙逐层推进，任一河口耐久归零即破墙。破第三墙攻胜，耗尽攻方补给或守到时限守胜。河口是0北1中2南，潮越高威力越大。',
    'focus集中攻缺口耗5，spread分汊压制耗4并削弱驻军，wait最多蓄力两次。brace加固耗3，reserve预置耗6，sally出击耗4，reclaim夺回消耗13。',
    '仅返回JSON，格式 {"doctrine":0,"opening":0}。doctrine 从下列三种姿态中选索引，opening 从可选动作中选索引作为第一道指令。其后由规则执行。不要解释。',
    '玩家偏好 ' + JSON.stringify(orders),
    '姿态 ' + JSON.stringify(presets[state.side].map((x) => x.name)),
    '局部态势 ' + JSON.stringify(state),
    '可选动作 ' + JSON.stringify(legal),
  ].join('\n')
}

// One asynchronous plan per newly encountered ring. It can neither block
// the clock nor land a stale command after a retreat or a recapture.
export function commander(side, initial = {}, ask = infer) {
  const rules = pilot(side, initial),
    attempted = new Set(),
    log = []
  const aborter = new AbortController()
  let pending = null,
    ready = null,
    front = -1,
    phase = 0,
    stopped = false
  function plan(state, legal) {
    const turn = state.tick,
      wall = state.front,
      stage = phase
    const started = performance.now()
    const entry = { turn, wall, applied: null }
    attempted.add(wall)
    log.push(entry)
    pending = ask(briefing(state, legal, initial), {
      signal: aborter.signal,
      metered: true,
      timeoutMs: 16000,
    })
      .then(({ text, model, provider, input, output, total, cacheRead, cacheWrite }) => {
        Object.assign(entry, { model, provider, input, output, total, cacheRead, cacheWrite })
        const result = JSON.parse(
          text
            .trim()
            .replace(/^\x60{3}(?:json)?\s*/i, '')
            .replace(/\s*\x60{3}$/, ''),
        )
        if (
          !result ||
          !Number.isInteger(result.doctrine) ||
          !Number.isInteger(result.opening) ||
          !presets[side][result.doctrine] ||
          !legal[result.opening] ||
          Object.keys(result).length !== 2
        )
          throw Error('format')
        entry.doctrine = result.doctrine
        entry.opening = legal[result.opening]
        if (!stopped && stage === phase) ready = { entry, stage }
        else entry.error = 'expired'
      })
      .catch((e) => {
        entry.error = e.code || 'invalid-plan'
      })
      .finally(() => {
        entry.ms = Math.round(performance.now() - started)
        pending = null
      })
  }
  return {
    log,
    decide(state, legal) {
      if (state.front !== front) {
        front = state.front
        phase++
        ready = null
        rules.update({ ...presets[side][0], ...initial })
      }
      if (!attempted.has(front) && !pending) plan(state, legal)
      if (ready && ready.stage === phase) {
        const { entry } = ready
        ready = null
        const style = presets[side][entry.doctrine]
        rules.update({ ...style, ...initial })
        const chosen = legal.find(
          (a) =>
            a.type === entry.opening.type &&
            a.lane === entry.opening.lane &&
            a.wall === entry.opening.wall,
        )
        entry.applied = state.tick
        entry.direct = !!chosen
        if (chosen) return chosen
      }
      return rules.decide(state, legal)
    },
    async finish() {
      stopped = true
      if (pending) await pending
      aborter.abort()
      return log
    },
  }
}
