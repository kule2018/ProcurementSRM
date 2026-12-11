<template>
  <div class="m-page">
    <div class="m-header">
      <div class="m-title">移动工作台</div>
      <div class="m-subtitle">采购业务，随时掌握</div>
    </div>

    <div v-if="loading" class="m-loading">正在加载…</div>

    <template v-else>
      <!-- 指标卡 -->
      <div class="m-metrics">
        <div v-for="c in cards" :key="c.label" class="m-metric" @click="goTab(c.tab)">
          <div class="m-metric-label">{{ c.label }}</div>
          <div class="m-metric-value" :style="{ color: c.color }">{{ c.value }}</div>
        </div>
      </div>

      <!-- 待审批 -->
      <section id="approval-list" class="m-section">
        <div class="m-section-head">
          <span>待我审批</span>
          <span class="m-link" @click="router.push('/mobile/approval')">查看全部 ›</span>
        </div>
        <div v-if="!approvals.length" class="m-empty">暂无待审批单据</div>
        <div v-for="item in approvals" :key="item.bizType + item.bizId" class="m-item">
          <div class="m-item-top">
            <span class="m-tag m-tag-blue">{{ item.bizType === 'REQUEST' ? '采购申请' : '采购订单' }}</span>
            <span class="m-item-no">{{ item.bizNo }}</span>
          </div>
          <div class="m-item-title">{{ item.title || item.bizNo }}</div>
          <div class="m-item-meta">
            <span>{{ item.ownerName || '—' }}</span>
            <span>¥ {{ fmt(item.amount) }}</span>
          </div>
        </div>
      </section>

      <!-- 待收货 -->
      <section id="receipt-list" class="m-section">
        <div class="m-section-head"><span>待收货</span><span class="m-count">{{ home.pendingReceipt }}</span></div>
        <div v-if="!receipts.length" class="m-empty">暂无待收货订单</div>
        <div v-for="item in receipts" :key="item.bizId" class="m-item">
          <div class="m-item-top">
            <span class="m-tag m-tag-orange">{{ item.statusName }}</span>
            <span class="m-item-no">{{ item.bizNo }}</span>
          </div>
          <div class="m-item-title">{{ item.supplierName || item.title }}</div>
          <div class="m-item-meta">
            <span>订单 ¥ {{ fmt(item.amount) }}</span>
            <span>已收 ¥ {{ fmt(item.receivedAmount) }}</span>
          </div>
        </div>
      </section>

      <!-- 我的申请进度 -->
      <section class="m-section">
        <div class="m-section-head"><span>我的申请进度</span></div>
        <div v-if="!home.myRequests?.length" class="m-empty">暂无申请记录</div>
        <div v-for="item in home.myRequests || []" :key="item.bizId" class="m-item">
          <div class="m-item-top">
            <span class="m-item-no">{{ item.bizNo }}</span>
            <span class="m-tag" :class="statusClass(item.status)">{{ item.statusName }}</span>
          </div>
          <div class="m-item-title">{{ item.title }}</div>
          <div class="m-item-meta"><span>{{ item.createTime?.slice(0, 10) }}</span><span>¥ {{ fmt(item.amount) }}</span></div>
        </div>
      </section>

      <!-- 通知 -->
      <section id="notice-list" class="m-section">
        <div class="m-section-head">
          <span>消息通知</span>
          <span class="m-count">{{ home.unreadNotifications }} 条未读</span>
        </div>
        <div v-if="!home.notifications?.length" class="m-empty">暂无通知</div>
        <div v-for="n in home.notifications || []" :key="n.id" class="m-notice">
          <span class="m-dot" :class="{ read: n.isRead }"></span>
          <div style="flex: 1; min-width: 0">
            <div class="m-notice-title">{{ n.title }}</div>
            <div class="m-notice-content">{{ n.content }}</div>
          </div>
          <span class="m-notice-time">{{ n.createTime?.slice(5, 16) }}</span>
        </div>
      </section>
    </template>

    <!-- 底部 tab -->
    <div class="m-tabs">
      <div v-for="t in tabs" :key="t.key" class="m-tab" :class="{ active: activeTab === t.key }" @click="goTab(t.key)">
        <AppIcon :name="t.icon" class="m-tab-icon" />
        <span>{{ t.label }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import request from '@/utils/request'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const route = useRoute()
const loading = ref(true)
const home = ref({})
const approvals = ref([])
const receipts = ref([])
const activeTab = ref('home')

const tabs = [
  { key: 'home', label: '首页', icon: 'home' },
  { key: 'approval', label: '待审批', icon: 'approval' },
  { key: 'receipt', label: '待收货', icon: 'box' },
  { key: 'notice', label: '通知', icon: 'bell' },
]

onMounted(() => {
  const tab = route.query.tab
  if (tab && tab !== 'home') activeTab.value = String(tab)
  load().then(() => {
    if (tab && tab !== 'home') nextTick(() => goTab(String(tab)))
  })
})

async function load() {
  loading.value = true
  try {
    const [h, a, r] = await Promise.all([
      request.get('/mobile/home'),
      request.get('/mobile/approvals', { params: { limit: 3 } }),
      request.get('/mobile/receipts', { params: { limit: 3 } }),
    ])
    home.value = h || {}
    approvals.value = a || []
    receipts.value = r || []
  } finally {
    loading.value = false
  }
}

const cards = computed(() => [
  { label: '待审批', value: home.value.pendingApproval ?? 0, color: '#2563eb', tab: 'approval' },
  { label: '待收货', value: home.value.pendingReceipt ?? 0, color: '#d97706', tab: 'receipt' },
  { label: '我的申请', value: home.value.myRequests?.length ?? 0, color: '#7c3aed', tab: 'home' },
  { label: '未读通知', value: home.value.unreadNotifications ?? 0, color: '#dc2626', tab: 'notice' },
])

function goTab(key) {
  activeTab.value = key
  const target = { approval: 'approval-list', receipt: 'receipt-list', notice: 'notice-list' }[key]
  if (!target) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function statusClass(status) {
  if (status === 'APPROVING') return 'm-tag-blue'
  if (status === 'REJECTED') return 'm-tag-red'
  if (status === 'APPROVED' || status === 'CONVERTED') return 'm-tag-green'
  return 'm-tag-gray'
}

function fmt(n) {
  return (Number(n) || 0).toFixed(2)
}
</script>

<style scoped>
.m-page {
  max-width: 480px;
  min-height: 100vh;
  margin: 0 auto;
  padding: 0 12px 72px;
  background: #f5f7fa;
  box-sizing: border-box;
}
.m-header { padding: 20px 4px 14px; }
.m-title { font-size: 20px; font-weight: 600; color: #111827; }
.m-subtitle { font-size: 12px; color: #9ca3af; margin-top: 4px; }
.m-loading { padding: 40px; text-align: center; color: #9ca3af; font-size: 13px; }
.m-metrics { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.m-metric { background: #fff; border-radius: 10px; padding: 14px; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.m-metric-label { font-size: 12px; color: #6b7280; }
.m-metric-value { font-size: 25px; font-weight: 600; margin-top: 6px; }
.m-section { margin-top: 14px; background: #fff; border-radius: 10px; padding: 12px; box-shadow: 0 1px 4px rgba(0,0,0,.04); scroll-margin-top: 12px; }
.m-section-head { display: flex; align-items: center; justify-content: space-between; font-size: 14px; font-weight: 600; color: #374151; padding-bottom: 8px; border-bottom: 1px solid #f3f4f6; }
.m-link { font-size: 12px; font-weight: 400; color: #2563eb; }
.m-count { font-size: 12px; font-weight: 400; color: #9ca3af; }
.m-empty { text-align: center; color: #9ca3af; font-size: 12px; padding: 18px 0; }
.m-item { padding: 10px 0; border-bottom: 1px solid #f3f4f6; }
.m-item:last-child { border-bottom: none; }
.m-item-top { display: flex; align-items: center; gap: 8px; }
.m-item-no { font-size: 12px; color: #9ca3af; }
.m-item-title { font-size: 13px; color: #1f2937; margin-top: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.m-item-meta { display: flex; justify-content: space-between; font-size: 11px; color: #6b7280; margin-top: 6px; }
.m-tag { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: #f3f4f6; color: #6b7280; }
.m-tag-blue { background: #eff6ff; color: #2563eb; }
.m-tag-orange { background: #fff7ed; color: #d97706; }
.m-tag-green { background: #ecfdf5; color: #059669; }
.m-tag-red { background: #fef2f2; color: #dc2626; }
.m-tag-gray { background: #f3f4f6; color: #6b7280; }
.m-notice { display: flex; align-items: flex-start; gap: 8px; padding: 10px 0; border-bottom: 1px solid #f3f4f6; }
.m-notice:last-child { border-bottom: none; }
.m-dot { width: 7px; height: 7px; margin-top: 6px; border-radius: 50%; background: #dc2626; flex-shrink: 0; }
.m-dot.read { background: #d1d5db; }
.m-notice-title { font-size: 13px; color: #1f2937; }
.m-notice-content { font-size: 11px; color: #9ca3af; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.m-notice-time { font-size: 10px; color: #9ca3af; white-space: nowrap; }
.m-tabs { position: fixed; left: 50%; transform: translateX(-50%); bottom: 0; width: 100%; max-width: 480px; height: 58px; display: flex; background: #fff; border-top: 1px solid #e5e7eb; z-index: 20; }
.m-tab { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 11px; color: #6b7280; }
.m-tab.active { color: #2563eb; }
.m-tab-icon { font-size: 17px; }
</style>
