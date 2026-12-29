import { checkMass } from './workbench.js'
import { loadTarget, targetMass } from './lessons.js'

// Use only an explicit total in this turn. Do not round fractional kilograms
// or turn the last number in a range or arithmetic expression into a target.
const unit = /公斤|千克|吨|kgs?(?![a-z])|(?<=\d)\s*t(?![a-z])/gi
const example = '请只写一个含车身的总重，例如「总重 600 kg」。'
export function requestedMass(goal) {
  const text = goal.normalize('NFKC').toLowerCase()
  const units = Array.from(text.matchAll(unit))
  if (!units.length) return
  if (units.length !== 1) throw new Error(example)
  const { index, 0: suffix } = units[0]
  const prefix = text.slice(0, index).trimEnd()
  const value = prefix.match(/(\d+)(?:\.(\d+))?$/)
  if (!value) throw new Error(example)
  const before = prefix.slice(0, value.index).trimEnd()
  const after = text.slice(index + suffix.length).trimStart()
  if (
    /[\d.+\-−~～—×*÷/<>≤≥]$|\d\s*[,至到或和、]$|[a-z]\d*$|负$|不到$|超过$|不含车身$|(?:净重|载货|货物重|再加|增加|减去|少于|多于|不超过|最多|低于|不是|不要|大于|小于|不满|不足|大约|约)$/.test(
      before,
    ) ||
    /^(?:[\d+\-−~/×*]|左右|以内|以下|以上的?不|每|至\d|到\d)/.test(after)
  )
    throw new Error(example)
  const decimals = suffix === '吨' || suffix.trim() === 't' ? 3 : 0
  const fraction = (value[2] || '').replace(/0+$/, '')
  if (fraction.length > decimals) throw new Error('试载总重请精确到整数公斤。')
  return checkMass(Number(value[1] + fraction.padEnd(decimals, '0')))
}

export function boatRequired(goal) {
  const text = goal
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(
      /(?:不需要|不用|不必|不要求|不要|无需|不考虑|不想|不|别)(?:再|让|保留|兼顾)?(?:小船|船只|船|通船|行船|通航|试航|过船|高桥)/g,
      '',
    )
  return /通船|行船|通航|试航|过船|高桥|小船|船只|船能过|船通过|让船过/.test(text)
}

export function excludesPier(goal) {
  return /(?:不|不要|不许|禁止|不能|别|无)(?:用|设|加|建|装|设置|安装|使用)?桥?墩/.test(
    goal.replace(/\s/g, ''),
  )
}

export function excludesBeam(goal) {
  return /(?:不|不要|不许|禁止|不能|别|无)(?:用|设|加|架|装|设置|安装|使用)?横?梁/.test(
    goal.replace(/\s/g, ''),
  )
}
export function loadRequirements(goal, selected) {
  const kg = requestedMass(goal)
  const required = [...selected]
  const noPier = excludesPier(goal),
    noBeam = excludesBeam(goal)
  if (noPier && !required.includes('noPier')) required.push('noPier')
  if (noBeam && !required.includes('noBeam')) required.push('noBeam')
  if (kg === undefined) {
    if ((noPier || noBeam) && boatRequired(goal) && !required.includes('boat')) required.push('boat')
    return required
  }
  const target = loadTarget(kg)
  if (required.some((key) => targetMass(key) && key !== target))
    throw new Error('文字总重与勾选的试载目标不同，请统一重量后再预演。')
  if (!required.includes(target)) required.push(target)
  if (boatRequired(goal) && !required.includes('boat')) required.push('boat')
  return required
}
