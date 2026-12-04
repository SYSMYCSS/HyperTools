/**
 * 本地语音识别引擎路由。
 *
 * 按语言选模型：
 *  - 英文 → Distil-Whisper-small.en（纯英文蒸馏版，英文更准、比 whisper-small 更快更小）；
 *  - 中文 / 粤语 / 日文 / 韩文 / 自动 → SenseVoice（中文强，速度快，自带标点）。
 *
 * 两个引擎的 Worker 消息协议一致，这里用一个通用封装；切换引擎时会结束旧 Worker 释放内存。
 * 远程模型统一从 ModelScope（魔搭）下载。
 */
import { remoteAsrRoot, REMOTE_ASR, MODEL_CACHE_NAME } from './modelSources.js'
import { isModelFileCached } from './modelCache.js'
import { sameOriginWorkerUrl } from './workerUrl.js'
import whisperWorkerUrl from '../workers/whisper.worker.js?worker&url'
import sensevoiceWorkerUrl from '../workers/sensevoice.worker.js?worker&url'

export const ASR_MODELS = [
  {
    id: 'sensevoice',
    engine: 'sensevoice',
    label: 'SenseVoice',
    quant: 'int8',
    sizeMB: 239,
    hint: '中文 / 粤语 / 日韩，带标点、速度快'
  },
  {
    id: 'whisper-small',
    engine: 'whisper',
    label: 'Distil-Whisper',
    quant: 'q8',
    sizeMB: 172,
    hint: '纯英文，比 Whisper-small 更快更准'
  }
]

export function engineIdForLanguage(language) {
  return language === 'en' ? 'whisper-small' : 'sensevoice'
}

export function findAsrModel(id) {
  return ASR_MODELS.find((model) => model.id === id) || ASR_MODELS[0]
}

// 兼容旧引用
export const LOCAL_ASR_MODEL = ASR_MODELS[0]

const MODEL_CACHE = {
  // 换模型（whisper-small → distil-small.en）后必须换缓存名，否则旧缓存会被误判为已就绪
  whisper: 'hypertools-asr-en-v2'
}

/** 当前引擎的模型是否已完整缓存在浏览器里 */
export async function isModelCached(engineId) {
  if (typeof caches === 'undefined') return false
  const engine = findAsrModel(engineId).engine
  try {
    if (engine === 'whisper') return await caches.has(MODEL_CACHE.whisper)
    const urls = [
      `${REMOTE_ASR.sensevoice.root}${REMOTE_ASR.sensevoice.model}`,
      `${REMOTE_ASR.sensevoice.root}${REMOTE_ASR.sensevoice.tokens}`
    ]
    const results = await Promise.all(urls.map((url) => isModelFileCached(url, MODEL_CACHE_NAME)))
    return results.every(Boolean)
  } catch {
    return false
  }
}

export class LocalAsr {
  constructor(engineId, { onLoadProgress, onLoadStage, onWarning, onTranscribeProgress } = {}) {
    const model = findAsrModel(engineId)
    this.engineId = model.id
    this.engine = model.engine
    this.onLoadProgress = onLoadProgress || (() => {})
    this.onLoadStage = onLoadStage || (() => {})
    this.onWarning = onWarning || (() => {})
    this.onTranscribeProgress = onTranscribeProgress || (() => {})
    this.worker = null
    this.seq = 0
    this.loadPromise = null
    this.loadResolve = null
    this.loadReject = null
    this.transcribeMap = new Map()
    this.loaded = false
    this.backend = ''
    this.threads = 1
    this.source = ''
  }

  ensureWorker() {
    if (this.worker) return this.worker
    // Worker 脚本必须同源，托管平台 CDN 化后要用同源地址构造，见 workerUrl.js
    const url = sameOriginWorkerUrl(
      this.engine === 'whisper' ? whisperWorkerUrl : sensevoiceWorkerUrl
    )
    this.worker = new Worker(url, { type: 'module' })
    this.worker.onmessage = (event) => this.handle(event.data || {})
    this.worker.onerror = (event) => {
      const error = new Error(event?.message || '本地识别线程启动失败')
      this.loaded = false
      this.loadReject?.(error)
      this.loadPromise = null
      for (const [, entry] of this.transcribeMap) entry.reject(error)
      this.transcribeMap.clear()
    }
    return this.worker
  }

  handle(msg) {
    if (msg.type === 'load-progress') {
      this.onLoadProgress({
        progress: Number(msg.progress || 0),
        loaded: Number(msg.loaded || 0),
        total: Number(msg.total || 0),
        file: msg.file || ''
      })
      return
    }
    if (msg.type === 'load-stage') {
      this.onLoadStage(msg.text || '')
      return
    }
    if (msg.type === 'warning') {
      this.onWarning(msg.message || '')
      return
    }
    if (msg.type === 'load-ready') {
      this.loaded = true
      this.backend = msg.backend || ''
      this.threads = Number(msg.threads || 1)
      this.source = msg.source || this.source
      const resolve = this.loadResolve
      this.loadResolve = null
      this.loadReject = null
      this.loadPromise = null
      resolve?.({
        backend: this.backend,
        threads: this.threads,
        source: this.source,
        cached: Boolean(msg.cached)
      })
      return
    }
    if (msg.type === 'transcribe-progress') {
      this.onTranscribeProgress({
        value: Number(msg.value || 0),
        index: Number(msg.index || 0),
        total: Number(msg.total || 0),
        seconds: Number(msg.seconds || 0)
      })
      return
    }
    if (msg.type === 'transcribe-result') {
      const entry = this.transcribeMap.get(msg.id)
      if (!entry) return
      this.transcribeMap.delete(msg.id)
      entry.resolve(msg)
      return
    }
    if (msg.type === 'cancelled') {
      const entry = this.transcribeMap.get(msg.id)
      if (!entry) return
      this.transcribeMap.delete(msg.id)
      const error = new Error('已取消')
      error.name = 'AbortError'
      entry.reject(error)
      return
    }
    if (msg.type === 'error') {
      const error = new Error(msg.message || '本地识别失败')
      if (msg.scope === 'load') {
        this.loaded = false
        const reject = this.loadReject
        this.loadResolve = null
        this.loadReject = null
        this.loadPromise = null
        reject?.(error)
      } else {
        const entry = this.transcribeMap.get(msg.id)
        if (entry) {
          this.transcribeMap.delete(msg.id)
          entry.reject(error)
        }
      }
    }
  }

  load({ source = 'local', modelBaseUrl, ortBaseUrl, modelBytes = 0 } = {}) {
    if (!modelBaseUrl) {
      return Promise.reject(new Error('缺少本地模型路径'))
    }
    if (this.loadPromise) return this.loadPromise
    const localBase = modelBaseUrl.endsWith('/') ? modelBaseUrl : `${modelBaseUrl}/`
    const remoteBase = remoteAsrRoot(this.engineId)
    const isRemote = source === 'remote'
    if (isRemote && this.engine !== 'whisper' && !remoteBase) {
      return Promise.reject(new Error('官方模型地址尚未配置'))
    }
    this.source = isRemote ? 'remote' : 'local'
    this.loaded = false
    this.ensureWorker()
    this.loadPromise = new Promise((resolve, reject) => {
      this.loadResolve = resolve
      this.loadReject = reject
    })
    if (this.engine === 'whisper') {
      this.worker.postMessage({
        type: 'load',
        source: this.source,
        // transformers.js 远程模式只使用 remoteHost；localModelPath 仍保留用于本地模式
        modelBaseUrl: localBase,
        ortBaseUrl
      })
    } else {
      this.worker.postMessage({
        type: 'load',
        source: this.source,
        modelId: 'sensevoice',
        modelBytes,
        modelBaseUrl: isRemote ? remoteBase : `${localBase}sensevoice/`
      })
    }
    return this.loadPromise
  }

  transcribe({ samples, sampleRate = 16000, language = 'zh' } = {}) {
    if (!this.worker || !this.loaded) {
      return Promise.reject(new Error('本地模型还没有加载'))
    }
    const id = ++this.seq
    const promise = new Promise((resolve, reject) => {
      this.transcribeMap.set(id, { resolve, reject })
    })
    this.worker.postMessage({
      type: 'transcribe',
      id,
      samples: samples.buffer,
      sampleRate,
      language
    }, [samples.buffer])
    return promise
  }

  cancel() {
    this.worker?.postMessage({ type: 'cancel' })
  }

  terminate() {
    const pendingReject = this.loadReject
    this.loadResolve = null
    this.loadReject = null
    this.loadPromise = null
    if (pendingReject) {
      const error = new Error('已取消')
      error.name = 'AbortError'
      pendingReject(error)
    }
    this.worker?.terminate()
    this.worker = null
    this.loaded = false
    this.backend = ''
    for (const [, entry] of this.transcribeMap) {
      const error = new Error('已取消')
      error.name = 'AbortError'
      entry.reject(error)
    }
    this.transcribeMap.clear()
  }
}
