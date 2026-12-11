<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>申请单号</label>
          <input v-model="query.keyword" class="form-input" style="width: 190px" placeholder="输入单号或标题" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 140px">
            <option value="">全部状态</option>
            <option v-for="o in dict.options('requestStatus')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新增申请</button>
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
        <template #requestNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.requestNo }}</span>
        </template>
        <template #status="{ row }">
          <StatusTag group="requestStatus" :code="row.status" />
        </template>
        <template #estimatedTotal="{ row }">¥ {{ Number(row.estimatedTotal || 0).toFixed(2) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span class="link-btn" @click="openPrint(row)">打印</span>
          <span v-if="canEdit(row)" class="link-btn" @click="openEdit(row)">编辑</span>
          <span v-if="canSubmit(row)" class="link-btn" @click="submit(row)">提交</span>
          <span v-if="row.status === 'APPROVING'" class="link-btn warn" @click="openApprove(row)">审批</span>
          <span v-if="row.status === 'APPROVED'" class="link-btn" @click="openConvert(row)">转询价</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <!-- 新增 / 编辑 -->
    <SrmModal v-model="formVisible" :title="form.id ? '编辑采购申请' : '新增采购申请'" width="980px">
      <div style="margin-bottom: 18px">
        <label class="form-label"><span class="required">*</span>申请部门</label>
        <input v-model="form.deptName" class="form-input" style="width: 260px" placeholder="如：生产部" />
      </div>

      <div style="margin-bottom: 8px; font-weight: 500">
        申请明细 <span style="color: #6b7280; font-weight: 400">共 {{ items.length }} 项</span>
      </div>

      <table class="srm-table">
        <thead>
          <tr>
            <th style="width: 34px">#</th>
            <th>物料</th>
            <th style="width: 110px">数量</th>
            <th style="width: 130px">需求日期</th>
            <th style="width: 110px">预估单价</th>
            <th style="width: 110px">行金额</th>
            <th style="width: 90px">备注</th>
            <th style="width: 60px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(it, i) in items" :key="i">
            <td>{{ i + 1 }}</td>
            <td>
              <select v-model="it.materialId" class="form-input" @change="onMaterialChange(it)">
                <option value="">选择物料</option>
                <option v-for="m in materials" :key="m.id" :value="m.id">{{ m.name }}（{{ m.code }}）</option>
              </select>
            </td>
            <td><input v-model.number="it.quantity" type="number" class="form-input" @input="calcTotal" /></td>
            <td><input v-model="it.requireDate" type="date" class="form-input" /></td>
            <td><input v-model.number="it.estPrice" type="number" step="0.01" class="form-input" @input="calcTotal" /></td>
            <td style="color: #2563eb">¥ {{ lineAmount(it).toFixed(2) }}</td>
            <td><input v-model="it.remark" class="form-input" /></td>
            <td><span class="link-btn danger" @click="removeItem(i)">删除</span></td>
          </tr>
        </tbody>
      </table>

      <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 14px">
        <button class="btn btn-sm" @click="addItem">＋ 添加明细</button>
        <div style="font-size: 13px; color: #6b7280">
          共 {{ items.length }} 项明细，金额由系统按数量 × 预估单价计算 ·
          预估总额 <strong style="color: #2563eb; font-size: 15px">¥ {{ formTotal.toFixed(2) }}</strong>
        </div>
      </div>

      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="save">保存</button>
      </template>
    </SrmModal>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="采购申请详情" width="880px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 18px">
          <div><span style="color: #6b7280">申请单号：</span><strong>{{ detail.requestNo }}</strong></div>
          <div><span style="color: #6b7280">状态：</span><StatusTag group="requestStatus" :code="detail.status" /></div>
          <div><span style="color: #6b7280">申请部门：</span>{{ detail.deptName || '-' }}</div>
          <div><span style="color: #6b7280">申请人：</span>{{ detail.applicantName || '-' }}</div>
          <div><span style="color: #6b7280">预估总额：</span><strong>¥ {{ Number(detail.estimatedTotal || 0).toFixed(2) }}</strong></div>
          <div><span style="color: #6b7280">创建时间：</span>{{ formatTime(detail.createTime) }}</div>
        </div>

        <table class="srm-table">
          <thead>
            <tr><th>物料</th><th>数量</th><th>需求日期</th><th>预估单价</th><th>行金额</th><th>备注</th></tr>
          </thead>
          <tbody>
            <tr v-for="it in detail.items || []" :key="it.id">
              <td>
                <div>{{ it.materialName }}</div>
                <div style="font-size: 12px; color: #9ca3af">{{ it.materialCode }} {{ it.spec }}</div>
              </td>
              <td>{{ it.quantity }} {{ it.unit }}</td>
              <td>{{ formatDate(it.requireDate) }}</td>
              <td>¥ {{ Number(it.estPrice || 0).toFixed(2) }}</td>
              <td>¥ {{ Number(it.lineAmount || 0).toFixed(2) }}</td>
              <td>{{ it.remark || '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
        <button class="btn btn-primary" @click="openPrint(detail)">打印</button>
      </template>
    </SrmModal>

    <!-- 审批 -->
    <SrmModal v-model="approveVisible" title="采购申请审批" width="480px">
      <label class="form-label">审批意见</label>
      <textarea v-model="approveRemark" class="form-input" rows="3" placeholder="请输入审批意见"></textarea>

      <template #footer>
        <button class="btn" @click="approveVisible = false">取消</button>
        <button class="btn" style="color: #dc2626" @click="doReject">驳回</button>
        <button class="btn btn-primary" @click="doApprove">通过</button>
      </template>
    </SrmModal>

    <!-- 转询价 -->
    <SrmModal v-model="convertVisible" title="申请转询价" width="620px">
      <div style="margin-bottom: 14px">
        <label class="form-label">邀请供应商<span style="color: #dc2626"> *</span>（至少 2 家）</label>
        <div
          style="border: 1px solid #e5e7eb; border-radius: 6px; max-height: 220px; overflow-y: auto"
        >
          <label
            v-for="s in qualifiedSuppliers"
            :key="s.id"
            style="display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid #f3f4f6; cursor: pointer"
          >
            <input v-model="inviteIds" type="checkbox" :value="s.id" />
            <span>{{ s.name }}</span>
            <span class="tag tag-gray">{{ dict.text('supplierLevel', s.level) }}</span>
          </label>
          <div v-if="!qualifiedSuppliers.length" style="padding: 16px; color: #9ca3af; font-size: 13px">
            暂无合格供应商
          </div>
        </div>
        <div style="font-size: 12px; color: #6b7280; margin-top: 6px">
          已选 {{ inviteIds.length }} 家{{ inviteIds.length < 2 ? '，不足 2 家必须填写下方原因' : '' }}
        </div>
      </div>

      <div style="margin-bottom: 14px">
        <label class="form-label">报价截止时间</label>
        <input v-model="deadline" type="datetime-local" class="form-input" />
      </div>

      <div>
        <label class="form-label">邀请不足 2 家的原因说明</label>
        <textarea v-model="inviteReason" class="form-input" rows="3" placeholder="邀请不足 2 家时必填"></textarea>
      </div>

      <template #footer>
        <button class="btn" @click="convertVisible = false">取消</button>
        <button class="btn btn-primary" @click="doConvert">确认转询价</button>
      </template>
    </SrmModal>

    <!-- 打印预览 -->
    <SrmModal v-model="printVisible" title="打印预览" width="820px">
      <div class="print-preview" v-if="printData">
        <h1 style="text-align: center; font-size: 22px; margin-bottom: 18px">采购申请单</h1>
        <div style="display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px">
          <span>单据编号：{{ printData.requestNo }}</span>
          <span>状态：{{ dict.text('requestStatus', printData.status) }}</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px">
          <span>申请部门：{{ printData.deptName }}</span>
          <span>采购员：{{ printData.applicantName }}</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 14px">
          <span>申请日期：{{ formatTime(printData.createTime) }}</span>
          <span>打印时间：{{ formatTime(new Date()) }}</span>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 13px">
          <thead>
            <tr>
              <th style="border: 1px solid #333; padding: 6px">序号</th>
              <th style="border: 1px solid #333; padding: 6px">物料编码</th>
              <th style="border: 1px solid #333; padding: 6px">物料名称</th>
              <th style="border: 1px solid #333; padding: 6px">规格</th>
              <th style="border: 1px solid #333; padding: 6px">单位</th>
              <th style="border: 1px solid #333; padding: 6px">数量</th>
              <th style="border: 1px solid #333; padding: 6px">需求日期</th>
              <th style="border: 1px solid #333; padding: 6px">含税单价</th>
              <th style="border: 1px solid #333; padding: 6px">行金额</th>
              <th style="border: 1px solid #333; padding: 6px">备注</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(it, i) in printData.items || []" :key="i">
              <td style="border: 1px solid #333; padding: 6px; text-align: center">{{ i + 1 }}</td>
              <td style="border: 1px solid #333; padding: 6px">{{ it.materialCode }}</td>
              <td style="border: 1px solid #333; padding: 6px">{{ it.materialName }}</td>
              <td style="border: 1px solid #333; padding: 6px">{{ it.spec }}</td>
              <td style="border: 1px solid #333; padding: 6px">{{ it.unit }}</td>
              <td style="border: 1px solid #333; padding: 6px; text-align: right">{{ it.quantity }}</td>
              <td style="border: 1px solid #333; padding: 6px">{{ formatDate(it.requireDate) }}</td>
              <td style="border: 1px solid #333; padding: 6px; text-align: right">{{ Number(it.estPrice).toFixed(2) }}</td>
              <td style="border: 1px solid #333; padding: 6px; text-align: right">{{ Number(it.lineAmount).toFixed(2) }}</td>
              <td style="border: 1px solid #333; padding: 6px">{{ it.remark || '-' }}</td>
            </tr>
            <tr>
              <td colspan="8" style="border: 1px solid #333; padding: 6px; text-align: right">合计</td>
              <td style="border: 1px solid #333; padding: 6px; text-align: right; font-weight: bold">
                {{ Number(printData.estimatedTotal || 0).toFixed(2) }}
              </td>
              <td style="border: 1px solid #333; padding: 6px"></td>
            </tr>
          </tbody>
        </table>

        <div style="margin-top: 14px; font-size: 13px">
          <div>备注：{{ printData.remark || '-' }}</div>
        </div>

        <div style="display: flex; justify-content: space-between; margin-top: 40px; font-size: 13px">
          <span>申请人（采购员）：________________</span>
          <span>审批人：________________</span>
          <span>日期：________________</span>
        </div>
      </div>

      <template #footer>
        <button class="btn" @click="printVisible = false">关闭</button>
        <button class="btn btn-primary" @click="doPrint">打印</button>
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
import StatusTag from '@/components/StatusTag.vue'
import { useDictStore } from '@/stores/dict'
import { useUserStore } from '@/stores/user'

const dict = useDictStore()
const user = useUserStore()

const columns = [
  { prop: 'requestNo', label: '申请单号', width: '160px' },
  { prop: 'title', label: '申请标题' },
  { prop: 'deptName', label: '申请部门', width: '100px' },
  { prop: 'applicantName', label: '申请人', width: '100px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'estimatedTotal', label: '预估总额', width: '120px' },
  { prop: 'createTime', label: '创建时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '260px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const materials = ref([])
const qualifiedSuppliers = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })

const formVisible = ref(false)
const detailVisible = ref(false)
const approveVisible = ref(false)
const convertVisible = ref(false)
const printVisible = ref(false)

const form = ref({ deptName: '' })
const items = ref([])
const detail = ref(null)
const approveRemark = ref('')
const inviteIds = ref([])
const inviteReason = ref('')
const deadline = ref('')
const printData = ref(null)
let approveTarget = null
let convertTarget = null

const formTotal = computed(() => items.value.reduce((s, it) => s + lineAmount(it), 0))

onMounted(async () => {
  dict.load()
  materials.value = (await request.get('/srm/material/list')) || []
  qualifiedSuppliers.value = (await request.get('/srm/supplier/list')) || []
  load()
})

async function load() {
  const data = await request.get('/sourcing/request/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

function lineAmount(it) {
  return (Number(it.quantity) || 0) * (Number(it.estPrice) || 0)
}

function calcTotal() {
  // computed 会自动重算，这里只需触发更新
}

function openCreate() {
  form.value = { deptName: '' }
  items.value = [{ materialId: '', quantity: 0, requireDate: '', estPrice: 0, remark: '' }]
  formVisible.value = true
}

async function openEdit(row) {
  const d = await request.get(`/sourcing/request/${row.id}`)
  form.value = { ...d }
  items.value = (d.items || []).map((it) => ({ ...it }))
  formVisible.value = true
}

function onMaterialChange(it) {
  const m = materials.value.find((x) => x.id === Number(it.materialId))
  if (m && !it.estPrice) {
    it.estPrice = 0
  }
}

function addItem() {
  items.value.push({ materialId: '', quantity: 0, requireDate: '', estPrice: 0, remark: '' })
}

function removeItem(i) {
  items.value.splice(i, 1)
}

async function save() {
  if (!items.value.length) {
    message.warning('申请明细不能为空')
    return
  }
  const payload = { ...form.value, items: items.value }
  if (form.value.id) {
    await request.put(`/sourcing/request/${form.value.id}`, payload)
    message.success('已保存')
  } else {
    await request.post('/sourcing/request', payload)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/sourcing/request/${row.id}`)
  detailVisible.value = true
}

function canEdit(row) {
  return ['DRAFT', 'REJECTED'].includes(row.status)
}

function canSubmit(row) {
  return ['DRAFT', 'REJECTED'].includes(row.status)
}

async function submit(row) {
  await request.post(`/sourcing/request/${row.id}/submit`)
  message.success('已提交审批')
  load()
}

function openApprove(row) {
  approveTarget = row
  approveRemark.value = ''
  approveVisible.value = true
}

async function doApprove() {
  await request.post(`/sourcing/request/${approveTarget.id}/approve`, { remark: approveRemark.value })
  message.success('审批通过')
  approveVisible.value = false
  load()
}

async function doReject() {
  await request.post(`/sourcing/request/${approveTarget.id}/reject`, { remark: approveRemark.value })
  message.success('已驳回')
  approveVisible.value = false
  load()
}

function openConvert(row) {
  convertTarget = row
  inviteIds.value = []
  inviteReason.value = ''
  deadline.value = ''
  convertVisible.value = true
}

async function doConvert() {
  if (inviteIds.value.length < 2 && !inviteReason.value.trim()) {
    message.warning('邀请不足 2 家时必须填写原因说明')
    return
  }
  const body = {
    inviteSupplierIds: inviteIds.value,
    inviteReason: inviteReason.value,
  }
  if (deadline.value) {
    body.deadline = deadline.value.replace('T', ' ') + ':00'
  }
  const res = await request.post(`/sourcing/request/${convertTarget.id}/convert`, body)
  message.success(`已生成询价单 ${res.inquiryNo}`)
  convertVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm(`确定删除申请单 ${row.requestNo} 吗？`)) return
  await request.delete(`/sourcing/request/${row.id}`)
  message.success('删除成功')
  load()
}

async function openPrint(row) {
  printData.value = await request.get(`/sourcing/request/${row.id}`)
  printVisible.value = true
}

function doPrint() {
  window.print()
}

function formatDate(v) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}
</script>
