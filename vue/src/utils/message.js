/** 轻量全局提示：不引第三方 UI 库 */
let container = null

function ensureContainer() {
  if (container && document.body.contains(container)) return container
  container = document.createElement('div')
  container.style.cssText =
    'position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;'
  document.body.appendChild(container)
  return container
}

function show(message, type = 'info', duration = 2600) {
  const box = ensureContainer()
  const colors = {
    info: ['#eff6ff', '#2563eb', '#1d4ed8'],
    success: ['#ecfdf5', '#059669', '#047857'],
    error: ['#fef2f2', '#dc2626', '#b91c1c'],
    warning: ['#fff7ed', '#ea580c', '#c2410c'],
  }
  const [bg, border, color] = colors[type] || colors.info
  const el = document.createElement('div')
  el.textContent = message
  el.style.cssText = `background:${bg};border:1px solid ${border};color:${color};padding:8px 16px;border-radius:6px;font-size:13px;box-shadow:0 4px 12px rgba(0,0,0,.08);max-width:520px;`
  box.appendChild(el)
  setTimeout(() => {
    el.style.transition = 'opacity .2s'
    el.style.opacity = '0'
    setTimeout(() => el.remove(), 220)
  }, duration)
}

export const message = {
  info: (m) => show(m, 'info'),
  success: (m) => show(m, 'success'),
  error: (m) => show(m, 'error'),
  warning: (m) => show(m, 'warning'),
}

export default message
