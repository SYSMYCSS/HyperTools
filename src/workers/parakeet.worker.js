/**
 * NVIDIA Parakeet TDT 0.6B（v3，ONNX）识别 Worker。
 *
 * 模型由 parakeet.js 驱动：encoder 走 WebGPU（fp16），TDT decoder / joint 走 WASM。
 * 和 Whisper 相比，Parakeet 不是逐 token 自回归等待，0.6B 权重在核显上也能明显更快。
 */
import { fromUrls } from 'parakeet.js'
import { REMOTE_ASR } from '../lib/modelSources.js'
import { ensureModelBlobUrl, revokeModelUrl } from '../lib/modelCache.js'

const SAMPLE_RATE = 16000
const MODEL_LABEL = 'Parakeet TDT 0.6B v3'
const MODEL_DIR = 'parakeet-tdt-0.6b-v3/'

let model = null
let loadedKey = ''
let backend = ''
let currentId = 0
let cancelled = false

function post(type, payload = {}) {
  self.postMessage({ type, id: currentId, ...payload })
}

function absoluteUrl(path) {
  try {
    return new URL(path, self.location.href).href
  } catch {
    return path
  }
}

function joinUrl(base, name) {
  return absoluteUrl(`${base}${name}`)
}

async function createModel({ modelBaseUrl, ortBaseUrl, preferWebGPU, source = 'local' }) {
  const base = modelBaseUrl.endsWith('/') ? modelBaseUrl : `${modelBaseUrl}/`
  const remote = source === 'remote'
  const preset = remote
    ? (preferWebGPU ? REMOTE_ASR.parakeet.fp16 : REMOTE_ASR.parakeet.int8)
    : null
  const encoder = preferWebGPU ? 'encoder-model.fp16.onnx' : 'encoder-model.int8.onnx'
  const decoder = 'decoder_joint-model.int8.onnx'
  const tokenizer = 'vocab.txt'
  const encoderUrl = remote ? joinUrl(preset.root, preset.encoder) : joinUrl(base, encoder)
  const decoderUrl = remote ? joinUrl(preset.root, decoder) : joinUrl(base, decoder)
  const tokenizerUrl = remote ? joinUrl(preset.root, preset.tokenizer) : joinUrl(base, tokenizer)
  const total = remote
    ? (preferWebGPU ? 1512058941 : 652183999)
    : (preferWebGPU ? 1238960452 : 652183999)

  post('load-stage', {
    text: preferWebGPU
      ? `正在加载${remote ? ' hf-mirror.com 镜像' : ''} 0.6B 编码器（fp16 / WebGPU，约 ${Math.round(total / 1024 / 1024)} MB）`
      : `正在加载${remote ? ' hf-mirror.com 镜像' : ''} 0.6B 编码器（int8 / CPU，约 ${Math.round(total / 1024 / 1024)} MB）`
  })
  post('load-progress', { progress: 0.02, loaded: 0, total })

  // 先把编码器 / 解码器 / 词表写进 Cache API，再把 blob URL 交给 parakeet.js。
  // 这样第二次打开不再重新下载，也不会把 1.18GB 的权重复制到 JS 内存里。
  const objectUrls = []
  let completedBytes = 0
  let allFromCache = true
  const resolveUrl = async (url, expected) => {
    try {
      const result = await ensureModelBlobUrl(url, {
        expectedBytes: expected,
        onProgress: (info) => {
          const loaded = Math.min(total, completedBytes + info.loaded)
          post('load-progress', {
            progress: Math.min(0.9, total ? loaded / total : 0),
            loaded,
            total
          })
        }
      })
      objectUrls.push(result.url)
      completedBytes += result.size
      if (!result.fromCache) allFromCache = false
      return result.url
    } catch (error) {
      // 缓存不可用（配额不足等）时退回直接 URL，至少保证本次能加载
      post('warning', {
        message: `模型写入浏览器缓存失败，本次直接从官方源读取：${error?.message || error}`
      })
      completedBytes += expected
      allFromCache = false
      return url
    }
  }

  const cachedEncoderUrl = await resolveUrl(encoderUrl, remote ? (preferWebGPU ? 1512058941 : 652183999) : 0)
  const cachedDecoderUrl = await resolveUrl(decoderUrl, 18200000)
  const cachedTokenizerUrl = await resolveUrl(tokenizerUrl, 120000)

  try {
    const created = await fromUrls({
      encoderUrl: cachedEncoderUrl,
      decoderUrl: cachedDecoderUrl,
      tokenizerUrl: cachedTokenizerUrl,
      backend: preferWebGPU ? 'webgpu-hybrid' : 'wasm',
      preprocessorBackend: 'js',
      wasmPaths: ortBaseUrl,
      cpuThreads: self.crossOriginIsolated
        ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1))
        : 1,
      verbose: false
    })
    post('load-progress', { progress: 0.92, loaded: total, total })
    post('load-stage', { text: '正在初始化 TDT 解码器' })
    return { created, cached: allFromCache }
  } finally {
    // fromUrls 已经完成 session 创建，blob URL 可以释放
    for (const url of objectUrls) revokeModelUrl(url)
  }
}

async function loadModel(msg) {
  const source = msg.source === 'remote' ? 'remote' : 'local'
  const key = `${source}|${msg.modelBaseUrl}|${msg.ortBaseUrl}|${msg.preferWebGPU}`
  if (model && loadedKey === key) {
    post('load-ready', {
      backend,
      threads: self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1,
      source,
      cached: true
    })
    return
  }

  cancelled = false
  let created = null
  let cached = false
  const preferWebGPU = msg.preferWebGPU !== false && typeof navigator !== 'undefined' && 'gpu' in navigator

  if (preferWebGPU) {
    try {
      const result = await createModel({ ...msg, source, preferWebGPU: true })
      created = result.created
      cached = result.cached
      backend = 'WebGPU'
    } catch (error) {
      if (cancelled) throw error
      post('warning', {
        message: `Parakeet 的 WebGPU 编码器初始化失败，改用 int8 CPU 推理：${error?.message || error}`
      })
    }
  }

  if (!created) {
    const result = await createModel({ ...msg, source, preferWebGPU: false })
    created = result.created
    cached = result.cached
    backend = 'WASM'
  }

  model = created
  loadedKey = key
  post('load-ready', {
    backend,
    threads: self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1,
    source,
    cached
  })
}

function normalizeTime(value) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(0, number) : 0
}

function segmentsFromWords(words, duration) {
  const out = []
  let current = null
  const flush = () => {
    if (!current) return
    const text = current.text.trim()
    if (text) out.push({ start: current.start, end: Math.min(duration, current.end), text })
    current = null
  }

  for (const word of words) {
    const text = String(word?.text || '').trim()
    if (!text) continue
    const start = normalizeTime(word.start_time)
    const end = Math.max(start + 0.05, normalizeTime(word.end_time))
    if (!current) current = { start, end, text }
    else {
      current.text = `${current.text} ${text}`
      current.end = end
    }
    // 句末标点或长句时切行，保证页面上的台词不会是一条几十分钟的长文本
    if (/[.!?。！？]$/.test(text) || current.text.length >= 90) flush()
  }
  flush()
  return out
}

function toSegments(result, duration) {
  const chunks = Array.isArray(result?.chunks) ? result.chunks : []
  if (chunks.length) {
    return chunks
      .map((chunk) => ({
        start: normalizeTime(chunk.timestamp?.[0]),
        end: Math.min(duration, normalizeTime(chunk.timestamp?.[1])),
        text: String(chunk.text || '').trim()
      }))
      .filter((item) => item.text)
  }
  const words = Array.isArray(result?.words) ? result.words : []
  if (words.length) return segmentsFromWords(words, duration)
  const text = String(result?.text || result?.utterance_text || '').trim()
  return text ? [{ start: 0, end: duration, text }] : []
}

async function transcribe(msg) {
  currentId = msg.id || 0
  cancelled = false
  if (!model) throw new Error('模型还没有加载')

  const samples = new Float32Array(msg.samples)
  if (samples.length < SAMPLE_RATE * 0.3) throw new Error('音频太短，无法识别')
  const duration = samples.length / SAMPLE_RATE

  post('transcribe-progress', { value: 0.05, index: 0, total: 1, seconds: 0 })
  const result = await model.transcribeLongAudio(samples, SAMPLE_RATE, {
    returnTimestamps: true,
    returnConfidences: true
  })
  if (cancelled) {
    post('cancelled')
    return
  }
  post('transcribe-progress', { value: 0.95, index: 1, total: 1, seconds: Math.round(duration) })

  const segments = toSegments(result, duration)
  post('transcribe-result', {
    segments,
    text: segments.map((item) => item.text).join(' '),
    language: msg.language || 'auto',
    duration,
    hasTimestamps: segments.some((item) => item.end > item.start + 0.05),
    engine: 'parakeet'
  })
}

self.onmessage = async (event) => {
  const msg = event.data || {}
  if (msg.type === 'load') {
    try {
      await loadModel(msg)
    } catch (error) {
      post('error', { scope: 'load', message: error?.message || 'Parakeet 模型加载失败' })
    }
    return
  }
  if (msg.type === 'transcribe') {
    try {
      await transcribe(msg)
    } catch (error) {
      post('error', { scope: 'transcribe', message: error?.message || 'Parakeet 转写失败' })
    }
    return
  }
  if (msg.type === 'cancel') cancelled = true
}

// 让页面知道当前引擎标签，便于状态栏区分
post('engine', { label: MODEL_LABEL, dir: MODEL_DIR })
