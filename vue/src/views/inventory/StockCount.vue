<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>关键字</label>
          <input
            v-model="query.keyword"
            class="form-input"
            style="width: 200px"
            placeholder="盘点单号/仓库编码"
            @keyup.enter="loadCounts"
          />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 120px">
            <option value="">全部</option>
            <option value="DRAFT">草稿</option>
            <option value="COUNTING">盘点中</option>
            <option value="DONE">已完成</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="loadCounts">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新增盘点单</button>
      </div>
    </div>

    <div class="srm-card">
      <SrmTable
        :columns="countColumns"
        :rows="countRows"
        :total="countTotal"
        :page="query.page"
        :page-size="query.pageSize"
        @update:page="(v) => { query.page = v; loadCounts() }"
        @update:page-size="(v) => { query.pageSize = v; query.page = 1; loadCounts() }"
      >
        <template #countNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.countNo }}</span>
        </template>
        <template #status="{ row }">
          <span class="tag" :class="countStatusClass(row.status)">{{ countStatusText(row.status) }}</span>
        </template>
        <template #countTime="{ row }">{{ formatTime(row.countTime) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">明细</span>
          <span v-if="row.status !== 'DONE'" class="link-btn" @click="submitCount(row)">提交盘点</span>
          <span v-if="row.status !== 'DONE'" class="link-btn danger" @click="removeCount(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <div class="srm-card">
      <div class="filter-bar">
        <strong>安全库存预警</strong>
        <span style="color: #6b7280; font-size: 12px">现有库存 ≤ 安全库存的物料</span>
        <div style="flex: 1"></div>
        <button class="btn" @click="loadAlerts">🔄 刷新</button>
      </div>
      <table class="srm-table">
        <thead>
          <tr><th>物料编码</th><th>物料名称</th><th>仓库</th><th>库位</th><th>现有库存</th><th>安全库存</th><th>缺口</th><th>单位</th></tr>
        </thead>
        <tbody>
          <tr v-for="it in alerts" :key="it.id">
            <td>{{ it.materialCode }}</td>
            <td>{{ it.materialName }}</td>
            <td>{{ it.warehouse }}</td>
            <td>{{ it.location || '-' }}</td>
            <td style="color: #dc2626; font-weight: 600">{{ it.quantity }}</td>
            <td>{{ it.safetyStock }}</td>
            <td>{{ Number(it.safetyStock || 0) - Number(it.quantity || 0) }}</td>
            <td>{{ it.unit || '-' }}</td>
          </tr>
          <tr v-if="!alerts.length">
            <td colspan="8" style="text-align: center; color: #9ca3af">暂无预警</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 新建盘点单 -->
    <SrmModal v-model="createVisible" title="新增盘点单" width="560px">
      <div style="display: grid; gap: 14px">
        <div>
          <label class="form-label"><span class="required">*</span>仓库</label>
          <select v-model="createForm.warehouse" class="form-input">
            <option value="">请选择仓库</option>
            <option v-for="w in warehouses" :key="w.id" :value="w.code">{{ w.name }}（{{ w.code }}）</option>
          </select>
        </div>
        <div>
          <label class="form-label">备注</label>
          <input v-model="createForm.remark" class="form-input" />
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="createVisible = false">取消</button>
        <button class="btn btn-primary" @click="saveCreate">保存</button>
      </template>
    </SrmModal>

    <!-- 盘点单明细 -->
    <SrmModal v-model="detailVisible" title="盘点单明细" width="960px">
      <div v-if="detail" style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px 24px; margin-bottom: 14px">
        <div><span style="color: #6b7280">盘点单号：</span><strong>{{ detail.countNo }}</strong></div>
        <div><span style="color: #6b7280">仓库：</span>{{ detail.warehouse }}</div>
        <div><span style="color: #6b7280">状态：</span>{{ countStatusText(detail.status) }}</div>
        <div><span style="color: #6b7280">盘点人：</span>{{ detail.operatorId || '-' }}</div>
        <div><span style="color: #6b7280">完成时间：</span>{{ formatTime(detail.countTime) }}</div>
        <div v-if="detail.remark"><span style="color: #6b7280">备注：</span>{{ detail.remark }}</div>
      </div>

      <div v-if="detail && detail.status !== 'DONE'" style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px 14px; align-items: end; margin-bottom: 14px">
        <div>
          <label class="form-label"><span class="required">*</span>物料编码</label>
          <input v-model="itemForm.materialCode" class="form-input" placeholder="如 M001" />
        </div>
        <div>
          <label class="form-label">物料名称</label>
          <input v-model="itemForm.materialName" class="form-input" />
        </div>
        <div>
          <label class="form-label">库位</label>
          <input v-model="itemForm.location" class="form-input" />
        </div>
        <div>
          <label class="form-label">账面数量</label>
          <input v-model.number="itemForm.bookQty" type="number" step="0.0001" class="form-input" placeholder="留空取库存" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>实盘数量</label>
          <input v-model.number="itemForm.actualQty" type="number" step="0.0001" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1; display: flex; gap: 8px">
          <input v-model="itemForm.remark" class="form-input" placeholder="备注（可选）" style="flex: 1" />
          <button class="btn btn-primary" @click="addItem">＋ 添加明细</button>
        </div>
      </div>

      <table class="srm-table">
        <thead>
          <tr><th>物料编码</th><th>物料名称</th><th>库位</th><th>账面数量</th><th>实盘数量</th><th>差异</th><th>备注</th></tr>
        </thead>
        <tbody>
          <tr v-for="it in detail?.items || []" :key="it.id">
            <td>{{ it.materialCode }}</td>
            <td>{{ it.materialName }}</td>
            <td>{{ it.location || '-' }}</td>
            <td>{{ it.bookQty }}</td>
            <td>{{ it.actualQty }}</td>
            <td :style="Number(it.difference) > 0 ? 'color:#059669' : Number(it.difference) < 0 ? 'color:#dc2626' : ''">
              {{ it.difference }}
            </td>
            <td>{{ it.remark || '-' }}</td>
          </tr>
          <tr v-if="!detail?.items?.length">
            <td colspan="7" style="text-align: center; color: #9ca3af">暂无明细</td>
          </tr>
        </tbody>
      </table>

      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
        <button
          v-if="detail && detail.status !== 'DONE'"
          class="btn btn-primary"
          @click="submitFromDetail"
        >提交盘点</button>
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

const countColumns = [
  { prop: 'countNo', label: '盘点单号', width: '160px' },
  { prop: 'warehouse', label: '仓库', width: '120px' },
  { prop: 'status', label: '状态', width: '100px' },
  { prop: 'operatorId', label: '盘点人', width: '100px' },
  { prop: 'countTime', label: '完成时间', width: '150px' },
  { prop: 'remark', label: '备注' },
  { prop: 'actions', label: '操作', width: '160px', className: 'col-actions' },
]

const countStatusMap = {
  DRAFT: { text: '草稿', cls: 'tag-gray' },
  COUNTING: { text: '盘点中', cls: 'tag-orange' },
  DONE: { text: '已完成', cls: 'tag-green' },
}
function countStatusText(s) { return countStatusMap[s]?.text || s || '-' }
function countStatusClass(s) { return countStatusMap[s]?.cls || 'tag-gray' }
function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}

const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })
const countRows = ref([])
const countTotal = ref(0)
const alerts = ref([])
const warehouses = ref([])

const createVisible = ref(false)
const createForm = ref({ warehouse: '', remark: '' })

const detailVisible = ref(false)
const detail = ref(null)
const emptyItemForm = () => ({ materialCode: '', materialName: '', location: '', bookQty: '', actualQty: 0, remark: '' })
const itemForm = ref(emptyItemForm())

onMounted(async () => {
  await Promise.all([loadCounts(), loadAlerts(), loadWarehouses()])
})

async function loadCounts() {
  const data = await request.get('/warehouse/stock-count/page', { ...query.value })
  countRows.value = data.list || []
  countTotal.value = data.total || 0
}

async function loadAlerts() {
  const data = await request.get('/warehouse/low-stock', { limit: 100 })
  alerts.value = Array.isArray(data) ? data : (data.list || [])
}

async function loadWarehouses() {
  const data = await request.get('/warehouse/page', { page: 1, pageSize: 200 })
  warehouses.value = data.list || []
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  loadCounts()
}

async function openCreate() {
  createForm.value = { warehouse: '', remark: '' }
  await loadWarehouses()
  createVisible.value = true
}

async function saveCreate() {
  if (!createForm.value.warehouse) return message.warning('请选择仓库')
  await request.post('/warehouse/stock-count', {
    warehouse: createForm.value.warehouse,
    remark: createForm.value.remark || null,
  })
  message.success('盘点单已创建')
  createVisible.value = false
  loadCounts()
}

async function openDetail(row) {
  detail.value = await request.get(`/warehouse/stock-count/${row.id}`)
  itemForm.value = emptyItemForm()
  detailVisible.value = true
}

async function addItem() {
  if (!detail.value) return
  if (!itemForm.value.materialCode) return message.warning('请填写物料编码')
  const bookQty = itemForm.value.bookQty === '' || itemForm.value.bookQty === null
    ? null
    : Number(itemForm.value.bookQty)
  detail.value = await request.post(`/warehouse/stock-count/${detail.value.id}/items`, {
    items: [{
      materialCode: itemForm.value.materialCode,
      materialName: itemForm.value.materialName || null,
      location: itemForm.value.location || null,
      bookQty,
      actualQty: Number(itemForm.value.actualQty || 0),
      remark: itemForm.value.remark || null,
    }],
  })
  itemForm.value = emptyItemForm()
  message.success('明细已添加')
  loadCounts()
}

async function submitCount(row) {
  if (!confirm(`确定提交盘点单 ${row.countNo} 吗？差异将更新库存台账。`)) return
  await request.post(`/warehouse/stock-count/${row.id}/submit`)
  message.success('盘点已提交')
  loadCounts()
  loadAlerts()
}

async function submitFromDetail() {
  if (!detail.value) return
  await submitCount(detail.value)
  detail.value = await request.get(`/warehouse/stock-count/${detail.value.id}`)
}

async function removeCount(row) {
  if (!confirm(`确定删除盘点单 ${row.countNo} 吗？`)) return
  await request.delete(`/warehouse/stock-count/${row.id}`)
  message.success('删除成功')
  loadCounts()
}
</script>
