import { crossing, stations } from './river.js'
import { measure, trial, checkMass, checkCrossing } from './workbench.js'
import { beginFlume, adjustFlume } from './flume.js'

export const draftActionLimit = 4096
function text(value, limit) {
  if (typeof value !== 'string' || value.length > limit || /[\u0000-\u001f]/.test(value))
    throw new Error('名称或笔记无效')
  return value.trim()
}
function copyParts({ boards, deck, inner, outer, beam, pier, raised }) {
  return { boards, deck, inner, outer, beam, pier, raised }
}
function copySite({ station, wood, stone }) {
  crossing(station)
  return { station, wood, stone }
}

// The stored water record is an input log. No volumes, clocks, forecasts or
// success flags come from storage. Replay also checks temporary material peaks.
export function replayWater(site, parts, { actions, leaky }) {
  if (!Array.isArray(actions) || actions.length > draftActionLimit || typeof leaky !== 'boolean')
    throw new Error('试验渠记录无效或超过 4096 步')
  let state = beginFlume(site, parts, leaky)
  let history = [state]
  const undo = []
  for (const [i, action] of actions.entries()) {
    try {
      state = adjustFlume(site, parts, state, action)
    } catch (error) {
      throw new Error('试验渠第 ' + (i + 1) + ' 步 · ' + error.message)
    }
    if (i >= actions.length - 60) undo.push(history)
    history = action === 'tick' ? [...history.slice(-60), state] : [...history.slice(0, -1), state]
  }
  return { state, history, undo }
}

function copyLoad(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('试载目标无效')
  const { kg, enabled, boat, noPier, noBeam = false } = input
  checkMass(kg)
  if (
    [enabled, boat, noPier, noBeam].some((value) => typeof value !== 'boolean') ||
    (!enabled && (boat || noPier || noBeam))
  )
    throw new Error('试载条件无效')
  return { kg, enabled, boat, noPier, ...(noBeam ? { noBeam } : {}) }
}

export function readDraft(raw) {
  if (
    ![1, 2].includes(raw?.version) ||
    !Number.isSafeInteger(raw.time) ||
    raw.time < 0 ||
    raw.time > 8640000000000000
  )
    throw new Error('实验草稿版本或时间无效')
  const name = text(raw.name, 32),
    note = text(raw.note, 120)
  if (!name) throw new Error('请先填写草稿名')
  const site = copySite(raw.site),
    parts = copyParts(raw.parts),
    pinned = raw.pinned ? copyParts(raw.pinned) : null
  if (pinned) trial(site, pinned)
  replayWater(site, parts, raw.water)
  return {
    ...(raw.version === 2 ? { version: 2, load: copyLoad(raw.load) } : { version: 1 }),
    time: raw.time,
    name,
    note,
    site,
    parts,
    pinned,
    water: { leaky: raw.water.leaky, actions: [...raw.water.actions] },
  }
}

// A full deck means "to the far bank". A partial attempt preserves the
// actual number of planks, so even a failed design can be studied elsewhere.
export function adaptDraft(raw, target) {
  return restore(readDraft(raw), target)
}
function restore(draft, target) {
  const site = copySite(target)
  const width = crossing(site.station).width
  const oldWidth = crossing(draft.site.station).width
  function fit(parts, label) {
    const deck = parts.deck === oldWidth ? width : parts.deck
    if (deck > width) throw new Error(label + '的桥面超过新跨度，无法原样复验。')
    const next = { ...parts, deck }
    const result = measure(site, next)
    const costs = [
      result.wood < 0 && '缺 ' + -result.wood + ' 木',
      result.stone < 0 && '缺 ' + -result.stone + ' 石',
    ].filter(Boolean)
    if (costs.length) throw new Error(label + ' · ' + costs.join('、'))
    return next
  }
  const parts = fit(draft.parts, '试搭'),
    pinned = draft.pinned ? fit(draft.pinned, '对照') : null
  const flow = replayWater(site, parts, draft.water)
  const original = trial(draft.site, draft.parts)
  const result = trial(site, parts)
  const load = draft.load
  const checks = load
    ? {
        original: checkCrossing(original, draft.parts, load.kg, load),
        result: checkCrossing(result, parts, load.kg, load),
        pinned: pinned ? checkCrossing(trial(site, pinned), pinned, load.kg, load) : null,
      }
    : undefined
  return {
    ...(load ? { load, checks } : {}),
    parts,
    pinned,
    water: draft.water,
    flow,
    original,
    result,
  }
}

// Validate the stored sample once. Crossings of equal width have identical
// bench rules, including peak plank demand during the recorded water changes.
export function reviewDraftSites(raw, site) {
  const draft = readDraft(raw)
  if (!draft.load) throw new Error('这份草稿没有记录试载总重。')
  const cache = new Map()
  return stations.map(({ station, width }) => {
    if (!cache.has(width)) {
      try {
        const { result, checks } = restore(draft, { ...site, station })
        cache.set(width, { load: result.load, ...checks.result })
      } catch (e) {
        cache.set(width, { reason: e.message })
      }
    }
    return { station, width, ...cache.get(width) }
  })
}

// Keep external volumes and elapsed time identical. The new design holds
// its selected boards in place instead of copying interventions from the draft.
export function compareWater(raw, site, parts, leaky) {
  const draft = readDraft(raw)
  const candidate = { ...copyParts(parts), inner: draft.parts.inner, outer: draft.parts.outer }
  let saved = beginFlume(draft.site, draft.parts, draft.water.leaky)
  let fixed = beginFlume(site, candidate, leaky)
  const series = [{ saved: saved.actual.inner, fixed: fixed.actual.inner }]
  for (const [index, action] of draft.water.actions.entries()) {
    saved = adjustFlume(draft.site, draft.parts, saved, action)
    if (action === 'insert' || action === 'remove') continue
    try {
      fixed = adjustFlume(site, candidate, fixed, action)
    } catch {
      throw new Error('第 ' + (index + 1) + ' 步无法施加相同涨退水量，不能公平比较。')
    }
    if (action === 'tick') series.push({ saved: saved.actual.inner, fixed: fixed.actual.inner })
  }
  return { saved, fixed, series }
}
