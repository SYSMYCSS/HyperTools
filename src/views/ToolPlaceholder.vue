<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon :name="tool.icon" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>{{ tool.name }}</h2>
          <span class="chip">{{ tool.status }}</span>
        </div>
        <p class="desc">{{ tool.desc }}</p>
      </div>
    </header>

    <div class="page-body">
      <div class="placeholder">
        <span class="ph-mark">/{{ tool.id }}</span>
        <p class="ph-title">模块尚未启用</p>
        <p class="ph-sub">界面骨架已就位，功能将在后续开发中接入。</p>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import ToolIcon from '../components/ToolIcon.vue'
import { tools } from '../tools'

const props = defineProps({
  toolId: { type: String, required: true }
})

const tool = computed(() => tools.find((t) => t.id === props.toolId))
</script>
