/**
 * 所有模型 / 语言资源的官方下载地址。
 *
 * 仓库里不再存放模型二进制，页面首次使用时从下面的官方源下载，
 * 再写入浏览器自己的缓存；后续打开直接读缓存。
 *
 * - Whisper / SenseVoice 改由 ModelScope（魔搭）国内站直连下载；
 * - UVR 也改由 ModelScope 的 pengzhendong/uvr-mdx-net 仓直连；
 * - OCR 的 Worker、core 与语言包来自 Tesseract.js 官方 npm CDN 和
 *   tessdata.projectnaptha.com，语言包由 Tesseract 自己写入 IndexedDB。
 */
export const MODELSCOPE_ORIGIN = 'https://modelscope.cn/models'
/** ModelScope 仓库默认分支 */
export const MODELSCOPE_REVISION = 'master'
/** transformers.js 远程路径模板；魔搭是 /models/{repo}/resolve/master/ 结构 */
export const MODELSCOPE_PATH_TEMPLATE = `{model}/resolve/${MODELSCOPE_REVISION}/`

export const HF_ORIGIN = 'https://hf-mirror.com'
/** 镜像站被浏览器 CORS 拦截时，自动回退到官方源 */
export const HF_FALLBACK_ORIGIN = 'https://huggingface.co'

/** 把 hf-mirror.com 的地址换成同路径的官方地址；非镜像地址返回空字符串 */
export function hfFallbackUrl(url) {
  const value = String(url || '')
  if (!value.startsWith(HF_ORIGIN)) return ''
  return `${HF_FALLBACK_ORIGIN}${value.slice(HF_ORIGIN.length)}`
}

/** 统一 Cache API 名称，ASR / 人声分离共用 */
export const MODEL_CACHE_NAME = 'hypertools-models-v1'

export const REMOTE_ASR = {
  /** 英文引擎：Distil-Whisper-small.en（纯英文蒸馏版，q8 约 172MB，比 whisper-small 更小更快更准） */
  whisper: {
    host: `${MODELSCOPE_ORIGIN}/`,
    pathTemplate: MODELSCOPE_PATH_TEMPLATE,
    modelId: 'onnx-community/distil-small.en',
    bytes: 172068091
  },
  sensevoice: {
    root: `${MODELSCOPE_ORIGIN}/gomodels/sherpa/resolve/${MODELSCOPE_REVISION}/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/`,
    model: 'model.int8.onnx',
    tokens: 'tokens.txt'
  },
  /** 旧版 Parakeet 配置保留，便于回滚；当前 UI 已不再提供该引擎 */
  parakeet: {
    fp16: {
      root: `${HF_ORIGIN}/BugCat/parakeet-tdt-0.6b-v3-onnx-fp16/resolve/main/`,
      encoder: 'encoder-model.onnx',
      decoder: 'decoder_joint-model.onnx',
      tokenizer: 'vocab.txt'
    },
    int8: {
      root: `${HF_ORIGIN}/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/main/`,
      encoder: 'encoder-model.int8.onnx',
      decoder: 'decoder_joint-model.int8.onnx',
      tokenizer: 'vocab.txt'
    }
  }
}

/** 人声分离：UVR-MDX-NET-Inst_HQ_4 的 ModelScope ONNX 仓（与旧版 HQ_5 同为 2560 维输入） */
export const REMOTE_UVR = {
  label: 'UVR-MDX-NET-Inst_HQ_4',
  modelUrl: `${MODELSCOPE_ORIGIN}/pengzhendong/uvr-mdx-net/resolve/${MODELSCOPE_REVISION}/UVR-MDX-NET-Inst_HQ_4.onnx`,
  bytes: 59074342
}

/** OCR：Tesseract.js 官方 npm CDN + 官方 tessdata CDN */
export const REMOTE_OCR = {
  workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js',
  corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js',
  langPath: 'https://tessdata.projectnaptha.com/4.0.0',
  cachePath: 'hypertools-ocr'
}

/** 页面只负责选 local / remote；具体地址由各 Worker 按引擎取用。 */
export function remoteAsrRoot(engineId) {
  if (engineId === 'sensevoice') return REMOTE_ASR.sensevoice.root
  if (engineId === 'parakeet-v3') return REMOTE_ASR.parakeet.int8.root
  return ''
}
