/**
 * 文本文件转码：BOM 识别、源编码猜测与文件字节转换。
 * 只处理文本文件，不负责图片、音视频等二进制格式。
 */

import { getTextFormat } from './textCodec'

const BOM_SIGNATURES = [
  { formatId: 'utf-32le', bytes: [0xff, 0xfe, 0x00, 0x00] },
  { formatId: 'utf-32be', bytes: [0x00, 0x00, 0xfe, 0xff] },
  { formatId: 'utf-16le', bytes: [0xff, 0xfe] },
  { formatId: 'utf-16be', bytes: [0xfe, 0xff] },
  { formatId: 'utf-8', bytes: [0xef, 0xbb, 0xbf] }
]

function startsWith(bytes, prefix) {
  if (bytes.length < prefix.length) return false
  return prefix.every((value, index) => bytes[index] === value)
}

function concatBytes(prefix, body) {
  if (!prefix?.length) return body
  const out = new Uint8Array(prefix.length + body.length)
  out.set(prefix, 0)
  out.set(body, prefix.length)
  return out
}

const gbkProbe = new TextDecoder('gbk', { fatal: true })

function textMetrics(text) {
  const sample = text.slice(0, 2000)
  let controls = 0
  let cjk = 0
  let latin = 0
  let ascii = 0
  for (const char of sample) {
    const code = char.codePointAt(0)
    if (code < 0x80) {
      ascii += 1
      if ((code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f) controls += 1
    } else if (code >= 0x4e00 && code <= 0x9fff) {
      cjk += 1
    } else if (code >= 0x80 && code <= 0x2ff) {
      latin += 1
      if (code >= 0x80 && code <= 0x9f) controls += 1
    }
  }
  const length = sample.length || 1
  return {
    length: sample.length,
    controlRatio: controls / length,
    cjk,
    latinRatio: latin / length,
    asciiRatio: ascii / length
  }
}

function tryDecodeGbk(bytes) {
  try {
    return gbkProbe.decode(bytes)
  } catch {
    return null
  }
}

export function detectBom(bytes) {
  for (const signature of BOM_SIGNATURES) {
    if (startsWith(bytes, signature.bytes)) {
      return { formatId: signature.formatId, length: signature.bytes.length }
    }
  }
  return null
}

export function bomFor(formatId) {
  const signature = BOM_SIGNATURES.find((item) => item.formatId === formatId)
  return signature ? Uint8Array.from(signature.bytes) : null
}

export function stripBom(bytes, formatId) {
  const bom = bomFor(formatId)
  if (bom && startsWith(bytes, bom)) return bytes.subarray(bom.length)
  return bytes
}

export function defaultBomEnabled(formatId) {
  return formatId === 'utf-16le' || formatId === 'utf-16be' || formatId === 'utf-32le' || formatId === 'utf-32be'
}

/**
 * 自动猜测文本文件的源编码。
 * 优先看 BOM，其次对无 BOM 的 UTF-16 / UTF-32 做零字节分布判断，
 * 再比较严格 UTF-8 与 ANSI / GBK 的解码结果。
 * 无法判断时返回空字符串，由用户手动选择。
 */
export function guessTextFormat(bytes) {
  const bom = detectBom(bytes)
  if (bom) return bom.formatId
  if (!bytes.length) return 'utf-8'

  const sampleLength = Math.min(bytes.length, 256)

  if (bytes.length % 4 === 0 && sampleLength >= 8) {
    const groups = Math.floor(sampleLength / 4)
    let z0 = 0
    let z1 = 0
    let z2 = 0
    let z3 = 0
    for (let index = 0; index < groups * 4; index += 4) {
      if (bytes[index] === 0) z0 += 1
      if (bytes[index + 1] === 0) z1 += 1
      if (bytes[index + 2] === 0) z2 += 1
      if (bytes[index + 3] === 0) z3 += 1
    }
    if ((z1 + z2 + z3) / (groups * 3) > 0.75 && z0 / groups < 0.3) return 'utf-32le'
    if ((z0 + z1 + z2) / (groups * 3) > 0.75 && z3 / groups < 0.3) return 'utf-32be'
  }

  if (bytes.length % 2 === 0 && sampleLength >= 4) {
    const units = Math.floor(sampleLength / 2)
    let zeroEven = 0
    let zeroOdd = 0
    for (let index = 0; index < units * 2; index += 2) {
      if (bytes[index] === 0) zeroEven += 1
      if (bytes[index + 1] === 0) zeroOdd += 1
    }
    if (zeroOdd / units > 0.5 && zeroEven / units < 0.2) return 'utf-16le'
    if (zeroEven / units > 0.5 && zeroOdd / units < 0.2) return 'utf-16be'
  }

  // 纯 ASCII 文件在 UTF-8、ANSI / GBK 下字节完全一致，标记为 ASCII 更准确。
  let allAscii = true
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] >= 0x80) {
      allAscii = false
      break
    }
  }
  if (allAscii) return 'ascii'

  let utf8Text = null
  try {
    utf8Text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    utf8Text = null
  }
  const gbkText = tryDecodeGbk(bytes)

  if (utf8Text !== null) {
    const metrics = textMetrics(utf8Text)
    if (metrics.controlRatio > 0.02) {
      if (gbkText !== null) {
        const gbkMetrics = textMetrics(gbkText)
        if (gbkMetrics.controlRatio <= 0.02) return 'gbk'
      }
      return ''
    }
    if (metrics.cjk > 0) return 'utf-8'
    if (gbkText !== null && metrics.latinRatio > 0.12) {
      const gbkMetrics = textMetrics(gbkText)
      if (gbkMetrics.controlRatio <= 0.02 && gbkMetrics.cjk > Math.max(2, metrics.cjk * 2)) return 'gbk'
    }
    return 'utf-8'
  }

  if (gbkText !== null) {
    const gbkMetrics = textMetrics(gbkText)
    if (gbkMetrics.controlRatio <= 0.02) return 'gbk'
  }
  return ''
}

export function decodeTextBytes(bytes, formatId) {
  const format = getTextFormat(formatId)
  return format.decode(stripBom(bytes, formatId))
}

export function encodeTextBytes(text, formatId, bomMode = 'auto') {
  const format = getTextFormat(formatId)
  const body = format.encode(text)
  const enabled = bomMode === 'with' || (bomMode === 'auto' && defaultBomEnabled(formatId))
  return concatBytes(enabled ? bomFor(formatId) : null, body)
}

export function convertTextFile(bytes, sourceFormatId, targetFormatId, bomMode = 'auto') {
  const text = decodeTextBytes(bytes, sourceFormatId)
  return {
    text,
    bytes: encodeTextBytes(text, targetFormatId, bomMode)
  }
}

export function mimeForFormat(formatId) {
  if (formatId === 'utf-8') return 'text/plain;charset=utf-8'
  if (formatId === 'utf-16le') return 'text/plain;charset=utf-16le'
  if (formatId === 'utf-16be') return 'text/plain;charset=utf-16be'
  if (formatId === 'utf-32le') return 'text/plain;charset=utf-32le'
  if (formatId === 'utf-32be') return 'text/plain;charset=utf-32be'
  if (formatId === 'ascii') return 'text/plain;charset=us-ascii'
  if (formatId === 'latin1') return 'text/plain;charset=iso-8859-1'
  if (formatId === 'gbk') return 'text/plain;charset=gbk'
  return 'text/plain'
}
