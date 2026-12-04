<template>
  <section class="page">
    <header class="page-head">
      <div class="head-icon">
        <ToolIcon name="codec" />
      </div>
      <div class="head-text">
        <div class="title-row">
          <h2>编码解码</h2>
          <span class="chip ok">本地处理</span>
        </div>
        <p class="desc">Base 全家桶、URL / HTML / Unicode / Quoted-Printable 与 JWT 解析，输入后即时转换。</p>
      </div>
      <div class="engine">
        <span class="dot" />
        浏览器本地
      </div>
    </header>

    <div class="page-body">
      <div class="codec-page">
        <div class="codec-layout">
          <section class="cv-panel codec-panel">
            <div class="cv-head">
              <h3>{{ mode === 'encode' ? '原文' : '待解码文本' }}</h3>
              <span class="cv-hint">{{ currentFormat.group }}</span>
            </div>

            <div class="codec-toolbar">
              <div class="codec-seg" role="group" aria-label="转换方向">
                <button
                  type="button"
                  class="codec-seg-btn"
                  :class="{ active: mode === 'encode' }"
                  :disabled="currentFormat.decodeOnly"
                  @click="mode = 'encode'"
                >编码</button>
                <button
                  type="button"
                  class="codec-seg-btn"
                  :class="{ active: mode === 'decode' }"
                  @click="mode = 'decode'"
                >解码</button>
              </div>

              <select v-model="formatId" class="cv-select codec-format" aria-label="编码格式">
                <optgroup v-for="group in formatGroups" :key="group.name" :label="group.name">
                  <option v-for="format in group.formats" :key="format.id" :value="format.id">{{ format.name }}</option>
                </optgroup>
              </select>
            </div>

            <textarea
              v-model="input"
              class="codec-textarea"
              :placeholder="inputPlaceholder"
              spellcheck="false"
            />

            <div class="codec-meta">
              <span>{{ input.length }} 字符</span>
              <span class="codec-meta-actions">
                <button class="cv-mini" type="button" @click="loadSample">示例</button>
                <button class="cv-mini" type="button" :disabled="!input" @click="input = ''">清空</button>
              </span>
            </div>

            <p v-if="currentFormat.decodeOnly" class="codec-note">JWT 解析只读取 header / payload，不校验签名，也不会连接服务器。</p>
          </section>

          <section class="cv-panel codec-panel">
            <div class="cv-head">
              <h3>{{ mode === 'encode' ? '编码结果' : '解码结果' }}</h3>
              <span v-if="!error" class="cv-hint">{{ output.length }} 字符</span>
            </div>

            <textarea
              class="codec-textarea codec-output"
              :value="output"
              readonly
              :placeholder="outputPlaceholder"
              spellcheck="false"
            />

            <p v-if="error" class="codec-error">{{ error }}</p>

            <div class="codec-meta">
              <span>{{ mode === 'encode' ? '编码完成' : '解码完成' }}</span>
              <span class="codec-meta-actions">
                <button class="cv-mini" type="button" :disabled="!output" @click="copyOutput">
                  {{ copied ? '已复制' : '复制' }}
                </button>
                <button
                  class="cv-mini"
                  type="button"
                  :disabled="!output || !!error || currentFormat.decodeOnly"
                  @click="swap"
                >转换方向</button>
              </span>
            </div>

            <p class="codec-note">Base 系列按 UTF-8 字节处理；解码结果不是 UTF-8 时可能出现替换字符。</p>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import ToolIcon from '../components/ToolIcon.vue'
import { encodingFormats, getEncodingFormat, getSampleText } from '../lib/encodings'

const mode = ref('encode')
const formatId = ref('base64')
const input = ref('')
const copied = ref(false)
let copyTimer = 0

const currentFormat = computed(() => getEncodingFormat(formatId.value))

const formatGroups = computed(() => {
  const groups = []
  for (const format of encodingFormats) {
    let group = groups.find((item) => item.name === format.group)
    if (!group) {
      group = { name: format.group, formats: [] }
      groups.push(group)
    }
    group.formats.push(format)
  }
  return groups
})

const result = computed(() => {
  if (!input.value) return { text: '', error: '' }
  try {
    const format = currentFormat.value
    if (mode.value === 'encode') {
      if (format.decodeOnly || !format.encode) return { text: '', error: '这个格式只支持解码。' }
      return { text: format.encode(input.value), error: '' }
    }
    return { text: format.decode(input.value), error: '' }
  } catch (err) {
    return { text: '', error: err?.message || '转换失败，请检查输入。' }
  }
})

const output = computed(() => result.value.text)
const error = computed(() => result.value.error)

const inputPlaceholder = computed(() => {
  if (mode.value === 'encode') return '在这里输入要编码的文字，例如：Hello, 世界 👋'
  return currentFormat.value.decodeOnly ? '粘贴 JWT，例如：eyJhbGciOi...' : '粘贴要解码的文本'
})

const outputPlaceholder = computed(() => (input.value ? '' : '转换结果会显示在这里'))

watch(formatId, () => {
  if (currentFormat.value.decodeOnly && mode.value === 'encode') mode.value = 'decode'
  copied.value = false
})

function loadSample() {
  const format = currentFormat.value
  if (mode.value === 'decode') {
    input.value = format.sample || format.encode?.(sampleFor(format)) || ''
  } else {
    input.value = sampleFor(format)
  }
  copied.value = false
}

function sampleFor(format) {
  if (format.id === 'z85') return 'Hello, world!123'
  return getSampleText()
}

async function copyOutput() {
  if (!output.value) return
  try {
    await navigator.clipboard.writeText(output.value)
    copied.value = true
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => { copied.value = false }, 1600)
  } catch {
    copied.value = false
  }
}

function swap() {
  if (!output.value || error.value || currentFormat.value.decodeOnly) return
  input.value = output.value
  mode.value = mode.value === 'encode' ? 'decode' : 'encode'
  copied.value = false
}
</script>

<style scoped>
.codec-page {
  max-width: 1080px;
  min-height: 100%;
  margin: 0 auto;
}

.codec-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  align-items: stretch;
}

.page-head > .engine {
  margin-left: auto;
}

.codec-panel {
  min-height: 560px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.codec-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.codec-seg {
  display: inline-flex;
  flex: none;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--panel-soft);
}

.codec-seg-btn {
  height: 28px;
  padding: 0 13px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.codec-seg-btn.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.codec-seg-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.codec-format {
  flex: 1;
  min-width: 0;
}

.codec-textarea {
  width: 100%;
  min-height: 330px;
  flex: 1;
  box-sizing: border-box;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
  color: var(--text);
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.65;
  resize: vertical;
}

.codec-textarea:focus {
  outline: none;
  border-color: var(--accent-line);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.codec-output {
  color: var(--text-2);
  word-break: break-all;
}

.codec-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
  color: var(--muted);
}

.codec-meta-actions {
  display: inline-flex;
  gap: 6px;
}

.codec-error {
  margin: 0;
  padding: 9px 11px;
  border: 1px solid rgba(207, 68, 68, 0.24);
  border-radius: 8px;
  background: rgba(207, 68, 68, 0.06);
  color: #cf4444;
  font-size: 11.5px;
  line-height: 1.6;
}

.codec-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

@media (max-width: 900px) {
  .codec-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .codec-panel {
    min-height: 430px;
  }

  .codec-textarea {
    min-height: 260px;
  }
}

@media (max-width: 620px) {
  .page-head > .engine {
    display: none;
  }

  .codec-toolbar {
    align-items: stretch;
  }

  .codec-format {
    width: 100%;
  }
}
</style>
