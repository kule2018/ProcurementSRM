<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>分组</label>
          <select v-model="activeGroup" class="form-input" style="width: 160px">
            <option value="">全部</option>
            <option v-for="g in groups" :key="g.key" :value="g.key">{{ g.name }}（{{ (g.items || []).length }}）</option>
          </select>
        </div>
        <button class="btn btn-primary" @click="load">
          <AppIcon name="refresh" style="width: 14px; height: 14px" /> 刷新
        </button>
      </div>
    </div>

    <div v-for="g in visibleGroups" :key="g.key" class="srm-card">
      <div class="card-header">
        <span class="card-title">{{ g.name }}<span style="color: #9ca3af; font-weight: 400">（{{ (g.items || []).length }}）</span></span>
      </div>
      <table class="srm-table">
        <thead>
          <tr><th style="width: 110px">类型</th><th style="width: 170px">单号</th><th>标题</th><th style="width: 120px">相关人</th><th style="width: 150px">时间</th><th style="width: 150px">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="t in (g.items || [])" :key="t.bizType + t.bizId">
            <td>{{ t.categoryName }}</td>
            <td style="color: #2563eb; cursor: pointer" @click="goBiz(t)">{{ t.bizNo }}</td>
            <td>{{ t.title }}</td>
            <td>{{ t.person || '-' }}</td>
            <td>{{ formatTime(t.createTime || t.deadline) }}</td>
            <td>
              <span v-if="t.canHandle" class="link-btn" @click="goBiz(t)">{{ t.action }}</span>
              <span v-else style="color: #9ca3af; font-size: 12px">查看详情</span>
            </td>
          </tr>
          <tr v-if="!(g.items || []).length">
            <td colspan="6" style="text-align: center; color: #9ca3af; padding: 24px">暂无{{ g.name }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const todos = ref([])
const groups = ref([])
const activeGroup = ref('')

onMounted(load)

async function load() {
  // 后端返回 { total, todos, groups: [{ key, name, count }] }，
  // groups 本身不含 items，需按 category 归集；否则模板访问 g.items.length 会崩。
  const data = (await request.get('/portal/todo')) || {}
  const list = Array.isArray(data.todos) ? data.todos : []
  todos.value = list
  const defs = Array.isArray(data.groups) ? data.groups : []
  groups.value = defs.map((g) => ({
    ...g,
    items: list.filter((t) => t.category === g.key),
  }))
}

const visibleGroups = computed(() => {
  const g = groups.value
  if (!activeGroup.value) return g
  const target = g.find((x) => x.key === activeGroup.value)
  if (!target) return g
  return [
    {
      key: target.key,
      name: target.name,
      items: todos.value.filter((t) => t.category === target.key),
    },
  ]
})

function goBiz(t) {
  const map = {
    REQUEST: '/sourcing/request',
    INQUIRY: '/sourcing/inquiry',
    ORDER: '/order/list',
    CONTRACT: '/contract/list',
    RECEIPT: '/receipt/list',
  }
  router.push(map[t.bizType] || '/portal/todo')
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 16)
}
</script>
