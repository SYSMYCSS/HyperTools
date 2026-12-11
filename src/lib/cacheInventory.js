/**
 * 站点本地缓存的清单、占用统计与清理。
 *
 * 所有数据都只存在这台电脑的浏览器里，分两类存放：
 *  - Cache Storage：ASR / 人声分离模型、ONNX 运行时、OpenCV、FFmpeg 核心、视频代理；
 *  - IndexedDB（idb-keyval，db=keyval-store）：Tesseract 的 OCR 语言包。
 *
 * 设置页只认这里列出的分组，未知的缓存不动，避免误删别的站点的数据。
 */

export const CACHE_GROUPS = [
  {
    id: 'sensevoice',
    name: '中文语音模型 SenseVoice',
    desc: '中文 / 粤语 / 日韩转写用的 int8 模型与词表，约 240MB。',
    cache: 'hypertools-models-v1',
    match: (url) => url.includes('gomodels/sherpa')
  },
  {
    id: 'uvr',
    name: '人声分离模型 UVR-MDX-NET',
    desc: '人声 / 伴奏分离用的 ONNX 模型，约 59MB。',
    cache: 'hypertools-models-v1',
    match: (url) => url.includes('uvr-mdx-net')
  },
  {
    id: 'distil-whisper',
    name: '英文语音模型 Distil-Whisper',
    desc: '纯英文转写模型（distil-small.en，q8），约 172MB。',
    cache: 'hypertools-asr-en-v2'
  },
  {
    id: 'whisper-legacy',
    name: '旧版 Whisper-small（已弃用）',
    desc: '换模型前缓存的英文模型，新版本不再读取，可以直接清掉。',
    cache: 'hypertools-asr-cache'
  },
  {
    id: 'ort',
    name: 'ONNX 运行时（WASM）',
    desc: '语音识别与分离共用的推理运行时，两套约 54MB。',
    cache: 'hypertools-ort-wasm-v1'
  },
  {
    id: 'opencv',
    name: 'OpenCV（去水印）',
    desc: '图像修补用的 opencv.js，约 11MB。',
    cache: 'hypertools-opencv-v1'
  },
  {
    id: 'ffmpeg',
    name: 'FFmpeg 核心',
    desc: '音视频转码与剪辑引擎，约 32MB。',
    cachePrefix: 'hypertools-ffmpeg-core-'
  },
  {
    id: 'proxy',
    name: '视频代理文件',
    desc: '预览与剪辑时生成的代理视频，体积随素材增长。',
    cache: 'hypertools-video-proxy-v1'
  },
  {
    id: 'ocr',
    name: 'OCR 语言包',
    desc: 'Tesseract 的中英文识别数据，存在 IndexedDB 里。',
    idb: 'hypertools-ocr/'
  }
]

const CACHE_PREFIX = 'hypertools-'

function hasCaches() {
  return typeof caches !== 'undefined' && typeof caches.open === 'function'
}

async function cacheNamesFor(group) {
  if (!hasCaches()) return []
  const names = await caches.keys()
  if (group.cache) return names.includes(group.cache) ? [group.cache] : []
  if (group.cachePrefix) return names.filter((name) => name.startsWith(group.cachePrefix))
  return []
}

async function measureCache(cacheName, match) {
  let bytes = 0
  let count = 0
  try {
    const cache = await caches.open(cacheName)
    const requests = await cache.keys()
    for (const request of requests) {
      if (match && !match(request.url)) continue
      const response = await cache.match(request)
      if (!response) continue
      try {
        bytes += (await response.blob()).size
      } catch {
        // 个别响应读不出来时只记条数，不影响统计
      }
      count += 1
    }
  } catch {
    return { bytes: 0, count: 0 }
  }
  return { bytes, count }
}

/* ---------- IndexedDB（idb-keyval） ---------- */

const IDB_NAME = 'keyval-store'
const IDB_STORE = 'keyval'

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    const request = indexedDB.open(IDB_NAME)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function measureIdb(prefix) {
  const db = await openIdb().catch(() => null)
  if (!db || !db.objectStoreNames.contains(IDB_STORE)) return { bytes: 0, count: 0 }
  return await new Promise((resolve) => {
    let bytes = 0
    let count = 0
    const tx = db.transaction(IDB_STORE, 'readonly')
    const store = tx.objectStore(IDB_STORE)
    const cursor = store.openCursor()
    cursor.onsuccess = () => {
      const item = cursor.result
      if (!item) return
      if (String(item.key).startsWith(prefix)) {
        const value = item.value
        if (value) {
          bytes += Number(value.byteLength || value.size || value.length || 0)
          count += 1
        }
      }
      item.continue()
    }
    tx.oncomplete = () => {
      db.close()
      resolve({ bytes, count })
    }
    tx.onerror = () => {
      db.close()
      resolve({ bytes: 0, count: 0 })
    }
  })
}

async function clearIdb(prefix) {
  const db = await openIdb().catch(() => null)
  if (!db || !db.objectStoreNames.contains(IDB_STORE)) return false
  return await new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    const store = tx.objectStore(IDB_STORE)
    const cursor = store.openCursor()
    cursor.onsuccess = () => {
      const item = cursor.result
      if (!item) return
      if (String(item.key).startsWith(prefix)) item.delete()
      item.continue()
    }
    tx.oncomplete = () => {
      db.close()
      resolve(true)
    }
    tx.onerror = () => {
      db.close()
      resolve(false)
    }
  })
}

/* ---------- 对外接口 ---------- */

/**
 * 统计每个分组的占用。
 * @returns {Promise<{ total: number, groups: Record<string, { bytes: number, count: number }> }>}
 */
export async function scanCaches() {
  const groups = {}
  let total = 0
  for (const group of CACHE_GROUPS) {
    let result = { bytes: 0, count: 0 }
    if (group.idb) {
      result = await measureIdb(group.idb)
    } else {
      for (const name of await cacheNamesFor(group)) {
        const part = await measureCache(name, group.match)
        result = { bytes: result.bytes + part.bytes, count: result.count + part.count }
      }
    }
    groups[group.id] = result
    total += result.bytes
  }
  return { total, groups }
}

/** 清空单个分组，返回是否真的动了数据 */
export async function clearCacheGroup(groupId) {
  const group = CACHE_GROUPS.find((item) => item.id === groupId)
  if (!group) return false

  if (group.idb) return await clearIdb(group.idb)
  if (!hasCaches()) return false

  if (group.cache) {
    if (!group.match) {
      try {
        return await caches.delete(group.cache)
      } catch {
        return false
      }
    }
    try {
      const cache = await caches.open(group.cache)
      const requests = await cache.keys()
      let removed = 0
      for (const request of requests) {
        if (!group.match(request.url)) continue
        if (await cache.delete(request)) removed += 1
      }
      return removed > 0
    } catch {
      return false
    }
  }

  if (group.cachePrefix) {
    const names = (await caches.keys()).filter((name) => name.startsWith(group.cachePrefix))
    let removed = 0
    for (const name of names) {
      if (await caches.delete(name)) removed += 1
    }
    return removed > 0
  }
  return false
}

/** 清空本站全部缓存（只匹配 hypertools- 前缀，不碰其他站点） */
export async function clearAllCaches() {
  const groups = Object.fromEntries(CACHE_GROUPS.map((group) => [group.id, false]))
  for (const group of CACHE_GROUPS) {
    groups[group.id] = await clearCacheGroup(group.id)
  }
  if (hasCaches()) {
    // FFmpeg 等带版本号、但没在当前清单里的历史缓存也一并清掉
    const names = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX))
    for (const name of names) await caches.delete(name)
  }
  return groups
}
