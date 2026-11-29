/** 通用格式化与媒体元数据读取 */

export function formatBytes(bytes) {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`
}

export function formatResolution(width, height) {
  return width && height ? `${width}×${height}` : ''
}

/** 读取音/视频时长与画面尺寸；浏览器解不了的容器返回 0 */
export function readMediaMeta(file, kind = 'video') {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const media = document.createElement(kind === 'video' ? 'video' : 'audio')
    let settled = false
    const finish = (meta) => {
      if (settled) return
      settled = true
      URL.revokeObjectURL(url)
      media.removeAttribute('src')
      resolve(meta)
    }
    media.preload = 'metadata'
    media.onloadedmetadata = () =>
      finish({
        duration: Number.isFinite(media.duration) ? media.duration : 0,
        width: media.videoWidth || 0,
        height: media.videoHeight || 0
      })
    media.onerror = () => finish({ duration: 0, width: 0, height: 0 })
    media.src = url
    setTimeout(() => finish({ duration: Number.isFinite(media.duration) ? media.duration : 0, width: 0, height: 0 }), 8000)
  })
}
