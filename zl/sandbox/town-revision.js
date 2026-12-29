// Part numbers in a file are one-based. The editor uses zero-based indices.
// Always create a new building; the map and each undo entry can share the rest.
export function reviseBuilding(original, index, action) {
  const parts = original.parts?.slice() ?? []
  const updated = { ...original, parts }
  const current = parts[index]
  const n = index + 1
  const binding = original.rotors?.find((r) => r.parts.includes(n))
  let selected = index
  if (action.kind !== 'add' && !current) throw Error('请选择已有构件。')
  switch (action.kind) {
    case 'land':
      if (action.building.parts.length !== parts.length) throw Error('构件组已变化，请重新检查。')
      updated.parts = action.building.parts
      break
    case 'set':
      parts[index] = [...action.row]
      break
    case 'remove':
      parts.splice(index, 1)
      selected = Math.min(index, parts.length - 1)
      if (original.rotors) {
        updated.rotors = original.rotors
          .map((r) => ({ ...r, parts: r.parts.filter((i) => i !== n).map((i) => (i > n ? i - 1 : i)) }))
          .filter((r) => r.parts.length)
        if (!updated.rotors.length) delete updated.rotors
      }
      if (!parts.length) {
        if (original.replace) throw Error('自建建筑至少需要一个构件。')
        delete updated.parts
      }
      break
    case 'add':
      selected = parts.push([...action.row]) - 1
      break
    case 'copy': {
      const copy = [...current]
      selected = parts.push(copy) - 1
      if (binding)
        updated.rotors = original.rotors.map((r) =>
          r === binding ? { ...r, parts: [...r.parts, parts.length] } : r,
        )
      break
    }
    default:
      throw Error('未知构件操作。')
  }
  return { updated, selected }
}

// A field edit may produce many valid values before the user leaves it.
// Keep one undo point per gesture. A failed check never mutates history.
export function revisions(plan, check) {
  const past = [],
    future = []
  let group
  const first = plan.buildings.findIndex((b) => b.parts)
  let state = { plan, site: Math.max(0, first), index: first < 0 ? -1 : 0 }
  function select(site, index) {
    group = null
    state = { ...state, site, index }
  }
  function revise(action, session) {
    const { plan, site, index } = state
    const { updated, selected } = reviseBuilding(plan.buildings[site], index, action)
    const modified = { ...plan, buildings: plan.buildings.map((b, i) => (i === site ? updated : b)) }
    check(modified)
    if (JSON.stringify(updated) === JSON.stringify(plan.buildings[site])) return false
    if (!session || session !== group) {
      past.push(state)
      if (past.length > 64) past.shift()
    }
    group = session
    future.length = 0
    state = { site, index: selected, plan: modified }
    return true
  }
  function step(from, to) {
    if (!from.length) return
    group = null
    to.push(state)
    state = from.pop()
  }
  return {
    get current() {
      return state
    },
    get canUndo() {
      return !!past.length
    },
    get canRedo() {
      return !!future.length
    },
    select,
    revise,
    undo: () => step(past, future),
    redo: () => step(future, past),
  }
}

// Preserve compact designs for neighbouring buildings that were only viewed.
export function revisionSource(source, original, draft) {
  return {
    ...source,
    buildings: draft.buildings.map((b, i) =>
      JSON.stringify(b) === JSON.stringify(original.buildings[i]) ? source.buildings[i] : b,
    ),
  }
}
