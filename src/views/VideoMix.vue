<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="mux" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>视频混流剪辑</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">导入视频后自动拆成视频轨与原声轨，音轨可拖动位置、改音量，也能插入新声音与新视频。</p>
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
      <div class="mix-page">
        <div class="mix-grid">
          <!-- 预览 -->
          <section class="cv-panel preview-panel">
            <div class="cv-head">
              <h3>预览</h3>
              <div class="preview-tools">
                <button class="cv-link" type="button" @click="pickVideo">+ 视频</button>
                <button class="cv-link" type="button" @click="pickAudio">+ 声音</button>
              </div>
            </div>

            <div class="stage" @click="togglePlay">
              <canvas ref="canvasRef" width="960" height="540" />
              <div v-if="!videoClips.length" class="stage-empty">
                <p>拖入视频，或点右上角「+ 视频」</p>
                <span>导入后自动拆出原声轨</span>
              </div>
              <div v-if="locating" class="stage-locating">
                <span class="dot" />
                正在定位画面{{ locatePercent ? ` ${locatePercent}%` : '…' }}
              </div>
              <div
                v-if="proxyProgress"
                class="stage-proxy"
                title="该素材关键帧稀疏或分辨率高，正在生成一次 720p 预览代理，之后拖动会明显更快；导出仍用原片"
              >
                生成预览代理 {{ proxyProgress }}%
              </div>
              <div v-if="!playing && !locating && videoClips.length" class="stage-play">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8">
                  <path d="M8 5.5v13l10-6.5z" />
                </svg>
              </div>
            </div>

            <div class="transport">
              <button class="cv-btn primary slim" type="button" :disabled="!duration" @click="togglePlay">
                {{ playing ? '暂停' : '播放' }}
              </button>
              <button class="cv-mini" type="button" :disabled="!duration" @click="seekTo(0)">回到开头</button>
              <span class="clock">{{ formatClock(playhead, true) }} / {{ formatClock(duration, true) }}</span>
            </div>
          </section>

          <!-- 选中片段属性 -->
          <section class="cv-panel inspector">
            <div class="cv-head">
              <h3>片段属性</h3>
              <span v-if="selectedClip" class="cv-count">{{ selectedClip.type === 'video' ? '视频' : '音频' }}</span>
            </div>

            <template v-if="selectedClip">
              <p class="clip-title" :title="selectedClip.name">{{ selectedClip.name }}</p>

              <div class="cv-row tight">
                <label class="cv-field">
                  <span class="cv-label">
                    入点
                    <b class="cv-val">{{ selectedClip.inPoint.toFixed(2) }}s</b>
                  </span>
                  <input
                    class="cv-range"
                    type="range"
                    :min="0"
                    :max="Math.max(0, selectedClip.sourceDuration - 0.1)"
                    step="0.02"
                    :value="selectedClip.inPoint"
                    :style="fillPercent(selectedClip.inPoint, 0, selectedClip.sourceDuration)"
                    @input="onTrimInput(selectedClip, 'inPoint', $event)"
                  />
                </label>
                <label class="cv-field">
                  <span class="cv-label">
                    出点
                    <b class="cv-val">{{ selectedClip.outPoint.toFixed(2) }}s</b>
                  </span>
                  <input
                    class="cv-range"
                    type="range"
                    :min="selectedClip.inPoint + 0.05"
                    :max="selectedClip.sourceDuration"
                    step="0.02"
                    :value="selectedClip.outPoint"
                    :style="fillPercent(selectedClip.outPoint, 0, selectedClip.sourceDuration)"
                    @input="onTrimInput(selectedClip, 'outPoint', $event)"
                  />
                </label>
              </div>

              <div v-if="selectedClip.type === 'video'" class="cv-row tight">
                <label class="cv-field">
                  <span class="cv-label">轨道位置</span>
                  <span class="cv-hint">{{ formatClock(videoStartOf(selectedClip)) }} 起 · 时长 {{ clipLength(selectedClip).toFixed(2) }}s</span>
                </label>
                <div class="cv-field">
                  <span class="cv-label">顺序</span>
                  <div class="seg-mini">
                    <button type="button" :disabled="videoIndex(selectedClip) === 0" @click="moveVideo(-1)">前移</button>
                    <button type="button" :disabled="videoIndex(selectedClip) === videoClips.length - 1" @click="moveVideo(1)">后移</button>
                  </div>
                </div>
              </div>

              <template v-else>
                <div class="cv-row tight">
                  <label class="cv-field">
                    <span class="cv-label">音轨起点</span>
                    <input
                      class="cv-input"
                      type="number"
                      min="0"
                      step="0.1"
                      :value="selectedClip.start.toFixed(2)"
                      @change="onStartInput(selectedClip, $event)"
                    />
                  </label>
                  <label class="cv-field">
                    <span class="cv-label">
                      音量
                      <b class="cv-val">{{ Math.round(selectedClip.volume * 100) }}%</b>
                    </span>
                    <input
                      class="cv-range"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      :value="Math.round(selectedClip.volume * 100)"
                      :style="fillPercent(selectedClip.volume * 100, 0, 100)"
                      @input="onVolumeInput(selectedClip, $event)"
                    />
                  </label>
                  <label class="cv-field">
                    <span class="cv-label">静音</span>
                    <button
                      type="button"
                      class="cv-switch"
                      :class="{ on: selectedClip.muted }"
                      @click="selectedClip.muted = !selectedClip.muted"
                    >
                      <span class="knob" />
                    </button>
                  </label>
                </div>
              </template>

              <div class="inspector-actions">
                <button class="cv-mini" type="button" @click="seekTo(clipTimelineStart(selectedClip))">定位到此</button>
                <button
                  v-if="selectedClip.type === 'video' && videoStartOf(selectedClip) > 0.01"
                  class="cv-mini"
                  type="button"
                  @click="moveVideoToStart(selectedClip)"
                >
                  移到开头
                </button>
                <button class="cv-mini" type="button" @click="removeClip(selectedClip)">删除片段</button>
              </div>
            </template>

            <p v-else class="inspector-empty">在时间线上点选一个片段，就能在这里调整裁剪、位置与音量。</p>
          </section>
        </div>

        <!-- 时间线 -->
        <section class="cv-panel timeline-panel">
          <div class="cv-head">
            <h3>时间线 <span class="cv-count">{{ videoClips.length }} 视频 · {{ audioClips.length }} 音频</span></h3>
            <span class="cv-hint">总长 {{ formatClock(duration, true) }}</span>
          </div>

          <div class="timeline" ref="timelineRef" @pointerdown="onTimelineDown">
            <div class="tl-head">
              <span class="track-label">视频</span>
              <div class="ruler">
                <span v-for="tick in ticks" :key="tick.value" class="tick" :style="{ left: tick.left }">
                  <i />
                  <em>{{ tick.label }}</em>
                </span>
              </div>
            </div>

            <div class="tl-body">
              <div class="track-label v-label">V1</div>
              <div class="track-area v-area">
                <div
                  v-for="gap in videoGaps"
                  :key="`gap-${gap.start}`"
                  class="gap-zone"
                  :style="{ left: px(gap.start), width: px(gap.end - gap.start) }"
                >
                  <span>空档 {{ (gap.end - gap.start).toFixed(1) }}s</span>
                </div>
                <div
                  v-for="(clip, index) in videoClips"
                  :key="clip.id"
                  class="v-clip"
                  :class="{ selected: isSelected(clip), dragging: draggingVideo?.id === clip.id }"
                  :style="{
                    left: px(videoStarts[index]),
                    width: px(clipLength(clip)),
                    transform: draggingVideo?.id === clip.id ? `translateX(${draggingVideo.delta}px)` : null
                  }"
                  @pointerdown.stop="beginDragVideo($event, clip, index)"
                >
                  <span class="clip-name">{{ clip.name }}</span>
                  <span class="clip-dur">{{ clipLength(clip).toFixed(1) }}s</span>
                </div>
                <p v-if="!videoClips.length" class="track-empty">导入视频后会按顺序排在这里</p>
              </div>

              <div class="track-label a-label" :style="{ height: audioTrackHeight }">A1</div>
              <div class="track-area a-area" :style="{ height: audioTrackHeight }">
                <div
                  v-for="clip in audioClips"
                  :key="clip.id"
                  class="a-clip"
                  :class="{ selected: isSelected(clip), muted: clip.muted }"
                  :style="{
                    left: px(clip.start),
                    width: px(clipLength(clip)),
                    top: 3 + (audioLanes.map.get(clip.id) || 0) * 26 + 'px'
                  }"
                  @pointerdown.stop="beginDragAudio($event, clip)"
                >
                  <span class="clip-name">{{ clip.name }}</span>
                  <span class="clip-dur">{{ Math.round(clip.volume * 100) }}%</span>
                </div>
                <p v-if="!audioClips.length" class="track-empty">音轨为空，可插入声音</p>
              </div>

              <div class="playhead" :style="{ left: px(playhead) }" @pointerdown.stop.prevent="onPlayheadDown"><i /></div>
            </div>
          </div>
        </section>

        <Transition name="cv-fade">
          <p v-if="notice" class="cv-notice">{{ notice }}</p>
        </Transition>

        <Transition name="cv-rise">
          <div v-if="exportResult" class="cv-panel result-panel">
            <div class="cv-head">
              <h3>已生成 <span class="cv-count">{{ formatBytes(exportResult.size) }}</span></h3>
              <a class="cv-mini solid" :href="exportResult.url" :download="exportResult.name">下载</a>
            </div>
            <code class="result-name">{{ exportResult.name }}</code>
          </div>
        </Transition>
      </div>
    </div>

    <div class="cv-actions">
      <div class="cv-sum">
        <span>总时长 <b>{{ formatClock(duration, true) }}</b></span>
        <span class="cv-sep" />
        <span>画布 <b>{{ canvasLabel }}</b></span>
        <span v-if="exporting" class="cv-running">{{ exportStatus }}</span>
      </div>
      <div class="export-actions">
        <button v-if="exporting" class="cv-btn danger" type="button" @click="stopExport">停止</button>
        <template v-else>
          <button class="cv-mini" type="button" :disabled="!audioClips.length" @click="runExport('audio')">仅音频</button>
          <button class="cv-mini" type="button" :disabled="!videoClips.length" @click="runExport('video')">无声视频</button>
          <button class="cv-btn primary" type="button" :disabled="!canExport" @click="runExport('full')">导出成片</button>
        </template>
      </div>
    </div>

    <input ref="videoInput" class="hidden-input" type="file" accept="video/*,.mkv,.mov,.webm,.avi,.flv,.ts,.m4v,.wmv,.mpg" multiple @change="onPickVideo" />
    <input ref="audioInput" class="hidden-input" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.opus,.wma,.aac,.aiff" multiple @change="onPickAudio" />

    <!-- 音频走原生元素；画面完全由 videoPlayer 引擎驱动，不再需要隐藏的 <video> -->
    <div class="media-cache">
      <audio
        v-for="clip in audioClips"
        :key="'a' + clip.id"
        :ref="(el) => bindAudio(clip.id, el)"
        :src="clip.url"
        preload="metadata"
      />
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, reactive } from 'vue'
import { fetchFile } from '@ffmpeg/util'
import ToolIcon from '../components/ToolIcon.vue'
import { ensureEngine, getEngine, killEngine, subscribeEngine, coreState } from '../lib/ffmpegEngine'
import { formatBytes, readMediaMeta } from '../lib/pretty'
import { createVideoPlayer } from '../lib/videoPlayer'
import { getProxy, proxySize, shouldBuildProxy } from '../lib/proxyBuilder'
import {
  buildMixArgs,
  formatClock,
  timelineDuration,
  videoClipStarts
} from '../lib/videoMixLib'

const engineStatus = ref('loading')
const engineError = ref('')
const videoClips = ref([])
const audioClips = ref([])
const playhead = ref(0)
const playing = ref(false)
const selected = ref(null)
const notice = ref('')
const canvasRef = ref(null)
const timelineRef = ref(null)
const videoInput = ref(null)
const audioInput = ref(null)
const timelineWidth = ref(800)
const exporting = ref(false)
const exportProgress = ref(0)
const exportStatus = ref('')
const exportResult = ref(null)
const draggingVideo = ref(null)
const locating = ref(false)
const locatePercent = ref(0)
const proxyProgress = ref(0)

let seq = 0
let scrubbing = false
let noticeTimer = null
let dragState = null
const seekStamps = new Map()
let rafId = 0
let lastTick = 0
let resizeObserver = null
// 画面播放器（WebCodecs 或原生 video 兜底）与音频元素分开管理
const players = new Map()
const audioEls = new Map()
let drawnClipId = null
const videoStarts = computed(() => videoClipStarts(videoClips.value))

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

const duration = computed(() => timelineDuration(videoClips.value, audioClips.value))

/** 视频轨上没有画面的空档区间，用于在时间线上直接标出来 */
const videoGaps = computed(() => {
  const items = videoClips.value
    .map((clip, index) => ({ start: videoStarts.value[index], end: videoStarts.value[index] + clipLength(clip) }))
    .sort((a, b) => a.start - b.start)
  const gaps = []
  let cursor = 0
  for (const item of items) {
    if (item.start > cursor + 0.01) gaps.push({ start: cursor, end: item.start })
    cursor = Math.max(cursor, item.end)
  }
  if (duration.value > cursor + 0.01) gaps.push({ start: cursor, end: duration.value })
  return gaps
})
const canExport = computed(() => (videoClips.value.length > 0 || audioClips.value.length > 0) && !exporting.value)

const canvasLabel = computed(() => {
  const clip = videoClips.value[0]
  if (!clip || !clip.width) return '1280×720'
  return `${clip.width}×${clip.height}`
})

const selectedClip = computed(() => {
  if (!selected.value) return null
  const list = selected.value.type === 'video' ? videoClips.value : audioClips.value
  return list.find((clip) => clip.id === selected.value.id) || null
})

const pxPerSec = computed(() => {
  const usable = Math.max(120, timelineWidth.value - 62)
  return Math.max(2, usable / Math.max(duration.value || 2, 2))
})

/** 重叠的音轨自动分层，避免糊在一起 */
const audioLanes = computed(() => {
  const sorted = [...audioClips.value].sort((a, b) => a.start - b.start)
  const ends = []
  const map = new Map()
  for (const clip of sorted) {
    let lane = ends.findIndex((end) => end <= clip.start + 0.001)
    if (lane < 0) {
      lane = ends.length
      ends.push(0)
    }
    ends[lane] = clip.start + clipLength(clip)
    map.set(clip.id, lane)
  }
  return { map, count: Math.max(1, ends.length) }
})

const audioTrackHeight = computed(() => `${audioLanes.value.count * 26 + 6}px`)

const ticks = computed(() => {
  const step = pickStep(60 / pxPerSec.value)
  const out = []
  for (let t = 0; t <= Math.max(duration.value, 1); t += step) {
    out.push({ value: t, left: px(t), label: formatClock(t) })
  }
  return out
})

function pickStep(raw) {
  return [1, 2, 5, 10, 15, 30, 60, 120].find((step) => step >= raw) || 300
}

function px(seconds) {
  return `${Math.round(seconds * pxPerSec.value)}px`
}

function clipLength(clip) {
  return Math.max(0, clip.outPoint - clip.inPoint)
}

function clipTimelineStart(clip) {
  if (clip.type === 'video') {
    const index = videoClips.value.indexOf(clip)
    return videoStarts.value[index] ?? 0
  }
  return clip.start
}

function videoStartOf(clip) {
  const index = videoClips.value.indexOf(clip)
  return videoStarts.value[index] ?? 0
}

function videoIndex(clip) {
  return videoClips.value.indexOf(clip)
}

function isSelected(clip) {
  return selected.value?.id === clip.id
}

function selectClip(clip, type) {
  selected.value = { id: clip.id, type }
}

function fillPercent(value, min, max) {
  return { '--fill': `${Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))}%` }
}

function showNotice(text) {
  notice.value = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (notice.value = ''), 4500)
}

function bindAudio(id, el) {
  if (el) audioEls.set(id, el)
  else audioEls.delete(id)
}

function audioElOf(clip) {
  return audioEls.get(clip.id) || null
}

function isVideoFile(file) {
  return file.type ? file.type.startsWith('video/') : /\.(mp4|mkv|mov|webm|avi|flv|ts|m4v|wmv|mpg|mpeg|3gp)$/i.test(file.name)
}

async function importVideoFiles(files) {
  const list = Array.from(files || []).filter(isVideoFile)
  if (!list.length) return
  const vStart = videoClips.value.length ? videoStarts.value[videoClips.value.length - 1] + clipLength(videoClips.value[videoClips.value.length - 1]) : 0
  let cursor = vStart

  for (const file of list) {
    let player = null
    try {
      // 只读文件头/尾和当前分片，几十 GB 的素材也能立刻拿到时长
      player = await createVideoPlayer(file)
    } catch (error) {
      console.warn('[videoPlayer] 打开失败', file.name, error)
      player = null
    }

    if (!player || !player.meta.duration) {
      player?.dispose()
      showNotice(`${file.name} 暂不支持预览，可先转成 MP4 / WebM 再剪辑`)
      continue
    }
    player.onError = (error) => console.warn('[videoPlayer]', file.name, error)
    const url = URL.createObjectURL(file)

    const clip = reactive({
      id: ++seq,
      type: 'video',
      file,
      url,
      name: file.name,
      sourceDuration: player.meta.duration,
      inPoint: 0,
      outPoint: Number(player.meta.duration.toFixed(3)),
      start: cursor,
      width: player.meta.width,
      height: player.meta.height,
      engine: player.kind,
      hasAudio: true
    })
    players.set(clip.id, player)
    videoClips.value.push(clip)
    queueProxy(clip, player)

    audioClips.value.push(
      reactive({
        id: ++seq,
        type: 'audio',
        file,
        url,
        name: `原声 · ${file.name}`,
        sourceDuration: player.meta.duration,
        inPoint: 0,
        outPoint: Number(player.meta.duration.toFixed(3)),
        start: cursor,
        volume: 1,
        muted: false,
        linkedVideoId: clip.id,
        detached: false
      })
    )

    cursor += clipLength(clip)
    if (!selected.value) selectClip(clip, 'video')
  }
  if (!videoClips.value.length) return
  if (playhead.value > duration.value) playhead.value = 0
}

async function importAudioFiles(files) {
  const list = Array.from(files || []).filter(
    (file) => file.type.startsWith('audio/') || /\.(mp3|m4a|wav|flac|ogg|opus|wma|aac|aiff)$/i.test(file.name)
  )
  for (const file of list) {
    const meta = await readMediaMeta(file, 'audio')
    const url = URL.createObjectURL(file)
    const fallback = meta.duration || 0
    if (!fallback) {
      showNotice(`${file.name} 读不出时长，先按 10 秒占位，可手动调整出点`)
    }
    audioClips.value.push(
      reactive({
        id: ++seq,
        type: 'audio',
        file,
        url,
        name: file.name,
        sourceDuration: fallback || 10,
        inPoint: 0,
        outPoint: fallback || 10,
        start: Math.min(playhead.value, Math.max(0, duration.value - 0.5)),
        volume: 1,
        muted: false
      })
    )
  }
}

function pickVideo() {
  videoInput.value?.click()
}

function pickAudio() {
  audioInput.value?.click()
}

function onPickVideo(event) {
  importVideoFiles(event.target.files)
  event.target.value = ''
}

function onPickAudio(event) {
  importAudioFiles(event.target.files)
  event.target.value = ''
}

function onTrimInput(clip, key, event) {
  const value = Number(event.target.value)
  if (!Number.isFinite(value)) return
  if (key === 'inPoint') {
    clip.inPoint = Math.min(value, clip.outPoint - 0.05)
  } else {
    clip.outPoint = Math.max(value, clip.inPoint + 0.05)
    if (clip.outPoint > clip.sourceDuration) clip.outPoint = clip.sourceDuration
  }
  if (clip.type === 'video') syncLinkedAudioTrim(clip)
  if (!playing.value) seekTo(clipTimelineStart(clip) + 0.01)
}

function syncLinkedAudioTrim(video) {
  for (const audio of audioClips.value) {
    if (audio.linkedVideoId !== video.id || audio.detached) continue
    audio.inPoint = video.inPoint
    audio.outPoint = Math.min(video.outPoint, audio.sourceDuration)
    audio.start = video.start
  }
}

function onStartInput(clip, event) {
  const value = Number(event.target.value)
  clip.start = Math.max(0, Number.isFinite(value) ? value : 0)
}

function onVolumeInput(clip, event) {
  clip.volume = Number(event.target.value) / 100
}

function moveVideo(direction) {
  const clip = selectedClip.value
  if (!clip || clip.type !== 'video') return
  const index = videoClips.value.indexOf(clip)
  const target = index + direction
  if (target < 0 || target >= videoClips.value.length) return
  const list = [...videoClips.value]
  list.splice(index, 1)
  list.splice(target, 0, clip)
  videoClips.value = list
}

/** 把选中的视频片段贴到 0 秒，其余片段顺次排在它后面 */
function moveVideoToStart(clip) {
  if (!clip || clip.type !== 'video') return
  playing.value = false
  const others = videoClips.value.filter((c) => c.id !== clip.id)
  clip.start = 0
  let cursor = clipLength(clip)
  for (const other of others) {
    other.start = Math.round(cursor * 20) / 20
    cursor += clipLength(other)
  }
  videoClips.value = [clip, ...others]
  syncLinkedAudioStarts()
}

function removeClip(clip) {
  if (clip.type === 'video') {
    clip.proxyAbort?.abort()
    videoClips.value = videoClips.value.filter((c) => c.id !== clip.id)
    players.get(clip.id)?.dispose()
    players.delete(clip.id)
    if (drawnClipId === clip.id) drawnClipId = null
  } else {
    audioClips.value = audioClips.value.filter((c) => c.id !== clip.id)
  }
  releaseClipUrl(clip.url)
  audioEls.delete(clip.id)
  selected.value = null
  if (playhead.value > duration.value) playhead.value = duration.value
}

/** 视频片段和它的原声轨共用一个 objectURL，确认没人用了再释放 */
function releaseClipUrl(url) {
  const stillUsed =
    videoClips.value.some((clip) => clip.url === url) ||
    audioClips.value.some((clip) => clip.url === url)
  if (!stillUsed) URL.revokeObjectURL(url)
}

/* ---------- 预览代理 ---------- */

let proxyChain = Promise.resolve()

/** 排队生成预览代理：长 GOP / 高分辨率素材定位慢，用 720p 且密集关键帧的代理做预览 */
function queueProxy(clip, player) {
  proxyChain = proxyChain.then(() => buildProxyForClip(clip, player)).catch((error) => {
    if (error?.name === 'AbortError') return
    console.warn('[proxy] 生成预览代理失败，继续使用原片', error)
  })
}

async function buildProxyForClip(clip, player) {
  const gap = await player.keyframeGap()
  if (!shouldBuildProxy(player.meta, gap)) return

  const { width, height } = proxySize(player.meta)
  const controller = new AbortController()
  clip.proxyAbort = controller
  let announced = false
  try {
    const { blob } = await getProxy(clip.file, {
      width,
      height,
      signal: controller.signal,
      onProgress: (progress) => {
        if (!announced) {
          announced = true
          showNotice('素材关键帧稀疏或分辨率高，正在后台生成 720p 预览代理（一次性，导出仍用原片）')
        }
        proxyProgress.value = Math.max(2, Math.min(99, Math.round(progress * 100)))
      }
    })
    const proxyPlayer = await createVideoPlayer(blob)
    if (!proxyPlayer) return
    // 时间轴仍按原片的时长/尺寸展示，只有画面来自代理
    proxyPlayer.meta = { ...player.meta }
    const current = players.get(clip.id)
    if (!current) {
      proxyPlayer.dispose()
      return
    }
    players.set(clip.id, proxyPlayer)
    current.dispose()
    clip.engine = 'proxy'
    drawnClipId = null
  } finally {
    clip.proxyAbort = null
    proxyProgress.value = 0
  }
}

function beginScrub(clientX) {
  const wasPlaying = playing.value
  if (wasPlaying) playing.value = false
  const rect = timelineRef.value.getBoundingClientRect()
  const leftEdge = rect.left + 62
  scrubbing = true
  updatePlayheadFromClientX(clientX, leftEdge)
  const move = (ev) => updatePlayheadFromClientX(ev.clientX, leftEdge)
  const up = () => {
    scrubbing = false
    preciseSeekAll()
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (wasPlaying) resumeAfterSeek()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function onTimelineDown(event) {
  beginScrub(event.clientX)
}

function onPlayheadDown(event) {
  beginScrub(event.clientX)
}

function updatePlayheadFromClientX(clientX, leftEdge) {
  const time = Math.max(0, (clientX - leftEdge) / pxPerSec.value)
  seekTo(Math.min(time, duration.value), false)
}

function seekTo(time, precise = true) {
  playhead.value = Math.max(0, Math.min(Number(time) || 0, duration.value))
  // 播放中拖动会先由 beginScrub 停掉播放，这里只负责把画面定位过去
  if (playing.value) return
  if (scrubbing) {
    scrubSeekAll()
    return
  }
  if (precise) preciseSeekAll()
  else scrubSeekAll()
}

/**
 * 拖动中的定位：交给播放器连续前向解码。
 * 播放器自己判断是继续当前解码流还是重新从关键帧起流，这里不再按时间节流，
 * 否则拖动时画面会成为一帧一帧的“幻灯片”。
 */
function scrubSeekAll() {
  const t = playhead.value
  videoClips.value.forEach((clip, index) => {
    const player = players.get(clip.id)
    if (!player) return
    const start = videoStarts.value[index]
    if (t < start || t >= start + clipLength(clip)) return
    // skim=true：拖动过程中允许画面逐帧追赶指针，保证有画面反馈
    player.locate(clip.inPoint + (t - start), true)
  })
  audioClips.value.forEach((clip) => {
    const el = audioElOf(clip)
    if (!el || t < clip.start || t >= clip.start + clipLength(clip)) return
    seekElement(el, clip.inPoint + (t - clip.start), false)
  })
}

function preciseSeekAll() {
  const t = playhead.value
  videoClips.value.forEach((clip, index) => {
    const player = players.get(clip.id)
    if (!player) return
    const start = videoStarts.value[index]
    if (t < start || t >= start + clipLength(clip)) return
    // 松手后只等目标帧，不再闪过中间内容
    player.locate(clip.inPoint + (t - start), false)
  })
  audioClips.value.forEach((clip) => {
    const el = audioElOf(clip)
    if (!el || t < clip.start || t >= clip.start + clipLength(clip)) return
    seekElement(el, clip.inPoint + (t - clip.start), true)
  })
}

function seekElement(el, time, precise) {
  const target = Math.max(0, Math.min(time, el.duration || time))
  try {
    if (!precise) {
      const now = performance.now()
      if (el.seeking || now - (seekStamps.get(el) || 0) < 90) return
      seekStamps.set(el, now)
      // 不用 fastSeek：它只跳到关键帧，部分编码下会把解码器留在旧帧
      el.currentTime = target
      return
    }
    if (Math.abs(el.currentTime - target) < 0.03 && !el.seeking) return
    seekStamps.set(el, performance.now())
    el.currentTime = target
  } catch {
    /* 元数据还没加载好，等下一轮 */
  }
}

function beginDragVideo(event, clip, index) {
  selectClip(clip, 'video')
  const wasPlaying = playing.value
  if (wasPlaying) playing.value = false
  const startX = event.clientX
  const origin = clip.start ?? videoStarts.value[index] ?? 0
  const box = reactive({ id: clip.id, delta: 0 })
  let moved = false
  draggingVideo.value = box

  const move = (ev) => {
    const delta = ev.clientX - startX
    if (Math.abs(delta) > 8) moved = true
    box.delta = delta
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (moved) commitVideoDrop(clip, origin, box.delta)
    draggingVideo.value = null
    if (wasPlaying) startPlayback()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function commitVideoDrop(clip, origin, delta) {
  const dur = clipLength(clip)
  const target = Math.max(0, Math.round((origin + delta / pxPerSec.value) * 20) / 20)
  const others = videoClips.value.filter((c) => c.id !== clip.id)
  const overlaps = others.some(
    (other) => target < other.start + clipLength(other) - 0.02 && other.start < target + dur - 0.02
  )

  if (!overlaps) {
    // 落在空档里：保留位置，不挤动其他片段
    clip.start = target
  } else {
    // 压到别的片段：按中心位置换算成“插入到第几位”，再顺序重排
    const mid = target + dur / 2
    let insertAt = 0
    for (const other of others) {
      if (other.start + clipLength(other) / 2 < mid) insertAt += 1
    }
    const list = [...videoClips.value]
    list.splice(list.findIndex((c) => c.id === clip.id), 1)
    list.splice(insertAt, 0, clip)
    videoClips.value = list
    normalizeVideoStarts()
  }
  syncLinkedAudioStarts()
}

function normalizeVideoStarts() {
  let cursor = 0
  for (const clip of videoClips.value) {
    clip.start = cursor
    cursor += clipLength(clip)
  }
}

/** 原声轨没被手动挪过时，跟着视频片段走 */
function syncLinkedAudioStarts() {
  for (const audio of audioClips.value) {
    if (!audio.linkedVideoId || audio.detached) continue
    const video = videoClips.value.find((c) => c.id === audio.linkedVideoId)
    if (!video) continue
    audio.start = video.start
    audio.inPoint = video.inPoint
    audio.outPoint = Math.min(video.outPoint, audio.sourceDuration)
  }
}

function beginDragAudio(event, clip) {
  selectClip(clip, 'audio')
  dragState = { clip, startX: event.clientX, origin: clip.start, moved: false }
  const move = (ev) => {
    if (!dragState) return
    const delta = (ev.clientX - dragState.startX) / pxPerSec.value
    if (Math.abs(delta) > 0.02) {
      dragState.moved = true
      clip.detached = true
    }
    clip.start = Math.max(0, Math.round((dragState.origin + delta) * 20) / 20)
  }
  const up = () => {
    dragState = null
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function startPlayback() {
  if (!duration.value || playing.value) return
  playing.value = true
  if (playhead.value >= duration.value) playhead.value = 0
  const t = playhead.value
  videoClips.value.forEach((clip, index) => {
    const player = players.get(clip.id)
    if (!player) return
    const start = videoStarts.value[index]
    if (t >= start && t < start + clipLength(clip)) {
      player.play(Math.min(clip.inPoint + (t - start), clip.outPoint))
    }
  })
  audioClips.value.forEach((clip) => {
    const el = audioElOf(clip)
    if (!el) return
    if (t >= clip.start && t < clip.start + clipLength(clip)) {
      const wanted = Math.min(clip.inPoint + (t - clip.start), clip.outPoint)
      if (Math.abs(el.currentTime - wanted) > 0.05) el.currentTime = wanted
      el.play().catch(() => {})
    }
  })
}

async function togglePlay() {
  if (!duration.value) return
  if (playing.value) {
    playing.value = false
    return
  }
  // 画面还没定位到位就先等它，否则一开播就会出现“先冻住、再猛追”的观感
  await primeActiveClip()
  // 必须在用户点击里启动媒体，否则会被自动播放策略拦下
  startPlayback()
}

let primeToken = 0

/** 让当前片段先定位到播放头位置（画面 + 音频），最多等 20 秒 */
async function primeActiveClip(limit = 20000) {
  const t = playhead.value
  const token = ++primeToken
  const waits = []
  videoClips.value.forEach((clip, index) => {
    const player = players.get(clip.id)
    if (!player) return
    const start = videoStarts.value[index]
    if (t >= start && t < start + clipLength(clip)) {
      waits.push(player.locate(clip.inPoint + (t - start), false))
    }
  })
  if (!waits.length) return
  locating.value = true
  await Promise.race([
    Promise.all([...waits, waitAudioSeeked(t)]),
    new Promise((resolve) => setTimeout(resolve, limit))
  ])
  if (token !== primeToken) return
  locating.value = false
}

/** 松手后：等画面真正定位到目标位置再恢复播放，等待期间播放头不动 */
let locateToken = 0

async function resumeAfterSeek() {
  const token = ++locateToken
  await primeActiveClip()
  if (token !== locateToken) return
  startPlayback()
}

/** 等参与播放的音频元素完成 seek，避免画面和声音错位 */
function waitAudioSeeked(t) {
  const active = []
  audioClips.value.forEach((clip) => {
    const el = audioElOf(clip)
    if (el && t >= clip.start && t < clip.start + clipLength(clip)) active.push(el)
  })
  return new Promise((resolve) => {
    let tries = 0
    const poll = () => {
      if (active.some((el) => el.seeking) && tries < 60) {
        tries += 1
        setTimeout(poll, 16)
        return
      }
      resolve()
    }
    poll()
  })
}

/* ---------- 预览渲染 ---------- */

function activeVideoIndex(time) {
  return videoStarts.value.findIndex((start, i) => {
    const clip = videoClips.value[i]
    return time >= start && time < start + clipLength(clip)
  })
}

function drawFrame() {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')

  const index = activeVideoIndex(playhead.value)
  if (index < 0) {
    drawnClipId = null
    // 空档/末尾：铺黑，与成片补黑一致，并给出轻提示
    ctx.fillStyle = '#0b0e14'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const atEnd = playhead.value >= duration.value - 0.02
    const t = playhead.value
    const gap = videoGaps.value.find((g) => t >= g.start && t < g.end)
    const base = Math.max(12, Math.round(canvas.height / 30))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(138, 152, 178, 0.55)'
    ctx.font = `${base}px system-ui, sans-serif`
    if (gap) {
      ctx.fillText(
        `空档 ${formatClock(gap.start, true)} – ${formatClock(gap.end, true)}`,
        canvas.width / 2,
        canvas.height / 2 - base * 0.85
      )
      if (gap.start <= 0.02 && videoStarts.value.length) {
        ctx.fillStyle = 'rgba(138, 152, 178, 0.4)'
        ctx.font = `${Math.round(base * 0.76)}px system-ui, sans-serif`
        ctx.fillText(
          `首个片段从 ${formatClock(gap.end, true)} 开始，拖到 00:00 就是连续的`,
          canvas.width / 2,
          canvas.height / 2 + base * 1.15
        )
      }
    } else {
      ctx.fillText(atEnd ? '时间线末尾' : '此段无画面', canvas.width / 2, canvas.height / 2)
    }
    return
  }
  const clip = videoClips.value[index]
  const player = players.get(clip.id)
  if (!player) return
  // 换片段才清屏；同一片段解码中保留上一帧，避免闪黑
  if (drawnClipId !== clip.id) {
    drawnClipId = clip.id
    ctx.fillStyle = '#0b0e14'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  player.draw(ctx, canvas)
}

function syncMedia() {
  const t = playhead.value
  videoClips.value.forEach((clip, index) => {
    const player = players.get(clip.id)
    if (!player) return
    const start = videoStarts.value[index]
    const active = t >= start && t < start + clipLength(clip)
    if (!active) {
      player.pause()
      return
    }
    const wanted = Math.min(clip.inPoint + (t - start), clip.outPoint)
    if (playing.value && !scrubbing) {
      player.play(wanted)
      player.tick(wanted)
    } else if (scrubbing) {
      // 定位请求由 scrubSeekAll 下发，这里只负责把解码出来的帧换上来
      player.tick(wanted)
    } else {
      player.pause()
      player.locate(wanted, false)
      player.tick(wanted)
    }
  })

  audioClips.value.forEach((clip) => {
    const el = audioElOf(clip)
    if (!el) return
    el.volume = clip.muted ? 0 : Math.min(1, clip.volume)
    const start = clip.start
    const active = !clip.muted && clip.volume > 0 && t >= start && t < start + clipLength(clip)
    const wanted = clip.inPoint + Math.max(0, t - start)
    if (playing.value && active) {
      if (el.paused) el.play().catch(() => {})
      // 音频元素自己也在走时钟，长时间播放会和画面漂移，偏离多了就拉回来
      if (Math.abs(el.currentTime - wanted) > 0.3) el.currentTime = Math.min(wanted, clip.outPoint)
    } else {
      if (!el.paused) el.pause()
      if (!playing.value && !scrubbing && active) seekElement(el, Math.min(wanted, clip.outPoint), true)
    }
  })
}

function loop(frameTime) {
  const delta = lastTick ? Math.min(0.6, (frameTime - lastTick) / 1000) : 0
  lastTick = frameTime
  if (playing.value && !scrubbing) {
    playhead.value = Math.min(duration.value, playhead.value + delta)
    if (playhead.value >= duration.value) playing.value = false
  }
  syncMedia()
  drawFrame()
  // 画面还在定位时给个提示，避免用户以为卡死
  let anyLocating = false
  let progress = 0
  for (const player of players.values()) {
    if (!player.isLocating()) continue
    anyLocating = true
    progress = Math.max(progress, player.locateProgress())
  }
  locating.value = !playing.value && anyLocating
  locatePercent.value = Math.round(progress * 100)
  rafId = requestAnimationFrame(loop)
}

/* ---------- 导出 ---------- */

const unsubscribeEngine = subscribeEngine((channel, payload) => {
  if (channel !== 'progress' || !exporting.value) return
  if (Number.isFinite(payload?.progress) && payload.progress > 0) {
    exportProgress.value = payload.progress
    exportStatus.value = `合成中 ${Math.round(payload.progress * 100)}%`
  }
})

function evenSize(width, height) {
  const w = Math.max(2, Math.round(width / 2) * 2)
  const h = Math.max(2, Math.round(height / 2) * 2)
  return { width: w, height: h }
}

async function runExport(mode) {
  if (exporting.value) return
  if (mode !== 'audio' && !videoClips.value.length) {
    showNotice('先导入至少一段视频')
    return
  }
  if (mode === 'audio' && !audioClips.value.some((c) => !c.muted && c.volume > 0)) {
    showNotice('音轨里没有可导出的声音')
    return
  }
  if (mode === 'video' && !videoClips.value.length) {
    showNotice('先导入至少一段视频')
    return
  }

  exporting.value = true
  playing.value = false
  exportProgress.value = 0
  exportStatus.value = '准备中…'
  if (exportResult.value) {
    URL.revokeObjectURL(exportResult.value.url)
    exportResult.value = null
  }

  const written = new Map()
  const fsNames = []
  try {
    const engine = await ensureEngine()

    const ensureWritten = async (file) => {
      const key = `${file.name}|${file.size}|${file.lastModified}`
      if (written.has(key)) return written.get(key)
      const name = `src_${written.size}.${extOf(file.name)}`
      await engine.writeFile(name, await fetchFile(file))
      written.set(key, name)
      fsNames.push(name)
      return name
    }

    const inputs = []
    const exportVideoClips = []
    const exportAudioClips = []

    if (mode !== 'audio') {
      for (const clip of videoClips.value) {
        inputs.push(await ensureWritten(clip.file))
        exportVideoClips.push({
          inputIndex: inputs.length - 1,
          inPoint: Number(clip.inPoint.toFixed(2)),
          outPoint: Number(clip.outPoint.toFixed(2)),
          start: Number((clip.start || 0).toFixed(2))
        })
      }
    }
    if (mode !== 'video') {
      for (const clip of audioClips.value) {
        inputs.push(await ensureWritten(clip.file))
        exportAudioClips.push({
          inputIndex: inputs.length - 1,
          inPoint: Number(clip.inPoint.toFixed(2)),
          outPoint: Number(clip.outPoint.toFixed(2)),
          start: Number(clip.start.toFixed(2)),
          volume: Number(clip.volume.toFixed(2)),
          muted: clip.muted
        })
      }
    }

    const first = videoClips.value[0]
    const size = evenSize(first?.width || 1280, first?.height || 720)
    const outputName = mode === 'audio' ? 'mix_audio.m4a' : mode === 'video' ? 'mix_silent.mp4' : 'mix_movie.mp4'
    const args = buildMixArgs({
      inputs,
      videoClips: exportVideoClips,
      audioClips: exportAudioClips,
      mode,
      size,
      fps: 30,
      crf: 23,
      outputName
    })

    exportStatus.value = '合成中…'
    await engine.exec(args)

    const data = await engine.readFile(outputName)
    const mime = mode === 'audio' ? 'audio/mp4' : 'video/mp4'
    const blob = new Blob([data], { type: mime })
    exportResult.value = {
      url: URL.createObjectURL(blob),
      name: mode === 'audio' ? '混流音频.m4a' : mode === 'video' ? '无声视频.mp4' : '混流成片.mp4',
      size: blob.size
    }
    exportStatus.value = '完成'

    for (const name of fsNames) await engine.deleteFile(name).catch(() => {})
    await engine.deleteFile(outputName).catch(() => {})
  } catch (error) {
    console.error('[mix export]', error)
    showNotice(friendlyExportError(error))
  } finally {
    exporting.value = false
  }
}

function extOf(name) {
  const match = /\.([a-z0-9]+)$/i.exec(name || '')
  return match ? match[1].toLowerCase() : 'bin'
}

function friendlyExportError(error) {
  const message = String(error?.message || error || '')
  if (/memory access out of bounds|abort/i.test(message)) return '合成时内存不够，缩短片段或减少叠加的音轨再试'
  if (/does not contain any stream|Output file does not contain/i.test(message)) return '某个片段没有可用的音轨，删掉它的原声片段再导出'
  if (/Invalid data/i.test(message)) return '有片段格式无法解码，换成本地浏览器能播放的文件'
  return '合成失败，请检查片段后重试'
}

function stopExport() {
  if (!exporting.value) return
  exporting.value = false
  exportStatus.value = ''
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

  resizeObserver = new ResizeObserver((entries) => {
    const width = entries[0]?.contentRect?.width
    if (width) timelineWidth.value = width
  })
  if (timelineRef.value) resizeObserver.observe(timelineRef.value)

  rafId = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  clearTimeout(noticeTimer)
  unsubscribeEngine()
  cancelAnimationFrame(rafId)
  resizeObserver?.disconnect()
  videoClips.value.forEach((clip) => clip.proxyAbort?.abort())
  players.forEach((player) => player.dispose())
  players.clear()
  const seen = new Set()
  for (const clip of [...videoClips.value, ...audioClips.value]) {
    if (seen.has(clip.url)) continue
    seen.add(clip.url)
    URL.revokeObjectURL(clip.url)
  }
  if (exporting.value) killEngine()
})
</script>

<style scoped>
.mix-page {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.mix-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.preview-tools {
  display: flex;
  gap: 4px;
}

.stage {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 12px;
  overflow: hidden;
  background: #0b0e14;
  border: 1px solid var(--border);
}

.stage canvas {
  width: 100%;
  height: 100%;
  display: block;
}

.stage-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: var(--text-2);
  font-size: 13px;
  text-align: center;
}

.stage-empty span {
  font-size: 11.5px;
  color: var(--muted);
}

.stage-play {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.82);
  opacity: 0;
  transition: opacity 0.18s ease;
  pointer-events: none;
}

.stage:hover .stage-play {
  opacity: 1;
}

.stage-play svg {
  background: rgba(10, 14, 20, 0.55);
  border-radius: 50%;
  padding: 10px;
  backdrop-filter: blur(4px);
}

.stage-locating {
  position: absolute;
  left: 10px;
  bottom: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  color: #e8ebef;
  background: rgba(10, 14, 20, 0.62);
  backdrop-filter: blur(4px);
  pointer-events: none;
}

.stage-locating .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #5a92ff;
  animation: locate-pulse 1s ease-in-out infinite;
}

.stage-proxy {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  color: #e8ebef;
  background: rgba(10, 14, 20, 0.62);
  backdrop-filter: blur(4px);
  pointer-events: none;
  font-variant-numeric: tabular-nums;
}

@keyframes locate-pulse {
  0%,
  100% {
    opacity: 0.3;
  }
  50% {
    opacity: 1;
  }
}

.transport {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
}

.cv-btn.slim {
  height: 30px;
  padding: 0 14px;
}

.clock {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

/* 片段属性 */
.clip-title {
  margin: 0 0 12px;
  font-size: 12.5px;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cv-row.tight {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}

.cv-row.tight:has(.cv-switch) {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.seg-mini {
  display: flex;
  border: 1px solid var(--border);
  border-radius: 9px;
  overflow: hidden;
}

.seg-mini button {
  flex: 1;
  height: 30px;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.16s, color 0.16s;
}

.seg-mini button + button {
  border-left: 1px solid var(--border);
}

.seg-mini button:hover:not(:disabled) {
  background: var(--hover-bg);
  color: var(--text);
}

.seg-mini button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.inspector-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.inspector-empty {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--muted);
}

/* 时间线 */
.timeline-panel {
  padding-top: 12px;
}

.timeline-panel .cv-head {
  margin-bottom: 8px;
}

.timeline {
  position: relative;
  user-select: none;
  touch-action: none;
}

.tl-head,
.tl-body {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr);
}

.ruler {
  position: relative;
  height: 18px;
  margin-left: 8px;
}

.tick {
  position: absolute;
  top: 0;
  height: 100%;
}

.tick i {
  position: absolute;
  top: 4px;
  left: 0;
  width: 1px;
  height: 7px;
  background: var(--border-strong);
}

.tick em {
  position: absolute;
  top: 0;
  left: 4px;
  font-size: 10px;
  font-style: normal;
  color: var(--muted);
  white-space: nowrap;
}

.tl-body {
  position: relative;
  row-gap: 12px;
}

.track-label {
  font-size: 11px;
  color: var(--muted);
  display: flex;
  align-items: center;
  padding-right: 8px;
}

.tl-body .track-label {
  display: flex;
}

.tl-body .track-label.v-label,
.tl-body .track-label.a-label {
  height: 34px;
  margin-bottom: 6px;
}

.track-area {
  position: relative;
  height: 34px;
  margin-left: 8px;
  margin-bottom: 6px;
  border-radius: 8px;
  background: var(--hover-bg);
  border: 1px solid transparent;
  overflow: hidden;
}

.a-area {
  background: rgba(47, 107, 255, 0.06);
}

.track-empty {
  position: absolute;
  inset: 0;
  margin: 0;
  display: flex;
  align-items: center;
  padding-left: 10px;
  font-size: 11px;
  color: var(--muted);
  pointer-events: none;
}

.v-clip,
.a-clip {
  position: absolute;
  top: 3px;
  bottom: 3px;
  min-width: 12px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  overflow: hidden;
  cursor: pointer;
  font-size: 11px;
  transition: box-shadow 0.16s ease, background 0.16s ease, transform 0.16s ease;
}

.v-clip {
  background: rgba(47, 107, 255, 0.18);
  border: 1px solid rgba(47, 107, 255, 0.35);
  color: #cfe0ff;
  cursor: grab;
  will-change: transform;
}

/* 空档标记：直接画在视频轨上，说明这一段没有画面 */
.gap-zone {
  position: absolute;
  top: 3px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed rgba(255, 255, 255, 0.16);
  border-radius: 6px;
  color: rgba(150, 162, 186, 0.7);
  font-size: 11px;
  letter-spacing: 0.02em;
  overflow: hidden;
  pointer-events: none;
}

.v-clip.dragging {
  z-index: 3;
  cursor: grabbing;
  opacity: 0.92;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.35);
  transition: none;
}

.a-clip {
  background: rgba(53, 192, 122, 0.16);
  border: 1px solid rgba(53, 192, 122, 0.35);
  color: #c8f0da;
  cursor: grab;
  height: 24px;
  bottom: auto;
}

.a-clip:active {
  cursor: grabbing;
}

.v-clip:hover,
.a-clip:hover {
  transform: translateY(-1px);
}

.v-clip.selected,
.a-clip.selected {
  box-shadow: 0 0 0 1px var(--accent), 0 0 10px rgba(47, 107, 255, 0.25);
  border-color: var(--accent);
}

.a-clip.muted {
  opacity: 0.55;
}

.clip-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.clip-dur {
  flex: none;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.55);
  font-variant-numeric: tabular-nums;
}

.playhead {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  margin-left: 62px;
  pointer-events: none;
}

.playhead i {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 1.5px;
  background: var(--accent);
  box-shadow: 0 0 6px var(--accent-line);
  pointer-events: auto;
  cursor: ew-resize;
}

/* 加宽播放头的抓取热区，免得只能点中 1.5px 的线 */
.playhead i::after {
  content: '';
  position: absolute;
  top: -8px;
  bottom: 0;
  left: -7px;
  width: 16px;
}

.playhead i::before {
  content: '';
  position: absolute;
  top: -4px;
  left: -3px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}

.result-panel .result-name {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11.5px;
  color: var(--text-2);
  word-break: break-all;
}

.export-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.hidden-input {
  display: none;
}

.media-cache {
  position: absolute;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
  z-index: -1;
}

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

@media (max-width: 860px) {
  .mix-grid {
    grid-template-columns: 1fr;
  }
}
</style>
