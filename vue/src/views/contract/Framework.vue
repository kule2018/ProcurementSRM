<template>
  <div>
    <!-- 协议列表 -->
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>框架协议</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="协议编号/标题/供应商" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部状态</option>
            <option v-for="o in agreementStatus" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn" @click="loadCallOffs">🔄 刷新呼叫记录</button>
        <button class="btn btn-primary" @click="openCreate">＋ 新建协议</button>
      </div>
    </div>

    <div class="srm-card">
      <SrmTable
        :columns="agreementColumns"
        :rows="rows"
        :total="total"
        :page="query.page"
        :page-size="query.pageSize"
        @update:page="(v) => { query.page = v; load() }"
        @update:page-size="(v) => { query.pageSize = v; query.page = 1; load() }"
      >
        <template #agreementNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.agreementNo }}</span>
        </template>
        <template #status="{ row }">
          <span class="tag" :class="statusClass(row.status)">{{ statusText(row.status) }}</span>
        </template>
        <template #totalAmount="{ row }">¥ {{ Number(row.totalAmount || 0).toFixed(2) }}</template>
        <template #period="{ row }">{{ fmtDate(row.startDate) }} ~ {{ fmtDate(row.endDate) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">明细</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn" @click="openEdit(row)">编辑</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn" @click="effect(row)">生效</span>
          <span v-if="row.status === 'EFFECTIVE'" class="link-btn" @click="openCallOff(row)">呼叫</span>
          <span v-if="row.status === 'EFFECTIVE'" class="link-btn warn" @click="terminate(row)">终止</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <!-- 呼叫记录 -->
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>呼叫记录</label>
          <input v-model="callQuery.keyword" class="form-input" style="width: 190px" placeholder="呼叫单号/协议编号" @keyup.enter="loadCallOffs" />
        </div>
        <div class="filter-item">
          <label>协议</label>
          <select v-model="callQuery.agreementId" class="form-input" style="width: 200px">
            <option value="">全部协议</option>
            <option v-for="a in allAgreements" :key="a.id" :value="a.id">{{ a.agreementNo }} {{ a.title }}</option>
          </select>
        </div>
        <button class="btn btn-primary" @click="loadCallOffs">查询</button>
      </div>
      <SrmTable
        :columns="callColumns"
        :rows="callRows"
        :total="callTotal"
        :page="callQuery.page"
        :page-size="callQuery.pageSize"
        @update:page="(v) => { callQuery.page = v; loadCallOffs() }"
        @update:page-size="(v) => { callQuery.pageSize = v; callQuery.page = 1; loadCallOffs() }"
      >
        <template #status="{ row }">
          <span class="tag" :class="callStatusClass(row.status)">{{ callStatusText(row.status) }}</span>
        </template>
        <template #material="{ row }">{{ materialName(row.materialId) }}</template>
        <template #amount="{ row }">¥ {{ Number(row.amount || 0).toFixed(2) }}</template>
        <template #actions="{ row }">
          <span v-if="row.status === 'CONFIRMED'" class="link-btn danger" @click="cancelCallOff(row)">取消呼叫</span>
          <span v-else class="muted">-</span>
        </template>
      </SrmTable>
    </div>

    <!-- 协议详情 -->
    <SrmModal v-model="detailVisible" title="框架协议明细" width="860px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 16px">
          <div><span class="muted">协议编号：</span><strong>{{ detail.agreementNo }}</strong></div>
          <div><span class="muted">状态：</span><span class="tag" :class="statusClass(detail.status)">{{ statusText(detail.status) }}</span></div>
          <div><span class="muted">协议标题：</span>{{ detail.title }}</div>
          <div><span class="muted">供应商：</span>{{ detail.supplierName || '-' }}</div>
          <div><span class="muted">协议总额：</span>¥ {{ Number(detail.totalAmount || 0).toFixed(2) }}</div>
          <div><span class="muted">有效期：</span>{{ fmtDate(detail.startDate) }} ~ {{ fmtDate(detail.endDate) }}</div>
          <div><span class="muted">已确认呼叫：</span>{{ detail.callOffCount || 0 }} 笔</div>
          <div><span class="muted">备注：</span>{{ detail.remark || '-' }}</div>
        </div>
        <table class="srm-table">
          <thead>
            <tr><th>物料编码</th><th>物料名称</th><th>协议单价</th><th>币种</th><th>最小呼叫量</th><th>最大呼叫量</th><th>剩余可呼叫</th></tr>
          </thead>
          <tbody>
            <tr v-for="it in detail.items || []" :key="it.id">
              <td>{{ it.materialCode || '-' }}</td>
              <td>{{ it.materialName || materialName(it.materialId) }}</td>
              <td>{{ Number(it.unitPrice || 0).toFixed(4) }}</td>
              <td>{{ it.currency || 'CNY' }}</td>
              <td>{{ it.minQty == null ? '不限' : it.minQty }}</td>
              <td>{{ it.maxQty == null ? '不限' : it.maxQty }}</td>
              <td style="color: #2563eb; font-weight: 500">{{ it.remainingQty }}</td>
            </tr>
            <tr v-if="!(detail.items || []).length"><td colspan="7" style="text-align: center; color: #9ca3af">暂无协议明细</td></tr>
          </tbody>
        </table>
      </div>
      <template #footer><button class="btn" @click="detailVisible = false">关闭</button></template>
    </SrmModal>

    <!-- 新建 / 编辑协议 -->
    <SrmModal v-model="formVisible" :title="form.id ? '编辑框架协议' : '新建框架协议'" width="900px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px; margin-bottom: 18px">
        <div style="grid-column: 1 / -1">
          <label class="form-label"><span class="required">*</span>协议标题</label>
          <input v-model="form.title" class="form-input" placeholder="如：2026 年度办公耗材框架协议" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>供应商</label>
          <select v-model="form.supplierId" class="form-input">
            <option value="">请选择供应商</option>
            <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">协议总额（留空按明细自动计算）</label>
          <input v-model.number="form.totalAmount" type="number" step="0.01" class="form-input" />
        </div>
        <div><label class="form-label">生效日期</label><input v-model="form.startDate" type="date" class="form-input" /></div>
        <div><label class="form-label">失效日期</label><input v-model="form.endDate" type="date" class="form-input" /></div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <input v-model="form.remark" class="form-input" />
        </div>
      </div>

      <div style="margin-bottom: 8px; font-weight: 500">协议明细</div>
      <table class="srm-table">
        <thead>
          <tr>
            <th>物料</th><th>协议单价</th><th>币种</th><th>最小呼叫量</th><th>最大呼叫量</th><th>可呼叫总量</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(it, i) in formItems" :key="i">
            <td>
              <select v-model="it.materialId" class="form-input" @change="onItemMaterial(it)">
                <option value="">选择物料</option>
                <option v-for="m in materials" :key="m.id" :value="m.id">{{ m.name }}（{{ m.code }}）</option>
              </select>
            </td>
            <td><input v-model.number="it.unitPrice" type="number" step="0.0001" class="form-input" /></td>
            <td><input v-model="it.currency" class="form-input" style="width: 70px" /></td>
            <td><input v-model.number="it.minQty" type="number" step="0.0001" class="form-input" /></td>
            <td><input v-model.number="it.maxQty" type="number" step="0.0001" class="form-input" /></td>
            <td><input v-model.number="it.remainingQty" type="number" step="0.0001" class="form-input" /></td>
            <td><span class="link-btn danger" @click="formItems.splice(i, 1)">删除</span></td>
          </tr>
        </tbody>
      </table>
      <button class="btn btn-sm" style="margin-top: 10px" @click="addFormItem">＋ 添加明细</button>

      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="save">保存</button>
      </template>
    </SrmModal>

    <!-- 订单呼叫 -->
    <SrmModal v-model="callVisible" title="订单呼叫" width="620px">
      <div v-if="callAgreement" style="margin-bottom: 14px">
        <div class="muted">协议：{{ callAgreement.agreementNo }} · {{ callAgreement.title }}</div>
        <div class="muted">供应商：{{ callAgreement.supplierName }} · 有效期 {{ fmtDate(callAgreement.startDate) }} ~ {{ fmtDate(callAgreement.endDate) }}</div>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div style="grid-column: 1 / -1">
          <label class="form-label"><span class="required">*</span>协议物料</label>
          <select v-model="callForm.materialId" class="form-input" @change="onCallMaterial">
            <option value="">请选择物料</option>
            <option v-for="it in callItems" :key="it.id" :value="it.materialId">
              {{ it.materialName || materialName(it.materialId) }}（剩余 {{ it.remainingQty }}）
            </option>
          </select>
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>呼叫数量</label>
          <input v-model.number="callForm.quantity" type="number" step="0.0001" class="form-input" />
          <div v-if="callItem" class="muted" style="margin-top: 4px">
            区间：{{ callItem.minQty == null ? '不限' : callItem.minQty }} ~ {{ callItem.maxQty == null ? '不限' : callItem.maxQty }}，可呼叫 {{ callItem.remainingQty }}
          </div>
        </div>
        <div>
          <label class="form-label">呼叫单价</label>
          <input v-model.number="callForm.unitPrice" type="number" step="0.0001" class="form-input" />
        </div>
        <div><label class="form-label">关联采购订单 id</label><input v-model.number="callForm.orderId" type="number" class="form-input" /></div>
        <div><label class="form-label">呼叫日期</label><input v-model="callForm.callDate" type="date" class="form-input" /></div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <input v-model="callForm.remark" class="form-input" />
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="callVisible = false">取消</button>
        <button class="btn btn-primary" @click="doCallOff">确认呼叫</button>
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

const agreementStatus = [
  { value: 'DRAFT', label: '草稿' },
  { value: 'EFFECTIVE', label: '生效中' },
  { value: 'EXPIRED', label: '已到期' },
  { value: 'TERMINATED', label: '已终止' },
]
const agreementColumns = [
  { prop: 'agreementNo', label: '协议编号', width: '160px' },
  { prop: 'title', label: '协议标题' },
  { prop: 'supplierName', label: '供应商', width: '170px' },
  { prop: 'period', label: '有效期', width: '190px' },
  { prop: 'totalAmount', label: '协议总额', width: '120px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'actions', label: '操作', width: '210px', className: 'col-actions' },
]
const callColumns = [
  { prop: 'callNo', label: '呼叫单号', width: '160px' },
  { prop: 'agreementNo', label: '协议编号', width: '150px' },
  { prop: 'material', label: '物料' },
  { prop: 'quantity', label: '数量', width: '90px' },
  { prop: 'unitPrice', label: '单价', width: '100px' },
  { prop: 'amount', label: '金额', width: '120px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'actions', label: '操作', width: '100px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const allAgreements = ref([])
const suppliers = ref([])
const materials = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })

const detail = ref(null)
const detailVisible = ref(false)
const form = ref({})
const formItems = ref([])
const formVisible = ref(false)

const callRows = ref([])
const callTotal = ref(0)
const callQuery = ref({ page: 1, pageSize: 10, keyword: '', agreementId: '' })
const callAgreement = ref(null)
const callItems = ref([])
const callForm = ref({})
const callVisible = ref(false)

const callItem = computed(() => callItems.value.find((it) => Number(it.materialId) === Number(callForm.value.materialId)))

onMounted(async () => {
  try {
    suppliers.value = (await request.get('/srm/supplier/list')) || []
    materials.value = (await request.get('/srm/material/list')) || []
  } catch (e) { /* 下拉数据失败不阻断主列表 */ }
  await load()
  await loadCallOffs()
})

async function load() {
  const data = await request.get('/framework/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
  const all = await request.get('/framework/page', { page: 1, pageSize: 200 })
  allAgreements.value = all.list || []
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

async function loadCallOffs() {
  const data = await request.get('/framework/call-off/page', { ...callQuery.value })
  callRows.value = data.list || []
  callTotal.value = data.total || 0
}

function statusText(s) {
  return agreementStatus.find((o) => o.value === s)?.label || s
}
function statusClass(s) {
  return ({ DRAFT: 'tag-gray', EFFECTIVE: 'tag-green', EXPIRED: 'tag-orange', TERMINATED: 'tag-red' })[s] || 'tag-gray'
}
function callStatusText(s) {
  return ({ DRAFT: '草稿', CONFIRMED: '已确认', CANCELLED: '已取消' })[s] || s
}
function callStatusClass(s) {
  return ({ CONFIRMED: 'tag-green', CANCELLED: 'tag-red' })[s] || 'tag-gray'
}
function materialName(id) {
  return materials.value.find((m) => Number(m.id) === Number(id))?.name || `#${id}`
}
function fmtDate(v) {
  return v ? String(v).slice(0, 10) : '-'
}

async function openDetail(row) {
  detail.value = await request.get(`/framework/${row.id}`)
  detailVisible.value = true
}

function openCreate() {
  form.value = { currency: 'CNY' }
  formItems.value = [{ materialId: '', unitPrice: 0, currency: 'CNY', minQty: null, maxQty: null, remainingQty: 0 }]
  formVisible.value = true
}

async function openEdit(row) {
  const d = await request.get(`/framework/${row.id}`)
  form.value = { ...d, items: undefined }
  formItems.value = (d.items || []).map((it) => ({ ...it }))
  formVisible.value = true
}

function addFormItem() {
  formItems.value.push({ materialId: '', unitPrice: 0, currency: 'CNY', minQty: null, maxQty: null, remainingQty: 0 })
}
function onItemMaterial(it) {
  const m = materials.value.find((x) => Number(x.id) === Number(it.materialId))
  if (m) {
    it.materialCode = m.code
    it.materialName = m.name
  }
}

async function save() {
  if (!form.value.title || !form.value.supplierId) {
    message.warning('请填写协议标题并选择供应商')
    return
  }
  if (!formItems.value.length) {
    message.warning('请至少填写一条协议明细')
    return
  }
  const payload = {
    title: form.value.title,
    supplierId: form.value.supplierId,
    totalAmount: form.value.totalAmount,
    startDate: form.value.startDate || null,
    endDate: form.value.endDate || null,
    remark: form.value.remark,
    items: formItems.value,
  }
  if (form.value.id) await request.put(`/framework/${form.value.id}`, payload)
  else await request.post('/framework', payload)
  message.success('保存成功')
  formVisible.value = false
  load()
}

async function effect(row) {
  await request.post(`/framework/${row.id}/effect`)
  message.success('协议已生效')
  load()
}
async function terminate(row) {
  const reason = prompt('请输入终止原因', '')
  if (reason == null || !reason.trim()) return
  await request.post(`/framework/${row.id}/terminate`, { remark: reason })
  message.success('协议已终止')
  load()
}
async function remove(row) {
  if (!confirm(`确定删除协议 ${row.agreementNo} 吗？`)) return
  await request.delete(`/framework/${row.id}`)
  message.success('删除成功')
  load()
}

async function openCallOff(row) {
  const d = await request.get(`/framework/${row.id}`)
  callAgreement.value = d
  callItems.value = (d.items || []).filter((it) => Number(it.remainingQty) > 0)
  const first = callItems.value[0]
  callForm.value = {
    materialId: first?.materialId || '',
    quantity: 0,
    unitPrice: first?.unitPrice || 0,
    orderId: null,
    callDate: new Date().toISOString().slice(0, 10),
    remark: '',
  }
  callVisible.value = true
}
function onCallMaterial() {
  if (callItem.value) callForm.value.unitPrice = callItem.value.unitPrice
}
async function doCallOff() {
  if (!callForm.value.materialId) {
    message.warning('请选择协议物料')
    return
  }
  if (!(Number(callForm.value.quantity) > 0)) {
    message.warning('请输入大于 0 的呼叫数量')
    return
  }
  const res = await request.post(`/framework/${callAgreement.value.id}/call-off`, callForm.value)
  message.success(`呼叫成功，呼叫单号 ${res.callNo || ''}`)
  callVisible.value = false
  load()
  await loadCallOffs()
}
async function cancelCallOff(row) {
  if (!confirm(`确定取消呼叫单 ${row.callNo} 吗？协议余量将自动回补。`)) return
  await request.post(`/framework/call-off/${row.id}/cancel`)
  message.success('已取消并回补协议余量')
  loadCallOffs()
  load()
}
</script>
