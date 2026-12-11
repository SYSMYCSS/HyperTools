/**
 * 工具注册表：首页工具墙、侧边栏、路由、内容区标题共用这一份数据。
 *
 * 分类按「处理对象」划分：音频 / 视频 / 图像 / 文本与编码。
 * 新增模块时，在 tools 里加一条（category 指向所属分类）+ 在 ToolIcon.vue 补一个图标即可。
 */
export const tools = [
  {
    id: 'audio-convert',
    path: '/audio-convert',
    category: 'audio',
    name: '音频转换',
    icon: 'audio',
    tag: '格式转换',
    desc: '在常见音频格式之间互相转换，调整码率、采样率与声道。',
    status: '本地处理'
  },
  {
    id: 'vocal-separate',
    path: '/vocal-separate',
    category: 'audio',
    name: '人声分离',
    icon: 'vocal',
    tag: 'AI 音频',
    desc: '本地 AI 模型把音频拆成人声与伴奏两轨，可分别试听与导出。',
    status: '本地处理'
  },
  {
    id: 'bpm-measure',
    path: '/bpm-measure',
    category: 'audio',
    name: 'BPM 测量',
    icon: 'bpm',
    tag: '音频分析',
    desc: '自动分析音频节拍速度，也可手动点按测速，给出 BPM 与节拍位置。',
    status: '本地处理'
  },
  {
    id: 'transcript',
    path: '/transcript',
    category: 'audio',
    name: '音频转文字',
    icon: 'transcript',
    tag: 'AI 识别',
    desc: '把音频转成带时间戳的文字，按音色分出角色，并从对白里猜出人名。',
    status: '本地识别'
  },
  {
    id: 'video-convert',
    path: '/video-convert',
    category: 'video',
    name: '视频转换',
    icon: 'video',
    tag: '格式转换',
    desc: '转封装与转码，适配不同容器、编码与分辨率需求。',
    status: '本地处理'
  },
  {
    id: 'video-mix',
    path: '/video-mix',
    category: 'video',
    name: '视频混流剪辑',
    icon: 'mux',
    tag: '音视频编辑',
    desc: '拆出视频与音频轨道，任意摆放音轨位置、调节音量，插入新声音与新视频。',
    status: '本地处理'
  },
  {
    id: 'image-ocr',
    path: '/image-ocr',
    category: 'image',
    name: '图片文字提取',
    icon: 'ocr',
    tag: '图像识别',
    desc: '从截图、扫描件、海报里提取中英文文字，结果可编辑、复制或导出。',
    status: '本地识别'
  },
  {
    id: 'watermark',
    path: '/watermark',
    category: 'image',
    name: '水印去除',
    icon: 'watermark',
    tag: '图像处理',
    desc: '涂抹文字或 Logo 水印，用本地内容填充把标记区域补掉。',
    status: '本地处理'
  },
  {
    id: 'apng',
    path: '/apng',
    category: 'image',
    name: 'APNG 合成',
    icon: 'apng',
    tag: '动图制作',
    desc: '把多张图片按顺序合成会动的 APNG，设置帧间隔与循环次数。',
    status: '本地合成'
  },
  {
    id: 'qrcode',
    path: '/qrcode',
    category: 'image',
    name: '二维码工具',
    icon: 'qrcode',
    tag: '二维码',
    desc: '生成、识别与批量处理二维码。',
    status: '本地处理'
  },
  {
    id: 'codec',
    path: '/codec',
    category: 'encode',
    name: '编码解码',
    icon: 'codec',
    tag: '编码转换',
    desc: 'Base 全家桶、URL / HTML / Unicode / Quoted-Printable 与 JWT 解析。',
    status: '本地处理'
  },
  {
    id: 'text-encoding',
    path: '/text-encoding',
    category: 'encode',
    name: '文字格式',
    icon: 'text-codec',
    tag: '字符编码',
    desc: '上传文本文件转换编码，或在 UTF-8、UTF-16、UTF-32、ASCII、ANSI / GBK 之间手动互转。',
    status: '本地处理'
  }
]

export const defaultPath = tools[0].path
export const homePath = '/home'

/** 分类顺序即首页工具墙、侧边栏的顺序 */
export const categories = [
  {
    id: 'audio',
    name: '音频',
    icon: 'audio',
    tag: 'AUDIO',
    desc: '格式转换、人声分离、节拍测量与语音转写，全部在本机完成。',
    tools: tools.filter((tool) => tool.category === 'audio')
  },
  {
    id: 'video',
    name: '视频',
    icon: 'video',
    tag: 'VIDEO',
    desc: '转封装、转码与多轨混流剪辑，不经过任何服务器。',
    tools: tools.filter((tool) => tool.category === 'video')
  },
  {
    id: 'image',
    name: '图像',
    icon: 'image',
    tag: 'IMAGE',
    desc: '文字提取、水印去除、动图合成与二维码，结果只留在本机。',
    tools: tools.filter((tool) => tool.category === 'image')
  },
  {
    id: 'encode',
    name: '文本与编码',
    icon: 'text-codec',
    tag: 'TEXT / ENCODE',
    desc: 'Base 全家桶、URL / HTML / Unicode / JWT，以及 UTF / ANSI 编码互转。',
    tools: tools.filter((tool) => tool.category === 'encode')
  }
]

export function findCategoryById(id) {
  return categories.find((category) => category.id === id) || null
}

export function findCategoryByToolPath(path) {
  return categories.find((category) => category.tools.some((tool) => tool.path === path)) || null
}

export function findToolByPath(path) {
  return tools.find((t) => t.path === path) || null
}