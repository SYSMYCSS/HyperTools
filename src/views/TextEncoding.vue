<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="text-codec" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>文字格式</h2>
          <span class="chip ok">本地转换</span>
        </div>
        <p class="desc">上传文本文件改编码，或手动在 UTF-8、UTF-16、UTF-32、ASCII、ISO-8859-1、ANSI / GBK 之间转换字节；BOM 按目标格式处理。</p>
      </div>
      <div class="engine">
        <span class="dot" />
        浏览器原生
      </div>
    </header>

    <div class="page-body">
      <div class="text-codec-page">
        <div class="text-codec-tabs" role="tablist" aria-label="文字格式工作模式">
          <button
            type="button"
            class="text-codec-tab"
            :class="{ active: viewMode === 'file' }"
            role="tab"
            :aria-selected="viewMode === 'file'"
            @click="viewMode = 'file'"
          >文件转码</button>
          <button
            type="button"
            class="text-codec-tab"
            :class="{ active: viewMode === 'manual' }"
            role="tab"
            :aria-selected="viewMode === 'manual'"
            @click="viewMode = 'manual'"
          >手动文本</button>
        </div>

        <div v-if="viewMode === 'file'" class="text-file-layout">
          <section class="cv-panel text-file-panel">
            <div class="cv-head">
              <h3>源文件</h3>
              <span class="cv-hint">{{ hasFile ? fileMeta : '等待上传' }}</span>
            </div>

            <input
              ref="fileInput"
              class="text-file-input"
              type="file"
              accept=".txt,.text,.csv,.tsv,.md,.markdown,.json,.jsonl,.xml,.html,.htm,.css,.js,.mjs,.ts,.vue,.yaml,.yml,.ini,.cfg,.conf,.log,.srt,.vtt,.tex,text/*"
              @change="onFilePick"
            />

            <div
              class="text-file-drop"
              :class="{ over: dragOver, loaded: hasFile }"
              @click="openFilePicker"
              @dragenter.prevent="dragOver = true"
              @dragover.prevent="dragOver = true"
              @dragleave.prevent="dragOver = false"
              @drop.prevent="onDrop"
            >
              <template v-if="hasFile">
                <span class="text-file-glyph">文</span>
                <span class="text-file-name">{{ fileName }}</span>
                <span class="text-file-sub">{{ fileSizeText }} · {{ detectionLabel }}</span>
                <span class="text-file-change">点击更换文件</span>
              </template>
              <template v-else>
                <span class="text-file-glyph">文</span>
                <span class="text-file-title">拖入文本文件，或点击选择</span>
                <span class="text-file-sub">支持 .txt / .csv / .md / .json / .xml / .log 等文本文件</span>
              </template>
            </div>

            <div v-if="hasFile" class="text-file-actions">
              <button class="cv-mini" type="button" @click.stop="clearFile">移除文件</button>
              <span>文件不会上传，只在本机读取</span>
            </div>

            <div class="text-file-settings">
              <label class="text-file-field">
                <span>原文件编码</span>
                <select v-model="sourceId" class="cv-select">
                  <option value="auto">自动识别</option>
                  <option v-for="format in textFormats" :key="format.id" :value="format.id">{{ format.name }}</option>
                </select>
              </label>

              <p class="text-file-detect">
                <template v-if="sourceId !== 'auto'">手动指定：{{ sourceFormat?.name }}</template>
                <template v-else-if="detectedName">自动识别：{{ detectedName }}</template>
                <template v-else-if="hasFile">自动识别失败，请手动选择原文件编码。</template>
                <template v-else>上传后优先自动识别，失败再手动选择。</template>
              </p>

              <label class="text-file-field">
                <span>目标编码</span>
                <select v-model="targetId" class="cv-select">
                  <option v-for="format in textFormats" :key="format.id" :value="format.id">{{ format.name }}</option>
                </select>
              </label>

              <label class="text-file-field">
                <span>BOM</span>
                <select v-model="bomMode" class="cv-select">
                  <option value="auto">按目标编码默认</option>
                  <option value="with" :disabled="!bomCapable">写入 BOM</option>
                  <option value="without">不写 BOM</option>
                </select>
              </label>
            </div>

            <div class="text-file-convert">
              <button class="cv-btn primary" type="button" :disabled="!canDownload" @click="downloadConverted">
                转换并下载
              </button>
              <span>{{ resultSizeText }}</span>
            </div>

            <p class="text-file-note">UTF-8 默认不写 BOM；UTF-16 / UTF-32 默认写入 BOM；ANSI / GBK 不支持 BOM。目标为 ASCII、ANSI / GBK 或 ISO-8859-1 时，遇到不支持的字符会直接报错。</p>
          </section>

          <section class="cv-panel text-file-panel">
            <div class="cv-head">
              <h3>转换预览</h3>
              <span v-if="resultBytes" class="cv-hint">{{ resultSizeText }}</span>
            </div>

            <p v-if="readError" class="text-codec-error">{{ readError }}</p>
            <p v-else-if="conversionError" class="text-codec-error">{{ conversionError }}</p>

            <div v-else-if="hasFile && resultBytes" class="text-file-preview">
              <div class="text-file-preview-head">
                <span>{{ sourceLabel }} → {{ targetFormat.name }}</span>
                <span>{{ resultBytes.length }} 字节</span>
              </div>
              <pre>{{ previewText || '文件内容为空。' }}</pre>
              <p v-if="previewTruncated" class="text-file-preview-note">仅预览前 5000 个字符，下载文件为完整内容。</p>
            </div>

            <div v-else class="text-file-empty">
              <span class="text-file-glyph small">文</span>
              <p>{{ hasFile ? '选择原文件编码后查看转换预览。' : '先上传一个文本文件，再选择目标编码。' }}</p>
            </div>

            <p class="text-file-note">转码结果按目标编码重新生成字节；换行符会原样保留，不做系统平台转换。</p>
          </section>
        </div>

        <div v-else class="text-codec-layout">
          <section class="cv-panel text-codec-panel">
            <div class="cv-head">
              <h3>{{ mode === 'encode' ? '文本' : `字节（${representationName}）` }}</h3>
              <span class="cv-hint">{{ mode === 'encode' ? currentFormat.name : '输入字节' }}</span>
            </div>

            <div class="text-codec-toolbar">
              <div class="text-codec-seg" role="group" aria-label="转换方向">
                <button
                  type="button"
                  class="text-codec-seg-btn"
                  :class="{ active: mode === 'encode' }"
                  @click="mode = 'encode'"
                >文本 → 字节</button>
                <button
                  type="button"
                  class="text-codec-seg-btn"
                  :class="{ active: mode === 'decode' }"
                  @click="mode = 'decode'"
                >字节 → 文本</button>
              </div>

              <select v-model="formatId" class="cv-select" aria-label="文字编码">
                <option v-for="format in textFormats" :key="format.id" :value="format.id">{{ format.name }}</option>
              </select>
            </div>

            <div class="text-codec-row">
              <label>
                <span>字节表示</span>
                <select v-model="representation" class="cv-select">
                  <option v-for="item in byteRepresentations" :key="item.id" :value="item.id">{{ item.name }}</option>
                </select>
              </label>
              <span class="text-codec-bom">不写入 BOM</span>
            </div>

            <textarea
              v-model="input"
              class="text-codec-textarea"
              :placeholder="inputPlaceholder"
              spellcheck="false"
            />

            <div class="text-codec-meta">
              <span>{{ input.length }} 字符</span>
              <span class="text-codec-meta-actions">
                <button class="cv-mini" type="button" @click="loadSample">示例</button>
                <button class="cv-mini" type="button" :disabled="!input" @click="input = ''">清空</button>
              </span>
            </div>

            <p class="text-codec-note">{{ currentFormat.description }}</p>
          </section>

          <section class="cv-panel text-codec-panel">
            <div class="cv-head">
              <h3>{{ mode === 'encode' ? `字节（${representationName}）` : '文本' }}</h3>
              <span v-if="!manualError" class="cv-hint">{{ outputSize }}</span>
            </div>

            <textarea
              class="text-codec-textarea text-codec-output"
              :value="manualOutput"
              readonly
              :placeholder="outputPlaceholder"
              spellcheck="false"
            />

            <p v-if="manualError" class="text-codec-error">{{ manualError }}</p>

            <div class="text-codec-meta">
              <span>{{ mode === 'encode' ? `${currentFormat.name} 编码` : `${currentFormat.name} 解码` }}</span>
              <span class="text-codec-meta-actions">
                <button class="cv-mini" type="button" :disabled="!manualOutput" @click="copyOutput">
                  {{ copied ? '已复制' : '复制' }}
                </button>
                <button class="cv-mini" type="button" :disabled="!manualOutput || !!manualError" @click="swap">转换方向</button>
              </span>
            </div>

            <p class="text-codec-note">UTF-16 / UTF-32 按固定字宽输出；ASCII 与 ISO-8859-1 遇到超出范围的字符会直接报错。</p>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import ToolIcon from '../components/ToolIcon.vue'
import { byteRepresentations, getTextFormat, textFormats } from '../lib/textCodec'
import { formatByteSize, formatBytes, parseBytes } from '../lib/byteUtils'
import { convertTextFile, guessTextFormat, mimeForFormat } from '../lib/textFile'

const viewMode = ref('file')

const mode = ref('encode')
const formatId = ref('utf-8')
const representation = ref('hex')
const input = ref('')
const copied = ref(false)
let copyTimer = 0

const currentFormat = computed(() => getTextFormat(formatId.value))
const representationName = computed(() => byteRepresentations.find((item) => item.id === representation.value)?.name || 'Hex')

const manualResult = computed(() => {
  if (!input.value) return { text: '', error: '', size: 0 }
  try {
    if (mode.value === 'encode') {
      const bytes = currentFormat.value.encode(input.value)
      return { text: formatBytes(bytes, representation.value), error: '', size: bytes.length }
    }
    const bytes = parseBytes(input.value, representation.value)
    return { text: currentFormat.value.decode(bytes), error: '', size: bytes.length }
  } catch (err) {
    return { text: '', error: err?.message || '转换失败，请检查输入。', size: 0 }
  }
})

const manualOutput = computed(() => manualResult.value.text)
const manualError = computed(() => manualResult.value.error)
const outputSize = computed(() => {
  if (!manualResult.value.size) return ''
  return mode.value === 'encode' ? `${manualResult.value.size} 字节` : `${manualOutput.value.length} 字符`
})

const inputPlaceholder = computed(() => {
  if (mode.value === 'encode') return '输入要编码的文字，例如：Hello, 世界 👋'
  return `粘贴 ${representationName.value} 字节，例如：48 65 6c 6c 6f`
})

const outputPlaceholder = computed(() => (input.value ? '' : '转换结果会显示在这里'))

const fileInput = ref(null)
const fileName = ref('')
const fileSize = ref(0)
const sourceBytes = ref(null)
const detectedFormatId = ref('')
const sourceId = ref('auto')
const targetId = ref('utf-8')
const bomMode = ref('auto')
const dragOver = ref(false)
const readError = ref('')

const maxFileSize = 32 * 1024 * 1024
const maxFileLabel = '32 MB'

watch([mode, formatId, representation], () => {
  copied.value = false
})

const hasFile = computed(() => !!sourceBytes.value)

const fileMeta = computed(() => (hasFile.value ? formatByteSize(fileSize.value) : ''))
const fileSizeText = computed(() => (hasFile.value ? formatByteSize(fileSize.value) : ''))

const detectedName = computed(() => {
  if (!detectedFormatId.value) return ''
  return getTextFormat(detectedFormatId.value).name
})

const detectionLabel = computed(() => {
  if (!hasFile.value) return ''
  return detectedFormatId.value ? `识别为 ${detectedName.value}` : '编码未识别'
})

const sourceFormat = computed(() => {
  if (sourceId.value === 'auto') {
    return detectedFormatId.value ? getTextFormat(detectedFormatId.value) : null
  }
  return getTextFormat(sourceId.value)
})

const sourceLabel = computed(() => {
  if (!sourceFormat.value) return '未识别'
  return sourceId.value === 'auto' ? `自动 · ${sourceFormat.value.name}` : `手动 · ${sourceFormat.value.name}`
})

const targetFormat = computed(() => getTextFormat(targetId.value))
const bomCapable = computed(() => !['ascii', 'latin1', 'gbk'].includes(targetFormat.value.id))

watch(targetId, () => {
  if (!bomCapable.value && bomMode.value === 'with') bomMode.value = 'auto'
})

const conversion = computed(() => {
  if (!sourceBytes.value) return { text: '', bytes: null, error: '' }
  if (!sourceFormat.value) return { text: '', bytes: null, error: '无法自动识别原文件编码，请手动选择。' }
  try {
    const result = convertTextFile(sourceBytes.value, sourceFormat.value.id, targetFormat.value.id, bomMode.value)
    return { ...result, error: '' }
  } catch (err) {
    return { text: '', bytes: null, error: err?.message || '转换失败，请检查原文件编码。' }
  }
})

const conversionError = computed(() => conversion.value.error)
const resultBytes = computed(() => conversion.value.bytes)
const previewText = computed(() => conversion.value.text.slice(0, 5000))
const previewTruncated = computed(() => conversion.value.text.length > 5000)
const resultSizeText = computed(() => (resultBytes.value ? formatByteSize(resultBytes.value.length) : ''))
const canDownload = computed(() => !!resultBytes.value && !conversionError.value && !readError.value)

function openFilePicker() {
  fileInput.value?.click()
}

function onFilePick(event) {
  const picked = event.target.files?.[0]
  event.target.value = ''
  if (picked) loadFile(picked)
}

function onDrop(event) {
  dragOver.value = false
  const picked = event.dataTransfer?.files?.[0]
  if (picked) loadFile(picked)
}

async function loadFile(file) {
  readError.value = ''
  if (file.size > maxFileSize) {
    clearFile()
    readError.value = `文件超过 ${maxFileLabel}，请选择更小的文本文件。`
    return
  }
  try {
    const buffer = await file.arrayBuffer()
    sourceBytes.value = new Uint8Array(buffer)
    fileName.value = file.name
    fileSize.value = file.size
    detectedFormatId.value = guessTextFormat(sourceBytes.value)
    sourceId.value = 'auto'
  } catch {
    clearFile()
    readError.value = '读取文件失败，请重试。'
  }
}

function clearFile() {
  sourceBytes.value = null
  fileName.value = ''
  fileSize.value = 0
  detectedFormatId.value = ''
  sourceId.value = 'auto'
  readError.value = ''
}

function downloadConverted() {
  const bytes = resultBytes.value
  if (!bytes) return
  const rawName = fileName.value || 'text.txt'
  const lastDot = rawName.lastIndexOf('.')
  const base = lastDot > 0 ? rawName.slice(0, lastDot) : rawName
  const extension = lastDot > 0 ? rawName.slice(lastDot) : '.txt'
  const suffix = targetFormat.value.id.replace('utf-16', 'utf16').replace('utf-32', 'utf32').replace('utf-8', 'utf8')
  const blob = new Blob([bytes], { type: mimeForFormat(targetFormat.value.id) })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${base}-${suffix}${extension}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function loadSample() {
  const sample = 'Hello, 世界 👋'
  if (mode.value === 'encode') {
    input.value = sample
  } else {
    input.value = formatBytes(currentFormat.value.encode(sample), representation.value)
  }
}

async function copyOutput() {
  if (!manualOutput.value) return
  try {
    await navigator.clipboard.writeText(manualOutput.value)
    copied.value = true
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => { copied.value = false }, 1600)
  } catch {
    copied.value = false
  }
}

function swap() {
  if (!manualOutput.value || manualError.value) return
  input.value = manualOutput.value
  mode.value = mode.value === 'encode' ? 'decode' : 'encode'
  copied.value = false
}
</script>

<style scoped>
.text-codec-page {
  max-width: 1080px;
  min-height: 100%;
  margin: 0 auto;
}

.page-head > .engine {
  margin-left: auto;
}

.text-codec-tabs {
  display: inline-flex;
  gap: 3px;
  margin-bottom: 14px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
}

.text-codec-tab {
  height: 32px;
  padding: 0 16px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.text-codec-tab.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.text-file-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  align-items: stretch;
}

.text-file-panel {
  min-height: 620px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.text-file-input {
  display: none;
}

.text-file-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 190px;
  padding: 20px;
  border: 1px dashed var(--border-strong, var(--border));
  border-radius: 12px;
  background: var(--panel-soft);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.text-file-drop.over {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.text-file-drop.loaded {
  min-height: 168px;
}

.text-file-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-bottom: 8px;
  border-radius: 11px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 20px;
  font-weight: 700;
}

.text-file-glyph.small {
  width: 34px;
  height: 34px;
  margin: 0;
  font-size: 16px;
}

.text-file-name {
  display: block;
  max-width: 100%;
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.text-file-title {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.text-file-sub,
.text-file-change {
  display: block;
  margin-top: 5px;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.5;
}

.text-file-change {
  color: var(--accent);
}

.text-file-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--muted);
  font-size: 10.5px;
}

.text-file-settings {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding-top: 2px;
}

.text-file-field {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: 11.5px;
}

.text-file-field .cv-select {
  width: 100%;
}

.text-file-detect {
  margin: -3px 0 1px 106px;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.5;
}

.text-file-convert {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}

.text-file-convert .cv-btn {
  min-width: 132px;
}

.text-file-note {
  margin: 0;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.65;
}

.text-file-preview {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 430px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
}

.text-file-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  color: var(--muted);
  font-size: 10.5px;
}

.text-file-preview pre {
  flex: 1;
  margin: 0;
  padding: 12px;
  overflow: auto;
  color: var(--text);
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

.text-file-preview-note {
  margin: 0;
  padding: 7px 12px;
  border-top: 1px solid var(--border);
  color: var(--muted);
  font-size: 10.5px;
}

.text-file-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 430px;
  gap: 9px;
  padding: 24px;
  border: 1px dashed var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
  color: var(--muted);
  text-align: center;
  font-size: 12px;
  line-height: 1.6;
}

.text-file-empty p {
  margin: 0;
}

.text-codec-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  align-items: stretch;
}

.text-codec-panel {
  min-height: 580px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.text-codec-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.text-codec-seg {
  display: inline-flex;
  flex: none;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--panel-soft);
}

.text-codec-seg-btn {
  height: 28px;
  padding: 0 11px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.text-codec-seg-btn.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.text-codec-toolbar .cv-select {
  flex: 1;
  min-width: 0;
}

.text-codec-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.text-codec-row label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--muted);
}

.text-codec-row .cv-select {
  width: 128px;
  height: 30px;
}

.text-codec-bom {
  font-size: 10.5px;
  color: var(--muted);
}

.text-codec-textarea {
  width: 100%;
  min-height: 340px;
  flex: 1;
  box-sizing: border-box;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
  color: var(--text);
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.65;
  resize: vertical;
}

.text-codec-textarea:focus {
  outline: none;
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.text-codec-output {
  color: var(--text-2);
  word-break: break-all;
}

.text-codec-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
  color: var(--muted);
}

.text-codec-meta-actions {
  display: inline-flex;
  gap: 6px;
}

.text-codec-error {
  margin: 0;
  padding: 9px 11px;
  border: 1px solid rgba(207, 68, 68, 0.24);
  border-radius: 8px;
  background: rgba(207, 68, 68, 0.06);
  color: #cf4444;
  font-size: 11.5px;
  line-height: 1.6;
}

.text-codec-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

@media (max-width: 900px) {
  .text-file-layout,
  .text-codec-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .text-file-panel,
  .text-codec-panel {
    min-height: auto;
  }

  .text-file-preview,
  .text-file-empty {
    min-height: 300px;
  }

  .text-codec-textarea {
    min-height: 260px;
  }
}

@media (max-width: 620px) {
  .page-head > .engine {
    display: none;
  }

  .text-codec-tabs {
    display: flex;
    width: 100%;
  }

  .text-codec-tab {
    flex: 1;
  }

  .text-codec-toolbar {
    align-items: stretch;
    flex-wrap: wrap;
  }

  .text-codec-toolbar .cv-select {
    width: 100%;
    flex-basis: 100%;
  }

  .text-file-field {
    grid-template-columns: 88px minmax(0, 1fr);
  }

  .text-file-detect {
    margin-left: 98px;
  }

  .text-file-drop {
    min-height: 170px;
  }
}
</style>
