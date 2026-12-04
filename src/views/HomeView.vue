<template>
  <section class="page home-page">
    <header class="home-hero">
      <div class="home-hero-main">
        <p class="home-kicker">HYPERTOOLS · 本地工具集</p>
        <h1>先选一个工具大类。</h1>
        <p class="home-lead">
          先选择工具大类，再进入对应的工具集合。音频、图像与编码工具各自独立，侧边栏也只显示当前大类的工具。
        </p>
        <div class="home-meta">
          <span class="home-meta-item">{{ categories.length }} 个大类</span>
          <span class="home-meta-dot" aria-hidden="true"></span>
          <span class="home-meta-item">{{ availableCount }} 个可用工具</span>
          <span class="home-meta-dot" aria-hidden="true"></span>
          <span class="home-meta-item">无需登录</span>
        </div>
      </div>
      <button v-if="lastTool" class="home-resume" type="button" @click="openTool(lastTool)">
        <span class="home-resume-label">继续上次</span>
        <span class="home-resume-name">{{ lastTool.name }}</span>
        <span class="home-resume-arrow" aria-hidden="true">↗</span>
      </button>
    </header>

    <div class="page-body home-body">
      <div class="home-grid">
        <button
          v-for="(category, index) in categories"
          :key="category.id"
          type="button"
          class="home-card home-category-card"
          :aria-label="`进入${category.name}`"
          @click="openCategory(category)"
        >
          <span class="home-card-top">
            <span class="home-card-icon">
              <ToolIcon :name="category.icon" />
            </span>
            <span class="home-card-tag">{{ category.tag }}</span>
          </span>
          <span class="home-card-name">{{ category.name }}</span>
          <span class="home-card-desc">{{ category.desc }}</span>
          <span class="home-card-tools">
            <span
              v-for="tool in category.tools.slice(0, 5)"
              :key="tool.id"
              class="home-tool-chip"
              :class="{ 'home-tool-chip-upcoming': tool.status === '筹备中' }"
            >{{ tool.name }}</span>
            <span v-if="category.tools.length > 5" class="home-tool-chip home-tool-chip-more">
              +{{ category.tools.length - 5 }}
            </span>
          </span>
          <span class="home-card-foot">
            <span class="home-card-status" :class="{ 'is-waiting': readyCount(category) === 0 }">
              <i aria-hidden="true"></i>
              <template v-if="readyCount(category)">
                {{ readyCount(category) }} 个可用<span v-if="category.tools.length > readyCount(category)"> · {{ category.tools.length - readyCount(category) }} 个筹备中</span>
              </template>
              <template v-else>{{ category.tools.length }} 个筹备中</template>
            </span>
            <span class="home-card-open">进入 <span aria-hidden="true">→</span></span>
          </span>
          <span class="home-card-index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
        </button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import ToolIcon from '../components/ToolIcon.vue'
import { categories, findToolByPath, tools } from '../tools'

const LAST_TOOL_KEY = 'hypertools:last-tool'
const router = useRouter()
const lastTool = ref(findToolByPath(localStorage.getItem(LAST_TOOL_KEY) || ''))
const availableCount = computed(() => tools.filter((tool) => tool.status !== '筹备中').length)

function readyCount(category) {
  return category.tools.filter((tool) => tool.status !== '筹备中').length
}

function openCategory(category) {
  router.push(`/category/${category.id}`)
}

function openTool(tool) {
  router.push(tool.path)
}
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
  padding: 42px 34px 30px;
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

.home-kicker + h1 {
  margin: 12px 0 0;
}

.home-hero h1 {
  margin: 0;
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

.home-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  margin-top: 18px;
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

.home-resume {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 2px;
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

.home-body {
  padding-top: 24px;
}

.home-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 16px;
  align-items: stretch;
}

.home-card {
  position: relative;
  min-width: 0;
  min-height: 214px;
  padding: 19px 20px 17px;
  border: 1px solid var(--border);
  border-radius: 15px;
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

.home-card::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 2px;
  background: linear-gradient(90deg, var(--accent), transparent 72%);
  opacity: 0;
  transition: opacity 0.22s ease;
}

.home-card:hover {
  transform: translateY(-3px);
  border-color: var(--accent-line);
  box-shadow: var(--shadow);
}

.home-card:hover::before {
  opacity: 1;
}

.home-card:focus-visible {
  outline: 2px solid var(--accent-line);
  outline-offset: 3px;
}

.home-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.home-card-icon {
  flex: none;
  width: 42px;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent);
}

.home-card-icon .tool-icon {
  width: 21px;
  height: 21px;
}

.home-card-tag {
  flex: none;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--hover-bg);
  color: var(--muted);
  font-size: 11px;
  line-height: 15px;
}

.home-card-name {
  margin-top: 17px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.home-card-desc {
  margin-top: 8px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.home-category-card {
  min-height: 286px;
}

.home-card-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 16px;
}

.home-tool-chip {
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--panel-soft);
  color: var(--text-2);
  font-size: 10.5px;
  line-height: 1.45;
  white-space: nowrap;
}

.home-tool-chip-more {
  color: var(--muted);
}

.home-tool-chip-upcoming {
  border-style: dashed;
  color: var(--muted);
  background: transparent;
}

.home-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 18px;
}

.home-card-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--muted);
}

.home-card-status i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #35c07a;
}

.home-card-status.is-waiting i {
  background: var(--border-strong);
}

.home-card-open {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--accent);
  opacity: 0.75;
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.home-card:hover .home-card-open {
  opacity: 1;
  transform: translateX(2px);
}

.home-card-index {
  position: absolute;
  right: 18px;
  bottom: 44px;
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.8px;
  color: var(--border-strong);
}

@media (max-width: 1120px) {
  .home-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .home-hero {
    padding: 28px 20px 22px;
  }

  .home-hero h1 {
    font-size: 24px;
  }

  .home-resume {
    display: none;
  }

  .home-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .home-body {
    padding: 18px 20px 24px;
  }

  .home-card {
    min-height: 190px;
  }
}
</style>
