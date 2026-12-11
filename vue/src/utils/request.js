import axios from 'axios'
import message from './message'

const request = axios.create({
  baseURL: '/api',
  timeout: 60000,
})

request.interceptors.request.use((config) => {
  const token = localStorage.getItem('srm_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

/** 业务错误码 → 用户可读提示（与后端 common/error-code.ts 保持一致） */
export const ERROR_CODE = {
  UNAUTHORIZED: 20001,
  TOKEN_EXPIRED: 20002,
  TOKEN_INVALID: 20003,
  ACCOUNT_DISABLED: 20004,
  ACCOUNT_LOCKED: 20005,
  LOGIN_FAILED: 20006,
  PASSWORD_INCORRECT: 20007,
  PASSWORD_TOO_WEAK: 20008,
  PERMISSION_DENIED: 20009,
  LOGIN_ATTEMPTS_EXCEEDED: 20010,
}

request.interceptors.response.use(
  (response) => {
    // 文件流响应直接透传（导出接口）
    if (response.config.responseType === 'blob') {
      return response.data
    }

    const body = response.data
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 200) {
        return body.data
      }
      message.error(body.message || '请求失败')
      return Promise.reject(new Error(body.message || '请求失败'))
    }
    return body
  },
  (error) => {
    const status = error.response?.status
    const body = error.response?.data
    const code = body?.code
    const text = body?.message || error.message || '网络异常'

    if (status === 401 || code === ERROR_CODE.UNAUTHORIZED || code === ERROR_CODE.TOKEN_EXPIRED) {
      localStorage.removeItem('srm_token')
      localStorage.removeItem('srm_user')
      if (!location.hash.includes('/login')) {
        location.hash = '#/login'
      }
      message.error('登录已失效，请重新登录')
    } else if (status === 403 || code === ERROR_CODE.PERMISSION_DENIED) {
      message.error(text || '无权限执行该操作')
    } else {
      message.error(text)
    }
    return Promise.reject(error)
  },
)

export default request
