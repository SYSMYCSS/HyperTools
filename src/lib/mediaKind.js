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

// 安卓上出现过的坑：浏览器把文件交过来时 size 是 0、名字只剩一串数字，
// 看起来像选中了，实际上是个空壳。先尝试真的把字节读一遍：
// 有的提供方 size 报 0 但内容能读出来，那就重建成正常的 File 继续用；
// 读不出来就返回 null，交给页面提示用户换个来源。
const EMPTY_FILE_TIP =
  '这个文件在系统里是空的（0 字节，文件名也只剩数字），当前浏览器没把真实内容交过来。请在手机的「文件管理」里先把文件复制到「下载 / Download」目录再选它，或换系统自带 Chrome 打开本站；也可以直接在电脑上处理。'

export { EMPTY_FILE_TIP }

export async function resolveReadableFile(file, timeoutMs = 20000) {
  if (!file) return null
  if (file.size > 0) return file
  const bytes = await readAllBytes(file, timeoutMs)
  if (!bytes || !bytes.byteLength) return null
  const name = file.name && /\.[a-z0-9]{2,5}$/i.test(file.name) ? file.name : `restored-${Date.now()}`
  return new File([bytes], name, { type: file.type || '', lastModified: Date.now() })
}

function readAllBytes(file, timeoutMs) {
  return new Promise((resolve) => {
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      resolve(value)
    }
    try {
      file
        .arrayBuffer()
        .then((buffer) => finish(buffer))
        .catch(() => finish(null))
    } catch (e) {
      finish(null)
    }
    setTimeout(() => finish(null), timeoutMs)
  })
}