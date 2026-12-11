<template>
  <div>
    <!-- 指标卡 -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 16px">
      <div v-for="c in cards" :key="c.label" class="srm-card" style="padding: 16px">
        <div style="display: flex; align-items: center; justify-content: space-between">
          <span style="color: #6b7280; font-size: 12px">{{ c.label }}</span>
          <AppIcon :name="c.icon" :style="{ width: '16px', height: '16px', color: c.color }" />
        </div>
        <div :style="{ fontSize: '25px', fontWeight: '600', marginTop: '8px', color: c.color }">
          {{ c.value }}
        </div>
        <div v-if="c.sub" style="color: #9ca3af; font-size: 11px; margin-top: 4px">{{ c.sub }}</div>
      </div>
    </div>

    <!-- 图表区 -->
    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px">
      <div class="srm-card">
        <div class="card-header"><span class="card-title">近 6 个月订单金额趋势</span></div>
        <ChartBlock :config="trendChart" height="260px" />
      </div>

      <div class="srm-card">
        <div class="card-header"><span class="card-title">供应商中标排名</span></div>
        <ChartBlock :config="rankingChart" height="260px" />
      </div>

      <div class="srm-card">
        <div class="card-header"><span class="card-title">物料采购金额 Top 10</span></div>
        <ChartBlock :config="materialChart" height="300px" />
      </div>

      <div class="srm-card">
        <div class="card-header"><span class="card-title">供应商等级分布</span></div>
        <ChartBlock :config="supplierLevelChart" height="260px" />
      </div>

      <div class="srm-card">
        <div class="card-header"><span class="card-title">订单状态分布</span></div>
        <ChartBlock :config="orderStatusChart" height="260px" />
      </div>

      <div class="srm-card">
        <div class="card-header"><span class="card-title">待办与预警</span></div>
        <table class="srm-table">
          <thead><tr><th>事项</th><th>数量</th><th>建议动作</th></tr></thead>
          <tbody>
            <tr v-for="w in warnings" :key="w.label">
              <td>{{ w.label }}</td>
              <td :style="{ color: w.value > 0 ? '#d97706' : '#059669', fontWeight: '600' }">
                {{ w.value }}
              </td>
              <td style="color: #6b7280; font-size: 12px">{{ w.action }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import ChartBlock from '@/components/ChartBlock.vue'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const data = ref(null)

onMounted(load)

async function load() {
  data.value = await request.get('/dashboard')
}

const summary = computed(() => data.value?.summary || {})

const cards = computed(() => {
  const s = summary.value
  return [
    { label: '采购申请', value: s.requestCount ?? 0, icon: 'doc', color: '#2563eb' },
    { label: '询价单', value: s.inquiryCount ?? 0, icon: 'cart', color: '#7c3aed' },
    { label: '采购订单', value: s.orderCount ?? 0, icon: 'clip', color: '#059669' },
    { label: '合同', value: s.contractCount ?? 0, icon: 'contract', color: '#0891b2' },
    { label: '订单总金额', value: `¥ ${fmt(s.totalOrderAmount)}`, icon: 'money', color: '#d97706' },
    { label: '供应商', value: s.supplierCount ?? 0, icon: 'factory', color: '#dc2626' },
    { label: '物料', value: s.materialCount ?? 0, icon: 'material', color: '#4f46e5' },
    { label: '收货金额', value: `¥ ${fmt(s.totalReceiptAmount)}`, icon: 'truck', color: '#0d9488' },
  ]
})

const trendChart = computed(() => {
  const rows = data.value?.orderTrend || []
  return {
    type: 'line',
    title: '',
    categories: rows.map((r) => r.month),
    series: [{ name: '订单金额', data: rows.map((r) => Number(r.amount) || 0) }],
  }
})

const rankingChart = computed(() => {
  const rows = data.value?.supplierRanking || []
  return {
    type: 'bar',
    title: '',
    data: rows.slice(0, 8).map((r) => ({
      name: r.supplierName?.slice(0, 8) || '未知',
      value: Number(r.winAmount) || 0,
    })),
  }
})

const materialChart = computed(() => {
  const rows = data.value?.topMaterials || []
  return {
    type: 'bar',
    title: '',
    data: rows.map((r) => ({
      name: r.materialName?.slice(0, 8) || r.materialCode,
      value: Number(r.amount) || 0,
    })),
  }
})

const supplierLevelChart = computed(() => {
  const rows = data.value?.supplierDistribution?.level || []
  const map = { STRATEGIC: '战略', CORE: '核心', GENERAL: '一般', ALTERNATE: '备选' }
  return {
    type: 'pie',
    title: '',
    data: rows.map((r) => ({ name: map[r.name] || r.name, value: Number(r.cnt) || 0 })),
  }
})

const orderStatusChart = computed(() => {
  const rows = (data.value?.statusDistribution || []).filter((r) => r.biz === '采购订单')
  const map = {
    DRAFT: '草稿',
    APPROVING: '待审批',
    TO_SHIP: '待发货',
    PARTIAL: '部分到货',
    COMPLETED: '已完成',
    CLOSED: '关闭',
    CANCELLED: '取消',
  }
  return {
    type: 'pie',
    title: '',
    data: rows.map((r) => ({ name: map[r.status] || r.status, value: Number(r.cnt) || 0 })),
  }
})

const warnings = computed(() => {
  const s = summary.value
  return [
    { label: '待审批采购申请', value: s.pendingRequest ?? 0, action: '前往采购申请处理' },
    { label: '待审批采购订单', value: s.pendingOrder ?? 0, action: '前往订单台账处理' },
    { label: '报价中询价单', value: s.quotingInquiry ?? 0, action: '跟进供应商报价' },
    { label: '待收货订单', value: s.toReceiveOrder ?? 0, action: '登记到货' },
  ]
})

function fmt(n) {
  return (Number(n) || 0).toFixed(2)
}
</script>
