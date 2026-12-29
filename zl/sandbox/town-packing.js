// Weld only complete, bit-identical vertex records, never just positions.
// Shared corners within a planar quad are common. Hard edges, paint seams,
// mirrored tangents, normal-map islands, even signed zero stay distinct.
// Only run on freshly built export buffers after any moving parts are split.
import { BufferAttribute } from 'three'

export function packVertices(geometry) {
  const count = geometry.attributes.position?.count
  if (!count || geometry.index || Object.keys(geometry.morphAttributes).length) return false
  const fields = Object.values(geometry.attributes)
  if (
    fields.some(
      (a) => a.isInterleavedBufferAttribute || a.count !== count || !(a.array instanceof Float32Array),
    )
  )
    return false
  const columns = fields.map(({ array, itemSize }, i) => ({
    attr: fields[i],
    bits: new Uint32Array(array.buffer, array.byteOffset, array.length),
    width: itemSize,
  }))
  // With a load of at most 50%, linear probing is cheap. A hash match
  // always gets a full comparison before we reuse an earlier vertex.
  const table = new Uint32Array(2 ** Math.ceil(Math.log2(count * 2)))
  const mask = table.length - 1
  const remap = new Uint32Array(count)
  const sources = new Uint32Array(count)
  let unique = 0
  for (let i = 0; i < count; i++) {
    let hash = 2166136261
    for (const { bits, width } of columns) {
      for (let k = i * width, end = k + width; k < end; k++) hash = Math.imul(hash ^ bits[k], 16777619)
    }
    let slot = (hash ^ (hash >>> 16)) & mask
    probe: while (table[slot]) {
      const other = sources[table[slot] - 1]
      for (const { bits, width } of columns) {
        for (let k = 0; k < width; k++)
          if (bits[width * i + k] !== bits[width * other + k]) {
            slot = (slot + 1) & mask
            continue probe
          }
      }
      break
    }
    if (!table[slot]) {
      sources[unique++] = i
      table[slot] = unique
    }
    remap[i] = table[slot] - 1
  }
  // The maximum index value in each glTF component type is reserved.
  const narrow = unique <= 65535
  const stride = columns.reduce((n, c) => n + c.width * 4, 0)
  if ((count - unique) * stride <= (narrow ? 2 : 4) * count) return false
  for (const { bits, width, attr } of columns) {
    // Do not mutate typed arrays possibly shared between source attributes.
    const data = new Uint32Array(unique * width)
    for (let i = 0; i < unique; i++) {
      const start = sources[i] * width
      for (let k = 0; k < width; k++) data[i * width + k] = bits[start + k]
    }
    attr.array = new Float32Array(data.buffer)
    attr.count = unique
  }
  geometry.setIndex(new BufferAttribute(narrow ? new Uint16Array(remap) : remap, 1))
  return true
}
