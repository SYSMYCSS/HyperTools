/**
 * 画面驱动引擎（mediabunny + WebCodecs）
 *
 * 不再使用 <video> 元素取帧。核心模型：
 *
 * 1. locate(time)：定位。先查目标处的关键帧：
 *    - 关键帧在当前解码位置之前 → 继续当前前向解码流（拖动时间轴时不会每动一下就从关键帧重解）；
 *    - 否则 → 从关键帧重起一条流。画面都按解码进度逐帧冒出来。
 * 2. play(time)：播放。同一条流切成播放模式，逐帧跟随播放头。
 * 3. tick(time)：每个动画帧把已到时间的帧换成当前帧；
 *    播放时严重落后的帧直接丢弃，避免“解码跟不上就快放追进度”。
 *
 * 注意：关键帧很稀疏的素材（比如整段只有开头一个关键帧的录屏），
 * 定位到远处必然要从关键帧解码过来，这是编码格式决定的，只能靠“别重复解码”和
 * “别让时钟跑在画面前面”来保证体验。
 */

let mediabunnyPromise = null

function loadMediabunny() {
  if (!mediabunnyPromise) {
    mediabunnyPromise = import('mediabunny').catch((error) => {
      mediabunnyPromise = null
      throw error
    })
  }
  return mediabunnyPromise
}

export function canUseWebCodecs() {
  return typeof window !== 'undefined' && typeof window.VideoDecoder !== 'undefined'
}

/** 播放队列上限：别把几十帧 4K 画面堆在内存里 */
const MAX_QUEUED_FRAMES = 4
/** 播放时落后超过这个时长就丢帧，而不是逐帧快放 */
const STALE_FRAME_WINDOW = 0.15

class WebCodecsPlayer {
  constructor(input, track, meta, startTime, VideoSampleSinkCtor, EncodedPacketSinkCtor) {
    this.kind = 'webcodecs'
    this.meta = meta
    this.onError = null

    this.input = input
    this.track = track
    this.startTime = startTime || 0
    this.Sink = VideoSampleSinkCtor
    this.PacketSink = EncodedPacketSinkCtor
    this.sink = null
    this.packetSink = null
    this.locateQueue = Promise.resolve()

    this.current = null
    this.queue = []
    this.streaming = false
    this.mode = 'idle' // idle | locate | play
    this.streamStart = 0
    this.streamTarget = 0
    this.lastTs = null
    this.located = false

    this.token = 0
    this.spaceWaiters = []
    this.locateResolvers = []
    // 拖动中允许画面“逐帧追赶”指针；松手后只等目标帧，不再快速闪过中间内容
    this.skim = false
    this.disposed = false
  }

  _sink() {
    if (!this.sink) {
      this.sink = new this.Sink(this.track, {
        hardwareAcceleration: 'no-preference',
        optimizeForLatency: true
      })
    }
    return this.sink
  }

  /* ---------------- 帧管理 ---------------- */

  _setCurrent(sample) {
    if (this.current && this.current !== sample) {
      try {
        this.current.close()
      } catch {
        /* noop */
      }
    }
    this.current = sample || null
  }

  _clearQueue() {
    for (const sample of this.queue) {
      try {
        sample.close()
      } catch {
        /* noop */
      }
    }
    this.queue.length = 0
    this._notifySpace()
  }

  _notifySpace() {
    const waiters = this.spaceWaiters
    this.spaceWaiters = []
    for (const resolve of waiters) resolve()
  }

  _waitSpace(token) {
    return new Promise((resolve) => {
      if (token !== this.token) {
        resolve()
        return
      }
      this.spaceWaiters.push(resolve)
    })
  }

  _fail(error) {
    if (this.disposed) return
    console.warn('[videoPlayer] 解码失败', error)
    if (typeof this.onError === 'function') this.onError(error)
  }

  /* ---------------- 定位 ---------------- */

  /**
   * 定位到 time（片源内的秒数）。返回的 Promise 在画面到达目标附近时兑现，
   * 但界面不需要等它——帧会一边解码一边通过 tick() 画出来。
   */
  locate(time, skim = false) {
    if (this.disposed) return Promise.resolve()
    const target = Math.max(0, time)
    const absolute = this.startTime + target
    this.skim = skim

    // 当前帧已经盖住目标，或同一次定位已经完成：直接返回，不重复解码
    if (this._covers(absolute)) return Promise.resolve()
    if (this.located && Math.abs(this.streamTarget - absolute) < 0.002) return Promise.resolve()

    // 决策（查关键帧、决定继续还是重起流）串行排队，避免拖动时几十个请求互相打架；
    // 注意排队只等决策，不等解码完成，否则拖动会被前一帧卡住。
    const decision = this.locateQueue.then(() => this._applyLocate(absolute)).catch(() => {})
    this.locateQueue = decision
    return decision.then(() => this._waitLocated(absolute))
  }

  async _applyLocate(absolute) {
    if (this.disposed) return
    const decodePos = this.lastTs ?? this.streamStart ?? absolute
    const forward = absolute >= decodePos - 0.05
    // 目标处的关键帧在当前解码位置之前：继续解码更便宜；否则重起一条流从关键帧解
    const keyTs = await this._keyframeAt(absolute)
    if (this.disposed) return

    if (this.streaming && forward && keyTs <= decodePos + 0.001) {
      this.mode = 'locate'
      this.streamTarget = absolute
      this.located = false
      this._checkLocated()
      return
    }

    this._startStream(absolute, 'locate')
  }

  _waitLocated(absolute) {
    if (this.disposed || this._covers(absolute)) return Promise.resolve()
    return new Promise((resolve) => this.locateResolvers.push(resolve))
  }

  _keyframeAt(absolute) {
    if (!this.packetSink) this.packetSink = new this.PacketSink(this.track)
    return this.packetSink
      .getKeyPacket(absolute)
      .then((packet) => (packet ? packet.timestamp : 0))
      .catch(() => 0)
  }

  /** 相邻两个关键帧的间隔（秒）；整段只有一个关键帧时返回 Infinity */
  async keyframeGap() {
    if (this.disposed) return Infinity
    try {
      if (!this.packetSink) this.packetSink = new this.PacketSink(this.track)
      const first = await this.packetSink.getFirstKeyPacket()
      if (!first) return Infinity
      const next = await this.packetSink.getNextKeyPacket(first)
      return next ? next.timestamp - first.timestamp : Infinity
    } catch {
      return Infinity
    }
  }

  _covers(absolute) {
    const sample = this.current
    if (!sample) return false
    return sample.timestamp <= absolute + 0.001 && sample.timestamp + (sample.duration || 0) > absolute - 0.001
  }

  _checkLocated() {
    if (this.mode !== 'locate' || this.located) return
    const sample = this.current
    if (!sample) return
    if (sample.timestamp + (sample.duration || 0) > this.streamTarget - 0.001) {
      this.located = true
      this._resolveLocate()
    }
  }

  _resolveLocate() {
    const waiters = this.locateResolvers
    this.locateResolvers = []
    for (const resolve of waiters) resolve()
  }

  isLocating() {
    return this.mode === 'locate' && !this.located
  }

  /** 0~1：当前定位解码到了哪（用于界面显示“正在定位 xx%”） */
  locateProgress() {
    if (this.located) return 1
    if (this.mode !== 'locate' || !this.streaming) return 0
    const span = this.streamTarget - this.streamStart
    if (span <= 0.05) return 0
    const pos = (this.lastTs ?? this.streamStart) - this.streamStart
    return Math.max(0, Math.min(1, pos / span))
  }

  /* ---------------- 播放 ---------------- */

  play(time) {
    if (this.disposed) return
    const target = Math.max(0, time)
    if (this.streaming) {
      if (this.mode === 'play') return
      // 定位流直接转成播放流，省掉一次重新解码
      this.mode = 'play'
      this.located = true
      this._resolveLocate()
      return
    }
    this._startStream(this.startTime + target, 'play')
  }

  pause() {
    if (this.disposed) return
    // 定位流不打断，否则画面会停在旧帧上等不到结果
    if (this.mode === 'play') this._stopStream()
  }

  _startStream(absolute, mode) {
    this._stopStream()
    this.token += 1
    this.streaming = true
    this.mode = mode
    this.streamStart = absolute
    this.streamTarget = absolute
    this.lastTs = null
    this.located = false
    this._pump(this.token, absolute)
  }

  _stopStream() {
    if (this.streaming) {
      this.token += 1
      this.streaming = false
      this._clearQueue()
    }
    this.mode = 'idle'
    // 被新定位取代的旧等待者直接放行，别让调用方等到超时
    this._resolveLocate()
  }

  async _pump(token, startAbsolute) {
    try {
      for await (const sample of this._sink().samples(startAbsolute)) {
        if (token !== this.token || this.disposed) {
          sample.close()
          break
        }
        this.lastTs = sample.timestamp
        this.queue.push(sample)
        while (this.queue.length >= MAX_QUEUED_FRAMES && token === this.token) {
          await this._waitSpace(token)
        }
        if (token !== this.token || this.disposed) {
          const index = this.queue.indexOf(sample)
          if (index >= 0) {
            this.queue.splice(index, 1)
            sample.close()
          }
          break
        }
      }
    } catch (error) {
      this._fail(error)
    } finally {
      // 流走到片尾还没命中目标（比如定位到最后一帧之后），别让等待者一直挂着
      if (token === this.token && this.mode === 'locate') {
        this.located = true
        this._resolveLocate()
      }
    }
  }

  /**
   * 每个动画帧调用。time 是片源内的秒数（片段入点 + 时间线偏移）。
   * 定位时最多吃到目标往后 1 帧；播放时只吃播放头之前的帧，落后太多的直接丢。
   */
  tick(time) {
    if (this.disposed || !this.streaming) return
    const absolute = this.startTime + time
    const limit = this.mode === 'locate' ? absolute + 0.05 : absolute + 0.015
    let consumed = false

    while (this.queue.length) {
      const head = this.queue[0]
      if (this.current !== null && head.timestamp > limit) break
      const behind =
        head.timestamp + (head.duration || 0) <
        (this.mode === 'locate' ? this.streamTarget - 0.3 : absolute - STALE_FRAME_WINDOW)
      // 播放时落后太多的帧直接丢掉，但至少保留一帧，否则会永远停在旧画面上；
      // 定位时除非还在拖动（skim），否则也丢掉离目标太远的帧，避免“快速闪过一大段”
      const stale =
        this.current !== null &&
        behind &&
        (this.mode === 'play' ? this.queue.length > 1 : !this.skim)
      this.queue.shift()
      consumed = true
      if (stale) {
        head.close()
        continue
      }
      this._setCurrent(head)
    }

    // 只要消费过队列就要唤醒解码泵，包括“整批都被丢掉”的情况
    if (consumed) this._notifySpace()
    this._checkLocated()
  }

  /* ---------------- 绘制 ---------------- */

  draw(ctx, canvas) {
    const sample = this.current
    if (!sample) return false
    const vw = sample.displayWidth || sample.codedWidth
    const vh = sample.displayHeight || sample.codedHeight
    if (!vw || !vh) return false
    const scale = Math.min(canvas.width / vw, canvas.height / vh)
    const w = vw * scale
    const h = vh * scale
    try {
      sample.draw(ctx, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
      return true
    } catch {
      return false
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.token += 1
    this.streaming = false
    this._clearQueue()
    this._setCurrent(null)
    this._resolveLocate()
    try {
      this.input.dispose()
    } catch {
      /* noop */
    }
  }
}

/**
 * 打开一个视频文件；容器或编码不支持时返回 null。
 * @param {File|Blob} file
 */
export async function createVideoPlayer(file) {
  if (!canUseWebCodecs()) return null
  const { ALL_FORMATS, BlobSource, Input, VideoSampleSink, EncodedPacketSink } = await loadMediabunny()
  const input = new Input({
    source: new BlobSource(file, { maxCacheSize: 12 * 1024 * 1024 }),
    formats: ALL_FORMATS
  })
  try {
    if (!(await input.canRead())) {
      input.dispose()
      return null
    }
    const track = await input.getPrimaryVideoTrack()
    if (!track) {
      input.dispose()
      return null
    }
    if (!(await track.canDecode())) {
      input.dispose()
      return null
    }
    const startTime = (await input.getFirstTimestamp([track])) || 0
    const endTime = (await input.getDurationFromMetadata([track])) ?? (await input.computeDuration([track]))
    const duration = Math.max(0, endTime - startTime)
    const width = await track.getDisplayWidth()
    const height = await track.getDisplayHeight()
    if (!duration || !width || !height) {
      input.dispose()
      return null
    }
    return new WebCodecsPlayer(input, track, { duration, width, height }, startTime, VideoSampleSink, EncodedPacketSink)
  } catch (error) {
    console.warn('[videoPlayer] 打开视频失败', error)
    try {
      input.dispose()
    } catch {
      /* noop */
    }
    return null
  }
}
