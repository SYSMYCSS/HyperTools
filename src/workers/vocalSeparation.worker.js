/**
 * 人声分离 Worker：
 *  - ONNX Runtime（优先 WebGPU，失败退回 WASM）与 STFT/iSTFT 全在这里跑，主线程只管 UI；
 *  - 接收 44.1kHz 立体声 PCM，返回两条 WAV（ArrayBuffer，可直接转 Blob 下载）。
 */
import * as ort from 'onnxruntime-web/webgpu'
import asyncifyLoaderUrl from '../ort/ort-wasm-simd-threaded.asyncify.mjs?url'
import { ortWasmUrl } from '../lib/ortWasm.js'
import { runSeparation, encodeWav } from '../lib/vocalCore'
import { fetchModelBuffer } from '../lib/modelCache.js'

let session = null
let sessionModelUrl = ''
let backend = 'wasm'
let gpuName = ''
let stopFlag = false
let ortReady = false
let ortInit = null

/**
 * 显式把 WebGPU 设备交给 ORT。
 *
 * 只在 createSession 里 requestAdapter 看名字是不够的：ORT 内部还会自己再取一次
 * adapter，部分双显卡笔记本会取到核显或默认适配器，表现就是 GPU 占用上不去。
 * 这里先按 high-performance 取适配器并创建 device，再通过 WebGPU EP 的 device
 * 选项复用同一个设备，确保推理确实跑在选中的显卡上。
 */
async function createGpuDevice() {
  if (!navigator.gpu) throw new Error('当前浏览器没有 WebGPU')
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) throw new Error('没有可用的 WebGPU 适配器')
  const info = adapter.info
  gpuName = info?.description || info?.device || info?.vendor || 'WebGPU'
  const device = await adapter.requestDevice()
  return device
}

function ensureOrt() {
  if (ortInit) return ortInit
  ortInit = (async () => {
    // wasm 有 27MB，托管平台传不上去，统一走镜像下载后的 blob: URL
    const wasmUrl = await ortWasmUrl('app')
    ort.env.wasm.wasmPaths = { mjs: asyncifyLoaderUrl, wasm: wasmUrl }
    // 只有站点发了 COOP/COEP 才能用多线程 wasm；否则 1 线程（真正加速走 WebGPU）
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1
    ort.env.wasm.simd = true
    ort.env.logLevel = 'error'
    if (ort.env.webgpu) ort.env.webgpu.powerPreference = 'high-performance'
    ortReady = true
  })()
  return ortInit
}

async function readModelBuffer(url) {
  let buffer
  try {
    const result = await fetchModelBuffer(url, { expectedBytes: 59074342 })
    buffer = result.buffer
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error('人声分离模型下载失败：请检查网络能否访问 modelscope.cn')
    }
    throw error
  }
  const head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength))
  if (head.length === 2 && head[0] === 0x1f && head[1] === 0x8b) {
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
    return await new Response(stream).arrayBuffer()
  }
  return buffer
}

async function createSession(modelBuffer, gpuEnabled) {
  const options = { graphOptimizationLevel: 'all' }
  if (gpuEnabled) {
    let device = null
    try {
      device = await createGpuDevice()
      const s = await ort.InferenceSession.create(modelBuffer, {
        ...options,
        executionProviders: [
          {
            name: 'webgpu',
            options: {
              device,
              // 默认 basic 校验会额外占用 CPU；网页端关掉校验不会增加崩溃风险。
              validationMode: 'disabled',
              preferredLayout: 'NCHW'
            }
          }
        ]
      })
      return { session: s, backend: 'webgpu' }
    } catch (err) {
      try { device?.destroy?.() } catch {}
      gpuName = ''
      post({ type: 'backend-warn', message: `WebGPU 初始化失败，退回 WASM：${err?.message || err}` })
    }
  }
  const s = await ort.InferenceSession.create(modelBuffer, {
    ...options,
    executionProviders: ['wasm']
  })
  return { session: s, backend: 'wasm' }
}

let modelPromise = null

async function ensureModel(modelUrl) {
  if (session && sessionModelUrl === modelUrl) {
    post({ type: 'model', state: 'ready', backend, gpuName })
    return
  }
  // 并发的 load / separate 共用同一次模型创建，避免重复下载和建 session
  if (!modelPromise) {
    modelPromise = (async () => {
      if (session) {
        try { await session.release?.() } catch {}
        session = null
      }
      await ensureOrt()
      post({ type: 'model', state: 'loading', backend: '', gpuName: '' })
      const buffer = await readModelBuffer(modelUrl)
      const gpuEnabled = !!navigator.gpu
      const created = await createSession(buffer, gpuEnabled)
      session = created.session
      backend = created.backend
      sessionModelUrl = modelUrl
      post({ type: 'model', state: 'ready', backend, gpuName })
    })().finally(() => {
      modelPromise = null
    })
  }
  await modelPromise
}

function post(message, transfer) {
  self.postMessage(message, transfer)
}

self.onmessage = async (event) => {
  const data = event.data || {}
  if (data.type === 'cancel') {
    stopFlag = true
    return
  }

  if (data.type === 'load') {
    try {
      await ensureModel(data.modelUrl)
    } catch (err) {
      post({ type: 'model', state: 'error', backend: '', message: err?.message || String(err) })
    }
    return
  }

  if (data.type !== 'separate') return

  stopFlag = false
  const { id, left, right, modelUrl, overlap = 128, outputKind = 'vocals' } = data
  try {
    await ensureModel(modelUrl)
    const startedAt = Date.now()
    let result
    try {
      result = await runSeparation(session, { left, right }, {
        ortModule: ort,
        overlap,
        outputKind,
        onProgress: (p) => post({ type: 'progress', id, progress: p, backend }),
        shouldStop: () => stopFlag
      })
    } catch (err) {
      // WebGPU 跑到某个算子不支持时，重建 WASM session 再整段重跑一次
      if (backend === 'webgpu' && err?.name !== 'AbortError') {
        post({ type: 'backend-warn', message: `WebGPU 推理中断，改用 WASM 重跑：${err?.message || err}` })
        const buffer = await readModelBuffer(modelUrl)
        const created = await createSession(buffer, false)
        session = created.session
        backend = created.backend
        gpuName = ''
        post({ type: 'model', state: 'ready', backend, gpuName })
        result = await runSeparation(session, { left, right }, {
          ortModule: ort,
          overlap,
          outputKind,
          onProgress: (p) => post({ type: 'progress', id, progress: p, backend }),
          shouldStop: () => stopFlag
        })
      } else {
        throw err
      }
    }

    post({ type: 'stage', id, stage: '编码 WAV' })
    const vocalWav = encodeWav(result.vocals.left, result.vocals.right)
    const accompWav = encodeWav(result.accompaniment.left, result.accompaniment.right)

    post(
      {
        type: 'done',
        id,
        vocalWav,
        accompWav,
        duration: result.duration,
        backend,
        gpuName,
        elapsed: (Date.now() - startedAt) / 1000
      },
      [vocalWav, accompWav]
    )
  } catch (err) {
    post({
      type: 'error',
      id,
      name: err?.name || 'Error',
      message: err?.message || String(err)
    })
  }
}

