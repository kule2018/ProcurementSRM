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
            placeholder="仓库编码/名称/地址/负责人"
            @keyup.enter="load"
          />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 120px">
            <option value="">全部</option>
            <option value="ENABLED">启用</option>
            <option value="DISABLED">停用</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openWarehouseForm()">＋ 新增仓库</button>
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
        <template #code="{ row }"><span style="color: #2563eb">{{ row.code }}</span></template>
        <template #status="{ row }">
          <span class="tag" :class="row.status === 'ENABLED' ? 'tag-green' : 'tag-gray'">
            {{ row.status === 'ENABLED' ? '启用' : '停用' }}
          </span>
        </template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openWarehouseForm(row)">编辑</span>
          <span class="link-btn" @click="openLocations(row)">库位管理</span>
          <span class="link-btn danger" @click="removeWarehouse(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <!-- 仓库新增 / 编辑 -->
    <SrmModal v-model="warehouseVisible" :title="warehouseForm.id ? '编辑仓库' : '新增仓库'" width="640px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>仓库编码</label>
          <input v-model="warehouseForm.code" class="form-input" placeholder="如 WH01" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>仓库名称</label>
          <input v-model="warehouseForm.name" class="form-input" />
        </div>
        <div>
          <label class="form-label">负责人</label>
          <input v-model="warehouseForm.manager" class="form-input" />
        </div>
        <div>
          <label class="form-label">状态</label>
          <select v-model="warehouseForm.status" class="form-input">
            <option value="ENABLED">启用</option>
            <option value="DISABLED">停用</option>
          </select>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">仓库地址</label>
          <input v-model="warehouseForm.address" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <textarea v-model="warehouseForm.remark" class="form-input" rows="2"></textarea>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="warehouseVisible = false">取消</button>
        <button class="btn btn-primary" @click="saveWarehouse">保存</button>
      </template>
    </SrmModal>

    <!-- 库位管理 -->
    <SrmModal v-model="locationVisible" :title="`库位管理 - ${currentWarehouse?.name || ''}`" width="880px">
      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px 16px; align-items: end">
        <div>
          <label class="form-label"><span class="required">*</span>库位编码</label>
          <input v-model="locationForm.code" class="form-input" />
        </div>
        <div>
          <label class="form-label">库位名称</label>
          <input v-model="locationForm.name" class="form-input" />
        </div>
        <div>
          <label class="form-label">状态</label>
          <select v-model="locationForm.status" class="form-input">
            <option value="ENABLED">启用</option>
            <option value="DISABLED">停用</option>
          </select>
        </div>
        <div>
          <button class="btn btn-primary" @click="saveLocation">
            {{ locationForm.id ? '保存修改' : '＋ 新增库位' }}
          </button>
          <button v-if="locationForm.id" class="btn" style="margin-left: 6px" @click="resetLocationForm">取消编辑</button>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <input v-model="locationForm.remark" class="form-input" />
        </div>
      </div>

      <table class="srm-table" style="margin-top: 16px">
        <thead><tr><th>库位编码</th><th>库位名称</th><th>状态</th><th>备注</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="it in locations" :key="it.id">
            <td>{{ it.code }}</td>
            <td>{{ it.name || '-' }}</td>
            <td>
              <span class="tag" :class="it.status === 'ENABLED' ? 'tag-green' : 'tag-gray'">
                {{ it.status === 'ENABLED' ? '启用' : '停用' }}
              </span>
            </td>
            <td>{{ it.remark || '-' }}</td>
            <td>
              <span class="link-btn" @click="editLocation(it)">编辑</span>
              <span class="link-btn danger" @click="removeLocation(it)">删除</span>
            </td>
          </tr>
          <tr v-if="!locations.length">
            <td colspan="5" style="text-align: center; color: #9ca3af">暂无库位</td>
          </tr>
        </tbody>
      </table>
      <template #footer>
        <button class="btn" @click="locationVisible = false">关闭</button>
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
  { prop: 'code', label: '仓库编码', width: '120px' },
  { prop: 'name', label: '仓库名称', width: '160px' },
  { prop: 'address', label: '地址' },
  { prop: 'manager', label: '负责人', width: '100px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'remark', label: '备注' },
  { prop: 'actions', label: '操作', width: '170px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })

const warehouseVisible = ref(false)
const emptyWarehouse = () => ({ id: null, code: '', name: '', address: '', manager: '', status: 'ENABLED', remark: '' })
const warehouseForm = ref(emptyWarehouse())

const locationVisible = ref(false)
const currentWarehouse = ref(null)
const locations = ref([])
const emptyLocation = () => ({ id: null, code: '', name: '', status: 'ENABLED', remark: '' })
const locationForm = ref(emptyLocation())

onMounted(load)

async function load() {
  const data = await request.get('/warehouse/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

function openWarehouseForm(row) {
  warehouseForm.value = row
    ? { ...row }
    : emptyWarehouse()
  warehouseVisible.value = true
}

async function saveWarehouse() {
  const form = warehouseForm.value
  if (!form.code || !form.name) return message.warning('请填写仓库编码和名称')
  if (form.id) await request.put(`/warehouse/${form.id}`, form)
  else await request.post('/warehouse', form)
  message.success('保存成功')
  warehouseVisible.value = false
  load()
}

async function removeWarehouse(row) {
  if (!confirm(`确定删除仓库 ${row.name} 吗？`)) return
  await request.delete(`/warehouse/${row.id}`)
  message.success('删除成功')
  load()
}

async function openLocations(row) {
  currentWarehouse.value = row
  resetLocationForm()
  await loadLocations()
  locationVisible.value = true
}

async function loadLocations() {
  const data = await request.get(`/warehouse/${currentWarehouse.value.id}/locations`, {
    page: 1,
    pageSize: 200,
  })
  locations.value = data.list || []
}

function resetLocationForm() {
  locationForm.value = emptyLocation()
}

function editLocation(it) {
  locationForm.value = { ...it }
}

async function saveLocation() {
  const form = locationForm.value
  if (!form.code) return message.warning('请填写库位编码')
  const wid = currentWarehouse.value.id
  if (form.id) await request.put(`/warehouse/${wid}/locations/${form.id}`, form)
  else await request.post(`/warehouse/${wid}/locations`, form)
  message.success('保存成功')
  resetLocationForm()
  await loadLocations()
}

async function removeLocation(it) {
  if (!confirm(`确定删除库位 ${it.code} 吗？`)) return
  await request.delete(`/warehouse/${currentWarehouse.value.id}/locations/${it.id}`)
  message.success('删除成功')
  await loadLocations()
}
</script>
