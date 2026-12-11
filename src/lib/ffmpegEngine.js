/**
 * ffmpeg.wasm 引擎：单实例 + 顺序执行。
 *
 * 核心文件由 ffmpegCache 统一管理：
 * - core.js 随站点发布；wasm 首次使用时从 npmmirror 的 @ffmpeg/core 直连下载（约 32MB）；
 * - 下载完成后写入 Cache Storage，之后启动直接命中本地缓存，不再下载。
 *
 * 用 blob URL 交给引擎，避免 Vite 把核心 URL 当成 ES module 处理。
 */
import { FFmpeg } from '@ffmpeg/ffmpeg'
import { reactive } from 'vue'
import { loadCoreAssets } from './ffmpegCache'
// @ffmpeg/ffmpeg 内部用 new URL('./worker.js', import.meta.url) 定位 worker，
// 托管平台把入口脚本改写到一个 CDN 域后，这个地址也会指向 CDN。
// Worker 脚本必须同源，跨源会同步抛 "Failed to construct 'Worker'"，
// 于是表现为「FFmpeg 加载失败」。这里单独把 worker 产物取出来，交给 sameOriginWorkerUrl 修正。
import ffmpegWorkerUrl from '@ffmpeg/ffmpeg/worker?worker&url'
import { sameOriginWorkerUrl } from './workerUrl'

let engine = null
let loading = null
let coreUrls = []
const listeners = new Set()

/**
 * 核心加载状态（响应式）：phase 取值
 * idle / checking / downloading / decompressing / initializing / ready / error
 * 界面直接读它就能画进度，晚挂载的组件也能拿到当前值。
 */
export const coreState = reactive({
  phase: 'idle',
  loaded: 0,
  total: 0,
  fromCache: false,
  error: ''
})

function emit(channel, payload) {
  if (channel === 'core') Object.assign(coreState, payload)
  for (const fn of listeners) fn(channel, payload)
}

export function subscribeEngine(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getCoreState() {
  return { ...coreState }
}

function releaseCoreUrls() {
  for (const url of coreUrls) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      /* noop */
    }
  }
  coreUrls = []
}

async function bootstrap() {
  emit('core', { phase: 'checking', loaded: 0, total: 0, fromCache: false, error: '' })

  let assets
  try {
    assets = await loadCoreAssets((state) => emit('core', { ...state, error: '' }))
  } catch (error) {
    emit('core', { phase: 'error', error: error?.message || String(error) })
    throw error
  }

  emit('core', {
    phase: 'initializing',
    loaded: assets.wasmBlob.size,
    total: assets.wasmBlob.size,
    fromCache: assets.fromCache,
    error: ''
  })

  // 核心 js 需要浏览器加载，wasm 需要引擎 fetch；都转成同源 blob URL
  const coreURL = URL.createObjectURL(assets.jsBlob)
  const wasmURL = URL.createObjectURL(assets.wasmBlob)
  coreUrls = [coreURL, wasmURL]

  if (!engine) {
    engine = new FFmpeg()
    engine.on('progress', (p) => emit('progress', p))
    engine.on('log', (l) => emit('log', l))
  }

  try {
    // 生产环境显式指定 worker：托管平台 CDN 化后，库内部算出的 worker 地址是跨源的。
    // sameOriginWorkerUrl 会把 /assets/xxx 重新拼回站点自身域，dev 下同源则原样返回。
    const loadOptions = { coreURL, wasmURL }
    if (import.meta.env.PROD) {
      loadOptions.classWorkerURL = sameOriginWorkerUrl(ffmpegWorkerUrl)
    }
    await engine.load(loadOptions)
  } catch (error) {
    emit('core', { phase: 'error', error: error?.message || String(error) })
    throw error
  }

  emit('core', {
    phase: 'ready',
    loaded: assets.wasmBlob.size,
    total: assets.wasmBlob.size,
    fromCache: assets.fromCache,
    error: ''
  })
  return engine
}

export function ensureEngine() {
  if (!loading) {
    loading = bootstrap().catch((err) => {
      // 加载失败时允许下次重试
      loading = null
      releaseCoreUrls()
      throw err
    })
  }
  return loading
}

export function getEngine() {
  return engine && engine.loaded ? engine : null
}

export function isEngineReady() {
  return Boolean(engine && engine.loaded)
}

/** 终止当前任务并释放引擎（取消转换 / 页面销毁时调用） */
export function killEngine() {
  if (engine) {
    try {
      engine.terminate()
    } catch {
      /* noop */
    }
  }
  engine = null
  loading = null
  releaseCoreUrls()
  emit('core', { phase: 'idle', loaded: 0, total: 0, fromCache: false, error: '' })
}
