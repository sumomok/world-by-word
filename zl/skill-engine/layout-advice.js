import { planLayout } from './layout-planner.js'
import { layoutGoals } from './layout-skills.js'
import { trial } from './workbench.js'

const siteFields = ({ station, wood, stone }) => ({ station, wood, stone })
const partFields = ({ boards, deck, inner, outer, beam, pier, raised }) => ({
  boards,
  deck,
  inner,
  outer,
  beam,
  pier,
  raised,
})

// Only the local server needs the two traces. Recompute the frontier there,
// then send numeric outcomes to DSH without traces, names or notebook text.
export function layoutRequest(raw, site, parts, leaky, { goal, weather, metric, limit }, preference) {
  const { a, b, version } = raw
  return {
    preference,
    site: siteFields(site),
    parts: partFields(parts),
    leaky,
    goal,
    weather,
    metric,
    limit,
    sample: {
      version,
      a,
      b,
      site: siteFields(raw.site),
      parts: partFields(raw.parts),
      leaky: raw.leaky,
    },
  }
}
export function layoutContext(request) {
  const { preference, site, parts, leaky, goal, weather, metric, limit, sample } = request
  if (
    typeof preference !== 'string' ||
    !preference.trim() ||
    preference.length > 240 ||
    !['steady', 'recorded'].includes(weather) ||
    ![sample.a, sample.b].every((row) => Array.isArray(row) && row.length <= 256)
  )
    throw new Error('试摆条件无效')
  const { control, options } = planLayout({ ...sample, name: '试摆', note: '' }, site, parts, leaky, {
    goal,
    weather,
    metric,
    limit,
  })
  if (options.length < 2) throw new Error('无需比较')
  const scores = ({ peak, inner, walking, driving, load, moves }) => ({
    peak,
    final: inner,
    walking,
    driving,
    load,
    moves,
  })
  const { width, wood, stone } = trial(site, parts)
  return {
    preference: preference.trim(),
    target: layoutGoals[goal],
    metric,
    limit,
    seconds: control.seconds,
    width,
    wood,
    stone,
    inner: parts.inner * 500,
    outer: parts.outer * 500,
    leaky,
    weather,
    control: scores(control),
    plans: options.map(({ row, shift }, index) => ({ index, shift, ...scores(row) })),
  }
}
