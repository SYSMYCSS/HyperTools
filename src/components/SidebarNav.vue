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
      <template v-for="(group, index) in groups" :key="group.id">
        <div v-if="index > 0" class="nav-gap" aria-hidden="true"></div>
        <button
          v-for="tool in group.tools"
          :key="tool.id"
          type="button"
          class="nav-item"
          :class="{ active: tool.id === activeId }"
          :aria-label="`${group.name} · ${tool.name}`"
          :aria-current="tool.id === activeId ? 'page' : undefined"
          @click="$emit('select', tool)"
        >
          <ToolIcon :name="tool.icon" />
          <span class="tip" role="tooltip">{{ group.name }} · {{ tool.name }}</span>
        </button>
      </template>
    </nav>

    <div class="side-foot">
      <div class="side-divider" aria-hidden="true"></div>
      <button
        type="button"
        class="nav-item"
        :class="{ active: settingsActive }"
        aria-label="设置"
        :aria-current="settingsActive ? 'page' : undefined"
        @click="$emit('settings')"
      >
        <svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3.2" />
          <path d="M19.4 13.3a7.6 7.6 0 000-2.6l1.7-1.3-1.8-3.2-2 .8a7.7 7.7 0 00-2.2-1.3L14.8 3h-3.6l-.3 2.7a7.7 7.7 0 00-2.2 1.3l-2-.8-1.8 3.2 1.7 1.3a7.6 7.6 0 000 2.6l-1.7 1.3 1.8 3.2 2-.8a7.7 7.7 0 002.2 1.3l.3 2.7h3.6l.3-2.7a7.7 7.7 0 002.2-1.3l2 .8 1.8-3.2z" />
        </svg>
        <span class="tip" role="tooltip">设置</span>
      </button>
    </div>
  </aside>
</template>

<script setup>
import ToolIcon from './ToolIcon.vue'

defineProps({
  activeId: { type: String, default: '' },
  groups: { type: Array, default: () => [] },
  settingsActive: { type: Boolean, default: false }
})
defineEmits(['select', 'home', 'settings'])
</script>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}

.nav::-webkit-scrollbar {
  display: none;
}

.nav-gap {
  height: 1px;
  margin: 8px 12px;
  background: var(--border);
}

.side-foot {
  flex: none;
  padding-bottom: 6px;
}

.side-foot .side-divider {
  margin: 10px 0 8px;
}
</style>