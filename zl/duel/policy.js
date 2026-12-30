// Local pilots share no memory or entropy with each other or the referee.
// The player adjusts intent. Only decide() selects an order for a turn.
export const presets = {
  attack: [
    { name: '借潮奇袭', risk: 62, weight: 68, threshold: 30, priority: 1 },
    { name: '长驱破闸', risk: 82, weight: 90, threshold: 25, priority: 0 },
    { name: '疑兵迂回', risk: 26, weight: 26, threshold: 45, priority: 2 },
  ],
  defend: [
    { name: '层层设防', risk: 40, weight: 70, threshold: 40, priority: 1 },
    { name: '坚壁清野', risk: 65, weight: 80, threshold: 45, priority: 2 },
    { name: '截断粮道', risk: 85, weight: 30, threshold: 20, priority: 0 },
  ],
}

export function configure(side, input = {}) {
  const c = { ...presets[side][0], ...input }
  for (const k of ['risk', 'weight', 'threshold', 'priority']) {
    if (!Number.isInteger(c[k]) || c[k] < 0 || c[k] > (k === 'priority' ? 2 : 100))
      throw Error('策略参数越界 ' + k)
  }
  return c
}

export function pilot(side, initial = {}) {
  let policy = configure(side, initial)
  return {
    update(patch) {
      policy = configure(side, { ...policy, ...patch })
    },
    decide(state, legalActions) {
      if (state.side !== side) throw Error('视角不匹配')
      const { tick, front, limit, supply, tide, nextTide, walls, last } = state
      const { risk, weight, threshold, priority } = policy
      const w = walls[front]
      const get = (type, lane) => legalActions.find((a) => a.type === type && a.lane === lane)
      const pick = (...choices) => choices.find(Boolean) ?? legalActions[0]
      const indices = [0, 1, 2]
      // Unknown enemy allocation is inferred solely from public water marks.
      const roll = (tick * 47 + front * 29 + tide * 11 + priority * 17) % 100
      if (side === 'attack') {
        const low = supply * 100 <= state.initial * threshold
        const urgent = limit - tick <= (2 - front) * 6 + Math.ceil(w.integrity / 13)
        const patient = !urgent && state.charge < 2 && (tide < nextTide || tide <= 1)
        if (patient && ((low && state.charge === 0) || roll > risk)) return get('wait')
        const value = (i) => 100 - w.hp[i] + w.water[i] + (i === priority ? 7 : 0)
        const lane = indices.sort((a, b) => value(b) - value(a))[0]
        const resisted = last?.wall === front && last.impacts[lane] > 0 && last.impacts[lane] < 11
        if (
          !urgent &&
          !state.charge &&
          w.integrity > 24 &&
          ((roll >= weight && w.integrity >= 72) || (resisted && weight < 60 && tick % 3 === 0))
        )
          return pick(get('spread'), get('focus', lane))
        return pick(get('focus', lane), get('spread'))
      }
      const home = front === priority
      const pressure = last?.wall === front ? last.impacts : [0, 0, 0]
      const danger = (i) => 100 - w.hp[i] + w.water[i] * 2 + pressure[i]
      const lane = indices.sort((a, b) => danger(b) - danger(a))[0]
      if (get('reclaim') && supply >= 25 && (risk >= 58 || priority < front)) return get('reclaim')
      if (
        get('reserve') &&
        w.integrity <= threshold &&
        walls[front + 1].garrison < 2 + Number(priority === front + 1)
      )
        return get('reserve')
      const quiet = pressure.every((x) => x === 0)
      if (get('sally') && ((quiet && risk >= 40) || (roll < risk && roll >= weight && !home)))
        return get('sally')
      const conserve = priority > front && supply <= (priority - front) * 16
      if (conserve && w.integrity > 25 && supply > 0) return get('hold')
      if (home || roll < weight || w.integrity <= threshold || w.water[lane] >= 6)
        return pick(get('brace', lane))
      return pick(get('sally'), get('brace', lane))
    },
  }
}
