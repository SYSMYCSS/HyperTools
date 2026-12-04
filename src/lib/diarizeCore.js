/**
 * 轻量本地声纹聚类。
 *
 * 不依赖额外的说话人模型：对每句话提取 MFCC / 基频 / 频谱重心等特征，
 * 先做 k-means，再用轮廓系数自动选择角色数量。适合快速把对话粗分成
 * 角色 A/B/C；结果可在页面上手动纠正。
 */

const TARGET_RATE = 16000
const FRAME_SIZE = 400
const HOP_SIZE = 160
const FFT_SIZE = 512
const MEL_BINS = 26
const MFCC_COUNT = 13
const MAX_FRAMES_PER_SEGMENT = 520
const MAX_SPEAKERS = 8

const WINDOW = new Float32Array(FRAME_SIZE)
for (let i = 0; i < FRAME_SIZE; i += 1) {
  WINDOW[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME_SIZE - 1))
}

const MEL_FILTERS = buildMelFilters()
const DCT_MATRIX = buildDctMatrix()

function hzToMel(hz) {
  return 2595 * Math.log10(1 + hz / 700)
}

function melToHz(mel) {
  return 700 * (10 ** (mel / 2595) - 1)
}

function buildMelFilters() {
  const lowMel = hzToMel(80)
  const highMel = hzToMel(7600)
  const points = []
  for (let i = 0; i < MEL_BINS + 2; i += 1) {
    const hz = melToHz(lowMel + ((highMel - lowMel) * i) / (MEL_BINS + 1))
    points.push(Math.floor((hz / TARGET_RATE) * FFT_SIZE))
  }
  return points.map((_, index) => {
    if (index === 0 || index === points.length - 1) return null
    const left = points[index - 1]
    const center = points[index]
    const right = points[index + 1]
    const filter = new Float32Array(FFT_SIZE / 2)
    for (let bin = 0; bin < filter.length; bin += 1) {
      if (bin >= left && bin <= center && center > left) {
        filter[bin] = (bin - left) / (center - left)
      } else if (bin > center && bin <= right && right > center) {
        filter[bin] = (right - bin) / (right - center)
      }
    }
    return filter
  }).filter(Boolean)
}

function buildDctMatrix() {
  const matrix = []
  for (let k = 0; k < MFCC_COUNT; k += 1) {
    const row = new Float32Array(MEL_BINS)
    for (let n = 0; n < MEL_BINS; n += 1) {
      row[n] = Math.cos((Math.PI * k * (n + 0.5)) / MEL_BINS)
    }
    matrix.push(row)
  }
  return matrix
}

function fft(re, im) {
  const n = re.length
  let j = 0
  for (let i = 1; i < n; i += 1) {
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) {
      const tr = re[i]
      const ti = im[i]
      re[i] = re[j]
      im[i] = im[j]
      re[j] = tr
      im[j] = ti
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len
    const wRe = Math.cos(angle)
    const wIm = Math.sin(angle)
    for (let i = 0; i < n; i += len) {
      let curRe = 1
      let curIm = 0
      for (let k = 0; k < len / 2; k += 1) {
        const evenRe = re[i + k]
        const evenIm = im[i + k]
        const oddRe = re[i + k + len / 2]
        const oddIm = im[i + k + len / 2]
        const tRe = oddRe * curRe - oddIm * curIm
        const tIm = oddRe * curIm + oddIm * curRe
        re[i + k] = evenRe + tRe
        im[i + k] = evenIm + tIm
        re[i + k + len / 2] = evenRe - tRe
        im[i + k + len / 2] = evenIm - tIm
        const nextRe = curRe * wRe - curIm * wIm
        curIm = curRe * wIm + curIm * wRe
        curRe = nextRe
      }
    }
  }
}

function resampleLinear(samples, sourceRate, targetRate) {
  if (sourceRate === targetRate) return samples
  const ratio = sourceRate / targetRate
  const length = Math.max(1, Math.floor(samples.length / ratio))
  const output = new Float32Array(length)
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio
    const left = Math.floor(position)
    const right = Math.min(samples.length - 1, left + 1)
    const mix = position - left
    output[i] = samples[left] * (1 - mix) + samples[right] * mix
  }
  return output
}

function analyzeSegment(samples, start, end) {
  const from = Math.max(0, Math.floor(start * TARGET_RATE))
  const to = Math.min(samples.length, Math.ceil(end * TARGET_RATE))
  const available = Math.max(1, to - from)
  const frames = Math.max(1, Math.min(MAX_FRAMES_PER_SEGMENT, Math.floor((available - FRAME_SIZE) / HOP_SIZE) + 1))
  const step = frames > 1 ? Math.max(HOP_SIZE, Math.floor((available - FRAME_SIZE) / (frames - 1))) : HOP_SIZE
  const re = new Float64Array(FFT_SIZE)
  const im = new Float64Array(FFT_SIZE)
  const features = []

  for (let f = 0; f < frames; f += 1) {
    let offset = from + f * step
    if (offset + FRAME_SIZE > to) offset = Math.max(from, to - FRAME_SIZE)
    const raw = new Float32Array(FRAME_SIZE)
    let energy = 0
    let zcr = 0
    let previousSign = 0
    for (let i = 0; i < FRAME_SIZE; i += 1) {
      const index = offset + i
      const value = index < samples.length ? samples[index] : 0
      const emphasized = index > 0 && index - 1 < samples.length
        ? value - 0.97 * samples[index - 1]
        : value
      raw[i] = emphasized
      energy += value * value
      const sign = value >= 0 ? 1 : -1
      if (i > 0 && sign !== previousSign) zcr += 1
      previousSign = sign
      re[i] = emphasized * WINDOW[i]
      im[i] = 0
    }
    energy /= FRAME_SIZE
    zcr /= FRAME_SIZE
    for (let i = FRAME_SIZE; i < FFT_SIZE; i += 1) {
      re[i] = 0
      im[i] = 0
    }

    fft(re, im)
    const power = new Float32Array(FFT_SIZE / 2)
    let powerSum = 0
    let weighted = 0
    for (let bin = 1; bin < FFT_SIZE / 2; bin += 1) {
      const p = re[bin] * re[bin] + im[bin] * im[bin]
      power[bin] = p
      powerSum += p
      weighted += p * bin
    }
    const centroidBin = powerSum > 0 ? weighted / powerSum : 0
    const centroidHz = (centroidBin * TARGET_RATE) / FFT_SIZE

    let cumulative = 0
    let rolloffBin = 0
    for (let bin = 1; bin < power.length; bin += 1) {
      cumulative += power[bin]
      if (cumulative >= powerSum * 0.85) {
        rolloffBin = bin
        break
      }
    }
    const rolloffHz = (rolloffBin * TARGET_RATE) / FFT_SIZE

    let logSum = 0
    let nonZero = 0
    for (let bin = 1; bin < power.length; bin += 1) {
      if (power[bin] > 1e-10) {
        logSum += Math.log(power[bin])
        nonZero += 1
      }
    }
    const flatness = nonZero > 0 && powerSum > 0
      ? Math.exp(logSum / nonZero) / (powerSum / (FFT_SIZE / 2))
      : 0

    const logMel = new Float32Array(MEL_BINS)
    for (let m = 0; m < MEL_BINS; m += 1) {
      let sum = 0
      const filter = MEL_FILTERS[m]
      for (let bin = 0; bin < filter.length; bin += 1) {
        sum += power[bin] * filter[bin]
      }
      logMel[m] = Math.log(sum + 1e-8)
    }

    const mfcc = new Float32Array(MFCC_COUNT)
    for (let k = 0; k < MFCC_COUNT; k += 1) {
      let sum = 0
      const row = DCT_MATRIX[k]
      for (let m = 0; m < MEL_BINS; m += 1) sum += logMel[m] * row[m]
      mfcc[k] = sum
    }

    let pitch = 0
    let pitchStrength = 0
    const minLag = Math.floor(TARGET_RATE / 350)
    const maxLag = Math.floor(TARGET_RATE / 70)
    let best = 0
    let bestLag = 0
    let base = 0
    for (let i = 0; i < FRAME_SIZE; i += 1) base += raw[i] * raw[i]
    for (let lag = minLag; lag <= maxLag; lag += 1) {
      let corr = 0
      for (let i = 0; i + lag < FRAME_SIZE; i += 1) corr += raw[i] * raw[i + lag]
      if (corr > best) {
        best = corr
        bestLag = lag
      }
    }
    if (base > 1e-8) {
      pitchStrength = best / base
      if (pitchStrength > 0.32) pitch = TARGET_RATE / bestLag
    }

    features.push({
      mfcc,
      energy,
      zcr,
      centroid: centroidHz / 8000,
      rolloff: rolloffHz / 8000,
      pitch,
      pitchStrength,
      flatness
    })
  }

  const sortedEnergy = features.map((item) => item.energy).sort((a, b) => a - b)
  const medianEnergy = sortedEnergy[Math.floor(sortedEnergy.length / 2)] || 0
  const maxEnergy = sortedEnergy[sortedEnergy.length - 1] || 0
  const threshold = Math.max(1e-4, Math.min(maxEnergy * 0.08, medianEnergy * 0.55))
  let active = features.filter((item) => item.energy >= threshold && item.zcr < 0.38)
  if (active.length < 3) {
    active = [...features].sort((a, b) => b.energy - a.energy).slice(0, Math.max(3, Math.ceil(features.length / 3)))
  }

  const mean = new Float32Array(18)
  const std = new Float32Array(18)
  const count = active.length
  for (let i = 0; i < count; i += 1) {
    const item = active[i]
    for (let k = 1; k < MFCC_COUNT; k += 1) mean[k - 1] += item.mfcc[k]
    mean[12] += item.energy
    mean[13] += item.centroid
    mean[14] += item.rolloff
    mean[15] += item.pitch
    mean[16] += item.zcr
    mean[17] += item.flatness
  }
  for (let i = 0; i < mean.length; i += 1) mean[i] /= count

  for (let i = 0; i < count; i += 1) {
    const item = active[i]
    for (let k = 1; k < MFCC_COUNT; k += 1) {
      const diff = item.mfcc[k] - mean[k - 1]
      std[k - 1] += diff * diff
    }
    std[12] += (item.energy - mean[12]) ** 2
    std[13] += (item.centroid - mean[13]) ** 2
    std[14] += (item.rolloff - mean[14]) ** 2
    std[15] += (item.pitch - mean[15]) ** 2
    std[16] += (item.zcr - mean[16]) ** 2
    std[17] += (item.flatness - mean[17]) ** 2
  }
  for (let i = 0; i < std.length; i += 1) std[i] = Math.sqrt(std[i] / count)

  const vector = new Float32Array(36)
  vector.set(mean, 0)
  vector.set(std, 18)
  const voicedRatio = active.length / features.length
  const quality = Math.min(1, Math.max(0, voicedRatio * 0.6 + Math.min(1, mean[12] / (maxEnergy + 1e-8)) * 0.5))

  return { vector, quality, voicedRatio, pitch: mean[15] }
}

function euclidean(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i += 1) {
    const diff = a[i] - b[i]
    sum += diff * diff
  }
  return Math.sqrt(sum)
}

function makeRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function kmeans(vectors, k, seed = 1) {
  const random = makeRandom(seed)
  const first = Math.floor(random() * vectors.length)
  const centers = [vectors[first].slice()]
  while (centers.length < k) {
    let bestIndex = 0
    let bestDistance = -1
    for (let i = 0; i < vectors.length; i += 1) {
      let nearest = Infinity
      for (const center of centers) {
        const distance = euclidean(vectors[i], center)
        if (distance < nearest) nearest = distance
      }
      if (nearest > bestDistance) {
        bestDistance = nearest
        bestIndex = i
      }
    }
    centers.push(vectors[bestIndex].slice())
  }

  const labels = new Int32Array(vectors.length)
  for (let iteration = 0; iteration < 36; iteration += 1) {
    let moved = false
    for (let i = 0; i < vectors.length; i += 1) {
      let nearest = 0
      let bestDistance = Infinity
      for (let c = 0; c < centers.length; c += 1) {
        const distance = euclidean(vectors[i], centers[c])
        if (distance < bestDistance) {
          bestDistance = distance
          nearest = c
        }
      }
      if (labels[i] !== nearest) {
        labels[i] = nearest
        moved = true
      }
    }
    if (!moved) break

    const sums = new Float32Array(k * vectors[0].length)
    const counts = new Int32Array(k)
    for (let i = 0; i < vectors.length; i += 1) {
      const label = labels[i]
      counts[label] += 1
      for (let d = 0; d < vectors[i].length; d += 1) {
        sums[label * vectors[i].length + d] += vectors[i][d]
      }
    }
    for (let c = 0; c < k; c += 1) {
      if (counts[c] === 0) {
        const fallback = vectors[Math.floor(random() * vectors.length)]
        centers[c] = fallback.slice()
        continue
      }
      for (let d = 0; d < centers[c].length; d += 1) {
        centers[c][d] = sums[c * vectors[0].length + d] / counts[c]
      }
    }
  }

  return { labels, centers }
}

function silhouette(vectors, labels, k, maxPoints = 420) {
  if (k <= 1) return 0
  const indices = []
  const stride = Math.max(1, Math.floor(vectors.length / maxPoints))
  for (let i = 0; i < vectors.length; i += stride) indices.push(i)
  if (indices[indices.length - 1] !== vectors.length - 1) indices.push(vectors.length - 1)

  let total = 0
  for (const i of indices) {
    const own = labels[i]
    let ownSum = 0
    let ownCount = 0
    const otherSums = new Float64Array(k)
    const otherCounts = new Int32Array(k)
    for (let j = 0; j < vectors.length; j += 1) {
      if (i === j) continue
      const distance = euclidean(vectors[i], vectors[j])
      if (labels[j] === own) {
        ownSum += distance
        ownCount += 1
      } else {
        otherSums[labels[j]] += distance
        otherCounts[labels[j]] += 1
      }
    }
    if (ownCount === 0) continue
    let nearestOther = Infinity
    for (let c = 0; c < k; c += 1) {
      if (c === own || otherCounts[c] === 0) continue
      nearestOther = Math.min(nearestOther, otherSums[c] / otherCounts[c])
    }
    if (!Number.isFinite(nearestOther)) continue
    const a = ownSum / ownCount
    const b = nearestOther
    total += (b - a) / Math.max(a, b, 1e-9)
  }
  return indices.length > 0 ? total / indices.length : 0
}

function normalizeVectors(vectors) {
  const dimensions = vectors[0].length
  const mean = new Float32Array(dimensions)
  const std = new Float32Array(dimensions)
  for (const vector of vectors) {
    for (let d = 0; d < dimensions; d += 1) mean[d] += vector[d]
  }
  for (let d = 0; d < dimensions; d += 1) mean[d] /= vectors.length
  for (const vector of vectors) {
    for (let d = 0; d < dimensions; d += 1) std[d] += (vector[d] - mean[d]) ** 2
  }
  let totalStd = 0
  for (let d = 0; d < dimensions; d += 1) {
    std[d] = Math.sqrt(std[d] / vectors.length)
    totalStd += std[d]
  }
  const fallback = totalStd / dimensions || 1
  for (let d = 0; d < dimensions; d += 1) {
    if (std[d] < 1e-6) std[d] = fallback
  }

  return vectors.map((vector) => {
    const result = new Float32Array(dimensions)
    for (let d = 0; d < dimensions; d += 1) {
      let value = (vector[d] - mean[d]) / std[d]
      if (d === 15 || d === 33) value *= 1.35
      if (d >= 18 && d <= 29) value *= 1.12
      result[d] = value
    }
    return result
  })
}

function smoothLabels(labels, quality) {
  const result = Int32Array.from(labels)
  for (let i = 1; i < result.length - 1; i += 1) {
    if (quality[i] < 0.24 && result[i - 1] === result[i + 1]) {
      result[i] = result[i - 1]
    }
  }
  return result
}

/**
 * 按能量做一遍轻量 VAD，给“只返回整段文字”的转写接口补上大致的时间位置。
 * 不是精确的语音活动检测，只用来把句子按真实停顿顺序铺开。
 */
export function detectSpeechSpans(samples, sampleRate) {
  const mono = resampleLinear(samples, sampleRate, TARGET_RATE)
  const hop = HOP_SIZE
  const frame = FRAME_SIZE
  const frameCount = Math.max(1, Math.floor((mono.length - frame) / hop) + 1)
  const energy = new Float32Array(frameCount)
  for (let f = 0; f < frameCount; f += 1) {
    let sum = 0
    const offset = f * hop
    for (let i = 0; i < frame; i += 1) {
      const value = mono[offset + i] || 0
      sum += value * value
    }
    energy[f] = Math.sqrt(sum / frame)
  }

  const sorted = Array.from(energy).sort((a, b) => a - b)
  const noise = sorted[Math.floor(sorted.length * 0.15)] || 0
  const peak = sorted[Math.floor(sorted.length * 0.92)] || 0
  if (peak < 1e-4) return [{ start: 0, end: mono.length / TARGET_RATE }]
  const threshold = Math.max(peak * 0.07, Math.min(noise * 2.6, peak * 0.45))

  const mask = new Uint8Array(frameCount)
  for (let f = 0; f < frameCount; f += 1) mask[f] = energy[f] >= threshold ? 1 : 0
  for (let pass = 0; pass < 2; pass += 1) {
    const next = Uint8Array.from(mask)
    for (let f = 1; f < frameCount - 1; f += 1) {
      const sum = mask[f - 1] + mask[f] + mask[f + 1]
      next[f] = sum >= 2 ? 1 : 0
    }
    mask.set(next)
  }

  const spans = []
  let startFrame = -1
  for (let f = 0; f <= frameCount; f += 1) {
    const active = f < frameCount && mask[f] === 1
    if (active && startFrame < 0) startFrame = f
    if (!active && startFrame >= 0) {
      const start = (startFrame * hop) / TARGET_RATE
      const end = (f * hop + frame) / TARGET_RATE
      if (end - start >= 0.12) spans.push({ start, end })
      startFrame = -1
    }
  }

  const merged = []
  for (const span of spans) {
    const last = merged[merged.length - 1]
    if (last && span.start - last.end < 0.28) last.end = Math.max(last.end, span.end)
    else merged.push({ ...span })
  }
  if (merged.length === 0) return [{ start: 0, end: mono.length / TARGET_RATE }]
  merged[0].start = Math.max(0, merged[0].start - 0.06)
  merged[merged.length - 1].end = Math.min(mono.length / TARGET_RATE, merged[merged.length - 1].end + 0.08)
  return merged
}

export function diarize(samples, sampleRate, segments, onProgress = () => {}) {
  const mono = resampleLinear(samples, sampleRate, TARGET_RATE)
  const count = segments.length
  if (count === 0) {
    return { assignments: [], confidence: 0, clusterCount: 0, qualities: [] }
  }

  const features = []
  for (let i = 0; i < count; i += 1) {
    const segment = segments[i]
    features.push(analyzeSegment(mono, segment.start, segment.end))
    if (i % 20 === 0 || i === count - 1) onProgress(0.08 + (0.62 * (i + 1)) / count)
  }

  const vectors = normalizeVectors(features.map((item) => item.vector))
  const qualities = features.map((item) => item.quality)
  if (count < 4) {
    return {
      assignments: new Int32Array(count),
      confidence: count > 1 ? 0.5 : 0.2,
      clusterCount: 1,
      qualities
    }
  }

  const maxK = Math.min(MAX_SPEAKERS, Math.max(2, Math.floor(count / 3)))
  let best = { k: 1, labels: new Int32Array(count), score: 0 }
  for (let k = 2; k <= maxK; k += 1) {
    let bestRun = null
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const run = kmeans(vectors, k, 17 + k * 31 + attempt * 101)
      const counts = new Int32Array(k)
      for (const label of run.labels) counts[label] += 1
      const minSize = Math.max(2, Math.floor(count * 0.08))
      if (counts.some((value) => value < minSize)) continue

      const score = silhouette(vectors, run.labels, k)
      let spread = 0
      for (let a = 0; a < k; a += 1) {
        for (let b = a + 1; b < k; b += 1) spread += euclidean(run.centers[a], run.centers[b])
      }
      const balance = Math.min(...counts) / (count / k)
      const adjusted = score * (0.72 + 0.28 * Math.min(1, balance)) + Math.min(0.12, spread / 100)
      if (!bestRun || adjusted > bestRun.adjusted) bestRun = { ...run, score, adjusted }
    }
    if (bestRun && bestRun.adjusted > best.score) {
      best = { k, labels: bestRun.labels, score: bestRun.score }
    }
    onProgress(0.7 + (0.22 * (k - 1)) / Math.max(1, maxK - 1))
  }

  if (best.k > 1 && best.score < 0.16) {
    best = { k: 1, labels: new Int32Array(count), score: 0 }
  }

  let labels = smoothLabels(best.labels, qualities)

  // 按第一次出现的顺序重新编号，保证角色 A/B 和时间顺序一致
  const order = []
  const mapping = new Map()
  for (const label of labels) {
    if (!mapping.has(label)) {
      mapping.set(label, order.length)
      order.push(label)
    }
  }
  labels = Int32Array.from(labels, (label) => mapping.get(label))
  const clusterCount = order.length
  const confidence = clusterCount <= 1
    ? 0.55
    : Math.min(0.97, Math.max(0.35, 0.42 + best.score * 2.15))
  onProgress(0.98)
  return { assignments: labels, confidence, clusterCount, qualities }
}
