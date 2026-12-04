<template>
  <aside class="sidebar">
    <button class="brand" type="button" title="回到主界面" aria-label="回到主界面" @click="$emit('home')">
      <svg viewBox="0 0 24 24" fill="none">
        <path
          d="M12 2.6l7.4 4.3v10.2L12 21.4 4.6 17.1V6.9z"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linejoin="round"
        />
        <path d="M8.6 9.4v5.4M12 7.6v8.8M15.4 10.2v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      </svg>
    </button>

    <div class="side-divider" aria-hidden="true"></div>

    <nav class="nav" aria-label="工具导航">
      <button
        v-for="tool in tools"
        :key="tool.id"
        type="button"
        class="nav-item"
        :class="{ active: tool.id === activeId }"
        :aria-label="tool.name"
        :aria-current="tool.id === activeId ? 'page' : undefined"
        @click="$emit('select', tool)"
      >
        <ToolIcon :name="tool.icon" />
        <span class="tip" role="tooltip">{{ tool.name }}</span>
      </button>
    </nav>
  </aside>
</template>

<script setup>
import ToolIcon from './ToolIcon.vue'

defineProps({
  activeId: { type: String, default: '' },
  tools: { type: Array, default: () => [] }
})
defineEmits(['select', 'home'])
</script>
