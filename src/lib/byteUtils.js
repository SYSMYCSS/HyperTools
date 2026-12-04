/**
 * 字节层工具：Base64 / Hex / Binary 等表示法互转。
 * 编码解码与文字格式两个工具共用。
 */

export function textToBytes(text) {
  return new TextEncoder().encode(text)
}

export function bytesToText(bytes) {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ')
}

export function hexToBytes(input) {
  const cleaned = String(input)
    .replace(/0x/gi, '')
    .replace(/[\s,:;-]/g, '')
  if (!cleaned) return new Uint8Array()
  if (!/^[0-9a-f]+$/i.test(cleaned)) throw new Error('十六进制中包含非法字符')
  if (cleaned.length % 2) throw new Error('十六进制长度必须是偶数')
  const bytes = new Uint8Array(cleaned.length / 2)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(cleaned.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

export function bytesToBinary(bytes) {
  return Array.from(bytes, (byte) => byte.toString(2).padStart(8, '0')).join(' ')
}

export function binaryToBytes(input) {
  const cleaned = String(input).replace(/[^01]/g, '')
  if (!cleaned) return new Uint8Array()
  if (cleaned.length % 8) throw new Error('二进制位数必须是 8 的倍数')
  const bytes = new Uint8Array(cleaned.length / 8)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(cleaned.slice(index * 8, index * 8 + 8), 2)
  }
  return bytes
}

export function bytesToBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(input) {
  let cleaned = String(input).replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!cleaned) return new Uint8Array()
  if (cleaned.length % 4 === 1) throw new Error('Base64 长度不合法')
  while (cleaned.length % 4) cleaned += '='
  let binary
  try {
    binary = atob(cleaned)
  } catch {
    throw new Error('Base64 包含非法字符')
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export function formatBytes(bytes, representation) {
  if (representation === 'base64') return bytesToBase64(bytes)
  if (representation === 'binary') return bytesToBinary(bytes)
  return bytesToHex(bytes)
}

export function parseBytes(input, representation) {
  if (representation === 'base64') return base64ToBytes(input)
  if (representation === 'binary') return binaryToBytes(input)
  return hexToBytes(input)
}

export function formatByteSize(size) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(2)} MB`
}
