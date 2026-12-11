<template>
  <div class="m-page">
    <div class="m-header">
      <div class="m-title">待我审批</div>
      <div class="m-subtitle">采购申请与订单，一键处理</div>
    </div>

    <div class="m-filter">
      <input v-model="keyword" class="m-input" placeholder="搜索单号 / 标题 / 发起人" />
      <div class="m-filter-tabs">
        <span v-for="f in filters" :key="f.key" :class="{ active: filter === f.key }" @click="filter = f.key">
          {{ f.label }}
        </span>
      </div>
    </div>

    <div v-if="loading" class="m-empty">正在加载…</div>
    <div v-else-if="!visibleList.length" class="m-empty">没有符合条件的待审批单据</div>

    <div v-for="item in visibleList" :key="item.bizType + item.bizId" class="m-card">
      <div class="m-card-head">
        <span class="m-tag">{{ item.bizType === 'REQUEST' ? '采购申请' : '采购订单' }}</span>
        <span class="m-no">{{ item.bizNo }}</span>
      </div>
      <div class="m-card-title">{{ item.title || item.bizNo }}</div>
      <div class="m-card-meta">
        <span>发起人：{{ item.ownerName || '—' }}</span>
        <span>金额：¥ {{ fmt(item.amount) }}</span>
      </div>
      <div class="m-card-meta">
        <span>{{ item.createTime?.slice(0, 16) }}</span>
        <span class="m-status">{{ item.statusName }}</span>
      </div>
      <div class="m-actions">
        <button class="m-btn m-btn-ghost" @click="reject(item)">驳回</button>
        <button class="m-btn m-btn-primary" @click="approve(item)">通过</button>
      </div>
    </div>

    <div class="m-tabs">
      <div class="m-tab" @click="goHome('home')"><span class="m-tab-icon">🏠</span><span>首页</span></div>
      <div class="m-tab active"><span class="m-tab-icon">✅</span><span>待审批</span></div>
      <div class="m-tab" @click="goHome('receipt')"><span class="m-tab-icon">📦</span><span>待收货</span></div>
      <div class="m-tab" @click="goHome('notice')"><span class="m-tab-icon">🔔</span><span>通知</span></div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import message from '@/utils/message'

const router = useRouter()
const loading = ref(true)
const list = ref([])
const keyword = ref('')
const filter = ref('ALL')

const filters = [
  { key: 'ALL', label: '全部' },
  { key: 'REQUEST', label: '采购申请' },
  { key: 'ORDER', label: '采购订单' },
]

onMounted(load)

async function load() {
  loading.value = true
  try {
    list.value = (await request.get('/mobile/approvals', { params: { limit: 100 } })) || []
  } finally {
    loading.value = false
  }
}

const visibleList = computed(() =>
  list.value.filter((item) => {
    const matchFilter = filter.value === 'ALL' || item.bizType === filter.value
    const text = `${item.bizNo || ''} ${item.title || ''} ${item.ownerName || ''}`.toLowerCase()
    return matchFilter && text.includes(keyword.value.trim().toLowerCase())
  }),
)

function endpoint(item, action) {
  const base = item.bizType === 'REQUEST' ? `/sourcing/request/${item.bizId}` : `/fulfillment/order/${item.bizId}`
  return `${base}/${action}`
}

async function approve(item) {
  const remark = window.prompt('审批意见（可选）', '') ?? ''
  await handle(item, 'approve', remark, '已审批通过')
}

async function reject(item) {
  const remark = window.prompt('请输入驳回原因', '') ?? ''
  if (!remark.trim()) {
    message.warning('驳回需要填写原因')
    return
  }
  await handle(item, 'reject', remark, '已驳回')
}

async function handle(item, action, remark, okText) {
  try {
    await request.post(endpoint(item, action), { remark })
    message.success(okText)
    await load()
  } catch (e) {
    message.error(e?.message || '操作失败')
  }
}

function goHome(tab) {
  router.push({ path: '/mobile/home', query: { tab } })
}

function fmt(n) {
  return (Number(n) || 0).toFixed(2)
}
</script>

<style scoped>
.m-page { max-width: 480px; min-height: 100vh; margin: 0 auto; padding: 0 12px 72px; background: #f5f7fa; box-sizing: border-box; }
.m-header { padding: 20px 4px 12px; }
.m-title { font-size: 20px; font-weight: 600; color: #111827; }
.m-subtitle { font-size: 12px; color: #9ca3af; margin-top: 4px; }
.m-filter { background: #fff; border-radius: 10px; padding: 12px; }
.m-input { width: 100%; box-sizing: border-box; border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px 10px; font-size: 13px; outline: none; }
.m-input:focus { border-color: #2563eb; }
.m-filter-tabs { display: flex; gap: 16px; margin-top: 10px; font-size: 13px; color: #6b7280; }
.m-filter-tabs span { cursor: pointer; padding-bottom: 4px; }
.m-filter-tabs span.active { color: #2563eb; border-bottom: 2px solid #2563eb; font-weight: 600; }
.m-card { margin-top: 10px; background: #fff; border-radius: 10px; padding: 12px; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.m-card-head { display: flex; align-items: center; gap: 8px; }
.m-tag { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: #eff6ff; color: #2563eb; }
.m-no { font-size: 12px; color: #9ca3af; }
.m-card-title { font-size: 14px; font-weight: 600; color: #1f2937; margin: 8px 0; }
.m-card-meta { display: flex; justify-content: space-between; font-size: 11px; color: #6b7280; margin-top: 4px; }
.m-status { color: #d97706; }
.m-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid #f3f4f6; }
.m-btn { border-radius: 6px; font-size: 12px; padding: 6px 16px; cursor: pointer; border: 1px solid transparent; }
.m-btn-ghost { background: #fff; border-color: #e5e7eb; color: #6b7280; }
.m-btn-primary { background: #2563eb; color: #fff; }
.m-empty { text-align: center; color: #9ca3af; font-size: 12px; padding: 30px 0; }
.m-tabs { position: fixed; left: 50%; transform: translateX(-50%); bottom: 0; width: 100%; max-width: 480px; height: 58px; display: flex; background: #fff; border-top: 1px solid #e5e7eb; z-index: 20; }
.m-tab { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 11px; color: #6b7280; cursor: pointer; }
.m-tab.active { color: #2563eb; }
.m-tab-icon { font-size: 17px; }
</style>
