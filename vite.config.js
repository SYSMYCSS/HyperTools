import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
// ffmpeg 核心版本来自 package.json：升级核心后浏览器缓存键自动变化，不会用到旧 wasm
const ffmpegCoreVersion = String(pkg.devDependencies?.['@ffmpeg/core'] || pkg.dependencies?.['@ffmpeg/core'] || '0').replace(/[^\d.]/g, '')

export default defineConfig({
  // 用相对路径基准，解压后放到任意静态目录（含子目录）都能直接托管
  base: './',
  plugins: [vue()],
  define: {
    __FFMPEG_CORE_VERSION__: JSON.stringify(ffmpegCoreVersion)
  },
  // ffmpeg.wasm 内部通过 Worker 加载核心，不能被依赖预构建改写
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', 'onnxruntime-web']
  },
  worker: {
    // parakeet.js 会动态拆分 ONNX Runtime 运行时，Worker 必须是 ES module 输出
    format: 'es'
  },
  server: {
    port: 5173,
    open: false,
    // 编辑器/工具写文件时会先建临时目录，别让 watcher 去盯这些临时文件
    watch: { ignored: ['**/*.tmpdir/**', '**/.tmp/**'] }
  },
  preview: {
    port: 4173,
    headers: {
      // 构建产物里的 Worker 是静态文件，加 CORP 后可以安全开启 COOP/COEP，
      // 从而让 onnxruntime wasm 用上 SharedArrayBuffer 多线程。
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'same-origin'
    }
  }
})
