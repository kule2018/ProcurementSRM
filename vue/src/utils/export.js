/**
 * Excel 导出工具。
 *
 * 后端导出接口返回的是二进制 xlsx 流，
 * 这里统一转成浏览器下载，并用当前查询条件命名文件。
 */
import request from './request'

export async function exportExcel(url, params = {}, filename = 'export') {
  const res = await request.get(url, {
    params,
    responseType: 'blob',
    // 导出接口返回的是文件流，不走统一 JSON 包装
    transformResponse: [(data) => data],
    headers: { 'Content-Type': 'application/json' },
  })

  const blob = res instanceof Blob ? res : new Blob([res])
  const href = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = `${filename}_${formatStamp()}.xlsx`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.URL.revokeObjectURL(href)
}

function formatStamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`
}
