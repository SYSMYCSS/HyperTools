<template>
  <section class="page">
    <header class="page-head">
      <div class="head-text">
        <div class="title-row">
          <h2>文件导入诊断</h2>
          <span class="chip">临时页面</span>
        </div>
        <p class="desc">用来确认手机浏览器到底把文件交给我们时带了什么信息。三个输入框配置不同，分别点一次、选同一个音频文件。</p>
      </div>
    </header>

    <div class="page-body">
      <div class="diag">
        <div class="diag-env">
          <p><strong>浏览器</strong> {{ env.ua }}</p>
          <p><strong>视口</strong> {{ env.viewport }}</p>
        </div>

        <div v-for="probe in probes" :key="probe.id" class="diag-card">
          <div class="diag-head">
            <h3>{{ probe.label }}</h3>
            <code>{{ probe.code }}</code>
          </div>
          <label class="diag-pick">
            <input
              :ref="(el) => setInput(probe.id, el)"
              type="file"
              :accept="probe.accept || undefined"
              :multiple="probe.multiple"
              @click="log(probe.id, 'click 事件触发')"
              @change="onChange(probe, $event)"
            />
            点这里选择文件
          </label>
          <p class="diag-state">点击次数 {{ probe.clicks }} · change 次数 {{ probe.changes }}</p>
          <ul v-if="probe.files.length" class="diag-files">
            <li v-for="(f, i) in probe.files" :key="i">
              <span class="diag-name">{{ f.name || '(空文件名)' }}</span>
              <span class="diag-meta">type={{ f.type || '(空)' }} · size={{ f.size }} 字节 · lastModified={{ f.lastModified }}</span>
              <span class="diag-meta">实读字节：{{ f.readText }}</span>
            </li>
          </ul>
          <p v-else class="diag-empty">还没有收到文件</p>
        </div>

        <div class="diag-log">
          <h3>事件日志</h3>
          <ol>
            <li v-for="(line, i) in logs" :key="i">{{ line }}</li>
          </ol>
          <p v-if="!logs.length" class="diag-empty">暂无</p>
        </div>

        <button class="cv-mini solid" type="button" @click="copyReport">复制诊断结果</button>
        <p v-if="copied" class="diag-copied">已复制，可以直接粘贴发给我</p>
      </div>
    </div>
  </section>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'

const inputs = {}
const copied = ref(false)
const logs = ref([])
const env = reactive({ ua: '', viewport: '' })

const probes = reactive([
  { id: 'a', label: 'A：音频转换当前配置', code: 'accept="audio/*,video/*" multiple', accept: 'audio/*,video/*', multiple: true, clicks: 0, changes: 0, files: [] },
  { id: 'b', label: 'B：单一类型', code: 'accept="audio/*"', accept: 'audio/*', multiple: false, clicks: 0, changes: 0, files: [] },
  { id: 'c', label: 'C：不加任何限制', code: '无 accept / 单选', accept: '', multiple: false, clicks: 0, changes: 0, files: [] }
])

function setInput(id, el) {
  if (el) inputs[id] = el
}

function log(id, text) {
  const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  logs.value.unshift(`${stamp} · ${id.toUpperCase()} · ${text}`)
  if (logs.value.length > 40) logs.value.pop()
}

function onChange(probe, event) {
  probe.changes += 1
  const list = Array.from(event.target.files || [])
  probe.files = list.map((file) => ({ name: file.name, type: file.type, size: file.size, lastModified: file.lastModified, readText: '读取中…', raw: file }))
  log(probe.id, `change 触发，files.length=${list.length}`)
  list.forEach((file, index) => {
    log(probe.id, `文件 ${file.name || '(无名)'} · type=${file.type || '(空)'} · ${file.size} 字节`)
    readBytes(file).then((text) => {
      if (probe.files[index]) probe.files[index].readText = text
      log(probe.id, `实读 ${file.name || '(无名)'} → ${text}`)
    })
  })
  // 立刻清空，方便重复测同一个文件
  event.target.value = ''
}

function readBytes(file) {
  return new Promise((resolve) => {
    try {
      file
        .arrayBuffer()
        .then((buffer) => resolve(buffer.byteLength ? `${buffer.byteLength} 字节（内容可用）` : '0 字节（空壳）'))
        .catch((err) => resolve(`读取失败：${err?.name || err}`))
    } catch (err) {
      resolve(`读取失败：${err?.name || err}`)
    }
    setTimeout(() => resolve('超过 20 秒没读完'), 20000)
  })
}

function copyReport() {
  const lines = [
    `UA: ${env.ua}`,
    `视口: ${env.viewport}`,
    ...probes.map((p) => `${p.label} | ${p.code} | 点击${p.clicks}次 change${p.changes}次 | ` + (p.files.length ? p.files.map((f) => `${f.name || '(无名)'} type=${f.type || '(空)'} size=${f.size}`).join('; ') : '无文件')),
    '--- 日志 ---',
    ...logs.value
  ]
  const text = lines.join('\n')
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => { copied.value = true })
  } else {
    window.prompt('复制下面的内容', text)
  }
}

onMounted(() => {
  env.ua = navigator.userAgent
  env.viewport = `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x`
  probes.forEach((p) => {
    const el = inputs[p.id]
    if (el) el.addEventListener('click', () => { p.clicks += 1; log(p.id, '原生 click 计数 +1') })
  })
  log('sys', '页面就绪')
})
</script>

<style scoped>
.diag {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 760px;
}

.diag-env {
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--panel-soft);
  font-size: 12px;
  line-height: 1.8;
  color: var(--text-2);
  word-break: break-all;
}

.diag-card {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--panel);
}

.diag-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
}

.diag-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.diag-head code {
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 11px;
  color: var(--muted);
}

.diag-pick {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
  padding: 14px;
  border: 1px dashed var(--border-strong);
  border-radius: 10px;
  font-size: 13px;
  color: var(--accent);
  cursor: pointer;
}

.diag-pick input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.diag-state {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.diag-files {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.diag-files li {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--accent-soft);
  font-size: 12px;
  line-height: 1.6;
}

.diag-name {
  display: block;
  font-weight: 600;
  word-break: break-all;
}

.diag-meta {
  color: var(--text-2);
  word-break: break-all;
}

.diag-empty {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.diag-log {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--panel);
}

.diag-log h3 {
  margin: 0 0 8px;
  font-size: 14px;
}

.diag-log ol {
  margin: 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 11.5px;
  color: var(--text-2);
  word-break: break-all;
}

.diag-copied {
  margin: 0;
  font-size: 12px;
  color: var(--accent);
}
</style>