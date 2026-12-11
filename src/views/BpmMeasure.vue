<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="bpm" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>BPM 测量</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">上传音频自动检测节拍速度，也可以跟着拍子点击或敲空格手动测。全部在浏览器里算，文件不出本机。</p>
      </div>
      <div class="engine" :class="engineState.cls" :title="engineState.tip">
        <span class="dot" />
        {{ engineState.text }}
      </div>
    </header>

    <div class="page-body">
      <div class="cv-page">
        <!-- 音频与波形 -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>音频文件 <span class="cv-count">{{ fileName || '未选择' }}</span></h3>
            <span class="cv-hint">支持 MP3 / M4A / WAV / FLAC / OGG，单个文件不超过 10 分钟</span>
          </div>

          <label
            class="cv-drop bpm-drop"
            :class="{ over: dragOver, empty: !audioInfo }"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="onDrop"
          >
            <input class="cv-file-input" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.opus,.aac,.aiff" @change="onPick" />
            <span class="cv-drop-icon">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 16V4m0 0l-4 4m4-4l4 4" />
                <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
              </svg>
            </span>
            <span class="cv-drop-title">{{ audioInfo ? '换一个音频' : '拖入音频，或点击选择' }}</span>
            <span class="cv-drop-sub">基础节拍计算，自动给出 BPM、拍号与拍点位置</span>
          </label>

          <div v-if="audioInfo" class="bpm-player">
            <button class="cv-mini solid" type="button" @click="togglePlay">
              {{ playing ? '暂停' : '播放' }}
            </button>
            <span class="bpm-time">{{ formatTime(playhead) }} / {{ formatTime(audioInfo.duration) }}</span>
            <span class="bpm-meta">{{ audioInfo.channels === 2 ? '立体声' : '单声道' }} · {{ audioInfo.sizeMB }} MB</span>
          </div>

          <div v-if="audioInfo && !manualMode" class="bpm-wave-wrap">
            <canvas ref="canvas" class="bpm-wave" @click="onSeek" />
          </div>

          <p v-if="error" class="cv-job-error">{{ error }}</p>
        </section>

        <!-- 检测结果 -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>检测结果</h3>
            <span class="cv-hint">{{ statusText }}</span>
          </div>

          <div v-if="status === 'analyzing'" class="bpm-ai">
            <div class="bpm-ai-track">
              <i :style="{ width: (aiProgress > 0 ? aiProgress * 100 : 8) + '%' }" />
            </div>
            <span class="bpm-ai-text">{{ aiStage || '准备计算节拍' }}{{ aiProgress > 0 ? ' · ' + Math.round(aiProgress * 100) + '%' : '' }}</span>
          </div>

          <div v-if="analysisNote" class="bpm-note">{{ analysisNote }}</div>

          <div class="bpm-result" :class="{ empty: !result }">
            <div class="bpm-hero">
              <span class="bpm-value">{{ result ? (result.bpm * activeRate).toFixed(1) : '--' }}</span>
              <span class="bpm-unit">BPM</span>
              <span v-if="result && activeRate !== 1" class="bpm-base">{{ result.bpm.toFixed(1) }} × {{ activeRate }}</span>
            </div>
            <div class="bpm-side">
              <div class="bpm-line">
                <span class="k">首拍位置</span>
                <span class="v">{{ result ? result.offset.toFixed(2) + ' s' : '—' }}</span>
              </div>
              <div class="bpm-line">
                <span class="k">每拍间隔</span>
                <span class="v">{{ result ? (60000 / (result.bpm * activeRate)).toFixed(0) + ' ms' : '—' }}</span>
              </div>
              <div class="bpm-line">
                <span class="k">拍号</span>
                <span class="v">{{ result ? meterText : '—' }}</span>
              </div>
              <div class="bpm-line">
                <span class="k">整段拍数</span>
                <span class="v">{{ result ? Math.round(result.beats.length * activeRate) + ' 拍' : '—' }}</span>
              </div>
              <div class="bpm-conf">
                <span class="k">把握度</span>
                <div class="bpm-conf-bar"><i :style="{ width: (result ? result.confidence * 100 : 0) + '%' }" /></div>
                <span class="v">{{ result ? Math.round(result.confidence * 100) + '%' : '—' }}</span>
              </div>
            </div>
          </div>

          <div v-if="result" class="bpm-cands">
            <span class="bpm-cands-label">候选</span>
            <button
              v-for="c in candidates"
              :key="c.rate"
              class="cv-chip bpm-cand"
              :class="{ active: c.rate === activeRate }"
              type="button"
              @click="pickRate(c.rate)"
            >
              <span class="cv-chip-label">{{ c.bpm.toFixed(1) }} BPM</span>
              <span class="bpm-cand-sub">{{ c.label }}</span>
            </button>
          </div>

          <div v-if="result" class="bpm-cands bpm-meter">
            <span class="bpm-cands-label">拍号</span>
            <button
              v-for="m in METER_OPTIONS"
              :key="m.bar"
              class="cv-chip bpm-cand meter-chip"
              :class="{ active: m.bar === meterBar }"
              type="button"
              @click="setMeter(m.bar)"
            >
              <span class="cv-chip-label">{{ m.label }}</span>
              <span class="bpm-cand-sub">{{ m.bar }} 拍 / 小节</span>
            </button>
          </div>

          <div v-if="result" class="cv-actions">
            <span class="cv-sum">如 BPM 超出范围，请按照当前拍数成倍换算；半拍/双拍不准时点上面的候选切换。</span>
            <button class="cv-btn" type="button" @click="rerun">重新检测</button>
          </div>
        </section>

        <!-- 节拍器 -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>节拍器</h3>
            <span class="cv-hint">播放时按当前 BPM 和拍号打拍，每小节第一拍重音；开启时歌曲自动压低，方便听清拍点</span>
          </div>

          <div class="metro-row">
            <button
              class="cv-switch"
              :class="{ on: metronomeOn }"
              type="button"
              :disabled="!tempoAvailable"
              :title="tempoAvailable ? '开关节拍器' : '先检测 BPM 或开启手动模式'"
              @click="toggleMetronome"
            >
              <span class="knob" />
            </button>
            <div class="metro-main">
              <div class="metro-tempo">{{ metroTempoText }}</div>
              <div class="metro-sub">{{ metroSubText }}</div>
            </div>
            <label class="metro-vol">
              <span>音量</span>
              <input v-model.number="metroVolume" type="range" min="0" max="1" step="0.05" @input="onVolumeInput" />
            </label>
            <label class="metro-duck">
              <input v-model="duckMusic" type="checkbox" @change="onDuckChange" />
              压低歌曲
            </label>
            <span class="metro-state" :class="{ live: metronomeOn && playing }">{{ metroStateText }}</span>
          </div>
        </section>

        <!-- 手动点按 -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>手动点按</h3>
            <span class="cv-hint">跟着节拍连续点击或敲空格，取最近 8 次的平均间隔</span>
          </div>

          <div class="tap-wrap">
            <button class="tap-pad" type="button" @pointerdown.prevent="tap">
              <span class="tap-bpm">{{ tapBpm ? tapBpm.toFixed(1) : '--' }}</span>
              <span class="tap-unit">BPM</span>
              <span class="tap-tip">点击 / 空格</span>
            </button>
            <div class="tap-side">
              <div class="bpm-line">
                <span class="k">已点击</span>
                <span class="v">{{ taps.length }} 次</span>
              </div>
              <div class="bpm-line">
                <span class="k">平均间隔</span>
                <span class="v">{{ tapInterval ? tapInterval.toFixed(0) + ' ms' : '—' }}</span>
              </div>
              <div class="bpm-line">
                <span class="k">稳定度</span>
                <span class="v">{{ tapStability ? tapStability + '%' : '—' }}</span>
              </div>
              <button class="cv-mini" type="button" :disabled="!taps.length" @click="resetTap">重置</button>
            </div>
          </div>
        </section>

        <!-- 手动分段（变速曲） -->
        <section class="cv-panel">
          <div class="cv-head">
            <h3>手动分段 <span class="cv-count">变速曲</span></h3>
            <div class="manual-toggle">
              <span>手动模式</span>
              <button
                class="cv-switch"
                :class="{ on: manualMode }"
                type="button"
                :disabled="!audioInfo"
                @click="toggleManualMode"
              >
                <span class="knob" />
              </button>
            </div>
          </div>

          <p v-if="!audioInfo" class="manual-empty">先上传音频，再按鼓点把整首切成若干大段，逐段调 BPM。</p>

          <template v-else>
            <div v-if="manualMode" class="manual-body">
              <div class="manual-toolbar">
                <button class="cv-mini solid" type="button" @click="addSegment">在播放头处分段</button>
                <button class="cv-mini" type="button" @click="resetSegments">按检测结果重置</button>
                <span class="manual-status">
                  选中第 {{ selectedSeg + 1 }} 段 ·
                  {{ segments.length }} 段
                  <template v-if="specState === 'loading'"> · 频谱图生成中 {{ Math.round(specProgress * 100) }}%</template>
                  <template v-else-if="specState === 'error'"> · 频谱图生成失败</template>
                </span>
              </div>

              <div class="bpm-wave-wrap manual-wrap">
                <canvas
                  ref="manualCanvas"
                  class="manual-canvas"
                  @pointerdown="onManualDown"
                  @pointermove="onManualMove"
                  @pointerup="onManualUp"
                  @pointercancel="onManualUp"
                />
              </div>

              <div class="seg-list">
                <div
                  v-for="(seg, i) in segments"
                  :key="seg.id"
                  class="seg-row"
                  :class="{ active: i === selectedSeg }"
                  @click="selectSegment(i)"
                >
                  <span class="seg-index">{{ i + 1 }}</span>
                  <span class="seg-range">{{ formatTime(seg.start) }} – {{ formatTime(seg.end) }}</span>
                  <label class="seg-field">
                    <span>BPM</span>
                    <input
                      v-model.number="seg.bpm"
                      type="number"
                      min="20"
                      max="1200"
                      step="0.1"
                      @change="onSegmentChange"
                      @click.stop
                    />
                  </label>
                  <label class="seg-field">
                    <span>拍号</span>
                    <select v-model.number="seg.bar" @change="onSegmentChange" @click.stop>
                      <option v-for="m in METER_OPTIONS" :key="m.bar" :value="m.bar">{{ m.label }}</option>
                    </select>
                  </label>
                  <label class="seg-field">
                    <span>首拍偏移</span>
                    <input
                      v-model.number="seg.offsetMs"
                      type="number"
                      step="10"
                      @change="onSegmentChange"
                      @click.stop
                    />
                    <em>ms</em>
                  </label>
                  <span class="seg-tail">
                    <button class="cv-mini" type="button" @click.stop="seekSegment(i)">定位</button>
                    <button
                      class="cv-mini"
                      type="button"
                      :disabled="segments.length === 1"
                      @click.stop="removeSegment(i)"
                    >
                      并入上一段
                    </button>
                  </span>
                </div>
              </div>

              <p class="manual-note">
                拖动图上的分界线可调整段落，拖动播放头定位。点击频谱图上的低频亮块（底鼓）附近，再点“在播放头处分段”，新的一段从该点起单独计拍；每段可单独调 BPM、拍号和首拍偏移。
              </p>
            </div>
            <p v-else class="manual-empty">
              开启后显示波形 + 频谱图，按鼓点切段并逐段设置 BPM / 拍号；节拍器播放时会自动按当前段换速。
            </p>
          </template>
        </section>

        <p class="bpm-foot">测算不一定准确，最好的方法是跟着歌曲打拍，随后选择最相近的一个 BPM，即为本歌曲的 BPM。如果乐曲 BPM 过高，像 Selfmade Disaster 的雷霆 462 BPM，点按可能不会太准，请酌情分析。</p>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import ToolIcon from '../components/ToolIcon.vue'
import { detectBpm } from '../lib/bpmDetect'
import { sameOriginWorkerUrl } from '../lib/workerUrl'
import spectrogramWorkerUrl from '../workers/spectrogram.worker.js?worker&url'

const MAX_SECONDS = 600
const TAP_WINDOW = 8
// 拍号选项：显示拍号 + 每小节拍数；6 拍按 6/8 记（BPM 仍按检测到的单拍算）
const METER_OPTIONS = [
  { bar: 2, label: '2/4' },
  { bar: 3, label: '3/4' },
  { bar: 4, label: '4/4' },
  { bar: 6, label: '6/8' }
]

const dragOver = ref(false)
const fileName = ref('')
const audioInfo = ref(null)
const error = ref('')
const status = ref('idle') // idle | decoding | analyzing | ready | error
const result = shallowRef(null)
const activeRate = ref(1)
const meterBar = ref(4)
const playhead = ref(0)
const playing = ref(false)
const aiStage = ref('')
const aiProgress = ref(0)
const analysisNote = ref('')

const canvas = ref(null)
const bufferRef = shallowRef(null)
const peaksRef = shallowRef(null)

let audioCtx = null
let sourceNode = null
let rafId = 0
let playStartedAt = 0
let playOffset = 0

/* 音频总线：歌曲与节拍器分开走，最后经限幅器输出，避免爆音 */
let musicGain = null
let clickBus = null
let outputLimiter = null
let clickNoiseBuffer = null
const MUSIC_DUCK = 0.55

function ensureAudioGraph() {
  if (!audioCtx) audioCtx = new AudioContext()
  if (musicGain) return
  musicGain = audioCtx.createGain()
  musicGain.gain.value = 1
  clickBus = audioCtx.createGain()
  clickBus.gain.value = 1
  outputLimiter = audioCtx.createDynamicsCompressor()
  outputLimiter.threshold.value = -1
  outputLimiter.knee.value = 0
  outputLimiter.ratio.value = 10
  outputLimiter.attack.value = 0.001
  outputLimiter.release.value = 0.04
  musicGain.connect(outputLimiter)
  clickBus.connect(outputLimiter)
  outputLimiter.connect(audioCtx.destination)
}

/** 开节拍器时把歌曲压低一点，让拍点从密集伴奏里冒出来 */
function setMusicDuck(duck) {
  if (!musicGain) return
  const g = musicGain.gain
  const now = audioCtx.currentTime
  g.cancelScheduledValues(now)
  g.setTargetAtTime(duck ? MUSIC_DUCK : 1, now, 0.06)
}

const taps = ref([])
const tapBpm = ref(0)
const tapInterval = ref(0)
const tapStability = ref(0)

/* ---------- 节拍器 ---------- */
const metronomeOn = ref(false)
const metroVolume = ref(0.8)
const duckMusic = ref(true)

/* ---------- 手动分段 ---------- */
const manualMode = ref(false)
const segments = ref([])
const selectedSeg = ref(0)
const manualCanvas = ref(null)
const specState = ref('idle') // idle | loading | ready | error
const specProgress = ref(0)
const specError = ref('')

let manualStatic = null
let manualPeaks = null
let manualWidth = 0
let manualHeight = 220
let specWorker = null
let specImageCanvas = null
let segSeq = 0

const engineState = computed(() => {
  if (status.value === 'decoding') return { cls: 'loading', text: '读取音频中…', tip: '正在解码文件' }
  if (status.value === 'analyzing') {
    const progress = aiProgress.value > 0 ? ` ${Math.round(aiProgress.value * 100)}%` : ''
    return { cls: 'loading', text: `${aiStage.value || '基础计算中'}${progress}…`, tip: '在本机计算起音包络和自相关，不会上传音频' }
  }
  if (status.value === 'error') return { cls: 'error', text: '检测失败', tip: error.value }
  if (status.value === 'ready') {
    return { cls: 'ready', text: '基础计算', tip: analysisNote.value || 'BPM 已计算完成' }
  }
  return { cls: 'idle', text: '等待音频', tip: '上传音频后自动检测' }
})

const statusText = computed(() => {
  if (status.value === 'decoding') return '解码中'
  if (status.value === 'analyzing') {
    const progress = aiProgress.value > 0 ? ` ${Math.round(aiProgress.value * 100)}%` : ''
    return `${aiStage.value || '基础计算中'}${progress}`
  }
  if (status.value === 'error') return '失败'
  if (result.value) {
    const eff = result.value.bpm * activeRate.value
    return `基础计算 · 主拍 ${result.value.bpm.toFixed(1)} BPM · ${activeRate.value}× = ${eff.toFixed(1)} BPM`
  }
  return '尚未检测'
})

const candidates = computed(() => {
  if (!result.value) return []
  const base = result.value.bpm
  const list = [{ rate: 1, bpm: base, label: '主拍' }]
  const bar = meterBar.value
  const add = (rate, label) => {
    if (list.some((c) => Math.abs(c.rate - rate) < 1e-6)) return
    const bpm = base * rate
    if (bpm < 20 || bpm > 1200) return
    list.push({ rate, bpm, label })
  }
  // 按拍数成倍：只有拍与拍之间确实存在重音（细分支持度够高）才给，
  // 这样速核 115.5 × 4 = 462 会出候选，而普通 120 BPM 不会冒出 480
  if (bar > 1) {
    const support = result.value.subdiv?.[bar] ?? 0
    if (support >= 0.4 && base * bar > 210) add(bar, `按拍数 ×${bar}`)
  }
  add(2, '双拍 ×2')
  add(0.5, '半拍 ×½')
  if (base > 210) add(0.25, '四分之一 ×¼')
  return list
})

const meterText = computed(() => {
  const label = METER_OPTIONS.find((m) => m.bar === meterBar.value)?.label || `${meterBar.value}/4`
  return `${label} · 每小节 ${meterBar.value} 拍`
})

const selectedSegment = computed(() => segments.value[selectedSeg.value] || null)

const activeSegmentIndex = computed(() => {
  if (!segments.value.length) return -1
  const t = playhead.value
  for (let i = 0; i < segments.value.length; i++) {
    const s = segments.value[i]
    if (t >= s.start - 1e-6 && t < s.end) return i
  }
  return segments.value.length - 1
})

const tempoAvailable = computed(
  () => !!result.value || (manualMode.value && segments.value.length > 0)
)

const metroTempoText = computed(() => {
  if (manualMode.value && segments.value.length) {
    const seg = segments.value[activeSegmentIndex.value] || segments.value[0]
    const label = METER_OPTIONS.find((m) => m.bar === seg.bar)?.label || `${seg.bar}/4`
    return `第 ${activeSegmentIndex.value + 1} 段 · ${Number(seg.bpm || 0).toFixed(1)} BPM · ${label}`
  }
  if (result.value) {
    const label = METER_OPTIONS.find((m) => m.bar === meterBar.value)?.label || `${meterBar.value}/4`
    return `${(result.value.bpm * activeRate.value).toFixed(1)} BPM · ${label}`
  }
  return '尚未检测 BPM'
})

const metroSubText = computed(() => {
  if (manualMode.value && segments.value.length) {
    const seg = segments.value[activeSegmentIndex.value] || segments.value[0]
    return `按分段自动换速 · 每拍 ${(60000 / (seg.bpm || 1)).toFixed(0)} ms`
  }
  if (result.value) {
    return `从 ${result.value.offset.toFixed(2)}s 起拍 · 每拍 ${(60000 / (result.value.bpm * activeRate.value)).toFixed(0)} ms`
  }
  return '检测出 BPM 后自动同步'
})

const metroStateText = computed(() => {
  if (!tempoAvailable.value) return '待检测'
  if (!metronomeOn.value) return '已关闭'
  return playing.value ? '打拍中' : '播放时响'
})

function setMeter(bar) {
  meterBar.value = bar
  if (!candidates.value.some((c) => c.rate === activeRate.value)) activeRate.value = 1
  draw()
  if (playing.value && metronomeOn.value) resetMetroSchedule()
}

function showError(text) {
  error.value = text
  status.value = 'error'
}

function formatTime(sec) {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  const rest = s - m * 60
  return `${m}:${rest.toFixed(1).padStart(4, '0')}`
}

function isAudio(file) {
  return file.type.startsWith('audio/') || /\.(mp3|m4a|wav|flac|ogg|oga|opus|aac|aiff|aif|wma)$/i.test(file.name)
}

/* ---------- 基础节拍计算 ---------- */

function onPick(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) loadFile(file)
}

function onDrop(event) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  if (!isAudio(file)) {
    showError('只支持音频文件，视频请先在「音频转换」里抽出音轨')
    return
  }
  loadFile(file)
}

async function loadFile(file) {
  if (!isAudio(file)) {
    showError('只支持音频文件')
    return
  }
  stopPlay()
  clearSpectrogram()
  manualMode.value = false
  segments.value = []
  selectedSeg.value = 0
  result.value = null
  activeRate.value = 1
  error.value = ''
  status.value = 'decoding'
  fileName.value = file.name

  try {
    if (!audioCtx) audioCtx = new AudioContext()
    const arrayBuffer = await file.arrayBuffer()
    const buffer = await audioCtx.decodeAudioData(arrayBuffer)
    if (buffer.duration > MAX_SECONDS) {
      throw new Error(`音频 ${(buffer.duration / 60).toFixed(1)} 分钟，超过 10 分钟上限`)
    }
    bufferRef.value = buffer
    peaksRef.value = null
    audioInfo.value = {
      duration: buffer.duration,
      channels: buffer.numberOfChannels,
      sizeMB: (file.size / 1048576).toFixed(1)
    }
    playhead.value = 0
    await nextTick()
    await analyze()
  } catch (err) {
    showError(err?.message || '音频解码失败')
  }
}

async function analyze() {
  const buffer = bufferRef.value
  if (!buffer) return
  status.value = 'analyzing'
  error.value = ''
  analysisNote.value = ''
  aiStage.value = '计算起音包络'
  aiProgress.value = 0
  await new Promise((r) => setTimeout(r, 30))
  try {
    aiStage.value = '自相关匹配节拍'
    const next = detectBpm(buffer)
    if (!next || !next.bpm) throw new Error('没有检测到稳定的节拍，请换一段鼓点更清晰的音频')
    result.value = { ...next, source: 'basic', env: null, fps: 50 }
    activeRate.value = 1
    meterBar.value = next.beatsPerBar || 4
    analysisNote.value = `基础计算 · 起音包络 + 梳状自相关 · 置信度 ${Math.round((next.confidence || 0) * 100)}%`
    status.value = 'ready'
    await nextTick()
    buildPeaks()
    draw()
  } catch (err) {
    showError(err?.message || '检测失败')
  } finally {
    aiStage.value = ''
    aiProgress.value = 0
  }
}

function rerun() {
  analyze()
}

function pickRate(rate) {
  activeRate.value = rate
  draw()
  if (playing.value && metronomeOn.value) resetMetroSchedule()
}

function buildPeaks() {
  const buffer = bufferRef.value
  const el = canvas.value
  if (!buffer || !el) return
  const width = Math.max(300, el.clientWidth)
  const dpr = window.devicePixelRatio || 1
  const height = 110
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  el.style.height = `${height}px`

  const data = buffer.getChannelData(0)
  const bucket = Math.max(1, Math.floor(data.length / (width * dpr)))
  const peaks = new Float32Array(Math.round(width * dpr))
  for (let i = 0; i < peaks.length; i++) {
    let max = 0
    const start = i * bucket
    for (let j = 0; j < bucket; j++) {
      const v = Math.abs(data[start + j] || 0)
      if (v > max) max = v
    }
    peaks[i] = max
  }
  peaksRef.value = peaks
}

function draw() {
  const el = canvas.value
  const peaks = peaksRef.value
  if (!el || !peaks) return
  const dpr = window.devicePixelRatio || 1
  const ctx = el.getContext('2d')
  const w = el.width
  const h = el.height
  ctx.clearRect(0, 0, w, h)

  const accent = getComputedStyle(el).getPropertyValue('--accent') || '#3b82f6'
  const border = getComputedStyle(el).getPropertyValue('--border-strong') || 'rgba(0,0,0,.2)'
  const duration = audioInfo.value?.duration || 1

  // 波形：按列画竖条，观感更接近常见的音频波形
  ctx.strokeStyle = border
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 1
  for (let i = 0; i < peaks.length; i++) {
    const amp = Math.max(1, peaks[i] * (h / 2 - 4))
    ctx.beginPath()
    ctx.moveTo(i + 0.5, h / 2 - amp)
    ctx.lineTo(i + 0.5, h / 2 + amp)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // 节拍线：普通拍细线，小节首拍加粗加深
  const res = result.value
  if (res) {
    const rate = activeRate.value
    const bpm = res.bpm * rate
    const period = 60 / bpm
    const bar = meterBar.value
    // 基础计算给的是等间隔拍点，直接按网格画线
    const times = []
    for (let t = res.offset; t <= duration; t += period) times.push(t)
    const stepPx = (period / duration) * w
    const onlyBars = stepPx < 4
    ctx.strokeStyle = accent
    ctx.lineWidth = Math.max(1, dpr)
    for (let idx = 0; idx < times.length; idx++) {
      const t = times[idx]
      const isBar = idx % bar === 0
      if (onlyBars && !isBar) continue
      const x = (t / duration) * w
      ctx.globalAlpha = isBar ? 0.95 : 0.4
      ctx.lineWidth = isBar ? Math.max(1.6, dpr * 1.4) : Math.max(1, dpr)
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  // 播放头
  ctx.fillStyle = accent
  const px = (playhead.value / duration) * w
  ctx.fillRect(Math.max(0, Math.min(w - 2, px)), 0, 2, h)
}

function startPlay() {
  const buffer = bufferRef.value
  if (!buffer) return
  ensureAudioGraph()
  if (audioCtx.state === 'suspended') audioCtx.resume()
  setMusicDuck(metronomeOn.value && duckMusic.value)
  const start = playhead.value >= audioInfo.value.duration - 0.05 ? 0 : playhead.value
  sourceNode = audioCtx.createBufferSource()
  sourceNode.buffer = buffer
  sourceNode.connect(musicGain)
  sourceNode.onended = () => {
    if (!playing.value) return
    playing.value = false
    stopMetroTimer()
    playhead.value = audioInfo.value.duration
    draw()
  }
  sourceNode.start(0, start)
  playStartedAt = audioCtx.currentTime
  playOffset = start
  playing.value = true
  if (metronomeOn.value) resetMetroSchedule()
  const tick = () => {
    if (!playing.value) return
    playhead.value = Math.min(audioInfo.value.duration, playOffset + (audioCtx.currentTime - playStartedAt))
    if (manualMode.value) drawManual()
    else draw()
    rafId = requestAnimationFrame(tick)
  }
  cancelAnimationFrame(rafId)
  rafId = requestAnimationFrame(tick)
}

function stopPlay() {
  stopMetroTimer()
  setMusicDuck(false)
  if (sourceNode) {
    try {
      sourceNode.onended = null
      sourceNode.stop()
    } catch {}
    sourceNode = null
  }
  playing.value = false
  cancelAnimationFrame(rafId)
}

function togglePlay() {
  if (playing.value) {
    stopPlay()
    draw()
  } else {
    startPlay()
  }
}

function seekToTime(t) {
  if (!audioInfo.value) return
  const wasPlaying = playing.value
  stopPlay()
  playhead.value = Math.max(0, Math.min(audioInfo.value.duration, t))
  if (manualMode.value) drawManual()
  else draw()
  if (wasPlaying) startPlay()
}

function onSeek(event) {
  const el = canvas.value
  if (!el || !audioInfo.value) return
  const rect = el.getBoundingClientRect()
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  seekToTime(ratio * audioInfo.value.duration)
}

/* ---------- 节拍器调度 ---------- */

let metroTimer = 0
let metroNextSong = null

/** 收集 [t0, t1) 内所有拍点；手动模式按分段换速，每段第一拍为重音 */
function collectBeatTimes(t0, t1) {
  const out = []
  if (t1 <= t0) return out
  if (manualMode.value && segments.value.length) {
    for (const seg of segments.value) {
      if (seg.end <= t0 || seg.start >= t1) continue
      const bpm = Number(seg.bpm) || 120
      const period = 60 / bpm
      if (!(period > 0.01)) continue
      const phase = (Number(seg.offsetMs) || 0) / 1000
      const origin = seg.start + phase
      let k = Math.ceil((Math.max(t0, origin) - origin) / period)
      if (k < 0) k = 0
      for (let t = origin + k * period; t < Math.min(seg.end, t1); t += period, k++) {
        if (t >= t0 && t >= seg.start) out.push({ time: t, accent: k % (seg.bar || 4) === 0 })
      }
    }
    out.sort((a, b) => a.time - b.time)
    return out
  }
  if (!result.value) return out
  const res = result.value
  const rate = activeRate.value
  const period = 60 / (res.bpm * rate)
  if (!(period > 0.01)) return out
  const origin = res.offset
  let k = Math.ceil((Math.max(t0, origin) - origin) / period)
  if (k < 0) k = 0
  for (let t = origin + k * period; t < t1; t += period, k++) {
    if (t >= t0 && t >= 0) out.push({ time: t, accent: k % meterBar.value === 0 })
  }
  return out
}

function getClickNoiseBuffer() {
  if (clickNoiseBuffer) return clickNoiseBuffer
  const len = Math.max(32, Math.round(audioCtx.sampleRate * 0.008))
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < len; i++) {
    const decay = Math.exp(-i / (len * 0.28))
    data[i] = (Math.random() * 2 - 1) * decay
  }
  clickNoiseBuffer = buffer
  return buffer
}

/** 木质点击：低频“木身”+ 高频短促“敲击”+ 极短噪声擦击，保证在吵闹伴奏里也能听清 */
function playClick(when, accent) {
  if (!audioCtx) return
  ensureAudioGraph()
  const t = Math.max(audioCtx.currentTime + 0.002, when)
  if (t > audioCtx.currentTime + 0.4) return
  const vol = metroVolume.value
  if (vol <= 0) return

  const body = audioCtx.createOscillator()
  body.type = 'triangle'
  body.frequency.setValueAtTime(accent ? 430 : 320, t)
  const bodyGain = audioCtx.createGain()
  const amp = (accent ? 0.52 : 0.34) * vol
  bodyGain.gain.setValueAtTime(0.0001, t)
  bodyGain.gain.exponentialRampToValueAtTime(amp, t + 0.002)
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06)
  body.connect(bodyGain).connect(clickBus)
  body.start(t)
  body.stop(t + 0.07)

  const tick = audioCtx.createOscillator()
  tick.type = 'sine'
  tick.frequency.setValueAtTime(accent ? 2450 : 2050, t)
  const tickGain = audioCtx.createGain()
  tickGain.gain.setValueAtTime(0.0001, t)
  tickGain.gain.exponentialRampToValueAtTime((accent ? 0.3 : 0.2) * vol, t + 0.001)
  tickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.016)
  tick.connect(tickGain).connect(clickBus)
  tick.start(t)
  tick.stop(t + 0.018)

  const noise = audioCtx.createBufferSource()
  noise.buffer = getClickNoiseBuffer()
  const noiseHp = audioCtx.createBiquadFilter()
  noiseHp.type = 'highpass'
  noiseHp.frequency.value = 2600
  const noiseGain = audioCtx.createGain()
  noiseGain.gain.setValueAtTime(0.0001, t)
  noiseGain.gain.exponentialRampToValueAtTime((accent ? 0.18 : 0.1) * vol, t + 0.001)
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.006)
  noise.connect(noiseHp).connect(noiseGain).connect(clickBus)
  noise.start(t)
  noise.stop(t + 0.008)
}

function stopMetroTimer() {
  if (metroTimer) {
    clearInterval(metroTimer)
    metroTimer = 0
  }
  metroNextSong = null
}

function resetMetroSchedule() {
  if (!playing.value || !metronomeOn.value) return
  metroNextSong = playOffset - 0.02
  if (!metroTimer) {
    metroTimer = window.setInterval(scheduleMetro, 20)
  }
  scheduleMetro()
}

function scheduleMetro() {
  if (!playing.value || !metronomeOn.value || !audioCtx) return
  const horizonSong = playOffset + (audioCtx.currentTime + 0.16 - playStartedAt)
  const from = Math.max(playOffset - 0.02, metroNextSong ?? playOffset - 0.02)
  const beats = collectBeatTimes(from, horizonSong)
  for (const beat of beats) {
    const when = playStartedAt + (beat.time - playOffset)
    if (when >= audioCtx.currentTime - 0.03) playClick(when, beat.accent)
  }
  metroNextSong = horizonSong
}

function toggleMetronome() {
  if (!tempoAvailable.value) return
  metronomeOn.value = !metronomeOn.value
  if (metronomeOn.value && playing.value) {
    setMusicDuck(duckMusic.value)
    resetMetroSchedule()
  } else {
    stopMetroTimer()
    if (playing.value) setMusicDuck(false)
  }
}

function onDuckChange() {
  if (playing.value) setMusicDuck(metronomeOn.value && duckMusic.value)
}

function onVolumeInput() {
  // 已排入队列的点击保持原音量，后续点击使用新值
}

/* ---------- 手动点按 ---------- */

function tap() {
  const now = performance.now()
  const last = taps.value[taps.value.length - 1]
  if (last && now - last > 4000) taps.value = []
  taps.value = [...taps.value, now].slice(-(TAP_WINDOW + 1))
  computeTap()
  if (last && now - last < 2500) {
    tapFlash()
  }
}

function computeTap() {
  const list = taps.value
  if (list.length < 2) {
    tapBpm.value = 0
    tapInterval.value = 0
    tapStability.value = 0
    return
  }
  const intervals = []
  for (let i = 1; i < list.length; i++) intervals.push(list[i] - list[i - 1])
  const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length
  tapInterval.value = mean
  tapBpm.value = 60_000 / mean
  const dev = intervals.reduce((a, b) => a + Math.abs(b - mean), 0) / intervals.length
  tapStability.value = Math.max(0, Math.round(100 - (dev / mean) * 100))
}

function tapFlash() {
  // 通过 class 触发一次按压反馈（不额外引入状态）
  const pad = document.querySelector('.tap-pad')
  if (!pad) return
  pad.classList.add('hit')
  window.setTimeout(() => pad.classList.remove('hit'), 160)
}

function resetTap() {
  taps.value = []
  computeTap()
}

/* ---------- 手动分段 ---------- */

const M_WAVE_TOP = 8
const M_WAVE_BOTTOM = 66
const M_SPEC_TOP = 74
const M_SPEC_H = 128
const M_HEIGHT = 218

let manualDrag = null

function toggleManualMode() {
  if (!audioInfo.value) return
  manualMode.value = !manualMode.value
  if (manualMode.value) {
    if (!segments.value.length) resetSegments()
    nextTick(() => {
      ensureManualCanvas()
      buildManualPeaks()
      rebuildManualStatic()
      drawManual()
    })
    ensureSpectrogram()
  } else {
    manualDrag = null
    nextTick(() => {
      buildPeaks()
      draw()
    })
  }
  if (playing.value && metronomeOn.value) resetMetroSchedule()
}

function resetSegments() {
  if (!audioInfo.value) return
  const bpm = result.value ? result.value.bpm * activeRate.value : 120
  const bar = result.value ? meterBar.value : 4
  segments.value = [
    { id: ++segSeq, start: 0, end: audioInfo.value.duration, bpm, bar, offsetMs: 0 }
  ]
  selectedSeg.value = 0
  if (manualMode.value) {
    rebuildManualStatic()
    drawManual()
  }
}

function findSegmentIndex(t) {
  for (let i = 0; i < segments.value.length; i++) {
    const s = segments.value[i]
    if (t >= s.start && t < s.end) return i
  }
  return Math.max(0, segments.value.length - 1)
}

function addSegment() {
  if (!audioInfo.value || !segments.value.length) return
  const t = playhead.value
  const idx = findSegmentIndex(t)
  const seg = segments.value[idx]
  if (!seg) return
  if (t - seg.start < 0.25 || seg.end - t < 0.25) return
  const next = {
    id: ++segSeq,
    start: t,
    end: seg.end,
    bpm: seg.bpm,
    bar: seg.bar,
    offsetMs: 0
  }
  seg.end = t
  segments.value.splice(idx + 1, 0, next)
  selectedSeg.value = idx + 1
  rebuildManualStatic()
  drawManual()
  if (playing.value && metronomeOn.value) resetMetroSchedule()
}

function removeSegment(i) {
  if (segments.value.length <= 1) return
  if (i === 0) {
    segments.value[1].start = 0
  } else {
    segments.value[i - 1].end = segments.value[i].end
  }
  segments.value.splice(i, 1)
  selectedSeg.value = Math.min(selectedSeg.value, segments.value.length - 1)
  rebuildManualStatic()
  drawManual()
  if (playing.value && metronomeOn.value) resetMetroSchedule()
}

function selectSegment(i) {
  selectedSeg.value = i
  rebuildManualStatic()
  drawManual()
}

function seekSegment(i) {
  const seg = segments.value[i]
  if (!seg) return
  selectedSeg.value = i
  seekToTime(seg.start + 0.001)
}

function onSegmentChange() {
  for (const seg of segments.value) {
    const bpm = Number(seg.bpm)
    seg.bpm = Number.isFinite(bpm) ? Math.min(1200, Math.max(20, bpm)) : 120
    seg.bar = Number(seg.bar) || 4
    const offset = Number(seg.offsetMs)
    seg.offsetMs = Number.isFinite(offset) ? Math.max(-2000, Math.min(2000, offset)) : 0
  }
  rebuildManualStatic()
  drawManual()
  if (playing.value && metronomeOn.value) resetMetroSchedule()
}

function ensureManualCanvas() {
  const el = manualCanvas.value
  if (!el) return
  const width = Math.max(300, el.clientWidth)
  const dpr = window.devicePixelRatio || 1
  manualWidth = width
  manualHeight = M_HEIGHT
  el.width = Math.round(width * dpr)
  el.height = Math.round(M_HEIGHT * dpr)
  el.style.height = `${M_HEIGHT}px`
}

function buildManualPeaks() {
  const buffer = bufferRef.value
  if (!buffer || !manualCanvas.value) return
  const dpr = window.devicePixelRatio || 1
  const count = Math.max(1, Math.round(manualWidth * dpr))
  const data = buffer.getChannelData(0)
  const bucket = Math.max(1, Math.floor(data.length / count))
  const peaks = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    let max = 0
    const start = i * bucket
    for (let j = 0; j < bucket; j++) {
      const v = Math.abs(data[start + j] || 0)
      if (v > max) max = v
    }
    peaks[i] = max
  }
  manualPeaks = peaks
}

function rebuildManualStatic() {
  if (!manualMode.value || !manualCanvas.value || !audioInfo.value) return
  const el = manualCanvas.value
  const dpr = window.devicePixelRatio || 1
  const w = manualWidth
  const h = manualHeight
  const canvasEl = document.createElement('canvas')
  canvasEl.width = Math.round(w * dpr)
  canvasEl.height = Math.round(h * dpr)
  const ctx = canvasEl.getContext('2d')
  ctx.scale(dpr, dpr)

  const accent = getComputedStyle(el).getPropertyValue('--accent') || '#3b82f6'
  const border = getComputedStyle(el).getPropertyValue('--border-strong') || 'rgba(0,0,0,.2)'
  const duration = audioInfo.value.duration || 1
  const bg = getComputedStyle(el).getPropertyValue('--panel-2') || 'rgba(255,255,255,0.02)'

  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // 波形
  const waveCenter = (M_WAVE_TOP + M_WAVE_BOTTOM) / 2
  const waveAmp = (M_WAVE_BOTTOM - M_WAVE_TOP) / 2 - 3
  if (manualPeaks) {
    const count = manualPeaks.length
    const per = w / count
    ctx.strokeStyle = accent
    ctx.globalAlpha = 0.5
    ctx.lineWidth = 1.2
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * per
      const amp = Math.max(1.2, Math.pow(manualPeaks[i], 0.6) * waveAmp)
      ctx.beginPath()
      ctx.moveTo(x, waveCenter - amp)
      ctx.lineTo(x, waveCenter + amp)
      ctx.stroke()
    }
    ctx.globalAlpha = 0.35
    ctx.strokeStyle = border
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, waveCenter)
    ctx.lineTo(w, waveCenter)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  // 频谱图
  if (specImageCanvas) {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(specImageCanvas, 0, M_SPEC_TOP, w, M_SPEC_H)
    ctx.restore()
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.06)'
    ctx.fillRect(0, M_SPEC_TOP, w, M_SPEC_H)
    ctx.fillStyle = getComputedStyle(el).getPropertyValue('--text-3') || '#6d788c'
    ctx.font = '11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    const label = specState.value === 'loading' ? '频谱图生成中…' : '开启手动模式后显示频谱图'
    ctx.fillText(label, w / 2, M_SPEC_TOP + M_SPEC_H / 2)
    ctx.textAlign = 'start'
  }

  // 选中段底色
  const sel = segments.value[selectedSeg.value]
  if (sel) {
    const x0 = (sel.start / duration) * w
    const x1 = (sel.end / duration) * w
    ctx.fillStyle = accent
    ctx.globalAlpha = 0.08
    ctx.fillRect(x0, M_SPEC_TOP, Math.max(1, x1 - x0), M_SPEC_H)
    ctx.globalAlpha = 1
  }

  // 拍点/小节线
  const pxPerSec = w / duration
  const top = M_WAVE_TOP
  const bottom = M_SPEC_TOP + M_SPEC_H
  for (const seg of segments.value) {
    const bpm = Number(seg.bpm) || 120
    const period = 60 / bpm
    if (!(period > 0.01)) continue
    const stepPx = period * pxPerSec
    const onlyBars = stepPx < 3
    const phase = (Number(seg.offsetMs) || 0) / 1000
    let k = 0
    for (let t = seg.start + phase; t < seg.end; t += period, k++) {
      if (t < 0 || t > duration) continue
      const isBar = k % (seg.bar || 4) === 0
      if (onlyBars && !isBar && stepPx < 1.2) continue
      const x = (t / duration) * w
      ctx.strokeStyle = accent
      ctx.globalAlpha = isBar ? 0.55 : 0.18
      ctx.lineWidth = isBar ? 1.4 : 1
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x, bottom)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1

  // 分段界线
  segments.value.forEach((seg, i) => {
    const x = (seg.start / duration) * w
    if (i > 0) {
      ctx.strokeStyle = accent
      ctx.globalAlpha = 0.95
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, M_WAVE_TOP)
      ctx.lineTo(x, bottom)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = accent
    ctx.font = '600 10px system-ui, sans-serif'
    ctx.fillText(`${i + 1}`, Math.min(w - 14, x + 4), M_WAVE_TOP + 4)
    if (i > 0) {
      ctx.fillStyle = getComputedStyle(el).getPropertyValue('--text-2') || '#888'
      ctx.font = '10px system-ui, sans-serif'
      const text = `${Number(seg.bpm).toFixed(1)}`
      ctx.fillText(text, x + 4, M_WAVE_TOP + 16)
    }
  })

  // 时间刻度
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
  const step = steps.find((s) => duration / s <= 8) || 600
  ctx.strokeStyle = border
  ctx.globalAlpha = 0.4
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, M_SPEC_TOP + M_SPEC_H)
  ctx.lineTo(w, M_SPEC_TOP + M_SPEC_H)
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.fillStyle = getComputedStyle(el).getPropertyValue('--text-3') || '#6d788c'
  ctx.font = '10px system-ui, sans-serif'
  for (let t = 0; t <= duration + 1e-6; t += step) {
    const x = Math.min(w - 1, (t / duration) * w)
    ctx.fillRect(x, M_SPEC_TOP + M_SPEC_H, 1, 4)
    ctx.fillText(formatTime(t), Math.min(w - 34, x + 3), M_HEIGHT - 3)
  }

  manualStatic = canvasEl
}

function drawManual() {
  const el = manualCanvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx || !manualStatic || !audioInfo.value) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, el.width, el.height)
  ctx.drawImage(manualStatic, 0, 0)
  const dpr = window.devicePixelRatio || 1
  const w = manualWidth
  const accent = getComputedStyle(el).getPropertyValue('--accent') || '#3b82f6'
  const x = Math.max(0, Math.min(w - 1, (playhead.value / (audioInfo.value.duration || 1)) * w))
  ctx.save()
  ctx.scale(dpr, dpr)
  ctx.strokeStyle = accent
  ctx.globalAlpha = 0.95
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x, 0)
  ctx.lineTo(x, M_SPEC_TOP + M_SPEC_H)
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.restore()
}

function manualTimeAt(event) {
  const el = manualCanvas.value
  if (!el || !audioInfo.value) return 0
  const rect = el.getBoundingClientRect()
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  return ratio * audioInfo.value.duration
}

function onManualDown(event) {
  if (!manualMode.value || !segments.value.length) return
  manualCanvas.value?.setPointerCapture?.(event.pointerId)
  const t = manualTimeAt(event)
  const pxPerSec = (manualCanvas.value?.getBoundingClientRect().width || 1) / (audioInfo.value?.duration || 1)
  let boundary = -1
  let best = 8
  for (let i = 1; i < segments.value.length; i++) {
    const d = Math.abs(segments.value[i].start - t) * pxPerSec
    if (d < best) {
      best = d
      boundary = i
    }
  }
  const wasPlaying = playing.value
  stopPlay()
  if (boundary >= 0) {
    manualDrag = { type: 'boundary', index: boundary, wasPlaying }
    selectedSeg.value = boundary
  } else {
    manualDrag = { type: 'playhead', wasPlaying }
    playhead.value = t
    selectedSeg.value = findSegmentIndex(t)
  }
  drawManual()
}

function onManualMove(event) {
  if (!manualDrag) return
  const t = Math.max(0, Math.min(audioInfo.value?.duration || 0, manualTimeAt(event)))
  if (manualDrag.type === 'boundary') {
    const i = manualDrag.index
    const seg = segments.value[i]
    const prev = segments.value[i - 1]
    if (!seg || !prev) return
    const lo = prev.start + 0.25
    const hi = seg.end - 0.25
    const v = Math.max(lo, Math.min(hi, t))
    seg.start = v
    prev.end = v
    rebuildManualStatic()
    drawManual()
  } else {
    playhead.value = t
    selectedSeg.value = findSegmentIndex(t)
    drawManual()
  }
}

function onManualUp() {
  if (!manualDrag) return
  const d = manualDrag
  manualDrag = null
  if (d.wasPlaying) startPlay()
  if (d.type === 'boundary' && metronomeOn.value) resetMetroSchedule()
}

/* ---------- 频谱图 ---------- */

function clearSpectrogram() {
  if (specWorker) {
    specWorker.terminate()
    specWorker = null
  }
  specImageCanvas = null
  specState.value = 'idle'
  specProgress.value = 0
  specError.value = ''
}

function ensureSpectrogram() {
  if (!manualMode.value || !bufferRef.value) return
  if (specState.value === 'loading' || specState.value === 'ready') return
  const buffer = bufferRef.value
  const left = new Float32Array(buffer.getChannelData(0))
  const right =
    buffer.numberOfChannels > 1 ? new Float32Array(buffer.getChannelData(1)) : null
  specState.value = 'loading'
  specProgress.value = 0
  specError.value = ''
  const transfer = right ? [left.buffer, right.buffer] : [left.buffer]
  specWorker = new Worker(sameOriginWorkerUrl(spectrogramWorkerUrl), {
    type: 'module'
  })
  specWorker.onmessage = (event) => {
    const msg = event.data || {}
    if (msg.type === 'progress') {
      specProgress.value = msg.progress || 0
      return
    }
    if (msg.type === 'error') {
      specState.value = 'error'
      specError.value = msg.message || '频谱图计算失败'
      return
    }
    if (msg.type !== 'done') return
    const img = new ImageData(new Uint8ClampedArray(msg.rgba), msg.width, msg.height)
    const c = document.createElement('canvas')
    c.width = msg.width
    c.height = msg.height
    c.getContext('2d').putImageData(img, 0, 0)
    specImageCanvas = c
    specState.value = 'ready'
    specProgress.value = 1
    rebuildManualStatic()
    drawManual()
  }
  specWorker.postMessage(
    { left, right, sampleRate: buffer.sampleRate },
    transfer
  )
}

function onKey(event) {
  if (event.code === 'Space' && !event.repeat) {
    const tag = document.activeElement?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    event.preventDefault()
    tap()
  }
}

function onResize() {
  if (!manualMode.value) {
    buildPeaks()
    draw()
  }
  if (manualMode.value) {
    nextTick(() => {
      ensureManualCanvas()
      buildManualPeaks()
      rebuildManualStatic()
      drawManual()
    })
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', onResize)
})

onBeforeUnmount(() => {
  stopPlay()
  stopMetroTimer()
  clearSpectrogram()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onResize)
  if (audioCtx) audioCtx.close()
})
</script>

<style scoped>
.bpm-drop {
  margin-bottom: 12px;
}

.bpm-player {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  font-size: 12.5px;
  color: var(--text-2);
}

.bpm-time {
  font-variant-numeric: tabular-nums;
}

.bpm-meta {
  margin-left: auto;
  color: var(--text-3, #6d788c);
}

.bpm-ai {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 2px 0 12px;
}

.bpm-ai-track {
  position: relative;
  flex: 1;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--panel-2, rgba(255, 255, 255, 0.06));
}

.bpm-ai-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent, #3b82f6);
  transition: width 0.25s ease;
}

.bpm-ai-text {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-3, #6d788c);
  font-variant-numeric: tabular-nums;
}

.bpm-note {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--text-3, #6d788c);
}

.bpm-wave-wrap {
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
  background: var(--panel-2, rgba(255, 255, 255, 0.02));
}

.bpm-wave {
  display: block;
  width: 100%;
  cursor: crosshair;
}

.bpm-result {
  display: flex;
  align-items: center;
  gap: 26px;
}

.bpm-hero {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.bpm-value {
  font-size: 44px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.bpm-unit {
  font-size: 12px;
  color: var(--text-2);
  letter-spacing: 0.08em;
}

.bpm-base {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-3, #6d788c);
  font-variant-numeric: tabular-nums;
}

.bpm-side {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.bpm-line {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
}

.bpm-line .k {
  width: 62px;
  color: var(--text-3, #6d788c);
}

.bpm-line .v {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.bpm-conf {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
}

.bpm-conf .k {
  width: 62px;
  color: var(--text-3, #6d788c);
}

.bpm-conf-bar {
  flex: 1;
  height: 5px;
  border-radius: 999px;
  background: var(--hover-bg);
  overflow: hidden;
}

.bpm-conf-bar i {
  display: block;
  height: 100%;
  background: var(--accent);
  transition: width 0.3s ease;
}

.bpm-cands {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.bpm-cands-label {
  font-size: 12px;
  color: var(--text-3, #6d788c);
}

.bpm-cand {
  min-width: 104px;
}

.bpm-cand-sub {
  font-size: 11px;
  color: var(--text-3, #6d788c);
}

.bpm-cand.active .bpm-cand-sub {
  color: var(--accent);
}

.bpm-meter {
  margin-top: 8px;
}

.meter-chip {
  min-width: 92px;
}

.tap-wrap {
  display: flex;
  align-items: center;
  gap: 26px;
}

.tap-pad {
  width: 176px;
  height: 176px;
  border-radius: 22px;
  border: 1px solid var(--border-strong);
  background: var(--panel-2, rgba(255, 255, 255, 0.03));
  color: var(--text);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  cursor: pointer;
  user-select: none;
  transition: transform 0.12s ease, border-color 0.16s ease, background 0.16s ease;
}

.tap-pad:hover {
  border-color: var(--accent-line);
}

.tap-pad.hit {
  transform: scale(0.965);
  background: var(--accent-soft);
  border-color: var(--accent-line);
}

.tap-bpm {
  font-size: 34px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tap-unit {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--text-3, #6d788c);
}

.tap-tip {
  margin-top: 8px;
  font-size: 11.5px;
  color: var(--text-3, #6d788c);
}

.tap-side {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}

.bpm-foot {
  margin: 14px 2px 2px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-3, #6d788c);
}

/* 节拍器 */
.metro-row {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.metro-main {
  min-width: 0;
}

.metro-tempo {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.metro-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--text-3, #6d788c);
}

.metro-vol {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3, #6d788c);
}

.metro-vol input {
  width: 118px;
  accent-color: var(--accent);
}

.metro-duck {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-3, #6d788c);
  white-space: nowrap;
  cursor: pointer;
}

.metro-duck input {
  accent-color: var(--accent);
  cursor: pointer;
}

.metro-state {
  min-width: 64px;
  text-align: center;
  font-size: 12px;
  color: var(--text-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 3px 9px;
  white-space: nowrap;
}

.metro-state.live {
  color: var(--accent);
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

/* 手动分段 */
.manual-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-3, #6d788c);
}

.manual-empty {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-3, #6d788c);
}

.manual-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.manual-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.manual-status {
  font-size: 12px;
  color: var(--text-3, #6d788c);
  font-variant-numeric: tabular-nums;
}

.manual-wrap {
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
  background: var(--panel-2, rgba(255, 255, 255, 0.02));
}

.manual-canvas {
  display: block;
  width: 100%;
  touch-action: none;
  cursor: crosshair;
}

.seg-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.seg-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease;
}

.seg-row.active {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.seg-index {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: var(--text-2);
  background: var(--hover-bg);
}

.seg-range {
  min-width: 126px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

.seg-field {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--text-3, #6d788c);
}

.seg-field span {
  white-space: nowrap;
}

.seg-field input,
.seg-field select {
  height: 26px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--panel, transparent);
  color: var(--text);
  font-size: 12px;
  padding: 0 6px;
  font-variant-numeric: tabular-nums;
}

.seg-field input {
  width: 68px;
}

.seg-field input[type='number'] {
  -moz-appearance: textfield;
}

.seg-field em {
  font-style: normal;
  font-size: 11px;
}

.seg-tail {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}

.manual-note {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--text-3, #6d788c);
}

@media (max-width: 720px) {
  .bpm-result,
  .tap-wrap {
    flex-direction: column;
    align-items: flex-start;
  }

  .bpm-side,
  .tap-side {
    width: 100%;
  }

  .metro-vol {
    margin-left: 0;
  }
}
</style>
