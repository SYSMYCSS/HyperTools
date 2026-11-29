/** 输出格式与 ffmpeg 参数拼装 */

export const OUTPUT_FORMATS = [
  { id: 'mp3', label: 'MP3', ext: 'mp3', codec: 'libmp3lame', mime: 'audio/mpeg', kind: 'lossy', tip: '兼容性最好' },
  { id: 'm4a', label: 'M4A', ext: 'm4a', codec: 'aac', mime: 'audio/mp4', kind: 'lossy', tip: 'AAC 封装' },
  { id: 'aac', label: 'AAC', ext: 'aac', codec: 'aac', mime: 'audio/aac', kind: 'lossy', tip: 'AAC 裸流' },
  { id: 'wav', label: 'WAV', ext: 'wav', codec: 'pcm_s16le', mime: 'audio/wav', kind: 'lossless', tip: 'PCM 16bit' },
  { id: 'flac', label: 'FLAC', ext: 'flac', codec: 'flac', mime: 'audio/flac', kind: 'lossless', tip: '无损压缩' },
  { id: 'ogg', label: 'OGG', ext: 'ogg', codec: 'libvorbis', mime: 'audio/ogg', kind: 'lossy', tip: 'Vorbis 编码' },
  { id: 'opus', label: 'OPUS', ext: 'opus', codec: 'libopus', mime: 'audio/opus', kind: 'lossy', tip: '低码率首选' },
  { id: 'wma', label: 'WMA', ext: 'wma', codec: 'wmav2', mime: 'audio/x-ms-wma', kind: 'lossy', tip: 'Windows 常用' },
  { id: 'aiff', label: 'AIFF', ext: 'aiff', codec: 'pcm_s16be', mime: 'audio/aiff', kind: 'lossless', tip: 'PCM 大端' }
]

export const BITRATES = ['320', '256', '192', '160', '128', '96', '64', '48', '32']
export const SAMPLE_RATES = ['48000', '44100', '32000', '24000', '22050', '16000', '12000', '8000']
export const CHANNEL_MODES = [
  { id: 'keep', label: '保持原样' },
  { id: '2', label: '立体声 2.0' },
  { id: '1', label: '单声道 1.0' }
]

export function getFormat(id) {
  return OUTPUT_FORMATS.find((f) => f.id === id) || OUTPUT_FORMATS[0]
}

/** 把 "01:23.5" / "83.5" / "00:01:23" 统一成秒数字符串 */
export function parseTime(value) {
  const text = String(value ?? '').trim()
  if (!text) return null
  if (/^\d+(\.\d+)?$/.test(text)) return String(Number(text))
  const parts = text.split(':')
  if (parts.length > 3 || parts.some((p) => p === '' || Number.isNaN(Number(p)))) return null
  const seconds = parts.reduce((acc, part) => acc * 60 + Number(part), 0)
  return String(Number(seconds.toFixed(3)))
}

function flacLevel(quality) {
  return String(Math.max(0, Math.min(12, Math.round((Number(quality) - 1) * 1.5))))
}

function appendRateArgs(args, format, settings) {
  const quality = Number(settings.quality)
  if (format.kind === 'lossless') {
    if (format.id === 'flac') args.push('-compression_level', flacLevel(quality))
    return
  }
  const vbr = settings.mode === 'vbr'
  switch (format.id) {
    case 'mp3':
    case 'ogg':
      if (vbr) args.push('-q:a', String(Math.max(0, Math.min(9, quality))))
      else args.push('-b:a', `${settings.bitrate}k`)
      break
    case 'opus':
      if (vbr) args.push('-compression_level', String(Math.max(0, Math.min(10, quality))))
      else args.push('-b:a', `${settings.bitrate}k`)
      break
    case 'm4a':
    case 'aac':
    case 'wma':
      if (vbr) args.push('-q:a', String(Math.max(1, Math.min(5, Math.round(quality * 0.55)))))
      else args.push('-b:a', `${settings.bitrate}k`)
      break
    default:
      break
  }
  if (format.id === 'm4a') args.push('-movflags', '+faststart')
}

/** 生成 ffmpeg 参数（含输入裁剪、滤镜、编码设置） */
export function buildArgs(settings, job) {
  const format = getFormat(settings.format)
  const args = []

  const start = parseTime(settings.start)
  const end = parseTime(settings.end)
  if (start !== null) args.push('-ss', start)
  if (end !== null) args.push('-to', end)

  args.push('-i', job.inputName)

  if (settings.stripMeta) args.push('-map_metadata', '-1')
  args.push('-vn')

  const gain = Number(settings.gain)
  if (Number.isFinite(gain) && gain !== 0) args.push('-af', `volume=${gain}dB`)

  if (settings.channels !== 'keep') args.push('-ac', String(settings.channels))
  if (settings.sampleRate !== 'keep') args.push('-ar', String(settings.sampleRate))

  args.push('-c:a', format.codec)
  appendRateArgs(args, format, settings)
  args.push('-y', job.outputName)
  return args
}

/** 把命令参数还原成可读命令行，方便用户复制排查 */
export function describeArgs(args) {
  return `ffmpeg ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`
}
