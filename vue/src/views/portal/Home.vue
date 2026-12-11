<template>
  <div>
    <!-- 欢迎卡片 -->
    <div class="srm-card" style="background: linear-gradient(135deg, #eff6ff 0%, #ffffff 60%)">
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px">
        <div>
          <div style="font-size: 20px; font-weight: 600">{{ store.nickname }}，欢迎回来</div>
          <div style="color: #6b7280; margin-top: 6px; font-size: 13px">
            这里汇总了与你相关的采购申请、待办与通知
          </div>
        </div>
        <div style="display: flex; gap: 10px">
          <button class="btn btn-primary" @click="router.push('/sourcing/request')">提采购申请</button>
          <button class="btn" @click="router.push('/ai/chat')">问 AI 助手</button>
        </div>
      </div>
    </div>

    <!-- 指标卡 -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 16px">
      <div v-for="s in stats" :key="s.label" class="srm-card" style="padding: 16px">
        <div style="color: #6b7280; font-size: 12px">{{ s.label }}</div>
        <div :style="{ fontSize: '26px', fontWeight: '600', marginTop: '6px', color: s.color }">
          {{ s.value }}
        </div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px">
      <!-- 我的采购申请 -->
      <div class="srm-card">
        <div class="card-header">
          <span class="card-title">我的采购申请</span>
          <span class="link-btn" @click="router.push('/sourcing/request')">全部</span>
        </div>
        <table class="srm-table">
          <thead>
            <tr><th>单号</th><th>标题</th><th>金额</th><th>状态</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in myRequests" :key="r.id">
              <td style="color: #2563eb; cursor: pointer" @click="router.push('/sourcing/request')">{{ r.requestNo }}</td>
              <td>{{ r.title }}</td>
              <td>¥ {{ Number(r.estimatedTotal || 0).toFixed(2) }}</td>
              <td><StatusTag :status="r.status" :type="'request'" /></td>
            </tr>
            <tr v-if="!myRequests.length">
              <td colspan="4" style="text-align: center; color: #9ca3af; padding: 24px">暂无采购申请</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 我的待办 -->
      <div class="srm-card">
        <div class="card-header">
          <span class="card-title">我的待办</span>
          <span class="link-btn" @click="router.push('/portal/todo')">全部</span>
        </div>
        <table class="srm-table">
          <thead>
            <tr><th>类型</th><th>单号</th><th>说明</th><th>时间</th></tr>
          </thead>
          <tbody>
            <tr v-for="t in todos" :key="t.bizType + t.bizId">
              <td>{{ t.categoryName }}</td>
              <td style="color: #2563eb; cursor: pointer" @click="goTodo(t)">{{ t.bizNo }}</td>
              <td>{{ t.action }}</td>
              <td>{{ formatTime(t.createTime || t.deadline) }}</td>
            </tr>
            <tr v-if="!todos.length">
              <td colspan="4" style="text-align: center; color: #9ca3af; padding: 24px">暂无待办</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 最新通知 -->
    <div class="srm-card">
      <div class="card-header">
        <span class="card-title">最新通知</span>
        <span class="link-btn" @click="router.push('/portal/notice')">全部</span>
      </div>
      <div v-for="n in notifications" :key="n.id" class="notice-row">
        <span
          :style="{
            width: '8px', height: '8px', borderRadius: '50%', flexShrink: '0',
            background: n.readStatus === 0 ? '#2563eb' : '#d1d5db',
          }"
        />
        <div style="flex: 1; min-width: 0">
          <div style="font-size: 13px; font-weight: 500">{{ n.title }}</div>
          <div style="color: #6b7280; font-size: 12px; margin-top: 2px">{{ n.content }}</div>
        </div>
        <span style="color: #9ca3af; font-size: 12px; flex-shrink: 0">{{ formatTime(n.createTime) }}</span>
      </div>
      <div v-if="!notifications.length" style="text-align: center; color: #9ca3af; padding: 24px">
        暂无通知
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import { useUserStore } from '@/stores/user'
import StatusTag from '@/components/StatusTag.vue'

const router = useRouter()
const store = useUserStore()

const myRequests = ref([])
const todos = ref([])
const notifications = ref([])
const center = ref(null)

onMounted(load)

async function load() {
  const [c, t, n] = await Promise.all([
    request.get('/auth/center'),
    request.get('/portal/todo'),
    request.get('/portal/notification', { params: { onlyUnread: 'true' } }),
  ])
  center.value = c
  todos.value = (t.todos || []).filter((x) => x.canHandle).slice(0, 6)
  notifications.value = (n || []).slice(0, 6)

  const list = await request.get('/sourcing/request/page', {
    params: { page: 1, pageSize: 6, applicantId: store.user?.id },
  })
  myRequests.value = list.list || []
}

const stats = computed(() => {
  const todo = center.value?.todo || {}
  return [
    { label: '我的采购申请', value: todo.myRequests ?? 0, color: '#2563eb' },
    { label: '我的询价单', value: todo.myInquiries ?? 0, color: '#7c3aed' },
    { label: '我的采购订单', value: todo.myOrders ?? 0, color: '#059669' },
    { label: '待审批', value: todo.pendingApproval ?? 0, color: '#d97706' },
    { label: '未读通知', value: todo.unreadNotification ?? 0, color: '#dc2626' },
  ]
})

function goTodo(t) {
  const map = {
    REQUEST: '/sourcing/request',
    INQUIRY: '/sourcing/inquiry',
    ORDER: '/order/list',
    CONTRACT: '/contract/list',
  }
  router.push(map[t.bizType] || '/portal/todo')
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 16)
}
</script>
