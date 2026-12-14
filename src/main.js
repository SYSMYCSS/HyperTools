import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import HomeView from './views/HomeView.vue'
import CategoryView from './views/CategoryView.vue'
import ToolPlaceholder from './views/ToolPlaceholder.vue'
import AudioConvert from './views/AudioConvert.vue'
import VideoConvert from './views/VideoConvert.vue'
import VideoMix from './views/VideoMix.vue'
import VocalSeparate from './views/VocalSeparate.vue'
import BpmMeasure from './views/BpmMeasure.vue'
import TranscriptStudio from './views/TranscriptStudio.vue'
import QrTool from './views/QrTool.vue'
import ImageOcr from './views/ImageOcr.vue'
import WatermarkRemove from './views/WatermarkRemove.vue'
import ApngCompose from './views/ApngCompose.vue'
import CodecTool from './views/CodecTool.vue'
import TextEncoding from './views/TextEncoding.vue'
import SettingsView from './views/SettingsView.vue'
import DiagView from './views/DiagView.vue'
import { tools, findToolByPath, homePath } from './tools'
import './style.css'
import './styles/converter.css'

const toolViews = {
  '/audio-convert': AudioConvert,
  '/video-convert': VideoConvert,
  '/video-mix': VideoMix,
  '/vocal-separate': VocalSeparate,
  '/bpm-measure': BpmMeasure,
  '/transcript': TranscriptStudio,
  '/qrcode': QrTool,
  '/image-ocr': ImageOcr,
  '/watermark': WatermarkRemove,
  '/apng': ApngCompose,
  '/codec': CodecTool,
  '/text-encoding': TextEncoding
}
const LAST_TOOL_KEY = 'hypertools:last-tool'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: homePath, component: HomeView },
    { path: '/category/:id', component: CategoryView },
    { path: '/settings', component: SettingsView },
    // 临时诊断页：排手机端文件导入问题时用，确认后可删
    { path: '/diag', component: DiagView },
    { path: '/', redirect: homePath },
    ...tools.map((tool) =>
      toolViews[tool.path]
        ? { path: tool.path, component: toolViews[tool.path] }
        : { path: tool.path, component: ToolPlaceholder, props: { toolId: tool.id } }
    ),
    { path: '/:pathMatch(.*)*', redirect: homePath }
  ]
})

// 记住上次使用的工具，下次打开直接回到该页面
router.afterEach((to) => {
  if (findToolByPath(to.path)) localStorage.setItem(LAST_TOOL_KEY, to.path)
})

createApp(App).use(router).mount('#app')
