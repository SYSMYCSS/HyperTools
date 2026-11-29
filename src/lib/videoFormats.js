/** 视频输出容器、编码器与 ffmpeg 参数拼装 */

/**
 * 编码器选择只列本核心实测可用的：
 * - libx264 / libx265 在核心里，但 x265 无 asm、实测极慢，未开放
 * - libvpx-vp9 在本核心编码时直接 memory access out of bounds，未开放
 * - 因此 WebM 走 VP8，其余走 H.264，老设备走 MPEG-4
 */
export const CONTAINERS = [
  {
    id: 'mp4',
    label: 'MP4',
    ext: 'mp4',
    mime: 'video/mp4',
    tip: 'H.264 / AAC',
    defaultCodec: 'h264',
    audio: 'aac',
    allowed: ['auto', 'copy', 'h264']
  },
  {
    id: 'mkv',
    label: 'MKV',
    ext: 'mkv',
    mime: 'video/x-matroska',
    tip: '多编码封装',
    defaultCodec: 'h264',
    audio: 'aac',
    allowed: ['auto', 'copy', 'h264', 'vp8']
  },
  {
    id: 'mov',
    label: 'MOV',
    ext: 'mov',
    mime: 'video/quicktime',
    tip: 'Apple 常用',
    defaultCodec: 'h264',
    audio: 'aac',
    allowed: ['auto', 'copy', 'h264']
  },
  {
    id: 'webm',
    label: 'WebM',
    ext: 'webm',
    mime: 'video/webm',
    tip: 'VP8 + Opus',
    defaultCodec: 'vp8',
    audio: 'libopus',
    allowed: ['auto', 'copy', 'vp8']
  },
  {
    id: 'avi',
    label: 'AVI',
    ext: 'avi',
    mime: 'video/x-msvideo',
    tip: '老设备兼容',
    defaultCodec: 'mpeg4',
    audio: 'libmp3lame',
    allowed: ['auto', 'copy', 'mpeg4']
  },
  {
    id: 'flv',
    label: 'FLV',
    ext: 'flv',
    mime: 'video/x-flv',
    tip: '直播存档',
    defaultCodec: 'h264',
    audio: 'aac',
    allowed: ['auto', 'copy', 'h264']
  }
]

export const OUTPUT_CODECS = {
  auto: { label: '自动（随容器）', enc: '' },
  copy: { label: '复制流（不重编码）', enc: 'copy' },
  h264: { label: 'H.264 / AVC', enc: 'libx264' },
  vp8: { label: 'VP8', enc: 'libvpx' },
  mpeg4: { label: 'MPEG-4 Part 2', enc: 'mpeg4' }
}

export const VIDEO_BITRATES = ['12000', '8000', '6000', '4000', '3000', '2000', '1500', '1000', '600']
export const AUDIO_BITRATES = ['320', '256', '192', '160', '128', '96', '64']
export const PRESETS = [
  { id: 'ultrafast', label: '极速（体积大）' },
  { id: 'veryfast', label: '快速' },
  { id: 'medium', label: '均衡' },
  { id: 'slow', label: '慢速（体积小）' }
]
export const RESOLUTIONS = [
  { id: 'keep', label: '保持原样' },
  { id: '2160', label: '2160p (4K)' },
  { id: '1440', label: '1440p' },
  { id: '1080', label: '1080p' },
  { id: '720', label: '720p' },
  { id: '480', label: '480p' },
  { id: '360', label: '360p' }
]
export const FRAME_RATES = [
  { id: 'keep', label: '保持原样' },
  { id: '60', label: '60 fps' },
  { id: '30', label: '30 fps' },
  { id: '25', label: '25 fps' },
  { id: '24', label: '24 fps' }
]

export function getContainer(id) {
  return CONTAINERS.find((c) => c.id === id) || CONTAINERS[0]
}

export function resolveCodec(settings) {
  const container = getContainer(settings.container)
  const wanted = container.allowed.includes(settings.videoCodec) ? settings.videoCodec : 'auto'
  return wanted === 'auto' ? container.defaultCodec : wanted
}

export function parseTime(value) {
  const text = String(value ?? '').trim()
  if (!text) return null
  if (/^\d+(\.\d+)?$/.test(text)) return String(Number(text))
  const parts = text.split(':')
  if (parts.length > 3 || parts.some((p) => p === '' || Number.isNaN(Number(p)))) return null
  const seconds = parts.reduce((acc, part) => acc * 60 + Number(part), 0)
  return String(Number(seconds.toFixed(3)))
}

function vp8CpuUsed(preset) {
  return { ultrafast: '8', veryfast: '6', medium: '4', slow: '1' }[preset] || '4'
}

export function buildArgs(settings, job) {
  const container = getContainer(settings.container)
  const codec = resolveCodec(settings)
  const copyVideo = codec === 'copy'
  const args = []

  const start = parseTime(settings.start)
  const end = parseTime(settings.end)
  if (start !== null) args.push('-ss', start)
  if (end !== null) args.push('-to', end)
  args.push('-i', job.inputName)

  if (settings.stripMeta) args.push('-map_metadata', '-1')

  /* ---- 视频 ---- */
  if (copyVideo) {
    args.push('-c:v', 'copy')
  } else {
    const enc = OUTPUT_CODECS[codec].enc
    args.push('-c:v', enc)

    if (enc === 'mpeg4') {
      // MPEG-4 用 q 值（1 最好，31 最差），由 CRF 折算
      const q = Math.max(1, Math.min(9, Math.round((Number(settings.crf) - 16) / 2) + 1))
      args.push('-q:v', String(q))
    } else if (settings.mode === 'crf') {
      args.push('-crf', String(settings.crf))
      if (enc === 'libvpx') args.push('-b:v', '0')
    } else {
      args.push('-b:v', `${settings.videoBitrate}k`)
    }

    if (enc === 'libx264') {
      args.push('-preset', settings.preset)
      args.push('-pix_fmt', 'yuv420p')
    }
    if (enc === 'libvpx') {
      args.push('-cpu-used', vp8CpuUsed(settings.preset))
      args.push('-deadline', 'good')
    }

    if (settings.resolution !== 'keep') args.push('-vf', `scale=-2:${settings.resolution}`)
    if (settings.fps !== 'keep') args.push('-r', String(settings.fps))
  }

  /* ---- 音频 ---- */
  if (settings.audioMode === 'copy') {
    args.push('-c:a', 'copy')
  } else {
    args.push('-c:a', container.audio)
    args.push('-b:a', `${settings.audioBitrate}k`)
    if (settings.channels !== 'keep') args.push('-ac', String(settings.channels))
    const gain = Number(settings.gain)
    if (Number.isFinite(gain) && gain !== 0) args.push('-af', `volume=${gain}dB`)
  }

  if (container.id === 'mp4' || container.id === 'mov') args.push('-movflags', '+faststart')
  args.push('-y', job.outputName)
  return args
}

export function describeArgs(args) {
  return `ffmpeg ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`
}
