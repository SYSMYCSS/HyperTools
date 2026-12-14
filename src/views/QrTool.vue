<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="qrcode" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>二维码工具</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">把文本或链接生成二维码，也可以从图片里解析二维码内容。生成与识别都在本机完成，内容不会上传。</p>
      </div>
      <div class="engine ok">
        <span class="dot" />
        本地就绪
      </div>
    </header>

    <div class="page-body">
      <div class="qr-page">
        <div class="qr-tabs cv-seg" role="tablist" aria-label="二维码功能">
          <button
            type="button"
            class="qr-tab"
            :class="{ active: mode === 'create' }"
            role="tab"
            :aria-selected="mode === 'create'"
            @click="mode = 'create'"
          >生成二维码</button>
          <button
            type="button"
            class="qr-tab"
            :class="{ active: mode === 'parse' }"
            role="tab"
            :aria-selected="mode === 'parse'"
            @click="mode = 'parse'"
          >解析二维码</button>
        </div>

        <div v-if="mode === 'create'" class="qr-create-layout">
          <section class="cv-panel qr-form-panel">
            <div class="cv-head">
              <h3>内容与样式</h3>
              <span class="cv-hint">{{ content.length }} 字</span>
            </div>

            <label class="qr-field">
              <span class="qr-label">文本 / 链接</span>
              <textarea
                v-model="content"
                class="qr-textarea"
                rows="5"
                spellcheck="false"
                placeholder="输入网址、文本、联系方式或任意内容"
              />
            </label>

            <div class="qr-grid">
              <label class="qr-field">
                <span class="qr-label">尺寸</span>
                <select v-model.number="size" class="cv-select">
                  <option :value="256">256 × 256</option>
                  <option :value="512">512 × 512</option>
                  <option :value="768">768 × 768</option>
                  <option :value="1024">1024 × 1024</option>
                </select>
              </label>
              <label class="qr-field">
                <span class="qr-label">容错级别</span>
                <select v-model="errorCorrectionLevel" class="cv-select">
                  <option value="L">L · 7%</option>
                  <option value="M">M · 15%</option>
                  <option value="Q">Q · 25%</option>
                  <option value="H">H · 30%</option>
                </select>
              </label>
            </div>

            <div class="qr-colors">
              <label class="qr-color">
                <span class="qr-label">前景色</span>
                <input v-model="foreground" type="color" />
              </label>
              <label class="qr-color">
                <span class="qr-label">背景色</span>
                <input v-model="background" type="color" />
              </label>
              <button class="cv-mini qr-reset-color" type="button" @click="resetColors">恢复黑白</button>
            </div>

            <div class="qr-field">
              <span class="qr-label">中心 Logo</span>
              <div class="qr-logo-row">
                <label class="cv-mini qr-logo-pick">
                  选择图片
                  <input
                    ref="logoInput"
                    class="cv-file-input"
                    type="file"
                    accept="image/*"
                    @change="onLogoPick"
                  />
                </label>
                <img v-if="logoDataUrl" :src="logoDataUrl" class="qr-logo-thumb" alt="Logo 预览" />
                <button v-if="logoDataUrl" class="cv-mini" type="button" @click="clearLogo">移除</button>
                <span v-if="!logoDataUrl" class="qr-logo-tip">可选，自动放在二维码中央</span>
              </div>
            </div>

            <p class="qr-hint">带 Logo 时建议使用 H 级容错；Logo 过大会影响扫码成功率。</p>

            <div class="qr-actions">
              <button class="cv-mini solid" type="button" :disabled="!hasQr" @click="downloadPng">下载 PNG</button>
              <button class="cv-mini" type="button" :disabled="!hasQr" @click="downloadSvg">下载 SVG</button>
              <button class="cv-mini" type="button" :disabled="!content.trim()" @click="copyText(content, 'create')">
                {{ copied === 'create' ? '已复制' : '复制内容' }}
              </button>
            </div>

            <p v-if="createError" class="qr-error">{{ createError }}</p>
          </section>

          <section class="cv-panel qr-preview-panel">
            <div class="cv-head">
              <h3>预览</h3>
              <span class="cv-hint">{{ size }} × {{ size }}</span>
            </div>

            <div class="qr-preview-stage" :class="{ empty: !hasQr }">
              <canvas
                ref="qrCanvas"
                class="qr-canvas"
                v-show="hasQr"
              />
              <div v-if="!hasQr" class="qr-preview-empty">
                <ToolIcon name="qrcode" />
                <p>{{ content.trim() ? '正在生成…' : '输入内容后自动生成' }}</p>
              </div>
            </div>
            <p class="qr-scan-tip">生成后可以用手机扫码验证，或直接下载使用。</p>
          </section>
        </div>

        <div v-else class="qr-parse-layout">
          <section class="cv-panel">
            <div class="cv-head">
              <h3>上传二维码图片</h3>
              <span class="cv-hint">本地解析</span>
            </div>

            <label
              class="cv-drop qr-drop"
              :class="{ over: parseDragOver }"
              @dragover.prevent="parseDragOver = true"
              @dragleave.prevent="parseDragOver = false"
              @drop.prevent="onParseDrop"
            >
              <input
                ref="parseInput"
                class="cv-file-input"
                type="file"
                accept="image/*"
                @change="onParsePick"
              />
              <span class="qr-drop-icon">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2.4" />
                  <path d="M8 12h8M12 8v8" />
                </svg>
              </span>
              <span class="qr-drop-title">{{ parseFileName || '拖入二维码图片，或点击选择' }}</span>
              <span class="qr-drop-sub">支持 PNG / JPG / WebP / GIF 的首帧，图片不会上传</span>
            </label>

            <div v-if="parseImageUrl" class="qr-image-preview">
              <img :src="parseImageUrl" alt="待解析图片" />
              <button class="cv-mini" type="button" @click="clearParse">换一张</button>
            </div>

            <p v-if="parseError" class="qr-error">{{ parseError }}</p>
          </section>

          <section class="cv-panel">
            <div class="cv-head">
              <h3>解析结果</h3>
              <span v-if="parseResult" class="chip ok">识别成功</span>
            </div>

            <div v-if="parseResult" class="qr-result">
              <div class="qr-result-actions">
                <button class="cv-mini" type="button" @click="copyText(parseResult, 'parse')">
                  {{ copied === 'parse' ? '已复制' : '复制内容' }}
                </button>
                <a
                  v-if="parseHref"
                  class="cv-mini qr-result-link"
                  :href="parseHref"
                  target="_blank"
                  rel="noopener noreferrer"
                >打开链接 ↗</a>
              </div>
              <pre class="qr-result-text">{{ parseResult }}</pre>
              <p class="qr-result-meta">识别内容仅保存在当前页面，刷新后清空。</p>
            </div>
            <div v-else class="qr-result-empty">
              <ToolIcon name="qrcode" />
              <p>上传二维码图片后，解析内容会显示在这里。</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { describeFile, isImageFile } from '../lib/mediaKind.js'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import ToolIcon from '../components/ToolIcon.vue'

const mode = ref('create')
const content = ref('')
const size = ref(512)
const errorCorrectionLevel = ref('M')
const foreground = ref('#111827')
const background = ref('#ffffff')
const logoDataUrl = ref('')
const logoInput = ref(null)
const qrCanvas = ref(null)
const createError = ref('')
const hasQr = ref(false)
const copied = ref('')

const parseInput = ref(null)
const parseImageUrl = ref('')
const parseFileName = ref('')
const parseResult = ref('')
const parseError = ref('')
const parseDragOver = ref(false)
let parseObjectUrl = ''

let renderTimer = 0
let renderToken = 0

const parseHref = computed(() => {
  const text = parseResult.value.trim()
  if (/^https?:\/\//i.test(text)) return text
  if (/^www\./i.test(text)) return `https://${text}`
  return ''
})

watch(
  [content, size, errorCorrectionLevel, foreground, background, logoDataUrl],
  () => {
    window.clearTimeout(renderTimer)
    renderTimer = window.setTimeout(render, 160)
  },
  { deep: true }
)

watch(mode, async (value) => {
  if (value === 'create') {
    await nextTick()
    if (content.value.trim()) render()
  }
})

onMounted(async () => {
  await nextTick()
  render()
})

onBeforeUnmount(() => {
  window.clearTimeout(renderTimer)
  if (parseObjectUrl) URL.revokeObjectURL(parseObjectUrl)
})

async function render() {
  const token = ++renderToken
  createError.value = ''
  const text = content.value.trim()
  if (!text) {
    hasQr.value = false
    const canvas = qrCanvas.value
    if (canvas) {
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
    }
    return
  }
  const canvas = qrCanvas.value
  if (!canvas) return
  try {
    await QRCode.toCanvas(canvas, text, {
      width: Number(size.value) || 512,
      margin: 2,
      errorCorrectionLevel: errorCorrectionLevel.value,
      color: {
        dark: foreground.value,
        light: background.value
      }
    })
    if (token !== renderToken) return
    if (logoDataUrl.value) {
      await drawLogo(canvas, logoDataUrl.value)
    }
    if (token !== renderToken) return
    hasQr.value = true
  } catch (error) {
    if (token !== renderToken) return
    hasQr.value = false
    createError.value = error?.message || '二维码生成失败，请缩短内容后重试。'
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片读取失败'))
    image.src = src
  })
}

async function drawLogo(canvas, src) {
  const image = await loadImage(src)
  const ctx = canvas.getContext('2d')
  const total = canvas.width
  const logoSize = Math.round(total * 0.19)
  const pad = Math.round(total * 0.014)
  const box = logoSize + pad * 2
  const x = (total - box) / 2
  const y = (total - box) / 2
  const radius = Math.round(total * 0.028)

  ctx.save()
  ctx.fillStyle = background.value
  ctx.beginPath()
  roundRect(ctx, x, y, box, box, radius)
  ctx.fill()
  ctx.beginPath()
  roundRect(ctx, x + pad, y + pad, logoSize, logoSize, Math.max(4, radius - 3))
  ctx.clip()
  ctx.drawImage(image, x + pad, y + pad, logoSize, logoSize)
  ctx.restore()
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function onLogoPick(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (!isImageFile(file)) {
    createError.value = `Logo 需要是图片文件。收到的文件：${describeFile(file)}`
    return
  }
  if (file.size > 4 * 1024 * 1024) {
    createError.value = 'Logo 图片建议小于 4 MB。'
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    logoDataUrl.value = String(reader.result || '')
    createError.value = ''
  }
  reader.onerror = () => {
    createError.value = 'Logo 图片读取失败。'
  }
  reader.readAsDataURL(file)
}

function clearLogo() {
  logoDataUrl.value = ''
  if (logoInput.value) logoInput.value.value = ''
}

function resetColors() {
  foreground.value = '#111827'
  background.value = '#ffffff'
}

function downloadPng() {
  const canvas = qrCanvas.value
  if (!canvas || !hasQr.value) return
  const link = document.createElement('a')
  link.href = canvas.toDataURL('image/png')
  link.download = 'qrcode.png'
  link.click()
}

async function downloadSvg() {
  const text = content.value.trim()
  if (!text || !hasQr.value) return
  try {
    let svg = await QRCode.toString(text, {
      type: 'svg',
      width: Number(size.value) || 512,
      margin: 2,
      errorCorrectionLevel: errorCorrectionLevel.value,
      color: {
        dark: foreground.value,
        light: background.value
      }
    })
    if (logoDataUrl.value) {
      svg = addLogoSvg(svg, logoDataUrl.value)
    }
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'qrcode.svg'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1200)
  } catch (error) {
    createError.value = error?.message || 'SVG 导出失败。'
  }
}

function addLogoSvg(svg, src) {
  const viewBox = svg.match(/viewBox="0 0 ([0-9.]+) [0-9.]+"/)
  const units = viewBox ? Number(viewBox[1]) : 25
  if (!Number.isFinite(units) || units <= 0) return svg
  const logoSize = units * 0.19
  const pad = units * 0.014
  const box = logoSize + pad * 2
  const pos = (units - box) / 2
  const radius = units * 0.028
  const overlay = [
    `<rect x="${pos}" y="${pos}" width="${box}" height="${box}" rx="${radius}" fill="${background.value}" />`,
    `<image href="${src}" x="${pos + pad}" y="${pos + pad}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid meet" />`
  ].join('')
  return svg.replace('</svg>', `${overlay}</svg>`)
}

function onParsePick(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) parseFile(file)
}

function onParseDrop(event) {
  parseDragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) parseFile(file)
}

async function parseFile(file) {
  parseError.value = ''
  parseResult.value = ''
  if (!isImageFile(file)) {
    parseError.value = `请选择图片文件。收到的文件：${describeFile(file)}`
    return
  }
  if (file.size > 30 * 1024 * 1024) {
    parseError.value = '图片建议小于 30 MB。'
    return
  }
  if (parseObjectUrl) URL.revokeObjectURL(parseObjectUrl)
  parseObjectUrl = URL.createObjectURL(file)
  parseImageUrl.value = parseObjectUrl
  parseFileName.value = file.name

  try {
    const image = await loadImage(parseObjectUrl)
    const maxSide = 1800
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth || 1, image.naturalHeight || 1))
    const width = Math.max(1, Math.round((image.naturalWidth || 1) * scale))
    const height = Math.max(1, Math.round((image.naturalHeight || 1) * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height)
    const result = jsQR(pixels.data, width, height, { inversionAttempts: 'attemptBoth' })
    if (!result?.data) {
      parseError.value = '没有识别到二维码。可以换一张更清晰、正对、无遮挡、二维码占比更大的图片。'
      return
    }
    parseResult.value = result.data
  } catch (error) {
    parseError.value = error?.message || '二维码解析失败。'
  }
}

function clearParse() {
  parseResult.value = ''
  parseError.value = ''
  parseFileName.value = ''
  if (parseObjectUrl) URL.revokeObjectURL(parseObjectUrl)
  parseObjectUrl = ''
  parseImageUrl.value = ''
  if (parseInput.value) parseInput.value.value = ''
}

async function copyText(text, key) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
  copied.value = key
  window.setTimeout(() => {
    if (copied.value === key) copied.value = ''
  }, 1400)
}
</script>

<style scoped>
.qr-page {
  max-width: 1080px;
  min-height: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.page-head > .engine {
  margin-left: auto;
}

.qr-tabs {
  align-self: flex-start;
  display: inline-flex;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 10px;
  gap: 3px;
  background: var(--panel-soft);
}

.qr-tab {
  min-width: 104px;
  height: 30px;
  padding: 0 14px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease;
}

.qr-tab.active {
  background: var(--panel);
  color: var(--text);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}

.qr-create-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 390px;
  gap: 18px;
  align-items: start;
}

.qr-parse-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  align-items: start;
}

.qr-form-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.qr-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.qr-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-2);
}

.qr-textarea {
  width: 100%;
  min-height: 126px;
  padding: 11px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  line-height: 1.65;
  resize: vertical;
  outline: none;
}

.qr-textarea:focus {
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.qr-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.qr-colors {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.qr-color {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.qr-color input[type="color"] {
  width: 44px;
  height: 32px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--panel);
  cursor: pointer;
}

.qr-reset-color {
  height: 32px;
}

.qr-logo-row {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
}

.qr-logo-pick {
  cursor: pointer;
}

.qr-logo-thumb {
  width: 34px;
  height: 34px;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
}

.qr-logo-tip {
  font-size: 11px;
  color: var(--muted);
}

.qr-hint {
  margin: -2px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

.qr-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 2px;
}

.qr-error {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #cf4444;
}

.qr-preview-panel {
  position: sticky;
  top: 18px;
}

.qr-preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 340px;
  padding: 16px;
  border: 1px dashed var(--border);
  border-radius: 13px;
  background:
    linear-gradient(45deg, rgba(127, 127, 127, 0.06) 25%, transparent 25%),
    linear-gradient(-45deg, rgba(127, 127, 127, 0.06) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgba(127, 127, 127, 0.06) 75%),
    linear-gradient(-45deg, transparent 75%, rgba(127, 127, 127, 0.06) 75%);
  background-size: 16px 16px;
  background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  overflow: hidden;
}

.qr-preview-stage.empty {
  border-style: dashed;
}

.qr-canvas {
  display: block;
  width: auto !important;
  height: auto !important;
  max-width: min(100%, 320px);
  aspect-ratio: 1 / 1;
  border-radius: 4px;
  box-shadow: 0 6px 22px rgba(15, 23, 42, 0.1);
}

.qr-preview-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.qr-preview-empty .tool-icon {
  width: 30px;
  height: 30px;
  color: var(--border-strong);
}

.qr-scan-tip {
  margin: 12px 0 0;
  font-size: 11px;
  color: var(--muted);
  text-align: center;
}

.qr-drop {
  margin-top: 4px;
}

.qr-drop.over {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.qr-drop-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent);
}

.qr-drop-title {
  margin-top: 3px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.qr-drop-sub {
  font-size: 11px;
  color: var(--muted);
}

.qr-image-preview {
  margin-top: 12px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.qr-image-preview img {
  width: min(100%, 260px);
  max-height: 230px;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
}

.qr-result {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.qr-result-actions {
  display: flex;
  gap: 8px;
}

.qr-result-link {
  text-decoration: none;
}

.qr-result-text {
  margin: 0;
  max-height: 360px;
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
  color: var(--text);
  font: 12px/1.65 ui-monospace, "Cascadia Code", Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-word;
}

.qr-result-meta {
  margin: 0;
  font-size: 10.5px;
  color: var(--muted);
}

.qr-result-empty {
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.qr-result-empty .tool-icon {
  width: 30px;
  height: 30px;
  color: var(--border-strong);
}

@media (max-width: 980px) {
  .qr-create-layout {
    grid-template-columns: minmax(0, 1fr) 330px;
  }

  .qr-preview-panel {
    position: static;
  }
}

@media (max-width: 760px) {
  .qr-tabs {
    width: 100%;
  }

  .page-head > .engine {
    display: none;
  }

  .qr-tab {
    flex: 1;
  }

  .qr-create-layout,
  .qr-parse-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .qr-preview-stage {
    min-height: 280px;
  }
}
</style>
