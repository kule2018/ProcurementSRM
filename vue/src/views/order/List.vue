<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>订单</label>
          <input v-model="query.keyword" class="form-input" style="width: 190px" placeholder="订单号/标题/供应商" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部状态</option>
            <option v-for="o in dict.options('orderStatus')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="doExport">📥 导出</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新建订单</button>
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
        <template #orderNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.orderNo }}</span>
        </template>
        <template #status="{ row }">
          <StatusTag group="orderStatus" :code="row.status" />
        </template>
        <template #totalAmount="{ row }">¥ {{ Number(row.totalAmount || 0).toFixed(2) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span class="link-btn" @click="openPrint(row)">打印</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn" @click="submit(row)">提交</span>
          <span v-if="row.status === 'APPROVING'" class="link-btn warn" @click="openApprove(row)">审批</span>
          <span v-if="['TO_SHIP', 'PARTIAL'].includes(row.status)" class="link-btn" @click="openReceipt(row)">收货</span>
          <span v-if="['DRAFT', 'APPROVING'].includes(row.status)" class="link-btn danger" @click="openReason(row, 'cancel')">取消</span>
          <span v-if="['DRAFT', 'APPROVING', 'TO_SHIP'].includes(row.status)" class="link-btn warn" @click="openReason(row, 'close')">关闭</span>
        </template>
      </SrmTable>
    </div>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="采购订单详情" width="900px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 16px">
          <div><span style="color: #6b7280">订单单号：</span><strong>{{ detail.orderNo }}</strong></div>
          <div><span style="color: #6b7280">状态：</span><StatusTag group="orderStatus" :code="detail.status" /></div>
          <div><span style="color: #6b7280">订单标题：</span>{{ detail.title }}</div>
          <div><span style="color: #6b7280">供应商：</span>{{ detail.supplierName }}</div>
          <div><span style="color: #6b7280">关联合同：</span>{{ detail.contractNo || '-' }}</div>
          <div><span style="color: #6b7280">采购员：</span>{{ detail.buyerName || '-' }}</div>
          <div><span style="color: #6b7280">订单金额：</span><strong>¥ {{ Number(detail.totalAmount || 0).toFixed(2) }}</strong></div>
          <div><span style="color: #6b7280">创建时间：</span>{{ formatTime(detail.createTime) }}</div>
        </div>

        <table class="srm-table">
          <thead><tr><th>物料</th><th>数量</th><th>单价</th><th>已收</th><th>未收</th><th>行金额</th><th>要求交货</th></tr></thead>
          <tbody>
            <tr v-for="it in detail.items || []" :key="it.id">
              <td>
                <div>{{ it.materialName }}</div>
                <div style="font-size: 12px; color: #9ca3af">{{ it.materialCode }} {{ it.spec }}</div>
              </td>
              <td>{{ it.quantity }} {{ it.unit }}</td>
              <td>¥ {{ Number(it.price).toFixed(2) }}</td>
              <td style="color: #059669">{{ it.receivedQty || 0 }}</td>
              <td style="color: #ea580c">{{ Number(it.quantity) - Number(it.receivedQty || 0) }}</td>
              <td>¥ {{ Number(it.lineAmount).toFixed(2) }}</td>
              <td>{{ formatDate(it.deliveryDate) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
        <button class="btn btn-primary" @click="openPrint(detail)">打印</button>
      </template>
    </SrmModal>

    <!-- 新建订单 -->
    <SrmModal v-model="formVisible" title="新建采购订单" width="940px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; margin-bottom: 16px">
        <div>
          <label class="form-label"><span class="required">*</span>订单标题</label>
          <input v-model="form.title" class="form-input" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>供应商</label>
          <select v-model="form.supplierId" class="form-input">
            <option value="">请选择供应商</option>
            <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">关联合同</label>
          <select v-model="form.contractId" class="form-input">
            <option value="">不关联</option>
            <option v-for="c in effectiveContracts" :key="c.id" :value="c.id">{{ c.contractNo }} · {{ c.supplierName }}</option>
          </select>
        </div>
      </div>

      <div style="font-weight: 500; margin-bottom: 6px">订单明细</div>
      <table class="srm-table">
        <thead><tr><th>物料</th><th style="width: 100px">数量</th><th style="width: 110px">单价</th><th style="width: 130px">要求交货</th><th style="width: 60px">操作</th></tr></thead>
        <tbody>
          <tr v-for="(it, i) in items" :key="i">
            <td>
              <select v-model="it.materialId" class="form-input">
                <option value="">选择物料</option>
                <option v-for="m in materials" :key="m.id" :value="m.id">{{ m.name }}（{{ m.code }}）</option>
              </select>
            </td>
            <td><input v-model.number="it.quantity" type="number" class="form-input" /></td>
            <td><input v-model.number="it.price" type="number" step="0.01" class="form-input" /></td>
            <td><input v-model="it.deliveryDate" type="date" class="form-input" /></td>
            <td><span class="link-btn danger" @click="items.splice(i, 1)">删除</span></td>
          </tr>
        </tbody>
      </table>
      <button class="btn btn-sm" style="margin-top: 10px" @click="addItem">＋ 添加明细</button>

      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="save">保存</button>
      </template>
    </SrmModal>

    <!-- 审批 -->
    <SrmModal v-model="approveVisible" title="订单审批" width="480px">
      <label class="form-label">审批意见</label>
      <textarea v-model="approveRemark" class="form-input" rows="3"></textarea>

      <template #footer>
        <button class="btn" @click="approveVisible = false">取消</button>
        <button class="btn" style="color: #dc2626" @click="doReject">驳回</button>
        <button class="btn btn-primary" @click="doApprove">通过</button>
      </template>
    </SrmModal>

    <!-- 关闭 / 取消 -->
    <SrmModal v-model="reasonVisible" :title="reasonMode === 'cancel' ? '取消订单' : '关闭订单'" width="480px">
      <label class="form-label"><span class="required">*</span>原因</label>
      <textarea v-model="reason" class="form-input" rows="3"></textarea>

      <template #footer>
        <button class="btn" @click="reasonVisible = false">取消</button>
        <button class="btn btn-primary" @click="doReason">确定</button>
      </template>
    </SrmModal>

    <!-- 收货 -->
    <SrmModal v-model="receiptVisible" title="登记收货" width="900px">
      <div style="margin-bottom: 12px; font-size: 13px; color: #6b7280">
        订单 <strong>{{ receiptOrder?.orderNo }}</strong> ·
        供应商 {{ receiptOrder?.supplierName }}
      </div>

      <table class="srm-table">
        <thead><tr><th>物料</th><th>订购数量</th><th>已收</th><th>未收</th><th style="width: 140px">本次收货</th><th>单价</th></tr></thead>
        <tbody>
          <tr v-for="it in receiptItems" :key="it.id">
            <td>
              <div>{{ it.materialName }}</div>
              <div style="font-size: 12px; color: #9ca3af">{{ it.materialCode }} {{ it.spec }}</div>
            </td>
            <td>{{ it.quantity }} {{ it.unit }}</td>
            <td style="color: #059669">{{ it.receivedQty || 0 }}</td>
            <td style="color: #ea580c">{{ Number(it.quantity) - Number(it.receivedQty || 0) }}</td>
            <td>
              <input
                v-model.number="it.receiveQty"
                type="number"
                :max="Number(it.quantity) - Number(it.receivedQty || 0)"
                class="form-input"
              />
            </td>
            <td>¥ {{ Number(it.price).toFixed(2) }}</td>
          </tr>
        </tbody>
      </table>

      <div style="margin-top: 12px; display: flex; align-items: center; gap: 10px">
        <button class="btn btn-sm" @click="fillAllRemain">整单收货（收完剩余数量）</button>
        <span style="font-size: 12px; color: #6b7280">全部收齐后订单自动置为「已完成」</span>
      </div>

      <div style="margin-top: 14px">
        <label class="form-label">备注</label>
        <textarea v-model="receiptRemark" class="form-input" rows="2"></textarea>
      </div>

      <template #footer>
        <button class="btn" @click="receiptVisible = false">取消</button>
        <button class="btn btn-primary" @click="doReceipt">确认收货</button>
      </template>
    </SrmModal>

    <!-- 打印预览 -->
    <PrintPreview v-model="printVisible" :data="printData" title="采购订单" />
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
  { prop: 'orderNo', label: '订单单号', width: '160px' },
  { prop: 'title', label: '订单标题' },
  { prop: 'supplierName', label: '供应商', width: '190px' },
  { prop: 'totalAmount', label: '订单金额', width: '120px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'createTime', label: '创建时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '210px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const materials = ref([])
const suppliers = ref([])
const effectiveContracts = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })
const detailVisible = ref(false)
const formVisible = ref(false)
const approveVisible = ref(false)
const reasonVisible = ref(false)
const receiptVisible = ref(false)
const detail = ref(null)
const printVisible = ref(false)
const printData = ref(null)
const form = ref({})
const items = ref([])
const approveRemark = ref('')
const reason = ref('')
const reasonMode = ref('cancel')
const receiptOrder = ref(null)
const receiptItems = ref([])
const receiptRemark = ref('')
let approveTarget = null
let reasonTarget = null

onMounted(async () => {
  dict.load()
  materials.value = (await request.get('/srm/material/list')) || []
  suppliers.value = (await request.get('/srm/supplier/list')) || []
  const c = await request.get('/fulfillment/contract/page', { status: 'EFFECTIVE', page: 1, pageSize: 200 })
  effectiveContracts.value = c.list || []
  load()
})

async function load() {
  const data = await request.get('/fulfillment/order/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/fulfillment/order/${row.id}`)
  detailVisible.value = true
}

/** 打开打印预览（传行则先取详情） */
async function openPrint(row) {
  const d = row?.id && row.items ? row : await request.get(`/fulfillment/order/${row.id}`)
  printData.value = {
    docNo: d.orderNo,
    rows: [
      { label: '订单标题', value: d.title },
      { label: '供应商', value: d.supplierName },
      { label: '采购员', value: d.buyerName || '-' },
      { label: '关联合同', value: d.contractNo || '-' },
      { label: '状态', value: dict.text('orderStatus', d.status) },
      { label: '下单日期', value: formatTime(d.createTime) },
    ],
    items: (d.items || []).map((it) => ({
      materialCode: it.materialCode,
      materialName: it.materialName,
      spec: it.spec,
      unit: it.unit,
      quantity: it.quantity,
      price: it.price,
      lineAmount: it.lineAmount,
      deliveryDate: it.deliveryDate,
    })),
    total: d.totalAmount,
    remark: d.remark,
    createdBy: d.buyerName,
    approvedBy: d.approveTime ? `已审批（${formatTime(d.approveTime)}）` : '待审批',
  }
  printVisible.value = true
}

function openCreate() {
  form.value = { title: '' }
  items.value = [{ materialId: '', quantity: 0, price: 0, deliveryDate: '' }]
  formVisible.value = true
}

function addItem() {
  items.value.push({ materialId: '', quantity: 0, price: 0, deliveryDate: '' })
}

async function save() {
  if (!form.value.title || !form.value.supplierId) {
    message.warning('请填写订单标题并选择供应商')
    return
  }
  if (!items.value.length) {
    message.warning('订单明细不能为空')
    return
  }
  const body = { ...form.value, items: items.value }
  if (form.value.contractId) body.contractId = Number(form.value.contractId)
  await request.post('/fulfillment/order', body)
  message.success('新建成功')
  formVisible.value = false
  load()
}

async function submit(row) {
  await request.post(`/fulfillment/order/${row.id}/submit`)
  message.success('已提交审批')
  load()
}

function openApprove(row) {
  approveTarget = row
  approveRemark.value = ''
  approveVisible.value = true
}

async function doApprove() {
  await request.post(`/fulfillment/order/${approveTarget.id}/approve`, { remark: approveRemark.value })
  message.success('审批通过，状态变为待发货')
  approveVisible.value = false
  load()
}

async function doReject() {
  await request.post(`/fulfillment/order/${approveTarget.id}/reject`, { remark: approveRemark.value })
  message.success('已驳回，退回草稿')
  approveVisible.value = false
  load()
}

function openReason(row, mode) {
  reasonTarget = row
  reasonMode.value = mode
  reason.value = ''
  reasonVisible.value = true
}

async function doReason() {
  if (!reason.value.trim()) {
    message.warning('请填写原因')
    return
  }
  await request.post(`/fulfillment/order/${reasonTarget.id}/${reasonMode.value}`, { reason: reason.value })
  message.success('操作成功')
  reasonVisible.value = false
  load()
}

async function openReceipt(row) {
  const d = await request.get(`/fulfillment/order/${row.id}`)
  receiptOrder.value = d
  receiptItems.value = (d.items || []).map((it) => ({
    orderItemId: it.id,
    materialName: it.materialName,
    materialCode: it.materialCode,
    spec: it.spec,
    unit: it.unit,
    quantity: Number(it.quantity),
    receivedQty: Number(it.receivedQty || 0),
    price: Number(it.price),
    receiveQty: Number(it.quantity) - Number(it.receivedQty || 0),
  }))
  receiptRemark.value = ''
  receiptVisible.value = true
}

function fillAllRemain() {
  receiptItems.value.forEach((it) => {
    it.receiveQty = Number(it.quantity) - Number(it.receivedQty || 0)
  })
}

async function doReceipt() {
  const payload = {
    orderId: receiptOrder.value.id,
    remark: receiptRemark.value,
    items: receiptItems.value
      .filter((it) => Number(it.receiveQty) > 0)
      .map((it) => ({ orderItemId: it.orderItemId, quantity: Number(it.receiveQty) })),
  }
  if (!payload.items.length) {
    message.warning('请填写本次收货数量')
    return
  }
  const res = await request.post('/fulfillment/receipt', payload)
  message.success(`收货单 ${res.receiptNo} 已登记，订单状态：${dict.text('orderStatus', res.orderStatus)}`)
  receiptVisible.value = false
  load()
}

function formatDate(v) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}

/** 导出当前查询条件下的台账 */
async function doExport() {
  const { page, pageSize, ...rest } = query.value
  await exportExcel('/fulfillment/order/export', rest, '采购订单')
}

</script>
