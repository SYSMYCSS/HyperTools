/**
 * SenseVoice（阿里 FunAudioLLM，CTC 非自回归）识别 Worker。
 *
 * 相比 Whisper：
 *  - 中文准确率高很多，自带标点与数字规范化；
 *  - 一次前向出全部 token，速度约为 Whisper-small 的几十倍；
 *  - 支持中文/英文/日文/韩文/粤语。
 *
 * 预处理与 sherpa-onnx 一致：kaldi fbank(80) + LFR(7/6) + CMVN，
 * 特征实现参照 fonnx（Apache-2.0）的 sense_voice_features。
 */
import * as ort from 'onnxruntime-web/webgpu'
import asyncifyLoaderUrl from '../ort/ort-wasm-simd-threaded.asyncify.mjs?url'
import { fetchModelBuffer, fetchModelText } from '../lib/modelCache.js'
import { ortWasmUrl } from '../lib/ortWasm.js'

const SAMPLE_RATE = 16000
const CHUNK_SECONDS = 30
const MEL_BINS = 80
const FRAME_LENGTH = 400
const HOP = 160
const FFT_SIZE = 512
const PREEMPHASIS = 0.97
const STACK = 7
const STACK_SHIFT = 6
const FLOAT_EPSILON = 1.1920928955078125e-7
const TEXT_NORM_ITN = 14
const BLANK = 0
const TAG_TOKENS = 4

const LANGUAGE_IDS = {
  auto: 0,
  zh: 3,
  en: 4,
  yue: 7,
  ja: 11,
  ko: 12
}

// 与 sherpa-onnx 导出的模型元数据一致
const NEG_MEAN = new Float32Array([
  -8.311879, -8.600912, -9.615928, -10.43595, -11.21292, -11.88333, -12.36243,
  -12.63706, -12.8818, -12.83066, -12.89103, -12.95666, -13.19763, -13.40598,
  -13.49113, -13.5546, -13.55639, -13.51915, -13.68284, -13.53289, -13.42107,
  -13.65519, -13.50713, -13.75251, -13.76715, -13.87408, -13.73109, -13.70412,
  -13.56073, -13.53488, -13.54895, -13.56228, -13.59408, -13.62047, -13.64198,
  -13.66109, -13.62669, -13.58297, -13.57387, -13.4739, -13.53063, -13.48348,
  -13.61047, -13.64716, -13.71546, -13.79184, -13.90614, -14.03098, -14.18205,
  -14.35881, -14.48419, -14.60172, -14.70591, -14.83362, -14.92122, -15.00622,
  -15.05122, -15.03119, -14.99028, -14.92302, -14.86927, -14.82691, -14.7972,
  -14.76909, -14.71356, -14.61277, -14.51696, -14.42252, -14.36405, -14.30451,
  -14.23161, -14.19851, -14.16633, -14.15649, -14.10504, -13.99518, -13.79562,
  -13.3996, -12.7767, -11.71208
])
const INV_STDDEV = new Float32Array([
  0.155775, 0.154484, 0.1527379, 0.1518718, 0.1506028, 0.1489256, 0.147067,
  0.1447061, 0.1436307, 0.1443568, 0.1451849, 0.1455157, 0.1452821, 0.1445717,
  0.1439195, 0.1435867, 0.1436018, 0.1438781, 0.1442086, 0.1448844, 0.1454756,
  0.145663, 0.146268, 0.1467386, 0.1472724, 0.147664, 0.1480913, 0.1483739,
  0.1488841, 0.1493636, 0.1497088, 0.1500379, 0.1502916, 0.1505389, 0.1506787,
  0.1507102, 0.1505992, 0.1505445, 0.1505938, 0.1508133, 0.1509569, 0.1512396,
  0.1514625, 0.1516195, 0.1516156, 0.1515561, 0.1514966, 0.1513976, 0.1512612,
  0.151076, 0.1510596, 0.1510431, 0.151077, 0.1511168, 0.1511917, 0.151023,
  0.1508045, 0.1505885, 0.1503493, 0.1502373, 0.1501726, 0.1500762, 0.1500065,
  0.1499782, 0.150057, 0.1502658, 0.150469, 0.1505335, 0.1505505, 0.1505328,
  0.1504275, 0.1502438, 0.1499674, 0.1497118, 0.1494661, 0.1493102, 0.1493681,
  0.1495501, 0.1499738, 0.1509654
])

let session = null
let vocabulary = []
let modelBaseUrl = ''
let modelSource = 'local'
let loaded = false
let cancelled = false
let currentId = 0
let ortReady = false
let ortInit = null
let filterBank = null
let backend = 'WASM'
let threadCount = 1

function post(type, payload = {}) {
  self.postMessage({ type, id: currentId, ...payload })
}

function ensureOrt() {
  if (ortInit) return ortInit
  ortInit = (async () => {
    // wasm 有 27MB，托管平台传不上去，统一走镜像下载后的 blob: URL
    const wasmUrl = await ortWasmUrl('app', (info) => {
      const percent = Math.round((info?.progress || 0) * 100)
      post('load-stage', {
        text: info?.fromCache ? 'WASM 运行时已就绪' : `正在下载 WASM 运行时 ${percent}%`
      })
    })
    ort.env.wasm.wasmPaths = { mjs: asyncifyLoaderUrl, wasm: wasmUrl }
    // 有 COOP/COEP 时 SharedArrayBuffer 可用，WASM 才能开多线程；否则只能单线程。
    const cores = (navigator.hardwareConcurrency || 2)
    threadCount = self.crossOriginIsolated ? Math.max(1, Math.min(8, cores - 1)) : 1
    ort.env.wasm.numThreads = threadCount
    ort.env.wasm.simd = true
    ort.env.logLevel = 'error'
    ortReady = true
  })()
  return ortInit
}

/* ---------------- 特征提取（kaldi fbank + LFR + CMVN） ---------------- */

function hzToMel(hz) {
  return 1127 * Math.log(1 + hz / 700)
}

function buildFilterBank() {
  if (filterBank) return filterBank
  const window = new Float32Array(FFT_SIZE)
  for (let n = 0; n < FRAME_LENGTH; n += 1) {
    window[n] = 0.54 - 0.46 * Math.cos((2 * Math.PI * n) / (FRAME_LENGTH - 1))
  }
  const low = hzToMel(20)
  const high = hzToMel(SAMPLE_RATE / 2)
  const step = (high - low) / (MEL_BINS + 1)
  const bins = FFT_SIZE / 2
  const starts = new Int32Array(MEL_BINS)
  const weights = []
  for (let m = 0; m < MEL_BINS; m += 1) {
    const left = low + m * step
    const center = left + step
    const right = center + step
    const row = new Float32Array(bins)
    let start = -1
    for (let k = 0; k < bins; k += 1) {
      const mel = hzToMel((k * SAMPLE_RATE) / FFT_SIZE)
      if (mel <= left || mel >= right) continue
      row[k] = mel <= center ? (mel - left) / (center - left) : (right - mel) / (right - center)
      if (start < 0) start = k
    }
    starts[m] = Math.max(start, 0)
    weights.push(row)
  }
  filterBank = { window, starts, weights }
  return filterBank
}

function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const tr = re[i]
      re[i] = re[j]
      re[j] = tr
      const ti = im[i]
      im[i] = im[j]
      im[j] = ti
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len
    const wRe = Math.cos(angle)
    const wIm = Math.sin(angle)
    const half = len >> 1
    for (let i = 0; i < n; i += len) {
      let curRe = 1
      let curIm = 0
      for (let k = 0; k < half; k += 1) {
        const uRe = re[i + k]
        const uIm = im[i + k]
        const vRe = re[i + k + half] * curRe - im[i + k + half] * curIm
        const vIm = re[i + k + half] * curIm + im[i + k + half] * curRe
        re[i + k] = uRe + vRe
        im[i + k] = uIm + vIm
        re[i + k + half] = uRe - vRe
        im[i + k + half] = uIm - vIm
        const nextRe = curRe * wRe - curIm * wIm
        curIm = curRe * wIm + curIm * wRe
        curRe = nextRe
      }
    }
  }
}

/** samples: 16k 单声道；返回 [frames, 560] 的 Float32Array */
function extractFeatures(samples) {
  const { window, weights } = buildFilterBank()
  const fbankFrames = samples.length < FRAME_LENGTH ? 0 : 1 + Math.floor((samples.length - FRAME_LENGTH) / HOP)
  if (!fbankFrames) return { features: new Float32Array(0), frames: 0 }

  const fbank = new Float32Array(fbankFrames * MEL_BINS)
  // 特征只需要 32 位精度，Float64 会让 FFT 和逐帧循环慢一倍左右
  const re = new Float32Array(FFT_SIZE)
  const im = new Float32Array(FFT_SIZE)
  for (let f = 0; f < fbankFrames; f += 1) {
    const start = f * HOP
    let mean = 0
    for (let i = 0; i < FRAME_LENGTH; i += 1) {
      re[i] = samples[start + i] * 32768
      mean += re[i]
    }
    mean /= FRAME_LENGTH
    for (let i = 0; i < FRAME_LENGTH; i += 1) re[i] -= mean
    for (let i = FRAME_LENGTH - 1; i > 0; i -= 1) re[i] -= PREEMPHASIS * re[i - 1]
    re[0] -= PREEMPHASIS * re[0]
    for (let i = 0; i < FRAME_LENGTH; i += 1) re[i] *= window[i]
    for (let i = FRAME_LENGTH; i < FFT_SIZE; i += 1) re[i] = 0
    im.fill(0)
    fft(re, im)
    for (let m = 0; m < MEL_BINS; m += 1) {
      const row = weights[m]
      let energy = 0
      for (let k = 0; k < FFT_SIZE / 2; k += 1) {
        const w = row[k]
        if (w === 0) continue
        energy += w * (re[k] * re[k] + im[k] * im[k])
      }
      fbank[f * MEL_BINS + m] = Math.log(Math.max(energy, FLOAT_EPSILON))
    }
  }

  const frames = 1 + Math.floor((fbankFrames - 1) / STACK_SHIFT)
  const width = STACK * MEL_BINS
  const features = new Float32Array(frames * width)
  const left = (STACK - 1) >> 1
  for (let t = 0; t < frames; t += 1) {
    const center = t * STACK_SHIFT
    for (let j = 0; j < STACK; j += 1) {
      const source = Math.min(fbankFrames - 1, Math.max(0, center - left + j))
      const offset = t * width + j * MEL_BINS
      for (let m = 0; m < MEL_BINS; m += 1) {
        features[offset + m] = (fbank[source * MEL_BINS + m] + NEG_MEAN[m]) * INV_STDDEV[m]
      }
    }
  }
  return { features, frames }
}

/* ---------------- 文本后处理 ---------------- */

function parseTokens(text) {
  const tokens = []
  for (const line of text.split('\n')) {
    if (!line) continue
    const space = line.lastIndexOf(' ')
    if (space <= 0) continue
    tokens.push(line.slice(0, space))
  }
  return tokens
}

const SENTENCE_END = /[。．.！？!?；;…]/
const SOFT_BREAK = /[，,、：:]/
const LEADING_PUNCT = /^[，。．.！？!?；;：:、]+/

/**
 * 把 CTC token 序列拼成带时间的句子。
 * tokenTimes 与 tokens 一一对应，单位秒。
 */
function buildSentences(tokens, tokenTimes, chunkStart, chunkEnd) {
  const sentences = []
  let current = null
  const flush = (endTime) => {
    if (!current) return
    let text = current.text.trim()
    // 行首的标点是上一句的收尾，挪回去，避免出现“。下一句”这种行
    const leading = text.match(LEADING_PUNCT)
    if (leading && sentences.length) {
      sentences[sentences.length - 1].text += leading[0]
      text = text.slice(leading[0].length).trim()
    }
    if (text) {
      current.text = text
      current.end = Math.max(current.start + 0.2, Math.min(endTime, current.lastTime + 0.35))
      sentences.push(current)
    }
    current = null
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const piece = tokens[i]
    const time = tokenTimes[i]
    if (piece.startsWith('<') && piece.endsWith('>')) continue
    const text = piece.replace(/▁/g, ' ')
    if (!text.trim()) {
      if (current) current.text += ' '
      continue
    }
    if (!current) current = { start: time, lastTime: time, text: '' }
    // 长停顿直接断句
    if (current.text && time - current.lastTime > 0.9 && current.text.trim().length >= 2) {
      flush(current.lastTime + 0.3)
      current = { start: time, lastTime: time, text: '' }
    }
    for (const char of text) {
      current.text += char
      current.lastTime = time
      if (SENTENCE_END.test(char)) flush(time + 0.12)
      else if (SOFT_BREAK.test(char) && current.text.length >= 40) flush(time + 0.08)
    }
  }
  flush(chunkEnd)
  return sentences
}

function decodeChunk(logits, logitsFrames, vocabSize, chunkStart, chunkEnd) {
  const tokens = []
  const times = []
  let previous = -1
  for (let t = 0; t < logitsFrames; t += 1) {
    const base = t * vocabSize
    let best = 0
    let bestValue = logits[base]
    for (let i = 1; i < vocabSize; i += 1) {
      const value = logits[base + i]
      if (value > bestValue) {
        bestValue = value
        best = i
      }
    }
    if (best !== previous && best !== BLANK) {
      tokens.push(best)
      times.push(chunkStart + t * STACK_SHIFT * (HOP / SAMPLE_RATE))
    }
    previous = best
  }
  const textTokens = tokens.slice(TAG_TOKENS)
  const textTimes = times.slice(TAG_TOKENS)
  const pieces = textTokens.map((id) => vocabulary[id] || '')
  return buildSentences(pieces, textTimes, chunkStart, chunkEnd)
}

/* ---------------- 模型加载 ---------------- */

function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

function absoluteUrl(path) {
  try {
    return new URL(path, self.location.href).href
  } catch {
    return path
  }
}

async function createSession(buffer) {
  // SenseVoice 的 int8 权重在 ORT WebGPU 下能建会话，但实际推理会撑爆
  // 核显驱动/显存（实测页面会直接崩），所以这个模型只能走 WASM；
  // 性能靠 COOP/COEP + 多线程 WASM 解决。
  backend = 'WASM'
  return withTimeout(
    ort.InferenceSession.create(buffer, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    }),
    180000,
    '模型初始化超时，可能是内存不足或浏览器限制'
  )
}

async function loadModel(msg) {
  modelSource = msg.source === 'remote' ? 'remote' : 'local'
  if (loaded && session) {
    post('load-ready', { backend, threads: threadCount, source: modelSource, cached: true })
    return
  }
  cancelled = false
  await ensureOrt()
  modelBaseUrl = msg.modelBaseUrl || modelBaseUrl
  if (!modelBaseUrl.endsWith('/')) modelBaseUrl += '/'

  const totalBytes = Number(msg.modelBytes) || 228 * 1024 * 1024
  const modelUrl = absoluteUrl(`${modelBaseUrl}model.int8.onnx`)
  const tokensUrl = absoluteUrl(`${modelBaseUrl}tokens.txt`)

  post('load-stage', { text: '正在检查浏览器缓存' })
  post('load-progress', { progress: 0, loaded: 0, total: totalBytes })

  const modelResult = await fetchModelBuffer(modelUrl, {
    expectedBytes: totalBytes,
    onProgress: (info) => {
      post('load-progress', {
        progress: info.progress,
        loaded: info.loaded,
        total: info.total || totalBytes
      })
    }
  })
  const buffer = modelResult.buffer
  const wasCached = modelResult.fromCache
  if (cancelled) {
    post('cancelled')
    return
  }
  post('load-stage', {
    text: wasCached ? '已从浏览器缓存读取模型' : '模型已下载并写入浏览器缓存'
  })
  post('load-progress', {
    progress: 1,
    loaded: buffer.byteLength,
    total: Math.max(totalBytes, buffer.byteLength)
  })

  post('load-stage', { text: '正在读取词表' })
  const tokenResult = await fetchModelText(tokensUrl)
  vocabulary = parseTokens(tokenResult.text)

  post('load-stage', { text: '正在初始化推理引擎（首次需要十几秒）' })
  session = await createSession(buffer)
  loaded = true
  post('load-ready', {
    backend,
    threads: threadCount,
    isolated: Boolean(self.crossOriginIsolated),
    source: modelSource,
    cached: wasCached && tokenResult.fromCache
  })
}

/* ---------------- 转写 ---------------- */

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

/** 在目标切点附近找能量最低的位置下刀，避免把一句话从中间切断 */
function findCutPoint(samples, from, to) {
  let best = to
  let bestEnergy = Infinity
  for (let pos = from; pos < to; pos += HOP) {
    let energy = 0
    const limit = Math.min(samples.length, pos + HOP * 2)
    for (let i = pos; i < limit; i += 4) energy += samples[i] * samples[i]
    if (energy < bestEnergy) {
      bestEnergy = energy
      best = pos
    }
  }
  return best
}

/** 把整段音频切成若干块，切点尽量落在停顿处 */
function planChunks(samples, chunkSize) {
  const bounds = [0]
  let cursor = 0
  while (cursor + chunkSize < samples.length) {
    const target = cursor + chunkSize
    const min = Math.max(cursor + Math.floor(chunkSize * 0.6), target - SAMPLE_RATE * 1.5)
    const max = Math.min(samples.length, target + SAMPLE_RATE * 1.5)
    const end = findCutPoint(samples, min, max)
    bounds.push(end)
    cursor = end
  }
  bounds.push(samples.length)
  return bounds
}

async function transcribe(msg) {
  currentId = msg.id || 0
  cancelled = false
  if (!session) throw new Error('模型还没有加载')

  let samples = new Float32Array(msg.samples)
  samples = resampleTo16k(samples, Number(msg.sampleRate) || SAMPLE_RATE)
  if (samples.length < SAMPLE_RATE * 0.3) throw new Error('音频太短，无法识别')

  const language = LANGUAGE_IDS[msg.language] ?? 0
  const duration = samples.length / SAMPLE_RATE
  const chunkSize = SAMPLE_RATE * CHUNK_SECONDS
  const bounds = planChunks(samples, chunkSize)
  const total = Math.max(1, bounds.length - 1)
  const vocabSize = vocabulary.length
  const segments = []
  let carry = null

  for (let index = 0; index < total; index += 1) {
    if (cancelled) {
      post('cancelled')
      return
    }
    const start = bounds[index]
    const end = bounds[index + 1]
    const part = samples.subarray(start, end)
    const chunkStart = start / SAMPLE_RATE
    const chunkEnd = end / SAMPLE_RATE

    const { features, frames } = extractFeatures(part)
    if (frames < 4) continue

    const inputs = {
      x: new ort.Tensor('float32', features, [1, frames, STACK * MEL_BINS]),
      x_length: new ort.Tensor('int32', Int32Array.of(frames), [1]),
      language: new ort.Tensor('int32', Int32Array.of(language), [1]),
      text_norm: new ort.Tensor('int32', Int32Array.of(TEXT_NORM_ITN), [1])
    }
    const output = await session.run(inputs)
    const logits = output.logits
    const logitsFrames = logits.dims[1]
    const data = logits.data
    const sentences = decodeChunk(data, logitsFrames, vocabSize, chunkStart, chunkEnd)
    if (output.logits && typeof output.logits.dispose === 'function') output.logits.dispose()

    // 把上一块结尾没有标点的半句接过来
    if (carry) {
      if (sentences.length) {
        sentences[0].text = `${carry.text}${sentences[0].text}`
        sentences[0].start = carry.start
      } else {
        sentences.push(carry)
      }
      carry = null
    }
    const last = sentences[sentences.length - 1]
    if (last && !SENTENCE_END.test(last.text.slice(-1)) && index < total - 1) {
      carry = sentences.pop()
    }

    for (const sentence of sentences) {
      segments.push({
        start: Math.max(0, Math.min(duration, sentence.start)),
        end: Math.max(0, Math.min(duration, sentence.end)),
        text: sentence.text
      })
    }

    post('transcribe-progress', {
      value: (index + 1) / total,
      index: index + 1,
      total,
      seconds: Math.round(chunkStart)
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  if (carry) {
    segments.push({
      start: Math.max(0, Math.min(duration, carry.start)),
      end: Math.max(0, Math.min(duration, carry.end)),
      text: carry.text
    })
  }

  if (cancelled) {
    post('cancelled')
    return
  }
  const merged = segments
    .filter((item) => item.text && item.text.trim())
    .sort((a, b) => a.start - b.start)
  post('transcribe-result', {
    segments: merged,
    text: merged.map((item) => item.text).join(''),
    language: msg.language || 'auto',
    duration,
    hasTimestamps: true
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
