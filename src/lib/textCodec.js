/**
 * 文字格式：文本与字节序列之间的编码/解码。
 * 只使用浏览器原生能力，GBK 编码表由 Windows CP936 生成。
 */

import { gbkTable } from './gbkTable'

const utf8Encoder = new TextEncoder()
const utf8Decoder = new TextDecoder('utf-8', { fatal: true })
const gbkDecoder = new TextDecoder('gbk', { fatal: true })
let gbkEncodeMap = null

function encodeUtf16(text, littleEndian) {
  const bytes = new Uint8Array(text.length * 2)
  const view = new DataView(bytes.buffer)
  for (let index = 0; index < text.length; index += 1) {
    view.setUint16(index * 2, text.charCodeAt(index), littleEndian)
  }
  return bytes
}

function decodeUtf16(bytes, littleEndian) {
  if (bytes.length % 2) throw new Error('UTF-16 字节数必须是偶数')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let text = ''
  for (let index = 0; index < bytes.length; index += 2) {
    text += String.fromCharCode(view.getUint16(index, littleEndian))
  }
  return text
}

function encodeUtf32(text, littleEndian) {
  const codePoints = Array.from(text, (char) => char.codePointAt(0))
  const bytes = new Uint8Array(codePoints.length * 4)
  const view = new DataView(bytes.buffer)
  codePoints.forEach((code, index) => view.setUint32(index * 4, code, littleEndian))
  return bytes
}

function decodeUtf32(bytes, littleEndian) {
  if (bytes.length % 4) throw new Error('UTF-32 字节数必须是 4 的倍数')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let text = ''
  for (let index = 0; index < bytes.length; index += 4) {
    const code = view.getUint32(index, littleEndian)
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
      throw new Error('UTF-32 中包含无效码点')
    }
    text += String.fromCodePoint(code)
  }
  return text
}

function encodeAscii(text) {
  const bytes = new Uint8Array(text.length)
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code > 0x7f) throw new Error(`第 ${index + 1} 个字符不是 ASCII：${text[index]}`)
    bytes[index] = code
  }
  return bytes
}

function decodeAscii(bytes) {
  let text = ''
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] > 0x7f) throw new Error(`第 ${index + 1} 个字节超出 ASCII 范围`)
    text += String.fromCharCode(bytes[index])
  }
  return text
}

function encodeLatin1(text) {
  const bytes = new Uint8Array(text.length)
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code > 0xff) throw new Error(`第 ${index + 1} 个字符超出 ISO-8859-1 范围`)
    bytes[index] = code
  }
  return bytes
}

function decodeLatin1(bytes) {
  let text = ''
  for (let index = 0; index < bytes.length; index += 1) text += String.fromCharCode(bytes[index])
  return text
}

function getGbkEncodeMap() {
  if (gbkEncodeMap) return gbkEncodeMap
  gbkEncodeMap = new Map()
  for (let index = 0; index < gbkTable.length; index += 1) {
    const codePoint = gbkTable[index]
    if (!codePoint) continue
    const lead = 0x81 + Math.floor(index / 191)
    const trail = 0x40 + (index % 191)
    if (trail === 0x7f || gbkEncodeMap.has(codePoint)) continue
    gbkEncodeMap.set(codePoint, [lead, trail])
  }
  gbkEncodeMap.set(0x20ac, [0x80])
  return gbkEncodeMap
}

function encodeGbk(text) {
  const map = getGbkEncodeMap()
  const bytes = []
  const chars = Array.from(text, (char) => char.codePointAt(0))
  chars.forEach((codePoint, index) => {
    if (codePoint <= 0x7f) {
      bytes.push(codePoint)
      return
    }
    const pair = map.get(codePoint)
    if (!pair) throw new Error(`第 ${index + 1} 个字符不在 ANSI / GBK 编码中：${String.fromCodePoint(codePoint)}`)
    bytes.push(pair[0], pair[1])
  })
  return Uint8Array.from(bytes)
}

function decodeGbk(bytes) {
  try {
    return gbkDecoder.decode(bytes)
  } catch {
    throw new Error('不是有效的 ANSI / GBK 字节序列')
  }
}

export const textFormats = [
  {
    id: 'utf-8',
    name: 'UTF-8',
    description: '最通用的网页与文件编码，中文通常占 3 字节，Emoji 占 4 字节。',
    encode: (text) => utf8Encoder.encode(text),
    decode: (bytes) => utf8Decoder.decode(bytes)
  },
  {
    id: 'utf-16le',
    name: 'UTF-16 LE',
    description: '小端 UTF-16，Windows 与 JavaScript 内部字符串常用；每个码元 2 字节。',
    encode: (text) => encodeUtf16(text, true),
    decode: (bytes) => decodeUtf16(bytes, true)
  },
  {
    id: 'utf-16be',
    name: 'UTF-16 BE',
    description: '大端 UTF-16，部分网络协议和旧文件格式使用。',
    encode: (text) => encodeUtf16(text, false),
    decode: (bytes) => decodeUtf16(bytes, false)
  },
  {
    id: 'utf-32le',
    name: 'UTF-32 LE',
    description: '小端 UTF-32，每个字符固定 4 字节，便于按码点处理。',
    encode: (text) => encodeUtf32(text, true),
    decode: (bytes) => decodeUtf32(bytes, true)
  },
  {
    id: 'utf-32be',
    name: 'UTF-32 BE',
    description: '大端 UTF-32，每个字符固定 4 字节。',
    encode: (text) => encodeUtf32(text, false),
    decode: (bytes) => decodeUtf32(bytes, false)
  },
  {
    id: 'ascii',
    name: 'ASCII',
    description: '仅支持 0–127 的英文字符与符号，中文和 Emoji 会报错。',
    encode: encodeAscii,
    decode: decodeAscii
  },
  {
    id: 'latin1',
    name: 'ISO-8859-1',
    description: '单字节西欧编码，支持 0–255 的字符码位。',
    encode: encodeLatin1,
    decode: decodeLatin1
  },
  {
    id: 'gbk',
    name: 'ANSI (GBK)',
    description: 'Windows 简体中文 ANSI 代码页，兼容 GBK / CP936；中文通常占 2 字节。',
    encode: encodeGbk,
    decode: decodeGbk
  }
]

export const byteRepresentations = [
  { id: 'hex', name: '十六进制' },
  { id: 'base64', name: 'Base64' },
  { id: 'binary', name: '二进制' }
]

export function getTextFormat(id) {
  return textFormats.find((format) => format.id === id) || textFormats[0]
}
