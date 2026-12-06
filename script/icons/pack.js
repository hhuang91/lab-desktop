// Pack rendered PNG/RGBA images into .ico, .icns and the installer .gif.
// Usage: node pack.js <render-dir> <out-dir>
const fs = require('fs')
const path = require('path')

/**
 * Reduce an opaque RGBA image to 256 colours: the most common colours at
 * 5 bits per channel, then each pixel mapped to its nearest palette entry.
 * Plenty for a flat illustration on a white background.
 */
function quantizeImage(rgba) {
  const bucketKey = i =>
    ((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3)
  const buckets = new Map()
  for (let i = 0; i < rgba.length; i += 4) {
    const key = bucketKey(i)
    let entry = buckets.get(key)
    if (entry === undefined) {
      entry = { n: 0, r: 0, g: 0, b: 0 }
      buckets.set(key, entry)
    }
    entry.n++
    entry.r += rgba[i]
    entry.g += rgba[i + 1]
    entry.b += rgba[i + 2]
  }
  const palette = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 256)
    .map(e => [e.r / e.n, e.g / e.n, e.b / e.n].map(Math.round))
  while (palette.length < 256) {
    palette.push([0, 0, 0])
  }
  const nearest = new Map()
  const indices = new Uint8Array(rgba.length / 4)
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    const key = bucketKey(i)
    let index = nearest.get(key)
    if (index === undefined) {
      let best = Infinity
      palette.forEach(([r, g, b], j) => {
        const d =
          (r - rgba[i]) ** 2 + (g - rgba[i + 1]) ** 2 + (b - rgba[i + 2]) ** 2
        if (d < best) {
          best = d
          index = j
        }
      })
      nearest.set(key, index)
    }
    indices[p] = index
  }
  return { palette, indices }
}

/** GIF-flavoured LZW with variable code sizes and a clear code at 4096. */
function lzwEncode(indices, minCodeSize) {
  const clearCode = 1 << minCodeSize
  const endCode = clearCode + 1
  let codeSize = minCodeSize + 1
  let nextCode = endCode + 1
  let dictionary = new Map()
  const bytes = []
  let buffer = 0
  let bits = 0
  const write = code => {
    buffer |= code << bits
    bits += codeSize
    while (bits >= 8) {
      bytes.push(buffer & 0xff)
      buffer >>>= 8
      bits -= 8
    }
  }

  write(clearCode)
  let prefix = indices[0]
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]
    const key = prefix * 256 + k
    const code = dictionary.get(key)
    if (code !== undefined) {
      prefix = code
      continue
    }
    write(prefix)
    if (nextCode < 4096) {
      dictionary.set(key, nextCode++)
      // The decoder lags one entry behind, so widen after passing the limit.
      if (nextCode > 1 << codeSize && codeSize < 12) {
        codeSize++
      }
    } else {
      write(clearCode)
      dictionary = new Map()
      codeSize = minCodeSize + 1
      nextCode = endCode + 1
    }
    prefix = k
  }
  write(prefix)
  write(endCode)
  if (bits > 0) {
    bytes.push(buffer & 0xff)
  }
  return Buffer.from(bytes)
}

/** A single-frame, 256-colour GIF89a. */
function encodeGif(rgba, width, height) {
  const { palette, indices } = quantizeImage(rgba)
  const screen = Buffer.alloc(7)
  screen.writeUInt16LE(width, 0)
  screen.writeUInt16LE(height, 2)
  screen[4] = 0xf7 // global colour table of 256 entries, 8-bit resolution
  const colorTable = Buffer.from(palette.flat())
  const descriptor = Buffer.alloc(10)
  descriptor[0] = 0x2c
  descriptor.writeUInt16LE(width, 5)
  descriptor.writeUInt16LE(height, 7)
  const data = lzwEncode(indices, 8)
  const blocks = [Buffer.from([8])]
  for (let i = 0; i < data.length; i += 255) {
    const chunk = data.subarray(i, i + 255)
    blocks.push(Buffer.from([chunk.length]), chunk)
  }
  blocks.push(Buffer.from([0]))
  return Buffer.concat([
    Buffer.from('GIF89a', 'ascii'),
    screen,
    colorTable,
    descriptor,
    ...blocks,
    Buffer.from([0x3b]),
  ])
}

const [renderDir, outDir] = process.argv.slice(2)
const read = name => fs.readFileSync(path.join(renderDir, name))

/** A 32-bit BMP (DIB) icon image: bottom-up BGRA plus an all-zero AND mask. */
function dib(size, rgba) {
  const header = Buffer.alloc(40)
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(size, 4)
  header.writeInt32LE(size * 2, 8) // XOR + AND masks
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4
      const dst = ((size - 1 - y) * size + x) * 4
      pixels[dst] = rgba[src + 2]
      pixels[dst + 1] = rgba[src + 1]
      pixels[dst + 2] = rgba[src]
      pixels[dst + 3] = rgba[src + 3]
    }
  }
  const maskRow = Math.ceil(size / 32) * 4
  const mask = Buffer.alloc(maskRow * size)
  return Buffer.concat([header, pixels, mask])
}

function ico(variant) {
  // BMP entries for small sizes (widest compatibility), PNG for large ones.
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const images = sizes.map(size =>
    size <= 64
      ? dib(size, read(`${variant}-${size}.rgba`))
      : read(`${variant}-${size}.png`)
  )
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  const entries = Buffer.alloc(16 * sizes.length)
  let offset = 6 + entries.length
  sizes.forEach((size, i) => {
    const e = i * 16
    entries[e] = size >= 256 ? 0 : size
    entries[e + 1] = size >= 256 ? 0 : size
    entries.writeUInt16LE(1, e + 4)
    entries.writeUInt16LE(32, e + 6)
    entries.writeUInt32LE(images[i].length, e + 8)
    entries.writeUInt32LE(offset, e + 12)
    offset += images[i].length
  })
  return Buffer.concat([header, entries, ...images])
}

function icns(variant) {
  const types = [
    ['icp4', 16],
    ['icp5', 32],
    ['ic11', 32],
    ['ic12', 64],
    ['ic07', 128],
    ['ic13', 256],
    ['ic08', 256],
  ]
  const chunks = types.map(([type, size]) => {
    const png = read(`${variant}-${size}.png`)
    const head = Buffer.alloc(8)
    head.write(type, 0, 'ascii')
    head.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([head, png])
  })
  const body = Buffer.concat(chunks)
  const head = Buffer.alloc(8)
  head.write('icns', 0, 'ascii')
  head.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([head, body])
}

function gif() {
  return encodeGif(new Uint8Array(read('splash.rgba')), 400, 400)
}

fs.mkdirSync(outDir, { recursive: true })
for (const variant of ['prod', 'dev']) {
  fs.writeFileSync(path.join(outDir, `${variant}-icon-logo.ico`), ico(variant))
  fs.writeFileSync(
    path.join(outDir, `${variant}-icon-logo-legacy.icns`),
    icns(variant)
  )
}
fs.writeFileSync(path.join(outDir, 'win32-installer-splash.gif'), gif())
console.log('packed into', outDir, fs.readdirSync(outDir).join(', '))
