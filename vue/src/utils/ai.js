import axios from 'axios'

/** AI 服务请求（走 vite 代理到 FastAPI） */
export const aiRequest = axios.create({
  baseURL: '/ai-api',
  timeout: 300000,
})

aiRequest.interceptors.request.use((config) => {
  const token = localStorage.getItem('srm_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

aiRequest.interceptors.response.use(
  (response) => {
    const body = response.data
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 200) return body.data
      return Promise.reject(new Error(body.message || 'AI 服务返回错误'))
    }
    return body
  },
  (error) => {
    const text = error.response?.data?.detail || error.message || 'AI 服务异常'
    return Promise.reject(new Error(text))
  },
)

/**
 * 发起一次 SSE 流式对话。
 * onEvent 收到 { type, ... } 事件：token / route / confirm / tool_start / tool_end / done / error
 */
export async function streamChat({ sessionId, question, onEvent, onError, onDone }) {
  const token = localStorage.getItem('srm_token') || ''
  const controller = new AbortController()

  try {
    const resp = await fetch('/ai-api/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ sessionId, question }),
      signal: controller.signal,
    })

    if (!resp.ok || !resp.body) {
      throw new Error(`AI 服务返回 HTTP ${resp.status}`)
    }

    const reader = resp.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      const parts = buffer.split('\n\n')
      buffer = parts.pop() || ''

      for (const part of parts) {
        const line = part.trim()
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (payload === '[DONE]') {
          onDone?.()
          return { abort: () => controller.abort() }
        }
        try {
          onEvent?.(JSON.parse(payload))
        } catch {
          // 忽略解析不了的行
        }
      }
    }
    onDone?.()
  } catch (err) {
    if (err.name === 'AbortError') return { abort: () => controller.abort() }
    onError?.(err.message || 'AI 服务异常')
  }

  return { abort: () => controller.abort() }
}

export default aiRequest
