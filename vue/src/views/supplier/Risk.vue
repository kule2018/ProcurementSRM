<template>
  <div>
    <!-- 筛选栏 -->
    <div class="srm-card">
      <div class="filter-bar">
        <input
          v-model="query.keyword"
          class="form-input"
          style="width: 220px"
          placeholder="供应商名称 / 备注"
          @keyup.enter="load"
        />
        <select v-model="query.riskLevel" class="form-input" style="width: 130px">
          <option value="">全部等级</option>
          <option value="LOW">低风险</option>
          <option value="MEDIUM">中风险</option>
          <option value="HIGH">高风险</option>
          <option value="CRITICAL">严重</option>
        </select>
        <select v-model="query.status" class="form-input" style="width: 130px">
          <option value="">全部状态</option>
          <option value="OPEN">待处理</option>
          <option value="REVIEWED">已复核</option>
          <option value="WAIVED">已豁免</option>
          <option value="BLACKLISTED">已拉黑</option>
        </select>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="scan">🔄 扫描资质到期风险</button>
        <button class="btn" @click="openAppealPage">申辩记录</button>
      </div>
    </div>

    <!-- 风险列表 -->
    <div class="srm-card">
      <SrmTable
        :columns="columns"
        :rows="rows"
        :total="total"
        :page="query.page"
        :page-size="query.pageSize"
        @update:page="(v) => { query.page = v; load() }"
        @update:page-size="(v) => { query.pageSize = v; query.page = 1; load() }"
      >
        <template #riskLevel="{ row }">
          <span class="tag" :class="levelClass(row.riskLevel)">{{ levelText(row.riskLevel) }}</span>
        </template>
        <template #status="{ row }">
          <span class="tag" :class="statusClass(row.status)">{{ statusText(row.status) }}</span>
        </template>
        <template #score="{ row }">{{ Number(row.score || 0).toFixed(0) }}</template>
        <template #createTime="{ row }">{{ formatTime(row.createTime) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span v-if="row.status !== 'BLACKLISTED' && row.status !== 'WAIVED'" class="link-btn" @click="openReview(row)">
            复审
          </span>
          <span v-if="row.status === 'BLACKLISTED'" class="link-btn" @click="openAppeal(row)">申辩</span>
        </template>
      </SrmTable>
    </div>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="风险详情" width="860px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 16px">
          <div><span style="color: #6b7280">供应商：</span><strong>{{ detail.supplierName || '-' }}</strong></div>
          <div>
            <span style="color: #6b7280">风险等级：</span>
            <span class="tag" :class="levelClass(detail.riskLevel)">{{ levelText(detail.riskLevel) }}</span>
          </div>
          <div><span style="color: #6b7280">风险分值：</span>{{ Number(detail.score || 0).toFixed(0) }}</div>
          <div>
            <span style="color: #6b7280">当前状态：</span>
            <span class="tag" :class="statusClass(detail.status)">{{ statusText(detail.status) }}</span>
          </div>
          <div><span style="color: #6b7280">风险来源：</span>{{ detail.source || '-' }}</div>
          <div><span style="color: #6b7280">复审人：</span>{{ detail.reviewUserId || '-' }}</div>
          <div><span style="color: #6b7280">复审时间：</span>{{ formatTime(detail.reviewTime) }}</div>
          <div><span style="color: #6b7280">创建时间：</span>{{ formatTime(detail.createTime) }}</div>
          <div style="grid-column: 1 / -1"><span style="color: #6b7280">备注：</span>{{ detail.remark || '-' }}</div>
        </div>

        <div style="margin-bottom: 16px">
          <strong>风险因子</strong>
          <ul v-if="factors.length" style="margin: 8px 0 0 20px; line-height: 1.8">
            <li v-for="(factor, index) in factors" :key="index">
              {{ factor.name || factor.type || '风险因子' }}
              <span v-if="factor.validDate">（有效期至 {{ factor.validDate }}）</span>
              <span v-if="factor.daysLeft !== undefined">，剩余 {{ factor.daysLeft }} 天</span>
              <span v-if="factor.weight !== undefined">，扣分 {{ factor.weight }}</span>
            </li>
          </ul>
          <div v-else style="color: #9ca3af; margin-top: 8px">暂无风险因子</div>
        </div>

        <div v-if="detail.appeals?.length">
          <strong>申辩记录</strong>
          <div v-for="appeal in detail.appeals" :key="appeal.id" style="padding: 8px 0; border-bottom: 1px solid #f3f4f6">
            {{ formatTime(appeal.createTime) }} · {{ appealText(appeal.status) }} · {{ appeal.reason }}
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 复审 -->
    <SrmModal v-model="reviewVisible" title="风险复审" width="560px">
      <div style="display: grid; gap: 12px">
        <div>
          <label class="form-label">复审结果</label>
          <select v-model="reviewForm.status" class="form-input">
            <option value="REVIEWED">复核通过</option>
            <option value="WAIVED">豁免风险</option>
            <option value="BLACKLISTED">拉黑供应商</option>
          </select>
        </div>
        <div>
          <label class="form-label">处理说明</label>
          <textarea v-model="reviewForm.remark" class="form-input" rows="3" placeholder="请填写复审意见"></textarea>
        </div>
        <p v-if="reviewForm.status === 'BLACKLISTED'" style="font-size: 12px; color: #dc2626; margin: 0">
          拉黑后供应商档案状态会同步变更为 BLACKLIST，并提交订单将被拦截。
        </p>
      </div>
      <template #footer>
        <button class="btn" @click="reviewVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitReview">确认提交</button>
      </template>
    </SrmModal>

    <!-- 申辩 -->
    <SrmModal v-model="appealVisible" title="提交拉黑申辩" width="560px">
      <label class="form-label"><span class="required">*</span>申辩理由</label>
      <textarea v-model="appealReason" class="form-input" rows="5" placeholder="请说明拉黑依据不成立的原因，并附证明材料说明"></textarea>
      <template #footer>
        <button class="btn" @click="appealVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitAppeal">提交申辩</button>
      </template>
    </SrmModal>

    <!-- 申辩记录 -->
    <SrmModal v-model="appealPageVisible" title="申辩记录" width="960px">
      <SrmTable
        :columns="appealColumns"
        :rows="appealRows"
        :total="appealTotal"
        :page="appealQuery.page"
        :page-size="appealQuery.pageSize"
        @update:page="(v) => { appealQuery.page = v; loadAppeals() }"
        @update:page-size="(v) => { appealQuery.pageSize = v; appealQuery.page = 1; loadAppeals() }"
      >
        <template #status="{ row }">
          <span class="tag" :class="appealClass(row.status)">{{ appealText(row.status) }}</span>
        </template>
        <template #createTime="{ row }">{{ formatTime(row.createTime) }}</template>
        <template #actions="{ row }">
          <span v-if="row.status === 'PENDING'" class="link-btn" @click="openAppealReview(row, true)">通过</span>
          <span v-if="row.status === 'PENDING'" class="link-btn" style="color: #dc2626" @click="openAppealReview(row, false)">驳回</span>
        </template>
      </SrmTable>
      <template #footer>
        <button class="btn" @click="appealPageVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 申辩复核 -->
    <SrmModal v-model="appealReviewVisible" :title="appealApprove ? '通过申辩' : '驳回申辩'" width="560px">
      <label class="form-label">复核说明</label>
      <textarea v-model="appealReviewRemark" class="form-input" rows="3"></textarea>
      <p style="font-size: 12px; color: #6b7280; margin-top: 10px">
        通过后将豁免对应风险并恢复供应商资格；驳回后维持拉黑状态。
      </p>
      <template #footer>
        <button class="btn" @click="appealReviewVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitAppealReview">确认提交</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'

const columns = [
  { prop: 'supplierName', label: '供应商', width: '180px' },
  { prop: 'riskLevel', label: '风险等级', width: '110px' },
  { prop: 'score', label: '风险分值', width: '100px' },
  { prop: 'source', label: '风险来源', width: '170px' },
  { prop: 'status', label: '状态', width: '110px' },
  { prop: 'createTime', label: '发现时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '130px', className: 'col-actions' },
]

const appealColumns = [
  { prop: 'id', label: 'ID', width: '70px' },
  { prop: 'supplierId', label: '供应商ID', width: '100px' },
  { prop: 'reason', label: '申辩理由' },
  { prop: 'status', label: '状态', width: '100px' },
  { prop: 'createTime', label: '提交时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '110px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '', riskLevel: '', status: '' })

const detail = ref(null)
const detailVisible = ref(false)
const factors = computed(() => {
  const value = detail.value?.factors
  if (!value) return []
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
})

const reviewVisible = ref(false)
const reviewForm = ref({ status: 'REVIEWED', remark: '' })
const appealVisible = ref(false)
const appealReason = ref('')
let currentId = null

const appealRows = ref([])
const appealTotal = ref(0)
const appealQuery = ref({ page: 1, pageSize: 10, status: '' })
const appealPageVisible = ref(false)
const appealReviewVisible = ref(false)
const appealApprove = ref(true)
const appealReviewRemark = ref('')
let currentAppealId = null

onMounted(load)

async function load() {
  const data = await request.get('/supplier-risk/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', riskLevel: '', status: '' }
  load()
}

async function scan() {
  const data = await request.post('/supplier-risk/scan')
  message.success(`扫描完成：新增 ${data.created || 0} 条，更新 ${data.updated || 0} 条风险`)
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/supplier-risk/${row.id}`)
  detailVisible.value = true
}

function openReview(row) {
  currentId = row.id
  reviewForm.value = { status: 'REVIEWED', remark: '' }
  reviewVisible.value = true
}

async function submitReview() {
  await request.post(`/supplier-risk/${currentId}/review`, reviewForm.value)
  reviewVisible.value = false
  message.success('复审已提交')
  load()
}

function openAppeal(row) {
  currentId = row.id
  appealReason.value = ''
  appealVisible.value = true
}

async function submitAppeal() {
  if (!appealReason.value.trim()) {
    message.warning('请填写申辩理由')
    return
  }
  await request.post(`/supplier-risk/${currentId}/appeal`, { reason: appealReason.value })
  appealVisible.value = false
  message.success('申辩已提交，等待复核')
  load()
}

async function openAppealPage() {
  appealPageVisible.value = true
  await loadAppeals()
}

async function loadAppeals() {
  const data = await request.get('/supplier-risk/appeals/page', { ...appealQuery.value })
  appealRows.value = data.list || []
  appealTotal.value = data.total || 0
}

function openAppealReview(row, approve) {
  currentAppealId = row.id
  appealApprove.value = approve
  appealReviewRemark.value = ''
  appealReviewVisible.value = true
}

async function submitAppealReview() {
  await request.post(`/supplier-risk/appeal/${currentAppealId}/review`, {
    approved: appealApprove.value,
    remark: appealReviewRemark.value,
  })
  appealReviewVisible.value = false
  message.success('申辩复核已提交')
  loadAppeals()
  load()
}

function levelText(level) {
  return { LOW: '低风险', MEDIUM: '中风险', HIGH: '高风险', CRITICAL: '严重' }[level] || level || '-'
}

function levelClass(level) {
  return {
    LOW: 'tag-green',
    MEDIUM: 'tag-blue',
    HIGH: 'tag-orange',
    CRITICAL: 'tag-red',
  }[level] || 'tag-gray'
}

function statusText(status) {
  return { OPEN: '待处理', REVIEWED: '已复核', WAIVED: '已豁免', BLACKLISTED: '已拉黑' }[status] || status || '-'
}

function statusClass(status) {
  return {
    OPEN: 'tag-orange',
    REVIEWED: 'tag-blue',
    WAIVED: 'tag-green',
    BLACKLISTED: 'tag-red',
  }[status] || 'tag-gray'
}

function appealText(status) {
  return { PENDING: '待处理', APPROVED: '已通过', REJECTED: '已驳回' }[status] || status || '-'
}

function appealClass(status) {
  return { PENDING: 'tag-orange', APPROVED: 'tag-green', REJECTED: 'tag-red' }[status] || 'tag-gray'
}

function formatTime(value) {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 19)
}
</script>
