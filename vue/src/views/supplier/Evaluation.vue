<template>
  <div>
    <!-- 到期提醒 -->
    <div v-if="expiring.length" class="srm-card" style="border-color: #fed7aa; background: #fffbeb">
      <div class="card-header">
        <span class="card-title" style="color: #b45309">⚠ 合格评定到期提醒</span>
        <span style="font-size: 12px; color: #92400e">共 {{ expiring.length }} 家供应商需要复评</span>
      </div>
      <table class="srm-table">
        <thead><tr><th>供应商</th><th>编码</th><th>等级</th><th>合格日期</th><th>到期日期</th><th>剩余天数</th></tr></thead>
        <tbody>
          <tr v-for="s in expiring" :key="s.id">
            <td>{{ s.name }}</td>
            <td>{{ s.code }}</td>
            <td>{{ levelName(s.level) }}</td>
            <td>{{ fmtDate(s.qualifyDate) }}</td>
            <td>{{ fmtDate(s.expireDate) }}</td>
            <td :style="{ color: s.daysLeft < 0 ? '#dc2626' : s.daysLeft <= 15 ? '#d97706' : '#059669', fontWeight: '600' }">
              {{ s.daysLeft < 0 ? `已过期 ${Math.abs(s.daysLeft)} 天` : `${s.daysLeft} 天` }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 绩效总览 -->
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>供应商</label>
          <select v-model="filterSupplierId" class="form-input" style="width: 220px" @change="load">
            <option value="">全部供应商</option>
            <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <button class="btn btn-primary" @click="openCreate">+ 录入绩效</button>
      </div>

      <table class="srm-table">
        <thead>
          <tr>
            <th>供应商</th><th>编码</th><th>等级</th><th>周期</th>
            <th>质量</th><th>交付</th><th>价格</th><th>服务</th>
            <th>综合</th><th>评级</th><th>评估人</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in overview" :key="r.supplierId">
            <td>{{ r.supplierName }}</td>
            <td>{{ r.supplierCode }}</td>
            <td>{{ levelName(r.level) }}</td>
            <td>{{ r.evaluationPeriod || '-' }}</td>
            <td>{{ num(r.qualityScore) }}</td>
            <td>{{ num(r.deliveryScore) }}</td>
            <td>{{ num(r.priceScore) }}</td>
            <td>{{ num(r.serviceScore) }}</td>
            <td style="font-weight: 600">{{ num(r.totalScore) }}</td>
            <td>
              <span v-if="r.grade" class="tag" :style="gradeStyle(r.grade)">{{ r.grade }}</span>
              <span v-else style="color: #9ca3af">未评估</span>
            </td>
            <td>{{ r.evaluatorName || '-' }}</td>
            <td><span class="link-btn" @click="openCreate(r)">评估</span></td>
          </tr>
          <tr v-if="!overview.length">
            <td colspan="12" style="text-align: center; color: #9ca3af; padding: 24px">暂无绩效数据</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 录入弹窗 -->
    <SrmModal v-model="formVisible" title="录入供应商绩效评估" width="620px">
      <div class="form-item">
        <label>供应商 <span style="color: #dc2626">*</span></label>
        <select v-model="form.supplierId" class="form-input" :disabled="!!form.locked">
          <option value="">请选择供应商</option>
          <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </div>
      <div class="form-item">
        <label>评估周期</label>
        <input v-model="form.evaluationPeriod" class="form-input" placeholder="如 2026Q4" />
      </div>
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px">
        <div class="form-item">
          <label>质量得分（0-100）</label>
          <input v-model.number="form.qualityScore" type="number" min="0" max="100" class="form-input" />
        </div>
        <div class="form-item">
          <label>交付得分（0-100）</label>
          <input v-model.number="form.deliveryScore" type="number" min="0" max="100" class="form-input" />
        </div>
        <div class="form-item">
          <label>价格得分（0-100）</label>
          <input v-model.number="form.priceScore" type="number" min="0" max="100" class="form-input" />
        </div>
        <div class="form-item">
          <label>服务得分（0-100）</label>
          <input v-model.number="form.serviceScore" type="number" min="0" max="100" class="form-input" />
        </div>
      </div>
      <div class="form-item">
        <label>评估说明</label>
        <textarea v-model="form.remark" class="form-input" rows="3" placeholder="填写评估结论与改进要求"></textarea>
      </div>
      <div style="background: #f9fafb; padding: 10px 12px; border-radius: 6px; font-size: 12px; color: #6b7280">
        综合得分 = 质量 × 40% + 交付 × 30% + 价格 × 20% + 服务 × 10%　（A ≥ 90，B ≥ 80，C ≥ 70，D &lt; 70）
      </div>

      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="submit">保存</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'

const overview = ref([])
const expiring = ref([])
const suppliers = ref([])
const filterSupplierId = ref('')
const formVisible = ref(false)
const form = ref({
  supplierId: '',
  evaluationPeriod: '',
  qualityScore: 80,
  deliveryScore: 80,
  priceScore: 80,
  serviceScore: 80,
  remark: '',
  locked: false,
})

onMounted(load)

async function load() {
  const [ov, exp, sup] = await Promise.all([
    request.get('/evaluation/overview'),
    request.get('/evaluation/expiring', { params: { days: 30 } }),
    request.get('/srm/supplier/list'),
  ])
  overview.value = ov || []
  expiring.value = exp || []
  suppliers.value = sup || []
}

function openCreate(row) {
  form.value = {
    supplierId: row?.supplierId ?? filterSupplierId.value ?? '',
    evaluationPeriod: row?.evaluationPeriod ?? currentPeriod(),
    qualityScore: Number(row?.qualityScore ?? 80),
    deliveryScore: Number(row?.deliveryScore ?? 80),
    priceScore: Number(row?.priceScore ?? 80),
    serviceScore: Number(row?.serviceScore ?? 80),
    remark: '',
    locked: !!row,
  }
  formVisible.value = true
}

async function submit() {
  if (!form.value.supplierId) return message.error('请选择供应商')
  const { locked, ...payload } = form.value
  await request.post('/evaluation', payload)
  message.success('绩效评估已保存')
  formVisible.value = false
  load()
}

function currentPeriod() {
  const d = new Date()
  return `${d.getFullYear()}Q${Math.floor(d.getMonth() / 3) + 1}`
}

function levelName(l) {
  return { STRATEGIC: '战略', CORE: '核心', GENERAL: '一般', ALTERNATE: '备选' }[l] || l
}

function gradeStyle(g) {
  const map = {
    A: { background: '#dcfce7', color: '#15803d' },
    B: { background: '#dbeafe', color: '#1d4ed8' },
    C: { background: '#fef3c7', color: '#b45309' },
    D: { background: '#fee2e2', color: '#b91c1c' },
  }
  return map[g] || { background: '#f3f4f6', color: '#6b7280' }
}

function num(v) {
  return v == null ? '-' : Number(v).toFixed(1)
}

function fmtDate(v) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}
</script>
