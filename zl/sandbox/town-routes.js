// Street furniture follows the service with the highest positive bonus.
// Fixed tie order makes the same blueprint look identical after import.
export const services = Object.freeze({
  supply: { metric: '给养', color: '#a1ec8d' },
  craft: { metric: '营造', color: '#83d5ff' },
  trade: { metric: '商贸', color: '#ffc767' },
  life: { metric: '宜居', color: '#ff9ca1' },
})
const entries = Object.entries(services)
export function serviceFor(bonus) {
  let type,
    score = 0
  for (const [key, { metric }] of entries) {
    if (bonus[metric] > score) {
      type = key
      score = bonus[metric]
    }
  }
  return type
}
const key = (p) => p.x + p.z * 7
function best(sum) {
  const type = serviceFor(sum)
  return { type, color: services[type].color }
}
function add(map, id, entry, bonus) {
  if (!map.has(id)) map.set(id, { entry, sum: {} })
  const sum = map.get(id).sum
  for (const [k, v] of Object.entries(bonus)) if (v > 0) sum[k] = (sum[k] ?? 0) + v
}
function values(map) {
  return [...map.keys()].sort().map((key) => {
    const { entry, sum } = map.get(key)
    return { ...entry, ...best(sum) }
  })
}

// A three-building link only needs two segments. Prefer shared sides to
// diagonals. A road crossing may carry two paths but gets just one prop.
export function streetLayout(active) {
  const paths = new Map(),
    sites = new Map()
  for (const { link, cells } of active) {
    const pairs = []
    for (const cell of cells)
      for (const other of cells) {
        if (key(cell) >= key(other)) continue
        const dx = other.x - cell.x,
          dz = other.z - cell.z
        const length = dx * dx + dz * dz
        if (length > 2) continue
        pairs.push({ a: cell, b: other, dx, dz, length })
      }
    pairs.sort((l, r) => l.length - r.length || key(l.a) - key(r.a) || key(l.b) - key(r.b))
    for (const { a, b, dx, dz } of pairs.slice(0, cells.length - 1)) {
      const x = (a.x + b.x - 6) * 1.5,
        z = (a.z + b.z - 6) * 1.5
      const along = dx === 0 ? 'x' : dz === 0 ? 'z' : 'corner'
      add(sites, x + ',' + z, { x, z, along }, link.bonus)
      add(paths, key(a) + '-' + key(b), { a, b, x, z, dx, dz }, link.bonus)
    }
  }
  return { paths: values(paths), sites: values(sites) }
}
