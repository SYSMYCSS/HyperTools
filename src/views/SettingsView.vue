<template>
  <section class="page settings-page">
    <header class="page-head">
      <span class="head-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3.2" />
          <path d="M19.4 13.3a7.6 7.6 0 000-2.6l1.7-1.3-1.8-3.2-2 .8a7.7 7.7 0 00-2.2-1.3L14.8 3h-3.6l-.3 2.7a7.7 7.7 0 00-2.2 1.3l-2-.8-1.8 3.2 1.7 1.3a7.6 7.6 0 000 2.6l-1.7 1.3 1.8 3.2 2-.8a7.7 7.7 0 002.2 1.3l.3 2.7h3.6l.3-2.7a7.7 7.7 0 002.2-1.3l2 .8 1.8-3.2z" />
        </svg>
      </span>
      <div class="head-text">
        <div class="title-row">
          <h2>设置</h2>
          <span class="chip" :class="{ ok: !scanning }">{{ scanning ? '统计中' : '本地存储' }}</span>
        </div>
        <p class="desc">
          模型与运行时都缓存在这台电脑的浏览器里，共占用 {{ formatBytes(totalBytes) }}。清空后不会丢失任何文件，只是下次用到时重新下载。
        </p>
      </div>
      <div class="settings-head-actions">
        <button class="cv-mini" type="button" :disabled="scanning || clearing" @click="refresh">重新统计</button>
        <button
          class="cv-btn danger"
          type="button"
          :disabled="scanning || clearing || totalBytes === 0"
          @click="onClearAll"
        >
          {{ confirmAll ? '确认清空全部？' : '全部清空' }}
        </button>
      </div>
    </header>

    <div class="page-body">
      <div class="settings-card">
        <div class="settings-card-head">
          <h3>缓存明细</h3>
          <p>按用途分开列，可以只清某一项，比如只丢掉已弃用的旧版英文模型。</p>
        </div>

        <div class="settings-list">
          <div
            v-for="item in rows"
            :key="item.id"
            class="settings-row"
            :class="{ 'is-empty': !item.bytes }"
          >
            <div class="settings-row-main">
              <div class="settings-row-title">
                <span class="settings-row-name">{{ item.name }}</span>
                <span class="settings-row-state" :class="{ ok: item.bytes }">
                  <i aria-hidden="true"></i>{{ item.bytes ? '已缓存' : '未缓存' }}
                </span>
              </div>
              <p class="settings-row-desc">{{ item.desc }}</p>
            </div>
            <span class="settings-row-size">{{ item.bytes ? formatBytes(item.bytes) : '—' }}</span>
            <button
              class="cv-mini settings-row-btn"
              type="button"
              :disabled="!item.bytes || clearing"
              @click="onClearGroup(item)"
            >
              {{ clearingId === item.id ? '清理中…' : '清空' }}
            </button>
          </div>
        </div>
      </div>

      <p class="settings-note">
        清空只影响本站（<code>hypertools-</code> 前缀）的缓存与 OCR 语言包，不动浏览器的其他数据；识别与转换全部在本机完成，重新下载时音频、视频不会上传。
      </p>

      <Transition name="settings-toast">
        <p v-if="toast" class="settings-toast" role="status">{{ toast }}</p>
      </Transition>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CACHE_GROUPS, clearAllCaches, clearCacheGroup, scanCaches } from '../lib/cacheInventory.js'
import { formatBytes } from '../lib/pretty'

const sizes = ref({})
const totalBytes = ref(0)
const scanning = ref(true)
const clearing = ref(false)
const clearingId = ref('')
const confirmAll = ref(false)
const toast = ref('')
let toastTimer = 0
let confirmTimer = 0

const rows = computed(() =>
  CACHE_GROUPS.map((group) => ({
    id: group.id,
    name: group.name,
    desc: group.desc,
    bytes: sizes.value[group.id]?.bytes || 0
  }))
)

function showToast(text) {
  toast.value = text
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2400)
}

async function refresh() {
  scanning.value = true
  try {
    const result = await scanCaches()
    sizes.value = result.groups
    totalBytes.value = result.total
  } catch {
    showToast('统计失败，浏览器可能禁用了缓存接口')
  } finally {
    scanning.value = false
  }
}

async function onClearGroup(item) {
  if (clearing.value || !item.bytes) return
  clearing.value = true
  clearingId.value = item.id
  try {
    const done = await clearCacheGroup(item.id)
    showToast(done ? `已清空：${item.name}` : '没有可清的数据')
    await refresh()
  } catch {
    showToast('清理失败，请刷新页面后重试')
  } finally {
    clearing.value = false
    clearingId.value = ''
  }
}

async function onClearAll() {
  if (clearing.value) return
  if (!confirmAll.value) {
    confirmAll.value = true
    clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => (confirmAll.value = false), 4000)
    return
  }
  confirmAll.value = false
  clearing.value = true
  try {
    await clearAllCaches()
    showToast('已清空全部缓存')
    await refresh()
  } catch {
    showToast('清理失败，请刷新页面后重试')
  } finally {
    clearing.value = false
  }
}

onMounted(refresh)

onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  clearTimeout(confirmTimer)
})
</script>

<style scoped>
.settings-head-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.settings-card {
  border: 1px solid var(--border);
  border-radius: 15px;
  background: var(--panel);
  overflow: hidden;
}

.settings-card-head {
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--panel-soft);
}

.settings-card-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.settings-card-head p {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-2);
}

.settings-list {
  display: flex;
  flex-direction: column;
}

.settings-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 84px 76px;
  align-items: center;
  gap: 14px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border);
}

.settings-row:last-child {
  border-bottom: none;
}

.settings-row.is-empty .settings-row-name {
  color: var(--text-2);
}

.settings-row-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.settings-row-name {
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.settings-row-state {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 16px;
  color: var(--muted);
  background: var(--hover-bg);
}

.settings-row-state i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--border-strong);
}

.settings-row-state.ok {
  color: #2f9e64;
  background: rgba(53, 192, 122, 0.14);
}

.settings-row-state.ok i {
  background: #35c07a;
}

.settings-row-desc {
  margin: 5px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
}

.settings-row-size {
  justify-self: end;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--text);
  white-space: nowrap;
}

.settings-row-btn {
  justify-self: stretch;
  width: 100%;
  height: 28px;
  text-align: center;
}

.settings-note {
  margin: 14px 0 0;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--muted);
}

.settings-note code {
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--hover-bg);
  font-size: 11px;
}

.settings-toast {
  position: sticky;
  bottom: 0;
  margin: 16px 0 0;
  padding: 9px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
  box-shadow: var(--shadow);
  font-size: 12.5px;
  color: var(--text-2);
}

.settings-toast-enter-active,
.settings-toast-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.settings-toast-enter-from,
.settings-toast-leave-to {
  opacity: 0;
  transform: translateY(4px);
}

@media (max-width: 720px) {
  .page-head {
    flex-wrap: wrap;
    padding: 22px 20px 18px;
  }

  .settings-head-actions {
    width: 100%;
    margin-left: 0;
  }

  .page-body {
    padding: 18px 20px 24px;
  }

  .settings-row {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "main size"
      "btn btn";
    row-gap: 10px;
  }

  .settings-row-main {
    grid-area: main;
  }

  .settings-row-size {
    grid-area: size;
  }

  .settings-row-btn {
    grid-area: btn;
  }
}
</style>
