/**
 * 只把 @ffmpeg/core 的入口 JS 放进 public/ffmpeg。
 * wasm 不再随站点发布：运行时由 src/lib/ffmpegCache.js 直接从 npmmirror 的
 * @ffmpeg/core 包下载并写入浏览器缓存，避免仓库/托管产物里出现 32MB 大文件。
 */
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm')
const dstDir = join(root, 'public', 'ffmpeg')

mkdirSync(dstDir, { recursive: true })

// 1) 入口 JS 直接复制
const jsSrc = join(srcDir, 'ffmpeg-core.js')
const jsDst = join(dstDir, 'ffmpeg-core.js')
if (!existsSync(jsSrc)) {
  console.error(`[ffmpeg-core] 缺少源文件：${jsSrc}`)
  process.exit(1)
}
if (!existsSync(jsDst) || statSync(jsDst).size !== statSync(jsSrc).size) {
  copyFileSync(jsSrc, jsDst)
  console.log('[ffmpeg-core] 已复制 ffmpeg-core.js')
}

// 2) 清掉历史的 wasm / wasm.gz，避免它们被 Vite 复制进 dist
for (const name of ['ffmpeg-core.wasm', 'ffmpeg-core.wasm.gz']) {
  const stale = join(dstDir, name)
  if (existsSync(stale)) {
    rmSync(stale, { force: true })
    console.log(`[ffmpeg-core] 已移除旧的 ${name}`)
  }
}
