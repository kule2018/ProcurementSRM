<template>
  <div>
    <div class="srm-card" style="padding: 14px; margin-bottom: 16px; display: flex; align-items: center; gap: 12px">
      <span style="font-size: 13px; color: #374151; font-weight: 600">预算年度</span>
      <input v-model.number="year" class="score-input" type="number" min="2000" max="2100" />
      <button class="btn btn-primary" @click="load">刷新数据</button>
      <span style="font-size: 12px; color: #9ca3af">综合得分 = 绩效 50% + 等级 + 资质状态 − 质量异常扣分</span>
    </div>

    <div class="srm-card" style="margin-bottom: 16px">
      <div class="card-header">
        <span class="card-title">供应商记分卡</span>
        <span style="font-size: 12px; color: #9ca3af">共 {{ scorecard.length }} 家</span>
      </div>
      <div style="overflow-x: auto">
        <table class="srm-table">
          <thead>
            <tr>
              <th>排名</th><th>供应商</th><th>等级</th><th>订单金额</th>
              <th>收货金额</th><th>绩效分</th><th>质量异常</th><th style="width: 160px">综合得分</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in scorecard" :key="row.supplierId">
              <td>{{ row.ranking }}</td>
              <td>{{ row.supplierName }}</td>
              <td>{{ levelName(row.level) }}</td>
              <td>¥ {{ fmt(row.orderAmount) }}</td>
              <td>¥ {{ fmt(row.receiptAmount) }}</td>
              <td>{{ fmt(row.avgScore) }}</td>
              <td :style="{ color: row.issueCount > 0 ? '#dc2626' : '#059669' }">{{ row.issueCount }}</td>
              <td>
                <div style="display: flex; align-items: center; gap: 8px">
                  <div class="score-bar"><div :style="{ width: Math.min(row.score, 100) + '%', background: scoreColor(row.score) }"></div></div>
                  <span style="font-weight: 600">{{ fmt(row.score) }}</span>
                </div>
              </td>
            </tr>
            <tr v-if="!scorecard.length"><td colspan="8" style="text-align: center; color: #9ca3af">暂无供应商数据</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="srm-card">
      <div class="card-header">
        <span class="card-title">预算执行（{{ budget.year }} 年）</span>
        <span v-if="budget.totals?.overBudgetCount" style="font-size: 12px; color: #dc2626">
          {{ budget.totals.overBudgetCount }} 项预算超支
        </span>
      </div>
      <div style="overflow-x: auto">
        <table class="srm-table">
          <thead>
            <tr>
              <th>预算编号</th><th>部门</th><th>品类</th><th>预算金额</th>
              <th>已用</th><th>冻结</th><th>待占用</th><th style="width: 160px">执行率</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in budget.list || []" :key="row.budgetId">
              <td>{{ row.budgetNo }}</td>
              <td>{{ row.deptName }}</td>
              <td>{{ row.categoryName }}</td>
              <td>¥ {{ fmt(row.amount) }}</td>
              <td>¥ {{ fmt(row.usedAmount) }}</td>
              <td>¥ {{ fmt(row.frozenAmount) }}</td>
              <td>¥ {{ fmt(row.pendingAmount) }}</td>
              <td>
                <div style="display: flex; align-items: center; gap: 8px">
                  <div class="score-bar"><div :style="{ width: Math.min(row.executionRate, 100) + '%', background: rateColor(row.executionRate) }"></div></div>
                  <span :style="{ color: rateColor(row.executionRate), fontWeight: 600 }">{{ fmt(row.executionRate) }}%</span>
                </div>
              </td>
            </tr>
            <tr v-if="!(budget.list || []).length"><td colspan="8" style="text-align: center; color: #9ca3af">暂无预算数据</td></tr>
          </tbody>
        </table>
      </div>
      <div v-if="budget.totals?.budgetCount" style="padding: 12px 0 0; font-size: 12px; color: #6b7280">
        合计预算 ¥ {{ fmt(budget.totals.amount) }} · 已用 ¥ {{ fmt(budget.totals.usedAmount) }} ·
        冻结 ¥ {{ fmt(budget.totals.frozenAmount) }} · 可用 ¥ {{ fmt(budget.totals.availableAmount) }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import request from '@/utils/request'

const year = ref(new Date().getFullYear())
const scorecard = ref([])
const budget = ref({ list: [], totals: {} })

onMounted(load)

async function load() {
  const [s, b] = await Promise.all([
    request.get('/analytics/supplier-scorecard', { params: { limit: 20 } }),
    request.get('/analytics/budget-execution', { params: { year: year.value } }),
  ])
  scorecard.value = s || []
  budget.value = b || { list: [], totals: {} }
}

const levels = { STRATEGIC: '战略', CORE: '核心', GENERAL: '一般', ALTERNATE: '备选' }
function levelName(v) { return levels[v] || v || '—' }
function scoreColor(v) { return v >= 80 ? '#059669' : v >= 60 ? '#d97706' : '#dc2626' }
function rateColor(v) { return v > 100 ? '#dc2626' : v >= 80 ? '#d97706' : '#059669' }
function fmt(n) {
  return (Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<style scoped>
.score-input {
  width: 90px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 13px;
  outline: none;
}
.score-bar { width: 100px; height: 7px; border-radius: 4px; background: #e5e7eb; overflow: hidden; }
.score-bar > div { height: 100%; border-radius: 4px; }
</style>
