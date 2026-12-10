<template>
  <section class="page home-page">
    <header class="home-hero">
      <div class="home-hero-main">
        <p class="home-kicker">HYPERTOOLS · 本地工具集</p>
        <h1>十二个工具，一个入口。</h1>
        <p class="home-lead">
          音频、视频、图像与文本工具按处理对象分区排列，全部在浏览器本机运行：不上传文件，不需要登录。
        </p>

        <div class="home-search">
          <svg class="home-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6.4" />
            <path d="M15.8 15.8l4 4" />
          </svg>
          <input
            ref="searchInput"
            v-model="query"
            class="home-search-input"
            type="search"
            placeholder="搜索工具，比如「分离」「转写」「编码」"
            aria-label="搜索工具"
            @keydown.esc="clearQuery"
          />
          <kbd v-if="!query" class="home-search-hint">/</kbd>
          <button v-else class="home-search-clear" type="button" aria-label="清空搜索" @click="clearQuery">×</button>
        </div>

        <div class="home-meta">
          <span class="home-meta-item">{{ categories.length }} 个分区</span>
          <span class="home-meta-dot" aria-hidden="true"></span>
          <span class="home-meta-item">{{ tools.length }} 个工具</span>
          <span class="home-meta-dot" aria-hidden="true"></span>
          <span class="home-meta-item">全部本地处理</span>
        </div>
      </div>

      <div class="home-hero-actions">
        <button v-if="lastTool" class="home-resume" type="button" @click="openTool(lastTool)">
          <span class="home-resume-label">继续上次</span>
          <span class="home-resume-name">{{ lastTool.name }}</span>
          <span class="home-resume-arrow" aria-hidden="true">↗</span>
        </button>
        <button class="home-settings" type="button" title="设置" aria-label="设置" @click="openSettings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3.2" />
            <path d="M19.4 13.3a7.6 7.6 0 000-2.6l1.7-1.3-1.8-3.2-2 .8a7.7 7.7 0 00-2.2-1.3L14.8 3h-3.6l-.3 2.7a7.7 7.7 0 00-2.2 1.3l-2-.8-1.8 3.2 1.7 1.3a7.6 7.6 0 000 2.6l-1.7 1.3 1.8 3.2 2-.8a7.7 7.7 0 002.2 1.3l.3 2.7h3.6l.3-2.7a7.7 7.7 0 002.2-1.3l2 .8 1.8-3.2z" />
          </svg>
        </button>
      </div>
    </header>

    <div class="page-body home-body">
      <div v-if="searching" class="wall-search-note">
        找到 <strong>{{ resultCount }}</strong> 个工具<span v-if="query.trim()">，关键词「{{ query.trim() }}」</span>
        <button class="wall-search-reset" type="button" @click="clearQuery">回到全部分区</button>
      </div>

      <section v-for="section in wallSections" :key="section.id" class="wall-section">
        <header v-if="section.showHead" class="wall-head">
          <span class="wall-head-icon">
            <ToolIcon :name="section.icon" />
          </span>
          <div class="wall-head-text">
            <div class="wall-head-title">
              <h2>{{ section.name }}</h2>
              <span class="wall-head-count">{{ section.tools.length }} 个工具</span>
            </div>
            <p class="wall-head-desc">{{ section.desc }}</p>
          </div>
          <button class="wall-head-more" type="button" @click="openCategory(section)">
            进入分区 <span aria-hidden="true">→</span>
          </button>
        </header>

        <div class="wall-grid">
          <button
            v-for="tool in section.tools"
            :key="tool.id"
            type="button"
            class="wall-card"
            :aria-label="`打开${tool.name}`"
            @click="openTool(tool)"
          >
            <span class="wall-card-top">
              <span class="wall-card-icon">
                <ToolIcon :name="tool.icon" />
              </span>
              <span class="wall-card-tag">{{ searching ? categoryName(tool) : tool.tag }}</span>
            </span>
            <span class="wall-card-name">{{ tool.name }}</span>
            <span class="wall-card-desc">{{ tool.desc }}</span>
            <span class="wall-card-foot">
              <span class="wall-card-status"><i aria-hidden="true"></i>{{ tool.status }}</span>
              <span class="wall-card-open">打开 <span aria-hidden="true">→</span></span>
            </span>
          </button>
        </div>
      </section>

      <div v-if="!wallSections.length" class="wall-empty">
        <p class="wall-empty-title">没有匹配的工具</p>
        <p class="wall-empty-sub">换个关键词试试，比如「转换」「识别」「二维码」。</p>
        <button class="cv-mini solid" type="button" @click="clearQuery">回到全部分区</button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ToolIcon from '../components/ToolIcon.vue'
import { categories, findCategoryById, findToolByPath, tools } from '../tools'

const LAST_TOOL_KEY = 'hypertools:last-tool'
const router = useRouter()
const lastTool = ref(findToolByPath(localStorage.getItem(LAST_TOOL_KEY) || ''))
const query = ref('')
const searchInput = ref(null)

const searching = computed(() => query.value.trim().length > 0)

function categoryName(tool) {
  return findCategoryById(tool.category)?.name || ''
}

const matchedTools = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return tools
  return tools.filter((tool) =>
    `${tool.name} ${tool.desc} ${tool.tag} ${categoryName(tool)}`.toLowerCase().includes(keyword)
  )
})

const resultCount = computed(() => matchedTools.value.length)

// 不搜索时按分区铺成工具墙；搜索时压成一组结果，卡片右上角改显示所属分区
const wallSections = computed(() => {
  if (!searching.value) return categories.map((category) => ({ ...category, showHead: true }))
  if (!matchedTools.value.length) return []
  return [
    {
      id: 'search-result',
      name: '搜索结果',
      desc: '',
      icon: 'image',
      tools: matchedTools.value,
      showHead: false
    }
  ]
})

function clearQuery() {
  query.value = ''
}

function openCategory(category) {
  router.push(`/category/${category.id}`)
}

function openTool(tool) {
  router.push(tool.path)
}

function openSettings() {
  router.push('/settings')
}

// 按 "/" 聚焦搜索框；正在输入时不拦截
function onKeydown(event) {
  const target = event.target
  const typing =
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === '/') {
    event.preventDefault()
    searchInput.value?.focus()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.home-page {
  overflow: hidden;
}

.home-hero {
  flex: none;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  padding: 38px 34px 26px;
  border-bottom: 1px solid var(--border);
  background:
    radial-gradient(620px 240px at 0% 0%, var(--accent-soft), transparent 72%),
    var(--panel-soft);
  backdrop-filter: blur(8px);
}

.home-hero-main {
  min-width: 0;
  max-width: 720px;
}

.home-kicker {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 1.4px;
  color: var(--accent);
}

.home-hero h1 {
  margin: 12px 0 0;
  font-size: 30px;
  line-height: 1.2;
  font-weight: 650;
  letter-spacing: 0.2px;
}

.home-lead {
  margin: 12px 0 0;
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--text-2);
}

/* ---------- 搜索 ---------- */

.home-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  max-width: 420px;
  margin-top: 18px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--panel);
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}

.home-search:focus-within {
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.home-search-icon {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--muted);
}

.home-search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
  outline: none;
}

.home-search-input::placeholder {
  color: var(--muted);
}

.home-search-input::-webkit-search-cancel-button {
  display: none;
}

.home-search-hint {
  flex: none;
  padding: 1px 6px;
  border: 1px solid var(--border);
  border-radius: 5px;
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 10.5px;
  color: var(--muted);
  background: var(--panel-soft);
}

.home-search-clear {
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--hover-bg);
  color: var(--text-2);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.home-search-clear:hover {
  background: var(--border);
  color: var(--text);
}

.home-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  margin-top: 16px;
  font-size: 12px;
  color: var(--muted);
}

.home-meta-item {
  white-space: nowrap;
}

.home-meta-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--border-strong);
}

/* ---------- 右上角操作 ---------- */

.home-hero-actions {
  flex: none;
  display: flex;
  align-items: stretch;
  gap: 8px;
  margin-bottom: 2px;
}

.home-resume {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px 9px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease;
}

.home-resume:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--text);
}

.home-resume-label {
  color: var(--muted);
}

.home-resume-name {
  font-weight: 600;
}

.home-resume-arrow {
  color: var(--accent);
}

.home-settings {
  flex: none;
  width: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
  color: var(--text-2);
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease;
}

.home-settings svg {
  width: 17px;
  height: 17px;
}

.home-settings:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--text);
}

.home-settings:focus-visible {
  outline: 2px solid var(--accent-line);
  outline-offset: 2px;
}

/* ---------- 工具墙 ---------- */

.home-body {
  padding-top: 22px;
  display: flex;
  flex-direction: column;
  gap: 26px;
}

.wall-search-note {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-2);
}

.wall-search-note strong {
  color: var(--accent);
}

.wall-search-reset {
  margin-left: auto;
  padding: 5px 11px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.wall-search-reset:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

.wall-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.wall-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--border);
}

.wall-head-icon {
  flex: none;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--accent);
}

.wall-head-icon .tool-icon {
  width: 18px;
  height: 18px;
}

.wall-head-text {
  min-width: 0;
  flex: 1;
}

.wall-head-title {
  display: flex;
  align-items: baseline;
  gap: 9px;
}

.wall-head-title h2 {
  margin: 0;
  font-size: 15.5px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.wall-head-count {
  font-size: 11px;
  color: var(--muted);
}

.wall-head-desc {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
}

.wall-head-more {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 11px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;
}

.wall-head-more:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--text);
}

.wall-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(238px, 1fr));
  gap: 12px;
  align-items: stretch;
}

.wall-card {
  position: relative;
  min-width: 0;
  min-height: 168px;
  padding: 15px 16px 14px;
  border: 1px solid var(--border);
  border-radius: 13px;
  background: var(--panel);
  color: var(--text);
  text-align: left;
  font: inherit;
  cursor: pointer;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition:
    transform 0.22s cubic-bezier(0.22, 0.61, 0.36, 1),
    border-color 0.22s ease,
    box-shadow 0.22s ease;
}

.wall-card::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 2px;
  background: linear-gradient(90deg, var(--accent), transparent 72%);
  opacity: 0;
  transition: opacity 0.22s ease;
}

.wall-card:hover {
  transform: translateY(-2px);
  border-color: var(--accent-line);
  box-shadow: var(--shadow);
}

.wall-card:hover::before {
  opacity: 1;
}

.wall-card:focus-visible {
  outline: 2px solid var(--accent-line);
  outline-offset: 3px;
}

.wall-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.wall-card-icon {
  flex: none;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--accent);
}

.wall-card-icon .tool-icon {
  width: 18px;
  height: 18px;
}

.wall-card-tag {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--hover-bg);
  color: var(--muted);
  font-size: 10.5px;
  line-height: 16px;
}

.wall-card-name {
  margin-top: 12px;
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.wall-card-desc {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.wall-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 12px;
}

.wall-card-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--muted);
}

.wall-card-status i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #35c07a;
}

.wall-card-open {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--accent);
  opacity: 0.78;
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.wall-card:hover .wall-card-open {
  opacity: 1;
  transform: translateX(2px);
}

.wall-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 56px 20px;
  border: 1px dashed var(--border-strong);
  border-radius: 14px;
  text-align: center;
}

.wall-empty-title {
  margin: 0;
  font-size: 14px;
  color: var(--text-2);
}

.wall-empty-sub {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--muted);
}

@media (max-width: 1120px) {
  .wall-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .home-hero {
    padding: 26px 20px 20px;
    flex-direction: column;
    align-items: stretch;
    gap: 16px;
  }

  .home-hero h1 {
    font-size: 24px;
  }

  .home-hero-actions {
    display: none;
  }

  .home-search {
    max-width: none;
  }

  .home-body {
    padding: 18px 20px 26px;
    gap: 22px;
  }

  .wall-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .wall-head-more {
    display: none;
  }
}
</style>