<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>通知</label>
          <span style="color: #6b7280; font-size: 13px">
            共 {{ list.length }} 条，未读 {{ unreadCount }} 条
          </span>
        </div>
        <div style="display: flex; gap: 8px">
          <label style="display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer">
            <input type="checkbox" :checked="onlyUnread" @change="onToggleUnread" />
            只看未读
          </label>
          <button class="btn" @click="readAll">全部已读</button>
          <button class="btn btn-primary" @click="load">🔄 刷新</button>
        </div>
      </div>
    </div>

    <div class="srm-card">
      <div
        v-for="n in list"
        :key="n.id"
        class="notice-row"
        :style="{
          background: n.readStatus === 0 ? '#f8fafc' : 'transparent',
          cursor: n.bizType ? 'pointer' : 'default',
        }"
        @click="onClick(n)"
      >
        <span
          :style="{
            width: '8px', height: '8px', borderRadius: '50%', flexShrink: '0',
            background: n.readStatus === 0 ? '#2563eb' : '#d1d5db',
          }"
        />
        <div style="flex: 1; min-width: 0">
          <div style="display: flex; align-items: center; gap: 8px">
            <span style="font-size: 13px; font-weight: 500">{{ n.title }}</span>
            <span class="tag" :style="{ background: typeColor(n.type), color: '#fff' }">
              {{ typeName(n.type) }}
            </span>
          </div>
          <div style="color: #6b7280; font-size: 12px; margin-top: 3px">{{ n.content }}</div>
          <div v-if="n.bizNo" style="color: #2563eb; font-size: 12px; margin-top: 3px">{{ n.bizNo }}</div>
        </div>
        <span style="color: #9ca3af; font-size: 12px; flex-shrink: 0">{{ formatTime(n.createTime) }}</span>
      </div>
      <div v-if="!list.length" style="text-align: center; color: #9ca3af; padding: 32px">暂无通知</div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import message from '@/utils/message'

const router = useRouter()
const list = ref([])
const unreadCount = ref(0)
const onlyUnread = ref(false)

onMounted(load)

async function load() {
  const [rows, cnt] = await Promise.all([
    request.get('/portal/notification', { params: { onlyUnread: onlyUnread.value } }),
    request.get('/portal/notification/unread-count'),
  ])
  list.value = rows || []
  unreadCount.value = cnt.count || 0
}

function onToggleUnread(e) {
  onlyUnread.value = e.target.checked
  load()
}

async function onClick(n) {
  if (n.readStatus === 0) {
    await request.put(`/portal/notification/${n.id}/read`)
    n.readStatus = 1
    unreadCount.value = Math.max(0, unreadCount.value - 1)
  }
  const map = {
    REQUEST: '/sourcing/request',
    INQUIRY: '/sourcing/inquiry',
    ORDER: '/order/list',
    CONTRACT: '/contract/list',
    RECEIPT: '/receipt/list',
    SUPPLIER: '/supplier/list',
  }
  if (n.bizType && map[n.bizType]) {
    router.push(map[n.bizType])
  }
}

async function readAll() {
  const data = await request.put('/portal/notification/read-all')
  message.success(`已标记 ${data.count} 条通知为已读`)
  load()
}

function typeName(t) {
  return (
    {
      APPROVE: '审批提醒',
      QUOTE_DEADLINE: '报价预警',
      TODO: '待办',
      SYSTEM: '系统通知',
      RECEIPT: '到货通知',
      EVALUATION: '绩效提醒',
    }[t] || t
  )
}

function typeColor(t) {
  return (
    {
      APPROVE: '#d97706',
      QUOTE_DEADLINE: '#dc2626',
      TODO: '#2563eb',
      SYSTEM: '#6b7280',
      RECEIPT: '#059669',
      EVALUATION: '#7c3aed',
    }[t] || '#6b7280'
  )
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 16)
}
</script>
