/**
 * FFmpeg 核心的本地缓存层。
 *
 * core.js 仍随站点发布（约 109KB）；wasm 不再放进 public，首次使用时
 * 直接从 @ffmpeg/core 的 npm 国内镜像（registry.npmmirror.com）下载，
 * 再写入浏览器 Cache Storage。之后每次打开直接从本地缓存读取，不再走网络。
 *
 * 缓存名带核心版本号：版本由构建时从 package.json 注入，
 * 升级 @ffmpeg/core 后旧缓存自然失效，不会读到过期的 wasm。
 */

const CORE_BASE = `${import.meta.env.BASE_URL}ffmpeg`
// 构建时由 vite.config.js 从 package.json 注入 @ffmpeg/core 的版本
const CORE_VERSION = typeof __FFMPEG_CORE_VERSION__ !== 'undefined' ? __FFMPEG_CORE_VERSION__ : '0'
const CORE_CDN_BASE = `https://registry.npmmirror.com/@ffmpeg/core/${CORE_VERSION}/files/dist/esm`

export const CORE_CACHE_NAME = `hypertools-ffmpeg-core-${CORE_VERSION}`
export const CORE_JS_URL = `${CORE_BASE}/ffmpeg-core.js`
export const CORE_JS_BYTES = 111804
export const CORE_WASM_URL = `${CORE_CDN_BASE}/ffmpeg-core.wasm`
export const CORE_WASM_BYTES = 32232419

// 首次下载时按「已下载字节 / 总字节」展示，避免只显示一个假进度条
export const CORE_DOWNLOAD_APPROX_BYTES = CORE_JS_BYTES + CORE_WASM_BYTES

function absolute(url) {
  try {
    return new URL(url, document.baseURI).href
  } catch {
    return url
  }
}

function cacheStorageAvailable() {
  return typeof caches !== 'undefined' && typeof caches.open === 'function'
}

function emitProgress(cb, patch) {
  if (cb) cb(patch)
}

/** 读取缓存里的核心；没有或读坏了都返回 null，交给网络兜底 */
export async function readCachedCore() {
  if (!cacheStorageAvailable()) return null
  try {
    const cache = await caches.open(CORE_CACHE_NAME)
    const [jsRes, wasmRes] = await Promise.all([
      cache.match(absolute(CORE_JS_URL)),
      cache.match(absolute(CORE_WASM_URL))
    ])
    if (!jsRes || !wasmRes) return null
    const [jsBlob, wasmBlob] = await Promise.all([jsRes.blob(), wasmRes.blob()])
    if (!jsBlob.size || !wasmBlob.size) return null
    return { jsBlob, wasmBlob }
  } catch {
    return null
  }
}

/** 写入缓存；配额不足等失败不影响本次使用，只是下次还要再下载 */
async function writeCoreToCache(jsBlob, wasmBlob) {
  if (!cacheStorageAvailable()) return false
  try {
    const cache = await caches.open(CORE_CACHE_NAME)
    await cache.put(
      absolute(CORE_JS_URL),
      new Response(jsBlob, {
        headers: { 'Content-Type': 'text/javascript', 'Content-Length': String(jsBlob.size) }
      })
    )
    await cache.put(
      absolute(CORE_WASM_URL),
      new Response(wasmBlob, {
        headers: { 'Content-Type': 'application/wasm', 'Content-Length': String(wasmBlob.size) }
      })
    )
    return true
  } catch (error) {
    console.warn('[ffmpeg] 核心写入浏览器缓存失败，下次会重新下载', error)
    return false
  }
}

/** 带下载进度的 fetch，返回 Blob；expectedBytes 用于 CDN 不返回 Content-Length 时兜底 */
async function fetchBlob(url, onBytes, expectedBytes = 0) {
  const res = await fetch(url, { cache: 'force-cache' })
  if (!res.ok) throw new Error(`加载 ${url} 失败：HTTP ${res.status}`)
  const headerTotal = Number(res.headers.get('Content-Length')) || 0
  const total = expectedBytes || headerTotal || 0

  if (!res.body || typeof res.body.getReader !== 'function') {
    const buffer = await res.arrayBuffer()
    onBytes(buffer.byteLength, total || buffer.byteLength)
    return new Blob([buffer])
  }

  const reader = res.body.getReader()
  const chunks = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    onBytes(loaded, total || loaded)
  }
  return new Blob(chunks)
}

/** 部分静态服务器会把 .gz 当成预压缩内容自动加 Content-Encoding，这里按魔数兜底判断 */
async function gunzipIfNeeded(blob) {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
  const isGzip = head.length === 2 && head[0] === 0x1f && head[1] === 0x8b
  if (!isGzip) return blob
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持 DecompressionStream，无法解压 wasm')
  }
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'))
  const raw = await new Response(stream).arrayBuffer()
  return new Blob([raw], { type: 'application/wasm' })
}

/**
 * 取得核心文件：优先本地缓存，其次下载 + 准备 + 写缓存。
 * @param {(state: {phase: string, loaded: number, total: number, fromCache: boolean}) => void} onProgress
 */
export async function loadCoreAssets(onProgress) {
  const cached = await readCachedCore()
  if (cached) {
    emitProgress(onProgress, { phase: 'cached', loaded: cached.wasmBlob.size, total: cached.wasmBlob.size, fromCache: true })
    return { ...cached, fromCache: true }
  }

  let jsLoaded = 0
  let jsTotal = CORE_JS_BYTES
  let wasmLoaded = 0
  let wasmTotal = CORE_WASM_BYTES
  let lastEmit = 0
  const report = () => {
    const loaded = jsLoaded + wasmLoaded
    const total = Math.max((jsTotal || CORE_JS_BYTES) + (wasmTotal || CORE_WASM_BYTES), loaded)
    const now = performance.now()
    // 流式下载每块都会回调，节流一下，别把 UI 刷爆
    if (now - lastEmit < 80 && total > 0 && loaded < total) return
    lastEmit = now
    emitProgress(onProgress, { phase: 'downloading', loaded, total, fromCache: false })
  }

  emitProgress(onProgress, { phase: 'downloading', loaded: 0, total: CORE_DOWNLOAD_APPROX_BYTES, fromCache: false })

  const [jsRaw, wasmRaw] = await Promise.all([
    fetchBlob(
      CORE_JS_URL,
      (loaded, total) => {
        jsLoaded = loaded
        jsTotal = total || CORE_JS_BYTES
        report()
      },
      CORE_JS_BYTES
    ),
    fetchBlob(
      CORE_WASM_URL,
      (loaded, total) => {
        wasmLoaded = loaded
        wasmTotal = total || CORE_WASM_BYTES
        report()
      },
      CORE_WASM_BYTES
    )
  ])
  // blob URL 的 MIME 必须正确，否则动态 import() 会以 "Failed to fetch" 拒绝加载
  const jsBlob = jsRaw.type === 'text/javascript' ? jsRaw : new Blob([jsRaw], { type: 'text/javascript' })

  emitProgress(onProgress, {
    phase: 'decompressing',
    loaded: jsBlob.size + wasmRaw.size,
    total: jsBlob.size + wasmRaw.size,
    fromCache: false
  })

  const wasmBlob = await gunzipIfNeeded(wasmRaw)
  await writeCoreToCache(jsBlob, wasmBlob)

  return { jsBlob, wasmBlob, fromCache: false }
}

/** 清掉本地缓存的 ffmpeg 核心（升级 / 排障时可用） */
export async function clearCoreCache() {
  if (!cacheStorageAvailable()) return false
  try {
    return await caches.delete(CORE_CACHE_NAME)
  } catch {
    return false
  }
}
