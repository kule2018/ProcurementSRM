<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>关键字</label>
          <input
            v-model="query.keyword"
            class="form-input"
            style="width: 220px"
            placeholder="通知单号/订单号/供应商/运单号"
            @keyup.enter="load"
          />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部</option>
            <option value="PENDING">待发货</option>
            <option value="SHIPPED">已发货</option>
            <option value="ARRIVED">已到货</option>
            <option value="CANCELLED">已取消</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新建通知单</button>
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
        <template #asnNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.asnNo }}</span>
        </template>
        <template #status="{ row }">
          <span class="tag" :class="statusClass(row.status)">{{ statusText(row.status) }}</span>
        </template>
        <template #shippedAt="{ row }">{{ formatTime(row.shippedAt) }}</template>
        <template #expectedArrival="{ row }">{{ formatTime(row.expectedArrival) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span v-if="row.status === 'PENDING'" class="link-btn" @click="openShip(row)">发货登记</span>
          <span v-if="row.status === 'SHIPPED'" class="link-btn" @click="openArrive(row)">到货确认</span>
          <span
            v-if="row.status === 'PENDING' || row.status === 'SHIPPED'"
            class="link-btn danger"
            @click="cancel(row)"
          >取消</span>
        </template>
      </SrmTable>
    </div>

    <!-- 新建发货通知单 -->
    <SrmModal v-model="createVisible" title="新建发货通知单" width="860px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>采购订单</label>
          <select v-model="createForm.orderId" class="form-input" @change="onOrderChange">
            <option value="">请选择待发货订单</option>
            <option v-for="o in orders" :key="o.id" :value="o.id">
              {{ o.orderNo }} · {{ o.supplierName || '' }}
            </option>
          </select>
        </div>
        <div>
          <label class="form-label">预计到货时间</label>
          <input v-model="createForm.expectedArrival" type="datetime-local" class="form-input" />
        </div>
        <div>
          <label class="form-label">承运商</label>
          <input v-model="createForm.carrier" class="form-input" placeholder="发货登记时也可填写" />
        </div>
        <div>
          <label class="form-label">物流运单号</label>
          <input v-model="createForm.trackingNo" class="form-input" placeholder="发货登记时也可填写" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <input v-model="createForm.remark" class="form-input" />
        </div>
      </div>

      <div style="margin-top: 16px; font-weight: 600">订单明细（填写本次通知数量）</div>
      <table class="srm-table" style="margin-top: 8px">
        <thead>
          <tr><th>物料编码</th><th>物料名称</th><th>订单数量</th><th>已收数量</th><th>通知数量</th></tr>
        </thead>
        <tbody>
          <tr v-for="it in orderItems" :key="it.id">
            <td>{{ it.materialCode }}</td>
            <td>{{ it.materialName }}</td>
            <td>{{ it.quantity }}</td>
            <td>{{ it.receivedQty || 0 }}</td>
            <td>
              <input
                v-model.number="it.shipQty"
                type="number"
                min="0"
                step="0.0001"
                class="form-input"
                style="width: 110px"
              />
            </td>
          </tr>
          <tr v-if="!orderItems.length">
            <td colspan="5" style="text-align: center; color: #9ca3af">请先选择订单</td>
          </tr>
        </tbody>
      </table>

      <template #footer>
        <button class="btn" @click="createVisible = false">取消</button>
        <button class="btn btn-primary" @click="saveCreate">保存</button>
      </template>
    </SrmModal>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="发货通知单详情" width="860px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 16px">
          <div><span style="color: #6b7280">通知单号：</span><strong>{{ detail.asnNo }}</strong></div>
          <div><span style="color: #6b7280">状态：</span>{{ statusText(detail.status) }}</div>
          <div><span style="color: #6b7280">关联订单：</span>{{ detail.orderNo }}</div>
          <div><span style="color: #6b7280">供应商：</span>{{ detail.supplierName }}</div>
          <div><span style="color: #6b7280">承运商：</span>{{ detail.carrier || '-' }}</div>
          <div><span style="color: #6b7280">物流运单号：</span>{{ detail.trackingNo || '-' }}</div>
          <div><span style="color: #6b7280">发货时间：</span>{{ formatTime(detail.shippedAt) }}</div>
          <div><span style="color: #6b7280">预计到货：</span>{{ formatTime(detail.expectedArrival) }}</div>
          <div v-if="detail.remark" style="grid-column: 1 / -1">
            <span style="color: #6b7280">备注：</span>{{ detail.remark }}
          </div>
        </div>
        <table class="srm-table">
          <thead>
            <tr><th>物料编码</th><th>物料名称</th><th>通知数量</th><th>已发数量</th><th>已收数量</th></tr>
          </thead>
          <tbody>
            <tr v-for="it in detail.items || []" :key="it.id">
              <td>{{ it.materialCode }}</td>
              <td>{{ it.materialName }}</td>
              <td>{{ it.quantity }}</td>
              <td>{{ it.shippedQty }}</td>
              <td>{{ it.receivedQty }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 发货登记 -->
    <SrmModal v-model="shipVisible" title="发货登记" width="760px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>承运商</label>
          <input v-model="shipForm.carrier" class="form-input" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>物流运单号</label>
          <input v-model="shipForm.trackingNo" class="form-input" />
        </div>
        <div>
          <label class="form-label">发货时间</label>
          <input v-model="shipForm.shippedAt" type="datetime-local" class="form-input" />
        </div>
        <div>
          <label class="form-label">预计到货时间</label>
          <input v-model="shipForm.expectedArrival" type="datetime-local" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <input v-model="shipForm.remark" class="form-input" />
        </div>
      </div>
      <table class="srm-table" style="margin-top: 14px">
        <thead><tr><th>物料</th><th>通知数量</th><th>本次发货数量</th></tr></thead>
        <tbody>
          <tr v-for="it in shipItems" :key="it.id">
            <td>{{ it.materialName }}（{{ it.materialCode }}）</td>
            <td>{{ it.quantity }}</td>
            <td>
              <input v-model.number="it.shippedQty" type="number" min="0" step="0.0001" class="form-input" style="width: 120px" />
            </td>
          </tr>
        </tbody>
      </table>
      <template #footer>
        <button class="btn" @click="shipVisible = false">取消</button>
        <button class="btn btn-primary" @click="saveShip">确认发货</button>
      </template>
    </SrmModal>

    <!-- 到货确认 -->
    <SrmModal v-model="arriveVisible" title="到货确认" width="760px">
      <table class="srm-table">
        <thead><tr><th>物料</th><th>已发数量</th><th>本次到货数量</th></tr></thead>
        <tbody>
          <tr v-for="it in arriveItems" :key="it.id">
            <td>{{ it.materialName }}（{{ it.materialCode }}）</td>
            <td>{{ it.shippedQty }}</td>
            <td>
              <input v-model.number="it.receivedQty" type="number" min="0" step="0.0001" class="form-input" style="width: 120px" />
            </td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top: 14px">
        <label class="form-label">备注</label>
        <input v-model="arriveRemark" class="form-input" />
      </div>
      <template #footer>
        <button class="btn" @click="arriveVisible = false">取消</button>
        <button class="btn btn-primary" @click="saveArrive">确认到货</button>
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
  { prop: 'asnNo', label: '通知单号', width: '160px' },
  { prop: 'orderNo', label: '订单单号', width: '140px' },
  { prop: 'supplierName', label: '供应商' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'carrier', label: '承运商', width: '110px' },
  { prop: 'trackingNo', label: '运单号', width: '140px' },
  { prop: 'shippedAt', label: '发货时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '190px', className: 'col-actions' },
]

const statusMap = {
  PENDING: { text: '待发货', cls: 'tag-orange' },
  SHIPPED: { text: '已发货', cls: 'tag-blue' },
  ARRIVED: { text: '已到货', cls: 'tag-green' },
  CANCELLED: { text: '已取消', cls: 'tag-gray' },
}
function statusText(s) { return statusMap[s]?.text || s || '-' }
function statusClass(s) { return statusMap[s]?.cls || 'tag-gray' }
function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })

const createVisible = ref(false)
const orders = ref([])
const orderItems = ref([])
const createForm = ref({ orderId: '', carrier: '', trackingNo: '', expectedArrival: '', remark: '' })

const detailVisible = ref(false)
const detail = ref(null)

const shipVisible = ref(false)
const shipForm = ref({ carrier: '', trackingNo: '', shippedAt: '', expectedArrival: '', remark: '' })
const shipItems = ref([])
const currentShipId = ref(null)

const arriveVisible = ref(false)
const arriveItems = ref([])
const arriveRemark = ref('')
const currentArriveId = ref(null)

onMounted(load)

async function load() {
  const data = await request.get('/asn/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

async function openCreate() {
  createForm.value = { orderId: '', carrier: '', trackingNo: '', expectedArrival: '', remark: '' }
  orderItems.value = []
  const [a, b] = await Promise.all([
    request.get('/fulfillment/order/page', { page: 1, pageSize: 200, status: 'TO_SHIP' }),
    request.get('/fulfillment/order/page', { page: 1, pageSize: 200, status: 'PARTIAL' }),
  ])
  orders.value = [...(a.list || []), ...(b.list || [])]
  createVisible.value = true
}

async function onOrderChange() {
  const id = createForm.value.orderId
  if (!id) {
    orderItems.value = []
    return
  }
  const order = await request.get(`/fulfillment/order/${id}`)
  orderItems.value = (order.items || []).map((it) => ({
    ...it,
    shipQty: Number(it.quantity || 0) - Number(it.receivedQty || 0),
  }))
}

async function saveCreate() {
  if (!createForm.value.orderId) return message.warning('请选择采购订单')
  const items = orderItems.value
    .filter((it) => Number(it.shipQty) > 0)
    .map((it) => ({ orderItemId: it.id, quantity: Number(it.shipQty) }))
  if (!items.length) return message.warning('请填写至少一条通知数量')
  await request.post('/asn', {
    orderId: Number(createForm.value.orderId),
    carrier: createForm.value.carrier || null,
    trackingNo: createForm.value.trackingNo || null,
    expectedArrival: createForm.value.expectedArrival || null,
    remark: createForm.value.remark || null,
    items,
  })
  message.success('发货通知单已创建')
  createVisible.value = false
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/asn/${row.id}`)
  detailVisible.value = true
}

async function openShip(row) {
  const data = await request.get(`/asn/${row.id}`)
  currentShipId.value = row.id
  shipForm.value = {
    carrier: data.carrier || '',
    trackingNo: data.trackingNo || '',
    shippedAt: '',
    expectedArrival: '',
    remark: data.remark || '',
  }
  shipItems.value = (data.items || []).map((it) => ({
    ...it,
    shippedQty: Number(it.quantity || 0),
  }))
  shipVisible.value = true
}

async function saveShip() {
  if (!shipForm.value.carrier || !shipForm.value.trackingNo) {
    return message.warning('请填写承运商和物流运单号')
  }
  await request.post(`/asn/${currentShipId.value}/ship`, {
    carrier: shipForm.value.carrier,
    trackingNo: shipForm.value.trackingNo,
    shippedAt: shipForm.value.shippedAt || null,
    expectedArrival: shipForm.value.expectedArrival || null,
    remark: shipForm.value.remark || null,
    items: shipItems.value.map((it) => ({ id: it.id, shippedQty: Number(it.shippedQty) })),
  })
  message.success('发货登记成功')
  shipVisible.value = false
  load()
}

async function openArrive(row) {
  const data = await request.get(`/asn/${row.id}`)
  currentArriveId.value = row.id
  arriveItems.value = (data.items || []).map((it) => ({
    ...it,
    receivedQty: Number(it.shippedQty || 0),
  }))
  arriveRemark.value = data.remark || ''
  arriveVisible.value = true
}

async function saveArrive() {
  await request.post(`/asn/${currentArriveId.value}/arrive`, {
    remark: arriveRemark.value || null,
    items: arriveItems.value.map((it) => ({ id: it.id, receivedQty: Number(it.receivedQty) })),
  })
  message.success('到货确认成功')
  arriveVisible.value = false
  load()
}

async function cancel(row) {
  if (!confirm(`确定取消发货通知单 ${row.asnNo} 吗？`)) return
  await request.post(`/asn/${row.id}/cancel`, { reason: '手动取消' })
  message.success('已取消')
  load()
}
</script>
