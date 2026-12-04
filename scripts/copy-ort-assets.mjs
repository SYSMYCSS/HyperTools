/**
 * onnxruntime-web 的运行时会用 `new URL('ort-wasm-simd-threaded.asyncify.mjs', import.meta.url)`
 * 找加载器，所以这里只把 **加载器 mjs** 放进来，通过 `?url` 导入后写进
 * ort.env.wasm.wasmPaths.mjs。
 *
 * 对应的 .wasm 有 26~27MB，托管平台不允许单文件超过 5MB（自动部署会跳过），
 * 因此 wasm 统一由 src/lib/ortWasm.js 从 npmmirror 下载并缓存，再用 blob: URL
 * 交给 ORT，不再随站点发布。
 *
 * Transformers.js 4.x 依赖自己锁定的 onnxruntime-web（1.31 dev），ABI 和项目里的
 * 1.24 不同，必须单独放一份加载器到 public/ort-tx，Whisper Worker 通过页面根路径取。
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function copyOne(src, dst, tag) {
  if (!existsSync(src)) {
    console.error(`[${tag}] 缺少源文件：${src}`)
    process.exit(1)
  }
  mkdirSync(dirname(dst), { recursive: true })
  if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) {
    copyFileSync(src, dst)
    console.log(`[${tag}] ${dst}`)
  }
}

// 项目自己的 ORT（SenseVoice / 人声分离）
const appLoader = 'ort-wasm-simd-threaded.asyncify.mjs'
copyOne(
  join(root, 'node_modules', 'onnxruntime-web', 'dist', appLoader),
  join(root, 'src', 'ort', appLoader),
  'ort'
)
copyOne(
  join(root, 'node_modules', 'onnxruntime-web', 'dist', appLoader),
  join(root, 'dist', 'assets', appLoader),
  'ort'
)

// Whisper 用的 ORT（transformers.js 锁定版本）
copyOne(
  join(
    root,
    'node_modules',
    '@huggingface',
    'transformers',
    'node_modules',
    'onnxruntime-web',
    'dist',
    appLoader
  ),
  join(root, 'public', 'ort-tx', appLoader),
  'ort-tx'
)
