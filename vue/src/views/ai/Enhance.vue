<template>
  <div class="enhance-grid">
    <!-- 需求预测 -->
    <div class="srm-card enhance-card">
      <div class="card-header"><span class="card-title">📈 需求预测</span></div>
      <div class="enhance-desc">基于历史支出趋势外推未来采购需求，辅助备货决策</div>
      <div class="enhance-form">
        <input v-model="forecast.material" class="enhance-input" placeholder="物料名称/编码（留空为全部）" />
        <input v-model.number="forecast.months" class="enhance-input enhance-input-sm" type="number" min="1" max="12" />
        <button class="btn btn-primary" :disabled="busy.forecast" @click="runForecast">
          {{ busy.forecast ? '预测中…' : '开始预测' }}
        </button>
      </div>
      <div v-if="forecastResult" class="enhance-result">
        <div class="enhance-summary">
          <span>趋势：<b>{{ forecastResult.trend }}</b></span>
          <span>样本：{{ forecastResult.basis?.monthsUsed }} 个月</span>
        </div>
        <table class="srm-table">
          <thead><tr><th>月份</th><th>预测金额</th><th>数量</th><th>置信度</th></tr></thead>
          <tbody>
            <tr v-for="row in forecastResult.forecast || []" :key="row.month">
              <td>{{ row.month }}</td>
              <td>¥ {{ fmt(row.amount) }}</td>
              <td>{{ row.qty ?? '—' }}</td>
              <td>{{ pct(row.confidence) }}</td>
            </tr>
          </tbody>
        </table>
        <ul class="enhance-tips">
          <li v-for="(tip, i) in forecastResult.suggestions || []" :key="i">{{ tip }}</li>
        </ul>
      </div>
    </div>

    <!-- 供应商推荐 -->
    <div class="srm-card enhance-card">
      <div class="card-header"><span class="card-title">🏭 供应商推荐</span></div>
      <div class="enhance-desc">综合记分卡、等级与品类标签，给出候选供应商排序</div>
      <div class="enhance-form">
        <input v-model="recommend.category" class="enhance-input" placeholder="品类关键词（可选）" />
        <input v-model.number="recommend.limit" class="enhance-input enhance-input-sm" type="number" min="1" max="20" />
        <button class="btn btn-primary" :disabled="busy.recommend" @click="runRecommend">
          {{ busy.recommend ? '推荐中…' : '获取推荐' }}
        </button>
      </div>
      <div v-if="recommendResult" class="enhance-result">
        <div v-if="!recommendResult.candidates?.length" class="enhance-empty">暂无候选供应商</div>
        <div v-for="(row, i) in recommendResult.candidates || []" :key="row.supplierId" class="enhance-row">
          <div class="enhance-row-head">
            <span class="enhance-rank">{{ i + 1 }}</span>
            <b>{{ row.supplierName }}</b>
            <span class="enhance-score">{{ row.score }} 分</span>
          </div>
          <div class="enhance-reasons">{{ (row.reasons || []).join(' · ') }}</div>
        </div>
      </div>
    </div>

    <!-- 合同审查 -->
    <div class="srm-card enhance-card">
      <div class="card-header"><span class="card-title">📝 合同审查</span></div>
      <div class="enhance-desc">10 项关键条款覆盖度检查，规则式辅助审查</div>
      <div class="enhance-form">
        <input v-model.number="review.contractId" class="enhance-input enhance-input-sm" type="number" min="0" placeholder="合同 ID" />
        <button class="btn btn-primary" :disabled="busy.review" @click="runReview">
          {{ busy.review ? '审查中…' : '开始审查' }}
        </button>
      </div>
      <textarea v-model="review.clauses" class="enhance-textarea" rows="3" placeholder="也可直接粘贴合同条款文本"></textarea>
      <div v-if="reviewResult" class="enhance-result">
        <div class="enhance-summary">
          <span>合同：{{ reviewResult.contractNo || '文本审查' }}</span>
          <span>风险等级：<b :style="{ color: riskColor(reviewResult.overallRisk) }">{{ reviewResult.overallRisk }}</b></span>
          <span>已覆盖 {{ reviewResult.coveredCount }}/{{ reviewResult.clausesChecked }}</span>
        </div>
        <div v-for="f in reviewResult.findings || []" :key="f.clause" class="enhance-row">
          <div class="enhance-row-head">
            <b>{{ f.clause }}</b>
            <span :style="{ color: f.status === '已覆盖' ? '#059669' : '#dc2626', fontSize: '12px' }">{{ f.status }}</span>
          </div>
          <div v-if="f.suggestion" class="enhance-reasons">建议：{{ f.suggestion }}</div>
        </div>
      </div>
    </div>

    <!-- 异常派单 -->
    <div class="srm-card enhance-card">
      <div class="card-header"><span class="card-title">🚨 异常派单</span></div>
      <div class="enhance-desc">汇总我的预警、超预算与库存短缺，生成派单建议（不执行写操作）</div>
      <div class="enhance-form">
        <input v-model.number="dispatch.limit" class="enhance-input enhance-input-sm" type="number" min="1" max="100" />
        <button class="btn btn-primary" :disabled="busy.dispatch" @click="runDispatch">
          {{ busy.dispatch ? '生成中…' : '生成派单建议' }}
        </button>
      </div>
      <div v-if="dispatchResult" class="enhance-result">
        <div class="enhance-summary"><span>共 {{ dispatchResult.total }} 条建议</span></div>
        <div v-if="!dispatchResult.dispatches?.length" class="enhance-empty">当前没有需要派单的异常</div>
        <div v-for="(row, i) in dispatchResult.dispatches || []" :key="i" class="enhance-row">
          <div class="enhance-row-head">
            <span class="enhance-priority" :class="'p-' + row.priority.toLowerCase()">{{ row.priority }}</span>
            <b>{{ row.title }}</b>
          </div>
          <div class="enhance-reasons">建议负责人：{{ row.owner }} · {{ row.deadlineHours }} 小时内处理</div>
          <div class="enhance-reasons">{{ row.suggestion }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import aiRequest from '@/utils/ai.js'
import message from '@/utils/message'

const forecast = reactive({ material: '', months: 3 })
const recommend = reactive({ category: '', limit: 5 })
const review = reactive({ contractId: 0, clauses: '' })
const dispatch = reactive({ limit: 20 })

const busy = reactive({ forecast: false, recommend: false, review: false, dispatch: false })
const forecastResult = ref(null)
const recommendResult = ref(null)
const reviewResult = ref(null)
const dispatchResult = ref(null)

async function call(key, fn) {
  busy[key] = true
  try {
    return await fn()
  } catch (e) {
    message.error(e?.message || 'AI 服务异常')
    return null
  } finally {
    busy[key] = false
  }
}

async function runForecast() {
  forecastResult.value = await call('forecast', () =>
    aiRequest.post('/enhance/demand-forecast', { material: forecast.material, months: forecast.months }))
}

async function runRecommend() {
  recommendResult.value = await call('recommend', () =>
    aiRequest.get('/enhance/supplier-recommend', { params: { category: recommend.category, limit: recommend.limit } }))
}

async function runReview() {
  reviewResult.value = await call('review', () =>
    aiRequest.post('/enhance/contract-review', { contractId: review.contractId, clauses: review.clauses }))
}

async function runDispatch() {
  dispatchResult.value = await call('dispatch', () =>
    aiRequest.get('/enhance/anomaly-dispatch', { params: { limit: dispatch.limit } }))
}

function riskColor(level) {
  return level === '高' ? '#dc2626' : level === '中' ? '#d97706' : '#059669'
}
function fmt(n) {
  return (Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function pct(n) {
  return `${Math.round((Number(n) || 0) * 100)}%`
}
</script>

<style scoped>
.enhance-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
.enhance-card { padding: 4px 16px 16px; min-width: 0; }
.enhance-desc { color: #9ca3af; font-size: 12px; margin: 4px 0 12px; }
.enhance-form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.enhance-input { flex: 1; min-width: 140px; border: 1px solid #e5e7eb; border-radius: 6px; padding: 7px 10px; font-size: 13px; outline: none; }
.enhance-input:focus, .enhance-textarea:focus { border-color: #2563eb; }
.enhance-input-sm { flex: 0 0 90px; min-width: 70px; }
.enhance-textarea { width: 100%; box-sizing: border-box; margin-top: 10px; border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px 10px; font-size: 13px; outline: none; resize: vertical; }
.enhance-result { margin-top: 14px; max-height: 420px; overflow-y: auto; }
.enhance-summary { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: #6b7280; margin-bottom: 10px; }
.enhance-row { border: 1px solid #f3f4f6; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; }
.enhance-row-head { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #374151; }
.enhance-rank { width: 20px; height: 20px; border-radius: 50%; background: #eff6ff; color: #2563eb; font-size: 11px; display: inline-flex; align-items: center; justify-content: center; }
.enhance-score { margin-left: auto; color: #059669; font-weight: 600; }
.enhance-reasons { font-size: 11px; color: #9ca3af; margin-top: 4px; line-height: 1.6; }
.enhance-tips { font-size: 12px; color: #6b7280; padding-left: 18px; margin-top: 10px; line-height: 1.8; }
.enhance-priority { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: #f3f4f6; color: #6b7280; }
.enhance-priority.p-p0 { background: #fef2f2; color: #dc2626; }
.enhance-priority.p-p1 { background: #fff7ed; color: #d97706; }
.enhance-empty { text-align: center; font-size: 12px; color: #9ca3af; padding: 20px 0; }
@media (max-width: 900px) { .enhance-grid { grid-template-columns: 1fr; } }
</style>
