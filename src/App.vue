<template>
  <div class="app-shell">
    <SidebarNav
      :active-id="activeId"
      :groups="categories"
      :settings-active="isSettings"
      @select="openTool"
      @home="goHome"
      @settings="openSettings"
    />
    <main class="main">
      <RouterView v-slot="{ Component }">
        <Transition :name="transitionName" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>
    <FfmpegCorePrompt />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SidebarNav from './components/SidebarNav.vue'
import FfmpegCorePrompt from './components/FfmpegCorePrompt.vue'
import { categories, findToolByPath, tools } from './tools'

const route = useRoute()
const router = useRouter()

const activeId = computed(() => findToolByPath(route.path)?.id || '')
const isSettings = computed(() => route.path === '/settings')

// 根据侧边栏顺序判断切换方向：往下一项 → 从下方滑入，往上一项 → 从上方滑入
const transitionName = ref('page-fade')

router.beforeResolve((to, from) => {
  const fromIndex = tools.findIndex((tool) => tool.path === from?.path)
  const toIndex = tools.findIndex((tool) => tool.path === to.path)
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
    transitionName.value = 'page-fade'
    return
  }
  transitionName.value = toIndex > fromIndex ? 'page-down' : 'page-up'
})

function openTool(tool) {
  if (route.path !== tool.path) router.push(tool.path)
}

function goHome() {
  if (route.path !== '/home') router.push('/home')
}

function openSettings() {
  if (route.path !== '/settings') router.push('/settings')
}
</script>