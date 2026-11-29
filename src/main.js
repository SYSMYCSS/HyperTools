import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import ToolPlaceholder from './views/ToolPlaceholder.vue'
import AudioConvert from './views/AudioConvert.vue'
import VideoConvert from './views/VideoConvert.vue'
import VideoMix from './views/VideoMix.vue'
import { tools, defaultPath, findToolByPath } from './tools'
import './style.css'
import './styles/converter.css'

const toolViews = {
  '/audio-convert': AudioConvert,
  '/video-convert': VideoConvert,
  '/video-mix': VideoMix
}
const LAST_TOOL_KEY = 'hypertools:last-tool'

function resolveStartPath() {
  const saved = localStorage.getItem(LAST_TOOL_KEY)
  return saved && findToolByPath(saved) ? saved : defaultPath
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: () => resolveStartPath() },
    ...tools.map((tool) =>
      toolViews[tool.path]
        ? { path: tool.path, component: toolViews[tool.path] }
        : { path: tool.path, component: ToolPlaceholder, props: { toolId: tool.id } }
    ),
    { path: '/:pathMatch(.*)*', redirect: resolveStartPath() }
  ]
})

// 记住上次使用的工具，下次打开直接回到该页面
router.afterEach((to) => {
  if (findToolByPath(to.path)) localStorage.setItem(LAST_TOOL_KEY, to.path)
})

createApp(App).use(router).mount('#app')
