<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="video" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>视频转换</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">转封装与转码在浏览器内完成，支持裁剪、改分辨率与编码切换，文件不出本机。</p>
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
      <div class="cv-page">
        <!-- 输出设置 -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>输出设置</h3>
            <button class="cv-link" type="button" @click="advOpen = !advOpen">
              {{ advOpen ? '收起高级参数' : '高级参数' }}
              <svg
                class="cv-chev"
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

          <div class="cv-formats">
            <button
              v-for="c in containers"
              :key="c.id"
              type="button"
              class="cv-chip"
              :class="{ active: settings.container === c.id }"
              @click="settings.container = c.id"
            >
              <span class="cv-chip-label">{{ c.label }}</span>
              <span class="cv-chip-tip">{{ c.tip }}</span>
            </button>
          </div>

          <div class="cv-adv-wrap" :class="{ open: advOpen }">
            <div class="cv-adv-inner" :inert="advOpen ? null : true">
              <div class="cv-adv">
                <div class="cv-row">
                  <label class="cv-field">
                    <span class="cv-label">编码模式</span>
                    <div class="cv-seg" :class="{ disabled: copyVideo }">
                      <button
                        type="button"
                        :class="{ on: settings.mode === 'crf' }"
                        :disabled="copyVideo"
                        @click="settings.mode = 'crf'"
                      >
                        质量优先
                      </button>
                      <button
                        type="button"
                        :class="{ on: settings.mode === 'cbr' }"
                        :disabled="copyVideo"
                        @click="settings.mode = 'cbr'"
                      >
                        固定码率
                      </button>
                    </div>
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">
                      质量 CRF
                      <b class="cv-val">{{ settings.crf }}</b>
                    </span>
                    <input
                      class="cv-range"
                      type="range"
                      min="16"
                      max="32"
                      step="1"
                      v-model.number="settings.crf"
                      :disabled="copyVideo || settings.mode !== 'crf'"
                      :style="fillStyle(settings.crf, 16, 32)"
                    />
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">视频码率</span>
                    <select class="cv-select" v-model="settings.videoBitrate" :disabled="!bitrateEnabled">
                      <option v-if="!bitrateEnabled" value="auto">不适用</option>
                      <option v-for="b in videoBitrates" :key="b" :value="b">{{ bitrateLabel(b) }}</option>
                    </select>
                  </label>
                </div>

                <div class="cv-row">
                  <label class="cv-field">
                    <span class="cv-label">视频编码</span>
                    <select class="cv-select" v-model="settings.videoCodec">
                      <option v-for="c in codecOptions" :key="c.id" :value="c.id">{{ c.label }}</option>
                    </select>
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">分辨率</span>
                    <select class="cv-select" v-model="settings.resolution" :disabled="copyVideo">
                      <option v-for="r in resolutions" :key="r.id" :value="r.id">{{ r.label }}</option>
                    </select>
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">帧率</span>
                    <select class="cv-select" v-model="settings.fps" :disabled="copyVideo">
                      <option v-for="f in frameRates" :key="f.id" :value="f.id">{{ f.label }}</option>
                    </select>
                  </label>
                </div>

                <div class="cv-row">
                  <label class="cv-field">
                    <span class="cv-label">编码速度</span>
                    <select class="cv-select" v-model="settings.preset" :disabled="copyVideo">
                      <option v-for="p in presets" :key="p.id" :value="p.id">{{ p.label }}</option>
                    </select>
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">音频处理</span>
                    <div class="cv-seg">
                      <button type="button" :class="{ on: settings.audioMode === 'encode' }" @click="settings.audioMode = 'encode'">
                        重新编码
                      </button>
                      <button type="button" :class="{ on: settings.audioMode === 'copy' }" @click="settings.audioMode = 'copy'">
                        直接复制
                      </button>
                    </div>
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">音频码率</span>
                    <select class="cv-select" v-model="settings.audioBitrate" :disabled="audioCopy">
                      <option v-if="audioCopy" value="auto">不适用</option>
                      <option v-for="b in audioBitrates" :key="b" :value="b">{{ b }} kbps</option>
                    </select>
                  </label>
                </div>

                <div class="cv-row">
                  <label class="cv-field">
                    <span class="cv-label">声道</span>
                    <select class="cv-select" v-model="settings.channels" :disabled="audioCopy">
                      <option value="keep">保持原样</option>
                      <option value="2">立体声 2.0</option>
                      <option value="1">单声道 1.0</option>
                    </select>
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">
                      音量
                      <b class="cv-val">{{ settings.gain > 0 ? '+' : '' }}{{ settings.gain }} dB</b>
                    </span>
                    <input
                      class="cv-range"
                      type="range"
                      min="-20"
                      max="20"
                      step="1"
                      v-model.number="settings.gain"
                      :disabled="audioCopy"
                      :style="fillStyle(settings.gain, -20, 20)"
                    />
                  </label>

                  <label class="cv-field">
                    <span class="cv-label">元数据</span>
                    <button type="button" class="cv-switch" :class="{ on: settings.stripMeta }" @click="settings.stripMeta = !settings.stripMeta">
                      <span class="knob" />
                    </button>
                    <span class="cv-hint">{{ settings.stripMeta ? '清除原有标签' : '保留原始标签' }}</span>
                  </label>
                </div>

                <div class="cv-row">
                  <label class="cv-field">
                    <span class="cv-label">起始时间</span>
                    <input class="cv-input" v-model.trim="settings.start" type="text" placeholder="00:00:00 或秒数，可空" />
                  </label>
                  <label class="cv-field">
                    <span class="cv-label">结束时间</span>
                    <input class="cv-input" v-model.trim="settings.end" type="text" placeholder="留空则到视频结尾" />
                  </label>
                  <div class="cv-field">
                    <span class="cv-label">时间格式</span>
                    <span class="cv-hint">支持 00:01:30 或直接写秒数</span>
                    <span v-if="copyHint" class="cv-hint">{{ copyHint }}</span>
                  </div>
                </div>

                <p v-if="timeError" class="cv-error">{{ timeError }}</p>

                <div class="cv-cmd">
                  <span class="cv-cmd-title">命令预览</span>
                  <code>{{ previewArgs }}</code>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 文件投放 -->
        <label
          class="cv-drop"
          :class="{ over: dragOver, compact: jobs.length > 0, empty: jobs.length === 0 }"
          @dragenter.prevent="dragOver = true"
          @dragover.prevent
          @dragleave.prevent="onDragLeave"
          @drop.prevent="onDrop"
        >
          <svg class="cv-drop-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 16V4" />
            <path d="M7.5 8.5L12 4l4.5 4.5" />
            <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13A1.5 1.5 0 0 0 20 18.5V15" />
          </svg>
          <p class="cv-drop-title">拖入视频文件，或点击选择</p>
          <p class="cv-drop-sub">支持 MP4 / MKV / MOV / WebM / AVI / FLV / TS / WMV 等常见格式，队列在本地逐个处理</p>
          <input
            ref="inputRef"
            class="cv-file-input"
            type="file"
            multiple
            accept="video/*"
            @change="onPick"
          />
        </label>

        <Transition name="cv-fade">
          <p v-if="notice" class="cv-notice">{{ notice }}</p>
        </Transition>

        <!-- 队列 -->
        <Transition name="cv-rise">
          <section v-if="jobs.length" class="cv-panel">
            <div class="cv-head">
              <h3>转换队列 <span class="cv-count">{{ jobs.length }}</span></h3>
              <button class="cv-link" type="button" :disabled="running" @click="clearFinished">清空已完成</button>
            </div>

            <TransitionGroup tag="ul" name="cv-job" class="cv-jobs">
              <li v-for="job in jobs" :key="job.id" class="cv-job" :class="job.status">
                <div class="cv-glyph">
                  <ToolIcon name="video" />
                </div>

                <div class="cv-main">
                  <div class="cv-top">
                    <span class="cv-name" :title="job.name">{{ job.name }}</span>
                    <span class="cv-badge" :class="job.status">{{ statusText(job) }}</span>
                  </div>

                  <div class="cv-meta">
                    <span>{{ formatBytes(job.size) }}</span>
                    <span v-if="job.duration">· {{ formatDuration(job.duration) }}</span>
                    <span v-if="job.width">· {{ formatResolution(job.width, job.height) }}</span>
                    <span v-if="job.status === 'done'">→ {{ formatBytes(job.outputSize) }}</span>
                    <span v-if="job.status === 'running'">{{ Math.round(job.progress * 100) }}%</span>
                  </div>

                  <div v-if="job.status === 'running'" class="cv-bar" :class="{ indeterminate: job.progress <= 0 }">
                    <div class="cv-bar-fill" :style="job.progress > 0 ? { width: (job.progress * 100).toFixed(1) + '%' } : null" />
                  </div>

                  <p v-if="job.status === 'error'" class="cv-job-error">{{ job.error }}</p>
                </div>

                <div class="cv-tail">
                  <a v-if="job.outputUrl" class="cv-mini solid" :href="job.outputUrl" :download="outputName(job)">下载</a>
                  <button class="cv-mini" type="button" :disabled="job.status === 'running'" @click="removeJob(job)">移除</button>
                </div>
              </li>
            </TransitionGroup>
          </section>
        </Transition>
      </div>
    </div>

    <div class="cv-actions">
      <div class="cv-sum">
        <span>待转换 <b>{{ waitingCount }}</b></span>
        <span class="cv-sep" />
        <span>已完成 <b>{{ doneCount }}</b></span>
        <span v-if="running" class="cv-running">正在处理 {{ currentName }}</span>
      </div>
      <div>
        <button v-if="running" class="cv-btn danger" type="button" @click="stopAll">停止</button>
        <button v-else class="cv-btn primary" type="button" :disabled="!canStart" @click="startAll">开始转换</button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, reactive, watch } from 'vue'
import { fetchFile } from '@ffmpeg/util'
import ToolIcon from '../components/ToolIcon.vue'
import { ensureEngine, getEngine, killEngine, subscribeEngine, coreState } from '../lib/ffmpegEngine'
import { isAudioFile, isVideoFile, EMPTY_FILE_TIP, resolveReadableFile } from '../lib/mediaKind.js'
import { formatBytes, formatDuration, formatResolution, readMediaMeta } from '../lib/pretty'
import {
  AUDIO_BITRATES,
  CONTAINERS,
  FRAME_RATES,
  OUTPUT_CODECS,
  PRESETS,
  RESOLUTIONS,
  VIDEO_BITRATES,
  buildArgs,
  describeArgs,
  getContainer,
  parseTime,
  resolveCodec
} from '../lib/videoFormats'

const containers = CONTAINERS
const videoBitrates = VIDEO_BITRATES
const audioBitrates = AUDIO_BITRATES
const presets = PRESETS
const resolutions = RESOLUTIONS
const frameRates = FRAME_RATES

const settings = reactive({
  container: 'mp4',
  videoCodec: 'auto',
  mode: 'crf',
  crf: 23,
  videoBitrate: '3000',
  preset: 'veryfast',
  resolution: 'keep',
  fps: 'keep',
  audioMode: 'encode',
  audioBitrate: '128',
  channels: 'keep',
  gain: 0,
  stripMeta: true,
  start: '',
  end: ''
})

const container = computed(() => getContainer(settings.container))
const activeCodec = computed(() => resolveCodec(settings))
const copyVideo = computed(() => activeCodec.value === 'copy')
const audioCopy = computed(() => settings.audioMode === 'copy')
const bitrateEnabled = computed(() => !copyVideo.value && settings.mode === 'cbr')
const codecOptions = computed(() => container.value.allowed.map((id) => ({ id, label: OUTPUT_CODECS[id].label })))

// 换容器后若原编码不被支持，自动回到“自动”
watch(
  () => settings.container,
  () => {
    if (!container.value.allowed.includes(settings.videoCodec)) settings.videoCodec = 'auto'
  }
)

const advOpen = ref(false)
const jobs = ref([])
const dragOver = ref(false)
const notice = ref('')
const inputRef = ref(null)
const running = ref(false)
const currentId = ref(null)
const engineStatus = ref('loading')
const engineError = ref('')

let jobSeq = 0
let noticeTimer = null
let cancelRequested = false
const logBuffer = []

const copyHint = computed(() =>
  copyVideo.value ? '复制流模式不重编码，速度很快；源编码与容器不兼容时会失败' : ''
)

const timeError = computed(() => {
  const start = parseTime(settings.start)
  const end = parseTime(settings.end)
  if (start === null || end === null) return ''
  return Number(start) >= Number(end) ? '结束时间必须大于起始时间' : ''
})

const waitingCount = computed(
  () => jobs.value.filter((j) => ['waiting', 'error', 'canceled'].includes(j.status)).length
)
const doneCount = computed(() => jobs.value.filter((j) => j.status === 'done').length)
const canStart = computed(() => waitingCount.value > 0 && !running.value && !timeError.value)
const currentName = computed(() => jobs.value.find((j) => j.id === currentId.value)?.name || '')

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

const previewArgs = computed(() => {
  const sample = jobs.value[0]
  const job = {
    inputName: sample ? `in.${sample.ext}` : 'in.mp4',
    outputName: `out.${container.value.ext}`
  }
  return describeArgs(buildArgs(settings, job))
})

function fillStyle(value, min, max) {
  const percent = ((Number(value) - min) / (max - min)) * 100
  return { '--fill': `${Math.min(100, Math.max(0, percent))}%` }
}

function bitrateLabel(value) {
  const number = Number(value)
  return number >= 1000 ? `${number / 1000} Mbps` : `${number} kbps`
}

function showNotice(text) {
  notice.value = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (notice.value = ''), 4000)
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

function fileExt(name) {
  const match = /\.([a-z0-9]+)$/i.exec(name || '')
  return match ? match[1].toLowerCase() : 'bin'
}

function outputName(job) {
  const base = job.name.replace(/\.([a-z0-9]+)$/i, '')
  return `${base}.${job.outputExt || container.value.ext}`
}

async function addFiles(fileList) {
  const incoming = Array.from(fileList || [])
  if (!incoming.length) return
  let duplicate = 0
  let unsupported = 0
  let broken = 0

  for (const raw of incoming) {
    const file = await resolveReadableFile(raw)
    if (!file) {
      broken += 1
      continue
    }
    const same = jobs.value.some(
      (j) => j.name === file.name && j.size === file.size && j.mtime === file.lastModified
    )
    if (same) {
      duplicate += 1
      continue
    }
    if (!isVideoFile(file) && !isAudioFile(file)) {
      unsupported += 1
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
      width: 0,
      height: 0,
      trimDuration: 0,
      status: 'waiting',
      progress: 0,
      outputUrl: '',
      outputSize: 0,
      outputExt: '',
      error: '',
      inputName: '',
      outputName: ''
    })
    jobs.value.push(job)
    readMediaMeta(file, 'video').then((meta) => {
      job.duration = meta.duration
      job.width = meta.width
      job.height = meta.height
    })
  }

  if (duplicate) showNotice(`已跳过 ${duplicate} 个已在队列里的相同文件`)
  if (unsupported) showNotice(`已跳过 ${unsupported} 个不是音视频的文件`)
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
    .filter(
      (line) =>
        line &&
        !/^lib(|av|sw|post)[a-z]*\s/i.test(line) &&
        !/^(configuration|built with):/i.test(line) &&
        !/^(Input|Output|Stream|Metadata|Duration|Press|frame=)/i.test(line)
    )
  return useful.slice(-4).join('\n')
}

function friendlyError(raw) {
  if (/Invalid data found/i.test(raw)) return '无法识别的视频格式，请换一个文件试试'
  if (/does not contain any stream/i.test(raw)) return '文件里没有可用的视频轨道'
  if (/Unknown encoder|Encoder .* not found|not currently enabled/i.test(raw))
    return '当前 FFmpeg 核心不支持该编码器，请换一个视频编码'
  if (/divisible by 2/i.test(raw)) return '缩放后的宽高出现奇数，换一个分辨率档位即可'
  if (/Could not find tag for codec|not supported in container|codec .* not supported/i.test(raw))
    return '当前容器装不下源视频编码，复制流模式请换一个容器（WebM 源可试 MKV）'
  if (/Conversion failed|Error while processing/i.test(raw)) return '转换中断，请换一个编码或降低分辨率重试'
  const lastLine = raw.split('\n').map((s) => s.trim()).filter(Boolean).pop()
  return lastLine || '转换失败，请检查参数后重试'
}

const unsubscribeEngine = subscribeEngine((channel, payload) => {
  if (channel === 'log') {
    if (payload?.message) {
      logBuffer.push(payload)
      if (logBuffer.length > 300) logBuffer.shift()
    }
    return
  }
  if (channel !== 'progress') return
  const job = jobs.value.find((j) => j.id === currentId.value)
  if (!job) return

  let ratio = 0
  if (Number.isFinite(payload?.time) && job.trimDuration > 0) {
    ratio = payload.time / 1e6 / job.trimDuration
  } else if (Number.isFinite(payload?.progress) && payload.progress > 0) {
    ratio = payload.progress
  }
  if (!Number.isFinite(ratio)) ratio = 0
  job.progress = Math.min(0.99, Math.max(job.progress, ratio))
})

async function processJob(job) {
  const format = container.value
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
    const mime = format.id === 'flv' ? 'video/x-flv' : format.mime
    const blob = new Blob([data], { type: mime })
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
      const engine = getEngine()
      if (engine) {
        await engine.deleteFile(job.inputName).catch(() => {})
        await engine.deleteFile(job.outputName).catch(() => {})
      }
    } catch {
      /* noop */
    }
    currentId.value = null
  }
}

async function startAll() {
  if (running.value || timeError.value) return
  cancelRequested = false
  running.value = true
  try {
    for (const job of jobs.value) {
      if (cancelRequested) break
      if (!['waiting', 'error', 'canceled'].includes(job.status)) continue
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
  0%,
  100% {
    opacity: 0.35;
  }
  50% {
    opacity: 1;
  }
}
</style>
