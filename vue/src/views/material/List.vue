<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>物料</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="名称/编码/规格" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>分类</label>
          <select v-model="query.categoryId" class="form-input" style="width: 160px">
            <option value="">全部分类</option>
            <option v-for="c in flatCategories" :key="c.id" :value="c.id">{{ c.prefix }}{{ c.name }}</option>
          </select>
        </div>
        <div class="filter-item">
          <label>关键件</label>
          <select v-model="query.isKey" class="form-input" style="width: 110px">
            <option value="">全部</option>
            <option :value="1">关键件</option>
            <option :value="0">非关键件</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="doExport">📥 导出</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="openCreate">＋ 新增物料</button>
          <button class="btn" @click="openCategory">分类管理</button>
          <button class="btn" @click="handleImport">📥 导入</button>
          <button class="btn" @click="handleExport">📤 导出</button>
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
        <template #code="{ row }">
          <span style="color: #2563eb">{{ row.code }}</span>
        </template>
        <template #category="{ row }">{{ row.category?.name || '-' }}</template>
        <template #materialType="{ row }">{{ dict.text('materialType', row.materialType) }}</template>
        <template #isKey="{ row }">
          <span class="tag" :class="row.isKey === 1 ? 'tag-orange' : 'tag-gray'">
            {{ row.isKey === 1 ? '关键件' : '普通件' }}
          </span>
        </template>
        <template #inspectRequired="{ row }">
          <span class="tag" :class="row.inspectRequired === 1 ? 'tag-blue' : 'tag-gray'">
            {{ row.inspectRequired === 1 ? '需检验' : '免检' }}
          </span>
        </template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openEdit(row)">编辑</span>
          <span class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <!-- 新增 / 编辑 -->
    <SrmModal v-model="formVisible" :title="form.id ? '编辑物料' : '新增物料'" width="780px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>物料名称</label>
          <input v-model="form.name" class="form-input" />
        </div>
        <div>
          <label class="form-label">物料编码</label>
          <input v-model="form.code" class="form-input" placeholder="留空自动生成" />
        </div>
        <div>
          <label class="form-label">分类</label>
          <select v-model="form.categoryId" class="form-input">
            <option value="">未分类</option>
            <option v-for="c in flatCategories" :key="c.id" :value="c.id">{{ c.prefix }}{{ c.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">规格型号</label>
          <input v-model="form.spec" class="form-input" />
        </div>
        <div>
          <label class="form-label">单位</label>
          <input v-model="form.unit" class="form-input" placeholder="个" />
        </div>
        <div>
          <label class="form-label">物料类型</label>
          <select v-model="form.materialType" class="form-input">
            <option v-for="o in dict.options('materialType')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">默认税率(%)</label>
          <input v-model.number="form.taxRate" type="number" step="0.01" class="form-input" />
        </div>
        <div>
          <label class="form-label">安全库存</label>
          <input v-model.number="form.safetyStock" type="number" step="0.0001" class="form-input" />
        </div>
        <div>
          <label class="form-label">关键件</label>
          <select v-model="form.isKey" class="form-input">
            <option :value="0">普通件</option>
            <option :value="1">关键件</option>
          </select>
        </div>
        <div>
          <label class="form-label">检验要求</label>
          <select v-model="form.inspectRequired" class="form-input">
            <option :value="0">免检</option>
            <option :value="1">需检验</option>
          </select>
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

    <!-- 分类管理 -->
    <SrmModal v-model="categoryVisible" title="物料分类管理" width="560px">
      <div style="display: flex; gap: 8px; margin-bottom: 14px">
        <input v-model="newCategory.name" class="form-input" placeholder="分类名称" />
        <select v-model="newCategory.parentId" class="form-input" style="width: 140px">
          <option :value="0">顶级分类</option>
          <option v-for="c in flatCategories" :key="c.id" :value="c.id">{{ c.prefix }}{{ c.name }}</option>
        </select>
        <button class="btn btn-primary" @click="addCategory">新增</button>
      </div>

      <table class="srm-table">
        <thead><tr><th>分类名称</th><th>编码</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="c in flatCategories" :key="c.id">
            <td>{{ c.prefix }}{{ c.name }}</td>
            <td>{{ c.code || '-' }}</td>
            <td><span class="link-btn danger" @click="removeCategory(c)">删除</span></td>
          </tr>
          <tr v-if="!flatCategories.length">
            <td colspan="3" style="text-align: center; color: #9ca3af">暂无分类</td>
          </tr>
        </tbody>
      </table>

      <template #footer>
        <button class="btn" @click="categoryVisible = false">关闭</button>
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
import { computed, onMounted, ref } from 'vue'
import request from '@/utils/request'
import { exportExcel } from '@/utils/export'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'
import { useDictStore } from '@/stores/dict'

const dict = useDictStore()

const columns = [
  { prop: 'code', label: '物料编码', width: '120px' },
  { prop: 'name', label: '物料名称', width: '170px' },
  { prop: 'category', label: '分类', width: '110px' },
  { prop: 'spec', label: '规格型号' },
  { prop: 'unit', label: '单位', width: '70px' },
  { prop: 'materialType', label: '类型', width: '90px' },
  { prop: 'isKey', label: '关键件', width: '80px' },
  { prop: 'taxRate', label: '税率(%)', width: '80px' },
  { prop: 'inspectRequired', label: '检验', width: '80px' },
  { prop: 'actions', label: '操作', width: '110px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const categories = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '', categoryId: '', isKey: '' })
const formVisible = ref(false)
const categoryVisible = ref(false)
const importVisible = ref(false)
const importResult = ref(null)
const form = ref({})
const newCategory = ref({ name: '', parentId: 0 })

const flatCategories = computed(() => {
  const out = []
  const walk = (list, prefix) => {
    list.forEach((c) => {
      out.push({ ...c, prefix })
      if (c.children?.length) walk(c.children, `${prefix}${c.name} / `)
    })
  }
  walk(categories.value, '')
  return out
})

onMounted(async () => {
  dict.load()
  await loadCategories()
  load()
})

async function loadCategories() {
  categories.value = (await request.get('/srm/material/category/tree')) || []
}

async function load() {
  const data = await request.get('/srm/material/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', categoryId: '', isKey: '' }
  load()
}

function openCreate() {
  form.value = { unit: '个', materialType: 'RAW', taxRate: 13, isKey: 0, inspectRequired: 0, safetyStock: 0 }
  formVisible.value = true
}

function openEdit(row) {
  form.value = { ...row }
  formVisible.value = true
}

async function save() {
  if (!form.value.name) {
    message.warning('请填写物料名称')
    return
  }
  if (form.value.id) {
    await request.put(`/srm/material/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/srm/material', form.value)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm(`确定删除物料「${row.name}」吗？`)) return
  await request.delete(`/srm/material/${row.id}`)
  message.success('删除成功')
  load()
}

function openCategory() {
  newCategory.value = { name: '', parentId: 0 }
  categoryVisible.value = true
}

async function addCategory() {
  if (!newCategory.value.name) {
    message.warning('请输入分类名称')
    return
  }
  await request.post('/srm/material/category', {
    name: newCategory.value.name,
    parentId: Number(newCategory.value.parentId) || 0,
  })
  message.success('新增成功')
  newCategory.value.name = ''
  await loadCategories()
}

async function removeCategory(c) {
  if (!confirm(`确定删除分类「${c.name}」吗？`)) return
  try {
    await request.delete(`/srm/material/category/${c.id}`)
    await loadCategories()
  } catch {
    // 有子分类时后端会拒绝
  }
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
      importResult.value = await request.post('/srm/material/import', fd, {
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
    .get('/srm/material/export', {
      keyword: query.value.keyword,
      categoryId: query.value.categoryId,
      responseType: 'blob',
    })
    .then((blob) => {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `物料档案_${Date.now()}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    })
    .catch(() => message.error('导出失败'))
}

/** 导出当前查询条件下的台账 */
async function doExport() {
  const { page, pageSize, ...rest } = query.value
  await exportExcel('/srm/material/export', rest, '物料档案')
}

</script>
