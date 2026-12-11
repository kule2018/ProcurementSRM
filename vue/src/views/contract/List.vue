<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>合同</label>
          <input v-model="query.keyword" class="form-input" style="width: 190px" placeholder="合同号/名称/供应商" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部状态</option>
            <option v-for="o in dict.options('contractStatus')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="doExport">📥 导出</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新建合同</button>
      </div>
    </div>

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
        <template #contractNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.contractNo }}</span>
        </template>
        <template #status="{ row }">
          <StatusTag group="contractStatus" :code="row.status" />
        </template>
        <template #amount="{ row }">¥ {{ Number(row.amount || 0).toFixed(2) }}</template>
        <template #period="{ row }">
          {{ formatDate(row.startDate) }} ~ {{ formatDate(row.endDate) }}
        </template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span class="link-btn" @click="openPrint(row)">打印</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn" @click="submit(row)">提交</span>
          <span v-if="row.status === 'APPROVING'" class="link-btn warn" @click="approve(row)">审批</span>
          <span v-if="row.status === 'SIGNING'" class="link-btn" @click="sign(row)">签署</span>
          <span v-if="['DRAFT', 'APPROVING', 'SIGNING', 'EFFECTIVE'].includes(row.status)" class="link-btn warn" @click="openReason(row, 'terminate')">终止</span>
          <span v-if="['DRAFT', 'APPROVING', 'SIGNING'].includes(row.status)" class="link-btn danger" @click="openReason(row, 'void')">作废</span>
        </template>
      </SrmTable>
    </div>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="合同详情" width="860px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 16px">
          <div><span style="color: #6b7280">合同单号：</span><strong>{{ detail.contractNo }}</strong></div>
          <div><span style="color: #6b7280">状态：</span><StatusTag group="contractStatus" :code="detail.status" /></div>
          <div><span style="color: #6b7280">合同名称：</span>{{ detail.name }}</div>
          <div><span style="color: #6b7280">供应商：</span>{{ detail.supplierName }}</div>
          <div><span style="color: #6b7280">合同金额：</span><strong>¥ {{ Number(detail.amount || 0).toFixed(2) }}</strong></div>
          <div><span style="color: #6b7280">负责人：</span>{{ detail.ownerName || '-' }}</div>
          <div><span style="color: #6b7280">签署日期：</span>{{ formatDate(detail.signDate) }}</div>
          <div><span style="color: #6b7280">有效期：</span>{{ formatDate(detail.startDate) }} ~ {{ formatDate(detail.endDate) }}</div>
          <div v-if="detail.terminateReason"><span style="color: #6b7280">终止原因：</span>{{ detail.terminateReason }}</div>
          <div v-if="detail.voidReason"><span style="color: #6b7280">作废原因：</span>{{ detail.voidReason }}</div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
          <strong>合同文本附件</strong>
          <button class="btn btn-sm btn-primary" @click="fileInput?.click()">＋ 上传附件</button>
        </div>
        <input ref="fileInput" type="file" style="display: none" @change="handleFileUpload" />
        <table class="srm-table">
          <thead><tr><th>名称</th><th>文件</th><th>大小</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="f in detail.files || []" :key="f.id">
              <td>{{ f.name || f.fileName }}</td>
              <td><a :href="f.filePath" target="_blank" style="color: #2563eb">{{ f.fileName }}</a></td>
              <td>{{ formatSize(f.fileSize) }}</td>
              <td><span class="link-btn danger" @click="removeFile(f)">删除</span></td>
            </tr>
            <tr v-if="!(detail.files || []).length">
              <td colspan="4" style="text-align: center; color: #9ca3af">暂无附件</td>
            </tr>
          </tbody>
        </table>
      </div>

      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
        <button class="btn btn-primary" @click="openPrint(detail)">打印</button>
      </template>
    </SrmModal>

    <!-- 打印预览 -->
    <PrintPreview v-model="printVisible" :data="printData" title="采购合同" />

    <!-- 新建合同 -->
    <SrmModal v-model="formVisible" title="新建合同" width="720px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div style="grid-column: 1 / -1">
          <label class="form-label"><span class="required">*</span>合同名称</label>
          <input v-model="form.name" class="form-input" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>供应商</label>
          <select v-model="form.supplierId" class="form-input">
            <option value="">请选择供应商</option>
            <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>合同金额</label>
          <input v-model.number="form.amount" type="number" step="0.01" class="form-input" />
        </div>
        <div>
          <label class="form-label">合同起始日</label>
          <input v-model="form.startDate" type="date" class="form-input" />
        </div>
        <div>
          <label class="form-label">合同截止日</label>
          <input v-model="form.endDate" type="date" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <textarea v-model="form.remark" class="form-input" rows="2"></textarea>
        </div>
      </div>

      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="save">保存</button>
      </template>
    </SrmModal>

    <!-- 终止 / 作废 -->
    <SrmModal v-model="reasonVisible" :title="reasonMode === 'terminate' ? '终止合同' : '作废合同'" width="480px">
      <label class="form-label"><span class="required">*</span>{{ reasonMode === 'terminate' ? '终止原因' : '作废原因' }}</label>
      <textarea v-model="reason" class="form-input" rows="3" placeholder="请填写原因"></textarea>

      <template #footer>
        <button class="btn" @click="reasonVisible = false">取消</button>
        <button class="btn btn-primary" @click="doReason">确定</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import request from '@/utils/request'
import { exportExcel } from '@/utils/export'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'
import StatusTag from '@/components/StatusTag.vue'
import PrintPreview from '@/components/PrintPreview.vue'
import { useDictStore } from '@/stores/dict'

const dict = useDictStore()

const columns = [
  { prop: 'contractNo', label: '合同单号', width: '160px' },
  { prop: 'name', label: '合同名称' },
  { prop: 'supplierName', label: '供应商', width: '190px' },
  { prop: 'amount', label: '合同金额', width: '120px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'period', label: '有效期', width: '190px' },
  { prop: 'actions', label: '操作', width: '210px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const suppliers = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })
const detailVisible = ref(false)
const printVisible = ref(false)
const printData = ref(null)
const formVisible = ref(false)
const reasonVisible = ref(false)
const detail = ref(null)
const form = ref({})
const reason = ref('')
const reasonMode = ref('terminate')
const fileInput = ref(null)
let current = null

onMounted(async () => {
  dict.load()
  suppliers.value = (await request.get('/srm/supplier/list')) || []
  load()
})

async function load() {
  const data = await request.get('/fulfillment/contract/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

async function openDetail(row) {
  current = row
  detail.value = await request.get(`/fulfillment/contract/${row.id}`)
  detailVisible.value = true
}

/** 打开打印预览 */
async function openPrint(row) {
  const d = row?.contractNo ? row : await request.get(`/fulfillment/contract/${row.id}`)
  printData.value = {
    docNo: d.contractNo,
    rows: [
      { label: '合同名称', value: d.name },
      { label: '供应商', value: d.supplierName },
      { label: '负责人', value: d.ownerName || '-' },
      { label: '状态', value: dict.text('contractStatus', d.status) },
      { label: '签署日期', value: d.signDate ? formatDate(d.signDate) : '未签署' },
      { label: '有效期', value: `${formatDate(d.startDate)} ~ ${formatDate(d.endDate)}` },
    ],
    items: [],
    total: d.amount,
    remark: d.remark,
    createdBy: d.ownerName,
    approvedBy: d.approveTime ? `已审批（${formatTime(d.approveTime)}）` : '待审批',
  }
  printVisible.value = true
}

function openCreate() {
  form.value = { amount: 0 }
  formVisible.value = true
}

async function save() {
  if (!form.value.name || !form.value.supplierId) {
    message.warning('请填写合同名称并选择供应商')
    return
  }
  await request.post('/fulfillment/contract', form.value)
  message.success('新建成功')
  formVisible.value = false
  load()
}

async function submit(row) {
  await request.post(`/fulfillment/contract/${row.id}/submit`)
  message.success('已提交审批')
  load()
}

async function approve(row) {
  await request.post(`/fulfillment/contract/${row.id}/approve`)
  message.success('审批通过，状态变为待签署')
  load()
}

async function sign(row) {
  await request.post(`/fulfillment/contract/${row.id}/sign`, { signDate: new Date().toISOString().slice(0, 10) })
  message.success('合同已生效')
  load()
}

function openReason(row, mode) {
  current = row
  reasonMode.value = mode
  reason.value = ''
  reasonVisible.value = true
}

async function doReason() {
  if (!reason.value.trim()) {
    message.warning('请填写原因')
    return
  }
  await request.post(`/fulfillment/contract/${current.value.id}/${reasonMode.value}`, {
    reason: reason.value,
  })
  message.success('操作成功')
  reasonVisible.value = false
  load()
}

async function handleFileUpload(e) {
  const file = e.target.files?.[0]
  if (!file) return
  const fd = new FormData()
  fd.append('file', file)
  const uploaded = await request.post('/system/file/upload', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  await request.post(`/fulfillment/contract/${current.value.id}/file`, {
    name: file.name,
    fileName: uploaded.originalName,
    filePath: uploaded.path,
    fileSize: uploaded.size,
  })
  message.success('附件上传成功')
  detail.value = await request.get(`/fulfillment/contract/${current.value.id}`)
  e.target.value = ''
}

async function removeFile(f) {
  if (!confirm('确定删除该附件吗？')) return
  await request.delete(`/fulfillment/contract/file/${f.id}`)
  detail.value = await request.get(`/fulfillment/contract/${current.value.id}`)
  message.success('已删除')
}

function formatDate(v) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}

function formatSize(v) {
  if (!v) return '-'
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  return `${(v / 1024 / 1024).toFixed(1)} MB`
}

/** 导出当前查询条件下的台账 */
async function doExport() {
  const { page, pageSize, ...rest } = query.value
  await exportExcel('/fulfillment/contract/export', rest, '合同台账')
}

</script>
