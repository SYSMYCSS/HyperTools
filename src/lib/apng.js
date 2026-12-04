/**
 * 最小 APNG 封装器：把一组同尺寸 PNG 帧拼成 APNG。
 *
 * APNG 规则：
 * - 第一帧使用普通 IDAT；
 * - 后续帧使用 fcTL + fdAT；
 * - 每个 fcTL / fdAT 都会占用一个递增的 sequence number；
 * - 只保留一个 IEND。
 *
 * 这里不做透明区域优化，每帧都写入完整画布，兼容性最好。
 */

const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function typeBytes(type) {
  const bytes = new Uint8Array(4)
  for (let index = 0; index < 4; index += 1) bytes[index] = type.charCodeAt(index)
  return bytes
}

function makeChunk(type, data = new Uint8Array()) {
  const chunk = new Uint8Array(12 + data.length)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, data.length)
  const typePart = typeBytes(type)
  chunk.set(typePart, 4)
  chunk.set(data, 8)
  const crcInput = new Uint8Array(4 + data.length)
  crcInput.set(typePart, 0)
  crcInput.set(data, 4)
  view.setUint32(8 + data.length, crc32(crcInput))
  return chunk
}

function parsePng(buffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes.length < 33) throw new Error('帧图片不是有效的 PNG')
  for (let index = 0; index < 8; index += 1) {
    if (bytes[index] !== SIGNATURE[index]) throw new Error('帧图片不是有效的 PNG')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const idat = []
  let ihdr = null
  let width = 0
  let height = 0
  let pos = 8
  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos)
    if (pos + 12 + length > bytes.length) throw new Error('PNG chunk 数据不完整')
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7])
    const dataStart = pos + 8
    if (type === 'IHDR') {
      if (length !== 13) throw new Error('PNG IHDR 长度不合法')
      ihdr = bytes.subarray(pos, pos + 25)
      width = view.getUint32(dataStart)
      height = view.getUint32(dataStart + 4)
    } else if (type === 'IDAT') {
      idat.push(bytes.subarray(dataStart, dataStart + length))
    } else if (type === 'IEND') {
      break
    }
    pos += 12 + length
  }
  if (!ihdr || !idat.length) throw new Error('PNG 缺少 IHDR 或 IDAT')
  return { ihdr, idat, width, height }
}

export function buildApng(frameBuffers, options = {}) {
  if (!Array.isArray(frameBuffers) || frameBuffers.length === 0) {
    throw new Error('至少需要一帧图片')
  }
  const delayMs = Math.max(1, Math.round(Number(options.delayMs) || 100))
  const loopCount = Math.max(0, Math.round(Number(options.loopCount) || 0))
  const frames = frameBuffers.map(parsePng)
  const width = frames[0].width
  const height = frames[0].height
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) {
      throw new Error('所有帧必须是相同尺寸')
    }
  }

  const parts = [SIGNATURE, frames[0].ihdr]
  const acTl = new Uint8Array(8)
  const acView = new DataView(acTl.buffer)
  acView.setUint32(0, frames.length)
  acView.setUint32(4, loopCount)
  parts.push(makeChunk('acTL', acTl))

  let sequence = 0
  frames.forEach((frame, frameIndex) => {
    const fcTl = new Uint8Array(26)
    const fcView = new DataView(fcTl.buffer)
    fcView.setUint32(0, sequence++)
    fcView.setUint32(4, width)
    fcView.setUint32(8, height)
    fcView.setUint32(12, 0)
    fcView.setUint32(16, 0)
    fcView.setUint16(20, Math.min(65535, delayMs))
    fcView.setUint16(22, 1000)
    fcView.setUint8(24, 0)
    fcView.setUint8(25, 0)
    parts.push(makeChunk('fcTL', fcTl))

    if (frameIndex === 0) {
      for (const data of frame.idat) parts.push(makeChunk('IDAT', data))
    } else {
      for (const data of frame.idat) {
        const fdAt = new Uint8Array(4 + data.length)
        const fdView = new DataView(fdAt.buffer)
        fdView.setUint32(0, sequence++)
        fdAt.set(data, 4)
        parts.push(makeChunk('fdAT', fdAt))
      }
    }
  })

  parts.push(makeChunk('IEND'))
  return new Blob(parts, { type: 'image/apng' })
}
