const repeat = (count, render) => Array.from({ length: count }, (_, i) => render(i)).join('')
const plank = (x, y, w, h, filled) =>
  filled
    ? `<rect x="${x}" y="${y + 3}" width="${w}" height="${h}" rx="2" fill="#773e22"/>
   <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#df9851" stroke="#a15a2c"/>
   <path d="M${x + 2} ${y + 2}h${w - 4} M${x + 5} ${y + h - 3}h${w * 0.4}" stroke="#ffcf86" stroke-linecap="round"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" stroke="#627f6a" stroke-dasharray="3 3" fill="#fff6"/>`

export function sketch(zone, p, t, pools) {
  if (zone === 'pile')
    return `<svg viewBox="0 0 144 106">
    <ellipse cx="72" cy="93" rx="65" ry="6" fill="#c4d4b8"/>
    <path d="M6 42V94H138V42 M23 95V99 M121 95V99" stroke="#7e8970" fill="none" stroke-width="5" stroke-linecap="round"/>
    <g opacity=".42">${repeat(3, (i) => plank(10, 72 - 11 * i, 124, 8, false))}</g>
    ${repeat(Math.max(4, t.wood), (i) => plank(9 + 32 * (i % 4), 83 - 11 * Math.floor(i / 4), 30, 8, i < t.wood))}
    </svg>`
  if (zone === 'boards') {
    const water = (x, side) => {
      const height = pools.actual[side] * 0.024
      const base = pools.reference[side] * 0.024
      return `<rect x="${x}" y="${89 - height}" width="72" height="${height}" fill="#69bdc4"/>
        <path d="M${x + 4} ${89 - height} h63" stroke="#34878e" stroke-width="2"/>
        <path d="M${x + 4} ${89 - base} h63" stroke="#aa561f" stroke-width="1.6" stroke-dasharray="4 3"/>`
    }
    return `<svg viewBox="0 0 160 106">
      ${water(4, 'inner')}${water(84, 'outer')}
      <path d="M4 30V92H156V30" fill="none" stroke="#738775" stroke-width="7"/>
      ${p.boards ? '<rect x="59" y="83" width="42" height="10" fill="#526b5b"/>' : ''}
      ${repeat(6, (i) => plank(64, 75 - i * 12, 32, 9, i < p.boards))}
      ${t.flow === '静水' ? '' : `<path d="M-15 0H15L8 -5M15 0L8 5" transform="translate(80 8) scale(${t.outward > 0 ? 1 : -1} 1)" fill="none" stroke="#166675" stroke-width="3"/>`}
    </svg>`
  }
  const y = p.raised ? 34 : 54
  const left = 180 - t.width * 14
  return `<svg viewBox="0 0 360 112">
    <rect x="0" y="78" width="360" height="34" fill="#69bdc4"/>
    <path d="M0 78h360 M0 89h360 M0 103h360" stroke="#d2f6ed" stroke-width="2" stroke-dasharray="25 10 8 12"/>
    ${[0, 360 - left].map((x) => `<rect x="${x}" y="${y + 5}" width="${left}" height="80" fill="#728375"/><rect x="${x}" y="${y}" width="${left}" height="9" rx="2" fill="#a3bb76"/>`).join('')}
    ${p.pier ? `<path d="M${left + 28 * Math.floor(t.width / 2)} ${y}V108" stroke="#56685c" stroke-width="28" stroke-dasharray="13 1"/>` : ''}
    ${p.beam ? `<rect x="${left - 4}" y="${y}" width="${t.width * 28 + 8}" height="8" fill="#82401f"/>` : ''}
    ${repeat(t.width, (i) => plank(left + 28 * i, y - 14, 26, 12, i < p.deck))}
  </svg>`
}
