/**
 * ONNX Runtime 的 WebAssembly 运行时外链加载。
 *
 * 为什么不能随站点发布：
 *  - 热铁盒的自动部署会跳过大于 5MB 的单文件（"Skipped: - too large"），
 *    ort-wasm-simd-threaded.asyncify.wasm 有 26~27MB，上线后必定 404；
 *    浏览器拿到空 buffer 就会报
 *    "WebAssembly.instantiate(): BufferSource argument is empty"。
 *
 * 所以 wasm 改为从 npmmirror 拉取一次，写进 Cache Storage，再把 blob: URL
 * 交给 ORT（wasmPaths.wasm）。加载器 .mjs 只有几十 KB，仍然走站点同源。
 *
 * 两套运行时对应两个版本，ABI 不同，不能混用：
 *  - app：项目自己的 onnxruntime-web（SenseVoice / 人声分离）
 *  - tx ：transformers.js 锁定的 onnxruntime-web（Whisper）
 */
import { ensureModelBlobUrl } from './modelCache.js'

export const ORT_WASM_CACHE = 'hypertools-ort-wasm-v1'

const MIRROR_BASE = 'https://registry.npmmirror.com/onnxruntime-web'
const WASM_FILE = 'ort-wasm-simd-threaded.asyncify.wasm'

export const ORT_WASM_RUNTIMES = {
  app: { version: '1.24.1', bytes: 27084114 },
  tx: { version: '1.31.0-dev.20260914-8d85527a0', bytes: 26861777 }
}

const pending = new Map()

export function ortWasmSource(kind) {
  const runtime = ORT_WASM_RUNTIMES[kind]
  if (!runtime) throw new Error(`未知的 ORT 运行时：${kind}`)
  return `${MIRROR_BASE}/${runtime.version}/files/dist/${WASM_FILE}`
}

/**
 * 取 ORT wasm 的 blob: URL（命中 Cache Storage 时不再走网络）。
 * @param {'app'|'tx'} kind
 * @param {(info:{progress:number,loaded:number,total:number,fromCache:boolean})=>void} [onProgress]
 */
export function ortWasmUrl(kind, onProgress) {
  const cached = pending.get(kind)
  if (cached) return cached
  const runtime = ORT_WASM_RUNTIMES[kind]
  if (!runtime) return Promise.reject(new Error(`未知的 ORT 运行时：${kind}`))
  const task = ensureModelBlobUrl(ortWasmSource(kind), {
    expectedBytes: runtime.bytes,
    cacheName: ORT_WASM_CACHE,
    onProgress
  })
    .then((result) => {
      if (result.size && result.size !== runtime.bytes) {
        console.warn(`[ort-wasm] ${kind} 体积与预期不符：${result.size}/${runtime.bytes}`)
      }
      return result.url
    })
    .catch((error) => {
      pending.delete(kind)
      throw error
    })
  pending.set(kind, task)
  return task
}
