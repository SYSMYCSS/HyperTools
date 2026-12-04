<template>
  <svg
    class="tool-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <!-- 音频转换：波形柱 -->
    <g v-if="name === 'audio'">
      <path d="M3.5 9.5v5M7.75 6.5v11M12 4v16M16.25 6.5v11M20.5 9.5v5" />
    </g>

    <!-- 视频转换：影片框 + 播放键 -->
    <g v-else-if="name === 'video'">
      <rect x="2.6" y="5" width="18.8" height="14" rx="2.4" />
      <path d="M10.4 9.2l4.8 2.8-4.8 2.8z" />
    </g>

    <!-- 分流/混流：一路分成两路 -->
    <g v-else-if="name === 'mux'">
      <path d="M2.6 12h4" />
      <path d="M6.6 12l5.6-5.2h3.4" />
      <path d="M6.6 12l5.6 5.2h3.4" />
      <path d="M14.2 5.2L16.6 7l-2.4 1.8" />
      <path d="M14.2 15.2L16.6 17l-2.4 1.8" />
    </g>

    <!-- 人声分离：麦克风 -->
    <g v-else-if="name === 'vocal'">
      <rect x="9.2" y="2.8" width="5.6" height="9.2" rx="2.8" />
      <path d="M6.4 11.2v1.2a5.6 5.6 0 0 0 11.2 0v-1.2" />
      <path d="M12 17.8v3" />
      <path d="M9.2 20.8h5.6" />
    </g>

    <!-- BPM 测量：节拍器 -->
    <g v-else-if="name === 'bpm'">
      <path d="M12 3.4l5.8 17H6.2z" />
      <path d="M4.8 20.9h14.4" />
      <path d="M12 17.6L16.4 7.4" />
      <circle cx="16.7" cy="6.4" r="1.4" />
    </g>

    <!-- 音频文字读取：对话气泡 + 文字线 -->
    <g v-else-if="name === 'transcript'">
      <path d="M4.2 5.4h15.6a1.8 1.8 0 0 1 1.8 1.8v7.4a1.8 1.8 0 0 1-1.8 1.8H10l-3.8 3v-3H4.2a1.8 1.8 0 0 1-1.8-1.8V7.2a1.8 1.8 0 0 1 1.8-1.8z" />
      <path d="M6.8 9.3h10.4M6.8 12.5h7.2" />
    </g>

    <!-- 图像工具：相框 + 山峦 -->
    <g v-else-if="name === 'image'">
      <rect x="2.8" y="3.6" width="18.4" height="16.8" rx="2.4" />
      <circle cx="8.6" cy="9.2" r="1.7" />
      <path d="M4.4 18.2l4.9-5 3.1 3.1 2.3-2.5 5.2 4.4" />
    </g>

    <!-- 二维码：三个定位角 + 数据点 -->
    <g v-else-if="name === 'qrcode'">
      <rect x="3.2" y="3.2" width="5.4" height="5.4" rx="1" />
      <rect x="15.4" y="3.2" width="5.4" height="5.4" rx="1" />
      <rect x="3.2" y="15.4" width="5.4" height="5.4" rx="1" />
      <path d="M12.1 3.6h2M3.6 12.1v2M12.1 12.2h2.2M16 12.2h4.4M12.1 15.4h2.2M18.2 15.4h2.2M12.1 18.4h2.2M15.4 18.4h1.4" />
      <path d="M12.1 20.8h2.2" />
    </g>

    <!-- 图片文字提取：扫描框 + 文字行 -->
    <g v-else-if="name === 'ocr'">
      <path d="M4 8V5.8A1.8 1.8 0 0 1 5.8 4H8M16 4h2.2A1.8 1.8 0 0 1 20 5.8V8M20 16v2.2A1.8 1.8 0 0 1 18.2 20H16M8 20H5.8A1.8 1.8 0 0 1 4 18.2V16" />
      <path d="M8.2 9.2h7.6M8.2 12h7.6M8.2 14.8h4.8" />
    </g>

    <!-- 水印：图片 + 文字 -->
    <g v-else-if="name === 'watermark'">
      <rect x="2.8" y="4" width="18.4" height="16" rx="2.4" />
      <path d="M6.6 8.2h5.6M6.6 11.2h8.4" />
      <path d="M13.2 15.8l2-2 1.7 1.7 1.4-1.3 1.4 1.4" />
    </g>

    <!-- APNG：叠放画框 + 播放键 -->
    <g v-else-if="name === 'apng'">
      <rect x="6.4" y="3.4" width="14.2" height="12.6" rx="2" />
      <path d="M3.4 7.2v10.4a1.8 1.8 0 0 0 1.8 1.8h10.4" />
      <path d="M11.2 7.2l4.8 2.6-4.8 2.6z" />
    </g>

    <!-- 编码解码：花括号 + 双向箭头 -->
    <g v-else-if="name === 'codec'">
      <path d="M8.2 4.2H6.4A1.8 1.8 0 0 0 4.6 6v3.1a1.9 1.9 0 0 1-1.9 1.9 1.9 1.9 0 0 1 1.9 1.9V16a1.8 1.8 0 0 0 1.8 1.8h1.8" />
      <path d="M15.8 4.2h1.8A1.8 1.8 0 0 1 19.4 6v3.1a1.9 1.9 0 0 0 1.9 1.9 1.9 1.9 0 0 0-1.9 1.9V16a1.8 1.8 0 0 1-1.8 1.8h-1.8" />
      <path d="M9.6 9.4h4.8M9.6 14.6h4.8" />
    </g>

    <!-- 文字格式：字母 A + 字节线 -->
    <g v-else-if="name === 'text-codec'">
      <path d="M3.6 18.6l4.6-13.2 4.6 13.2" />
      <path d="M5.1 14.3h6.2" />
      <path d="M15 7.2h5.6M15 10.4h5.6M15 13.6h3.6M15 16.8h5.6" />
    </g>

    <!-- 编码与加密大类：钥匙 -->
    <g v-else-if="name === 'cipher'">
      <circle cx="8.3" cy="8.3" r="3.7" />
      <path d="M10.9 10.9l7.2 7.2" />
      <path d="M14.3 14.3l2-2M16.4 16.4l2-2" />
    </g>
  </svg>
</template>

<script setup>
defineProps({
  name: { type: String, required: true }
})
</script>
