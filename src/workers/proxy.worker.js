/**
 * 预览代理生成 Worker
 *
 * 关键帧稀疏的素材（例如整段只有开头一个关键帧的录屏）每次定位都要从关键帧解码过来，
 * 4K 长视频一次定位就要十几秒。这里用 mediabunny 的 Conversion 在后台把素材压成
 * 720p、每 0.5 秒一个关键帧的代理文件，预览改用代理，导出仍用原片。
 */
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  canEncodeVideo
} from 'mediabunny'

let running = null

self.onmessage = async (event) => {
  const message = event.data || {}
  if (message.type === 'cancel') {
    try {
      await running?.cancel()
    } catch {
      /* noop */
    }
    return
  }
  if (message.type !== 'build') return

  const { id, file, width, height, bitrate, keyFrameInterval } = message
  try {
    const result = await build(file, { width, height, bitrate, keyFrameInterval }, (progress) => {
      self.postMessage({ type: 'progress', id, progress })
    })
    self.postMessage({ type: 'done', id, buffer: result.buffer, mime: result.mime }, [result.buffer])
  } catch (error) {
    self.postMessage({ type: 'error', id, message: error?.message || String(error) })
  }
}

async function pickFormat(width, height, bitrate) {
  // 有硬件 H.264 编码器时最快；没有就退回 WebM（VP9/VP8）
  if (await canEncodeVideo('avc', { width, height, bitrate }).catch(() => false)) {
    return { codec: 'avc', mime: 'video/mp4', createFormat: () => new Mp4OutputFormat() }
  }
  if (await canEncodeVideo('vp9', { width, height, bitrate }).catch(() => false)) {
    return { codec: 'vp9', mime: 'video/webm', createFormat: () => new WebMOutputFormat() }
  }
  if (await canEncodeVideo('vp8', { width, height, bitrate }).catch(() => false)) {
    return { codec: 'vp8', mime: 'video/webm', createFormat: () => new WebMOutputFormat() }
  }
  return null
}

async function build(file, options, onProgress) {
  const choice = await pickFormat(options.width, options.height, options.bitrate)
  if (!choice) throw new Error('当前浏览器没有可用的视频编码器，无法生成预览代理')

  const input = new Input({
    source: new BlobSource(file, { maxCacheSize: 8 * 1024 * 1024 }),
    formats: ALL_FORMATS
  })
  try {
    const output = new Output({ format: choice.createFormat(), target: new BufferTarget() })
    const conversion = await Conversion.init({
      input,
      output,
      video: {
        width: options.width,
        height: options.height,
        fit: 'contain',
        codec: choice.codec,
        bitrate: options.bitrate,
        keyFrameInterval: options.keyFrameInterval,
        forceTranscode: true
      },
      audio: { discard: true },
      showWarnings: false
    })
    if (!conversion.isValid) throw new Error('代理转码配置无效')
    conversion.onProgress = (progress) => onProgress(progress)
    running = conversion
    await conversion.execute()
    running = null
    const buffer = output.target.buffer
    if (!buffer) throw new Error('代理转码没有产出数据')
    return { buffer, mime: choice.mime }
  } finally {
    running = null
    input.dispose()
  }
}
