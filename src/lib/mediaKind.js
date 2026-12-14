// 判断选择进来的文件属于哪一类。
// 安卓各家文件管理器 / content:// 提供方经常给出空的 MIME 类型，
// 或者把 mp3 报成 application/octet-stream，单靠 file.type 会把正常文件挡掉，
// 所以这里统一按「MIME → 扩展名 → 空类型放行」三级判断。

const AUDIO_EXT =
  /\.(mp3|mp2|mpga|m4a|m4b|m4r|wav|wave|flac|ogg|oga|opus|aac|aiff|aif|aifc|wma|amr|ac3|mka|weba|caf|ape|wv|au|snd|mid|midi|3gp|3gpp|mp4|m4v|mov|webm|mkv)$/i

const VIDEO_EXT = /\.(mp4|m4v|mkv|mov|webm|avi|flv|ts|m2ts|mts|wmv|mpg|mpeg|3gp|3gpp|ogv|rmvb|asf|vob)$/i

const IMAGE_EXT = /\.(png|jpe?g|jfif|webp|bmp|gif|avif|heic|heif|tiff?|svg)$/i

function mime(file) {
  return (file?.type || '').toLowerCase()
}

function name(file) {
  return (file?.name || '').toLowerCase()
}

// 空 MIME 或通用二进制类型：安卓常见，交给后续解码环节判断
function unknownMime(file) {
  const t = mime(file)
  return t === '' || t === 'application/octet-stream' || t === 'binary/octet-stream'
}

export function isAudioFile(file) {
  const t = mime(file)
  if (t.startsWith('audio/')) return true
  if (AUDIO_EXT.test(name(file)) && !VIDEO_EXT.test(name(file))) return true
  if (t.startsWith('video/')) return false
  return unknownMime(file)
}

export function isVideoFile(file) {
  const t = mime(file)
  if (t.startsWith('video/')) return true
  if (VIDEO_EXT.test(name(file))) return true
  if (t.startsWith('audio/') || t.startsWith('image/')) return false
  return unknownMime(file)
}

export function isImageFile(file) {
  const t = mime(file)
  if (t.startsWith('image/')) return true
  if (IMAGE_EXT.test(name(file))) return true
  return unknownMime(file)
}

// 出错提示里带上文件的真实类型，方便用户反馈
export function describeFile(file) {
  const type = file?.type || '未知类型'
  const size = file?.size || 0
  const mb = size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`
  return `${file?.name || '未命名'}（${type}，${mb}）`
}