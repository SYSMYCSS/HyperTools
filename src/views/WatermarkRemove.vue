<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="watermark" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>水印去除</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">涂抹图片上的文字或 Logo 水印，用本地内容填充把标记区域补掉。图片不会上传。</p>
      </div>
      <div class="engine" :class="{ ok: !processing, busy: processing }">
        <span class="dot" />
        {{ processing ? '处理中' : processedDataUrl ? '处理完成' : '本地就绪' }}
      </div>
    </header>

    <div class="page-body">
      <div class="wm-page">
        <div class="wm-layout">
          <section class="cv-panel wm-source-panel">
            <div class="cv-head">
              <h3>图片与标记</h3>
              <span class="cv-hint">{{ fileName || '未选择图片' }}</span>
            </div>

            <label
              v-if="!hasImage"
              class="cv-drop wm-drop"
              :class="{ over: dragOver }"
              @dragover.prevent="dragOver = true"
              @dragleave.prevent="dragOver = false"
              @drop.prevent="onDrop"
            >
              <input
                ref="fileInput"
                class="cv-file-input"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp"
                @change="onPick"
              />
              <span class="wm-drop-icon">
                <ToolIcon name="watermark" />
              </span>
              <span class="wm-drop-title">拖入图片，或点击选择</span>
              <span class="wm-drop-sub">支持 PNG / JPG / WebP / BMP，建议水印区域清晰、背景不过于复杂</span>
            </label>

            <div v-else class="wm-editor">
              <div class="wm-stage">
                <canvas
                  ref="viewCanvas"
                  class="wm-canvas"
                  @pointerdown.prevent="startStroke"
                  @pointermove.prevent="moveStroke"
                  @pointerup="endStroke"
                  @pointercancel="endStroke"
                />
              </div>

              <div class="wm-meta">
                <span>{{ imageSize }}</span>
                <span v-if="hasMask" class="wm-marked">已标记水印区域</span>
                <button class="cv-mini" type="button" :disabled="processing" @click="clearImage">换一张</button>
              </div>

              <div class="wm-tools">
                <div class="wm-seg" role="group" aria-label="标记工具">
                  <button
                    type="button"
                    class="wm-seg-btn"
                    :class="{ active: brushMode === 'paint' }"
                    :disabled="processing"
                    @click="brushMode = 'paint'"
                  >画笔</button>
                  <button
                    type="button"
                    class="wm-seg-btn"
                    :class="{ active: brushMode === 'erase' }"
                    :disabled="processing"
                    @click="brushMode = 'erase'"
                  >橡皮</button>
                </div>

                <label class="wm-brush">
                  <span>笔刷</span>
                  <input v-model.number="brushSize" type="range" min="6" max="80" step="1" :disabled="processing" />
                  <b>{{ brushSize }} px</b>
                </label>

                <button class="cv-mini" type="button" :disabled="processing || !hasMask" @click="clearMask">清除标记</button>
              </div>

              <p class="wm-hint">只涂水印本身，边缘多涂 2–3 px；人物脸部、细文字等复杂区域可能留下轻微修补痕迹。</p>
            </div>

            <div class="wm-actions">
              <button
                class="cv-btn primary"
                type="button"
                :disabled="processing || !hasImage || !hasMask"
                @click="removeWatermark"
              >
                {{ processing ? '正在处理…' : processedDataUrl ? '重新去除' : '去除水印' }}
              </button>
              <button v-if="processing" class="cv-btn" type="button" @click="cancel">取消</button>
            </div>

            <div v-if="processing" class="wm-progress">
              <div class="wm-progress-track"><i :style="{ width: Math.max(4, progress * 100) + '%' }" /></div>
              <span>{{ stageText }} · {{ Math.round(progress * 100) }}%</span>
            </div>

            <p v-if="error" class="wm-error">{{ error }}</p>
            <p class="wm-note">长边超过 2600 px 的图片会先缩放再处理，避免浏览器卡顿。</p>
          </section>

          <section class="cv-panel wm-result-panel">
            <div class="cv-head">
              <h3>去除结果</h3>
              <span v-if="processedDataUrl" class="chip ok">已完成</span>
              <span v-else class="cv-hint">下载 PNG</span>
            </div>

            <div v-if="processedDataUrl" class="wm-result">
              <div class="wm-result-stage">
                <img :src="processedDataUrl" alt="去除水印后的图片" />
              </div>
              <div class="wm-result-actions">
                <button class="cv-mini solid" type="button" @click="downloadResult">下载 PNG</button>
                <button class="cv-mini" type="button" @click="continueEdit">继续修改</button>
              </div>
              <p class="wm-result-meta">结果仅保存在当前页面，刷新后清空。</p>
            </div>

            <div v-else class="wm-empty">
              <ToolIcon name="watermark" />
              <p>上传图片，涂抹水印区域后点击“去除水印”。</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import ToolIcon from '../components/ToolIcon.vue'
import { ensureModelBlobUrl } from '../lib/modelCache.js'

const fileInput = ref(null)
const viewCanvas = ref(null)
const hasImage = ref(false)
const fileName = ref('')
const imageSize = ref('')
const brushSize = ref(28)
const brushMode = ref('paint')
const hasMask = ref(false)
const dragOver = ref(false)
const processing = ref(false)
const progress = ref(0)
const stageText = ref('准备中')
const error = ref('')
const processedDataUrl = ref('')

let objectUrl = ''
let sourceCanvas = null
let maskCanvas = null
let tintCanvas = null
let lastPoint = null
let drawing = false
let rafId = 0
let runToken = 0
let cvLoading = null

const canProcess = computed(() => hasImage.value && hasMask.value && !processing.value)

function assetUrl(path) {
  return new URL(`${import.meta.env.BASE_URL}${path}`, window.location.href).href
}

function onPick(event) {
  const picked = event.target.files?.[0]
  event.target.value = ''
  if (picked) setFile(picked)
}

function onDrop(event) {
  dragOver.value = false
  const dropped = event.dataTransfer?.files?.[0]
  if (dropped) setFile(dropped)
}

async function setFile(file) {
  if (processing.value) return
  if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp)$/i.test(file.name)) {
    error.value = '请选择 PNG、JPG、WebP 或 BMP 图片。'
    return
  }
  if (file.size > 30 * 1024 * 1024) {
    error.value = '图片建议小于 30 MB。'
    return
  }
  clearObjectUrl()
  objectUrl = URL.createObjectURL(file)
  try {
    const image = await loadImage(objectUrl)
    const maxSide = 2600
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth || 1, image.naturalHeight || 1))
    const width = Math.max(1, Math.round((image.naturalWidth || 1) * scale))
    const height = Math.max(1, Math.round((image.naturalHeight || 1) * scale))

    sourceCanvas = document.createElement('canvas')
    sourceCanvas.width = width
    sourceCanvas.height = height
    sourceCanvas.getContext('2d').drawImage(image, 0, 0, width, height)

    maskCanvas = document.createElement('canvas')
    maskCanvas.width = width
    maskCanvas.height = height
    tintCanvas = document.createElement('canvas')
    tintCanvas.width = width
    tintCanvas.height = height

    hasImage.value = true
    fileName.value = file.name
    imageSize.value = `${width} × ${height} · ${file.size > 1024 * 1024 ? (file.size / 1024 / 1024).toFixed(1) : Math.round(file.size / 1024)} ${file.size > 1024 * 1024 ? 'MB' : 'KB'}`
    hasMask.value = false
    processedDataUrl.value = ''
    error.value = ''
    progress.value = 0
    await nextTick()
    syncCanvasSize()
    drawView()
  } catch (err) {
    error.value = err?.message || '图片读取失败。'
    clearImage()
  }
}

function syncCanvasSize() {
  const canvas = viewCanvas.value
  if (!canvas || !sourceCanvas) return
  canvas.width = sourceCanvas.width
  canvas.height = sourceCanvas.height
}

function drawView() {
  const canvas = viewCanvas.value
  if (!canvas || !sourceCanvas) return
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(sourceCanvas, 0, 0)
  if (!hasMask.value || !maskCanvas || !tintCanvas) return
  const tint = tintCanvas.getContext('2d')
  tint.clearRect(0, 0, tintCanvas.width, tintCanvas.height)
  tint.drawImage(maskCanvas, 0, 0)
  tint.globalCompositeOperation = 'source-in'
  tint.fillStyle = 'rgba(239, 68, 68, 0.55)'
  tint.fillRect(0, 0, tintCanvas.width, tintCanvas.height)
  tint.globalCompositeOperation = 'source-over'
  ctx.drawImage(tintCanvas, 0, 0)
}

function scheduleView() {
  if (rafId) return
  rafId = requestAnimationFrame(() => {
    rafId = 0
    drawView()
  })
}

function pointFromEvent(event) {
  const canvas = viewCanvas.value
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return null
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
    scale: canvas.width / rect.width
  }
}

function startStroke(event) {
  if (!hasImage.value || processing.value || !maskCanvas) return
  const point = pointFromEvent(event)
  if (!point) return
  drawing = true
  lastPoint = point
  processedDataUrl.value = ''
  error.value = ''
  event.currentTarget.setPointerCapture?.(event.pointerId)
  paintPoint(point)
}

function moveStroke(event) {
  if (!drawing || !hasImage.value || processing.value) return
  const point = pointFromEvent(event)
  if (!point) return
  paintLine(lastPoint, point)
  lastPoint = point
}

function endStroke() {
  if (!drawing) return
  drawing = false
  lastPoint = null
  scheduleView()
}

function paintPoint(point) {
  paintLine(point, point)
  lastPoint = point
}

function paintLine(from, to) {
  if (!from || !to || !maskCanvas) return
  const ctx = maskCanvas.getContext('2d')
  const width = Math.max(2, brushSize.value * to.scale)
  ctx.save()
  ctx.globalCompositeOperation = brushMode.value === 'erase' ? 'destination-out' : 'source-over'
  ctx.strokeStyle = '#ffffff'
  ctx.fillStyle = '#ffffff'
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(to.x, to.y)
  ctx.stroke()
  if (from.x === to.x && from.y === to.y) {
    ctx.beginPath()
    ctx.arc(to.x, to.y, width / 2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  hasMask.value = true
  scheduleView()
}

function clearMask() {
  if (processing.value) return
  if (maskCanvas) maskCanvas.getContext('2d').clearRect(0, 0, maskCanvas.width, maskCanvas.height)
  hasMask.value = false
  processedDataUrl.value = ''
  error.value = ''
  drawView()
}

function clearImage() {
  if (processing.value) return
  clearObjectUrl()
  sourceCanvas = null
  maskCanvas = null
  tintCanvas = null
  hasImage.value = false
  fileName.value = ''
  imageSize.value = ''
  hasMask.value = false
  processedDataUrl.value = ''
  error.value = ''
  progress.value = 0
  if (fileInput.value) fileInput.value.value = ''
}

function clearObjectUrl() {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = ''
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片读取失败'))
    image.src = src
  })
}

/**
 * OpenCV.js 有 10.8MB，托管平台不允许单文件超过 5MB（会自动跳过上传），
 * 所以正式环境改为从 npmmirror 下载一次并写进 Cache Storage，
 * 再用 blob: URL 挂 <script>；开发环境仍用本地 public/opencv 副本。
 */
const OPENCV_MIRROR =
  'https://registry.npmmirror.com/@techstark/opencv-js/4.12.0-release.1/files/dist/opencv.js'
const OPENCV_BYTES = 10872779

async function opencvScriptUrl() {
  if (import.meta.env.DEV) return assetUrl('opencv/opencv.js')
  const { url } = await ensureModelBlobUrl(OPENCV_MIRROR, {
    expectedBytes: OPENCV_BYTES,
    cacheName: 'hypertools-opencv-v1'
  })
  return url
}

/**
 * OpenCV.js 体积较大，只在第一次去除水印时加载，避免影响其他工具打开速度。
 */
function loadOpenCV() {
  // window.cv 本身是 thenable，直接 await 会调用它的 then 并卡住，
  // 所以这里用普通对象包一层。
  if (window.cv?.Mat) return Promise.resolve({ cv: window.cv })
  if (cvLoading) return cvLoading
  cvLoading = opencvScriptUrl()
    .then(
      (src) =>
        new Promise((resolve, reject) => {
          let script = document.querySelector('script[data-opencv]')
          if (!script) {
            script = document.createElement('script')
            script.src = src
            script.async = true
            script.dataset.opencv = '1'
            script.onerror = () => reject(new Error('OpenCV 引擎加载失败'))
            document.head.appendChild(script)
          }
          const started = Date.now()
          const timer = window.setInterval(() => {
            if (window.cv?.Mat) {
              window.clearInterval(timer)
              resolve({ cv: window.cv })
            } else if (Date.now() - started > 30000) {
              window.clearInterval(timer)
              reject(new Error('OpenCV 引擎初始化超时'))
            }
          }, 100)
        })
    )
    .catch((err) => {
      cvLoading = null
      throw err
    })
  return cvLoading
}

async function removeWatermark() {
  if (processing.value || !canProcess.value) return
  const token = ++runToken
  processing.value = true
  progress.value = 0.03
  stageText.value = '加载图像处理引擎'
  error.value = ''

  try {
    const { cv } = await loadOpenCV()
    if (token !== runToken) return
    progress.value = 0.2
    stageText.value = '分析标记区域'
    await nextTick()
    await new Promise((resolve) => window.setTimeout(resolve, 80))
    if (token !== runToken) return

    const mats = []
    const keep = (mat) => {
      mats.push(mat)
      return mat
    }
    try {
      const srcRgba = keep(cv.imread(sourceCanvas))
      const src = keep(new cv.Mat())
      cv.cvtColor(srcRgba, src, cv.COLOR_RGBA2RGB)

      const maskRgba = keep(cv.imread(maskCanvas))
      const mask = keep(new cv.Mat())
      cv.cvtColor(maskRgba, mask, cv.COLOR_RGBA2GRAY)
      cv.threshold(mask, mask, 30, 255, cv.THRESH_BINARY)

      // 稍微扩一圈，覆盖刷子边缘和半透明水印
      const kernel = keep(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5)))
      cv.dilate(mask, mask, kernel, new cv.Point(-1, -1), 1)

      progress.value = 0.7
      stageText.value = '内容填充'
      await nextTick()
      if (token !== runToken) return

      const dst = keep(new cv.Mat())
      cv.inpaint(src, mask, dst, 7, cv.INPAINT_TELEA)
      const result = document.createElement('canvas')
      result.width = dst.cols
      result.height = dst.rows
      cv.imshow(result, dst)
      processedDataUrl.value = result.toDataURL('image/png')
      progress.value = 1
      stageText.value = '处理完成'
    } finally {
      for (const mat of mats) {
        try { mat.delete() } catch {}
      }
    }
  } catch (err) {
    if (token !== runToken) return
    error.value = typeof err === 'string' || typeof err === 'number'
      ? '内容填充失败，请缩小图片或减少标记区域后重试。'
      : (err?.message || '水印去除失败，请重试。')
    progress.value = 0
  } finally {
    if (token === runToken) processing.value = false
  }
}

function cancel() {
  runToken += 1
  processing.value = false
  progress.value = 0
  stageText.value = '已取消'
}

function continueEdit() {
  processedDataUrl.value = ''
  error.value = ''
  progress.value = 0
  drawView()
}

function downloadResult() {
  if (!processedDataUrl.value) return
  const link = document.createElement('a')
  link.href = processedDataUrl.value
  link.download = `${(fileName.value || '图片').replace(/\.[^.]+$/, '')}-去水印.png`
  link.click()
}

onBeforeUnmount(() => {
  runToken += 1
  clearObjectUrl()
  if (rafId) cancelAnimationFrame(rafId)
})
</script>

<style scoped>
.wm-page {
  max-width: 1080px;
  min-height: 100%;
  margin: 0 auto;
}

.wm-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  align-items: start;
}

.page-head > .engine {
  margin-left: auto;
}

.engine.busy .dot {
  background: var(--accent);
  animation: wm-pulse 1.2s ease-in-out infinite;
}

.wm-source-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.wm-drop {
  min-height: 180px;
}

.wm-drop.over {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.wm-drop-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent);
}

.wm-drop-title {
  margin-top: 3px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.wm-drop-sub {
  font-size: 11px;
  color: var(--muted);
}

.wm-editor {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wm-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  max-height: 480px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background:
    linear-gradient(45deg, rgba(127, 127, 127, 0.06) 25%, transparent 25%),
    linear-gradient(-45deg, rgba(127, 127, 127, 0.06) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgba(127, 127, 127, 0.06) 75%),
    linear-gradient(-45deg, transparent 75%, rgba(127, 127, 127, 0.06) 75%);
  background-size: 16px 16px;
  background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  overflow: hidden;
}

.wm-canvas {
  display: block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 464px;
  cursor: crosshair;
  touch-action: none;
}

.wm-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
  color: var(--muted);
}

.wm-marked {
  color: var(--accent);
}

.wm-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.wm-seg {
  display: inline-flex;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--panel-soft);
}

.wm-seg-btn {
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.wm-seg-btn.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.wm-seg-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.wm-brush {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 180px;
  font-size: 11px;
  color: var(--muted);
}

.wm-brush input {
  flex: 1;
  accent-color: var(--accent);
}

.wm-brush b {
  min-width: 46px;
  color: var(--text);
  font-weight: 600;
  text-align: right;
}

.wm-hint,
.wm-note,
.wm-result-meta {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

.wm-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.wm-progress {
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 11px;
  color: var(--muted);
}

.wm-progress-track {
  height: 5px;
  border-radius: 999px;
  background: var(--panel-soft);
  overflow: hidden;
}

.wm-progress-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.25s ease;
}

.wm-error {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #cf4444;
}

.wm-result-panel {
  min-height: 480px;
  display: flex;
  flex-direction: column;
}

.wm-result {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.wm-result-stage {
  flex: 1;
  min-height: 300px;
  max-height: 480px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background:
    linear-gradient(45deg, rgba(127, 127, 127, 0.06) 25%, transparent 25%),
    linear-gradient(-45deg, rgba(127, 127, 127, 0.06) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgba(127, 127, 127, 0.06) 75%),
    linear-gradient(-45deg, transparent 75%, rgba(127, 127, 127, 0.06) 75%);
  background-size: 16px 16px;
  background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  overflow: hidden;
}

.wm-result-stage img {
  display: block;
  max-width: 100%;
  max-height: 464px;
  width: auto;
  height: auto;
}

.wm-result-actions {
  display: flex;
  gap: 8px;
}

.wm-empty {
  flex: 1;
  min-height: 340px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.wm-empty .tool-icon {
  width: 30px;
  height: 30px;
  color: var(--border-strong);
}

@keyframes wm-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}

@media (max-width: 900px) {
  .wm-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .wm-result-panel {
    min-height: 360px;
  }
}

@media (max-width: 620px) {
  .page-head > .engine {
    display: none;
  }

  .wm-tools {
    align-items: flex-start;
  }

  .wm-brush {
    width: 100%;
    flex-basis: 100%;
  }
}
</style>
