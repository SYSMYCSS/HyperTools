/**
 * 人声/伴奏分离的核心计算：STFT → ONNX 推理 → iSTFT 重叠相加 → 编码 WAV。
 * 该模块不碰 DOM / AudioContext，主线程和 Worker 都能调用（实际都在 Worker 里跑）。
 *
 * 模型参数（UVR-MDX-NET-Inst 系列，当前使用 Inst_HQ_4；HQ_4 的 ONNX 不带 metadata，参数按模型输入固定）：
 *   sample_rate 44100, n_fft 5120, hop 1024, win hann(5120), dim_f 2560, dim_t 256, dim_c 4
 *   输入 [1, 4, 2560, 256] = [左实, 左虚, 右实, 右虚]
 *   输出同形状，为「伴奏」复数频谱；人声 = 原混音 - 伴奏（时域相减保证可加回）
 *   5120 = 5 × 1024，不是 2 的幂，所以用 5×1024 的混合基 FFT。
 */

export const STEM_SAMPLE_RATE = 44100

export const N_FFT = 5120
export const HOP = 1024
export const DIM_F = 2560
export const DIM_T = 256
const DEFAULT_OVERLAP = 128
const PAD = N_FFT / 2

/* ---------------- FFT（基 2，原地） ---------------- */

function fft(re, im, inverse) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t
      t = im[i]; im[i] = im[j]; im[j] = t
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((2 * Math.PI) / len) * (inverse ? 1 : -1)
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
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
  }
}

/* 5120 = 5 × 1024 的混合基 FFT：先做 5 组 1024 点 FFT，再按 5 点 DFT 合并 */
export function fft5120(re, im, inverse) {
  const R = 5
  const m = N_FFT / R
  const sign = inverse ? 1 : -1

  const subRe = []
  const subIm = []
  for (let q = 0; q < R; q++) {
    const r = new Float32Array(m)
    const i = new Float32Array(m)
    for (let j = 0; j < m; j++) {
      r[j] = re[j * R + q]
      i[j] = im[j * R + q]
    }
    fft(r, i, inverse)
    subRe.push(r)
    subIm.push(i)
  }

  // 5 点 DFT 的旋转因子（w5^k）
  const w5Re = new Float32Array(R)
  const w5Im = new Float32Array(R)
  for (let k = 0; k < R; k++) {
    const a = sign * 2 * Math.PI * k / R
    w5Re[k] = Math.cos(a)
    w5Im[k] = Math.sin(a)
  }
  // 合并用的 W_N^{q}（逐 k1 递增乘）
  const wNRe = new Float32Array(R)
  const wNIm = new Float32Array(R)
  for (let q = 0; q < R; q++) {
    const a = sign * 2 * Math.PI * q / N_FFT
    wNRe[q] = Math.cos(a)
    wNIm[q] = Math.sin(a)
  }

  const tRe = new Float32Array(R)
  const tIm = new Float32Array(R)
  // 滚动维护 W_N^{q·k1}，k1 每前进一格就乘一次 W_N^{q}
  const rollRe = new Float32Array(R).fill(1)
  const rollIm = new Float32Array(R).fill(0)
  for (let k1 = 0; k1 < m; k1++) {
    for (let q = 0; q < R; q++) {
      const yr = subRe[q][k1]
      const yi = subIm[q][k1]
      tRe[q] = yr * rollRe[q] - yi * rollIm[q]
      tIm[q] = yr * rollIm[q] + yi * rollRe[q]
    }
    // 5 点 DFT：X[k1 + m·k2] = Σ_q t_q · W_5^{q·k2}
    for (let k2 = 0; k2 < R; k2++) {
      let sumRe = 0
      let sumIm = 0
      for (let q = 0; q < R; q++) {
        const c = w5Re[(q * k2) % R]
        const s = w5Im[(q * k2) % R]
        sumRe += tRe[q] * c - tIm[q] * s
        sumIm += tRe[q] * s + tIm[q] * c
      }
      const idx = k1 + m * k2
      re[idx] = inverse ? sumRe / R : sumRe
      im[idx] = inverse ? sumIm / R : sumIm
    }
    for (let q = 1; q < R; q++) {
      const nr = rollRe[q] * wNRe[q] - rollIm[q] * wNIm[q]
      const ni = rollRe[q] * wNIm[q] + rollIm[q] * wNRe[q]
      rollRe[q] = nr
      rollIm[q] = ni
    }
  }
}

function hannWindow() {
  const w = new Float32Array(N_FFT)
  for (let i = 0; i < N_FFT; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT)
  return w
}

/* ---------------- 分离主循环 ---------------------------- */

/**
 * @param {import('onnxruntime-web').InferenceSession} session
 * @param {{left:Float32Array, right:Float32Array}} input 44.1kHz 立体声
 * @param {{onProgress?:(p:number)=>void, shouldStop?:()=>boolean}} opts
 */
export async function runSeparation(
  session,
  input,
  { onProgress, shouldStop, ortModule, overlap = DEFAULT_OVERLAP, outputKind = 'vocals' } = {}
) {
  const ort = ortModule
  const { left, right } = input
  const n = left.length
  const totalFrames = 1 + Math.floor((n + 2 * PAD - N_FFT) / HOP)
  const win = hannWindow()

  // 先按峰值归一化再推理（与 UVR 一致），推理结果再乘回峰值
  let peak = 0
  for (let i = 0; i < n; i++) {
    const a = Math.abs(left[i])
    const b = Math.abs(right[i])
    if (a > peak) peak = a
    if (b > peak) peak = b
  }
  const norm = peak > 0 ? 1 / peak : 1

  const padL = new Float32Array(n + 2 * PAD)
  const padR = new Float32Array(n + 2 * PAD)
  for (let i = 0; i < n; i++) {
    padL[PAD + i] = left[i] * norm
    padR[PAD + i] = right[i] * norm
  }

  const accL = new Float32Array(n + 2 * PAD)
  const accR = new Float32Array(n + 2 * PAD)
  const wsumAll = new Float32Array(n + 2 * PAD)

  const inReL = new Float32Array(N_FFT)
  const inImL = new Float32Array(N_FFT)
  const inReR = new Float32Array(N_FFT)
  const inImR = new Float32Array(N_FFT)

  const step = DIM_T - overlap

  for (let f0 = 0; f0 < totalFrames; f0 += step) {
    if (shouldStop && shouldStop()) throw new DOMException('已取消', 'AbortError')

    const frames = Math.min(DIM_T, totalFrames - f0)
    const tensor = new Float32Array(4 * DIM_F * DIM_T)
    const offsetImL = DIM_F * DIM_T
    const offsetR = 2 * DIM_F * DIM_T
    const offsetImR = 3 * DIM_F * DIM_T

    for (let fi = 0; fi < DIM_T; fi++) {
      const frameIndex = f0 + fi
      const sampleStart = frameIndex * HOP
      for (let i = 0; i < N_FFT; i++) {
        const sample = sampleStart + i
        const l = sample < padL.length ? padL[sample] : 0
        const r = sample < padR.length ? padR[sample] : 0
        inReL[i] = l * win[i]
        inReR[i] = r * win[i]
        inImL[i] = 0
        inImR[i] = 0
      }
      fft5120(inReL, inImL, false)
      fft5120(inReR, inImR, false)
      // 张量布局 [1, 4, 2048, 256]，通道顺序 [L实, L虚, R实, R虚]，元素下标 c*F*T + f*T + t
      for (let k = 0; k < DIM_F; k++) {
        const at = k * DIM_T + fi
        const mute = k < 3 ? 0 : 1 // 前 3 个 bin 置零，抑制低频噪声（UVR 同样处理）
        tensor[at] = inReL[k] * mute
        tensor[offsetImL + at] = inImL[k] * mute
        tensor[offsetR + at] = inReR[k] * mute
        tensor[offsetImR + at] = inImR[k] * mute
      }
    }

    const feeds = { input: new ort.Tensor('float32', tensor, [1, 4, DIM_F, DIM_T]) }
    const result = await session.run(feeds)
    const out = result.output.data

    // 逆变换：把预测的人声复数谱还原成时域，按窗平方和做全局 OLA 归一
    for (let fi = 0; fi < DIM_T; fi++) {
      const frameIndex = f0 + fi
      if (frameIndex >= totalFrames) break
      const base = frameIndex * HOP

      for (let k = 0; k < DIM_F; k++) {
        const at = k * DIM_T + fi
        inReL[k] = out[at]
        inImL[k] = out[offsetImL + at]
      }
      // 模型只给出 0..2047 共 2048 个 bin（Nyquist 为 0），实信号需要共轭对称，
      // 把负频按镜像补齐，否则逆变换会把幅度减半。
      inReL[DIM_F] = 0
      inImL[DIM_F] = 0
      for (let k = 1; k < DIM_F; k++) {
        inReL[N_FFT - k] = inReL[k]
        inImL[N_FFT - k] = -inImL[k]
      }
      fft5120(inReL, inImL, true)

      for (let k = 0; k < DIM_F; k++) {
        const at = k * DIM_T + fi
        inReR[k] = out[offsetR + at]
        inImR[k] = out[offsetImR + at]
      }
      inReR[DIM_F] = 0
      inImR[DIM_F] = 0
      for (let k = 1; k < DIM_F; k++) {
        inReR[N_FFT - k] = inReR[k]
        inImR[N_FFT - k] = -inImR[k]
      }
      fft5120(inReR, inImR, true)

      for (let i = 0; i < N_FFT; i++) {
        const idx = base + i
        if (idx >= accL.length) break
        accL[idx] += inReL[i] * win[i]
        accR[idx] += inReR[i] * win[i]
        wsumAll[idx] += win[i] * win[i]
      }
    }

    if (onProgress) onProgress(Math.min(1, (f0 + frames) / totalFrames))
  }

  const predL = new Float32Array(n)
  const predR = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const k = PAD + i
    const d = wsumAll[k] > 1e-8 ? wsumAll[k] : 1
    predL[i] = accL[k] / d
    predR[i] = accR[k] / d
  }

  // 推理用的是归一化后的信号，这里乘回原始峰值
  const scale = peak > 0 ? 1 / norm : 1
  if (scale !== 1) {
    for (let i = 0; i < n; i++) {
      predL[i] *= scale
      predR[i] *= scale
    }
  }

  // 模型的输出可能是「人声」也可能是「伴奏」：Inst_* 系列输出伴奏，人声由混音相减得到
  const vocalL = new Float32Array(n)
  const vocalR = new Float32Array(n)
  const accompanimentL = new Float32Array(n)
  const accompanimentR = new Float32Array(n)
  const instrumentalModel = outputKind === 'instrumental'
  let maxPeak = 0
  for (let i = 0; i < n; i++) {
    if (instrumentalModel) {
      accompanimentL[i] = predL[i]
      accompanimentR[i] = predR[i]
      vocalL[i] = left[i] - predL[i]
      vocalR[i] = right[i] - predR[i]
    } else {
      vocalL[i] = predL[i]
      vocalR[i] = predR[i]
      accompanimentL[i] = left[i] - predL[i]
      accompanimentR[i] = right[i] - predR[i]
    }
    const m = Math.max(
      Math.abs(vocalL[i]),
      Math.abs(vocalR[i]),
      Math.abs(accompanimentL[i]),
      Math.abs(accompanimentR[i])
    )
    if (m > maxPeak) maxPeak = m
  }

  // 两条轨统一增益，避免伴奏相减后过冲削波，同时保证人声 + 伴奏仍等于原混音
  const gain = maxPeak > 0.99 ? 0.98 / maxPeak : 1
  if (gain !== 1) {
    for (let i = 0; i < n; i++) {
      vocalL[i] *= gain
      vocalR[i] *= gain
      accompanimentL[i] *= gain
      accompanimentR[i] *= gain
    }
  }

  return {
    vocals: { left: vocalL, right: vocalR },
    accompaniment: { left: accompanimentL, right: accompanimentR },
    duration: n / STEM_SAMPLE_RATE
  }
}

/* ---------------- 导出 WAV ---------------- */

export function encodeWav(left, right, sampleRate = STEM_SAMPLE_RATE) {
  const frames = left.length
  const buffer = new ArrayBuffer(44 + frames * 4)
  const view = new DataView(buffer)
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + frames * 4, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, frames * 4, true)
  let offset = 44
  for (let i = 0; i < frames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]))
    const r = Math.max(-1, Math.min(1, right[i]))
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true)
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true)
    offset += 4
  }
  return buffer
}
