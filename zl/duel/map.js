import { names, lanes } from './engine.js'

// Flat tactical chart. Only public impact history and the current observation
// affect the drawing. Coordinates are fixed so a replay never moves the map.
const rings = [
  { x: 95, y: 48, r: 572, b: 385, k: 49, port: [122, 217, 312] },
  { x: 155, y: 94, r: 477, b: 339, k: 36, port: [151, 217, 283] },
  { x: 218, y: 140, r: 384, b: 294, k: 25, port: [180, 217, 254] },
]
const coast =
  'M-30 -40H354Q362 8 410 4T512 16Q556 8 583 46L616 63 611 113 627 150 609 181 618 225 610 264 633 290 601 354 593 391 530 403 490 450H-30Z'
const defs = `<defs>
 <linearGradient id="sea" x2="0.3" y2="1"><stop stop-color="#206066"/><stop offset="1" stop-color="#103b42"/></linearGradient>
 <linearGradient id="land" x1="0" x2="1" y1="0" y2=".5"><stop stop-color="#294d43"/><stop offset="1" stop-color="#57735b"/></linearGradient>
 <pattern id="waves" width="38" height="16" patternUnits="userSpaceOnUse"><path d="M-19 15Q0 -9 19 15Q38 -9 57 15 M-19 21Q0 -3 19 21Q38 -3 57 21 M0 23Q19 -1 38 23" fill="none" stroke="#83b7aa" stroke-opacity=".28" stroke-width=".85"/></pattern>
 <pattern id="grid" width="46" height="46" patternUnits="userSpaceOnUse"><path d="M46 0H0V46" stroke="#fff3b8" opacity=".12" fill="none"/></pattern>
 <g id="house"><path d="M-6 1L6 1V6H-6Z" fill="#d7ae73"/><path d="M-8 2L-5 -3H5L8 2Z" fill="#203e39" stroke="#c1bd8e" stroke-width=".8"/><path d="M0 3V6" stroke="#29443b" stroke-width="3"/></g>
 <g id="tower" stroke-linejoin="round"><path d="M-13 8H13V11H-13Z" fill="#b5996b"/><path d="M-10 -4H10V8H-10Z" fill="#d7a66d" stroke="#4a4131"/><path d="M-5 8V4A5 5 0 1 1 5 4V8Z" fill="#1d413e"/><path d="M-15 -6Q-8 -4 -3 -12H3Q9 -4 15 -6Q12 -1 0 -2Q-12 -1 -15 -6" fill="#273e39" stroke="#f3d394" stroke-width="1.4"/><path d="M0 -12V-15" stroke="#ffe4aa" stroke-width="2"/></g>
 <g id="tree"><path d="M0 -9L-5 1H-2L-7 7H7L2 1H5Z" fill="#153e38" stroke="#88a272" stroke-width=".6"/></g>
 <g id="ship"><path d="M-18 0L-10 6H10L17 0Z" fill="#a86643" stroke="#efcc90"/><path d="M0 -24V3" stroke="#d6c18e" stroke-width="1.7"/><path d="M-2 -21Q-11 -15 -11 -3H-2Z M2 -17Q9 -12 9 -4H2Z" fill="#ebd5ae"/><path d="M0 -24L12 -20L0 -18" fill="#eb7541"/></g>
 <g id="peak"><path d="M-40 26L-21 1L-12 -3L0 -25L8 -15L16 1L27 6L43 26" fill="#21453e" stroke="#8fa67d" stroke-width="1.2"/><path d="M-24 14L-10 3L0 -23L10 2L19 12 M-18 16L-4 0L-1 -12L4 2L8 4 M-9 13L0 3L9 14" fill="none" stroke="#a8b687" opacity=".55"/></g>
 </defs>`
const symbol = (type, x, y, s = 1) =>
  `<use href="#${type}" transform="translate(${x} ${y}) scale(${s})"/>`
const contour = ({ x, y, r, b, k }) =>
  `M${x + k} ${y}H${r - k}L${r} ${y + k}V${b - k}L${r - k} ${b}H${x + k}L${x} ${b - k}V${y + k}Z`
function base() {
  let s =
    defs +
    `<rect width="800" height="430" fill="url(#sea)"/><rect width="800" height="430" fill="url(#waves)"/>`
  for (const width of [44, 32, 19])
    s += `<path d="${coast}" stroke="#73b5a7" stroke-opacity=".15" fill="none" stroke-width="${width}" stroke-linejoin="round"/>`
  s += `<path d="${coast}" stroke="#b9b989" stroke-width="2" fill="url(#land)"/><rect width="800" height="430" fill="url(#grid)"/>`
  for (let i = 0; i < 18; i++)
    s += symbol('peak', 7 + ((i * 57) % 65), 36 + i * 24, 0.6 + (i % 4) * 0.22)
  for (let i = 0; i < 95; i++)
    s += symbol(
      'tree',
      i % 3 === 0 ? (i * 79) % 515 : 8 + ((i * 83) % 75),
      i % 3 === 0 ? (i % 2 ? 404 : 24) + (i % 11) : 10 + ((i * 109) % 428),
      0.52 + (i % 6) * 0.06,
    )
  for (const [i, r] of rings.entries()) {
    const d = contour(r)
    s += `<path d="${d}" fill="#314d41" stroke="#193f3e" stroke-width="20"/>
   <path d="${d}" fill="${['#7b805d', '#66765b', '#7c8058'][i]}" stroke="#52918a" stroke-width="14"/>
   <path d="${d}" fill="none" stroke="#b2c292" stroke-width="9"/>`
    for (let y = r.y + 18; y < r.b - 9; y += 16) {
      for (let x = r.x + 18; x < r.r - 14; x += 19) {
        if (x < r.x + r.k + 4 && (y < r.y + 29 || y > r.b - 22)) continue
        if (x > r.r - r.k - 5 && (y < r.y + 30 || y > r.b - 23)) continue
        if (
          i < 2 &&
          x >= rings[i + 1].x - 11 &&
          x <= rings[i + 1].r + 11 &&
          y > rings[i + 1].y - 12 &&
          y < rings[i + 1].b + 11
        )
          continue
        if (i === 2 && (Math.abs(y - 217) < 37 || x >= 350)) continue
        const n = (x * 17 + y * 5) % 13
        if (n !== 1) s += symbol(n % 4 === 0 ? 'tree' : 'house', x, y, n % 2 ? 0.84 : 0.7)
      }
    }
    s += `<path id="wash${i}" d="${d}" fill="#126272" opacity="0"/>`
  }
  for (let l = 0; l < 3; l++) {
    const offset = l - 1
    const points =
      `800,${217 + offset * 123} 633,${217 + offset * 107} ` +
      rings.map((r) => r.r + ',' + r.port[l]).join(' ') +
      ` 330,${217 + offset * 33}`
    s += `<polyline points="${points}" stroke="#274c48" stroke-width="15" fill="none"/><polyline points="${points}" stroke="#508c83" stroke-width="11" fill="none"/><polyline points="${points}" stroke="#d0e4ba" stroke-width="1.1" stroke-dasharray="7 9" opacity=".69" fill="none"/>`
  }
  for (const [i, r] of rings.entries()) {
    const d = contour(r)
    s += `<g id="wall${i}" fill="none" stroke-linejoin="round"><path d="${d}" stroke="#1e3833" stroke-width="10" transform="translate(0 4)"/><path d="${d}" stroke="currentColor" stroke-width="8"/><path d="${d}" stroke="#5b573f" stroke-width="3.5" stroke-dasharray="2.5 5"/></g>`
    for (const [x, y] of [
      [r.x + r.k, r.y],
      [r.r - r.k, r.y],
      [r.x + r.k, r.b],
      [r.r - r.k, r.b],
      [r.x, 217],
    ])
      s += symbol('tower', x, y, 0.83)
    for (const [j, y] of r.port.entries()) {
      s += `<g id="port${i}${j}"><circle cx="${r.r}" cy="${y}" r="17" fill="#364d3e" stroke="#f3d090" stroke-width="1.5"/>${symbol('tower', r.r, y, 1)}</g><path id="rush${i}${j}" d="M${r.r + 68} ${y + 9 * (j - 1)}L${r.r + 22} ${y}l9 -6m-9 6l9 6" fill="none" stroke-width="3.2" stroke-linecap="round" stroke="#ffb270" opacity="0"/>`
    }
    const x = [272, 286, 295][i]
    s += `<rect id="label${i}" x="${x - 46}" y="${r.y - 14}" width="92" height="28" rx="5" stroke="#dbc592" stroke-width="1.1"/><text x="${x}" y="${r.y + 6}" text-anchor="middle" font-size="17" letter-spacing="3" fill="#fff3d2" font-weight="bold">${names[i]}</text>`
  }
  s += `<path d="M248 245H343M256 239H336" stroke="#d6b681" stroke-width="5"/>${symbol('tower', 296, 221, 2.3)}${symbol('tower', 296, 201, 1.65)}${symbol('tower', 296, 184, 1.12)}`
  for (let l = 0; l < 3; l++) {
    const y = 217 + (l - 1) * 114
    s += symbol('ship', 652, y - 4, 1.13) + symbol('ship', 680, y + 10, 0.68)
    s += `<text x="714" y="${y - 14}" text-anchor="middle" font-size="16" letter-spacing="2" fill="#fbe9c7">${lanes[l]}</text><text id="hp${l}" x="714" y="${y + 27}" text-anchor="middle" font-size="17" fill="#ffe2a9"></text>`
  }
  s += `<g fill="#ebdcb6" font-size="23" opacity=".72"><text x="764" y="195">东</text><text x="764" y="224">海</text></g><g transform="translate(44,364)" fill="#ffdfae" font-size="14" text-anchor="middle"><circle r="18" fill="#244b45" stroke="#e5ce94"/><text y="-24">北</text><path d="M0 -14L-6 10L0 5L6 10Z"/></g>`
  return s
}
export function chart(el) {
  el.innerHTML = base()
  const part = (id) => el.querySelector('#' + id)
  return (state) => {
    state.walls.forEach((w, i) => {
      const active = w.attackable
      part('wall' + i).style.color = w.fallen ? '#8caf9e' : active ? '#ffd379' : '#d2c6a0'
      part('wall' + i).style.opacity = w.fallen ? 0.36 : 1
      part('wash' + i).style.opacity = w.fallen ? 0.85 : 0
      part('label' + i).style.fill = w.fallen ? '#345e60' : active ? '#ad482e' : '#173e3e'
      for (const j of [0, 1, 2]) {
        const port = part('port' + i + j)
        port.style.opacity = w.hp?.[j] === 0 ? 0 : w.fallen ? 0.55 : 1
        const struck = state.last?.wall === i && state.last.impacts[j] > 0
        part('rush' + i + j).style.opacity = struck ? 1 : 0
        port.firstElementChild.style.fill = struck
          ? '#bf492e'
          : w.slots?.[j]
            ? '#2978a1'
            : '#364d3e'
        if (i === Math.min(2, state.front)) part('hp' + j).textContent = w.hp[j] + '%'
      }
    })
  }
}
