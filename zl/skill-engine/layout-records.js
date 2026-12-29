import { compareLayouts, beginLayout, stepLayout, appendLayoutAction } from './layout-run.js'

// Preserve only inputs. Even the original scores must be computed from the
// stored conditions and both complete action sequences before reuse.
export function readLayoutRecord(raw) {
  if (raw?.version !== 1 || typeof raw.leaky !== 'boolean') throw new Error('试摆版本或板缝记录无效。')
  const { name, note, leaky, a, b } = raw
  if (
    [name, note].some((v) => typeof v !== 'string' || /[\u0000-\u001f]/.test(v)) ||
    !name.trim() ||
    name.length > 32 ||
    note.length > 120
  )
    throw new Error('请填写试摆名，最多 32 字。笔记最多 120 字。')
  if (!raw.site || !raw.parts) throw new Error('缺少试摆现场或部件记录。')
  const { station, wood, stone } = raw.site
  const { boards, deck, inner, outer, beam, pier, raised } = raw.parts
  const site = { station, wood, stone }
  const parts = { boards, deck, inner, outer, beam, pier, raised }
  const source = compareLayouts(site, parts, leaky, a, b)
  if (!source.matched || !source.a.seconds) throw new Error('请先完成两次相同水情和时长的试摆。')
  const record = {
    version: 1,
    name: name.trim(),
    note: note.trim(),
    site,
    parts,
    leaky,
    a: [...a],
    b: [...b],
  }
  return { record, source }
}

export function checkSwitches(record, parts) {
  for (const key of ['beam', 'pier', 'raised']) {
    // Replaying a switch from the opposite state would dismantle what the
    // player installed, or vice versa. Never silently invert the intent.
    if (parts[key] !== record.parts[key] && (record.a.includes(key) || record.b.includes(key)))
      throw new Error(
        '起点的' + { beam: '梁', pier: '墩', raised: '垫高' }[key] + '与记录不符，无法复现装拆顺序。',
      )
  }
}

export function revisitLayout(raw, site, parts, leaky) {
  const { record, source } = readLayoutRecord(raw)
  checkSwitches(record, parts)
  const target = compareLayouts(site, parts, leaky, record.a, record.b)
  return { record, source, target }
}

// Rebuild the slider from validated actions, retaining the evidence from
// before the visible window for the next comparison or save.
export function layoutHistory(site, parts, leaky, actions) {
  let run = beginLayout(site, parts, leaky),
    log = null
  const history = [{ run, log, action: null }]
  for (const action of actions) {
    run = stepLayout(site, run, action)
    log = appendLayoutAction(log, action)
    if (log.overflow) throw new Error('试摆记录超过 4096 步。')
    if (history.length === 61) history.shift()
    history.push({ run, log, action })
  }
  return history
}
