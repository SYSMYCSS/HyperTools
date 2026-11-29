/**
 * 把 @ffmpeg/core 的 ESM 产物复制到 public/ffmpeg，
 * 让浏览器以同源 URL 加载，不依赖任何 CDN。
 * ffmpeg.wasm 0.12 内部用的是 module worker，会 import() 核心，所以必须用 ESM 版本。
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm')
const dstDir = join(root, 'public', 'ffmpeg')

mkdirSync(dstDir, { recursive: true })

for (const name of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  const src = join(srcDir, name)
  const dst = join(dstDir, name)
  if (!existsSync(src)) {
    console.error(`[ffmpeg-core] 缺少源文件：${src}`)
    process.exit(1)
  }
  if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) {
    copyFileSync(src, dst)
    console.log(`[ffmpeg-core] 已复制 ${name}`)
  }
}
