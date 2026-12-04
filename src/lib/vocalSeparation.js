/**
 * 人声分离主线程封装：解码、重采样、与 Worker 通信。
 * 推理与 STFT/iSTFT 全部在 Worker 里，界面不会因为同步计算被卡住。
 */

import { sameOriginWorkerUrl } from './workerUrl.js'
import vocalSeparationWorkerUrl from '../workers/vocalSeparation.worker.js?worker&url'

export const STEM_SAMPLE_RATE = 44100

/** 把任意 AudioBuffer 转成 44.1kHz 立体声 Float32 */
export async function toStemInput(audioBuffer) {
  if (audioBuffer.sampleRate === STEM_SAMPLE_RATE) {
    const l = audioBuffer.getChannelData(0)
    const r = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : l
    return { left: new Float32Array(l), right: new Float32Array(r), length: l.length }
  }
  const frames = Math.ceil((audioBuffer.duration * STEM_SAMPLE_RATE) | 0)
  const offline = new OfflineAudioContext(2, Math.max(1, frames), STEM_SAMPLE_RATE)
  const src = offline.createBufferSource()
  src.buffer = audioBuffer
  src.connect(offline.destination)
  src.start()
  const rendered = await offline.startRendering()
  const l = rendered.getChannelData(0)
  const r = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : l
  return { left: new Float32Array(l), right: new Float32Array(r), length: l.length }
}

export class StemSeparator {
  constructor({ onModel, onBackendWarn } = {}) {
    this.onModel = onModel || (() => {})
    this.onBackendWarn = onBackendWarn || (() => {})
    this.seq = 0
    this.pending = new Map()
    this.readyUrl = ''
    this.worker = new Worker(sameOriginWorkerUrl(vocalSeparationWorkerUrl), {
      type: 'module'
    })
    this.worker.onmessage = (event) => this.handle(event.data || {})
    this.worker.onerror = (event) => {
      const error = new Error(event?.message || '分离线程启动失败')
      for (const [, entry] of this.pending) entry.reject(error)
      this.pending.clear()
    }
  }

  handle(msg) {
    if (msg.type === 'model') {
      if (msg.state === 'ready') this.readyUrl = this.currentUrl || this.readyUrl
      this.onModel(msg)
      return
    }
    if (msg.type === 'backend-warn') {
      this.onBackendWarn(msg.message)
      return
    }
    if (msg.type === 'progress' || msg.type === 'stage') {
      const entry = this.pending.get(msg.id)
      if (!entry) return
      if (msg.type === 'progress') entry.onProgress?.(msg.progress, msg.backend)
      else entry.onStage?.(msg.stage)
      return
    }
    const entry = this.pending.get(msg.id)
    if (!entry) return
    this.pending.delete(msg.id)
    if (msg.type === 'done') entry.resolve(msg)
    else if (msg.type === 'error') {
      const err = new Error(msg.message)
      err.name = msg.name || 'Error'
      entry.reject(err)
    }
  }

  ensureModel(modelUrl) {
    this.currentUrl = modelUrl
    if (this.readyUrl === modelUrl) return Promise.resolve()
    this.worker.postMessage({ type: 'load', modelUrl })
    return Promise.resolve()
  }

  /** @returns {Promise<{vocalWav:ArrayBuffer, accompWav:ArrayBuffer, duration:number, backend:string, elapsed:number}>} */
  separate({ left, right }, { modelUrl, onProgress, onStage, overlap = 128, outputKind = 'vocals' } = {}) {
    const id = ++this.seq
    const promise = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress, onStage })
    })
    // 转移的是底层 ArrayBuffer：TypedArray 本身不能放进 transfer list
    this.worker.postMessage({ type: 'separate', id, left, right, modelUrl, overlap, outputKind }, [
      left.buffer,
      right.buffer
    ])
    return promise
  }

  cancel() {
    this.worker.postMessage({ type: 'cancel' })
  }

  terminate() {
    this.worker.terminate()
    this.pending.clear()
  }
}
