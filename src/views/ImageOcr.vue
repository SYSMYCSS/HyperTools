<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="ocr" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>图片文字提取</h2>
          <span class="chip ok">本地识别</span>
        </div>
        <p class="desc">从截图、扫描件、海报或照片里提取中英文文字。图片只在当前浏览器内处理，不会上传到服务器。</p>
      </div>
      <div class="engine" :class="{ ok: !busy, busy }">
        <span class="dot" />
        {{ busy ? '识别中' : resultText ? '提取完成' : '本地就绪' }}
      </div>
    </header>

    <div class="page-body">
      <div class="ocr-page">
        <div class="ocr-layout">
          <section class="cv-panel ocr-source-panel">
            <div class="cv-head">
              <h3>图片与识别设置</h3>
              <span class="cv-hint">{{ fileName || '未选择图片' }}</span>
            </div>

            <label
              v-if="!imageUrl"
              class="cv-drop ocr-drop"
              :class="{ over: dragOver }"
              @dragover.prevent="dragOver = true"
              @dragleave.prevent="dragOver = false"
              @drop.prevent="onDrop"
            >
              <input
                ref="fileInput"
                class="cv-file-input"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp,image/gif"
                @change="onPick"
              />
              <span class="ocr-drop-icon">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 8V5.8A1.8 1.8 0 0 1 5.8 4H8M16 4h2.2A1.8 1.8 0 0 1 20 5.8V8M20 16v2.2A1.8 1.8 0 0 1 18.2 20H16M8 20H5.8A1.8 1.8 0 0 1 4 18.2V16" />
                  <path d="M8.2 9.2h7.6M8.2 12h7.6M8.2 14.8h4.8" />
                </svg>
              </span>
              <span class="ocr-drop-title">{{ fileName || '拖入图片，或点击选择' }}</span>
              <span class="ocr-drop-sub">支持 PNG / JPG / WebP / BMP，建议文字清晰、正对、少反光</span>
            </label>

            <div v-if="imageUrl" class="ocr-preview">
              <img :src="imageUrl" alt="待识别图片预览" />
              <div class="ocr-preview-meta">
                <span>{{ imageSize }}</span>
                <button class="cv-mini" type="button" :disabled="busy" @click="clearImage">换一张</button>
              </div>
            </div>

            <div class="ocr-settings">
              <label class="ocr-field">
                <span class="ocr-label">识别语言</span>
                <select v-model="language" class="cv-select" :disabled="busy">
                  <option value="chi_sim+eng">中英混合（推荐）</option>
                  <option value="chi_sim">仅简体中文</option>
                  <option value="eng">仅英文</option>
                </select>
              </label>

              <label class="ocr-check">
                <input v-model="enhance" type="checkbox" :disabled="busy" />
                <span>
                  <b>增强对比度</b>
                  <small>适合截图、扫描件；照片可关闭</small>
                </span>
              </label>
            </div>

            <div class="ocr-threshold">
              <div class="ocr-threshold-head">
                <span class="ocr-label">置信度基准</span>
                <small>{{ thresholdHint }}</small>
              </div>
              <div class="ocr-threshold-tabs" role="group" aria-label="置信度过滤基准">
                <button
                  v-for="option in thresholdOptions"
                  :key="option.value"
                  type="button"
                  class="ocr-threshold-tab"
                  :class="{ active: confidenceThreshold === option.value }"
                  :disabled="busy"
                  @click="confidenceThreshold = option.value"
                >{{ option.label }}</button>
              </div>
            </div>

            <div class="ocr-actions">
              <button class="cv-btn primary" type="button" :disabled="busy || !file" @click="run">
                {{ busy ? '正在识别…' : resultText ? '重新提取' : '开始提取' }}
              </button>
              <button v-if="busy" class="cv-btn" type="button" @click="cancel">取消</button>
            </div>

            <div v-if="busy" class="ocr-progress">
              <div class="ocr-progress-track"><i :style="{ width: Math.max(4, progress * 100) + '%' }" /></div>
              <span>{{ stageText }} · {{ Math.round(progress * 100) }}%</span>
            </div>

            <p v-if="error" class="ocr-error">{{ error }}</p>
            <p class="ocr-note">首次识别会加载对应语言数据（中英混合约 31 MB），之后会缓存在浏览器。</p>
          </section>

          <section class="cv-panel ocr-result-panel">
            <div class="cv-head">
              <h3>提取结果</h3>
              <span v-if="resultText" class="chip ok">{{ charCount }} 字</span>
              <span v-else class="cv-hint">可编辑后导出</span>
            </div>

            <div v-if="resultText" class="ocr-result">
              <div class="ocr-result-toolbar">
                <span class="ocr-confidence">平均置信度 <b>{{ confidence }}%</b></span>
                <div class="ocr-result-actions">
                  <button class="cv-mini" type="button" @click="copyResult">{{ copied ? '已复制' : '复制全文' }}</button>
                  <button class="cv-mini solid" type="button" @click="downloadTxt">下载 TXT</button>
                </div>
              </div>
              <textarea
                v-model="resultText"
                class="ocr-textarea"
                spellcheck="false"
                aria-label="识别结果"
              />
              <p class="ocr-result-meta">识别耗时 {{ elapsed }} 秒 · {{ confidenceThreshold ? `置信度基准 ${confidenceThreshold}%` : '未过滤置信度' }} · 结果仅保存在当前页面，刷新后清空。</p>
            </div>

            <div v-else class="ocr-empty">
              <ToolIcon name="ocr" />
              <p>选择图片并点击“开始提取”，识别出的文字会显示在这里。</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { createWorker } from 'tesseract.js'
import ToolIcon from '../components/ToolIcon.vue'
import { REMOTE_OCR } from '../lib/modelSources.js'

const fileInput = ref(null)
const file = ref(null)
const fileName = ref('')
const imageUrl = ref('')
const imageSize = ref('')
const language = ref('chi_sim+eng')
const enhance = ref(true)
const confidenceThreshold = ref(80)
const rawData = ref(null)
const thresholdOptions = [
  { value: 0, label: '不过滤' },
  { value: 50, label: '50%' },
  { value: 60, label: '60%' },
  { value: 80, label: '80%' },
  { value: 90, label: '90%' }
]
const busy = ref(false)
const progress = ref(0)
const stageText = ref('准备中')
const error = ref('')
const resultText = ref('')
const confidence = ref(0)
const elapsed = ref('0.0')
const copied = ref(false)
const dragOver = ref(false)

let objectUrl = ''
let worker = null
let workerLang = ''
let runToken = 0

const charCount = computed(() => resultText.value.replace(/\s/g, '').length)
const thresholdHint = computed(() => {
  if (confidenceThreshold.value === 0) return '保留全部结果，噪点最多'
  if (confidenceThreshold.value === 50) return '宽松，适合低清或浅色文字'
  if (confidenceThreshold.value === 60) return '平衡，保留更多小字'
  if (confidenceThreshold.value === 80) return '推荐，过滤图标与边框噪点'
  return '最严格，只保留非常确定的文字'
})

watch(confidenceThreshold, () => {
  if (rawData.value && !busy.value) applyThreshold()
})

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

function setFile(next) {
  if (busy.value) return
  if (!next.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp|gif)$/i.test(next.name)) {
    error.value = '请选择 PNG、JPG、WebP 或 BMP 图片。'
    return
  }
  if (next.size > 20 * 1024 * 1024) {
    error.value = '图片建议小于 20 MB。'
    return
  }
  clearObjectUrl()
  objectUrl = URL.createObjectURL(next)
  file.value = next
  fileName.value = next.name
  imageUrl.value = objectUrl
  imageSize.value = `${next.size > 1024 * 1024 ? (next.size / 1024 / 1024).toFixed(1) : Math.round(next.size / 1024)} ${next.size > 1024 * 1024 ? 'MB' : 'KB'}`
  error.value = ''
  resultText.value = ''
  confidence.value = 0
  progress.value = 0
  rawData.value = null
}

function clearImage() {
  if (busy.value) return
  clearObjectUrl()
  file.value = null
  fileName.value = ''
  imageUrl.value = ''
  imageSize.value = ''
  resultText.value = ''
  confidence.value = 0
  error.value = ''
  rawData.value = null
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

/** 截图文字通常偏小，先放大并做灰度对比增强，再交给 Tesseract。 */
async function prepareForOcr() {
  const image = await loadImage(imageUrl.value)
  const sourceWidth = image.naturalWidth || image.width
  const sourceHeight = image.naturalHeight || image.height
  let scale = Math.min(1, 2200 / Math.max(sourceWidth, sourceHeight))
  if (Math.min(sourceWidth, sourceHeight) < 1200) scale = Math.min(2, Math.max(scale, 1.5))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(image, 0, 0, width, height)
  if (enhance.value) {
    const pixels = ctx.getImageData(0, 0, width, height)
    const data = pixels.data
    const contrast = 1.28
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      const value = Math.max(0, Math.min(255, (gray - 128) * contrast + 128))
      data[i] = value
      data[i + 1] = value
      data[i + 2] = value
    }
    ctx.putImageData(pixels, 0, 0)
  }
  return canvas.toDataURL('image/png')
}

async function ensureWorker() {
  if (worker && workerLang === language.value) return worker
  await worker?.terminate()
  worker = null
  workerLang = ''
  stageText.value = '加载识别引擎'
  progress.value = 0.04
  const created = await createWorker(language.value, 1, {
    workerPath: REMOTE_OCR.workerPath,
    corePath: REMOTE_OCR.corePath,
    langPath: REMOTE_OCR.langPath,
    gzip: true,
    cachePath: REMOTE_OCR.cachePath,
    logger: (info) => {
      if (!info) return
      if (info.status === 'recognizing text') {
        progress.value = Math.max(progress.value, 0.2 + Number(info.progress || 0) * 0.72)
        stageText.value = '识别文字'
        return
      }
      const status = String(info.status || '')
      if (status.includes('loading language traineddata')) {
        stageText.value = '加载语言数据'
        progress.value = Math.max(progress.value, 0.08 + Number(info.progress || 0) * 0.1)
      } else if (status.includes('initializing api')) {
        stageText.value = '初始化识别接口'
        progress.value = Math.max(progress.value, 0.18)
      } else if (status.includes('loading tesseract core')) {
        stageText.value = '加载 OCR 核心'
        progress.value = Math.max(progress.value, 0.06)
      }
    }
  })
  worker = created
  workerLang = language.value
  return worker
}

function cleanText(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line
      .replace(/\s+(?=[\u4e00-\u9fff])/g, '')
      .replace(/([\u4e00-\u9fff])\s+/g, '$1')
      .replace(/\s*([/、，。：；！？])\s*(?=[\u4e00-\u9fff])/g, '$1')
      .replace(/(?<=[\u4e00-\u9fff])\s*([/、，。：；！？])\s*/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Tesseract 会把图标、边框、阴影也切成“文字”，而且这些结果的置信度通常很低。
 * 用 blocks 里的行/词置信度过滤掉噪点，只保留真正的文字行。
 */
function extractResult(data, threshold = 0) {
  if (threshold <= 0) {
    return {
      text: cleanText(data?.text),
      confidence: Math.round(Number(data?.confidence) || 0)
    }
  }
  const edgeThreshold = Math.max(40, threshold - 10)
  const blocks = Array.isArray(data?.blocks) ? data.blocks : []
  const output = []
  let weightedConfidence = 0
  let weightedChars = 0

  for (const block of blocks) {
    const blockLines = []
    for (const paragraph of block.paragraphs || []) {
      for (const line of paragraph.lines || []) {
        const lineConfidence = Number(line.confidence) || 0
        if (lineConfidence < threshold) continue
        // 只去掉行首行尾的低置信度词，保留行内文字，避免误删真实内容
        const keptWords = (line.words || [])
          .map((word) => ({ text: String(word.text || '').trim(), confidence: Number(word.confidence) || 0 }))
          .filter((word) => word.text)
        while (keptWords.length && keptWords[0].confidence < edgeThreshold) keptWords.shift()
        while (keptWords.length && keptWords[keptWords.length - 1].confidence < edgeThreshold) keptWords.pop()
        if (!keptWords.length) continue
        const lineText = cleanText(keptWords.map((word) => word.text).join(' '))
        if (!lineText) continue
        const compact = lineText.replace(/\s/g, '')
        // 单个字符通常来自图标或边角噪点，不当作正文
        if (compact.length < 2) continue
        const letters = compact.replace(/[^\p{L}\p{N}]/gu, '').length
        if (letters === 0) continue
        if (letters < 4 && compact.length > letters * 2) continue
        if (blockLines[blockLines.length - 1] === lineText) continue
        blockLines.push(lineText)
        weightedConfidence += lineConfidence * compact.length
        weightedChars += compact.length
      }
    }
    if (blockLines.length) output.push(blockLines.join('\n'))
  }

  const text = output.join('\n\n').trim() || cleanText(data?.text)
  return {
    text,
    confidence: weightedChars ? Math.round(weightedConfidence / weightedChars) : Math.round(Number(data?.confidence) || 0)
  }
}

function applyThreshold() {
  if (!rawData.value) return
  const parsed = extractResult(rawData.value, confidenceThreshold.value)
  resultText.value = parsed.text
  confidence.value = parsed.confidence
  if (parsed.text) {
    error.value = ''
  } else {
    error.value = '当前置信度基准下没有保留任何文字，请降低基准或关闭过滤。'
  }
}

async function run() {
  if (busy.value || !file.value) return
  const token = ++runToken
  busy.value = true
  error.value = ''
  resultText.value = ''
  confidence.value = 0
  progress.value = 0.02
  stageText.value = '准备图片'
  copied.value = false
  rawData.value = null
  const startedAt = Date.now()

  try {
    const prepared = await prepareForOcr()
    if (token !== runToken) return
    progress.value = Math.max(progress.value, 0.12)
    stageText.value = '加载识别引擎'
    const engine = await ensureWorker()
    if (token !== runToken) return
    stageText.value = '识别文字'
    const output = await engine.recognize(prepared, {}, { blocks: true })
    if (token !== runToken) return
    rawData.value = output?.data || null
    applyThreshold()
    if (!resultText.value) {
      progress.value = 0
      return
    }
    elapsed.value = ((Date.now() - startedAt) / 1000).toFixed(1)
    progress.value = 1
    stageText.value = '提取完成'
  } catch (err) {
    if (token !== runToken) return
    error.value = err?.message || '图片文字提取失败，请换一张图片重试。'
    progress.value = 0
    // 识别失败后释放 Worker，下一次点击会重新加载，避免卡在坏状态
    await worker?.terminate().catch(() => {})
    worker = null
    workerLang = ''
  } finally {
    if (token === runToken) busy.value = false
  }
}

async function cancel() {
  runToken += 1
  busy.value = false
  progress.value = 0
  stageText.value = '已取消'
  await worker?.terminate().catch(() => {})
  worker = null
  workerLang = ''
}

async function copyResult() {
  if (!resultText.value) return
  try {
    await navigator.clipboard.writeText(resultText.value)
  } catch {
    const area = document.createElement('textarea')
    area.value = resultText.value
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
  copied.value = true
  window.setTimeout(() => { copied.value = false }, 1400)
}

function downloadTxt() {
  if (!resultText.value) return
  const blob = new Blob([resultText.value], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${(fileName.value || '图片文字').replace(/\.[^.]+$/, '')}.txt`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1200)
}

onBeforeUnmount(() => {
  runToken += 1
  clearObjectUrl()
  worker?.terminate().catch(() => {})
  worker = null
})
</script>

<style scoped>
.ocr-page {
  max-width: 1080px;
  min-height: 100%;
  margin: 0 auto;
}

.ocr-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.page-head > .engine {
  margin-left: auto;
}

.engine.busy {
  color: var(--muted);
}

.engine.busy .dot {
  background: var(--accent);
  animation: ocr-pulse 1.2s ease-in-out infinite;
}

.ocr-source-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ocr-drop {
  min-height: 152px;
}

.ocr-drop.over {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.ocr-drop-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent);
}

.ocr-drop-title {
  margin-top: 3px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.ocr-drop-sub {
  font-size: 11px;
  color: var(--muted);
}

.ocr-preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ocr-preview img {
  width: 100%;
  max-height: 280px;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
}

.ocr-preview-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
  color: var(--muted);
}

.ocr-settings {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 14px;
  align-items: end;
}

.ocr-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.ocr-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-2);
}

.ocr-check {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
  cursor: pointer;
}

.ocr-check input {
  margin-top: 2px;
  accent-color: var(--accent);
}

.ocr-check span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ocr-check b {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text);
}

.ocr-check small {
  font-size: 10.5px;
  color: var(--muted);
}

.ocr-threshold {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ocr-threshold-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.ocr-threshold-head small {
  font-size: 10.5px;
  color: var(--muted);
  text-align: right;
}

.ocr-threshold-tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
}

.ocr-threshold-tab {
  height: 30px;
  padding: 0 4px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease;
}

.ocr-threshold-tab:disabled {
  cursor: default;
  opacity: 0.65;
}

.ocr-threshold-tab.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
  box-shadow: none;
}

.ocr-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 2px;
}

.ocr-progress {
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 11px;
  color: var(--muted);
}

.ocr-progress-track {
  height: 5px;
  border-radius: 999px;
  background: var(--panel-soft);
  overflow: hidden;
}

.ocr-progress-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.25s ease;
}

.ocr-error {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #cf4444;
}

.ocr-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

.ocr-result-panel {
  min-height: 420px;
  display: flex;
  flex-direction: column;
}

.ocr-result {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
  min-height: 0;
}

.ocr-result-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.ocr-confidence {
  font-size: 11.5px;
  color: var(--muted);
}

.ocr-confidence b {
  color: var(--text);
  font-weight: 600;
}

.ocr-result-actions {
  display: flex;
  gap: 7px;
}

.ocr-textarea {
  width: 100%;
  flex: 1;
  min-height: 330px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
  color: var(--text);
  font: 12.5px/1.75 ui-monospace, "Cascadia Code", Consolas, monospace;
  resize: vertical;
  outline: none;
}

.ocr-textarea:focus {
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.ocr-result-meta {
  margin: 0;
  font-size: 10.5px;
  color: var(--muted);
}

.ocr-empty {
  flex: 1;
  min-height: 330px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.ocr-empty .tool-icon {
  width: 30px;
  height: 30px;
  color: var(--border-strong);
}

@keyframes ocr-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}

@media (max-width: 900px) {
  .ocr-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .ocr-result-panel {
    min-height: 360px;
  }

  .ocr-textarea,
  .ocr-empty {
    min-height: 260px;
  }
}

@media (max-width: 620px) {
  .page-head > .engine {
    display: none;
  }

  .ocr-settings {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
