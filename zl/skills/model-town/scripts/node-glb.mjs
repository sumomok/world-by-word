// The CLI runs in its own Node process. Supply just the binary export and
// unflipped RGBA DataTexture operations used by this pinned Three.js exporter.
// Neither a browser, native image library nor a network connection is needed.
import { crc32, deflateSync } from 'node:zlib'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { exportGLB } from '../../../sandbox/town-kit.js'

function chunk(type, bytes) {
  const output = Buffer.alloc(bytes.length + 12)
  output.writeUInt32BE(bytes.length, 0)
  output.write(type, 4, 'ascii')
  output.set(bytes, 8)
  output.writeUInt32BE(crc32(output.subarray(4, -4)), output.length - 4)
  return output
}

function png({ data, width, height }) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  // Start each row with filter 0. Alpha and packed ORM channels must survive
  // a byte-for-byte round trip without a canvas colour-space conversion.
  const stride = width * 4
  const rows = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++)
    rows.set(data.subarray(y * stride, (y + 1) * stride), 1 + y * (stride + 1))
  return new Blob(
    [
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ],
    { type: 'image/png' },
  )
}

class Rgba {
  constructor(data, width, height) {
    if (!(data instanceof Uint8ClampedArray) || data.length !== width * height * 4)
      throw Error('纹理不是 RGBA8。')
    Object.assign(this, { data, width, height })
  }
}
class TextureCanvas {
  getContext(kind) {
    if (kind !== '2d') throw Error('只支持 RGBA 纹理。')
    return this
  }
  putImageData(image, x, y) {
    if (x || y || this.width !== image.width || this.height !== image.height)
      throw Error('不支持纹理缩放。')
    this.image = image
  }
  async convertToBlob({ type }) {
    if (!this.image || type !== 'image/png') throw Error('仅支持嵌入 PNG。')
    return png(this.image)
  }
}
class BinaryReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}

export async function withNodeGlb(write) {
  const installed = []
  try {
    for (const [name, value] of Object.entries({
      FileReader: BinaryReader,
      ImageData: Rgba,
      OffscreenCanvas: TextureCanvas,
    })) {
      if (typeof globalThis[name] !== 'undefined') continue
      globalThis[name] = value
      installed.push(name)
    }
    return Buffer.from(await write(GLTFExporter))
  } finally {
    for (const name of installed) delete globalThis[name]
  }
}

export async function glb(town, plan, animated, streets = []) {
  return withNodeGlb((Exporter) => exportGLB(town, plan, { animated, streets, Exporter }))
}
