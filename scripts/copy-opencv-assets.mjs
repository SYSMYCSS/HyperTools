/**
 * OpenCV.js 只在第一次去水印时按需加载，放到 public/opencv，
 * 由页面通过 <script> 引入，避免被打进主包。
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', '@techstark', 'opencv-js', 'dist', 'opencv.js')
const dir = join(root, 'public', 'opencv')
const dst = join(dir, 'opencv.js')

if (!existsSync(src)) {
  console.error(`[opencv] 缺少源文件：${src}`)
  process.exit(1)
}
mkdirSync(dir, { recursive: true })
if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) {
  copyFileSync(src, dst)
  console.log(`[opencv] ${dst}`)
}
