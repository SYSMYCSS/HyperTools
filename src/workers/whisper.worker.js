/**
 * 浏览器内 Distil-Whisper-small.en（q8）英文语音识别 Worker。
 *
 * - 模型优先加载 public/models/asr/whisper-small 下的本地文件；
 * - 本地不可用时，页面会再发一次 source='remote'，从 ModelScope（魔搭）拉取
 *   onnx-community/distil-small.en；
 * - 纯英文蒸馏模型：不传 language / task=translate，避免它的分词表里没有语言标记时报错；
 * - Transformers.js 4.x 自带独立的 ONNX Runtime 版本，wasm 路径由页面传进来；
 * - 长音频按 28 秒切片、2 秒重叠，逐片转写并回报进度，最后做一次重叠去重。
 */
import { pipeline, env } from '@huggingface/transformers'
import { REMOTE_ASR } from '../lib/modelSources.js'
import { ortWasmUrl } from '../lib/ortWasm.js'

const LOCAL_MODEL_ID = 'whisper-small'
const REMOTE_MODEL_ID = REMOTE_ASR.whisper.modelId
const REMOTE_HOST = REMOTE_ASR.whisper.host
const REMOTE_PATH_TEMPLATE = REMOTE_ASR.whisper.pathTemplate
const SAMPLE_RATE = 16000
const CHUNK_SECONDS = 28
const OVERLAP_SECONDS = 2
/** 英文蒸馏模型只用英文，不指定 language */
const ENGLISH_ONLY = true
const MODEL_TOTAL_BYTES = REMOTE_ASR.whisper.bytes || 172 * 1024 * 1024

let transcriber = null
let loadedKey = ''
let loadPromise = null
let backend = ''
let cancelled = false
let currentId = 0

function post(type, payload = {}) {
  self.postMessage({ type, id: currentId, ...payload })
}

function configureEnv({ source, modelBaseUrl, ortBaseUrl, wasmUrl }) {
  env.useBrowserCache = true
  env.cacheKey = 'hypertools-asr-en-v2'
  env.useFS = false
  env.allowLocalModels = source === 'local'
  env.allowRemoteModels = source !== 'local'
  env.localModelPath = modelBaseUrl
  env.remoteHost = REMOTE_HOST
  env.remotePathTemplate = REMOTE_PATH_TEMPLATE
  if (ortBaseUrl) {
    env.backends.onnx.wasm.wasmPaths = {
      mjs: `${ortBaseUrl}ort-wasm-simd-threaded.asyncify.mjs`,
      // wasm 有 27MB，托管平台传不上去，统一走镜像下载后的 blob: URL
      wasm: wasmUrl || `${ortBaseUrl}ort-wasm-simd-threaded.asyncify.wasm`
    }
  }
  // 不依赖 COOP/COEP，单线程最稳；WebGPU 不可用时也不会因为 SharedArrayBuffer 失败。
  env.backends.onnx.wasm.numThreads = 1
  env.backends.onnx.wasm.proxy = false
}

function progressHandler() {
  const files = new Map()
  return (info) => {
    if (!info) return
    if (info.status === 'progress_total') {
      post('load-progress', {
        progress: Number(info.progress || 0) / 100,
        loaded: Number(info.loaded || 0),
        total: Number(info.total || 0) || MODEL_TOTAL_BYTES,
        file: ''
      })
      return
    }
    if (info.status === 'progress') {
      files.set(info.file, { loaded: Number(info.loaded || 0), total: Number(info.total || 0) })
      let loaded = 0
      let total = 0
      for (const item of files.values()) {
        loaded += item.loaded
        total += item.total
      }
      post('load-progress', {
        progress: total ? loaded / total : 0,
        loaded,
        total: total || MODEL_TOTAL_BYTES,
        file: info.file
      })
      return
    }
    if (info.status === 'initiate' || info.status === 'download') {
      post('load-stage', { text: info.file ? `正在准备 ${info.file}` : '正在准备模型文件' })
      return
    }
    if (info.status === 'done') {
      post('load-stage', { text: info.file ? `已下载 ${info.file}` : '模型文件已下载' })
    }
  }
}

async function loadModel(msg) {
  const source = msg.source === 'remote' ? 'remote' : 'local'
  const key = `${source}|${msg.modelBaseUrl || ''}|${msg.ortBaseUrl || ''}`
  if (transcriber && loadedKey === key) {
    post('load-ready', { backend, source, cached: true })
    return
  }
  if (loadPromise) {
    await loadPromise
    if (transcriber && loadedKey === key) {
      post('load-ready', { backend, source, cached: true })
      return
    }
  }

  loadPromise = (async () => {
    cancelled = false
    post('load-stage', { text: '正在准备 WASM 运行时' })
    const wasmUrl = await ortWasmUrl('tx', (info) => {
      const percent = Math.round((info?.progress || 0) * 100)
      post('load-stage', {
        text: info?.fromCache ? 'WASM 运行时已就绪' : `正在下载 WASM 运行时 ${percent}%`
      })
    })
    configureEnv({
      source,
      modelBaseUrl: msg.modelBaseUrl,
      ortBaseUrl: msg.ortBaseUrl,
      wasmUrl
    })
    const modelId = source === 'local' ? LOCAL_MODEL_ID : REMOTE_MODEL_ID
    const progress_callback = progressHandler()
    const options = {
      dtype: 'q8',
      device: 'webgpu',
      progress_callback,
      local_files_only: source === 'local'
    }
    post('load-stage', { text: `正在加载 ${source === 'local' ? '本站' : 'ModelScope（魔搭）'} Distil-Whisper-small.en` })

    const loadWith = async (device) => {
      return await pipeline('automatic-speech-recognition', modelId, { ...options, device })
    }

    if (typeof navigator !== 'undefined' && typeof navigator.gpu !== 'undefined') {
      try {
        transcriber = await loadWith('webgpu')
        backend = 'WebGPU'
      } catch (webgpuError) {
        if (cancelled) throw webgpuError
        post('warning', { message: `WebGPU 不可用，改用 WASM 推理：${webgpuError?.message || webgpuError}` })
        transcriber = await loadWith('wasm')
        backend = 'WASM'
      }
    } else {
      // 没有 WebGPU 时直接走 WASM，省掉一次必然失败的初始化
      transcriber = await loadWith('wasm')
      backend = 'WASM'
    }
    loadedKey = key
    post('load-ready', { backend, source, cached: false })
  })()

  try {
    await loadPromise
  } finally {
    loadPromise = null
  }
}

function resampleTo16k(samples, sampleRate) {
  if (sampleRate === SAMPLE_RATE || !sampleRate) return samples
  const ratio = SAMPLE_RATE / sampleRate
  const length = Math.max(1, Math.round(samples.length * ratio))
  const out = new Float32Array(length)
  for (let i = 0; i < length; i += 1) {
    const pos = i / ratio
    const index = Math.floor(pos)
    const frac = pos - index
    const a = samples[index] ?? 0
    const b = samples[index + 1] ?? a
    out[i] = a + (b - a) * frac
  }
  return out
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s，。！？、,.!?;:；：'"“”‘’（）()【】\[\]-]/g, '')
}

function stitchText(previous, next) {
  if (!previous) return next
  if (!next) return ''
  const max = Math.min(24, previous.length, next.length)
  for (let length = max; length >= 4; length -= 1) {
    if (previous.slice(-length) === next.slice(0, length)) return next.slice(length)
  }
  return next
}

function mergeSegments(raw, duration) {
  const list = raw
    .filter((item) => item.text && String(item.text).trim())
    .map((item) => ({
      start: Math.max(0, Math.min(duration, Number(item.start) || 0)),
      end: Math.max(0, Math.min(duration, Number(item.end) || 0)),
      text: String(item.text).trim()
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start)

  const out = []
  for (const item of list) {
    const previous = out[out.length - 1]
    if (previous && item.start < previous.end - 0.25) {
      const a = normalizeText(previous.text)
      const b = normalizeText(item.text)
      if (a && (a === b || a.includes(b) || b.includes(a))) {
        if (b.length > a.length) previous.text = item.text
        previous.end = Math.max(previous.end, item.end)
        continue
      }
      const stitched = stitchText(previous.text, item.text)
      if (!stitched) {
        previous.end = Math.max(previous.end, item.end)
        continue
      }
      item.text = stitched
    }
    out.push(item)
  }
  return out
}

async function transcribe(msg) {
  currentId = msg.id || 0
  cancelled = false
  if (!transcriber) throw new Error('本地模型还没有加载')
  let samples = new Float32Array(msg.samples)
  samples = resampleTo16k(samples, Number(msg.sampleRate) || SAMPLE_RATE)
  if (samples.length < SAMPLE_RATE * 0.3) throw new Error('音频太短，无法识别')

  const duration = samples.length / SAMPLE_RATE
  const chunkSize = Math.floor(SAMPLE_RATE * CHUNK_SECONDS)
  const step = Math.max(1, Math.floor(SAMPLE_RATE * (CHUNK_SECONDS - OVERLAP_SECONDS)))
  const total = Math.max(1, Math.ceil((samples.length - chunkSize) / step) + 1)
  const segments = []
  const options = {
    return_timestamps: true
  }
  // 纯英文蒸馏模型不能传 task / language，transformers.js 会直接抛错
  if (!ENGLISH_ONLY) {
    options.task = 'transcribe'
    if (msg.language && msg.language !== 'auto') options.language = msg.language
  }

  for (let index = 0; index < total; index += 1) {
    if (cancelled) {
      post('cancelled')
      return
    }
    const start = index * step
    const end = Math.min(samples.length, start + chunkSize)
    const offset = start / SAMPLE_RATE
    const part = samples.subarray(start, end)
    const output = await transcriber(part, options)
    const chunks = Array.isArray(output?.chunks) && output.chunks.length > 0
      ? output.chunks
      : [{ timestamp: [0, (end - start) / SAMPLE_RATE], text: output?.text || '' }]
    for (const chunk of chunks) {
      const time = Array.isArray(chunk.timestamp) ? chunk.timestamp : [0, null]
      const chunkStart = offset + (Number(time[0]) || 0)
      const chunkEnd = offset + (Number(time[1]) || (end - start) / SAMPLE_RATE)
      segments.push({
        start: chunkStart,
        end: Math.min(duration, chunkEnd),
        text: String(chunk.text || '').trim()
      })
    }
    post('transcribe-progress', {
      value: (index + 1) / total,
      index: index + 1,
      total,
      seconds: Math.round(offset)
    })
  }

  if (cancelled) {
    post('cancelled')
    return
  }
  const merged = mergeSegments(segments, duration)
  post('transcribe-result', {
    segments: merged,
    text: merged.map((item) => item.text).join(''),
    language: msg.language || 'auto',
    duration,
    hasTimestamps: merged.some((item) => item.end > item.start + 0.05)
  })
}

self.onmessage = async (event) => {
  const msg = event.data || {}
  if (msg.type === 'load') {
    try {
      await loadModel(msg)
    } catch (error) {
      post('error', { scope: 'load', message: error?.message || '模型加载失败' })
    }
    return
  }
  if (msg.type === 'transcribe') {
    try {
      await transcribe(msg)
    } catch (error) {
      post('error', { scope: 'transcribe', message: error?.message || '本地转写失败' })
    }
    return
  }
  if (msg.type === 'cancel') {
    cancelled = true
  }
}
