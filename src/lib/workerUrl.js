/**
 * Worker 脚本同源化。
 *
 * 背景：热铁盒这类静态托管会把 HTML 里的脚本地址改写成 CDN 域名，
 * 于是 Vite 用 import.meta.url 算出来的 Worker 地址也指向 CDN。
 * 而浏览器构造 Worker 时脚本必须同源（跨源脚本即使带
 * Access-Control-Allow-Origin: * 也会同步抛
 * "Failed to construct 'Worker': ... cannot be accessed from origin"），
 * 所以这里把 Worker 文件名重新拼回站点自身的 assets 目录。
 *
 * 站点同源下 /assets/xxx.worker-hash.js 是同样可访问的（同一份构建产物），
 * 因此只需替换 origin 与路径前缀，不需要额外上传任何文件。
 *
 * @param {string} workerUrl 由 `?worker&url` 导入得到的 Worker 地址
 * @returns {string} 可直接用于 new Worker() 的同源地址
 */
export function sameOriginWorkerUrl(workerUrl) {
  if (!workerUrl) return workerUrl
  let resolved
  try {
    resolved = new URL(workerUrl, import.meta.url)
  } catch {
    return workerUrl
  }
  // 开发服务器 / 已同源时保持原样（dev 下是 /src/...?worker_file&type=module）
  if (resolved.origin === window.location.origin) return resolved.href
  const marker = '/assets/'
  const index = resolved.pathname.lastIndexOf(marker)
  const fileName = resolved.pathname.slice(resolved.pathname.lastIndexOf('/') + 1)
  if (index < 0 || !fileName) return resolved.href
  const relative = resolved.pathname.slice(index + 1)
  const base = new URL(import.meta.env.BASE_URL, window.location.href)
  return new URL(relative, base).href
}
