/**
 * 浏览器模型缓存（Cache API）。
 *
 * 主线程和 Worker 共用：模型只从官方源下载一次，之后直接命中 Cache Storage。
 * 仓库里不再放模型二进制，避免 Git 里出现上百 MB / 上 GB 的文件。
 */
import { MODEL_CACHE_NAME, hfFallbackUrl } from './modelSources.js'

function hasCaches() {
  return typeof caches !== 'undefined'
}

export async function openModelCache(cacheName = MODEL_CACHE_NAME) {
  if (!hasCaches()) return null
  try {
    return await caches.open(cacheName)
  } catch {
    return null
  }
}

/** 读取缓存里的 Response；没有或为空时返回 null */
export async function getCachedModel(url, cacheName = MODEL_CACHE_NAME) {
  const cache = await openModelCache(cacheName)
  if (!cache) return null
  try {
    const response = await cache.match(url)
    if (!response) return null
    const length = Number(response.headers.get('Content-Length') || 0)
    if (length > 0 && length <= 1024) return null
    return response
  } catch {
    return null
  }
}

export async function isModelFileCached(url, cacheName = MODEL_CACHE_NAME) {
  return Boolean(await getCachedModel(url, cacheName))
}

/**
 * 优先请求镜像站；镜像站被浏览器 CORS 拦截或网络失败时，回退到官方同路径。
 * 回退后的响应仍按镜像站 URL 写入 Cache，后续打开不用再走网络。
 */
async function fetchWithFallback(url, options = {}) {
  try {
    return await fetch(url, options)
  } catch (error) {
    const fallback = hfFallbackUrl(url)
    if (!fallback || options.signal?.aborted) throw error
    console.warn(`[model-source] 镜像站不可用，回退官方源：${fallback}`)
    return await fetch(fallback, options)
  }
}

function report(onProgress, loaded, total, fromCache = false) {
  if (typeof onProgress !== 'function') return
  onProgress({
    loaded,
    total: total || loaded,
    fromCache,
    progress: total ? Math.min(1, loaded / total) : 0
  })
}

async function readResponseBuffer(response, total, onProgress) {
  if (!response.body) {
    const buffer = await response.arrayBuffer()
    report(onProgress, buffer.byteLength, total || buffer.byteLength)
    return buffer
  }
  const reader = response.body.getReader()
  const chunks = []
  let loaded = 0
  let last = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    const now = performance.now()
    if (now - last > 120) {
      last = now
      report(onProgress, loaded, total)
    }
  }
  report(onProgress, loaded, total || loaded)
  const merged = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged.buffer
}

/**
 * 下载一个模型文件并返回 ArrayBuffer。
 * 小于几百 MB 的模型（SenseVoice / UVR）用它；Parakeet 的 1.18GB 编码器请用
 * ensureModelBlobUrl，避免在 JS 内存里再复制一份。
 */
export async function fetchModelBuffer(
  url,
  { onProgress, expectedBytes = 0, signal, cacheName = MODEL_CACHE_NAME } = {}
) {
  const cached = await getCachedModel(url, cacheName)
  if (cached) {
    const buffer = await cached.arrayBuffer()
    if (buffer.byteLength > 1024) {
      report(onProgress, buffer.byteLength, buffer.byteLength, true)
      return { buffer, fromCache: true }
    }
  }

  const response = await fetchWithFallback(url, { signal })
  if (!response.ok) throw new Error(`模型下载失败：HTTP ${response.status}`)
  const headers = new Headers(response.headers)
  const total = Number(headers.get('Content-Length')) || expectedBytes || 0

  // 没有 Cache API 时直接读，不 tee，避免未消费的分支把整份文件堆在内存里
  if (!hasCaches() || !response.body) {
    const buffer = await response.arrayBuffer()
    report(onProgress, buffer.byteLength, total || buffer.byteLength)
    return { buffer, fromCache: false }
  }

  const cache = await openModelCache(cacheName)
  if (!cache) {
    const buffer = await response.arrayBuffer()
    report(onProgress, buffer.byteLength, total || buffer.byteLength)
    return { buffer, fromCache: false }
  }

  const [progressBody, cacheBody] = response.body.tee()
  const cachePromise = cache
    .put(url, new Response(cacheBody, { headers }))
    .catch((error) => {
      console.warn('[model-cache] 写入缓存失败，本次仍可正常使用', error)
    })

  const reader = progressBody.getReader()
  const chunks = []
  let loaded = 0
  let last = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    const now = performance.now()
    if (now - last > 120) {
      last = now
      report(onProgress, loaded, total)
    }
  }
  report(onProgress, loaded, total || loaded)
  await cachePromise

  const merged = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { buffer: merged.buffer, fromCache: false }
}

export async function fetchModelText(url, options = {}) {
  const { buffer, fromCache } = await fetchModelBuffer(url, options)
  return { text: new TextDecoder().decode(buffer), fromCache }
}

/**
 * 下载大文件并缓存，返回一个 blob: URL，交给 ORT / tokenizer 直接读取。
 * 下载过程中只保留流式进度，不在 JS 里累积整个文件。
 */
export async function ensureModelBlobUrl(
  url,
  { onProgress, expectedBytes = 0, cacheName = MODEL_CACHE_NAME } = {}
) {
  const cached = await getCachedModel(url, cacheName)
  if (cached) {
    const blob = await cached.blob()
    if (blob.size > 1024) {
      report(onProgress, blob.size, blob.size, true)
      return { url: URL.createObjectURL(blob), fromCache: true, size: blob.size }
    }
  }

  const cache = await openModelCache(cacheName)
  if (!cache) {
    const response = await fetchWithFallback(url)
    if (!response.ok) throw new Error(`模型下载失败：HTTP ${response.status}`)
    const blob = await response.blob()
    report(onProgress, blob.size, blob.size)
    return { url: URL.createObjectURL(blob), fromCache: false, size: blob.size }
  }

  const response = await fetchWithFallback(url)
  if (!response.ok) throw new Error(`模型下载失败：HTTP ${response.status}`)
  const headers = new Headers(response.headers)
  const total = Number(headers.get('Content-Length')) || expectedBytes || 0
  if (!response.body) {
    const blob = await response.blob()
    await cache.put(url, new Response(blob, { headers })).catch(() => {})
    report(onProgress, blob.size, total || blob.size)
    return { url: URL.createObjectURL(blob), fromCache: false, size: blob.size }
  }

  const [progressBody, cacheBody] = response.body.tee()
  const cachePromise = cache.put(url, new Response(cacheBody, { headers }))

  const reader = progressBody.getReader()
  let loaded = 0
  let last = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    loaded += value.byteLength
    const now = performance.now()
    if (now - last > 120) {
      last = now
      report(onProgress, loaded, total)
    }
  }
  report(onProgress, loaded, total || loaded)
  await cachePromise

  const stored = await cache.match(url)
  if (!stored) throw new Error('模型已下载但写入缓存失败，请清理浏览器空间后重试')
  const blob = await stored.blob()
  return { url: URL.createObjectURL(blob), fromCache: false, size: blob.size }
}

export function revokeModelUrl(url) {
  if (url && String(url).startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      // ignore
    }
  }
}
