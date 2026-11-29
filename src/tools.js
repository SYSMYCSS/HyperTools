/**
 * 工具注册表：侧边栏、路由、内容区标题共用这一份数据。
 * 后续新增模块时，这里加一条 + 在 ToolIcon.vue 里补一个图标即可。
 */
export const tools = [
  {
    id: 'audio-convert',
    path: '/audio-convert',
    name: '音频转换',
    icon: 'audio',
    desc: '在常见音频格式之间互相转换，调整码率、采样率与声道。',
    status: '本地处理'
  },
  {
    id: 'video-convert',
    path: '/video-convert',
    name: '视频转换',
    icon: 'video',
    desc: '转封装与转码，适配不同容器、编码与分辨率需求。',
    status: '本地处理'
  },
  {
    id: 'video-mix',
    path: '/video-mix',
    name: '视频混流剪辑',
    icon: 'mux',
    desc: '拆出视频与音频轨道，任意摆放音轨位置、调节音量，插入新声音与新视频。',
    status: '本地处理'
  },
  {
    id: 'vocal-separate',
    path: '/vocal-separate',
    name: '人声分离',
    icon: 'vocal',
    desc: '从音视频中分离人声与背景音乐，导出独立轨道。',
    status: '开发中'
  },
  {
    id: 'bpm-measure',
    path: '/bpm-measure',
    name: 'BPM测量',
    icon: 'bpm',
    desc: '分析音频节拍速度，给出 BPM 数值与节奏参考。',
    status: '开发中'
  }
]

export const defaultPath = tools[0].path

export function findToolByPath(path) {
  return tools.find((t) => t.path === path) || null
}
