/**
 * ffmpeg.wasm 引擎：单实例 + 顺序执行。
 * 核心文件放在 public/ffmpeg（同源加载，不走 CDN）。
 * 用 toBlobURL 传入，避免 Vite 把核心 URL 当成 ES module 处理。
 */
import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'

const CORE_BASE = '/ffmpeg'

let engine = null
let loading = null
const listeners = new Set()

function emit(channel, payload) {
  for (const fn of listeners) fn(channel, payload)
}

export function subscribeEngine(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

async function bootstrap() {
  engine = new FFmpeg()
  engine.on('progress', (p) => emit('progress', p))
  engine.on('log', (l) => emit('log', l))

  const [coreURL, wasmURL] = await Promise.all([
    toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, 'text/javascript'),
    toBlobURL(`${CORE_BASE}/ffmpeg-core.wasm`, 'application/wasm')
  ])
  await engine.load({ coreURL, wasmURL })
  return engine
}

export function ensureEngine() {
  if (!loading) {
    loading = bootstrap().catch((err) => {
      // 加载失败时允许下次重试
      loading = null
      engine = null
      throw err
    })
  }
  return loading
}

export function getEngine() {
  return engine && engine.loaded ? engine : null
}

export function isEngineReady() {
  return Boolean(engine && engine.loaded)
}

/** 终止当前任务并释放引擎（取消转换 / 页面销毁时调用） */
export function killEngine() {
  if (engine) {
    try {
      engine.terminate()
    } catch {
      /* noop */
    }
  }
  engine = null
  loading = null
}
