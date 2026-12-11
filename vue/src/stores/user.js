import { defineStore } from 'pinia'
import request from '@/utils/request'
import router from '@/router'
import { registerDynamicRoutes } from '@/router/dynamic'

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem('srm_token') || '',
    user: JSON.parse(localStorage.getItem('srm_user') || 'null'),
    permissions: [],
    roles: [],
    routes: [],
  }),

  getters: {
    isLogin: (state) => !!state.token,
    isAdmin: (state) => !!state.user?.isAdmin,
    nickname: (state) => state.user?.nickname || '',
  },

  actions: {
    async login(username, password) {
      const data = await request.post('/auth/login', { username, password })
      this.token = data.token
      this.user = data.user
      localStorage.setItem('srm_token', data.token)
      localStorage.setItem('srm_user', JSON.stringify(data.user))
      await this.loadProfile()
      await this.loadRoutes()
      return data
    },

    async loadProfile() {
      const data = await request.get('/auth/profile')
      this.permissions = data.permissions || []
      this.roles = data.roles || []
      return data
    },

    async loadRoutes() {
      const data = await request.get('/system/menu/routers')
      this.routes = data || []
      // 后端新增菜单后前端无需改代码，动态注册路由
      await registerDynamicRoutes(router, this.routes)
      return this.routes
    },

    hasPerm(perm) {
      if (!perm) return true
      if (this.isAdmin) return true
      return this.permissions.includes(perm)
    },

    async logout() {
      try {
        await request.post('/auth/logout')
      } catch {
        // 忽略退出失败，本地状态照样清
      }
      this.token = ''
      this.user = null
      this.permissions = []
      this.routes = []
      localStorage.removeItem('srm_token')
      localStorage.removeItem('srm_user')
    },
  },
})
