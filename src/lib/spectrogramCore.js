/**
 * 频谱图计算：单声道 22.05kHz、1024 帧长 / 1024 步进，Hann 窗 + 基 2 FFT，
 * 频率轴按对数压缩到 128 个像素行，输出可直接 putImageData 的 RGBA 缓冲。
 * 只做纯计算，不碰 DOM，方便在 Worker 里跑，避免长音频卡住界面。
 */

const ANALYSIS_RATE = 22050
const FRAME = 1024
const HOP = 1024
const ROWS = 128
const LOW_HZ = 20
const HIGH_HZ = 10000

function toMono(left, right, srcRate) {
  const ratio = srcRate / ANALYSIS_RATE
  const outLen = Math.floor(left.length / ratio)
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio
    const idx = Math.floor(pos)
    const frac = pos - idx
    const l = left[idx] * (1 - frac) + (left[idx + 1] ?? left[idx]) * frac
    const r = right
      ? right[idx] * (1 - frac) + (right[idx + 1] ?? right[idx]) * frac
      : l
    out[i] = (l + r) * 0.5
  }
  return out
}

function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]
      re[i] = re[j]
      re[j] = t
      t = im[i]
      im[i] = im[j]
      im[j] = t
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wRe = Math.cos(ang)
    const wIm = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let curRe = 1
      let curIm = 0
      for (let k = 0; k < len / 2; k++) {
        const aRe = re[i + k]
        const aIm = im[i + k]
        const bRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm
        const bIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe
        re[i + k] = aRe + bRe
        im[i + k] = aIm + bIm
        re[i + k + len / 2] = aRe - bRe
        im[i + k + len / 2] = aIm - bIm
        const nextRe = curRe * wRe - curIm * wIm
        curIm = curRe * wIm + curIm * wRe
        curRe = nextRe
      }
    }
  }
}

/** 每个对数频段覆盖的线性 bin 区间 */
function buildLogEdges() {
  const edges = new Int32Array(ROWS + 1)
  const ratio = HIGH_HZ / LOW_HZ
  const binHz = ANALYSIS_RATE / FRAME
  for (let j = 0; j <= ROWS; j++) {
    const hz = LOW_HZ * Math.pow(ratio, j / ROWS)
    edges[j] = Math.min(FRAME / 2 - 1, Math.max(1, Math.round(hz / binHz)))
  }
  for (let j = 1; j <= ROWS; j++) {
    if (edges[j] <= edges[j - 1]) edges[j] = edges[j - 1] + 1
    if (edges[j] > FRAME / 2) edges[j] = FRAME / 2
  }
  return edges
}

function color(t, out, at) {
  let r
  let g
  let b
  if (t < 0.25) {
    const k = t / 0.25
    r = 9 + (20 - 9) * k
    g = 13 + (52 - 13) * k
    b = 26 + (96 - 26) * k
  } else if (t < 0.5) {
    const k = (t - 0.25) / 0.25
    r = 20 + (46 - 20) * k
    g = 52 + (139 - 52) * k
    b = 96 + (192 - 96) * k
  } else if (t < 0.75) {
    const k = (t - 0.5) / 0.25
    r = 46 + (255 - 46) * k
    g = 139 + (209 - 139) * k
    b = 192 + (102 - 192) * k
  } else {
    const k = (t - 0.75) / 0.25
    r = 255
    g = 209 + (243 - 209) * k
    b = 102 + (214 - 102) * k
  }
  out[at] = r
  out[at + 1] = g
  out[at + 2] = b
  out[at + 3] = 255
}

export function computeSpectrogram(left, right, sampleRate, onProgress) {
  const mono = toMono(left, right, sampleRate)
  const frames = Math.max(1, 1 + Math.floor((mono.length - FRAME) / HOP))
  const win = new Float32Array(FRAME)
  for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME)
  const edges = buildLogEdges()

  const mags = new Float32Array(frames * ROWS)
  const re = new Float32Array(FRAME)
  const im = new Float32Array(FRAME)
  let peak = 1e-9
  for (let f = 0; f < frames; f++) {
    const start = f * HOP
    for (let i = 0; i < FRAME; i++) {
      re[i] = (mono[start + i] || 0) * win[i]
      im[i] = 0
    }
    fft(re, im)
    for (let row = 0; row < ROWS; row++) {
      let m = 0
      const from = edges[row]
      const to = edges[row + 1]
      for (let k = from; k < to; k++) {
        const a = Math.sqrt(re[k] * re[k] + im[k] * im[k])
        if (a > m) m = a
      }
      mags[f * ROWS + row] = m
      if (m > peak) peak = m
    }
    if (onProgress && (f % 400 === 0 || f === frames - 1)) {
      onProgress(Math.min(0.99, (f + 1) / frames))
    }
  }

  const rgba = new Uint8ClampedArray(frames * ROWS * 4)
  const floorDb = 20 * Math.log10(peak * 0.001 + 1e-12)
  const rangeDb = 58
  for (let f = 0; f < frames; f++) {
    for (let row = 0; row < ROWS; row++) {
      const m = mags[f * ROWS + row] + 1e-12
      let t = (20 * Math.log10(m) - floorDb) / rangeDb
      if (t < 0) t = 0
      else if (t > 1) t = 1
      // 噪声底以下压暗，让鼓点和人声更突出
      t = t * t * (3 - 2 * t)
      const y = ROWS - 1 - row
      color(t, rgba, (y * frames + f) * 4)
    }
  }

  return { rgba, width: frames, height: ROWS, duration: mono.length / ANALYSIS_RATE }
}
