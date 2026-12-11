<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="vocal" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>AI 人声分离</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">UVR MDX-Net 模型在浏览器内推理（优先走 WebGPU 显卡，计算放在独立线程），把音频拆成人声与伴奏两条轨道，文件不出本机。</p>
      </div>
      <div class="engine" :class="modelState.cls" :title="modelState.tip">
        <span class="dot" />
        {{ modelState.text }}
      </div>
    </header>

    <div class="page-body">
      <div class="cv-page">        <!-- 模型信息 -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>分离模型 <span class="cv-count">{{ MODEL_LABEL }}</span></h3>
            <span class="cv-hint">首次使用需从魔搭下载约 56MB 权重（另需约 27MB WASM 运行时），之后走浏览器缓存</span>
          </div>
          <div class="model-row">
            <div class="model-meta">
              <p>MDX-Net Inst HQ 架构，44.1kHz、5120 点 FFT 的频谱掩膜模型；输出伴奏，人声由原混音相减得到。</p>
              <p class="model-sub">按 256 帧切块推理、相邻块重叠 128 帧，输出后按窗平方和重叠相加，长音频不会一次吃满内存。</p>
            </div>
            <div class="model-tags">
              <span>2 轨</span>
              <span>44.1 kHz</span>
              <span>ONNX Runtime</span>
              <span v-if="backendText" :title="gpuName || backendText">{{ backendText }}</span>
            </div>
          </div>
        </section>

        <!-- 导入 -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>音频文件 <span class="cv-count">{{ jobs.length }} 个</span></h3>
            <span class="cv-hint">单个文件不超过 10 分钟，推理在独立线程里跑，页面不会卡；支持 WebGPU 时自动用显卡</span>
          </div>

          <label
            class="cv-drop"
            :class="{ over: dragOver, empty: !jobs.length }"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="onDrop"
          >
            <input class="cv-file-input" type="file" multiple accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.opus,.aac,.aiff" @change="onPick" />
            <span class="cv-drop-icon">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 16V4m0 0l-4 4m4-4l4 4" />
                <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
              </svg>
            </span>
            <span class="cv-drop-title">拖入音频，或点击选择</span>
            <span class="cv-drop-sub">支持 MP3 / M4A / WAV / FLAC / OGG / OPUS / AAC</span>
          </label>

          <TransitionGroup v-if="jobs.length" tag="div" name="cv-job" class="cv-jobs">
            <div v-for="job in jobs" :key="job.id" class="cv-job" :class="job.status">
              <div class="cv-glyph">
                <ToolIcon name="vocal" />
              </div>
              <div class="cv-main">
                <div class="cv-top">
                  <span class="cv-name" :title="job.file.name">{{ job.file.name }}</span>
                  <span class="cv-badge" :class="job.status">{{ job.label }}</span>
                </div>
                <div class="cv-meta">{{ job.meta }}</div>
                <div v-if="job.status === 'running'" class="cv-bar">
                  <div class="cv-bar-fill" :style="{ width: Math.round(job.progress * 100) + '%' }" />
                </div>
                <p v-if="job.status === 'error'" class="cv-job-error">{{ job.message }}</p>
                <div v-if="job.status === 'done'" class="stem-grid">
                  <div class="stem-card">
                    <div class="stem-head">
                      <span class="stem-name">人声</span>
                      <a class="cv-mini solid" :href="job.result.vocalUrl" :download="job.result.vocalName">下载 WAV</a>
                    </div>
                    <audio :src="job.result.vocalUrl" controls preload="metadata" />
                  </div>
                  <div class="stem-card">
                    <div class="stem-head">
                      <span class="stem-name">伴奏 / 背景音乐</span>
                      <a class="cv-mini solid" :href="job.result.accompUrl" :download="job.result.accompName">下载 WAV</a>
                    </div>
                    <audio :src="job.result.accompUrl" controls preload="metadata" />
                  </div>
                </div>
              </div>
              <div class="cv-tail">
                <button class="cv-mini" type="button" @click="removeJob(job)">移除</button>
              </div>
            </div>
          </TransitionGroup>

          <div class="cv-actions">
            <span class="cv-sum">
              <b>{{ jobs.length }}</b> 个文件 · 已完成 <b>{{ finishedCount }}</b>
            </span>
            <button v-if="running" class="cv-btn danger" type="button" @click="cancelRun">取消</button>
            <button v-else class="cv-btn primary" type="button" :disabled="!pendingCount" @click="start">
              开始分离
            </button>
          </div>
        </section>

        <Transition name="cv-fade">
          <p v-if="notice" class="cv-notice">{{ notice }}</p>
        </Transition>
      </div>

      <!-- 分离期间的全屏遮罩：挡住重复点击，进度条给明确反馈，结束后自动撤掉 -->
      <Transition name="cv-fade">
        <div v-if="busy" class="sep-mask" role="dialog" aria-modal="true" aria-label="正在分离音频">
          <div class="sep-mask-card">
            <div class="sep-spinner" />
            <div class="sep-mask-title">正在分离 · {{ busyTitle }}</div>
            <div class="sep-mask-stage">{{ busyStage }}</div>
            <div class="sep-mask-bar" :class="{ pending: busyPct < 0.02 }">
              <i :style="{ width: Math.round(busyPct * 100) + '%' }" />
            </div>
            <div class="sep-mask-foot">
              <span>{{ Math.round(busyPct * 100) }}%</span>
              <span v-if="busyTotal > 1">第 {{ busyIndex }}/{{ busyTotal }} 个 · </span>
              <span>已用 {{ busyElapsed }}s</span>
            </div>
            <button class="cv-btn danger sep-mask-cancel" type="button" @click="cancelRun">取消分离</button>
          </div>
        </div>
      </Transition>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import ToolIcon from '../components/ToolIcon.vue'
import { StemSeparator, toStemInput } from '../lib/vocalSeparation'
import { REMOTE_UVR } from '../lib/modelSources.js'

const MODEL_LABEL = REMOTE_UVR.label
// 模型不再打进站点：从 ModelScope（魔搭）下载 UVR-MDX-NET-Inst_HQ_4，并写入浏览器 Cache Storage
const MODEL_URL = REMOTE_UVR.modelUrl
const MAX_SECONDS = 600
const OVERLAP = 128

const jobs = reactive([])
const dragOver = ref(false)
const notice = ref('')
const running = ref(false)
const modelStatus = ref('idle') // idle | loading | ready | error
const modelError = ref('')
const backend = ref('') // webgpu | wasm
const gpuName = ref('')
let stopFlag = false
let seq = 0
let audioCtx = null
let separator = null

// 遮罩 + 进度条：分离期间挡住页面交互，结束（无论成功/失败/取消）才撤掉
const busy = ref(false)
const busyTitle = ref('')
const busyStage = ref('')
const busyPct = ref(0)
const busyIndex = ref(0)
const busyTotal = ref(0)
const busyElapsed = ref(0)
let busyTimer = 0

function startBusy() {
  busy.value = true
  busyElapsed.value = 0
  busyPct.value = 0
  window.clearInterval(busyTimer)
  busyTimer = window.setInterval(() => (busyElapsed.value += 1), 1000)
}

function endBusy() {
  busy.value = false
  window.clearInterval(busyTimer)
  busyTimer = 0
}

const backendText = computed(() => {
  if (!backend.value) return ''
  return backend.value === 'webgpu' ? 'WebGPU 加速' : 'WASM（未启用 GPU）'
})

const modelState = computed(() => {
  if (modelStatus.value === 'ready') {
    return {
      cls: 'ready',
      text: `模型已就绪${backendText.value ? ' · ' + (backend.value === 'webgpu' ? 'GPU' : 'CPU') : ''}`,
      tip: `推理后端：${backendText.value || '未知'}${backend.value === 'webgpu' && gpuName.value ? '（' + gpuName.value + '）' : ''}，分离在独立线程里跑，界面不会被卡住`
    }
  }
  if (modelStatus.value === 'loading') return { cls: 'loading', text: '模型加载中…', tip: '从魔搭（ModelScope）下载约 56MB 权重；之后直接读浏览器缓存' }
  if (modelStatus.value === 'error') return { cls: 'error', text: '模型加载失败', tip: modelError.value }
  return { cls: 'idle', text: '模型未加载', tip: '开始分离时会自动加载模型' }
})

const pendingCount = computed(() => jobs.filter((j) => j.status === 'pending' || j.status === 'error').length)
const finishedCount = computed(() => jobs.filter((j) => j.status === 'done').length)

function showNotice(text) {
  notice.value = text
  window.clearTimeout(showNotice.timer)
  showNotice.timer = window.setTimeout(() => (notice.value = ''), 4000)
}

function isAudio(file) {
  return file.type.startsWith('audio/') || /\.(mp3|m4a|wav|flac|ogg|oga|opus|aac|aiff|aif|wma)$/i.test(file.name)
}

function addFiles(list) {
  const files = Array.from(list || []).filter(isAudio)
  if (!files.length) {
    showNotice('只支持音频文件，视频请先在「音频转换」里抽出音轨')
    return
  }
  for (const file of files) {
    jobs.push(
      reactive({
        id: ++seq,
        file,
        status: 'pending',
        label: '待处理',
        progress: 0,
        meta: `${(file.size / 1048576).toFixed(1)} MB`,
        message: '',
        result: null
      })
    )
  }
}

function onPick(event) {
  addFiles(event.target.files)
  event.target.value = ''
}

function onDrop(event) {
  dragOver.value = false
  addFiles(event.dataTransfer?.files)
}

function removeJob(job) {
  const index = jobs.indexOf(job)
  if (index < 0) return
  if (job.result) {
    URL.revokeObjectURL(job.result.vocalUrl)
    URL.revokeObjectURL(job.result.accompUrl)
  }
  jobs.splice(index, 1)
}

function cancelRun() {
  stopFlag = true
  separator?.cancel()
  showNotice('已取消，当前分块跑完后停止')
}

function decodeFile(file) {
  if (!audioCtx) audioCtx = new AudioContext()
  return file.arrayBuffer().then((buffer) => audioCtx.decodeAudioData(buffer))
}

function ensureSeparator() {
  if (separator) return separator
  separator = new StemSeparator({
    onModel: (msg) => {
      if (msg.state === 'ready') {
        backend.value = msg.backend || ''
        gpuName.value = msg.gpuName || ''
        modelStatus.value = 'ready'
      } else if (msg.state === 'loading') {
        modelStatus.value = 'loading'
      } else if (msg.state === 'error') {
        modelStatus.value = 'error'
        modelError.value = msg.message || '模型加载失败'
      }
    },
    onBackendWarn: (text) => showNotice(text)
  })
  return separator
}

async function processJob(job) {
  job.status = 'running'
  job.label = '分离中'
  job.progress = 0
  job.message = ''
  busyPct.value = 0
  busyStage.value = '解码音频…'

  const audioBuffer = await decodeFile(job.file)
  if (audioBuffer.duration > MAX_SECONDS) {
    throw new Error(`音频 ${(audioBuffer.duration / 60).toFixed(1)} 分钟，超过 10 分钟上限，请先剪短`)
  }
  job.meta = `${audioBuffer.duration.toFixed(1)}s · ${audioBuffer.numberOfChannels === 2 ? '立体声' : '单声道'} · ${(job.file.size / 1048576).toFixed(1)} MB`

  const sep = ensureSeparator()
  if (modelStatus.value !== 'ready') {
    modelStatus.value = 'loading'
    busyStage.value = '加载模型权重…'
    sep.ensureModel(MODEL_URL)
  }

  const input = await toStemInput(audioBuffer)
  const startedAt = Date.now()
  const stems = await sep.separate(input, {
    modelUrl: MODEL_URL,
    overlap: OVERLAP,
    outputKind: 'instrumental',
    onStage: (stage) => {
      job.label = stage
      job.meta = stage
      busyStage.value = stage
    },
    onProgress: (p) => {
      job.progress = p
      busyPct.value = p
      const elapsed = (Date.now() - startedAt) / 1000
      const remain = p > 0.02 ? Math.round((elapsed / p) * (1 - p)) : 0
      const text = `处理中 ${Math.round(p * 100)}% · 总长 ${audioBuffer.duration.toFixed(1)}s${
        remain > 0 ? ` · 约剩 ${remain >= 60 ? Math.round(remain / 60) + ' 分钟' : remain + ' 秒'}` : ''
      }`
      job.meta = text
      busyStage.value = text
    }
  })

  if (stems.backend) backend.value = stems.backend
  if (stems.gpuName) gpuName.value = stems.gpuName
  job.label = '完成'
  const base = job.file.name.replace(/\.[^.]+$/, '')
  job.result = {
    vocalUrl: URL.createObjectURL(new Blob([stems.vocalWav], { type: 'audio/wav' })),
    accompUrl: URL.createObjectURL(new Blob([stems.accompWav], { type: 'audio/wav' })),
    vocalName: `${base}-人声.wav`,
    accompName: `${base}-伴奏.wav`
  }
  job.status = 'done'
  job.progress = 1
  busyPct.value = 1
  busyStage.value = '写入结果…'
  job.meta = `${stems.duration.toFixed(1)}s · 人声 ${(stems.vocalWav.byteLength / 1048576).toFixed(1)} MB · 伴奏 ${(stems.accompWav.byteLength / 1048576).toFixed(1)} MB · 用时 ${stems.elapsed.toFixed(0)}s · ${backendText.value}`
}

async function start() {
  if (running.value) return
  running.value = true
  stopFlag = false
  const queue = jobs.filter((j) => j.status === 'pending' || j.status === 'error')
  busyTotal.value = queue.length
  busyIndex.value = 0
  startBusy()
  try {
    for (const job of jobs) {
      if (job.status !== 'pending' && job.status !== 'error') continue
      if (stopFlag) break
      busyIndex.value += 1
      busyTitle.value = job.file.name
      try {
        await processJob(job)
      } catch (err) {
        if (err?.name === 'AbortError' || stopFlag) {
          job.status = 'pending'
          job.label = '已取消'
          job.message = ''
          break
        }
        job.status = 'error'
        job.label = '失败'
        job.message = err?.message || '分离失败'
      }
    }
  } finally {
    running.value = false
    endBusy()
  }
}

// 预加载模型（不阻塞页面，失败也不提示）
onMounted(() => {
  ensureSeparator()
    .ensureModel(MODEL_URL)
    .catch(() => {})
})

onBeforeUnmount(() => {
  window.clearInterval(busyTimer)
  separator?.terminate()
  separator = null
  if (audioCtx) audioCtx.close()
  audioCtx = null
})
</script>

<style scoped>
.model-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}

.model-meta p {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
}

.model-sub {
  margin-top: 4px !important;
  font-size: 12.5px !important;
  color: var(--text-3, #6d788c) !important;
}

.model-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.model-tags span {
  font-size: 11.5px;
  color: var(--text-2);
  background: var(--hover-bg);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 3px 9px;
  white-space: nowrap;
}

.stem-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 10px;
  margin-top: 10px;
}

.stem-card {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 10px 12px 12px;
  background: var(--panel-2, rgba(255, 255, 255, 0.02));
}

.stem-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.stem-name {
  font-size: 12.5px;
  color: var(--text);
}

.stem-card audio {
  width: 100%;
  height: 34px;
}

/* 分离遮罩 */
.sep-mask {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(9, 12, 20, 0.72);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.sep-mask-card {
  width: min(420px, 100%);
  padding: 26px 26px 22px;
  border-radius: 18px;
  border: 1px solid var(--border);
  background: var(--panel, #171c26);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  text-align: center;
}

.sep-spinner {
  width: 34px;
  height: 34px;
  margin: 0 auto 16px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.12);
  border-top-color: #6ea8ff;
  animation: sep-spin 0.9s linear infinite;
}

@keyframes sep-spin {
  to {
    transform: rotate(360deg);
  }
}

.sep-mask-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sep-mask-stage {
  margin-top: 8px;
  min-height: 20px;
  font-size: 12.5px;
  color: var(--text-2);
  line-height: 1.55;
}

.sep-mask-bar {
  position: relative;
  height: 6px;
  margin: 16px 0 10px;
  border-radius: 999px;
  background: var(--hover-bg);
  overflow: hidden;
}

.sep-mask-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #5c8dff, #7ed0ff);
  transition: width 0.25s ease;
}

.sep-mask-bar.pending::after {
  content: '';
  position: absolute;
  top: 0;
  left: -40%;
  width: 40%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(110, 168, 255, 0.85), transparent);
  animation: sep-shimmer 1.1s ease-in-out infinite;
}

@keyframes sep-shimmer {
  0% {
    left: -40%;
  }
  100% {
    left: 100%;
  }
}

.sep-mask-foot {
  display: flex;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-3, #6d788c);
  font-variant-numeric: tabular-nums;
}

.sep-mask-cancel {
  margin-top: 18px;
}
</style>
