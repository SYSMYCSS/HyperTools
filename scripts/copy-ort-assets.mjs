/**
 * onnxruntime-web 运行时会用 `new URL('ort-wasm-simd-threaded.mjs', import.meta.url)`
 * 找加载器与 wasm，所以：
 *  - dev：文件放在 src/ort，靠 `?url` 导入后写进 ort.env.wasm.wasmPaths
 *  - build：还要把同名文件放到 dist/assets 下（和主 js 同目录），保证相对解析命中
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'node_modules', 'onnxruntime-web', 'dist')
const names = [
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs',
  // WebGPU（jsep）运行时也要一套自己的加载器
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.jsep.mjs',
  // ORT 1.23 起部分后端会先尝试 asyncify 版本
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs'
]
const targets = [join(root, 'src', 'ort')]

if (process.argv.includes('--dist')) targets.push(join(root, 'dist', 'assets'))

for (const dir of targets) {
  mkdirSync(dir, { recursive: true })
  for (const name of names) {
    const src = join(srcDir, name)
    const dst = join(dir, name)
    if (!existsSync(src)) {
      console.error(`[ort] 缺少源文件：${src}`)
      process.exit(1)
    }
    if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) {
      copyFileSync(src, dst)
      console.log(`[ort] ${dst}`)
    }
  }
}

/**
 * Transformers.js 4.x 依赖的是自己锁定的 onnxruntime-web 版本（1.31 dev）。
 * 它和项目里给本地 Whisper / 人声分离用的 1.23 运行时 ABI 不同，必须单独放一份，
 * 否则浏览器里加载本地 Whisper 时会因为 wasm 版本不匹配直接报错。
 * 放到 public/ort-tx，Worker 通过页面根路径取，避免 Vite 给加载器改名后
 * 内部相对引用 .wasm 失效。
 */
const txSrcDir = join(root, 'node_modules', '@huggingface', 'transformers', 'node_modules', 'onnxruntime-web', 'dist')
const txNames = [
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs'
]
const txTargets = [join(root, 'public', 'ort-tx')]

for (const dir of txTargets) {
  mkdirSync(dir, { recursive: true })
  for (const name of txNames) {
    const src = join(txSrcDir, name)
    const dst = join(dir, name)
    if (!existsSync(src)) {
      console.error(`[ort-tx] 缺少源文件：${src}`)
      process.exit(1)
    }
    if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) {
      copyFileSync(src, dst)
      console.log(`[ort-tx] ${dst}`)
    }
  }
}

/**
 * parakeet.js 依赖 onnxruntime-web 1.24.1（和 Whisper 的 1.31 不是同一套 ABI），
 * 它需要 WebGPU 的 jsep 运行时和 WebAssembly 回退运行时，单独放一份到 public/ort-parakeet。
 */
const parakeetSrcDir = join(root, 'node_modules', 'onnxruntime-web', 'dist')
const parakeetNames = [
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs'
]
const parakeetTarget = join(root, 'public', 'ort-parakeet')

mkdirSync(parakeetTarget, { recursive: true })
for (const name of parakeetNames) {
  const src = join(parakeetSrcDir, name)
  const dst = join(parakeetTarget, name)
  if (!existsSync(src)) {
    console.error(`[ort-parakeet] 缺少源文件：${src}`)
    process.exit(1)
  }
  if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) {
    copyFileSync(src, dst)
    console.log(`[ort-parakeet] ${dst}`)
  }
}
