import { defineStore } from 'pinia'
import request from '@/utils/request'

/** 业务字典：状态码 → 中文名 */
export const useDictStore = defineStore('dict', {
  state: () => ({
    loaded: false,
    data: {},
  }),

  actions: {
    async load() {
      if (this.loaded) return this.data
      this.data = await request.get('/srm/dict')
      this.loaded = true
      return this.data
    },

    /** 取某个字典的中文名 */
    text(group, code) {
      const map = this.data?.[group] || {}
      return map[code] || code || '-'
    },

    /** 取某个字典的全部选项（下拉用） */
    options(group) {
      const map = this.data?.[group] || {}
      return Object.entries(map).map(([value, label]) => ({ value, label }))
    },
  },
})
