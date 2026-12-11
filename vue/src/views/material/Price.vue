<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>搜索</label>
          <input v-model="query.keyword" class="form-input" style="width: 220px" placeholder="物料名称/编码/供应商" @keyup.enter="load" />
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新增价目</button>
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
        <template #material="{ row }">
          <div>{{ row.material?.name || '-' }}</div>
          <div style="font-size: 12px; color: #9ca3af">{{ row.material?.code }}</div>
        </template>
        <template #supplier="{ row }">
          <div>{{ row.supplier?.name || '-' }}</div>
          <div style="font-size: 12px; color: #9ca3af">{{ row.supplier?.code }}</div>
        </template>
        <template #price="{ row }">¥ {{ Number(row.price).toFixed(2) }}</template>
        <template #period="{ row }">
          {{ formatDate(row.startDate) }} ~ {{ formatDate(row.endDate) }}
        </template>
        <template #priceStatus="{ row }">
          <span class="tag" :class="statusClass(row.priceStatus)">{{ statusText(row.priceStatus) }}</span>
        </template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openEdit(row)">编辑</span>
          <span class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <SrmModal v-model="formVisible" :title="form.id ? '编辑价目' : '新增价目'" width="680px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>物料</label>
          <select v-model="form.materialId" class="form-input">
            <option value="">请选择物料</option>
            <option v-for="m in materials" :key="m.id" :value="m.id">{{ m.name }}（{{ m.code }}）</option>
          </select>
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>供应商</label>
          <select v-model="form.supplierId" class="form-input">
            <option value="">请选择供应商</option>
            <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>协议价(含税)</label>
          <input v-model.number="form.price" type="number" step="0.0001" class="form-input" />
        </div>
        <div>
          <label class="form-label">税率(%)</label>
          <input v-model.number="form.taxRate" type="number" step="0.01" class="form-input" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>生效日期</label>
          <input v-model="form.startDate" type="date" class="form-input" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>失效日期</label>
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
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'

const columns = [
  { prop: 'material', label: '物料', width: '180px' },
  { prop: 'supplier', label: '供应商', width: '200px' },
  { prop: 'price', label: '协议价', width: '110px' },
  { prop: 'taxRate', label: '税率(%)', width: '80px' },
  { prop: 'period', label: '有效期', width: '190px' },
  { prop: 'priceStatus', label: '状态', width: '90px' },
  { prop: 'actions', label: '操作', width: '110px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const materials = ref([])
const suppliers = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '' })
const formVisible = ref(false)
const form = ref({})

onMounted(async () => {
  materials.value = (await request.get('/srm/material/list')) || []
  suppliers.value = (await request.get('/srm/supplier/list')) || []
  load()
})

async function load() {
  const data = await request.get('/srm/price/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '' }
  load()
}

function openCreate() {
  form.value = { taxRate: 13, currency: 'CNY', status: 1 }
  formVisible.value = true
}

function openEdit(row) {
  form.value = {
    ...row,
    startDate: formatDate(row.startDate),
    endDate: formatDate(row.endDate),
  }
  formVisible.value = true
}

async function save() {
  if (!form.value.materialId || !form.value.supplierId) {
    message.warning('请选择物料与供应商')
    return
  }
  if (!form.value.price || form.value.price <= 0) {
    message.warning('请填写有效价格')
    return
  }
  if (form.value.id) {
    await request.put(`/srm/price/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/srm/price', form.value)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm('确定删除该价目记录吗？')) return
  await request.delete(`/srm/price/${row.id}`)
  message.success('删除成功')
  load()
}

function statusText(code) {
  return { NOT_EFFECTIVE: '未生效', EFFECTIVE: '生效中', EXPIRING: '即将到期', EXPIRED: '已到期' }[code] || code
}

function statusClass(code) {
  return { NOT_EFFECTIVE: 'tag-gray', EFFECTIVE: 'tag-green', EXPIRING: 'tag-orange', EXPIRED: 'tag-red' }[code] || 'tag-gray'
}

function formatDate(v) {
  if (!v) return ''
  return String(v).slice(0, 10)
}
</script>
