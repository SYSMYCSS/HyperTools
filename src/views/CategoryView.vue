<template>
  <section class="page category-page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon :name="category?.icon || 'image'" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>{{ category?.name || '未知大类' }}</h2>
          <span class="chip ok">
            {{ category?.tools.length || 0 }} 个工具
          </span>
        </div>
        <p class="desc">{{ category?.desc || '没有找到这个工具大类。' }}</p>
      </div>
      <button class="cat-back" type="button" @click="goHome">
        <span aria-hidden="true">←</span> 全部大类
      </button>
    </header>

    <div class="page-body">
      <div v-if="category" class="cat-body">
        <div class="cat-toolbar">
          <span class="cat-toolbar-title">工具</span>
          <span class="cat-toolbar-meta">{{ category.tools.length }} 个工具</span>
        </div>

        <div
          class="cat-grid"
          :class="{ 'cat-grid-four': category?.tools.length === 4, 'cat-grid-two': category?.tools.length === 2 }"
        >
          <button
            v-for="tool in category.tools"
            :key="tool.id"
            type="button"
            class="cat-card"
            :aria-label="`打开${tool.name}`"
            @click="openTool(tool)"
          >
            <span class="cat-card-top">
              <span class="cat-card-icon">
                <ToolIcon :name="tool.icon" />
              </span>
              <span class="cat-card-tag">{{ tool.tag }}</span>
            </span>
            <span class="cat-card-name">{{ tool.name }}</span>
            <span class="cat-card-desc">{{ tool.desc }}</span>
            <span class="cat-card-foot">
              <span class="cat-card-status" :class="{ 'is-waiting': tool.status === '筹备中' }">
                <i aria-hidden="true"></i>{{ tool.status }}
              </span>
              <span class="cat-card-open">{{ tool.status === '筹备中' ? '查看' : '打开' }} <span aria-hidden="true">→</span></span>
            </span>
          </button>
        </div>
      </div>

      <div v-else class="cat-missing">
        <p>没有找到这个工具大类。</p>
        <button class="cv-mini solid" type="button" @click="goHome">返回全部大类</button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ToolIcon from '../components/ToolIcon.vue'
import { findCategoryById } from '../tools'

const route = useRoute()
const router = useRouter()
const category = computed(() => findCategoryById(String(route.params.id || '')))

function goHome() {
  if (route.path !== '/home') router.push('/home')
}

function openTool(tool) {
  router.push(tool.path)
}
</script>

<style scoped>
.category-page {
  overflow: hidden;
}

.category-page .head-text {
  flex: 1;
}

.cat-back {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--panel);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease;
}

.cat-back:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--text);
}

.cat-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cat-toolbar {
  display: flex;
  align-items: baseline;
  gap: 9px;
}

.cat-toolbar-title {
  font-size: 13px;
  font-weight: 600;
}

.cat-toolbar-meta {
  font-size: 11px;
  color: var(--muted);
}

.cat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  align-items: stretch;
}

.cat-grid-four {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.cat-grid-two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (max-width: 1120px) {
  .cat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.cat-card {
  position: relative;
  min-width: 0;
  min-height: 206px;
  padding: 18px 19px 16px;
  border: 1px solid var(--border);
  border-radius: 14px;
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

.cat-card::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 2px;
  background: linear-gradient(90deg, var(--accent), transparent 72%);
  opacity: 0;
  transition: opacity 0.22s ease;
}

.cat-card:not(.is-upcoming):hover {
  transform: translateY(-3px);
  border-color: var(--accent-line);
  box-shadow: var(--shadow);
}

.cat-card:not(.is-upcoming):hover::before {
  opacity: 1;
}

.cat-card:focus-visible {
  outline: 2px solid var(--accent-line);
  outline-offset: 3px;
}

.cat-card.is-upcoming {
  cursor: default;
  opacity: 0.72;
}

.cat-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.cat-card-icon {
  flex: none;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 11px;
  background: var(--accent-soft);
  color: var(--accent);
}

.cat-card-icon .tool-icon {
  width: 20px;
  height: 20px;
}

.cat-card-tag {
  flex: none;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--hover-bg);
  color: var(--muted);
  font-size: 10.5px;
  line-height: 15px;
}

.cat-card-name {
  margin-top: 15px;
  font-size: 15.5px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.cat-card-desc {
  margin-top: 7px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.cat-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 16px;
}

.cat-card-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--muted);
}

.cat-card-status i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #35c07a;
}

.cat-card-status.is-waiting i {
  background: var(--border-strong);
}

.cat-card-open {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--accent);
  opacity: 0.78;
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.cat-card:not(.is-upcoming):hover .cat-card-open {
  opacity: 1;
  transform: translateX(2px);
}

.cat-card-open.is-muted {
  color: var(--muted);
  opacity: 0.7;
}

.cat-empty-note {
  margin: 2px 2px 0;
  font-size: 11.5px;
  color: var(--muted);
}

.cat-missing {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: var(--text-2);
}

@media (max-width: 720px) {
  .cat-back {
    display: none;
  }

  .cat-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .cat-card {
    min-height: 184px;
  }
}
</style>
