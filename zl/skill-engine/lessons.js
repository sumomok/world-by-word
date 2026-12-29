// A lesson is a pair of reproducible observations. Derive the actions and effects
// on every read so no saved claim, model text or script can authorize a change.
import { trial, loadProbe, checkMass } from './workbench.js'
import { crossing, stations } from './river.js'

const componentKeys = ['boards', 'deck', 'beam', 'pier', 'raised']
const flags = { beam: '横梁', pier: '桥墩', raised: '高支座' }
// These are constraints on proposed parts, not new abilities a bridge can learn.
export const restrictions = { noPier: '不设墩', noBeam: '不加梁' }
export const outcomes = {
  walk: '行人过河',
  cart: '货车过桥',
  boat: '小船通行',
  drain: '向外排水',
  block: '阻止倒灌',
}
const stateOf = ({ boards, deck, beam, pier, raised, inner, outer }) => ({
  boards,
  deck,
  beam,
  pier,
  raised,
  inner,
  outer,
})

// Dynamic targets record a requested mass, never a claimed capacity.
export function loadTarget(kg) {
  return 'load:' + checkMass(kg)
}
export function targetMass(key) {
  if (typeof key !== 'string' || !/^load:[1-9][0-9]{1,3}$/.test(key)) return
  const kg = Number(key.slice(5))
  if (kg >= 80 && kg <= 2000) return kg
}
export function targetLabel(key) {
  const kg = targetMass(key)
  return kg ? '试载 ' + kg + ' kg' : (restrictions[key] ?? outcomes[key])
}
export function reached(t, key, p) {
  const kg = targetMass(key)
  if (kg) return loadProbe(t.load, kg).ok
  if (key === 'noPier') return !p.pier
  if (key === 'noBeam') return !p.beam
  if (key === 'drain') return t.flow === '向外排水'
  if (key === 'block') return p.outer > p.inner && t.flow === '静水'
  return t[key]
}
function gains(before, after, parts) {
  return Object.keys(outcomes).filter((k) => !reached(before, k, parts) && reached(after, k, parts))
}
export function learn(site, from, to, name, kg) {
  if (!from) throw new Error('先记下对照，再调整挡板或桥梁部件。')
  const before = trial(site, from),
    after = trial(site, to)
  if (from.inner !== to.inner || from.outer !== to.outer)
    throw new Error('水位变了。请在相同水位下比较部件效果。')
  const goals = gains(before, after, to)
  if (kg !== undefined) {
    const key = loadTarget(kg)
    if (reached(before, key, from))
      throw new Error('对照已经能承载 ' + kg + ' kg，请选择能验证改善的重量。')
    if (!reached(after, key, to)) throw new Error('未达到试载目标。' + loadProbe(after.load, kg).message)
  } else if (!goals.length) throw new Error('还没有新增通行、排水或防倒灌效果。')
  const label = typeof name === 'string' ? name.trim() : ''
  if (!label || label.length > 24 || /[\u0000-\u001f]/u.test(label))
    throw new Error('技能名称需 1 至 24 个字符')
  return {
    ...(kg === undefined ? { version: 1 } : { version: 2, kg }),
    name: label,
    site: { station: site.station, wood: site.wood, stone: site.stone },
    from: stateOf(from),
    to: stateOf(to),
  }
}
export function readLesson(record) {
  if (record?.version === 2) {
    checkMass(record.kg)
    return learn(record.site, record.from, record.to, record.name, record.kg)
  }
  if (record?.version !== 1) throw new Error('技能记录版本不兼容')
  return learn(record.site, record.from, record.to, record.name)
}
export function compileLesson(input) {
  const { from, to, site, kg } = readLesson(input)
  const width = crossing(site.station).width
  const goals = gains(trial(site, from), trial(site, to), to)
  if (kg !== undefined) goals.push(loadTarget(kg))
  const changed = componentKeys.filter((k) => from[k] !== to[k])
  const fill = to.deck === width
  const actions = changed.map((k) => {
    if (k === 'deck') return fill ? '铺至对岸' : '桥面留 ' + to.deck + ' 块'
    if (k === 'boards') return '挡板留 ' + to.boards + ' 块'
    return (to[k] ? '安装' : '拆下') + flags[k]
  })
  const apply = (here, current) => {
    const before = trial(here, current)
    if (goals.every((k) => reached(before, k, current))) return { reason: '现场已达到目标，无需调整' }
    const parts = stateOf(current)
    for (const key of changed) parts[key] = key === 'deck' && fill ? before.width : to[key]
    if (parts.deck > before.width) return { reason: '目标桥面超过河宽' }
    let after
    try {
      after = trial(here, parts)
    } catch (error) {
      return { reason: error.message }
    }
    const failed = goals.filter((k) => !reached(after, k, parts))
    if (failed.length) {
      let why = '请核对水位与挡板高度'
      if (failed.some((k) => targetMass(k) || ['walk', 'boat', 'cart'].includes(k))) {
        if (!after.walk) why = '桥面尚未合龙'
        else if (failed.includes('cart') || failed.some(targetMass))
          why = '承重只有 ' + after.load + ' kg'
        else why = after.channel < 3 ? '航道太窄' : '桥下净空不足'
      }
      return { reason: failed.map(targetLabel).join('、') + '未通过，' + why }
    }
    const losses = gains(after, before, parts).map(targetLabel)
    return { parts, after, losses }
  }
  // Remove one change at a time from the original proof. A resource failure
  // is not evidence that a component is structurally required.
  const evidence = changed.map((key, index) => {
    const action = actions[index]
    try {
      const without = { ...to, [key]: from[key] }
      const t = trial(site, without)
      const lost = goals.filter((k) => !reached(t, k, without)).map(targetLabel)
      return { action, lost }
    } catch (e) {
      return { action, reason: e.message }
    }
  })
  return { apply, actions, evidence, targets: goals.map(targetLabel) }
}
export function reviewLesson(record, site, current) {
  const { apply, actions, targets, evidence } = compileLesson(record)
  const width = trial(site, current).width
  const examples = stations.map(({ station, width: w }) => {
    const here = { ...site, station }
    const preset = { ...current, deck: current.deck === width ? w : Math.min(current.deck, w) }
    try {
      const result = apply(here, preset)
      return { station, reason: result.reason, losses: result.losses }
    } catch (e) {
      return { station, reason: '初始布置不可用，' + e.message }
    }
  })
  return { actions, targets, examples, evidence, ...apply(site, current) }
}
