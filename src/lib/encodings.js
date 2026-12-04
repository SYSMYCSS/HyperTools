/**
 * 编码解码格式集合。全部在浏览器本地完成。
 * 约定：encode(text) 返回编码后的字符串，decode(text) 返回解码后的 UTF-8 文本。
 */
import {
  base64ToBytes,
  bytesToBase64,
  bytesToBinary,
  bytesToHex,
  bytesToText,
  hexToBytes,
  binaryToBytes,
  textToBytes
} from './byteUtils'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const BASE32_HEX = '0123456789ABCDEFGHIJKLMNOPQRSTUV'
const BASE32_CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const BASE64_URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const Z85 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#'
const BASE91 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,./:;<=>?@[]^_`{|}~"'

function bitsEncode(bytes, alphabet, bitsPerChar, padTo) {
  let buffer = 0
  let bitCount = 0
  let output = ''
  const mask = (1 << bitsPerChar) - 1
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte
    bitCount += 8
    while (bitCount >= bitsPerChar) {
      bitCount -= bitsPerChar
      output += alphabet[(buffer >> bitCount) & mask]
      buffer &= (1 << bitCount) - 1
    }
  }
  if (bitCount > 0) output += alphabet[(buffer << (bitsPerChar - bitCount)) & mask]
  if (padTo) while (output.length % padTo) output += '='
  return output
}

function bitsDecode(input, alphabet, bitsPerChar) {
  const cleaned = String(input).replace(/\s/g, '').replace(/=+$/, '')
  let buffer = 0
  let bitCount = 0
  const output = []
  for (const char of cleaned) {
    const value = alphabet.indexOf(char)
    if (value < 0) throw new Error(`包含非法字符「${char}」`)
    buffer = (buffer << bitsPerChar) | value
    bitCount += bitsPerChar
    while (bitCount >= 8) {
      bitCount -= 8
      output.push((buffer >> bitCount) & 0xff)
      buffer &= (1 << bitCount) - 1
    }
  }
  return new Uint8Array(output)
}

function bytesToBigInt(bytes) {
  let value = 0n
  for (const byte of bytes) value = (value << 8n) | BigInt(byte)
  return value
}

function bigIntToBytes(value) {
  if (value === 0n) return new Uint8Array([0])
  const bytes = []
  while (value > 0n) {
    bytes.unshift(Number(value & 0xffn))
    value >>= 8n
  }
  return new Uint8Array(bytes)
}

function leadingZeros(bytes) {
  let index = 0
  while (index < bytes.length && bytes[index] === 0) index += 1
  return index
}

function leadingZerosFromChar(text, char) {
  let index = 0
  while (index < text.length && text[index] === char) index += 1
  return index
}

function bigBaseEncode(bytes, alphabet) {
  if (!bytes.length) return ''
  const zeros = leadingZeros(bytes)
  let value = bytesToBigInt(bytes)
  let output = ''
  const base = BigInt(alphabet.length)
  while (value > 0n) {
    output = alphabet[Number(value % base)] + output
    value /= base
  }
  return alphabet[0].repeat(zeros) + output
}

function bigBaseDecode(input, alphabet) {
  const cleaned = String(input).replace(/\s/g, '')
  if (!cleaned) return new Uint8Array()
  const zeros = leadingZerosFromChar(cleaned, alphabet[0])
  let value = 0n
  const base = BigInt(alphabet.length)
  for (const char of cleaned) {
    const digit = alphabet.indexOf(char)
    if (digit < 0) throw new Error(`包含非法字符「${char}」`)
    value = value * base + BigInt(digit)
  }
  const bytes = value === 0n ? new Uint8Array() : bigIntToBytes(value)
  if (zeros) {
    const withZeros = new Uint8Array(bytes.length + zeros)
    withZeros.set(bytes, zeros)
    return withZeros
  }
  return bytes
}

function base32Encode(bytes, alphabet, padTo = 8) {
  return bitsEncode(bytes, alphabet, 5, padTo)
}

function base32Decode(input, alphabet) {
  const normalized = String(input).toUpperCase().replace(/\s/g, '').replace(/=+$/, '')
  return bitsDecode(normalized, alphabet, 5)
}

function crockfordDecode(input) {
  const normalized = String(input)
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/I/g, '1')
    .replace(/L/g, '1')
    .replace(/O/g, '0')
  return bitsDecode(normalized, BASE32_CROCKFORD, 5)
}

function ascii85Encode(bytes) {
  let output = ''
  for (let index = 0; index < bytes.length; index += 4) {
    const remaining = Math.min(4, bytes.length - index)
    let value = 0
    for (let offset = 0; offset < 4; offset += 1) {
      value = value * 256 + (offset < remaining ? bytes[index + offset] : 0)
    }
    if (remaining === 4 && value === 0) {
      output += 'z'
      continue
    }
    const digits = []
    for (let offset = 0; offset < 5; offset += 1) {
      digits.unshift(String.fromCharCode(33 + (value % 85)))
      value = Math.floor(value / 85)
    }
    output += digits.join('').slice(0, remaining + 1)
  }
  return output
}

function ascii85Decode(input) {
  const cleaned = String(input).replace(/<~|~>/g, '').replace(/\s/g, '')
  const output = []
  for (let index = 0; index < cleaned.length; ) {
    if (cleaned[index] === 'z') {
      output.push(0, 0, 0, 0)
      index += 1
      continue
    }
    const group = cleaned.slice(index, index + 5)
    if (group.length < 2) throw new Error('Base85 数据不完整')
    let value = 0
    for (let offset = 0; offset < 5; offset += 1) {
      const code = offset < group.length ? group.charCodeAt(offset) : 117
      if (code < 33 || code > 117) throw new Error('Base85 包含非法字符')
      value = value * 85 + (code - 33)
    }
    if (value > 0xffffffff) throw new Error('Base85 数据越界')
    const bytes = [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]
    output.push(...bytes.slice(0, group.length === 5 ? 4 : group.length - 1))
    index += group.length
  }
  return new Uint8Array(output)
}

function z85Encode(bytes) {
  if (bytes.length % 4 !== 0) throw new Error('Z85 编码要求字节数是 4 的倍数')
  let output = ''
  for (let index = 0; index < bytes.length; index += 4) {
    let value = 0
    for (let offset = 0; offset < 4; offset += 1) value = value * 256 + bytes[index + offset]
    const digits = []
    for (let offset = 0; offset < 5; offset += 1) {
      digits.unshift(Z85[value % 85])
      value = Math.floor(value / 85)
    }
    output += digits.join('')
  }
  return output
}

function z85Decode(input) {
  const cleaned = String(input).replace(/\s/g, '')
  if (cleaned.length % 5 !== 0) throw new Error('Z85 长度必须是 5 的倍数')
  const output = []
  for (let index = 0; index < cleaned.length; index += 5) {
    let value = 0
    for (let offset = 0; offset < 5; offset += 1) {
      const digit = Z85.indexOf(cleaned[index + offset])
      if (digit < 0) throw new Error('Z85 包含非法字符')
      value = value * 85 + digit
    }
    if (value > 0xffffffff) throw new Error('Z85 数据越界')
    output.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff)
  }
  return new Uint8Array(output)
}

function base91Encode(bytes) {
  let output = ''
  let bitBuffer = 0
  let bitCount = 0
  for (const byte of bytes) {
    bitBuffer |= byte << bitCount
    bitCount += 8
    if (bitCount > 13) {
      let value = bitBuffer & 8191
      if (value > 88) {
        bitBuffer >>= 13
        bitCount -= 13
      } else {
        value = bitBuffer & 16383
        bitBuffer >>= 14
        bitCount -= 14
      }
      output += BASE91[value % 91] + BASE91[Math.floor(value / 91)]
    }
  }
  if (bitCount > 0) {
    output += BASE91[bitBuffer % 91]
    if (bitCount > 7 || bitBuffer > 90) output += BASE91[Math.floor(bitBuffer / 91)]
  }
  return output
}

function base91Decode(input) {
  let bitBuffer = 0
  let bitCount = 0
  let value = -1
  const output = []
  for (const char of String(input).replace(/\s/g, '')) {
    const digit = BASE91.indexOf(char)
    if (digit < 0) throw new Error(`包含非法字符「${char}」`)
    if (value < 0) {
      value = digit
    } else {
      value += digit * 91
      bitBuffer |= value << bitCount
      bitCount += (value & 8191) > 88 ? 13 : 14
      while (bitCount > 7) {
        output.push(bitBuffer & 255)
        bitBuffer >>= 8
        bitCount -= 8
      }
      value = -1
    }
  }
  if (value >= 0) {
    bitBuffer |= value << bitCount
    bitCount += 7
    if (bitCount > 7) output.push(bitBuffer & 255)
  }
  return new Uint8Array(output)
}

function encodeHtml(text) {
  let output = ''
  for (const char of text) {
    const code = char.codePointAt(0)
    if (char === '&') output += '&amp;'
    else if (char === '<') output += '&lt;'
    else if (char === '>') output += '&gt;'
    else if (char === '"') output += '&quot;'
    else if (char === "'") output += '&#39;'
    else if (code > 126) output += `&#x${code.toString(16)};`
    else output += char
  }
  return output
}

function decodeHtml(text) {
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0'
  }
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(parseInt(decimal, 10)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (_, name) => named[name.toLowerCase()])
}

function encodeUnicode(text) {
  let output = ''
  for (const char of text) {
    const code = char.codePointAt(0)
    if (code >= 32 && code <= 126) output += char
    else if (code <= 0xffff) output += `\\u${code.toString(16).padStart(4, '0')}`
    else output += `\\u{${code.toString(16)}}`
  }
  return output
}

function decodeUnicode(text) {
  return String(text).replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})/gi, (_, braced, plain) => {
    const code = parseInt(braced || plain, 16)
    if (code > 0x10ffff) throw new Error('Unicode 码点超出范围')
    return String.fromCodePoint(code)
  })
}

function encodeQuotedPrintable(text) {
  const bytes = textToBytes(text)
  let output = ''
  let line = ''
  const flush = () => {
    output += `${line}\r\n`
    line = ''
  }
  const push = (token) => {
    if (line.length + token.length > 75) flush()
    line += token
  }
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index]
    if (byte === 10) {
      output += `${line}\n`
      line = ''
      continue
    }
    if (byte === 13 && bytes[index + 1] === 10) continue
    const next = bytes[index + 1]
    const atLineEnd = !next || next === 10 || next === 13
    if (byte === 32 && !atLineEnd) push(' ')
    else if (byte === 9 && !atLineEnd) push('\t')
    else if (byte >= 33 && byte <= 126 && byte !== 61) push(String.fromCharCode(byte))
    else push(`=${byte.toString(16).toUpperCase().padStart(2, '0')}`)
  }
  output += line
  return output
}

function decodeQuotedPrintable(text) {
  const cleaned = String(text).replace(/=\r?\n/g, '')
  const bytes = []
  for (let index = 0; index < cleaned.length; index += 1) {
    const char = cleaned[index]
    if (char === '=' && /^[0-9a-f]{2}$/i.test(cleaned.slice(index + 1, index + 3))) {
      bytes.push(parseInt(cleaned.slice(index + 1, index + 3), 16))
      index += 2
    } else if (cleaned.charCodeAt(index) < 128) {
      bytes.push(cleaned.charCodeAt(index))
    } else {
      bytes.push(...textToBytes(char))
    }
  }
  return bytesToText(new Uint8Array(bytes))
}

function decodeJwt(input) {
  const parts = String(input).trim().split('.')
  if (parts.length < 2) throw new Error('JWT 至少需要 header 和 payload 两段')
  const decodePart = (part) => {
    const text = bytesToText(base64ToBytes(part))
    try {
      return JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      return text
    }
  }
  return `Header\n${decodePart(parts[0])}\n\nPayload\n${decodePart(parts[1])}`
}

const sample = 'Hello, 世界 👋'

export const encodingFormats = [
  {
    id: 'base16',
    name: 'Base16 / Hex',
    group: 'Base 家族',
    encode: (text) => bytesToHex(textToBytes(text)),
    decode: (text) => bytesToText(hexToBytes(text))
  },
  {
    id: 'base32',
    name: 'Base32',
    group: 'Base 家族',
    encode: (text) => base32Encode(textToBytes(text), BASE32),
    decode: (text) => bytesToText(base32Decode(text, BASE32))
  },
  {
    id: 'base32hex',
    name: 'Base32 Hex',
    group: 'Base 家族',
    encode: (text) => base32Encode(textToBytes(text), BASE32_HEX),
    decode: (text) => bytesToText(base32Decode(text, BASE32_HEX))
  },
  {
    id: 'base32-crockford',
    name: 'Base32 Crockford',
    group: 'Base 家族',
    encode: (text) => base32Encode(textToBytes(text), BASE32_CROCKFORD),
    decode: (text) => bytesToText(crockfordDecode(text))
  },
  {
    id: 'base58',
    name: 'Base58 (Bitcoin)',
    group: 'Base 家族',
    encode: (text) => bigBaseEncode(textToBytes(text), BASE58),
    decode: (text) => bytesToText(bigBaseDecode(text, BASE58))
  },
  {
    id: 'base62',
    name: 'Base62',
    group: 'Base 家族',
    encode: (text) => bigBaseEncode(textToBytes(text), BASE62),
    decode: (text) => bytesToText(bigBaseDecode(text, BASE62))
  },
  {
    id: 'base64',
    name: 'Base64',
    group: 'Base 家族',
    encode: (text) => bytesToBase64(textToBytes(text)),
    decode: (text) => bytesToText(base64ToBytes(text))
  },
  {
    id: 'base64url',
    name: 'Base64 URL Safe',
    group: 'Base 家族',
    encode: (text) => bitsEncode(textToBytes(text), BASE64_URL, 6, 0),
    decode: (text) => bytesToText(bitsDecode(text, BASE64_URL, 6))
  },
  {
    id: 'base85',
    name: 'Base85 / Ascii85',
    group: 'Base 家族',
    encode: (text) => ascii85Encode(textToBytes(text)),
    decode: (text) => bytesToText(ascii85Decode(text))
  },
  {
    id: 'z85',
    name: 'Z85',
    group: 'Base 家族',
    encode: (text) => z85Encode(textToBytes(text)),
    decode: (text) => bytesToText(z85Decode(text))
  },
  {
    id: 'base91',
    name: 'Base91',
    group: 'Base 家族',
    encode: (text) => base91Encode(textToBytes(text)),
    decode: (text) => bytesToText(base91Decode(text))
  },
  {
    id: 'url',
    name: 'URL 编码',
    group: '传输与转义',
    encode: (text) => encodeURIComponent(text),
    decode: (text) => decodeURIComponent(String(text).replace(/\+/g, ' '))
  },
  {
    id: 'html',
    name: 'HTML 实体',
    group: '传输与转义',
    encode: encodeHtml,
    decode: decodeHtml
  },
  {
    id: 'unicode',
    name: 'Unicode 转义',
    group: '传输与转义',
    encode: encodeUnicode,
    decode: decodeUnicode
  },
  {
    id: 'hex',
    name: '十六进制',
    group: '字节表示',
    encode: (text) => bytesToHex(textToBytes(text)),
    decode: (text) => bytesToText(hexToBytes(text))
  },
  {
    id: 'binary',
    name: '二进制',
    group: '字节表示',
    encode: (text) => bytesToBinary(textToBytes(text)),
    decode: (text) => bytesToText(binaryToBytes(text))
  },
  {
    id: 'quoted-printable',
    name: 'Quoted-Printable',
    group: '传输与转义',
    encode: encodeQuotedPrintable,
    decode: decodeQuotedPrintable
  },
  {
    id: 'jwt',
    name: 'JWT 解析',
    group: '调试',
    decodeOnly: true,
    decode: decodeJwt,
    sample: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
  }
]

export function getEncodingFormat(id) {
  return encodingFormats.find((format) => format.id === id) || encodingFormats[0]
}

export function getSampleText() {
  return sample
}
