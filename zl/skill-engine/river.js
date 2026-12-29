// The renderer and the simulation use the same surveyed cross-sections.
// station counts metres downstream from the first buildable reach.
export const defaultStation = 5
export const widths = Object.freeze([6, 6, 7, 7, 8, 8, 8, 9, 9, 10, 10])
export const stations = Object.freeze(
  widths.map((width, i) =>
    Object.freeze({
      station: i,
      z: i - 2,
      width,
      detour: 2 * Math.abs(i - defaultStation),
      name:
        i < 2
          ? '石峡口'
          : i < 4
            ? '北浅滩'
            : i === 5
              ? '村道渡口'
              : i < 7
                ? '河心滩'
                : i < 9
                  ? '金穗湾'
                  : '南河湾',
    }),
  ),
)
export function crossing(i) {
  if (!Number.isInteger(i) || i < 0 || i >= stations.length)
    throw new Error('桥址必须位于可勘测的河段内')
  return stations[i]
}
export const bend = (z) => 0.88 * Math.cos(z * 0.36) - 0.11 * z + 1
export function radius(z) {
  if (z < -6) return 3.25 + 0.48 * Math.sin((z + 6) * 0.55)
  if (z <= -2) return 3.25
  if (z >= 8) return 5.25 + 0.36 * Math.sin((z - 8) * 0.54)
  const i = Math.floor(z + 2),
    f = z + 2 - i
  return 0.25 + (widths[i] * (1 - f) + widths[i + 1] * f) * 0.5
}
export const stationTitle = (i) => crossing(i).name + ' · ' + String(i + 1).padStart(2, '0') + ' 号'
