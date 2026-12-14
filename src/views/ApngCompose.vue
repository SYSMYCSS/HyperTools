<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="apng" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>APNG 合成</h2>
          <span class="chip ok">本地合成</span>
        </div>
        <p class="desc">把多张图片合成会动的 APNG 动图，统一设置帧间隔与循环次数，图片不会上传。</p>
      </div>
      <div class="engine" :class="{ busy: processing }">
        <span class="dot" />
        {{ processing ? '合成中' : resultUrl ? '合成完成' : '本地就绪' }}
      </div>
    </header>

    <div class="page-body">
      <div class="apng-page">
        <div class="apng-layout">
          <section class="cv-panel apng-source-panel">
            <div class="cv-head">
              <h3>帧序列</h3>
              <span class="cv-hint">{{ frames.length }} / {{ maxFrames }} 帧</span>
            </div>

            <input
              ref="fileInput"
              class="cv-file-input"
              type="file"
              accept="image/*"
              multiple
              @change="onPick"
            />

            <label
              v-if="!frames.length"
              class="cv-drop apng-drop"
              :class="{ over: dragOver }"
              @click.prevent="openPicker"
              @dragover.prevent="dragOver = true"
              @dragleave.prevent="dragOver = false"
              @drop.prevent="onDrop"
            >
              <span class="apng-drop-icon"><ToolIcon name="apng" /></span>
              <span class="apng-drop-title">拖入一组图片，或点击选择</span>
              <span class="apng-drop-sub">至少 2 张，按当前顺序逐帧播放；支持 PNG / JPG / WebP / BMP</span>
            </label>

            <template v-else>
              <div
                class="apng-frame-list"
                @dragover.prevent
              >
                <div
                  v-for="(frame, index) in frames"
                  :key="frame.id"
                  class="apng-frame"
                  :class="{ dragging: dragIndex === index }"
                  draggable="true"
                  @dragstart="dragStart(index)"
                  @dragend="dragIndex = -1"
                  @dragover.prevent
                  @drop.prevent="dropFrame(index)"
                >
                  <span class="apng-frame-index">{{ String(index + 1).padStart(2, '0') }}</span>
                  <span class="apng-frame-thumb"><img :src="frame.url" alt="" draggable="false" /></span>
                  <span class="apng-frame-info">
                    <strong :title="frame.name">{{ frame.name }}</strong>
                    <span>{{ frame.width }} × {{ frame.height }} · {{ formatSize(frame.size) }}</span>
                  </span>
                  <span class="apng-frame-actions">
                    <button
                      class="apng-icon-btn"
                      type="button"
                      title="上移"
                      aria-label="上移"
                      :disabled="index === 0 || processing"
                      @click="moveFrame(index, -1)"
                    >↑</button>
                    <button
                      class="apng-icon-btn"
                      type="button"
                      title="下移"
                      aria-label="下移"
                      :disabled="index === frames.length - 1 || processing"
                      @click="moveFrame(index, 1)"
                    >↓</button>
                    <button
                      class="apng-icon-btn danger"
                      type="button"
                      title="移除"
                      aria-label="移除"
                      :disabled="processing"
                      @click="removeFrame(index)"
                    >×</button>
                  </span>
                </div>
              </div>

              <div class="apng-source-actions">
                <button class="cv-mini solid" type="button" :disabled="processing" @click="openPicker">添加帧</button>
                <button class="cv-mini" type="button" :disabled="processing" @click="clearFrames">清空</button>
                <span class="apng-drag-hint">拖动帧可排序</span>
              </div>
            </template>

            <p class="apng-source-note">画布会按最大帧尺寸创建；尺寸不同的帧会居中留出透明边。单边超过 2400 px 时会等比缩小。</p>
          </section>

          <section class="cv-panel apng-result-panel">
            <div class="cv-head">
              <h3>合成设置</h3>
              <span class="cv-hint">{{ frames.length >= 2 ? '可以合成' : '至少 2 帧' }}</span>
            </div>

            <div class="apng-settings">
              <label class="apng-setting">
                <span>帧间隔</span>
                <input v-model.number="delayMs" type="number" min="10" max="2000" step="10" :disabled="processing" />
                <em>ms</em>
              </label>
              <label class="apng-setting">
                <span>循环次数</span>
                <select v-model.number="loopCount" class="cv-select" :disabled="processing">
                  <option v-for="option in loopOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
              </label>
              <div class="apng-stats">
                <span>{{ frameSizeText }}</span>
                <span>{{ totalDuration }}</span>
              </div>
            </div>

            <div class="apng-actions">
              <button class="cv-btn primary" type="button" :disabled="processing || frames.length < 2" @click="compose">
                {{ processing ? '正在合成…' : resultUrl ? '重新合成' : '合成 APNG' }}
              </button>
              <button v-if="processing" class="cv-btn" type="button" @click="cancel">取消</button>
            </div>

            <div v-if="processing" class="apng-progress">
              <div class="apng-progress-track"><i :style="{ width: Math.max(4, progress * 100) + '%' }" /></div>
              <span>{{ stageText }} · {{ Math.round(progress * 100) }}%</span>
            </div>

            <p v-if="error" class="apng-error">{{ error }}</p>

            <div v-if="resultUrl" class="apng-result">
              <div class="apng-result-stage">
                <img :src="resultUrl" alt="APNG 合成结果" />
              </div>
              <div class="apng-result-actions">
                <button class="cv-mini solid" type="button" @click="downloadResult">下载 APNG</button>
                <button class="cv-mini" type="button" @click="clearResult">清除结果</button>
                <span class="apng-result-meta">{{ resultSizeText }}</span>
              </div>
              <p class="apng-result-note">APNG 在 Chrome / Edge / Firefox 中可直接播放；部分旧版 Safari 可能只显示首帧。</p>
            </div>

            <div v-else class="apng-empty">
              <ToolIcon name="apng" />
              <p>{{ frames.length < 2 ? '先添加至少两帧图片，再开始合成。' : '设置帧间隔和循环次数后，点击“合成 APNG”。' }}</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { isImageFile } from '../lib/mediaKind.js'
import ToolIcon from '../components/ToolIcon.vue'
import { buildApng } from '../lib/apng'
import { formatByteSize } from '../lib/byteUtils'

const maxFrames = 120
const maxSide = 2400
const fileInput = ref(null)
const frames = ref([])
const dragOver = ref(false)
const dragIndex = ref(-1)
const delayMs = ref(100)
const loopCount = ref(0)
const processing = ref(false)
const progress = ref(0)
const stageText = ref('准备中')
const error = ref('')
const resultUrl = ref('')
const resultSize = ref(0)
let frameId = 0
let runToken = 0

const loopOptions = [
  { value: 0, label: '无限循环' },
  { value: 1, label: '播放 1 次' },
  { value: 3, label: '播放 3 次' },
  { value: 5, label: '播放 5 次' },
  { value: 10, label: '播放 10 次' }
]

const frameSizeText = computed(() => {
  if (!frames.value.length) return '画布 -'
  const width = Math.max(...frames.value.map((frame) => frame.width))
  const height = Math.max(...frames.value.map((frame) => frame.height))
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return `画布 ${Math.round(width * scale)} × ${Math.round(height * scale)}`
})

const totalDuration = computed(() => {
  if (!frames.value.length) return '总时长 -'
  return `总时长 ${(frames.value.length * Math.max(10, Number(delayMs.value) || 100) / 1000).toFixed(2)} s`
})

const resultSizeText = computed(() => (resultSize.value ? formatByteSize(resultSize.value) : ''))

function openPicker() {
  if (!processing.value) fileInput.value?.click()
}

function onPick(event) {
  const picked = Array.from(event.target.files || [])
  event.target.value = ''
  addFiles(picked)
}

function onDrop(event) {
  dragOver.value = false
  addFiles(Array.from(event.dataTransfer?.files || []))
}

async function addFiles(fileList) {
  if (processing.value) return
  const images = Array.from(fileList || []).filter(
    (file) => isImageFile(file) && !/gif/i.test(`${file.type}${file.name}`)
  )
  if (!images.length) {
    error.value = '请选择 PNG、JPG、WebP 或 BMP 图片。'
    return
  }
  const room = maxFrames - frames.value.length
  if (room <= 0) {
    error.value = `最多支持 ${maxFrames} 帧。`
    return
  }
  error.value = ''
  for (const file of images.slice(0, room)) {
    const url = URL.createObjectURL(file)
    try {
      const image = await loadImage(url)
      frames.value.push({
        id: ++frameId,
        name: file.name,
        url,
        width: image.naturalWidth,
        height: image.naturalHeight,
        size: file.size
      })
    } catch {
      URL.revokeObjectURL(url)
    }
  }
  if (images.length > room) error.value = `最多支持 ${maxFrames} 帧，已添加前 ${room} 张。`
  resetResult()
}

function moveFrame(index, delta) {
  if (processing.value) return
  const target = index + delta
  if (target < 0 || target >= frames.value.length) return
  const list = frames.value.slice()
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  frames.value = list
  resetResult()
}

function dragStart(index) {
  if (!processing.value) dragIndex.value = index
}

function dropFrame(index) {
  if (dragIndex.value < 0 || dragIndex.value === index) return
  const list = frames.value.slice()
  const [item] = list.splice(dragIndex.value, 1)
  list.splice(index, 0, item)
  frames.value = list
  dragIndex.value = -1
  resetResult()
}

function removeFrame(index) {
  if (processing.value) return
  const [frame] = frames.value.splice(index, 1)
  if (frame) URL.revokeObjectURL(frame.url)
  resetResult()
}

function clearFrames() {
  if (processing.value) return
  for (const frame of frames.value) URL.revokeObjectURL(frame.url)
  frames.value = []
  dragIndex.value = -1
  resetResult()
}

function resetResult() {
  if (processing.value) return
  clearResult()
  progress.value = 0
}

function clearResult() {
  if (resultUrl.value) URL.revokeObjectURL(resultUrl.value)
  resultUrl.value = ''
  resultSize.value = 0
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片读取失败'))
    image.src = src
  })
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG 帧生成失败'))
    }, 'image/png')
  })
}

async function compose() {
  if (processing.value || frames.value.length < 2) return
  const token = ++runToken
  processing.value = true
  progress.value = 0.04
  stageText.value = '准备画布'
  error.value = ''
  clearResult()

  try {
    const delay = Math.min(2000, Math.max(10, Math.round(Number(delayMs.value) || 100)))
    delayMs.value = delay
    const maxWidth = Math.max(...frames.value.map((frame) => frame.width))
    const maxHeight = Math.max(...frames.value.map((frame) => frame.height))
    const scale = Math.min(1, maxSide / Math.max(maxWidth, maxHeight))
    const width = Math.max(1, Math.round(maxWidth * scale))
    const height = Math.max(1, Math.round(maxHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    const buffers = []

    for (let index = 0; index < frames.value.length; index += 1) {
      if (token !== runToken) return
      const frame = frames.value[index]
      stageText.value = `生成第 ${index + 1} / ${frames.value.length} 帧`
      progress.value = 0.04 + (index / frames.value.length) * 0.9
      const image = await loadImage(frame.url)
      if (token !== runToken) return
      context.clearRect(0, 0, width, height)
      const drawWidth = image.naturalWidth * scale
      const drawHeight = image.naturalHeight * scale
      context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight)
      const blob = await canvasToBlob(canvas)
      buffers.push(await blob.arrayBuffer())
    }

    if (token !== runToken) return
    stageText.value = '写入 APNG 数据'
    progress.value = 0.96
    const apng = buildApng(buffers, { delayMs: delay, loopCount: loopCount.value })
    resultUrl.value = URL.createObjectURL(apng)
    resultSize.value = apng.size
    progress.value = 1
    stageText.value = '合成完成'
  } catch (err) {
    if (token !== runToken) return
    error.value = err?.message || 'APNG 合成失败，请重试。'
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

function downloadResult() {
  if (!resultUrl.value) return
  const link = document.createElement('a')
  const base = (frames.value[0]?.name || '动图').replace(/\.[^.]+$/, '')
  link.href = resultUrl.value
  link.download = `${base}-apng.png`
  link.click()
}

function formatSize(size) {
  return formatByteSize(size)
}

watch([delayMs, loopCount], () => {
  if (!processing.value) resetResult()
})

onBeforeUnmount(() => {
  runToken += 1
  for (const frame of frames.value) URL.revokeObjectURL(frame.url)
  clearResult()
})
</script>

<style scoped>
.apng-page {
  max-width: 1080px;
  min-height: 100%;
  margin: 0 auto;
}

.apng-layout {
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
  animation: apng-pulse 1.2s ease-in-out infinite;
}

.apng-source-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.apng-drop {
  min-height: 190px;
}

.apng-drop.over {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.apng-drop-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent);
}

.apng-drop-title {
  margin-top: 3px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.apng-drop-sub {
  font-size: 11px;
  color: var(--muted);
  text-align: center;
}

.apng-frame-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-height: 472px;
  overflow: auto;
  padding-right: 2px;
}

.apng-frame {
  display: grid;
  grid-template-columns: 24px 64px minmax(0, 1fr) auto;
  align-items: center;
  gap: 9px;
  padding: 7px 8px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
  transition: opacity 0.18s ease, border-color 0.18s ease;
}

.apng-frame.dragging {
  opacity: 0.45;
  border-color: var(--accent-line);
}

.apng-frame-index {
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 10px;
  color: var(--muted);
  text-align: center;
}

.apng-frame-thumb {
  width: 64px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background:
    linear-gradient(45deg, rgba(127, 127, 127, 0.12) 25%, transparent 25%),
    linear-gradient(-45deg, rgba(127, 127, 127, 0.12) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgba(127, 127, 127, 0.12) 75%),
    linear-gradient(-45deg, transparent 75%, rgba(127, 127, 127, 0.12) 75%);
  background-size: 12px 12px;
  background-position: 0 0, 0 6px, 6px -6px, -6px 0;
  overflow: hidden;
}

.apng-frame-thumb img {
  display: block;
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
}

.apng-frame-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.apng-frame-info strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 600;
}

.apng-frame-info span {
  font-size: 10.5px;
  color: var(--muted);
}

.apng-frame-actions {
  display: flex;
  gap: 2px;
}

.apng-icon-btn {
  width: 23px;
  height: 25px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.apng-icon-btn:hover:not(:disabled) {
  background: var(--hover-bg);
  border-color: var(--border);
  color: var(--text);
}

.apng-icon-btn.danger:hover:not(:disabled) {
  color: #cf4444;
  border-color: rgba(207, 68, 68, 0.35);
}

.apng-icon-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.apng-source-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.apng-drag-hint {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--muted);
}

.apng-source-note,
.apng-result-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

.apng-result-panel {
  min-height: 620px;
  display: flex;
  flex-direction: column;
}

.apng-settings {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--panel-soft);
}

.apng-setting {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--text-2);
}

.apng-setting > span {
  width: 68px;
  flex: none;
}

.apng-setting input {
  width: 92px;
  height: 32px;
  padding: 0 9px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--panel);
  color: var(--text);
  font: inherit;
  font-size: 12px;
}

.apng-setting input:focus {
  outline: none;
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.apng-setting em {
  font-style: normal;
  font-size: 11px;
  color: var(--muted);
}

.apng-setting .cv-select {
  width: 140px;
  flex: none;
}

.apng-stats {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding-top: 2px;
  font-size: 11px;
  color: var(--muted);
}

.apng-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.apng-progress {
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 11px;
  color: var(--muted);
}

.apng-progress-track {
  height: 5px;
  border-radius: 999px;
  background: var(--panel-soft);
  overflow: hidden;
}

.apng-progress-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.25s ease;
}

.apng-error {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #cf4444;
}

.apng-result {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
}

.apng-result-stage {
  flex: 1;
  min-height: 300px;
  max-height: 460px;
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

.apng-result-stage img {
  display: block;
  max-width: 100%;
  max-height: 444px;
  width: auto;
  height: auto;
}

.apng-result-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.apng-result-meta {
  margin-left: auto;
  font-size: 11px;
  color: var(--muted);
}

.apng-empty {
  flex: 1;
  min-height: 360px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.apng-empty .tool-icon {
  width: 30px;
  height: 30px;
  color: var(--border-strong);
}

@keyframes apng-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}

@media (max-width: 900px) {
  .apng-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .apng-result-panel {
    min-height: 420px;
  }
}

@media (max-width: 620px) {
  .page-head > .engine {
    display: none;
  }

  .apng-frame {
    grid-template-columns: 20px 56px minmax(0, 1fr) auto;
  }

  .apng-frame-thumb {
    width: 56px;
    height: 42px;
  }
}
</style>
