/**
 * 频谱图 Worker：把整段音频的 STFT 放到独立线程算，主线程只等结果。
 */
import { computeSpectrogram } from '../lib/spectrogramCore'

self.onmessage = (event) => {
  const { left, right, sampleRate } = event.data || {}
  if (!left) return
  try {
    const result = computeSpectrogram(left, right, sampleRate, (p) => {
      self.postMessage({ type: 'progress', progress: p })
    })
    self.postMessage({ type: 'done', ...result }, [result.rgba.buffer])
  } catch (err) {
    self.postMessage({ type: 'error', message: err?.message || String(err) })
  }
}
