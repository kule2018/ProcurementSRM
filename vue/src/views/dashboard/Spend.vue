<template>
  <div>
    <div class="srm-card" style="padding: 14px; margin-bottom: 16px; display: flex; align-items: center; gap: 12px">
      <span style="font-size: 13px; color: #374151; font-weight: 600">统计区间</span>
      <select v-model.number="months" class="srm-select" @change="load">
        <option :value="6">近 6 个月</option>
        <option :value="12">近 12 个月</option>
        <option :value="24">近 24 个月</option>
      </select>
      <span style="font-size: 12px; color: #9ca3af">数据来自采购订单与收货单（已剔除作废单据）</span>
    </div>

    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 16px">
      <div class="srm-card" style="padding: 16px">
        <div style="color: #6b7280; font-size: 12px">区间订单金额</div>
        <div style="font-size: 24px; font-weight: 600; color: #2563eb; margin-top: 8px">¥ {{ fmt(totalOrder) }}</div>
      </div>
      <div class="srm-card" style="padding: 16px">
        <div style="color: #6b7280; font-size: 12px">区间实收金额</div>
        <div style="font-size: 24px; font-weight: 600; color: #059669; margin-top: 8px">¥ {{ fmt(totalReceipt) }}</div>
      </div>
      <div class="srm-card" style="padding: 16px">
        <div style="color: #6b7280; font-size: 12px">支出最高品类</div>
        <div style="font-size: 18px; font-weight: 600; color: #d97706; margin-top: 8px">{{ topCategory?.categoryName || '—' }}</div>
        <div style="color: #9ca3af; font-size: 11px; margin-top: 4px">¥ {{ fmt(topCategory?.amount) }}</div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px">
      <div class="srm-card">
        <div class="card-header"><span class="card-title">月度支出趋势</span></div>
        <ChartBlock :config="monthlyChart" height="320px" />
      </div>
      <div class="srm-card">
        <div class="card-header"><span class="card-title">品类支出占比</span></div>
        <ChartBlock :config="categoryChart" height="320px" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import request from '@/utils/request'
import ChartBlock from '@/components/ChartBlock.vue'

const months = ref(12)
const monthly = ref([])
const categories = ref([])

onMounted(load)

async function load() {
  const [m, c] = await Promise.all([
    request.get('/analytics/spend/monthly', { params: { months: months.value } }),
    request.get('/analytics/spend/category', { params: { months: months.value, limit: 12 } }),
  ])
  monthly.value = m || []
  categories.value = c || []
}

const monthlyChart = computed(() => ({
  type: 'bar',
  title: '',
  categories: monthly.value.map((r) => r.month),
  series: [
    { name: '订单金额', data: monthly.value.map((r) => Number(r.orderAmount) || 0) },
    { name: '实收金额', data: monthly.value.map((r) => Number(r.receiptAmount) || 0) },
  ],
}))

const categoryChart = computed(() => ({
  type: 'pie',
  title: '',
  data: categories.value.map((r) => ({ name: r.categoryName, value: Number(r.amount) || 0 })),
}))

const totalOrder = computed(() => monthly.value.reduce((sum, r) => sum + (Number(r.orderAmount) || 0), 0))
const totalReceipt = computed(() => monthly.value.reduce((sum, r) => sum + (Number(r.receiptAmount) || 0), 0))
const topCategory = computed(() => categories.value[0] || null)

function fmt(n) {
  return (Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<style scoped>
.srm-select {
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 13px;
  background: #fff;
  outline: none;
}
</style>
