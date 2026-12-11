<template>
  <div>
    <!-- 筛选栏 -->
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>供应商</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="名称/编码/联系人" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>等级</label>
          <select v-model="query.level" class="form-input" style="width: 130px">
            <option value="">全部等级</option>
            <option v-for="o in dict.options('supplierLevel')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部状态</option>
            <option v-for="o in dict.options('supplierStatus')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="doExport">📥 导出</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="openCreate">＋ 新增供应商</button>
          <button class="btn" @click="handleImport">📥 导入</button>
          <button class="btn" @click="handleExport">📤 导出</button>
        </div>
      </div>
    </div>

    <!-- 列表 -->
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
        <template #code="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.code }}</span>
        </template>
        <template #level="{ row }">
          <StatusTag group="supplierLevel" :code="row.level" />
        </template>
        <template #status="{ row }">
          <StatusTag group="supplierStatus" :code="row.status" />
        </template>
        <template #tags="{ row }">
          <span
            v-for="t in splitTags(row.tags)"
            :key="t"
            class="tag tag-blue"
            style="margin-right: 4px"
          >{{ t }}</span>
          <span v-if="!row.tags">-</span>
        </template>
        <template #qualifyDate="{ row }">{{ formatDate(row.qualifyDate) }}</template>
        <template #expireDate="{ row }">{{ formatDate(row.expireDate) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span class="link-btn" @click="openEdit(row)">编辑</span>
          <span class="link-btn warn" @click="openStatus(row)">状态</span>
          <span class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <!-- 新增 / 编辑 -->
    <SrmModal v-model="formVisible" :title="form.id ? '编辑供应商' : '新增供应商'" width="820px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>供应商名称</label>
          <input v-model="form.name" class="form-input" placeholder="请输入供应商全称" />
        </div>
        <div>
          <label class="form-label">供应商编码</label>
          <input v-model="form.code" class="form-input" placeholder="留空自动生成" />
        </div>
        <div>
          <label class="form-label">简称</label>
          <input v-model="form.shortName" class="form-input" />
        </div>
        <div>
          <label class="form-label">等级</label>
          <select v-model="form.level" class="form-input">
            <option v-for="o in dict.options('supplierLevel')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">状态</label>
          <select v-model="form.status" class="form-input">
            <option v-for="o in dict.options('supplierStatus')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">联系人</label>
          <input v-model="form.contact" class="form-input" />
        </div>
        <div>
          <label class="form-label">联系电话</label>
          <input v-model="form.phone" class="form-input" />
        </div>
        <div>
          <label class="form-label">邮箱</label>
          <input v-model="form.email" class="form-input" />
        </div>
        <div>
          <label class="form-label">纳税人识别号</label>
          <input v-model="form.taxNo" class="form-input" />
        </div>
        <div>
          <label class="form-label">开户行</label>
          <input v-model="form.bankName" class="form-input" />
        </div>
        <div>
          <label class="form-label">银行账号</label>
          <input v-model="form.bankAccount" class="form-input" />
        </div>
        <div>
          <label class="form-label">负责采购员</label>
          <input v-model.number="form.buyerId" class="form-input" placeholder="用户 id" />
        </div>
        <div>
          <label class="form-label">准入日期</label>
          <input v-model="form.qualifyDate" type="date" class="form-input" />
        </div>
        <div>
          <label class="form-label">资质有效期至</label>
          <input v-model="form.expireDate" type="date" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">地址</label>
          <input v-model="form.address" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">标签</label>
          <input v-model="form.tags" class="form-input" placeholder="多个标签用逗号分隔，如：精密加工,战略合作" />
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

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="供应商详情" width="860px">
      <div v-if="detail" style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px 24px">
        <div><span style="color: #6b7280">编码：</span>{{ detail.code }}</div>
        <div><span style="color: #6b7280">名称：</span>{{ detail.name }}</div>
        <div><span style="color: #6b7280">等级：</span><StatusTag group="supplierLevel" :code="detail.level" /></div>
        <div><span style="color: #6b7280">状态：</span><StatusTag group="supplierStatus" :code="detail.status" /></div>
        <div><span style="color: #6b7280">联系人：</span>{{ detail.contact || '-' }}</div>
        <div><span style="color: #6b7280">电话：</span>{{ detail.phone || '-' }}</div>
        <div><span style="color: #6b7280">邮箱：</span>{{ detail.email || '-' }}</div>
        <div><span style="color: #6b7280">纳税人识别号：</span>{{ detail.taxNo || '-' }}</div>
        <div><span style="color: #6b7280">开户行：</span>{{ detail.bankName || '-' }}</div>
        <div><span style="color: #6b7280">银行账号：</span>{{ detail.bankAccount || '-' }}</div>
        <div><span style="color: #6b7280">负责采购员：</span>{{ detail.buyerId || '-' }}</div>
        <div><span style="color: #6b7280">准入日期：</span>{{ formatDate(detail.qualifyDate) }}</div>
        <div><span style="color: #6b7280">有效期至：</span>{{ formatDate(detail.expireDate) }}</div>
        <div style="grid-column: 1 / -1"><span style="color: #6b7280">地址：</span>{{ detail.address || '-' }}</div>
        <div style="grid-column: 1 / -1"><span style="color: #6b7280">备注：</span>{{ detail.remark || '-' }}</div>

        <div style="grid-column: 1 / -1; margin-top: 12px">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
            <strong>资质附件</strong>
            <button class="btn btn-sm btn-primary" @click="fileInput?.click()">＋ 上传资质</button>
          </div>
          <input ref="fileInput" type="file" style="display: none" @change="handleFileUpload" />
          <table class="srm-table">
            <thead>
              <tr><th>名称</th><th>文件</th><th>有效期至</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="q in detail.qualifications || []" :key="q.id">
                <td>{{ q.name }}</td>
                <td><a :href="q.filePath" target="_blank" style="color: #2563eb">{{ q.fileName }}</a></td>
                <td>{{ formatDate(q.validDate) }}</td>
                <td><span class="link-btn danger" @click="removeQualification(q)">删除</span></td>
              </tr>
              <tr v-if="!(detail.qualifications || []).length">
                <td colspan="4" style="text-align: center; color: #9ca3af">暂无资质附件</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 状态变更 -->
    <SrmModal v-model="statusVisible" title="变更供应商状态" width="460px">
      <label class="form-label">目标状态</label>
      <select v-model="targetStatus" class="form-input">
        <option v-for="o in dict.options('supplierStatus')" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <p style="font-size: 12px; color: #6b7280; margin-top: 10px">
        只有「合格」状态的供应商可以被邀请参与询价。
      </p>

      <template #footer>
        <button class="btn" @click="statusVisible = false">取消</button>
        <button class="btn btn-primary" @click="saveStatus">确定</button>
      </template>
    </SrmModal>

    <!-- 导入结果 -->
    <SrmModal v-model="importVisible" title="导入结果" width="760px">
      <div v-if="importResult" style="margin-bottom: 12px">
        共 {{ importResult.total }} 行，成功 <strong style="color: #059669">{{ importResult.successCount }}</strong> 行，
        失败 <strong style="color: #dc2626">{{ importResult.failCount }}</strong> 行
      </div>
      <table class="srm-table">
        <thead><tr><th>行号</th><th>结果</th><th>说明</th></tr></thead>
        <tbody>
          <tr v-for="r in importResult?.results || []" :key="r.row">
            <td>{{ r.row }}</td>
            <td><span class="tag" :class="r.success ? 'tag-green' : 'tag-red'">{{ r.success ? '成功' : '失败' }}</span></td>
            <td>{{ r.message }}</td>
          </tr>
        </tbody>
      </table>

      <template #footer>
        <button class="btn btn-primary" @click="importVisible = false">知道了</button>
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
import { useDictStore } from '@/stores/dict'

const dict = useDictStore()

const columns = [
  { prop: 'code', label: '供应商编码', width: '110px' },
  { prop: 'name', label: '供应商名称' },
  { prop: 'shortName', label: '简称', width: '100px' },
  { prop: 'level', label: '等级', width: '80px' },
  { prop: 'status', label: '状态', width: '80px' },
  { prop: 'contact', label: '联系人', width: '90px' },
  { prop: 'phone', label: '联系电话', width: '130px' },
  { prop: 'tags', label: '标签', width: '160px' },
  { prop: 'qualifyDate', label: '准入日期', width: '110px' },
  { prop: 'expireDate', label: '有效期至', width: '110px' },
  { prop: 'actions', label: '操作', width: '190px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '', level: '', status: '' })

const formVisible = ref(false)
const detailVisible = ref(false)
const statusVisible = ref(false)
const importVisible = ref(false)
const importResult = ref(null)
const form = ref({})
const detail = ref(null)
const targetStatus = ref('QUALIFIED')
const fileInput = ref(null)
let current = null

onMounted(async () => {
  dict.load()
  load()
})

async function load() {
  const data = await request.get('/srm/supplier/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', level: '', status: '' }
  load()
}

function openCreate() {
  form.value = { level: 'GENERAL', status: 'QUALIFIED' }
  formVisible.value = true
}

function openEdit(row) {
  form.value = { ...row }
  formVisible.value = true
}

async function openDetail(row) {
  current = row
  detail.value = await request.get(`/srm/supplier/${row.id}`)
  detailVisible.value = true
}

async function save() {
  if (!form.value.name) {
    message.warning('请填写供应商名称')
    return
  }
  if (form.value.id) {
    await request.put(`/srm/supplier/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/srm/supplier', form.value)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm(`确定删除供应商「${row.name}」吗？`)) return
  await request.delete(`/srm/supplier/${row.id}`)
  message.success('删除成功')
  load()
}

function openStatus(row) {
  current = row
  targetStatus.value = row.status
  statusVisible.value = true
}

async function saveStatus() {
  await request.put(`/srm/supplier/${current.value.id}/status`, { status: targetStatus.value })
  message.success('状态已更新')
  statusVisible.value = false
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
  await request.post(`/srm/supplier/${current.value.id}/qualification`, {
    name: file.name,
    fileName: uploaded.originalName,
    filePath: uploaded.path,
    fileSize: uploaded.size,
    fileType: uploaded.mimeType,
  })
  message.success('资质上传成功')
  detail.value = await request.get(`/srm/supplier/${current.value.id}`)
  e.target.value = ''
}

async function removeQualification(q) {
  if (!confirm('确定删除该资质附件吗？')) return
  await request.delete(`/srm/qualification/${q.id}`)
  detail.value = await request.get(`/srm/supplier/${current.value.id}`)
  message.success('已删除')
}

function handleImport() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.xlsx,.xls'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    const fd = new FormData()
    fd.append('file', file)
    try {
      importResult.value = await request.post('/srm/supplier/import', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      importVisible.value = true
      load()
    } catch {
      // 错误已提示
    }
  }
  input.click()
}

function handleExport() {
  request
    .get('/srm/supplier/export', {
      keyword: query.value.keyword,
      level: query.value.level,
      status: query.value.status,
      responseType: 'blob',
    })
    .then((blob) => {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `供应商档案_${Date.now()}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    })
    .catch(() => {
      // blob 响应不走统一拦截，手动下载失败时提示
      message.error('导出失败')
    })
}

function splitTags(tags) {
  if (!tags) return []
  return String(tags).split(/[,，]/).map((t) => t.trim()).filter(Boolean)
}

function formatDate(v) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}

/** 导出当前查询条件下的台账 */
async function doExport() {
  const { page, pageSize, ...rest } = query.value
  await exportExcel('/srm/supplier/export', rest, '供应商档案')
}

</script>
