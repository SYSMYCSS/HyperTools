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
  </svg>
</template>

<script setup>
defineProps({
  name: { type: String, required: true }
})
</script>
