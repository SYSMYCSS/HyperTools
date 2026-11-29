/** 时间线与 ffmpeg 合成命令生成 */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function formatClock(seconds, withTenths = false) {
  const total = Math.max(0, Number(seconds) || 0)
  const m = Math.floor(total / 60)
  const s = Math.floor(total % 60)
  const base = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  if (!withTenths) return base
  return `${base}.${Math.floor((total % 1) * 10)}`
}

export function videoClipStarts(clips) {
  let cursor = 0
  return clips.map((clip) => {
    const start = Number.isFinite(clip.start) ? clip.start : cursor
    cursor = Math.max(cursor, start + Math.max(0, clip.outPoint - clip.inPoint))
    return start
  })
}

export function timelineDuration(videoClips, audioClips) {
  const videoEnd = videoClipStarts(videoClips).reduce(
    (end, start, i) => Math.max(end, start + (videoClips[i].outPoint - videoClips[i].inPoint)),
    0
  )
  const audioEnd = audioClips.reduce(
    (end, clip) => (clip.muted ? end : Math.max(end, clip.start + (clip.outPoint - clip.inPoint))),
    0
  )
  return Math.max(videoEnd, audioEnd)
}

/**
 * 生成合成命令。inputs 里是已经写进虚拟文件系统的文件名；
 * 视频片段 inputIndex 指向自身输入，音频片段 inputIndex 指向自身音频输入。
 */
export function buildMixArgs({
  inputs,
  videoClips,
  audioClips,
  mode = 'full',
  size = { width: 1280, height: 720 },
  fps = 30,
  crf = 23,
  outputName = 'out.mp4'
}) {
  const filters = []
  const maps = []
  const hasVideo = mode !== 'audio'
  const hasAudio = mode !== 'video'

  if (hasVideo && videoClips.length) {
    const base = `${size.width}:${size.height}`
    const segments = []
    let cursor = 0
    videoClips.forEach((clip) => {
      const start = Number.isFinite(clip.start) ? clip.start : cursor
      if (start > cursor + 0.02) segments.push({ gap: start - cursor })
      segments.push({ clip })
      cursor = start + Math.max(0, clip.outPoint - clip.inPoint)
    })

    segments.forEach((segment, index) => {
      if (segment.gap) {
        filters.push(
          `color=c=black:s=${base}:r=${fps}:d=${segment.gap.toFixed(3)},format=yuv420p,setsar=1[vs${index}]`
        )
      } else {
        const clip = segment.clip
        filters.push(
          `[${clip.inputIndex}:v]trim=start=${clip.inPoint}:end=${clip.outPoint},setpts=PTS-STARTPTS,` +
            `scale=${base}:force_original_aspect_ratio=decrease,pad=${base}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p[vc${index}]`
        )
        filters.push(`[vc${index}]null[vs${index}]`)
      }
    })

    if (segments.length > 1) {
      const labels = segments.map((_, i) => `[vs${i}]`).join('')
      filters.push(`${labels}concat=n=${segments.length}:v=1:a=0[vout]`)
    } else {
      filters.push(`[vs0]null[vout]`)
    }
    maps.push('-map', '[vout]')
  }

  if (hasAudio) {
    const usable = audioClips.filter((clip) => !clip.muted && clip.volume > 0)
    usable.forEach((clip, index) => {
      const delay = Math.max(0, Math.round(clip.start * 1000))
      filters.push(
        `[${clip.inputIndex}:a]atrim=start=${clip.inPoint}:end=${clip.outPoint},asetpts=PTS-STARTPTS,` +
          `volume=${clip.volume},adelay=${delay}|${delay}[a${index}]`
      )
    })
    if (usable.length > 1) {
      const labels = usable.map((_, i) => `[a${i}]`).join('')
      filters.push(`${labels}amix=inputs=${usable.length}:normalize=0:dropout_transition=0[aout]`)
    } else if (usable.length === 1) {
      filters.push(`[a0]anull[aout]`)
    }
    if (usable.length) maps.push('-map', '[aout]')
  }

  const args = []
  inputs.forEach((name) => args.push('-i', name))
  if (filters.length) args.push('-filter_complex', filters.join(';'))
  args.push(...maps)

  if (!hasVideo) {
    args.push('-vn', '-c:a', 'aac', '-b:a', '192k')
  } else {
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-pix_fmt', 'yuv420p')
    if (hasAudio) {
      if (audioClips.some((c) => !c.muted && c.volume > 0)) args.push('-c:a', 'aac', '-b:a', '192k')
      else args.push('-an')
    } else {
      args.push('-an')
    }
  }
  if (hasVideo) args.push('-movflags', '+faststart')
  args.push('-y', outputName)
  return args
}

export function describeCommand(args) {
  return `ffmpeg ${args.map((a) => (/\s|;/.test(a) ? `"${a}"` : a)).join(' ')}`
}
