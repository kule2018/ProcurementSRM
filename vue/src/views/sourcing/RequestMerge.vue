<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>汇总单</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="汇总单号/标题" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部状态</option>
            <option v-for="o in statusOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新建需求汇总</button>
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
        <template #mergeNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.mergeNo }}</span>
        </template>
        <template #status="{ row }">
          <span class="tag" :class="statusClass(row.status)">{{ statusText(row.status) }}</span>
        </template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">明细</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn" @click="openEdit(row)">编辑</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn" @click="openMerge(row)">合并转询价</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn warn" @click="cancel(row)">取消</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <!-- 新建 / 编辑 -->
    <SrmModal v-model="formVisible" :title="form.id ? '编辑需求汇总单' : '新建需求汇总单'" width="560px">
      <div style="display: grid; gap: 14px">
        <div>
          <label class="form-label"><span class="required">*</span>汇总标题</label>
          <input v-model="form.title" class="form-input" placeholder="如：Q1 生产物料集中请购" />
        </div>
        <div>
          <label class="form-label">备注</label>
          <textarea v-model="form.remark" class="form-input" rows="3"></textarea>
        </div>
        <div v-if="!form.id" class="hint">
          保存后可在明细中选择「已通过且未转询价」的采购申请，执行合并转询价。
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="save">保存</button>
      </template>
    </SrmModal>

    <!-- 详情：合并明细 -->
    <SrmModal v-model="detailVisible" title="需求汇总明细" width="900px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 16px">
          <div><span class="muted">汇总单号：</span><strong>{{ detail.mergeNo }}</strong></div>
          <div><span class="muted">状态：</span><span class="tag" :class="statusClass(detail.status)">{{ statusText(detail.status) }}</span></div>
          <div><span class="muted">标题：</span>{{ detail.title }}</div>
          <div><span class="muted">备注：</span>{{ detail.remark || '-' }}</div>
          <div><span class="muted">创建时间：</span>{{ fmtTime(detail.createTime) }}</div>
          <div><span class="muted">明细行数：</span>{{ (detail.items || []).length }}</div>
        </div>
        <table class="srm-table">
          <thead>
            <tr><th>来源申请</th><th>物料编码</th><th>物料名称</th><th>数量</th><th>单位</th><th>需求日期</th><th>预估单价</th><th>预估金额</th></tr>
          </thead>
          <tbody>
            <tr v-for="it in detail.items || []" :key="it.id">
              <td>{{ it.requestNo }}</td>
              <td>{{ it.materialCode || '-' }}</td>
              <td>{{ it.materialName || '-' }}</td>
              <td>{{ it.quantity }}</td>
              <td>{{ it.unit || '-' }}</td>
              <td>{{ fmtDate(it.needDate) }}</td>
              <td>¥ {{ Number(it.estimatedPrice || 0).toFixed(2) }}</td>
              <td>¥ {{ lineAmount(it).toFixed(2) }}</td>
            </tr>
            <tr v-if="!(detail.items || []).length"><td colspan="8" style="text-align: center; color: #9ca3af">暂无合并明细</td></tr>
          </tbody>
        </table>
      </div>
      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
        <button v-if="detail?.status === 'DRAFT'" class="btn btn-primary" @click="openMerge(detail)">合并转询价</button>
      </template>
    </SrmModal>

    <!-- 合并转询价 -->
    <SrmModal v-model="mergeVisible" title="合并采购申请并转询价" width="820px">
      <div class="hint" style="margin-bottom: 10px">
        仅展示已通过、尚未转询价的采购申请；勾选后系统将汇总其明细生成一张询价单。
      </div>
      <div style="border: 1px solid #e5e7eb; border-radius: 6px; max-height: 340px; overflow-y: auto">
        <label
          v-for="r in candidates"
          :key="r.id"
          style="display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-bottom: 1px solid #f3f4f6; cursor: pointer"
        >
          <input v-model="selectedRequestIds" type="checkbox" :value="r.id" />
          <span style="font-weight: 500">{{ r.requestNo }}</span>
          <span>{{ r.title }}</span>
          <span class="muted">{{ r.deptName || '-' }}</span>
          <span style="flex: 1"></span>
          <span class="tag tag-green">已通过</span>
        </label>
        <div v-if="!candidates.length" style="padding: 18px; color: #9ca3af; text-align: center">
          暂无可合并的采购申请
        </div>
      </div>
      <div style="margin-top: 10px; color: #6b7280; font-size: 13px">
        已选择 {{ selectedRequestIds.length }} 张申请
      </div>
      <template #footer>
        <button class="btn" @click="mergeVisible = false">取消</button>
        <button class="btn btn-primary" @click="doMerge">确认合并</button>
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

const statusOptions = [
  { value: 'DRAFT', label: '草稿' },
  { value: 'MERGED', label: '已合并' },
  { value: 'CANCELLED', label: '已取消' },
]
const columns = [
  { prop: 'mergeNo', label: '汇总单号', width: '160px' },
  { prop: 'title', label: '汇总标题' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'createTime', label: '创建时间', width: '160px' },
  { prop: 'actions', label: '操作', width: '280px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })
const form = ref({})
const formVisible = ref(false)
const detail = ref(null)
const detailVisible = ref(false)
const mergeVisible = ref(false)
const candidates = ref([])
const selectedRequestIds = ref([])
let mergeTarget = null

onMounted(load)

async function load() {
  const data = await request.get('/request-merge/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

function statusText(s) {
  return statusOptions.find((o) => o.value === s)?.label || s
}
function statusClass(s) {
  return ({ DRAFT: 'tag-gray', MERGED: 'tag-green', CANCELLED: 'tag-red' })[s] || 'tag-gray'
}
function fmtDate(v) {
  return v ? String(v).slice(0, 10) : '-'
}
function fmtTime(v) {
  return v ? String(v).replace('T', ' ').slice(0, 19) : '-'
}
function lineAmount(it) {
  return (Number(it.quantity) || 0) * (Number(it.estimatedPrice) || 0)
}

function openCreate() {
  form.value = {}
  formVisible.value = true
}
async function openEdit(row) {
  form.value = { ...(await request.get(`/request-merge/${row.id}`)) }
  formVisible.value = true
}
async function save() {
  if (!form.value.title) {
    message.warning('请填写汇总标题')
    return
  }
  if (form.value.id) {
    await request.put(`/request-merge/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/request-merge', form.value)
    message.success('新建成功')
  }
  formVisible.value = false
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/request-merge/${row.id}`)
  detailVisible.value = true
}

async function openMerge(row) {
  mergeTarget = row
  const data = await request.get('/sourcing/request/page', {
    page: 1,
    pageSize: 200,
    status: 'APPROVED',
  })
  candidates.value = (data.list || []).filter((r) => !r.inquiryId)
  const d = await request.get(`/request-merge/${row.id}`)
  const picked = (d.items || []).map((it) => it.requestId)
  selectedRequestIds.value = picked.length ? picked : []
  detailVisible.value = false
  mergeVisible.value = true
}

async function doMerge() {
  if (!selectedRequestIds.value.length) {
    message.warning('请至少选择一张采购申请')
    return
  }
  const res = await request.post(`/request-merge/${mergeTarget.id}/merge`, {
    requestIds: selectedRequestIds.value,
  })
  message.success(`合并成功，已生成询价单 ${res.inquiryNo || ''}`)
  mergeVisible.value = false
  load()
}

async function cancel(row) {
  if (!confirm(`确定取消汇总单 ${row.mergeNo} 吗？`)) return
  await request.post(`/request-merge/${row.id}/cancel`)
  message.success('已取消')
  load()
}
async function remove(row) {
  if (!confirm(`确定删除汇总单 ${row.mergeNo} 吗？`)) return
  await request.delete(`/request-merge/${row.id}`)
  message.success('删除成功')
  load()
}
</script>
