<template>
  <div>
    <!-- 筛选栏 -->
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>关键词</label>
          <input
            v-model="query.keyword"
            class="form-input"
            style="width: 220px"
            placeholder="申请单号/企业名称/信用代码/联系人"
            @keyup.enter="load"
          />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部状态</option>
            <option value="PENDING">待审核</option>
            <option value="APPROVED">已通过</option>
            <option value="REJECTED">已驳回</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openApply">＋ 注册申请</button>
      </div>
    </div>

    <!-- 申请列表 -->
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
        <template #applicationNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.applicationNo }}</span>
        </template>
        <template #status="{ row }">
          <span class="tag" :class="statusClass(row.status)">{{ statusText(row.status) }}</span>
        </template>
        <template #createTime="{ row }">{{ formatTime(row.createTime) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span v-if="row.status === 'PENDING'" class="link-btn" @click="openReview(row, 'approve')">通过</span>
          <span v-if="row.status === 'PENDING'" class="link-btn danger" @click="openReview(row, 'reject')">驳回</span>
        </template>
      </SrmTable>
    </div>

    <!-- 自助注册申请 -->
    <SrmModal v-model="applyVisible" title="供应商注册申请" width="760px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>企业名称</label>
          <input v-model="form.companyName" class="form-input" placeholder="请输入营业执照上的企业全称" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>统一社会信用代码</label>
          <input v-model="form.creditCode" class="form-input" placeholder="18 位统一社会信用代码" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>联系人</label>
          <input v-model="form.contactName" class="form-input" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>联系电话</label>
          <input v-model="form.contactPhone" class="form-input" />
        </div>
        <div>
          <label class="form-label">联系邮箱</label>
          <input v-model="form.email" class="form-input" />
        </div>
        <div>
          <label class="form-label">企业地址</label>
          <input v-model="form.address" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">经营范围</label>
          <textarea v-model="form.businessScope" class="form-input" rows="2"></textarea>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">资质文件</label>
          <textarea
            v-model="form.qualificationFiles"
            class="form-input"
            rows="2"
            placeholder="多个文件地址用逗号分隔"
          ></textarea>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="applyVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitApply">提交申请</button>
      </template>
    </SrmModal>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="准入申请详情" width="820px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px">
          <div><span style="color: #6b7280">申请单号：</span><strong>{{ detail.applicationNo }}</strong></div>
          <div>
            <span style="color: #6b7280">状态：</span>
            <span class="tag" :class="statusClass(detail.status)">{{ statusText(detail.status) }}</span>
          </div>
          <div><span style="color: #6b7280">企业名称：</span>{{ detail.companyName }}</div>
          <div><span style="color: #6b7280">信用代码：</span>{{ detail.creditCode }}</div>
          <div><span style="color: #6b7280">联系人：</span>{{ detail.contactName }}</div>
          <div><span style="color: #6b7280">联系电话：</span>{{ detail.contactPhone }}</div>
          <div><span style="color: #6b7280">邮箱：</span>{{ detail.email || '-' }}</div>
          <div><span style="color: #6b7280">提交时间：</span>{{ formatTime(detail.createTime) }}</div>
          <div><span style="color: #6b7280">审核时间：</span>{{ formatTime(detail.reviewTime) }}</div>
          <div><span style="color: #6b7280">审核人：</span>{{ detail.reviewUserId || '-' }}</div>
          <div style="grid-column: 1 / -1"><span style="color: #6b7280">企业地址：</span>{{ detail.address || '-' }}</div>
          <div style="grid-column: 1 / -1"><span style="color: #6b7280">经营范围：</span>{{ detail.businessScope || '-' }}</div>
          <div style="grid-column: 1 / -1"><span style="color: #6b7280">审核意见：</span>{{ detail.remark || '-' }}</div>
        </div>

        <div style="margin-top: 16px">
          <strong>资质文件</strong>
          <div v-if="fileList(detail.qualificationFiles).length" style="margin-top: 8px">
            <a
              v-for="(file, index) in fileList(detail.qualificationFiles)"
              :key="index"
              :href="file"
              target="_blank"
              style="display: block; color: #2563eb; margin-bottom: 4px"
            >{{ file }}</a>
          </div>
          <div v-else style="color: #9ca3af; margin-top: 8px">暂无资质文件</div>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 审核意见 -->
    <SrmModal v-model="reviewVisible" :title="reviewAction === 'approve' ? '通过准入申请' : '驳回准入申请'" width="520px">
      <label class="form-label">审核意见</label>
      <textarea v-model="reviewRemark" class="form-input" rows="3" placeholder="可填写审核说明（驳回时建议填写原因）"></textarea>
      <p v-if="reviewAction === 'approve'" style="font-size: 12px; color: #6b7280; margin-top: 10px">
        通过后会自动创建供应商档案与供应商门户账号。
      </p>
      <template #footer>
        <button class="btn" @click="reviewVisible = false">取消</button>
        <button
          class="btn"
          :class="reviewAction === 'approve' ? 'btn-primary' : 'btn-danger'"
          @click="submitReview"
        >确认{{ reviewAction === 'approve' ? '通过' : '驳回' }}</button>
      </template>
    </SrmModal>

    <!-- 通过后的账号信息 -->
    <SrmModal v-model="accountVisible" title="供应商门户账号已创建" width="520px">
      <div v-if="accountResult" style="display: grid; gap: 10px">
        <div><span style="color: #6b7280">供应商编码：</span><strong>{{ accountResult.supplierCode }}</strong></div>
        <div><span style="color: #6b7280">登录账号：</span><strong>{{ accountResult.accountUsername }}</strong></div>
        <div><span style="color: #6b7280">初始密码：</span><strong>{{ accountResult.initialPassword }}</strong></div>
        <p style="color: #ea580c; font-size: 12px">初始密码仅展示这一次，请及时转交供应商并提醒修改。</p>
      </div>
      <template #footer>
        <button class="btn btn-primary" @click="accountVisible = false">知道了</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'

const columns = [
  { prop: 'applicationNo', label: '申请单号', width: '130px' },
  { prop: 'companyName', label: '企业名称' },
  { prop: 'creditCode', label: '统一社会信用代码', width: '180px' },
  { prop: 'contactName', label: '联系人', width: '90px' },
  { prop: 'contactPhone', label: '联系电话', width: '120px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'createTime', label: '申请时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '160px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })

const form = ref({})
const applyVisible = ref(false)
const detail = ref(null)
const detailVisible = ref(false)
const reviewVisible = ref(false)
const reviewAction = ref('approve')
const reviewRemark = ref('')
const accountVisible = ref(false)
const accountResult = ref(null)
let currentId = null

onMounted(load)

async function load() {
  const data = await request.get('/supplier-onboarding/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

function openApply() {
  form.value = {}
  applyVisible.value = true
}

async function submitApply() {
  if (!form.value.companyName || !form.value.creditCode || !form.value.contactName || !form.value.contactPhone) {
    message.warning('请填写企业名称、信用代码、联系人和联系电话')
    return
  }
  await request.post('/supplier-onboarding/apply', form.value)
  message.success('申请已提交，请等待审核')
  applyVisible.value = false
  query.value.status = 'PENDING'
  query.value.page = 1
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/supplier-onboarding/${row.id}`)
  detailVisible.value = true
}

function openReview(row, action) {
  currentId = row.id
  reviewAction.value = action
  reviewRemark.value = ''
  reviewVisible.value = true
}

async function submitReview() {
  const action = reviewAction.value
  const res = await request.post(`/supplier-onboarding/${currentId}/${action}`, {
    remark: reviewRemark.value,
  })
  reviewVisible.value = false
  if (action === 'approve') {
    accountResult.value = res
    accountVisible.value = true
    message.success('准入申请已通过，供应商档案与门户账号已创建')
  } else {
    message.success('准入申请已驳回')
  }
  load()
}

function statusText(status) {
  return { PENDING: '待审核', APPROVED: '已通过', REJECTED: '已驳回' }[status] || status
}

function statusClass(status) {
  return {
    PENDING: 'tag-orange',
    APPROVED: 'tag-green',
    REJECTED: 'tag-red',
  }[status] || 'tag-blue'
}

function fileList(value) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return String(value).split(/[,，\n]/).map((s) => s.trim()).filter(Boolean)
  }
}

function formatTime(value) {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 19)
}
</script>
