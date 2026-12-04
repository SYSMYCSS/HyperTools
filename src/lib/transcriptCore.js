/**
 * 语音转写结果的后处理：分句、时间戳分配、从对白里猜人名、导出。
 * 这里只处理文字和结构，不依赖浏览器 API，方便单独测试。
 */

const SENTENCE_END = /[。！？!?；;]+|\n+/g
const COMMON_SURNAMES = new Set(
  '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万支柯昝管卢莫经房裘缪干解应宗丁宣贲邓郁单杭洪包诸左石崔吉钮龚程嵇邢滑裴陆荣翁荀羊於惠甄曲家封芮羿储靳汲邴糜松井段富巫乌焦巴弓牧隗山谷车侯宓蓬全郗班仰秋仲伊宫宁仇栾暴甘钭厉戎祖武符刘景詹束龙叶幸司韶郜黎蓟薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙池乔阴鬱胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍卻璩桑桂濮牛寿通边扈燕冀郏浦尚农温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终暨居衡步都耿满弘匡国文寇广禄阙东欧殳沃利蔚越夔隆师巩厍聂晁勾敖融冷訾辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红游竺权逯盖益桓公'
)

const STOP_NAMES = new Set([
  '我们', '你们', '他们', '她们', '它们', '大家', '各位', '自己', '别人', '有人',
  '今天', '明天', '昨天', '现在', '刚才', '后来', '以前', '以后', '早上', '晚上',
  '这个', '那个', '这些', '那些', '这里', '那里', '哪里', '什么', '怎么', '为什么',
  '可以', '不是', '就是', '因为', '所以', '但是', '然后', '还有', '如果', '虽然',
  '时候', '东西', '事情', '地方', '问题', '意思', '感觉', '觉得', '知道', '看到',
  '老师', '医生', '同学', '朋友', '哥哥', '姐姐', '弟弟', '妹妹', '爸爸', '妈妈',
  '叔叔', '阿姨', '先生', '女士', '小姐', '老板', '队长', '警察', '护士', '司机',
  '真的', '确实', '其实', '应该', '可能', '一定', '已经', '正在', '马上', '刚刚',
  '这个', '那个', '一次', '一点', '一下', '一种', '一样', '一直', '一起', '一边',
  '这边', '那边', '上次', '这次', '下次', '最后', '首先', '其次', '当然', '不过',
  '谢谢', '对不起', '没关系', '再见', '你好', '您好', '喂', '嗨', '哎', '诶'
])

const ENGLISH_STOP = new Set([
  'The', 'This', 'That', 'These', 'Those', 'There', 'Then', 'Than', 'And', 'But',
  'So', 'If', 'What', 'Why', 'How', 'When', 'Where', 'Who', 'Which', 'Okay', 'OK',
  'Hello', 'Hi', 'Hey', 'Yeah', 'Yes', 'No', 'Not', 'You', 'Your', 'We', 'Our',
  'They', 'Their', 'He', 'She', 'It', 'I', 'Me', 'My', 'Mr', 'Mrs', 'Ms', 'Dr',
  'Please', 'Thank', 'Thanks', 'Sorry', 'Well', 'Just', 'Now', 'Today', 'Tomorrow'
])

const BAD_NAME_START = new Set(
  '我你他她它咱这那哪还就才又也都很大更最不没别要会能可应想听说看觉认以为和跟对给让把被从向在是有做用到去来上中下里外前后时天年日月人话事'.split('')
)

function stripPunctuation(value) {
  return value.replace(/^[「『“"'（(]+|[」』”"'）)]+$/g, '').replace(/[，,。.！!？?：:；;、]/g, '').trim()
}

function normalizeSpaces(text) {
  return String(text || '').replace(/\s+/g, ' ').trim()
}

function isNameLike(value, { allowNickname = true } = {}) {
  const name = stripPunctuation(value)
  if (!name) return false
  if (/^[A-Za-z]/.test(name)) {
    if (name.length < 2 || name.length > 18) return false
    if (ENGLISH_STOP.has(name.split(' ')[0])) return false
    return true
  }
  if (!/^[\u4e00-\u9fa5·]{2,4}$/.test(name)) return false
  if (STOP_NAMES.has(name)) return false
  if (/[的了着过吗呢吧啊呀哦嘛哈]/.test(name)) return false
  if (BAD_NAME_START.has(name[0]) && !COMMON_SURNAMES.has(name[0]) && !'小老阿大'.includes(name[0])) {
    return false
  }
  if (/^(这|那|哪|什|怎|为|因|所|但|然|还|如|虽|时|东|事|地|问|意|感|觉|知|看)/.test(name) && !COMMON_SURNAMES.has(name[0])) {
    return false
  }
  if (COMMON_SURNAMES.has(name[0])) return true
  if (!allowNickname) return false
  return name.length === 2 || name.length === 3
}

function collectMatches(text, regex, kind, lineIndex, weight) {
  const results = []
  regex.lastIndex = 0
  let match = regex.exec(text)
  while (match) {
    const name = stripPunctuation(match[1] || '')
    if (isNameLike(name)) results.push({ name, kind, lineIndex, weight })
    if (match.index === regex.lastIndex) regex.lastIndex += 1
    match = regex.exec(text)
  }
  return results
}

function chunkText(text, targetCount = 0) {
  if (!text) return []
  if (targetCount <= 1 && text.length <= 42) return [text]
  const count = targetCount > 1
    ? Math.min(targetCount, Math.max(2, Math.floor(text.length / 8)))
    : Math.max(1, Math.ceil(text.length / 42))
  const chunks = []
  let rest = text
  while (rest.length > 0) {
    const remaining = count - chunks.length
    if (remaining <= 1) {
      chunks.push(normalizeSpaces(rest))
      break
    }
    const ideal = Math.ceil(rest.length / remaining)
    let take = Math.min(42, Math.max(12, ideal))
    if (rest.length - take < 6) take = rest.length
    if (take < rest.length) {
      let cut = -1
      for (let i = take; i >= Math.max(8, take - 8); i -= 1) {
        if (/[，,、：:；; ]/.test(rest[i - 1])) {
          cut = i
          break
        }
      }
      if (cut > 0) take = cut
    }
    const chunk = normalizeSpaces(rest.slice(0, take))
    if (chunk) chunks.push(chunk)
    rest = rest.slice(take)
  }
  return chunks.length ? chunks : [text]
}

function splitTextByWeights(text, weights) {
  const total = weights.reduce((sum, value) => sum + Math.max(0.1, value), 0)
  const chunks = []
  let cursor = 0
  for (let i = 0; i < weights.length; i += 1) {
    const from = Math.floor((text.length * cursor) / total)
    cursor += Math.max(0.1, weights[i])
    const to = i === weights.length - 1
      ? text.length
      : Math.max(from + 1, Math.floor((text.length * cursor) / total))
    const chunk = normalizeSpaces(text.slice(from, to))
    if (chunk) chunks.push(chunk)
  }
  return chunks
}

function splitTextPieces(text, targetCount = 0) {
  const pieces = text.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [text]
  const cleaned = pieces.map((piece) => normalizeSpaces(piece)).filter(Boolean)
  if (cleaned.length > 1) {
    return cleaned.flatMap((piece) => chunkText(piece, 0))
  }
  return chunkText(cleaned[0] || text, targetCount)
}

/**
 * 把 ASR 的分段时间轴拆成逐句时间轴。
 * 如果模型只给一大段，就优先按本地 VAD 找到的说话区间铺开，否则按字数比例分配。
 */
export function splitSentences(segments, duration, speechSpans = []) {
  const lines = []
  for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
    const segment = segments[segmentIndex]
    const text = normalizeSpaces(segment.text)
    if (!text) continue
    const start = Math.max(0, Number(segment.start) || 0)
    const end = Math.max(start + 0.05, Number(segment.end) || duration || start + 1)
    const useSpans = speechSpans.length > 0
      && segments.length === 1
      && (duration || end) > 0
      && (end - start) >= (duration || end) * 0.8
    const punctuationPieces = (text.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [text])
      .map((piece) => normalizeSpaces(piece))
      .filter(Boolean)
    let cleaned = splitTextPieces(text, 0)
    if (useSpans && punctuationPieces.length <= 1 && speechSpans.length > 1 && text.length >= speechSpans.length * 3) {
      cleaned = splitTextByWeights(text, speechSpans.map((region) => region.end - region.start))
    }
    if (cleaned.length <= 1) {
      lines.push({
        id: `s${lines.length}`,
        start,
        end,
        text: cleaned[0] || text,
        source: segmentIndex
      })
      continue
    }

    const weights = cleaned.map((piece) => Math.max(1, piece.replace(/[，,。.！!？?：:；;、\s]/g, '').length) + 0.8)
    const total = weights.reduce((sum, value) => sum + value, 0)
    const regions = useSpans ? speechSpans : [{ start, end }]
    const speechDuration = regions.reduce((sum, region) => sum + Math.max(0.05, region.end - region.start), 0)
    const mapOffset = (offset) => {
      let remaining = offset
      for (let regionIndex = 0; regionIndex < regions.length; regionIndex += 1) {
        const region = regions[regionIndex]
        const length = Math.max(0.05, region.end - region.start)
        if (remaining <= length || regionIndex === regions.length - 1) {
          return region.start + Math.max(0, Math.min(length, remaining))
        }
        remaining -= length
      }
      return regions[regions.length - 1].end
    }

    let cursor = 0
    for (let i = 0; i < cleaned.length; i += 1) {
      const exactSpan = useSpans && cleaned.length === regions.length
      const from = exactSpan
        ? regions[i].start
        : useSpans
          ? mapOffset((speechDuration * cursor) / total)
          : start + (((end - start) * cursor) / total)
      cursor += weights[i]
      const rawTo = useSpans ? mapOffset((speechDuration * cursor) / total) : start + (((end - start) * cursor) / total)
      const to = exactSpan
        ? regions[i].end
        : i === cleaned.length - 1
          ? (useSpans ? regions[regions.length - 1].end : end)
          : Math.max(from + 0.12, rawTo)
      lines.push({
        id: `s${lines.length}`,
        start: from,
        end: to,
        text: cleaned[i],
        source: segmentIndex
      })
    }
  }
  return lines
}

/**
 * 给每个角色猜一个名字。
 * 线索优先级：自我介绍 > “小明：”这种说话人前缀 > 称呼下一位 > “小明说”。
 */
export function inferRoleNames(lines, speakerCount) {
  const scores = Array.from({ length: speakerCount }, () => new Map())
  const roleConfidence = new Array(speakerCount).fill(0)
  const occurrences = []

  const addScore = (speaker, name, weight) => {
    if (speaker < 0 || speaker >= speakerCount) return
    const current = scores[speaker].get(name) || 0
    scores[speaker].set(name, current + weight)
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const text = normalizeSpaces(line.text)
    const speaker = line.speaker
    occurrences.push(...collectMatches(text, /(?:我是|我叫|我的名字(?:是|叫)|叫我|名字叫)([\u4e00-\u9fa5·]{2,4}|[A-Za-z][A-Za-z .'-]{1,17})/g, 'self', i, 5))
    occurrences.push(...collectMatches(text, /(?:I am|I'm|my name is|call me)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/g, 'self', i, 5))
    occurrences.push(...collectMatches(text, /^([\u4e00-\u9fa5·]{2,4}|[A-Za-z][A-Za-z .'-]{1,17})(?:[：:]|（[^）]*）[：:])/g, 'prefix', i, 4.2))
    occurrences.push(...collectMatches(text, /(?:喂|嗨|哎|诶|你好|您好|早上好|晚上好)[，, ]*([\u4e00-\u9fa5·]{2,4}|[A-Za-z][A-Za-z .'-]{1,17})/g, 'greet', i, 2.4))
    occurrences.push(...collectMatches(text, /(?:Hey|Hi|Hello)[, ]+([A-Z][a-z]+)/g, 'greet', i, 2.4))
    occurrences.push(...collectMatches(text, /^([\u4e00-\u9fa5·]{2,4}|[A-Za-z][A-Za-z .'-]{1,17})(?:[，,！!]|[你您])/g, 'vocative', i, 2.1))
    occurrences.push(...collectMatches(text, /^([A-Z][a-z]+),/g, 'vocative', i, 2.1))
    occurrences.push(...collectMatches(text, /([\u4e00-\u9fa5·]{2,4}|[A-Za-z][A-Za-z .'-]{1,17})(?:说|问|答|道|喊|叫)/g, 'said', i, 1.9))
    occurrences.push(...collectMatches(text, /(?:对|跟|和|告诉|问)([\u4e00-\u9fa5·]{2,4}|[A-Za-z][A-Za-z .'-]{1,17})(?:说|讲|道)/g, 'mention', i, 1.7))
  }

  for (const item of occurrences) {
    const line = lines[item.lineIndex]
    if (item.kind === 'self' || item.kind === 'prefix' || item.kind === 'said' || item.kind === 'mention') {
      addScore(line.speaker, item.name, item.weight)
    } else {
      const next = lines[item.lineIndex + 1]
      if (next) {
        addScore(next.speaker, item.name, item.weight)
        if (next.speaker === line.speaker && lines[item.lineIndex + 2]) {
          addScore(lines[item.lineIndex + 2].speaker, item.name, item.weight * 0.55)
        }
      }
      addScore(line.speaker, item.name, item.weight * 0.35)
    }
  }

  // 同一个名字在本角色台词里出现得越多，稍微加分
  for (let speaker = 0; speaker < speakerCount; speaker += 1) {
    const ownLines = lines.filter((line) => line.speaker === speaker)
    for (const [name] of scores[speaker]) {
      let count = 0
      for (const line of ownLines) if (line.text.includes(name)) count += 1
      if (count > 0) scores[speaker].set(name, scores[speaker].get(name) + Math.min(1.5, count * 0.45))
    }
  }

  const allPairs = []
  for (let speaker = 0; speaker < speakerCount; speaker += 1) {
    for (const [name, score] of scores[speaker]) {
      allPairs.push({ speaker, name, score })
    }
  }
  allPairs.sort((a, b) => b.score - a.score)

  const names = new Array(speakerCount).fill('')
  const usedNames = new Set()
  for (const pair of allPairs) {
    if (names[pair.speaker] || usedNames.has(pair.name)) continue
    if (pair.score < 2.0) continue
    names[pair.speaker] = pair.name
    usedNames.add(pair.name)
    roleConfidence[pair.speaker] = Math.min(1, pair.score / 7)
  }

  const suggestions = scores.map((map) => [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, score]) => ({ name, score: Math.min(1, score / 7) }))
    .filter((item) => item.score > 0.12))

  for (let i = 0; i < speakerCount; i += 1) {
    if (!names[i]) names[i] = `角色${String.fromCharCode(65 + i)}`
  }

  return { names, roleConfidence, suggestions, scores }
}

export function buildRoles(speakerCount, assignments, lines) {
  const { names, roleConfidence, suggestions } = inferRoleNames(lines, speakerCount)
  return Array.from({ length: speakerCount }, (_, index) => {
    const ownLines = lines.filter((line) => line.speaker === index)
    return {
      id: index,
      name: names[index],
      autoName: names[index],
      confidence: roleConfidence[index],
      suggestions: suggestions[index] || [],
      lineCount: ownLines.length,
      duration: ownLines.reduce((sum, line) => sum + Math.max(0, line.end - line.start), 0),
      firstStart: ownLines[0]?.start ?? Infinity
    }
  }).sort((a, b) => a.firstStart - b.firstStart).map((role, index) => ({ ...role, order: index }))
}

export function formatClock(seconds) {
  const value = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(value / 60)
  const secs = value - minutes * 60
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60)
    return `${hours}:${String(minutes % 60).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`
}

function srtTime(seconds) {
  const value = Math.max(0, Number(seconds) || 0)
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  const secs = Math.floor(value % 60)
  const millis = Math.round((value - Math.floor(value)) * 1000)
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`
}

function roleName(roles, speaker) {
  return roles.find((role) => role.id === speaker)?.name || `角色${String.fromCharCode(65 + speaker)}`
}

export function buildTxt({ fileName, duration, roles, lines }) {
  const header = [`音频：${fileName || '未命名'}`, `时长：${formatClock(duration)}`]
  if (roles.length > 1) header.push(`角色：${roles.map((role) => role.name).join(' / ')}`)
  header.push('')
  const body = lines.map((line) => {
    const prefix = roles.length > 1 ? `${roleName(roles, line.speaker)}：` : ''
    return `[${formatClock(line.start)} - ${formatClock(line.end)}] ${prefix}${line.text}`
  })
  return [...header, ...body].join('\r\n')
}

export function buildSrt({ roles, lines }) {
  return lines.map((line, index) => {
    const prefix = roles.length > 1 ? `${roleName(roles, line.speaker)}：` : ''
    return [
      String(index + 1),
      `${srtTime(line.start)} --> ${srtTime(line.end)}`,
      `${prefix}${line.text}`,
      ''
    ].join('\r\n')
  }).join('\r\n')
}

export function buildJson({ fileName, duration, roles, lines, diarization }) {
  return JSON.stringify({
    version: 1,
    fileName,
    duration,
    diarization: {
      method: 'none',
      confidence: diarization?.confidence ?? null,
      speakerCount: roles.length
    },
    roles: roles.map((role) => ({
      id: role.id,
      name: role.name,
      autoName: role.autoName,
      lineCount: role.lineCount,
      duration: Number(role.duration.toFixed(2))
    })),
    lines: lines.map((line) => ({
      id: line.id,
      start: Number(line.start.toFixed(3)),
      end: Number(line.end.toFixed(3)),
      speaker: line.speaker,
      speakerName: roleName(roles, line.speaker),
      text: line.text,
      confidence: line.confidence ?? null
    }))
  }, null, 2)
}
