<template>
  <section ref="pageRoot" class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="transcript" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>音频文字读取</h2>
          <span class="chip">本地识别 · 本机转写</span>
        </div>
        <p class="desc">中文 / 粤语 / 日韩用 SenseVoice，英文用 Distil-Whisper：首次使用先加载对应模型（{{ currentModel.sizeMB }} MB），之后转写、分句全部在这台电脑上完成，不再调用云端接口。</p>
      </div>
      <div class="tx-engine">
        <span class="tx-engine-dot" />
        {{ error ? '处理失败' : result ? '已生成转写稿' : busy ? '正在处理' : audioFile ? '待识别' : '等待音频' }}
      </div>
    </header>

    <div class="page-body">
      <div class="cv-page tx-wrap">
        <section class="cv-panel">
          <div class="cv-head">
            <h3>音频与识别 <span class="cv-count">{{ audioFile ? audioFile.name : '未选择' }}</span></h3>
            <span class="cv-hint">支持 MP3 / M4A / WAV / FLAC / OGG，单个文件不超过 30 分钟</span>
          </div>

          <label
            class="cv-drop tx-drop"
            :class="{ over: dragOver, empty: !audioFile, compact: audioFile }"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="onDrop"
          >
            <input
              ref="fileInput"
              class="cv-file-input"
              type="file"
              accept="audio/*"
              @change="onPick"
            />
            <span class="cv-drop-icon">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 16V4m0 0l-4 4m4-4l4 4" />
                <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
              </svg>
            </span>
            <span class="cv-drop-title">{{ audioFile ? '换一个音频' : '拖入音频，或点击选择' }}</span>
            <span class="cv-drop-sub">{{ audioFile ? '会重新识别并覆盖当前转写稿' : '音频只在本机转写，不会上传到服务器；首次使用需先下载识别模型' }}</span>
          </label>

          <div v-if="audioInfo" class="tx-filebar">
            <div class="tx-filemain">
              <span class="tx-filetype">{{ fileExt }}</span>
              <div class="tx-filetext">
                <strong>{{ audioFile.name }}</strong>
                <span>{{ formatClock(audioInfo.duration) }} · {{ audioInfo.sizeMB }} MB<span v-if="audioInfo.sampleRate"> · {{ Math.round(audioInfo.sampleRate / 1000) }} kHz</span></span>
              </div>
            </div>
            <span class="tx-file-state" :class="{ ok: result }">{{ result ? '已识别' : '待识别' }}</span>
          </div>

          <audio
            v-if="audioUrl"
            ref="audioEl"
            class="tx-audio"
            :src="audioUrl"
            controls
            preload="metadata"
            @timeupdate="onTimeUpdate"
            @play="playing = true"
            @pause="playing = false"
            @ended="playing = false"
          />

          <div class="tx-model" :class="{ ready: modelState === 'ready', downloading: modelState === 'downloading', failed: modelState === 'error' }">
            <div class="tx-model-head">
              <div class="tx-model-title-wrap">
                <span class="tx-model-icon">ASR</span>
                <div>
                  <div class="tx-model-title">
                    识别模型
                    <span class="tx-model-tag">{{ currentModel.label }} · {{ currentModel.quant }}</span>
                  </div>
                  <p class="tx-model-desc">当前语言使用 {{ currentModel.label }}（约 {{ currentModel.sizeMB }} MB）：{{ currentModel.hint }}。切换语言时会自动换模型。</p>
                </div>
              </div>
              <div class="tx-model-state" :class="{ ok: modelState === 'ready', bad: modelState === 'error' }">
                {{ modelStateText }}
              </div>
            </div>

            <div class="tx-model-row">
              <label class="cv-field tx-model-lang">
                <span class="cv-label">识别语言</span>
                <select v-model="config.language" class="cv-select" :disabled="modelState === 'downloading'" @change="onLanguageChange">
                  <option value="auto">自动判断（SenseVoice）</option>
                  <option value="zh">中文（SenseVoice）</option>
                  <option value="en">英文（Distil-Whisper · 更准）</option>
                  <option value="en-fast">英文（SenseVoice · 快）</option>
                  <option value="ja">日文（SenseVoice）</option>
                  <option value="ko">韩文（SenseVoice）</option>
                </select>
              </label>
              <div class="tx-model-actions">
                <button v-if="modelState !== 'ready'" class="cv-btn primary" type="button" :disabled="modelState === 'downloading'" @click="downloadModel">
                  {{ modelState === 'downloading' ? '加载中…' : modelState === 'error' ? '重试加载' : `加载模型（约 ${currentModel.sizeMB} MB）` }}
                </button>
                <button v-else class="cv-mini" type="button" @click="reloadModel">重新加载</button>
              </div>
            </div>

            <div v-if="modelState === 'downloading'" class="tx-model-progress">
              <div class="tx-progress-track"><i :style="{ width: Math.max(2, modelProgress * 100) + '%' }" /></div>
              <span>{{ Math.round(modelProgress * 100) }}% · {{ formatMB(modelLoaded) }} / {{ formatMB(modelTotal) }}</span>
            </div>
            <p v-if="modelState === 'downloading'" class="tx-model-note">
              首次加载约 {{ currentModel.sizeMB }} MB，另需下载约 27 MB 的 WASM 运行时（之后同样走缓存）；若长时间停在 0%，请检查网络后点“重试加载”。
            </p>
            <p v-if="modelState === 'downloading' && modelStage" class="tx-model-note">{{ modelStage }}</p>
            <p v-if="modelError" class="tx-model-error">{{ modelError }}</p>
            <p v-else-if="modelWarning" class="tx-model-warning">{{ modelWarning }}</p>
            <p v-if="currentModel.engine === 'whisper'" class="tx-model-note">
              Distil-Whisper-small.en 是纯英文模型，英文精校优先；如果觉得慢，可切到“英文（SenseVoice · 快）”，速度大约是它的 5 倍。
            </p>
            <p v-if="modelState === 'ready' && currentModel.engine === 'sensevoice' && modelThreads <= 1" class="tx-model-note">
              当前 WASM 只有 1 个线程（浏览器没有开启跨域隔离）。请用 <code>npm run preview</code> 生成的构建预览地址，才能启用多线程。
            </p>
            <p class="tx-model-note">识别模型从 ModelScope（魔搭）国内站下载，并写入浏览器 Cache Storage；仓库不再内置模型文件。清理浏览器缓存后会重新下载，转写过程中音频不会离开这台电脑。</p>
          </div>

          <div class="tx-runrow">
            <div class="tx-runnote">
              <span v-if="modelState !== 'ready'" class="tx-warn">先加载识别模型（约 {{ currentModel.sizeMB }} MB），完成后才能开始识别。</span>
              <span v-else-if="!audioFile" class="tx-muted">先选择一个音频文件。</span>
              <span v-else class="tx-muted">会按“解析音频 → 本地转写 → 按句切分”的顺序处理。</span>
            </div>
            <div class="tx-runbtns">
              <button v-if="busy" class="cv-btn" type="button" @click="cancelRun">取消</button>
              <button class="cv-btn primary" type="button" :disabled="busy || !audioFile || modelState !== 'ready'" @click="run">
                {{ result ? '重新识别' : '开始识别' }}
              </button>
            </div>
          </div>

          <p v-if="error" class="cv-job-error">{{ error }}</p>
          <p v-if="notice" class="tx-notice">{{ notice }}</p>
        </section>

        <section v-if="busy || error" class="cv-panel tx-progress-panel">
          <div class="cv-head">
            <h3>处理进度</h3>
            <span class="cv-hint">{{ stageText }}</span>
          </div>
          <div class="tx-progress">
            <div class="tx-progress-track"><i :style="{ width: Math.max(4, progress * 100) + '%' }" /></div>
            <div class="tx-steps">
              <div
                v-for="(step, index) in steps"
                :key="step"
                class="tx-step"
                :class="{ done: phase > index + 1, active: phase === index + 1 }"
              >
                <span class="tx-step-dot" />
                <span>{{ step }}</span>
              </div>
            </div>
          </div>
        </section>

        <section v-if="result" class="cv-panel tx-result-panel">
          <div class="cv-head tx-result-head">
            <div>
              <h3>转写稿 <span class="cv-count">{{ lines.length }} 句</span></h3>
              <div class="tx-stats">
                <span>{{ formatClock(result.duration) }}</span>
                <span class="tx-stat-sep" />
                <span>{{ result.method }}</span>
              </div>
            </div>
            <div class="tx-exports">
              <button class="cv-mini" type="button" @click="exportFile('txt')">TXT</button>
              <button class="cv-mini" type="button" @click="exportFile('srt')">SRT</button>
              <button class="cv-mini" type="button" @click="exportFile('json')">JSON</button>
            </div>
          </div>

          <div v-if="result.warning" class="tx-banner">{{ result.warning }}</div>

          <div class="tx-confidence-note">
            <span class="tx-confidence-note-mark" aria-hidden="true">i</span>
            <span>
              每句右侧显示的是<strong>识别置信度估算</strong>，综合了语音清晰度、语速和句长。歌曲、Rap、辩论等语速过快或连读模糊的内容，容易出现漏字、串词、断句错误或整句未被识别，这属于正常现象；置信度偏低时请对照音频重点校对。
            </span>
          </div>

          <div class="tx-result-body">
            <div class="tx-lines-wrap">
              <div class="tx-lines-toolbar">
                <div class="tx-filter">
                  <span class="tx-filter-label">全部台词</span>
                  <span class="tx-filter-count">{{ filteredLines.length }} 句</span>
                </div>
                <input v-model.trim="query" class="cv-input tx-search" placeholder="搜索台词" />
              </div>

              <div v-if="filteredLines.length === 0" class="tx-lines-empty">
                没有匹配的台词，换个关键词试试。
              </div>

              <div v-else class="tx-lines">
                <article
                  v-for="line in filteredLines"
                  :key="line.id"
                  class="tx-line"
                  :class="{ now: playing && currentLineId === line.id }"
                  @click="focusLine(line)"
                >
                  <div class="tx-line-side">
                    <span class="tx-time">{{ formatClock(line.start) }}</span>
                    <button class="tx-play" type="button" title="从这个位置播放" @click.stop="playFrom(line.start)">
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M8 5l10 7-10 7z" />
                      </svg>
                    </button>
                  </div>

                  <div class="tx-line-main">
                    <div class="tx-line-head">
                      <span v-if="line.edited" class="tx-edited">已编辑</span>
                      <span
                        v-if="line.confidence"
                        class="tx-line-conf"
                        :class="confidenceTone(line.confidence)"
                        :title="`识别置信度 ${line.confidence}%（根据语音清晰度、语速和句长估算，仅供参考）`"
                      >
                        <span>置信度</span>{{ line.confidence }}%
                      </span>
                    </div>
                    <textarea
                      class="tx-edit"
                      :value="line.text"
                      rows="1"
                      spellcheck="false"
                      @click.stop
                      @input="onEditLine(line, $event)"
                    />
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        <section v-if="!result && !busy && !error" class="tx-empty">
          <span class="tx-empty-mark">TXT</span>
          <p>识别结果会显示在这里：按时间排列、每句可编辑，也能导出 TXT / SRT / JSON。</p>
        </section>

        <!-- 识别期间的全屏遮罩：挡住重复点击，进度给明确反馈，结束自动撤掉 -->
        <Transition name="cv-fade">
          <div v-if="busy" class="tx-mask" role="dialog" aria-modal="true" aria-label="正在识别语音">
            <div class="tx-mask-card">
              <div class="tx-spinner" />
              <div class="tx-mask-title">正在识别 · {{ audioFile?.name || '音频' }}</div>
              <div class="tx-mask-engine">{{ currentModel.label }} · {{ languageLabel }}</div>
              <div class="tx-mask-stage">{{ stageText }}</div>
              <div class="tx-mask-bar" :class="{ pending: progress < 0.02 }">
                <i :style="{ width: Math.max(2, Math.round(progress * 100)) + '%' }" />
              </div>
              <div class="tx-mask-foot">
                <span>{{ Math.round(progress * 100) }}%</span>
                <span v-if="transcribeTotal > 1">第 {{ Math.max(1, transcribeIndex) }}/{{ transcribeTotal }} 段</span>
                <span>已用 {{ busyElapsed }}s</span>
              </div>
              <div v-if="etaText" class="tx-mask-eta">{{ etaText }}</div>
              <p v-if="whisperHintText" class="tx-mask-hint">{{ whisperHintText }}</p>
              <button class="cv-btn danger tx-mask-cancel" type="button" @click="cancelRun">取消识别</button>
            </div>
          </div>
        </Transition>

        <!-- Whisper 性能提示：即使蒸馏版也比 SenseVoice 慢，避免用户以为是程序坏了 -->
        <div v-if="showWhisperNotice" class="tx-mask tx-whisper-notice" role="dialog" aria-modal="true" aria-label="Whisper 性能提示">
          <div class="tx-mask-card tx-notice-card">
            <span class="tx-notice-tag">性能提示</span>
            <div class="tx-mask-title tx-notice-title">Whisper 需要更多时间和算力</div>
            <p class="tx-notice-text">
              Distil-Whisper-small.en 仍然是逐 token 自回归解码，不是一次前向就能出结果（比原版 whisper-small 快约 1.6 倍）。没有独显、核显较弱或内存紧张时，首段就可能超过 1 分钟；长音频按 28 秒分段串行识别，CPU / GPU 占用高是正常现象。
            </p>
            <p class="tx-notice-text">
              如果只是要英文转写，建议用 <strong>英文（SenseVoice · 快）</strong>：支持中英日韩，速度约为 Whisper 的 5 倍，也自带标点。
            </p>
            <div class="tx-notice-actions">
              <button class="cv-btn" type="button" @click="chooseFastEnglish">改用 SenseVoice 快</button>
              <button class="cv-btn primary" type="button" @click="acceptWhisperNotice">仍用 Whisper</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import ToolIcon from '../components/ToolIcon.vue'
import { engineIdForLanguage, findAsrModel, isModelCached, LocalAsr } from '../lib/localAsr.js'
import { detectSpeechSpans } from '../lib/diarizeCore.js'
import { describeFile, isAudioFile, EMPTY_FILE_TIP, resolveReadableFile } from '../lib/mediaKind.js'
import { buildJson, buildRoles, buildSrt, buildTxt, formatClock, splitSentences } from '../lib/transcriptCore.js'

const MAX_BYTES = 300 * 1024 * 1024
const MAX_DURATION = 30 * 60
const STORE_KEY = 'hypertools:transcript-config'

const ROLE_COLORS = ['#2f6bff', '#0d9488', '#d97706', '#8b5cf6', '#e05570', '#3f8f3f', '#0b84c6', '#b05a2a']

const pageRoot = ref(null)
const fileInput = ref(null)
const audioEl = ref(null)
const audioFile = ref(null)
const audioUrl = ref('')
const audioInfo = ref(null)
const dragOver = ref(false)
const config = reactive({
  language: 'zh',
  modelSource: 'remote'
})
const status = ref('idle')
const phase = ref(0)
const progress = ref(0)
const stageText = ref('等待开始')
const error = ref('')
const notice = ref('')
const result = ref(null)
const activeRole = ref(null)
const query = ref('')
const currentTime = ref(0)
const playing = ref(false)
const modelState = ref('idle')
const modelProgress = ref(0)
const modelLoaded = ref(0)
const modelTotal = ref(findAsrModel(engineIdForLanguage('zh')).sizeMB * 1024 * 1024)
const modelBackend = ref('')
const modelThreads = ref(1)
const modelError = ref('')
const modelWarning = ref('')
const modelStage = ref('')
const showWhisperNotice = ref(false)
const whisperNoticeAccepted = ref(false)
let afterWhisperNotice = ''
const busy = computed(() => ['decoding', 'loadingModel', 'transcribing', 'splitting'].includes(status.value))

let abortController = null
let activeWorker = null
let asr = null
let preloadPromise = null
let asrSource = ''
let configLoaded = false

const steps = ['解析音频', '本地转写', '按句切分']

const transcribeIndex = ref(0)
const transcribeTotal = ref(0)
const transcribeStartedAt = ref(0)

const busyElapsed = ref(0)
let busyTimer = null
watch(busy, (active) => {
  clearInterval(busyTimer)
  busyTimer = null
  if (!active) return
  const started = Date.now()
  busyElapsed.value = 0
  busyTimer = setInterval(() => {
    busyElapsed.value = Math.round((Date.now() - started) / 1000)
  }, 1000)
})

const currentModel = computed(() => findAsrModel(engineIdForLanguage(config.language)))

const languageLabel = computed(() => {
  const map = { auto: '自动判断', zh: '中文', en: '英文', 'en-fast': '英文', ja: '日文', ko: '韩文' }
  return map[config.language] || '自动判断'
})

// 首段还没出结果、且用的是 Whisper 时，提示首段预热较慢
const firstChunkSlow = computed(
  () => status.value === 'transcribing' && currentModel.value.engine === 'whisper' && transcribeIndex.value === 0
)

const whisperHintText = computed(() => {
  if (!firstChunkSlow.value) return ''
  return busyElapsed.value >= 90
    ? '首段已超过 90 秒：Whisper 在这台机器上偏慢，建议取消后切到“英文（SenseVoice · 快）”。'
    : 'Whisper 首段包含模型预热，通常比后续片段慢；着急可以切到“英文（SenseVoice · 快）”。'
})

const etaText = computed(() => {
  // 依赖计时器刷新
  busyElapsed.value
  if (status.value !== 'transcribing' || transcribeIndex.value < 1) return ''
  const done = transcribeIndex.value
  const total = transcribeTotal.value
  if (total <= 1) return ''
  const elapsed = Math.max(1, (Date.now() - transcribeStartedAt.value) / 1000)
  const remain = Math.max(0, (elapsed / done) * (total - done))
  if (remain < 5) return '即将完成'
  const minutes = Math.floor(remain / 60)
  const seconds = Math.round(remain % 60)
  return minutes > 0 ? `预计还需 ${minutes} 分 ${seconds} 秒` : `预计还需 ${seconds} 秒`
})

const modelStateText = computed(() => {
  if (modelState.value === 'downloading') return '加载中'
  if (modelState.value === 'ready') {
    if (!modelBackend.value) return '已就绪'
    const threads = currentModel.value.engine === 'sensevoice' ? ` · ${modelThreads.value} 线程` : ''
    return `已就绪 · ${modelBackend.value}${threads}`
  }
  if (modelState.value === 'error') return '加载失败'
  return '未加载'
})

const fileExt = computed(() => {
  const name = audioFile.value?.name || ''
  const ext = name.split('.').pop() || 'AUDIO'
  return ext.slice(0, 5).toUpperCase()
})

const lines = computed(() => result.value?.lines || [])
const displayRoles = computed(() => {
  if (!result.value) return []
  return [...result.value.roles].sort((a, b) => a.order - b.order)
})

function roleLineCount(id) {
  return result.value?.lines.filter((line) => line.speaker === id).length || 0
}

function roleDuration(id) {
  return result.value?.lines
    .filter((line) => line.speaker === id)
    .reduce((sum, line) => sum + Math.max(0, line.end - line.start), 0) || 0
}

function rolesForExport() {
  return displayRoles.value.map((role) => ({
    ...role,
    lineCount: roleLineCount(role.id),
    duration: roleDuration(role.id)
  }))
}

const filteredLines = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return lines.value
  return lines.value.filter((line) => String(line.text || '').toLowerCase().includes(keyword))
})

const currentLineId = computed(() => {
  if (!result.value || !playing.value) return ''
  const time = currentTime.value
  let match = null
  for (const line of result.value.lines) {
    if (line.start <= time + 0.05) match = line
    if (line.start > time) break
  }
  return match?.id || ''
})

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
    if (saved.language) config.language = saved.language
    config.modelSource = 'remote'
    // 旧版云端配置和 Key 不再使用，顺手清掉
    localStorage.removeItem('hypertools:transcript-api-key')
    sessionStorage.removeItem('hypertools:transcript-api-key')
  } catch {
    // localStorage 里的旧数据坏了就忽略
  }
  configLoaded = true
}

function persistConfig() {
  if (!configLoaded) return
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ language: config.language }))
  } catch {
    // 隐私模式可能禁用存储，不影响本次使用
  }
}

watch(config, persistConfig, { deep: true })
watch([activeRole, query], () => nextTick(resizeAllEditors))

function formatMB(bytes) {
  const value = Number(bytes || 0)
  if (!value) return '0 MB'
  return `${(value / 1024 / 1024).toFixed(value > 100 * 1024 * 1024 ? 0 : 1)} MB`
}

function countSpeakableChars(text) {
  return String(text || '').replace(/[\s，。！？、,.!?;:；：'"“”‘’（）()【】\[\]-]/g, '').length
}

/** 用语音清晰度、语速和句长估算单句识别置信度，供用户判断是否需要校对 */
function estimateLineConfidence(line, quality) {
  const text = String(line.text || '')
  const chars = Math.max(1, countSpeakableChars(text))
  const span = Math.max(0.18, Number(line.end) - Number(line.start))
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length
  const latin = (text.match(/[A-Za-z0-9]/g) || []).length
  const idealRate = cjk >= latin ? 4.2 : 12.5
  const tolerance = cjk >= latin ? 2.4 : 6.5
  const rate = chars / span
  let score = 94

  // 语速明显快于舒适区：连读、吞字和漏识别风险变高
  if (rate > idealRate + 0.8) {
    score -= Math.min(26, ((rate - idealRate) / tolerance) * 18)
  }
  // 极慢或长时间停顿也说明这句的语音证据偏弱
  if (rate < 1.2) score -= Math.min(6, (1.2 - rate) * 5)
  // 语音活跃度低、背景音压过人声时，清晰度下降
  const voiceQuality = Number.isFinite(Number(quality)) ? Number(quality) : 0.4
  if (voiceQuality < 0.35) {
    score -= Math.min(18, ((0.35 - voiceQuality) / 0.35) * 18)
  }
  // 过短的句子缺少上下文，更容易被误判
  if (chars < 4) score -= 6
  else if (chars < 7) score -= 2

  return Math.max(35, Math.min(99, Math.round(score)))
}

function confidenceTone(value) {
  const score = Number(value) || 0
  if (score >= 80) return 'high'
  if (score >= 60) return 'mid'
  return 'low'
}

function modelBaseUrl() {
  // 模型目录：/models/asr/<modelId>/
  return new URL(`${import.meta.env.BASE_URL}models/asr/`, window.location.href).pathname
}

function ortBaseUrl() {
  // Whisper 走 transformers.js，需要它锁定版本的 ORT 运行时
  return new URL(`${import.meta.env.BASE_URL}ort-tx/`, window.location.href).href
}

function ensureAsr(engineId = engineIdForLanguage(config.language)) {
  if (asr && asr.engineId === engineId) return asr
  asr?.terminate()
  asr = new LocalAsr(engineId, {
    onLoadProgress: (info) => {
      modelProgress.value = Math.max(0, Math.min(1, info.progress || 0))
      modelLoaded.value = info.loaded || 0
      modelTotal.value = info.total || currentModel.sizeMB * 1024 * 1024
    },
    onLoadStage: (text) => {
      modelStage.value = text
    },
    onWarning: (message) => {
      modelWarning.value = message
    },
    onTranscribeProgress: (info) => {
      progress.value = Math.max(progress.value, 0.16 + (info.value || 0) * 0.4)
      transcribeIndex.value = info.index || 0
      transcribeTotal.value = info.total || 0
      if (info.total > 1) stageText.value = `本地转写中 · ${info.index}/${info.total}`
    }
  })
  // 切换引擎：旧模型已经释放，把模型卡片重置成待加载
  modelState.value = 'idle'
  modelBackend.value = ''
  modelThreads.value = 1
  modelError.value = ''
  modelWarning.value = ''
  modelStage.value = ''
  modelProgress.value = 0
  modelLoaded.value = 0
  modelTotal.value = findAsrModel(engineId).sizeMB * 1024 * 1024
  return asr
}

async function loadModel(source, { silent = false } = {}) {
  const engineId = engineIdForLanguage(config.language)
  const model = findAsrModel(engineId)
  const runner = ensureAsr(engineId)
  if (!silent) {
    modelState.value = 'downloading'
    modelProgress.value = 0
    modelLoaded.value = 0
    modelTotal.value = model.sizeMB * 1024 * 1024
    modelError.value = ''
    modelWarning.value = ''
    modelStage.value = ''
  }
  try {
    const info = await Promise.race([
      runner.load({
        source,
        modelBaseUrl: modelBaseUrl(),
        ortBaseUrl: ortBaseUrl(),
        modelBytes: model.sizeMB * 1024 * 1024
      }),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('模型加载超时（4 分钟），请检查网络后重试')), 240000)
      })
    ])
    asrSource = info.source
    modelBackend.value = info.backend
    modelThreads.value = Number(info.threads || 1)
    modelState.value = 'ready'
    modelProgress.value = 1
    modelLoaded.value = model.sizeMB * 1024 * 1024
    modelTotal.value = model.sizeMB * 1024 * 1024
    modelError.value = ''
    modelStage.value = ''
    return info
  } catch (loadError) {
    // 超时后把 worker 一并结束，避免下一次重试挂在一个死掉的加载上
    if (/超时/.test(loadError?.message || '')) {
      runner.terminate()
      asr = null
    }
    throw loadError
  }
}

function needsWhisperNotice() {
  return currentModel.value.engine === 'whisper' && !whisperNoticeAccepted.value
}

function openWhisperNotice(action = '') {
  afterWhisperNotice = action
  showWhisperNotice.value = true
}

function onLanguageChange(event) {
  const value = event?.target?.value || config.language
  if (value === 'en' && !whisperNoticeAccepted.value) openWhisperNotice()
}

function acceptWhisperNotice() {
  whisperNoticeAccepted.value = true
  showWhisperNotice.value = false
  const action = afterWhisperNotice
  afterWhisperNotice = ''
  if (action === 'download') downloadModelNow()
  else if (action === 'run') run()
}

function chooseFastEnglish() {
  showWhisperNotice.value = false
  afterWhisperNotice = ''
  whisperNoticeAccepted.value = false
  config.language = 'en-fast'
  notice.value = '已切换到 SenseVoice（快），需要先加载对应模型。'
}

async function downloadModelNow() {
  if (modelState.value === 'downloading') return
  error.value = ''
  try {
    await loadModel(config.modelSource)
    notice.value = `识别模型已就绪${modelBackend.value ? `（${modelBackend.value}）` : ''}，可以开始识别了。`
  } catch (loadError) {
    modelState.value = 'error'
    modelError.value = loadError?.message || '模型加载失败'
    modelProgress.value = 0
  }
}

async function downloadModel() {
  if (needsWhisperNotice()) {
    openWhisperNotice('download')
    return
  }
  await downloadModelNow()
}

async function reloadModel() {
  if (modelState.value === 'downloading') return
  asr?.terminate()
  asr = null
  modelState.value = 'idle'
  modelBackend.value = ''
  modelStage.value = ''
  await downloadModel()
}

// 换语言可能换引擎（英文 Whisper / 其他 SenseVoice）：释放旧模型，避免两个模型同时占内存
watch(() => config.language, (next, previous) => {
  if (!configLoaded || next === previous) return
  if (engineIdForLanguage(next) === engineIdForLanguage(previous)) return
  if (modelState.value === 'downloading') return
  cancelRun()
  asr?.terminate()
  asr = null
  modelState.value = 'idle'
  modelBackend.value = ''
  modelThreads.value = 1
  modelError.value = ''
  modelWarning.value = ''
  modelStage.value = ''
  modelProgress.value = 0
  modelLoaded.value = 0
  modelTotal.value = findAsrModel(engineIdForLanguage(next)).sizeMB * 1024 * 1024
})

function revokeAudioUrl() {
  if (audioUrl.value) URL.revokeObjectURL(audioUrl.value)
  audioUrl.value = ''
}

function resetResult() {
  result.value = null
  activeRole.value = null
  query.value = ''
  error.value = ''
  notice.value = ''
  status.value = 'idle'
  phase.value = 0
  progress.value = 0
  stageText.value = '等待开始'
  transcribeIndex.value = 0
  transcribeTotal.value = 0
}

function onPick(event) {
  const file = event.target.files?.[0]
  if (file) handleFile(file)
  event.target.value = ''
}

function onDrop(event) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) handleFile(file)
}

async function handleFile(rawFile) {
  const file = await resolveReadableFile(rawFile)
  if (!file) {
    error.value = EMPTY_FILE_TIP
    return
  }
  if (!isAudioFile(file)) {
    error.value = `请选择音频文件；视频文件请先转到音频。收到的文件：${describeFile(file)}`
    return
  }
  if (file.size > MAX_BYTES) {
    error.value = '音频超过 300 MB，请先压缩或裁短。'
    return
  }

  cancelRun()
  resetResult()
  revokeAudioUrl()
  audioFile.value = file
  audioUrl.value = URL.createObjectURL(file)
  audioInfo.value = {
    duration: 0,
    sizeMB: (file.size / 1024 / 1024).toFixed(1)
  }

  const duration = await readAudioDuration(audioUrl.value)
  if (duration > 0) {
    audioInfo.value.duration = duration
    if (duration > MAX_DURATION + 1) {
      error.value = `音频约 ${Math.round(duration / 60)} 分钟，超过 30 分钟上限，请先裁短。`
    }
  }
}

function readAudioDuration(url) {
  return new Promise((resolve) => {
    const probe = new Audio()
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      probe.removeAttribute('src')
      probe.load()
      resolve(value || 0)
    }
    probe.preload = 'metadata'
    probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) ? probe.duration : 0)
    probe.onerror = () => finish(0)
    window.setTimeout(() => finish(Number.isFinite(probe.duration) ? probe.duration : 0), 8000)
    probe.src = url
    probe.load()
  })
}

async function decodeAudio(file) {
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) return null
  let context
  try {
    context = new Ctx({ sampleRate: 16000, latencyHint: 'playback' })
    const buffer = await context.decodeAudioData(await file.arrayBuffer())
    const mono = new Float32Array(buffer.length)
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < data.length; i += 1) mono[i] += data[i]
    }
    for (let i = 0; i < mono.length; i += 1) mono[i] /= buffer.numberOfChannels
    return {
      samples: mono,
      sampleRate: buffer.sampleRate,
      duration: buffer.duration
    }
  } catch {
    return null
  } finally {
    try {
      await context?.close()
    } catch {
      // ignore
    }
  }
}

async function run() {
  if (busy.value || !audioFile.value) return
  if (needsWhisperNotice()) {
    openWhisperNotice('run')
    return
  }
  if (modelState.value !== 'ready') {
    error.value = `请先加载识别模型（约 ${currentModel.sizeMB} MB），完成后才能开始。`
    return
  }

  resetResult()
  status.value = 'decoding'
  phase.value = 1
  stageText.value = '解析音频'
  progress.value = 0.03

  abortController = new AbortController()
  const signal = abortController.signal
  let decoded = null
  try {
    decoded = await decodeAudio(audioFile.value)
    if (signal.aborted) return
    if (!decoded) {
      throw new Error('浏览器无法解码这个音频，本地模型需要先拿到 PCM 数据。请换成 MP3、WAV 或 M4A 后重试。')
    }
    audioInfo.value = {
      ...audioInfo.value,
      duration: decoded.duration,
      sampleRate: decoded.sampleRate
    }
    const duration = decoded.duration
    if (!duration || duration > MAX_DURATION + 1) {
      throw new Error('无法读取音频时长，或音频超过 30 分钟上限。')
    }
    audioInfo.value.duration = duration

    const engineId = engineIdForLanguage(config.language)
    if (!asr || !asr.loaded || asr.engineId !== engineId) {
      status.value = 'loadingModel'
      phase.value = 2
      stageText.value = '加载本地模型'
      progress.value = 0.12
      // 页面打开时已在后台预加载，这里只需等它完成
      if (preloadPromise) await preloadPromise.catch(() => {})
      if (!asr || !asr.loaded || asr.engineId !== engineId) {
        // 显式进入“加载中”，让模型卡片显示真实进度，不再静默卡住
        modelState.value = 'downloading'
        modelError.value = ''
        try {
          await loadModel(config.modelSource, { silent: true })
          modelState.value = 'ready'
        } catch (loadError) {
          modelState.value = 'error'
          modelError.value = loadError?.message || '模型加载失败'
          throw loadError
        }
      }
      if (signal.aborted) return
    }

    status.value = 'transcribing'
    phase.value = 2
    stageText.value = '本地转写中'
    progress.value = 0.16
    // Worker 会转移缓冲区，复制一份，按句切分还要用原始 PCM 做 VAD
    const asrSamples = new Float32Array(decoded.samples)
    transcribeIndex.value = 0
    transcribeTotal.value = 0
    transcribeStartedAt.value = Date.now()
    // “英文（快）”复用 SenseVoice，但语言要按英文传给模型
    const asrLanguage = config.language === 'en-fast' ? 'en' : config.language
    const transcript = await asr.transcribe({
      samples: asrSamples,
      sampleRate: decoded.sampleRate,
      language: asrLanguage
    })
    if (signal.aborted) return
    progress.value = 0.86

    status.value = 'splitting'
    phase.value = 3
    stageText.value = '按句切分'
    progress.value = 0.9
    const parsedLines = splitSentences(
      transcript.segments,
      duration,
      detectSpeechSpans(decoded.samples, decoded.sampleRate)
    )
    if (parsedLines.length === 0) throw new Error('转写结果里没有可用的句子。')
    if (parsedLines.length > 1600) throw new Error('句子太多，请裁短音频后重试。')
    parsedLines.forEach((line) => {
      line.speaker = 0
      line.edited = false
      line.confidence = estimateLineConfidence(line, 0.7)
    })
    if (signal.aborted) return

    const timed = Boolean(transcript.hasTimestamps)
    const timingWarning = timed ? '' : '本地模型没有返回逐句时间，句子位置由本地 VAD 按停顿估算。'
    result.value = {
      lines: parsedLines,
      roles: buildRoles(1, parsedLines.map(() => 0), parsedLines),
      confidence: 1,
      duration,
      method: timed ? '本地转写' : '本地转写 · VAD 对齐',
      warning: timingWarning
    }
    activeRole.value = null
    query.value = ''
    progress.value = 1
    status.value = 'done'
    stageText.value = '完成'
    phase.value = 4

    await nextTick()
    resizeAllEditors()
    if (audioEl.value) audioEl.value.currentTime = 0
  } catch (runError) {
    if (runError?.name === 'AbortError' || signal.aborted) {
      status.value = 'idle'
      stageText.value = '已取消'
      return
    }
    error.value = runError?.message || '识别失败'
    status.value = 'error'
    stageText.value = '失败'
  } finally {
    abortController = null
  }
}

function cancelRun() {
  if (abortController) abortController.abort()
  abortController = null
  activeWorker?.terminate()
  activeWorker = null
  // 只取消当前这次转写，保留已加载的模型；否则下次识别又要重新加载
  asr?.cancel()
  if (busy.value) {
    status.value = 'idle'
    phase.value = 0
    progress.value = 0
    stageText.value = '已取消'
  }
}

function roleName(speaker) {
  if (!result.value) return '角色A'
  return result.value.roles.find((role) => role.id === speaker)?.name || `角色${String.fromCharCode(65 + Number(speaker || 0))}`
}

function roleColor(role) {
  return ROLE_COLORS[(role?.order ?? 0) % ROLE_COLORS.length]
}

function roleColorById(id) {
  if (!result.value) return ROLE_COLORS[0]
  const role = result.value.roles.find((item) => item.id === id)
  return roleColor(role)
}

function roleInitial(role) {
  const name = String(role?.name || '')
  if (!name) return String.fromCharCode(65 + (role?.order || 0))
  if (name.startsWith('角色')) return name.slice(2, 3) || 'A'
  return name.slice(0, 1)
}

function renameRole(role, value) {
  role.name = value
}

function normalizeRoleName(role, value) {
  const name = String(value || '').trim()
  role.name = name || role.autoName || `角色${String.fromCharCode(65 + (role.order || 0))}`
}

function changeSpeaker(line, speaker) {
  if (!Number.isFinite(speaker)) return
  line.speaker = speaker
  line.edited = true
  if (activeRole.value !== null && activeRole.value !== speaker) activeRole.value = null
}

function onEditLine(line, event) {
  line.text = event.target.value
  line.edited = true
  resizeEditor(event.target)
}

function resizeEditor(element) {
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${Math.max(22, element.scrollHeight)}px`
}

function resizeAllEditors() {
  pageRoot.value?.querySelectorAll('.tx-edit').forEach((element) => resizeEditor(element))
}

function focusLine(line) {
  if (!audioEl.value) return
  audioEl.value.currentTime = Math.max(0, line.start + 0.02)
  currentTime.value = audioEl.value.currentTime
}

function playFrom(seconds) {
  if (!audioEl.value) return
  audioEl.value.currentTime = Math.max(0, seconds)
  audioEl.value.play().catch(() => {})
}

function onTimeUpdate() {
  currentTime.value = audioEl.value?.currentTime || 0
}

function exportFile(kind) {
  if (!result.value || !audioFile.value) return
  const data = {
    fileName: audioFile.value.name,
    duration: result.value.duration,
    roles: rolesForExport(),
    lines: result.value.lines,
    diarization: { confidence: result.value.confidence }
  }
  const content = kind === 'txt' ? buildTxt(data) : kind === 'srt' ? buildSrt(data) : buildJson(data)
  const mime = kind === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8'
  const base = audioFile.value.name.replace(/\.[^.]+$/, '') || 'transcript'
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${base}-转写稿.${kind}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

onMounted(async () => {
  loadConfig()
  try {
    const engineId = engineIdForLanguage(config.language)
    if (!(await isModelCached(engineId))) return
    modelState.value = 'ready'
    // 页面一打开就在后台把模型加载进内存：用户挑文件的时间够它完成，
    // 点“识别”时不用再等一轮模型解析。
    preloadPromise = loadModel(config.modelSource, { silent: true })
      .catch(() => {
        modelState.value = 'idle'
      })
      .finally(() => {
        preloadPromise = null
      })
  } catch {
    // ignore
  }
})

onBeforeUnmount(() => {
  cancelRun()
  revokeAudioUrl()
  asr?.terminate()
  asr = null
})
</script>

<style scoped>
.tx-engine {
  margin-left: auto;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--text-2);
  padding-top: 4px;
}

.tx-engine-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #35c07a;
  box-shadow: 0 0 0 4px rgba(53, 192, 122, 0.12);
}

.tx-wrap {
  padding-bottom: 8px;
}

.tx-drop {
  min-height: 0;
}

.tx-drop.empty {
  min-height: 190px;
}

.tx-filebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--hover-bg);
}

.tx-filemain {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.tx-filetype {
  flex: none;
  width: 42px;
  height: 34px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.6px;
}

.tx-filetext {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.tx-filetext strong {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tx-filetext span {
  font-size: 11px;
  color: var(--muted);
}

.tx-file-state {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  color: var(--warn-text);
  background: var(--warn-bg);
}

.tx-file-state.ok {
  color: #2f9e64;
  background: rgba(53, 192, 122, 0.14);
}

.tx-audio {
  width: 100%;
  height: 38px;
  margin-top: 10px;
  accent-color: var(--accent);
}

.tx-settings-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--border);
}

.tx-settings-tip {
  font-size: 11px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tx-settings {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 0.3s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.22s ease;
}

.tx-settings.open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.tx-settings-inner {
  min-height: 0;
  overflow: hidden;
}

.tx-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px 14px;
  padding-top: 14px;
}

.tx-span-2 {
  grid-column: span 2;
}

.tx-span-3 {
  grid-column: 1 / -1;
}

.tx-req {
  color: #e05570;
  font-style: normal;
}

.tx-optional {
  color: var(--muted);
  font-weight: 400;
}

.tx-field-hint {
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

.tx-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-2);
  cursor: pointer;
}

.tx-check input {
  accent-color: var(--accent);
}

.tx-prompt {
  height: auto;
  min-height: 62px;
  padding: 9px 10px;
  line-height: 1.55;
  resize: vertical;
}

.tx-privacy {
  margin: 12px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--muted);
}

.tx-model {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
  padding: 13px 14px 12px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--hover-bg);
  transition: border-color 0.2s ease, background 0.2s ease;
}

.tx-model.ready {
  border-color: rgba(53, 192, 122, 0.38);
  background: rgba(53, 192, 122, 0.055);
}

.tx-model.downloading {
  border-color: rgba(47, 107, 255, 0.34);
}

.tx-model.failed {
  border-color: rgba(224, 85, 112, 0.38);
}

.tx-model-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.tx-model-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.tx-model-icon {
  flex: none;
  width: 42px;
  height: 34px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.6px;
}

.tx-model-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.tx-model-tag {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.4;
}

.tx-model-desc {
  margin: 3px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--muted);
}

.tx-model-state {
  flex: none;
  padding-top: 2px;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}

.tx-model-state.ok {
  color: #208a5a;
}

.tx-model-state.bad {
  color: #c0455e;
}

.tx-model-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.8fr) auto;
  gap: 12px;
  align-items: end;
}

.tx-model-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 34px;
}

.tx-model-progress {
  display: flex;
  align-items: center;
  gap: 10px;
}

.tx-model-progress .tx-progress-track {
  flex: 1;
  margin: 0;
}

.tx-model-progress span {
  flex: none;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}

.tx-model-error,
.tx-model-warning,
.tx-model-note {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.6;
}

.tx-model-error {
  color: #c0455e;
}

.tx-model-warning {
  color: #a56a13;
}

.tx-model-note {
  color: var(--muted);
}

.tx-runrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.tx-runnote {
  min-width: 0;
  font-size: 12px;
  line-height: 1.5;
}

.tx-warn {
  color: var(--warn-text);
}

.tx-muted {
  color: var(--muted);
}

.tx-runbtns {
  flex: none;
  display: flex;
  gap: 8px;
}

.tx-notice {
  margin: 10px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--warn-text);
}

.tx-progress-panel {
  padding-bottom: 16px;
}

.tx-progress {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.tx-progress-track {
  height: 6px;
  border-radius: 99px;
  background: var(--hover-bg);
  overflow: hidden;
}

.tx-progress-track i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: linear-gradient(90deg, var(--accent), #67a1ff);
  box-shadow: 0 0 12px var(--accent-line);
  transition: width 0.28s ease;
}

.tx-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
}

.tx-step {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--muted);
}

.tx-step-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1px solid var(--border-strong);
  background: transparent;
}

.tx-step.active {
  color: var(--accent);
}

.tx-step.active .tx-step-dot {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.tx-step.done {
  color: #2f9e64;
}

.tx-step.done .tx-step-dot {
  border-color: #35c07a;
  background: #35c07a;
}

.tx-result-panel {
  padding-bottom: 8px;
}

.tx-result-head {
  align-items: flex-start;
}

.tx-result-head h3 {
  display: block;
}

.tx-stats {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 6px;
  font-size: 11px;
  color: var(--muted);
}

.tx-stat-sep {
  width: 1px;
  height: 10px;
  background: var(--border);
}

.tx-exports {
  display: flex;
  gap: 6px;
}

.tx-banner {
  margin-bottom: 12px;
  padding: 9px 12px;
  border: 1px solid rgba(216, 163, 54, 0.28);
  border-radius: 10px;
  background: rgba(216, 163, 54, 0.09);
  color: var(--warn-text);
  font-size: 11.5px;
  line-height: 1.6;
}

.tx-confidence-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 12px;
  padding: 9px 12px;
  border: 1px solid rgba(90, 128, 220, 0.22);
  border-radius: 10px;
  background: rgba(90, 128, 220, 0.07);
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.65;
}

.tx-confidence-note-mark {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border-radius: 50%;
  background: rgba(90, 128, 220, 0.16);
  color: #5f7fd0;
  font-size: 10px;
  font-weight: 700;
  font-style: italic;
}

.tx-confidence-note strong {
  color: var(--text-2);
  font-weight: 600;
}

.tx-result-body {
  display: grid;
  grid-template-columns: 218px minmax(0, 1fr);
  gap: 14px;
  border-top: 1px solid var(--border);
  padding-top: 14px;
}

.tx-roles {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tx-roles-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 4px;
  font-size: 12px;
  color: var(--text-2);
}

.tx-roles-count {
  font-size: 10.5px;
  color: var(--muted);
  background: var(--hover-bg);
  border-radius: 999px;
  padding: 1px 7px;
}

.tx-role-all {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 9px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-size: 12px;
  color: var(--text-2);
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.tx-role-all:hover,
.tx-role-all.active {
  background: var(--hover-bg);
  border-color: var(--border);
  color: var(--text);
}

.tx-all-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-2);
  opacity: 0.4;
}

.tx-role-num {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--muted);
}

.tx-role {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px;
  border: 1px solid transparent;
  border-left: 3px solid var(--role-color);
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}

.tx-role:hover {
  background: var(--hover-bg);
}

.tx-role.active {
  background: var(--hover-bg);
  border-top-color: var(--border);
  border-right-color: var(--border);
  border-bottom-color: var(--border);
  transform: translateX(1px);
}

.tx-role-avatar {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--role-color) 14%, transparent);
  color: var(--role-color);
  font-size: 12px;
  font-weight: 700;
}

.tx-role-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tx-role-input {
  width: 100%;
  height: 22px;
  padding: 0 3px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  font-family: inherit;
  outline: none;
}

.tx-role-input:hover {
  border-color: var(--border);
}

.tx-role-input:focus {
  border-color: var(--accent-line);
  background: var(--panel);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.tx-role-meta,
.tx-role-sub {
  font-size: 10.5px;
  line-height: 1.3;
  color: var(--muted);
}

.tx-role-sub {
  color: var(--role-color);
  opacity: 0.75;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tx-role-hint {
  margin: 4px 4px 0;
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--muted);
}

.tx-lines-wrap {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tx-lines-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.tx-filter {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.tx-filter-label {
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.tx-filter-count {
  font-size: 10.5px;
  color: var(--muted);
}

.tx-search {
  margin-left: auto;
  width: 180px;
  height: 30px;
}

.tx-lines {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 620px;
  overflow: auto;
  padding-right: 4px;
}

.tx-lines-empty {
  padding: 38px 16px;
  border: 1px dashed var(--border);
  border-radius: 12px;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
}

.tx-line {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 8px 8px 10px;
  border: 1px solid transparent;
  border-left: 2px solid color-mix(in srgb, var(--role-color) 42%, transparent);
  border-radius: 9px;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease;
}

.tx-line:hover {
  background: var(--hover-bg);
}

.tx-line.active {
  border-top-color: var(--border);
  border-right-color: var(--border);
  border-bottom-color: var(--border);
}

.tx-line.now {
  background: color-mix(in srgb, var(--role-color) 7%, transparent);
  border-left-color: var(--role-color);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--role-color) 18%, transparent);
}

.tx-line-side {
  flex: none;
  width: 48px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding-top: 2px;
}

.tx-time {
  font-size: 10px;
  line-height: 1.3;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.tx-play {
  width: 18px;
  height: 18px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.tx-play:hover {
  color: var(--role-color);
  border-color: color-mix(in srgb, var(--role-color) 30%, transparent);
  background: color-mix(in srgb, var(--role-color) 10%, transparent);
}

.tx-line-main {
  flex: 1;
  min-width: 0;
}

.tx-line-head {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 2px;
}

.tx-speaker {
  font-size: 11px;
  font-weight: 600;
  color: var(--role-color);
}

.tx-line-role {
  height: 20px;
  padding: 0 3px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--muted);
  font-size: 9.5px;
  font-family: inherit;
  outline: none;
  opacity: 0;
  transition: opacity 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.tx-line:hover .tx-line-role,
.tx-line-role:focus {
  opacity: 1;
}

.tx-line-role:hover,
.tx-line-role:focus {
  border-color: var(--border);
  color: var(--text-2);
  background: var(--panel);
}

.tx-edited {
  font-size: 9.5px;
  color: var(--muted);
  border: 1px dashed var(--border);
  border-radius: 4px;
  padding: 0 4px;
}

.tx-line-conf {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 9.5px;
  line-height: 1.4;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.tx-line-conf > span {
  font-size: 8.5px;
  opacity: 0.72;
}

.tx-line-conf.high {
  color: #2f9e64;
  background: rgba(53, 192, 122, 0.13);
}

.tx-line-conf.mid {
  color: #a9740f;
  background: rgba(216, 163, 54, 0.14);
}

.tx-line-conf.low {
  color: #cf4444;
  background: rgba(207, 68, 68, 0.12);
}

.tx-edit {
  display: block;
  width: 100%;
  min-height: 22px;
  padding: 1px 2px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.55;
  resize: none;
  overflow: hidden;
  outline: none;
}

.tx-edit:hover {
  border-color: var(--border);
  background: var(--panel);
}

.tx-edit:focus {
  border-color: var(--accent-line);
  background: var(--panel);
  box-shadow: 0 0 0 3px var(--accent-soft);
  resize: vertical;
}

.tx-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 38px 20px;
  border: 1px dashed var(--border);
  border-radius: 16px;
  text-align: center;
  color: var(--muted);
}

.tx-empty-mark {
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 12px;
  letter-spacing: 2px;
  color: var(--accent);
  background: var(--accent-soft);
  border-radius: 7px;
  padding: 4px 9px;
}

.tx-empty p {
  margin: 0;
  max-width: 560px;
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 820px) {
  .tx-engine {
    display: none;
  }

  .tx-result-body {
    grid-template-columns: 1fr;
  }

  .tx-roles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    align-items: start;
  }

  .tx-roles-head,
  .tx-role-all,
  .tx-role-hint {
    grid-column: 1 / -1;
  }

  .tx-role {
    border: 1px solid var(--border);
    border-left: 3px solid var(--role-color);
  }

  .tx-search {
    width: 140px;
  }

  .tx-lines {
    max-height: 520px;
  }
}

@media (max-width: 640px) {
  .tx-grid {
    grid-template-columns: 1fr;
  }

  .tx-span-2,
  .tx-span-3 {
    grid-column: 1;
  }

  .tx-model-row {
    grid-template-columns: 1fr;
  }

  .tx-model-actions {
    justify-content: flex-start;
  }

  .tx-model-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .tx-runrow {
    align-items: flex-start;
    flex-direction: column;
  }

  .tx-runbtns {
    width: 100%;
    justify-content: flex-end;
  }

  .tx-lines-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .tx-search {
    width: 100%;
    margin-left: 0;
  }

  .tx-result-head {
    flex-direction: column;
    gap: 10px;
  }

  .tx-exports {
    align-self: flex-end;
  }
}
/* 单栏布局：不再显示角色侧栏 */
.tx-result-body {
  display: block;
}

.tx-line {
  --role-color: var(--accent);
}

/* 识别遮罩：与“人声分离”的弹窗样式保持一致 */
.tx-mask {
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

.tx-mask-card {
  width: min(420px, 100%);
  padding: 26px 26px 22px;
  border-radius: 18px;
  border: 1px solid var(--border);
  background: var(--panel, #171c26);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  text-align: center;
}

.tx-notice-card {
  width: min(520px, 100%);
  text-align: left;
}

.tx-notice-tag {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  margin-bottom: 12px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  color: #f0b35a;
  font-size: 11.5px;
  font-weight: 600;
}

.tx-notice-title {
  white-space: normal;
  font-size: 17px;
}

.tx-notice-text {
  margin: 12px 0 0;
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-2);
}

.tx-notice-text strong {
  color: var(--text);
  font-weight: 600;
}

.tx-notice-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
}

.tx-spinner {
  width: 34px;
  height: 34px;
  margin: 0 auto 16px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.12);
  border-top-color: #6ea8ff;
  animation: tx-spin 0.9s linear infinite;
}

@keyframes tx-spin {
  to {
    transform: rotate(360deg);
  }
}

.tx-mask-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tx-mask-stage {
  margin-top: 8px;
  min-height: 20px;
  font-size: 12.5px;
  color: var(--text-2);
  line-height: 1.55;
}

.tx-mask-bar {
  position: relative;
  height: 6px;
  margin: 16px 0 10px;
  border-radius: 999px;
  background: var(--hover-bg);
  overflow: hidden;
}

.tx-mask-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #5c8dff, #7ed0ff);
  transition: width 0.25s ease;
}

.tx-mask-bar.pending::after {
  content: '';
  position: absolute;
  top: 0;
  left: -40%;
  width: 40%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(110, 168, 255, 0.85), transparent);
  animation: tx-shimmer 1.1s ease-in-out infinite;
}

@keyframes tx-shimmer {
  0% {
    left: -40%;
  }
  100% {
    left: 100%;
  }
}

.tx-mask-foot {
  display: flex;
  justify-content: center;
  gap: 10px;
  font-size: 12px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

.tx-mask-engine {
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-2);
}

.tx-mask-eta {
  margin-top: 6px;
  font-size: 12px;
  color: var(--accent);
}

.tx-mask-hint {
  margin: 10px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-2);
}

.tx-mask-cancel {
  margin-top: 18px;
}
</style>
