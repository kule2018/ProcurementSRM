<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>收货单</label>
          <input v-model="query.keyword" class="form-input" style="width: 190px" placeholder="收货单号/订单号/供应商" @keyup.enter="load" />
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="doExport">📥 导出</button>
          <button class="btn" @click="reset">重置</button>
        </div>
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
        <template #receiptNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.receiptNo }}</span>
        </template>
        <template #orderNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openOrder(row)">{{ row.orderNo }}</span>
        </template>
        <template #totalAmount="{ row }">¥ {{ Number(row.totalAmount || 0).toFixed(2) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="收货单详情" width="860px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 16px">
          <div><span style="color: #6b7280">收货单号：</span><strong>{{ detail.receiptNo }}</strong></div>
          <div><span style="color: #6b7280">关联订单：</span>{{ detail.orderNo }}</div>
          <div><span style="color: #6b7280">供应商：</span>{{ detail.supplierName }}</div>
          <div><span style="color: #6b7280">收货人：</span>{{ detail.receiverName }}</div>
          <div><span style="color: #6b7280">收货金额：</span><strong>¥ {{ Number(detail.totalAmount || 0).toFixed(2) }}</strong></div>
          <div><span style="color: #6b7280">收货时间：</span>{{ formatTime(detail.createTime) }}</div>
          <div v-if="detail.remark" style="grid-column: 1 / -1">
            <span style="color: #6b7280">备注：</span>{{ detail.remark }}
          </div>
        </div>

        <table class="srm-table">
          <thead><tr><th>物料</th><th>规格</th><th>收货数量</th><th>单价</th><th>行金额</th></tr></thead>
          <tbody>
            <tr v-for="it in detail.items || []" :key="it.id">
              <td>{{ it.materialName }}</td>
              <td>{{ it.spec }}</td>
              <td>{{ it.quantity }} {{ it.unit }}</td>
              <td>¥ {{ Number(it.price).toFixed(2) }}</td>
              <td>¥ {{ Number(it.lineAmount).toFixed(2) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import { exportExcel } from '@/utils/export'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'

const router = useRouter()

const columns = [
  { prop: 'receiptNo', label: '收货单号', width: '160px' },
  { prop: 'orderNo', label: '订单单号', width: '160px' },
  { prop: 'supplierName', label: '供应商' },
  { prop: 'receiverName', label: '收货人', width: '100px' },
  { prop: 'totalAmount', label: '收货金额', width: '120px' },
  { prop: 'createTime', label: '收货时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '110px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '' })
const detailVisible = ref(false)
const detail = ref(null)

onMounted(load)

async function load() {
  const data = await request.get('/fulfillment/receipt/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '' }
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/fulfillment/receipt/${row.id}`)
  detailVisible.value = true
}

function openOrder(row) {
  router.push('/order/list')
}

async function remove(row) {
  if (!confirm(`确定删除收货单 ${row.receiptNo} 吗？`)) return
  await request.delete(`/fulfillment/receipt/${row.id}`)
  message.success('删除成功')
  load()
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}

/** 导出当前查询条件下的台账 */
async function doExport() {
  const { page, pageSize, ...rest } = query.value
  await exportExcel('/fulfillment/receipt/export', rest, '收货台账')
}

</script>
