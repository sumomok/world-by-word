import { movePlank, trial } from './workbench.js'
import { adjustFlume, beginFlume, flux } from './flume.js'

// The static levels stay in parts for transfer back to the bench. Only the
// independent pair of pools tracks elapsed time and external water exchange.
export function beginLayout(site, parts, leaky = false) {
  return { parts: { ...parts }, water: beginFlume(site, parts, leaky) }
}

export function stepLayout(site, { parts, water }, action) {
  if (water.boards !== parts.boards) throw new Error('石槽与水池的板数不一致')
  if (['tick', 'rise', 'fall'].includes(action))
    return { parts, water: adjustFlume(site, parts, water, action) }
  if (['beam', 'pier', 'raised'].includes(action)) {
    const next = { ...parts, [action]: !parts[action] }
    trial(site, next)
    return { parts: next, water }
  }
  if (typeof action !== 'string' || !/^(boards|deck|pile)>(boards|deck|pile)$/.test(action))
    throw new Error('未知的摆放操作')
  const [from, to] = action.split('>')
  const next = movePlank(site, parts, from, to)
  // Validate the final arrangement as a unit, without charging a second plank.
  return { parts: next, water: { ...water, boards: next.boards } }
}

export function layoutReading(site, { parts, water }) {
  const { actual, reference, boards, leaky } = water
  const { outward, leak } = flux(actual, boards, leaky)
  return {
    ...trial(site, parts),
    flow: outward === 0 ? '静水' : outward > 0 ? '向外排水' : '外水倒灌',
    outward,
    leak,
    delta: actual.inner - reference.inner,
  }
}
