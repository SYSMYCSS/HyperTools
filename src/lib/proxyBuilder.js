/**
 * 预览代理：主线程入口。
 *
 * 判断一段素材是否值得做代理：
 * - 关键帧间隔太长（每次定位都要从上一个关键帧解码过来）；
 * - 或分辨率太高（4K 解码本身就要时间）。
 *
 * 代理生成在 Worker 里跑，不阻塞界面；失败时继续用原片，不影响剪辑。
 */

import { sameOriginWorkerUrl } from './workerUrl.js'
import proxyWorkerUrl from '../workers/proxy.worker.js?worker&url'

let seq = 0

const PROXY_CACHE = 'hypertools-video-proxy-v1'

/** proxy 的缓存键：素材指纹 + 代理尺寸，同一个文件重复导入直接命中 */
function proxyCacheUrl(file, width, height) {
  const id = `${file.name}|${file.size}|${file.lastModified}|${width}x${height}`
  return `https://hypertools-proxy.local/${encodeURIComponent(id)}`
}

async function readCachedProxy(url) {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(PROXY_CACHE)
    const response = await cache.match(url)
    if (!response) return null
    return await response.blob()
  } catch {
    return null
  }
}

async function writeCachedProxy(url, blob) {
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(PROXY_CACHE)
    await cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type || 'video/webm' } }))
  } catch (error) {
    console.warn('[proxy] 代理缓存写入失败，下次会重新生成', error)
  }
}

/**
 * 取代理：优先本地缓存，没有就生成并写回缓存。
 * @returns {Promise<{blob: Blob, fromCache: boolean}>}
 */
export async function getProxy(file, options) {
  const url = proxyCacheUrl(file, options.width, options.height)
  const cached = await readCachedProxy(url)
  if (cached && cached.size > 0) return { blob: cached, fromCache: true }
  const blob = await buildProxy(file, options)
  await writeCachedProxy(url, blob)
  return { blob, fromCache: false }
}

/** 是否值得生成代理；gap 是相邻关键帧的间隔（秒），可能为 Infinity */
export function shouldBuildProxy(meta, gap) {
  if (!meta || !meta.duration || meta.duration < 4) return false
  const pixels = (meta.width || 0) * (meta.height || 0)
  if (!pixels) return false
  // 关键帧间隔太长：每次定位都要从关键帧一路解过来
  if (gap >= 5) return true
  // 4K 以上：单帧解码本身就慢，顺带用代理让预览更轻
  return pixels > 1920 * 1080 && gap >= 1
}

/** 代理分辨率：最长边不超过 720p，保持偶数宽高 */
export function proxySize(meta) {
  const maxHeight = 720
  const maxWidth = 1280
  const scale = Math.min(1, maxHeight / meta.height, maxWidth / meta.width)
  const width = Math.max(2, Math.round((meta.width * scale) / 2) * 2)
  const height = Math.max(2, Math.round((meta.height * scale) / 2) * 2)
  return { width, height }
}

/**
 * 生成代理视频。
 * @param {File|Blob} file 原片
 * @param {{width:number,height:number,onProgress?:(p:number)=>void,signal?:AbortSignal}} options
 * @returns {Promise<Blob>}
 */
export function buildProxy(file, options) {
  const id = ++seq
  const bitrate = options.bitrate || 1_500_000
  const keyFrameInterval = options.keyFrameInterval || 0.5

  return new Promise((resolve, reject) => {
    let worker
    try {
      worker = new Worker(sameOriginWorkerUrl(proxyWorkerUrl), { type: 'module' })
    } catch (error) {
      reject(error)
      return
    }

    const cleanup = () => {
      worker.terminate()
      options.signal?.removeEventListener('abort', onAbort)
    }

    const onAbort = () => {
      try {
        worker.postMessage({ type: 'cancel' })
      } catch {
        /* noop */
      }
      cleanup()
      reject(new DOMException('代理生成已取消', 'AbortError'))
    }

    worker.onmessage = (event) => {
      const message = event.data || {}
      if (message.type === 'progress') {
        if (typeof options.onProgress === 'function') options.onProgress(message.progress)
        return
      }
      if (message.type === 'done') {
        cleanup()
        resolve(new Blob([message.buffer], { type: message.mime || 'video/webm' }))
        return
      }
      if (message.type === 'error') {
        cleanup()
        reject(new Error(message.message || '生成预览代理失败'))
      }
    }

    worker.onerror = (event) => {
      cleanup()
      reject(new Error(event.message || '预览代理 Worker 出错'))
    }

    options.signal?.addEventListener('abort', onAbort, { once: true })
    worker.postMessage({ type: 'build', id, file, width: options.width, height: options.height, bitrate, keyFrameInterval })
  })
}
