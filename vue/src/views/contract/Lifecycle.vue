<template>
  <div>
    <div class="srm-card" style="padding: 10px 16px">
      <div class="tabs">
        <button class="tab-btn" :class="{ active: tab === 'signature' }" @click="switchTab('signature')">签章记录</button>
        <button class="tab-btn" :class="{ active: tab === 'expiring' }" @click="switchTab('expiring')">到期预警</button>
        <button class="tab-btn" :class="{ active: tab === 'risk' }" @click="switchTab('risk')">履约风险</button>
      </div>
    </div>

    <!-- 签章记录 -->
    <div v-show="tab === 'signature'">
      <div class="srm-card">
        <div class="filter-bar">
          <div class="filter-item">
            <label>签章记录</label>
            <input v-model="sigQuery.keyword" class="form-input" style="width: 200px" placeholder="合同号/签署人/归档号" @keyup.enter="loadSignatures" />
          </div>
          <div class="filter-item">
            <label>状态</label>
            <select v-model="sigQuery.status" class="form-input" style="width: 130px">
              <option value="">全部状态</option>
              <option value="PENDING">待签署</option>
              <option value="SIGNED">已签署</option>
              <option value="VOID">已作废</option>
            </select>
          </div>
          <button class="btn btn-primary" @click="loadSignatures">查询</button>
          <div style="flex: 1"></div>
          <button class="btn btn-primary" @click="openSign">＋ 登记签章</button>
        </div>
      </div>
      <div class="srm-card">
        <SrmTable
          :columns="sigColumns"
          :rows="sigRows"
          :total="sigTotal"
          :page="sigQuery.page"
          :page-size="sigQuery.pageSize"
          @update:page="(v) => { sigQuery.page = v; loadSignatures() }"
          @update:page-size="(v) => { sigQuery.pageSize = v; sigQuery.page = 1; loadSignatures() }"
        >
          <template #status="{ row }">
            <span class="tag" :class="signStatusClass(row.status)">{{ signStatusText(row.status) }}</span>
          </template>
          <template #signMethod="{ row }">{{ row.signMethod === 'EXTERNAL' ? '外部电子签' : '上传签章件' }}</template>
          <template #signedAt="{ row }">{{ fmtTime(row.signedAt) }}</template>
          <template #actions="{ row }">
            <a v-if="row.signFileUrl" :href="row.signFileUrl" target="_blank" class="link-btn">查看签章</a>
            <span v-if="row.status !== 'VOID'" class="link-btn" @click="openArchive(row)">{{ row.archiveNo ? '改归档' : '归档' }}</span>
            <a v-if="row.archiveUrl" :href="row.archiveUrl" target="_blank" class="link-btn">归档件</a>
          </template>
        </SrmTable>
      </div>
    </div>

    <!-- 到期预警 -->
    <div v-show="tab === 'expiring'">
      <div class="srm-card">
        <div class="filter-bar">
          <div class="filter-item">
            <label>预警范围</label>
            <input v-model.number="expiringDays" type="number" min="1" class="form-input" style="width: 110px" /> 天内到期
          </div>
          <button class="btn btn-primary" @click="loadExpiring">查询</button>
        </div>
      </div>
      <div class="srm-card">
        <SrmTable :columns="expiringColumns" :rows="expiringRows" :total="expiringTotal" :page="expiringPage" :page-size="expiringPageSize"
          @update:page="(v) => { expiringPage = v; loadExpiring() }"
          @update:page-size="(v) => { expiringPageSize = v; expiringPage = 1; loadExpiring() }">
          <template #endDate="{ row }">{{ fmtDate(row.endDate) }}</template>
          <template #amount="{ row }">¥ {{ Number(row.amount || 0).toFixed(2) }}</template>
          <template #daysLeft="{ row }">
            <span class="tag" :class="row.daysLeft <= 7 ? 'tag-red' : 'tag-orange'">{{ row.daysLeft }} 天</span>
          </template>
        </SrmTable>
      </div>
    </div>

    <!-- 履约风险 -->
    <div v-show="tab === 'risk'">
      <div class="srm-card">
        <div class="filter-bar">
          <div class="filter-item">
            <label>未开票天数阈值</label>
            <input v-model.number="riskDays" type="number" min="1" class="form-input" style="width: 110px" /> 天
          </div>
          <button class="btn btn-primary" @click="loadRisk">查询</button>
          <div style="flex: 1"></div>
          <span class="muted">长期未开票 {{ riskSummary.longUnbilledCount }} 项 · 付款超额 {{ riskSummary.overpaidCount }} 项</span>
        </div>
      </div>
      <div class="srm-card">
        <SrmTable :columns="riskColumns" :rows="riskRows" :total="riskTotal" :page="1" :page-size="9999">
          <template #riskType="{ row }">
            <span class="tag" :class="row.riskType === 'OVERPAID' ? 'tag-red' : 'tag-orange'">{{ row.riskLabel }}</span>
          </template>
          <template #amount="{ row }">¥ {{ Number(row.amount || 0).toFixed(2) }}</template>
          <template #paidAmount="{ row }">¥ {{ Number(row.paidAmount || 0).toFixed(2) }}</template>
        </SrmTable>
      </div>
    </div>

    <!-- 登记签章 -->
    <SrmModal v-model="signVisible" title="登记合同签章" width="620px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div style="grid-column: 1 / -1">
          <label class="form-label"><span class="required">*</span>合同</label>
          <select v-model="signForm.contractId" class="form-input" @change="onContractChange">
            <option value="">请选择合同</option>
            <option v-for="c in contracts" :key="c.id" :value="c.id">{{ c.contractNo }} · {{ c.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">签署人</label>
          <input v-model="signForm.signerName" class="form-input" />
        </div>
        <div>
          <label class="form-label">签署方式</label>
          <select v-model="signForm.signMethod" class="form-input">
            <option value="UPLOAD">上传签章件</option>
            <option value="EXTERNAL">外部电子签</option>
          </select>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">签章文件地址</label>
          <input v-model="signForm.signFileUrl" class="form-input" placeholder="上传后返回的文件访问地址" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">签署时间</label>
          <input v-model="signForm.signedAt" type="datetime-local" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <input v-model="signForm.remark" class="form-input" />
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="signVisible = false">取消</button>
        <button class="btn btn-primary" @click="doSign">保存</button>
      </template>
    </SrmModal>

    <!-- 归档 -->
    <SrmModal v-model="archiveVisible" title="合同签章归档" width="520px">
      <div v-if="archiveTarget" class="muted" style="margin-bottom: 12px">
        {{ archiveTarget.contractNo }} · {{ archiveTarget.signerName || '未署名' }}
      </div>
      <label class="form-label">归档文件地址</label>
      <input v-model="archiveForm.archiveUrl" class="form-input" placeholder="归档件访问地址（可选）" />
      <label class="form-label" style="margin-top: 12px">备注</label>
      <input v-model="archiveForm.remark" class="form-input" />
      <template #footer>
        <button class="btn" @click="archiveVisible = false">取消</button>
        <button class="btn btn-primary" @click="doArchive">确认归档</button>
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

const tab = ref('signature')
const sigColumns = [
  { prop: 'contractNo', label: '合同编号', width: '150px' },
  { prop: 'signerName', label: '签署人', width: '110px' },
  { prop: 'signMethod', label: '签署方式', width: '120px' },
  { prop: 'signedAt', label: '签署时间', width: '160px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'archiveNo', label: '归档编号', width: '150px' },
  { prop: 'actions', label: '操作', width: '180px', className: 'col-actions' },
]
const expiringColumns = [
  { prop: 'contractNo', label: '合同编号', width: '150px' },
  { prop: 'name', label: '合同名称' },
  { prop: 'supplierName', label: '供应商', width: '170px' },
  { prop: 'endDate', label: '到期日', width: '120px' },
  { prop: 'daysLeft', label: '剩余天数', width: '100px' },
  { prop: 'amount', label: '合同金额', width: '130px' },
]
const riskColumns = [
  { prop: 'riskType', label: '风险类型', width: '120px' },
  { prop: 'contractNo', label: '合同编号', width: '150px' },
  { prop: 'contractName', label: '合同名称' },
  { prop: 'supplierName', label: '供应商', width: '160px' },
  { prop: 'amount', label: '合同金额', width: '130px' },
  { prop: 'paidAmount', label: '累计付款', width: '130px' },
  { prop: 'reason', label: '风险说明' },
]

const sigRows = ref([])
const sigTotal = ref(0)
const sigQuery = ref({ page: 1, pageSize: 10, keyword: '', status: '' })
const contracts = ref([])
const signVisible = ref(false)
const signForm = ref({})
const archiveVisible = ref(false)
const archiveForm = ref({})
let archiveTarget = null

const expiringRows = ref([])
const expiringTotal = ref(0)
const expiringDays = ref(30)
const expiringPage = ref(1)
const expiringPageSize = ref(10)

const riskRows = ref([])
const riskTotal = ref(0)
const riskDays = ref(60)
const riskSummary = ref({ longUnbilledCount: 0, overpaidCount: 0 })

onMounted(async () => {
  await Promise.all([loadSignatures(), loadContracts()])
})

function switchTab(name) {
  tab.value = name
  if (name === 'expiring') loadExpiring()
  if (name === 'risk') loadRisk()
}

async function loadContracts() {
  try {
    const data = await request.get('/fulfillment/contract/page', { page: 1, pageSize: 200 })
    contracts.value = data.list || []
  } catch (e) { contracts.value = [] }
}
async function loadSignatures() {
  const data = await request.get('/contract-lifecycle/signature/page', { ...sigQuery.value })
  sigRows.value = data.list || []
  sigTotal.value = data.total || 0
}
async function loadExpiring() {
  const data = await request.get('/contract-lifecycle/expiring', {
    days: expiringDays.value,
    page: expiringPage.value,
    pageSize: expiringPageSize.value,
  })
  expiringRows.value = data.list || []
  expiringTotal.value = data.total || 0
}
async function loadRisk() {
  const data = await request.get('/contract-lifecycle/risk', { days: riskDays.value })
  riskRows.value = data.list || []
  riskTotal.value = data.total || 0
  riskSummary.value = {
    longUnbilledCount: data.longUnbilledCount || 0,
    overpaidCount: data.overpaidCount || 0,
  }
}

function signStatusText(s) {
  return ({ PENDING: '待签署', SIGNED: '已签署', VOID: '已作废' })[s] || s
}
function signStatusClass(s) {
  return ({ SIGNED: 'tag-green', VOID: 'tag-red' })[s] || 'tag-orange'
}
function fmtDate(v) {
  return v ? String(v).slice(0, 10) : '-'
}
function fmtTime(v) {
  return v ? String(v).replace('T', ' ').slice(0, 19) : '-'
}

function openSign() {
  signForm.value = { signMethod: 'UPLOAD', signedAt: new Date().toISOString().slice(0, 16) }
  signVisible.value = true
}
function onContractChange() {
  const c = contracts.value.find((x) => Number(x.id) === Number(signForm.value.contractId))
  if (c) signForm.value.contractNo = c.contractNo
}
async function doSign() {
  if (!signForm.value.contractId) {
    message.warning('请选择合同')
    return
  }
  const payload = { ...signForm.value }
  if (payload.signedAt) payload.signedAt = payload.signedAt.replace('T', ' ') + ':00'
  await request.post('/contract-lifecycle/signature', payload)
  message.success('签章记录已登记')
  signVisible.value = false
  loadSignatures()
}

function openArchive(row) {
  archiveTarget = row
  archiveForm.value = { archiveUrl: row.archiveUrl || '', remark: row.remark || '' }
  archiveVisible.value = true
}
async function doArchive() {
  await request.post(`/contract-lifecycle/${archiveTarget.id}/archive`, archiveForm.value)
  message.success('归档成功')
  archiveVisible.value = false
  loadSignatures()
}
</script>
