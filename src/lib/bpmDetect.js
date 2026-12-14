/**
 * BPM 检测：能量包络（onset envelope）+ 梳状自相关 + 相位对齐。
 *
 * 思路：
 *  1. 降采样到 ~22.05kHz 单声道，按 1024/512 分帧算 RMS 能量；
 *  2. 对能量做一阶差分并半波整流，得到「起音强度」包络；
 *  3. 在 50–210 BPM 对应的 lag 上做自相关，并叠加 2/3/4 倍 lag 的谐波分数，
 *     避免半拍/双拍误判；
 *  4. 峰值抛物线插值得到小数 lag，再按周期网格找首拍相位。
 */

const ANALYSIS_RATE = 22050
const FRAME = 1024
const HOP = 512

/** 单声道 + 降采样到 ANALYSIS_RATE（线性插值，够用且快） */
function toMonoAt22050(buffer) {
  const srcRate = buffer.sampleRate
  const channels = buffer.numberOfChannels
  const len = buffer.length
  const left = buffer.getChannelData(0)
  const right = channels > 1 ? buffer.getChannelData(1) : left

  const ratio = srcRate / ANALYSIS_RATE
  const outLen = Math.floor(len / ratio)
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio
    const idx = Math.floor(pos)
    const frac = pos - idx
    const l = left[idx] * (1 - frac) + (left[idx + 1] ?? left[idx]) * frac
    if (channels > 1) {
      const r = right[idx] * (1 - frac) + (right[idx + 1] ?? right[idx]) * frac
      out[i] = (l + r) * 0.5
    } else {
      out[i] = l
    }
  }
  return { samples: out, rate: ANALYSIS_RATE }
}

/** 起音强度包络 */
function onsetEnvelope(samples, rate) {
  const count = Math.max(0, Math.floor((samples.length - FRAME) / HOP) + 1)
  const energy = new Float32Array(count)
  for (let f = 0; f < count; f++) {
    const start = f * HOP
    let sum = 0
    for (let i = 0; i < FRAME; i++) {
      const s = samples[start + i]
      sum += s * s
    }
    energy[f] = Math.sqrt(sum / FRAME)
  }

  const env = new Float32Array(count)
  for (let f = 1; f < count; f++) {
    const diff = energy[f] - energy[f - 1]
    env[f] = diff > 0 ? diff : 0
  }

  // 局部均值归零 + 归一化，抑制整体音量起伏
  const win = Math.round(rate / HOP) // 约 1 秒
  let max = 0
  for (let f = 0; f < count; f++) {
    let sum = 0
    let n = 0
    for (let k = Math.max(0, f - win); k < Math.min(count, f + win); k += 4) {
      sum += env[k]
      n++
    }
    const mean = n ? sum / n : 0
    const v = Math.max(0, env[f] - mean)
    env[f] = v
    if (v > max) max = v
  }
  if (max > 0) {
    for (let f = 0; f < count; f++) env[f] /= max
  }
  return { env, fps: rate / HOP }
}

function envAt(env, x) {
  const i = Math.floor(x)
  if (i < 0 || i >= env.length - 1) return 0
  const f = x - i
  return env[i] * (1 - f) + env[i + 1] * f
}

/** 小数 lag 的归一化互相关，逐点线性插值包络 */
function corrAtLag(env, lag) {
  const n = env.length
  const limit = Math.floor(n - lag - 1)
  if (limit < 8) return 0
  let num = 0
  let a = 0
  let b = 0
  for (let i = 0; i < limit; i++) {
    const v = env[i]
    const w = envAt(env, i + lag)
    num += v * w
    a += v * v
    b += w * w
  }
  const d = Math.sqrt(a * b)
  return d > 1e-9 ? num / d : 0
}

/** 梳状分数：lag 及其 2/3/4 倍的和 */
function combScore(env, lag, weights = [1, 0.6, 0.4, 0.25]) {
  let score = 0
  let total = 0
  for (let k = 1; k <= weights.length; k++) {
    const l = lag * k
    if (l >= env.length - 8) break
    score += weights[k - 1] * corrAtLag(env, l)
    total += weights[k - 1]
  }
  return total ? score / total : 0
}

/**
 * 拍号估计：在「每小节 2/3/4/6 拍」里挑一个小节线落在重音上的方案。
 *
 * 判据：小节首拍的包络强度要明显高于同小节内其它拍（强拍对比），
 * 同时 bar 级周期（k × 拍周期）要有自相关支撑。没有明显重音时回落到 4 拍。
 */
function estimateMeter(env, fps, offset, period, duration) {
  const options = [2, 3, 4, 6]
  let best = { beatsPerBar: 4, score: -Infinity, contrast: 0 }
  for (const k of options) {
    let down = 0
    let downN = 0
    let other = 0
    let otherN = 0
    for (let i = 0; i * period + offset <= duration; i++) {
      const v = envAt(env, (offset + i * period) * fps)
      if (i % k === 0) {
        down += v
        downN++
      } else {
        other += v
        otherN++
      }
    }
    if (!downN || !otherN) continue
    const contrast = down / downN - other / otherN
    const barLag = period * k * fps
    const barCorr = barLag < env.length - 8 ? corrAtLag(env, barLag) : 0
    const score = contrast + 0.15 * barCorr
    if (score > best.score) best = { beatsPerBar: k, score, contrast }
  }
  // 重音对比太弱（比如均匀 click 轨）时按 4/4 处理
  if (best.contrast < 0.15 || !Number.isFinite(best.score)) best.beatsPerBar = 4
  return best.beatsPerBar
}

/**
 * 细分拍支持度：拍与拍之间（k 等分位置）是否也有明显起音。
 * 用于判断「当前 BPM 是不是把更快的歌折叠成了 1/k」——速核这类 400+ BPM
 * 会被算成 115.5（= 1/4），此时 k=4 的细分位置全是重音，支持度接近 1。
 */
function subdivisionSupport(env, fps, offset, period, duration, k) {
  let beatSum = 0
  let beatN = 0
  let subSum = 0
  let subN = 0
  for (let i = 0; i * period + offset <= duration; i++) {
    const base = offset + i * period
    beatSum += envAt(env, base * fps)
    beatN++
    for (let j = 1; j < k; j++) {
      subSum += envAt(env, (base + (j * period) / k) * fps)
      subN++
    }
  }
  if (!beatN || !subN || beatSum <= 0) return 0
  const beatMean = beatSum / beatN
  const subMean = subSum / subN
  return beatMean > 1e-6 ? Math.min(1, subMean / beatMean) : 0
}

/**
 * @param {AudioBuffer} buffer
 * @returns {{bpm:number, confidence:number, offset:number, period:number, beats:number[], beatsPerBar:number, subdiv:Record<number,number>, env:Float32Array, fps:number, duration:number}}
 */
export function detectBpm(buffer) {
  const { samples, rate } = toMonoAt22050(buffer)
  return detectBpmFromSamples(samples, rate, buffer.duration)
}

/**
 * 供 Worker 使用：直接接收 22.05 kHz 单声道 PCM。
 * @param {Float32Array} samples
 * @param {number} rate
 * @param {number} duration
 */
export function detectBpmFromSamples(samples, rate, duration) {
  const { env, fps } = onsetEnvelope(samples, rate)

  const MIN_BPM = 50
  const MAX_BPM = 210
  const STEP = 0.25

  // 对数域的柔和中速偏好：压一点极慢/极快，避免把 2 拍当 1 拍
  const prior = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / 118) / 0.72) ** 2)

  const list = []
  let best = { bpm: 0, score: -1, lag: 0 }
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += STEP) {
    const lag = (fps * 60) / bpm
    if (lag >= env.length - 8) continue
    const score = combScore(env, lag) * prior(bpm)
    list.push({ bpm, score, lag })
    if (score > best.score) best = { bpm, score, lag }
  }

  if (best.bpm === 0) {
    return { bpm: 0, confidence: 0, offset: 0, period: 0, beats: [], beatsPerBar: 4, env, fps, duration }
  }

  // 半拍歧义：若 2 倍速率的分数接近最优（≥90%），取更快的那个
  let chosen = best
  for (let k = 2; k <= 4; k++) {
    const target = best.bpm * k
    if (target > MAX_BPM) break
    const hit = list.find((e) => Math.abs(e.bpm - target) < 0.3)
    if (hit && hit.score >= best.score * 0.9) {
      chosen = hit
      break
    }
  }

  const bpm = chosen.bpm
  const periodFrames = chosen.lag

  // 相位：在一个周期内滑动，找包络和最大的起点
  let bestOffset = 0
  let bestPhase = -1
  const phaseSteps = Math.max(1, Math.round(periodFrames))
  for (let step = 0; step < phaseSteps; step++) {
    let sum = 0
    for (let pos = step; pos < env.length; pos += periodFrames) {
      sum += env[Math.round(pos)] || 0
    }
    if (sum > bestPhase) {
      bestPhase = sum
      bestOffset = step
    }
  }

  const offset = bestOffset / fps
  const period = 60 / bpm
  const beatsPerBar = estimateMeter(env, fps, offset, period, duration)
  const subdiv = {}
  for (const k of [2, 3, 4]) subdiv[k] = subdivisionSupport(env, fps, offset, period, duration, k)
  const beats = []
  for (let t = offset; t <= duration; t += period) beats.push(t)

  const sorted = list.map((e) => e.score).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)] || 1e-9
  const confidence = Math.max(0, Math.min(1, (chosen.score - median) / (1 - median || 1)))

  return { bpm, confidence, offset, period, beats, beatsPerBar, subdiv, env, fps, duration }
}
