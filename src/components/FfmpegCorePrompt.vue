<template>
  <Teleport to="body">
    <Transition name="core-fade">
      <div v-if="visible" class="core-mask" role="dialog" aria-modal="true" aria-labelledby="core-title">
        <div class="core-card">
          <div class="core-head">
            <span class="core-badge" :class="badgeTone">
              <svg v-if="failed" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 8v5M12 16.5v.5" stroke-linecap="round" />
                <circle cx="12" cy="12" r="9" />
              </svg>
              <svg v-else-if="done" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M12 4v10" stroke-linecap="round" />
                <path d="M7.5 10.5L12 15l4.5-4.5" stroke-linecap="round" stroke-linejoin="round" />
                <path d="M5 19h14" stroke-linecap="round" />
              </svg>
            </span>
            <div class="core-title-wrap">
              <h3 id="core-title">{{ title }}</h3>
              <p class="core-sub">{{ subtitle }}</p>
            </div>
          </div>

          <template v-if="!failed">
            <div class="core-bar" :class="{ done }">
              <span :style="{ width: percent + '%' }" />
            </div>
            <div class="core-meta">
              <span>{{ phaseText }}</span>
              <span class="core-size">{{ sizeText }}</span>
            </div>
            <p class="core-note">
              核心只下载一次：wasm 会存进浏览器本地缓存（Cache Storage），下次打开直接复用，
              不再重复下载，断网也能用。
            </p>
          </template>
          <p v-else class="core-error">{{ coreState.error || '下载失败，请检查网络后重试' }}</p>

          <div class="core-actions">
            <button v-if="failed" class="core-btn" type="button" @click="retry">重试</button>
            <button v-else-if="done" class="core-btn primary" type="button" @click="close">开始使用</button>
            <button v-else class="core-btn ghost" type="button" @click="minimize">后台下载</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { coreState, ensureEngine } from '../lib/ffmpegEngine'
import { formatBytes } from '../lib/pretty'

const visible = ref(false)
const dismissed = ref(false)
let hideTimer = 0

const failed = computed(() => coreState.phase === 'error')
const done = computed(() => coreState.phase === 'ready')

const percent = computed(() => {
  if (done.value) return 100
  const { loaded, total } = coreState
  if (!total || !loaded) return coreState.phase === 'decompressing' ? 100 : 4
  return Math.min(100, Math.max(1, Math.round((loaded / total) * 100)))
})

const percentLabel = computed(() => `${percent.value}%`)

const title = computed(() => {
  if (failed.value) return 'FFmpeg 核心加载失败'
  if (done.value) return 'FFmpeg 已就绪'
  return '首次使用需要下载 FFmpeg 核心'
})

const subtitle = computed(() => {
  if (failed.value) return '转换与剪辑都需要这个核心，重试一次通常就能好'
  if (done.value) return '已写入浏览器缓存，之后打开页面无需再次下载'
  if (coreState.phase === 'decompressing') return '下载完成，正在写入本地缓存'
  if (coreState.phase === 'initializing') return '正在启动引擎，马上就好'
  return '视频与音频都在本机处理，需要先从 npmmirror 取一次约 32MB 的 wasm 引擎文件'
})

const phaseText = computed(() => {
  if (done.value) return '已完成'
  if (coreState.phase === 'decompressing') return `准备中 ${percentLabel.value}`
  if (coreState.phase === 'initializing') return '启动引擎…'
  return `下载中 ${percentLabel.value}`
})

const sizeText = computed(() => {
  if (done.value) return coreState.total ? `核心 ${formatBytes(coreState.total)}` : ''
  if (!coreState.total) {
    return coreState.loaded ? `已下载 ${formatBytes(coreState.loaded)}` : '准备下载'
  }
  return `${formatBytes(coreState.loaded)} / ${formatBytes(coreState.total)}`
})

const badgeTone = computed(() => (failed.value ? 'bad' : done.value ? 'ok' : 'busy'))

function reactToPhase(phase) {
  if (phase === 'downloading' || phase === 'decompressing') {
    if (!dismissed.value) visible.value = true
    return
  }
  if (phase === 'initializing') {
    // 命中本地缓存时不打扰用户，只在真正下载时提示
    if (!coreState.fromCache && !dismissed.value) visible.value = true
    return
  }
  if (phase === 'ready') {
    clearTimeout(hideTimer)
    if (visible.value) hideTimer = setTimeout(() => (visible.value = false), 1400)
    return
  }
  if (phase === 'error') {
    if (!dismissed.value) visible.value = true
  }
}

function minimize() {
  dismissed.value = true
  visible.value = false
}

function close() {
  visible.value = false
}

function retry() {
  dismissed.value = false
  visible.value = true
  ensureEngine().catch(() => {
    /* 失败状态由 coreState 反映 */
  })
}

watch(() => coreState.phase, reactToPhase)

onMounted(() => {
  reactToPhase(coreState.phase)
})

onBeforeUnmount(() => {
  clearTimeout(hideTimer)
})
</script>

<style scoped>
.core-mask {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(8, 11, 16, 0.5);
  backdrop-filter: blur(6px);
}

.core-card {
  width: min(420px, 100%);
  padding: 22px 22px 18px;
  border-radius: 16px;
  border: 1px solid var(--border);
  background: var(--panel);
  box-shadow: 0 24px 60px rgba(8, 11, 16, 0.35);
}

.core-head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.core-badge {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  background: var(--accent-soft);
}

.core-badge.ok {
  color: #2f9e64;
  background: rgba(53, 192, 122, 0.16);
}

.core-badge.bad {
  color: #e0574f;
  background: rgba(224, 87, 79, 0.14);
}

.core-badge.busy svg {
  animation: core-bob 1.4s ease-in-out infinite;
}

@keyframes core-bob {
  0%,
  100% {
    transform: translateY(-1px);
  }
  50% {
    transform: translateY(2px);
  }
}

.core-title-wrap {
  min-width: 0;
}

.core-title-wrap h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.core-sub {
  margin: 5px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--text-2);
}

.core-bar {
  position: relative;
  height: 6px;
  margin: 16px 0 8px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}

.core-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent), #7aa7ff);
  transition: width 0.24s ease;
}

.core-bar.done > span {
  background: linear-gradient(90deg, #35c07a, #6fd79f);
}

.core-meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 11.5px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

.core-note {
  margin: 14px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--muted);
  background: var(--panel-soft);
  border: 1px solid var(--border);
}

.core-error {
  margin: 14px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: #e0574f;
}

.core-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.core-btn {
  height: 32px;
  padding: 0 16px;
  border-radius: 9px;
  border: 1px solid var(--border-strong);
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease;
}

.core-btn:hover {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}

.core-btn.primary {
  border-color: transparent;
  background: var(--accent);
  color: #fff;
}

.core-btn.primary:hover {
  filter: brightness(1.06);
  background: var(--accent);
}

.core-btn.ghost {
  border-color: transparent;
  color: var(--text-2);
}

.core-fade-enter-active,
.core-fade-leave-active {
  transition: opacity 0.18s ease;
}

.core-fade-enter-active .core-card,
.core-fade-leave-active .core-card {
  transition: transform 0.2s ease;
}

.core-fade-enter-from,
.core-fade-leave-to {
  opacity: 0;
}

.core-fade-enter-from .core-card,
.core-fade-leave-to .core-card {
  transform: translateY(6px) scale(0.985);
}
</style>
