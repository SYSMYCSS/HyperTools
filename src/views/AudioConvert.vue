<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="audio" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>音频转换</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">基于 FFmpeg.wasm 在浏览器内转码，文件不会上传到任何服务器。</p>
      </div>
      <div
        class="engine"
        :class="engineStatus"
        :title="engineStatus === 'ready' ? '核心已缓存在本机，下次直接复用' : engineError"
      >
        <span class="dot" />
        {{ engineText }}
      </div>
    </header>

    <div class="page-body">
      <div class="audio-page">
        <!-- 输出设置 -->
        <section class="panel">
          <div class="panel-head">
            <h3>输出设置</h3>
            <button class="link-btn" type="button" @click="advOpen = !advOpen">
              {{ advOpen ? '收起高级参数' : '高级参数' }}
              <svg
                class="chev"
                :class="{ open: advOpen }"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          </div>

          <div class="format-grid">
            <button
              v-for="f in formats"
              :key="f.id"
              type="button"
              class="format-chip"
              :class="{ active: settings.format === f.id }"
              @click="settings.format = f.id"
            >
              <span class="fmt-label">{{ f.label }}</span>
              <span class="fmt-tip">{{ f.tip }}</span>
            </button>
          </div>

          <div class="adv-wrap" :class="{ open: advOpen }">
            <div class="adv-inner" :inert="advOpen ? null : true">
              <div class="adv">
            <div class="adv-row">
              <label class="field">
                <span class="field-label">编码模式</span>
                <div class="seg" :class="{ disabled: fmt.kind === 'lossless' }">
                  <button type="button" :class="{ on: settings.mode === 'cbr' }" :disabled="fmt.kind === 'lossless'" @click="settings.mode = 'cbr'">固定码率</button>
                  <button type="button" :class="{ on: settings.mode === 'vbr' }" :disabled="fmt.kind === 'lossless'" @click="settings.mode = 'vbr'">质量优先</button>
                </div>
              </label>

              <label class="field">
                <span class="field-label">码率</span>
                <select v-model="settings.bitrate" :disabled="!bitrateEnabled">
                  <option v-if="!bitrateEnabled" value="auto">不适用</option>
                  <option v-for="b in bitrates" :key="b" :value="b">{{ b }} kbps</option>
                </select>
              </label>

              <label class="field">
                <span class="field-label">
                  {{ fmt.id === 'flac' ? '压缩等级' : '质量等级' }}
                  <b class="val">{{ settings.quality }}</b>
                </span>
                <input
                  type="range"
                  min="1"
                  max="9"
                  step="1"
                  v-model.number="settings.quality"
                  :disabled="!qualityEnabled"
                  :style="fillStyle(settings.quality, 1, 9)"
                />
              </label>
            </div>

            <div class="adv-row">
              <label class="field">
                <span class="field-label">采样率</span>
                <select v-model="settings.sampleRate">
                  <option value="keep">保持原样</option>
                  <option v-for="r in sampleRates" :key="r" :value="r">{{ rateLabel(r) }}</option>
                </select>
              </label>

              <label class="field">
                <span class="field-label">声道</span>
                <select v-model="settings.channels">
                  <option v-for="c in channelModes" :key="c.id" :value="c.id">{{ c.label }}</option>
                </select>
              </label>

              <label class="field">
                <span class="field-label">音量 <b class="val">{{ settings.gain > 0 ? '+' : '' }}{{ settings.gain }} dB</b></span>
                <input
                  type="range"
                  min="-20"
                  max="20"
                  step="1"
                  v-model.number="settings.gain"
                  :style="fillStyle(settings.gain, -20, 20)"
                />
              </label>
            </div>

            <div class="adv-row">
              <label class="field">
                <span class="field-label">起始时间</span>
                <input v-model.trim="settings.start" type="text" placeholder="00:00:00 或秒数，可空" />
              </label>
              <label class="field">
                <span class="field-label">结束时间</span>
                <input v-model.trim="settings.end" type="text" placeholder="留空则到文件结尾" />
              </label>
              <label class="field check-field">
                <span class="field-label">元数据</span>
                <button type="button" class="switch" :class="{ on: settings.stripMeta }" @click="settings.stripMeta = !settings.stripMeta">
                  <span class="knob" />
                </button>
                <span class="check-hint">{{ settings.stripMeta ? '清除原有标签' : '保留原始标签' }}</span>
              </label>
            </div>

            <p v-if="timeError" class="adv-error">{{ timeError }}</p>

            <div class="cmd-preview">
              <span class="cmd-title">命令预览</span>
              <code>{{ previewArgs }}</code>
            </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 文件投放 -->
        <label
          class="dropzone"
          :class="{ over: dragOver, compact: jobs.length > 0, empty: jobs.length === 0 }"
          @dragenter.prevent="dragOver = true"
          @dragover.prevent
          @dragleave.prevent="onDragLeave"
          @drop.prevent="onDrop"
        >
          <svg class="dz-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 16V4" />
            <path d="M7.5 8.5L12 4l4.5 4.5" />
            <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13A1.5 1.5 0 0 0 20 18.5V15" />
          </svg>
          <p class="dz-title">拖入音频或视频文件，或点击选择</p>
          <p class="dz-sub">支持 MP3 / WAV / FLAC / M4A / AAC / OGG / OPUS / WMA / AIFF 等，视频会自动提取音轨</p>
          <input ref="inputRef" class="hidden-input" type="file" multiple accept="audio/*,video/*" @change="onPick" />
        </label>

        <Transition name="fade">
          <p v-if="notice" class="notice">{{ notice }}</p>
        </Transition>

        <!-- 队列 -->
        <Transition name="rise">
          <section v-if="jobs.length" class="panel queue">
          <div class="panel-head">
            <h3>转换队列 <span class="count">{{ jobs.length }}</span></h3>
            <button class="link-btn" type="button" :disabled="running" @click="clearFinished">清空已完成</button>
          </div>

          <TransitionGroup tag="ul" name="job" class="job-list">
            <li v-for="job in jobs" :key="job.id" class="job" :class="job.status">
              <div class="job-glyph">
                <ToolIcon :name="job.status === 'done' ? 'audio' : 'audio'" />
              </div>

              <div class="job-main">
                <div class="job-top">
                  <span class="job-name" :title="job.name">{{ job.name }}</span>
                  <span class="job-badge" :class="job.status">{{ statusText(job) }}</span>
                </div>

                <div class="job-meta">
                  <span>{{ formatBytes(job.size) }}</span>
                  <span v-if="job.duration">· {{ formatDuration(job.duration) }}</span>
                  <span v-if="job.status === 'done'">→ {{ formatBytes(job.outputSize) }}</span>
                  <span v-if="job.status === 'running'">{{ Math.round(job.progress * 100) }}%</span>
                </div>

                <div v-if="job.status === 'running'" class="bar" :class="{ indeterminate: job.progress <= 0 }">
                  <div class="bar-fill" :style="job.progress > 0 ? { width: (job.progress * 100).toFixed(1) + '%' } : null" />
                </div>

                <p v-if="job.status === 'error'" class="job-error">{{ job.error }}</p>
              </div>

              <div class="job-tail">
                <a v-if="job.outputUrl" class="mini-btn solid" :href="job.outputUrl" :download="outputName(job)">下载</a>
                <button class="mini-btn" type="button" :disabled="job.status === 'running'" @click="removeJob(job)">移除</button>
              </div>
            </li>
          </TransitionGroup>
          </section>
        </Transition>
      </div>
    </div>

    <div class="action-bar">
      <div class="queue-sum">
        <span>待转换 <b>{{ waitingCount }}</b></span>
        <span class="sep" />
        <span>已完成 <b>{{ doneCount }}</b></span>
        <span v-if="running" class="running-hint">正在处理 {{ currentName }}</span>
      </div>
      <div class="actions">
        <button v-if="running" class="btn danger" type="button" @click="stopAll">停止</button>
        <button v-else class="btn primary" type="button" :disabled="!canStart" @click="startAll">开始转换</button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { fetchFile } from '@ffmpeg/util'
import ToolIcon from '../components/ToolIcon.vue'
import {
  BITRATES,
  CHANNEL_MODES,
  OUTPUT_FORMATS,
  SAMPLE_RATES,
  buildArgs,
  describeArgs,
  getFormat,
  parseTime
} from '../lib/audioFormats'
import { ensureEngine, getEngine, killEngine, subscribeEngine, coreState } from '../lib/ffmpegEngine'
import { EMPTY_FILE_TIP, resolveReadableFile } from '../lib/mediaKind'

const formats = OUTPUT_FORMATS
const bitrates = BITRATES
const sampleRates = SAMPLE_RATES
const channelModes = CHANNEL_MODES

const settings = reactive({
  format: 'mp3',
  mode: 'cbr',
  bitrate: '192',
  quality: 5,
  sampleRate: 'keep',
  channels: 'keep',
  start: '',
  end: '',
  gain: 0,
  stripMeta: true
})

const fmt = computed(() => getFormat(settings.format))
const bitrateEnabled = computed(() => fmt.value.kind === 'lossy' && settings.mode === 'cbr')
const qualityEnabled = computed(() => fmt.value.kind === 'lossless' ? fmt.value.id === 'flac' : settings.mode === 'vbr')

const timeError = computed(() => {
  const start = parseTime(settings.start)
  const end = parseTime(settings.end)
  if (start === null || end === null) return ''
  return Number(start) >= Number(end) ? '结束时间必须大于起始时间' : ''
})

const jobs = ref([])
const dragOver = ref(false)
const advOpen = ref(false)
const notice = ref('')
const inputRef = ref(null)
const running = ref(false)
const currentId = ref(null)
const engineStatus = ref('loading')
const engineError = ref('')

let jobSeq = 0
let noticeTimer = null
let cancelRequested = false

const engineText = computed(() => {
  if (engineStatus.value === 'ready') return coreState.fromCache ? 'FFmpeg 已就绪 · 本地缓存' : 'FFmpeg 已就绪'
  if (engineStatus.value === 'error') return 'FFmpeg 加载失败'
  if (coreState.phase === 'downloading') {
    const percent = coreState.total ? Math.round((coreState.loaded / coreState.total) * 100) : 0
    return `核心下载中 ${percent}%`
  }
  if (coreState.phase === 'decompressing') return '正在写入核心…'
  if (coreState.phase === 'initializing') return '正在启动引擎…'
  return 'FFmpeg 加载中…'
})

const waitingCount = computed(() => jobs.value.filter((j) => j.status === 'waiting' || j.status === 'error' || j.status === 'canceled').length)
const doneCount = computed(() => jobs.value.filter((j) => j.status === 'done').length)
const canStart = computed(() => waitingCount.value > 0 && !running.value && !timeError.value)
const currentName = computed(() => jobs.value.find((j) => j.id === currentId.value)?.name || '')

const previewArgs = computed(() => {
  const sample = jobs.value[0]
  const job = {
    inputName: sample ? `in.${sample.ext}` : 'in.wav',
    outputName: `out.${fmt.value.ext}`
  }
  return describeArgs(buildArgs(settings, job))
})

function showNotice(text) {
  notice.value = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (notice.value = ''), 4000)
}

function formatBytes(bytes) {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

function rateLabel(rate) {
  return `${Number(rate) / 1000} kHz`
}

/** 给 range 滑轨算填充比例，用于自定义轨道渐变 */
function fillStyle(value, min, max) {
  const percent = ((Number(value) - min) / (max - min)) * 100
  return { '--fill': `${Math.min(100, Math.max(0, percent))}%` }
}

function formatDuration(seconds) {  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`
}

function statusText(job) {
  switch (job.status) {
    case 'running':
      return '转换中'
    case 'done':
      return '完成'
    case 'error':
      return '失败'
    case 'canceled':
      return '已停止'
    default:
      return '等待'
  }
}

function outputName(job) {
  const base = job.name.replace(/\.([a-z0-9]+)$/i, '')
  return `${base}.${job.outputExt || getFormat(settings.format).ext}`
}

function fileExt(name) {
  const match = /\.([a-z0-9]+)$/i.exec(name || '')
  return match ? match[1].toLowerCase() : 'bin'
}

async function readDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    const finish = (value) => {
      URL.revokeObjectURL(url)
      audio.removeAttribute('src')
      resolve(value)
    }
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) ? audio.duration : 0)
    audio.onerror = () => finish(0)
    audio.src = url
    setTimeout(() => finish(Number.isFinite(audio.duration) ? audio.duration : 0), 6000)
  })
}

async function addFiles(fileList) {
  const incoming = Array.from(fileList || [])
  if (!incoming.length) return
  let rejected = 0
  let broken = 0

  for (const raw of incoming) {
    const file = await resolveReadableFile(raw)
    if (!file) {
      broken += 1
      continue
    }
    const duplicate = jobs.value.some((j) => j.name === file.name && j.size === file.size && j.mtime === file.lastModified)
    if (duplicate) {
      rejected += 1
      continue
    }
    const job = reactive({
      id: ++jobSeq,
      file,
      name: file.name,
      size: file.size,
      mtime: file.lastModified,
      ext: fileExt(file.name),
      duration: 0,
      status: 'waiting',
      progress: 0,
      outputUrl: '',
      outputSize: 0,
      error: '',
      inputName: '',
      outputName: ''
    })
    jobs.value.push(job)
    readDuration(file).then((duration) => {
      job.duration = duration
    })
  }

  if (rejected) showNotice(`已跳过 ${rejected} 个重复文件`)
  if (broken) showNotice(EMPTY_FILE_TIP)
}

function onPick(event) {
  const list = event.target.files
  if (!list || !list.length) {
    showNotice('选择器没有返回文件（可能是浏览器未授权读取该文件），请换一个文件或换浏览器再试')
    return
  }
  addFiles(list)
  event.target.value = ''
}

function onDrop(event) {
  dragOver.value = false
  addFiles(event.dataTransfer?.files)
}

function onDragLeave(event) {
  if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return
  dragOver.value = false
}

function removeJob(job) {
  if (job.status === 'running') return
  if (job.outputUrl) URL.revokeObjectURL(job.outputUrl)
  const index = jobs.value.findIndex((j) => j.id === job.id)
  if (index > -1) jobs.value.splice(index, 1)
}

function clearFinished() {
  if (running.value) return
  for (const job of jobs.value) {
    if (job.status === 'done' && job.outputUrl) URL.revokeObjectURL(job.outputUrl)
  }
  jobs.value = jobs.value.filter((j) => j.status !== 'done')
}

function collectLogs() {
  const useful = logBuffer
    .map((l) => (l.message || '').trim())
    .filter((line) => line && !/^lib(|av|sw|post)[a-z]*\s/i.test(line) && !/^(configuration|built with):/i.test(line))
  return useful.slice(-4).join('\n')
}

function friendlyError(raw) {
  if (/Invalid data found/i.test(raw)) return '无法识别的音频/视频格式，请换一个文件试试'
  if (/does not contain any stream/i.test(raw)) return '文件里没有可转换的音频轨道'
  if (/No such file|ENOENT/i.test(raw)) return '读取文件失败，请重新添加该文件'
  const lastLine = raw.split('\n').map((s) => s.trim()).filter(Boolean).pop()
  return lastLine || '转换失败，请检查参数后重试'
}

const logBuffer = []

const unsubscribeEngine = subscribeEngine((channel, payload) => {
  if (channel === 'log') {
    if (payload?.message) {
      logBuffer.push(payload)
      if (logBuffer.length > 200) logBuffer.shift()
    }
    return
  }
  if (channel !== 'progress') return
  const job = jobs.value.find((j) => j.id === currentId.value)
  if (!job) return

  let ratio = 0
  if (Number.isFinite(payload?.time) && job.trimDuration > 0) {
    ratio = (payload.time / 1e6) / job.trimDuration
  } else if (Number.isFinite(payload?.progress) && payload.progress > 0) {
    ratio = payload.progress
  }
  if (!Number.isFinite(ratio)) ratio = 0
  job.progress = Math.min(0.99, Math.max(job.progress, ratio))
})

async function processJob(job) {
  const format = getFormat(settings.format)
  job.status = 'running'
  job.progress = 0
  job.error = ''
  job.inputName = `in_${job.id}.${job.ext}`
  job.outputName = `out_${job.id}.${format.ext}`
  job.outputExt = format.ext

  const start = parseTime(settings.start)
  const end = parseTime(settings.end)
  let trimDuration = job.duration || 0
  if (trimDuration > 0) {
    const from = start === null ? 0 : Number(start)
    const to = end === null ? trimDuration : Math.min(Number(end), trimDuration)
    trimDuration = Math.max(0.1, to - from)
  }
  job.trimDuration = trimDuration

  currentId.value = job.id
  logBuffer.length = 0

  try {
    const engine = await ensureEngine()
    await engine.writeFile(job.inputName, await fetchFile(job.file))
    const args = buildArgs(settings, job)
    await engine.exec(args)

    const data = await engine.readFile(job.outputName)
    const blob = new Blob([data], { type: format.mime })
    if (job.outputUrl) URL.revokeObjectURL(job.outputUrl)
    job.outputUrl = URL.createObjectURL(blob)
    job.outputSize = blob.size
    job.status = 'done'
    job.progress = 1
  } catch (error) {
    job.status = cancelRequested ? 'canceled' : 'error'
    const raw = collectLogs() || error?.message || '未知错误'
    job.error = cancelRequested ? '' : friendlyError(raw)
  } finally {
    try {
      await jobEngineCleanup(job)
    } catch {
      /* noop */
    }
    currentId.value = null
  }
}

async function jobEngineCleanup(job) {
  const engine = getEngine()
  if (!engine) return
  try {
    await engine.deleteFile(job.inputName)
  } catch {
    /* 文件可能已被清理 */
  }
  try {
    await engine.deleteFile(job.outputName)
  } catch {
    /* 同上 */
  }
}

async function startAll() {
  if (running.value || timeError.value) return
  cancelRequested = false
  running.value = true
  try {
    for (const job of jobs.value) {
      if (cancelRequested) break
      if (job.status !== 'waiting' && job.status !== 'error' && job.status !== 'canceled') continue
      await processJob(job)
    }
  } finally {
    running.value = false
    currentId.value = null
  }
}

function stopAll() {
  if (!running.value) return
  cancelRequested = true
  const job = jobs.value.find((j) => j.id === currentId.value)
  if (job) job.status = 'canceled'
  killEngine()
  engineStatus.value = 'loading'
  ensureEngine()
    .then(() => (engineStatus.value = 'ready'))
    .catch((error) => {
      engineStatus.value = 'error'
      engineError.value = error?.message || ''
    })
}

onMounted(() => {
  ensureEngine()
    .then(() => (engineStatus.value = 'ready'))
    .catch((error) => {
      engineStatus.value = 'error'
      engineError.value = error?.message || '无法加载 ffmpeg 核心'
      console.error('[ffmpeg] 引擎加载失败', error)
    })
})

onBeforeUnmount(() => {
  clearTimeout(noticeTimer)
  unsubscribeEngine()
  for (const job of jobs.value) {
    if (job.outputUrl) URL.revokeObjectURL(job.outputUrl)
  }
  if (running.value) {
    cancelRequested = true
    killEngine()
  }
})
</script>

<style scoped>
.engine {
  margin-left: auto;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--text-2);
  background: var(--hover-bg);
  border: 1px solid var(--border);
  white-space: nowrap;
}

.engine .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted);
}

.engine.ready .dot {
  background: #35c07a;
}
.engine.error .dot {
  background: #e5624d;
}
.engine.loading .dot {
  background: #d8a336;
  animation: pulse 1.2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}

.audio-page {
  max-width: 960px;
  min-height: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.panel {
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--panel);
  padding: 16px 18px 18px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.panel-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  display: flex;
  align-items: center;
  gap: 8px;
}

.count {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-2);
  background: var(--hover-bg);
  border-radius: 999px;
  padding: 1px 8px;
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font-size: 12.5px;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 8px;
  transition: color 0.16s, background 0.16s;
}

.link-btn:hover:not(:disabled) {
  color: var(--accent);
  background: var(--accent-soft);
}

.link-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.chev {
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.chev.open {
  transform: rotate(180deg);
}

/* 高级参数展开/收起 */
.adv-wrap {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 0.3s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.24s ease;
}

.adv-wrap.open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.adv-inner {
  min-height: 0;
  overflow: hidden;
}

.format-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 8px;
}

.format-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease,
    transform 0.18s cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 0.18s ease;
}

.format-chip:hover {
  border-color: var(--border-strong);
  background: var(--hover-bg);
  transform: translateY(-1px);
}

.format-chip:active {
  transform: translateY(0) scale(0.975);
}

.format-chip.active {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent-soft);
}

.fmt-label {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.3px;
}

.fmt-tip {
  font-size: 11px;
  color: var(--muted);
  line-height: 1.3;
}

.format-chip.active .fmt-tip {
  color: var(--accent);
  opacity: 0.8;
}

.adv {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px dashed var(--border);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.adv-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field-label {
  font-size: 12px;
  color: var(--text-2);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.val {
  color: var(--accent);
  font-weight: 600;
}

select,
input[type='text'] {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--text);
  font-size: 12.5px;
  font-family: inherit;
  outline: none;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
}

select:hover:not(:disabled),
input[type='text']:hover:not(:disabled) {
  border-color: var(--border-strong);
}

select:focus,
input[type='text']:focus {
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

input[type='text']::placeholder {
  color: var(--muted);
}

select:disabled,
input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.seg {
  display: flex;
  padding: 3px;
  border-radius: 10px;
  border: 1px solid var(--border);
  gap: 3px;
}

.seg.disabled {
  opacity: 0.5;
}

.seg button {
  flex: 1;
  height: 27px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, transform 0.14s ease;
}

.seg button:hover:not(:disabled):not(.on) {
  background: var(--hover-bg);
  color: var(--text);
}

.seg button:active:not(:disabled) {
  transform: scale(0.97);
}

.seg button.on {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.seg button:disabled {
  cursor: not-allowed;
}

input[type='range'] {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 20px;
  background: transparent;
  cursor: pointer;
  outline: none;
}

input[type='range']::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--accent) 0,
    var(--accent) var(--fill, 50%),
    var(--border-strong) var(--fill, 50%),
    var(--border-strong) 100%
  );
  transition: background 0.15s ease;
}

input[type='range']::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border-radius: 50%;
  background: var(--panel);
  border: 1.5px solid var(--accent);
  box-shadow: 0 1px 4px rgba(10, 16, 28, 0.25);
  transition: transform 0.16s cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 0.16s ease;
}

input[type='range']:hover:not(:disabled)::-webkit-slider-thumb {
  transform: scale(1.15);
}

input[type='range']:active:not(:disabled)::-webkit-slider-thumb {
  transform: scale(1.05);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

input[type='range']:disabled::-webkit-slider-thumb {
  border-color: var(--border-strong);
  background: var(--muted);
}

input[type='range']:disabled::-webkit-slider-runnable-track {
  background: var(--hover-bg);
}

.check-field {
  flex-direction: column;
  align-items: flex-start;
}

.switch {
  position: relative;
  width: 40px;
  height: 22px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--panel);
  cursor: pointer;
  padding: 0;
  transition: background 0.18s, border-color 0.18s, box-shadow 0.18s;
}

.switch:hover {
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.switch:active {
  transform: scale(0.96);
}

.switch.on {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}

.switch .knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--muted);
  transition: transform 0.18s, background 0.18s;
}

.switch.on .knob {
  transform: translateX(18px);
  background: var(--accent);
}

.check-hint {
  font-size: 11px;
  color: var(--muted);
}

.adv-error {
  margin: 0;
  font-size: 12px;
  color: #e5624d;
}

.cmd-preview {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--hover-bg);
  border: 1px solid var(--border);
}

.cmd-title {
  font-size: 11px;
  color: var(--muted);
  letter-spacing: 0.4px;
}

.cmd-preview code {
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-2);
  word-break: break-all;
}

.dropzone {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 30px 20px;
  border: 1px dashed var(--border-strong);
  border-radius: 16px;
  background: var(--panel);
  color: var(--text-2);
  cursor: pointer;
  text-align: center;
  transition: border-color 0.18s ease, background 0.18s ease,
    transform 0.22s cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 0.22s ease;
}

.dropzone.compact {
  padding: 16px 20px;
}

.dropzone.empty {
  flex: 1;
  min-height: 240px;
}

.dropzone:hover,
.dropzone.over {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  box-shadow: 0 10px 28px rgba(10, 16, 28, 0.1);
}

.dropzone:hover {
  transform: translateY(-1px);
}

.dropzone.over {
  transform: scale(1.006);
}

.dropzone.over .dz-icon {
  transform: translateY(-4px);
}

.dz-icon {
  width: 26px;
  height: 26px;
  color: var(--accent);
  margin-bottom: 2px;
  transition: transform 0.22s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.dropzone:hover .dz-icon {
  transform: translateY(-2px);
}

.dropzone.compact .dz-icon {
  display: none;
}

.dz-title {
  margin: 0;
  font-size: 13.5px;
  color: var(--text);
}

.dropzone.compact .dz-title {
  font-size: 12.5px;
}

.dz-sub {
  margin: 0;
  font-size: 11.5px;
  color: var(--muted);
  max-width: 620px;
  line-height: 1.55;
}

.dropzone.compact .dz-sub {
  display: none;
}

.hidden-input {
  display: none;
}

.notice {
  margin: 0;
  font-size: 12px;
  color: #d8a336;
  text-align: center;
}

.queue .panel-head {
  margin-bottom: 10px;
}

.job-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.job {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 0;
  border-top: 1px solid var(--border);
}

.job-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.job-enter-active {
  transition: opacity 0.26s ease, transform 0.26s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.job-leave-to {
  opacity: 0;
  transform: translateX(18px);
}

.job-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.job-move {
  transition: transform 0.26s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.job:first-child {
  border-top: 0;
  padding-top: 4px;
}

.job-glyph {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--hover-bg);
  color: var(--text-2);
  transition: background 0.25s ease, color 0.25s ease;
}

.job.done .job-glyph {
  background: rgba(53, 192, 122, 0.12);
  color: #35c07a;
}

.job.error .job-glyph {
  background: rgba(229, 98, 77, 0.12);
  color: #e5624d;
}

.job-glyph :deep(.tool-icon) {
  width: 17px;
  height: 17px;
}

.job-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.job-top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.job-name {
  font-size: 13px;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.job-badge {
  flex: none;
  font-size: 10.5px;
  padding: 1px 7px;
  border-radius: 999px;
  color: var(--text-2);
  background: var(--hover-bg);
  transition: background 0.25s ease, color 0.25s ease;
}

.job-badge.running {
  color: var(--accent);
  background: var(--accent-soft);
}

.job-badge.done {
  color: #2f9e64;
  background: rgba(53, 192, 122, 0.14);
}

.job-badge.error {
  color: #d25441;
  background: rgba(229, 98, 77, 0.14);
}

.job-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11px;
  color: var(--muted);
}

.bar {
  position: relative;
  height: 3px;
  border-radius: 3px;
  background: var(--hover-bg);
  overflow: hidden;
  margin-top: 2px;
}

.bar-fill {
  height: 100%;
  border-radius: 3px;
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent-line);
  transition: width 0.25s linear;
}

.bar.indeterminate .bar-fill {
  width: 34% !important;
  animation: slide 1.3s ease-in-out infinite;
}

@keyframes slide {
  0% { transform: translateX(-60%); }
  100% { transform: translateX(220%); }
}

.job-error {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: #d25441;
  white-space: pre-wrap;
  word-break: break-all;
}

.job-tail {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}

.mini-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  text-decoration: none;
  cursor: pointer;
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease,
    transform 0.16s cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 0.18s ease;
}

.mini-btn:hover:not(:disabled) {
  border-color: var(--border-strong);
  color: var(--text);
  transform: translateY(-1px);
}

.mini-btn:active:not(:disabled) {
  transform: translateY(0) scale(0.97);
}

.mini-btn.solid {
  background: var(--accent-soft);
  border-color: var(--accent-line);
  color: var(--accent);
}

.mini-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.action-bar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 34px;
  border-top: 1px solid var(--border);
  background: var(--panel-soft);
  backdrop-filter: blur(10px);
}

.queue-sum {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12.5px;
  color: var(--text-2);
  min-width: 0;
}

.queue-sum b {
  color: var(--text);
  font-weight: 600;
}

.sep {
  width: 1px;
  height: 12px;
  background: var(--border);
}

.running-hint {
  color: var(--accent);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.btn {
  height: 36px;
  padding: 0 20px;
  border-radius: 10px;
  border: 1px solid transparent;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.18s ease, opacity 0.18s ease, box-shadow 0.18s ease,
    transform 0.16s cubic-bezier(0.22, 0.61, 0.36, 1), filter 0.18s ease;
}

.btn.primary {
  background: var(--accent);
  color: #fff;
}

.btn.primary:hover:not(:disabled) {
  filter: brightness(1.06);
  transform: translateY(-1px);
  box-shadow: 0 8px 18px rgba(47, 107, 255, 0.28);
}

.btn.primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn.danger {
  background: rgba(229, 98, 77, 0.12);
  border-color: rgba(229, 98, 77, 0.4);
  color: #e5624d;
}

.btn.danger:hover {
  background: rgba(229, 98, 77, 0.18);
}

.btn:active:not(:disabled) {
  transform: translateY(0) scale(0.98);
}

/* 队列面板出现 / 提示条 */
.rise-enter-active,
.rise-leave-active {
  transition: opacity 0.24s ease, transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.rise-enter-from {
  opacity: 0;
  transform: translateY(12px);
}

.rise-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.fade-enter-from {
  opacity: 0;
  transform: translateY(-4px);
}

.fade-leave-to {
  opacity: 0;
}

@media (max-width: 720px) {
  .adv-row {
    grid-template-columns: 1fr;
  }
  .action-bar,
  .page-head {
    padding-left: 18px;
    padding-right: 18px;
  }
  .page-body {
    padding-left: 18px;
    padding-right: 18px;
  }
}
</style>
