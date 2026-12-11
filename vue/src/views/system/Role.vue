<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>关键词</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="角色名称/标识" @keyup.enter="load" />
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新增角色</button>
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
        <template #status="{ row }">
          <span class="tag" :class="row.status === 1 ? 'tag-green' : 'tag-red'">
            {{ row.status === 1 ? '启用' : '停用' }}
          </span>
        </template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openEdit(row)">编辑</span>
          <span class="link-btn" @click="openPerm(row)">分配菜单</span>
          <span class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <SrmModal v-model="formVisible" :title="form.id ? '编辑角色' : '新增角色'" width="520px">
      <div style="margin-bottom: 14px">
        <label class="form-label"><span class="required">*</span>角色名称</label>
        <input v-model="form.name" class="form-input" />
      </div>
      <div style="margin-bottom: 14px">
        <label class="form-label"><span class="required">*</span>角色标识</label>
        <input v-model="form.code" class="form-input" placeholder="如 buyer" />
      </div>
      <div style="margin-bottom: 14px">
        <label class="form-label">排序</label>
        <input v-model.number="form.sort" type="number" class="form-input" />
      </div>
      <div style="margin-bottom: 14px">
        <label class="form-label">状态</label>
        <select v-model.number="form.status" class="form-input">
          <option :value="1">启用</option>
          <option :value="0">停用</option>
        </select>
      </div>
      <div>
        <label class="form-label">备注</label>
        <textarea v-model="form.remark" class="form-input" rows="2"></textarea>
      </div>

      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="save">保存</button>
      </template>
    </SrmModal>

    <!-- 分配菜单 -->
    <SrmModal v-model="permVisible" :title="`分配菜单 · ${current?.name || ''}`" width="620px">
      <div style="border: 1px solid #e5e7eb; border-radius: 6px; max-height: 420px; overflow-y: auto; padding: 10px">
        <div v-for="m in menuTree" :key="m.id" style="margin-bottom: 6px">
          <label style="display: flex; align-items: center; gap: 8px; font-weight: 500; font-size: 13px">
            <input v-model="menuIds" type="checkbox" :value="m.id" @change="toggleParent(m)" />
            {{ m.name }}
          </label>
          <div v-if="m.children?.length" style="padding-left: 22px; margin-top: 4px">
            <label
              v-for="c in m.children"
              :key="c.id"
              style="display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 3px 0"
            >
              <input v-model="menuIds" type="checkbox" :value="c.id" />
              {{ c.name }}
              <span style="font-size: 11px; color: #9ca3af">{{ c.permission }}</span>
            </label>
          </div>
        </div>
      </div>

      <template #footer>
        <button class="btn" @click="permVisible = false">取消</button>
        <button class="btn btn-primary" @click="savePerms">保存</button>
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
  { prop: 'name', label: '角色名称', width: '140px' },
  { prop: 'code', label: '角色标识', width: '140px' },
  { prop: 'sort', label: '排序', width: '80px' },
  { prop: 'status', label: '状态', width: '80px' },
  { prop: 'remark', label: '备注' },
  { prop: 'actions', label: '操作', width: '170px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const menuTree = ref([])
const menuIds = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '' })
const formVisible = ref(false)
const permVisible = ref(false)
const form = ref({})
const current = ref(null)

onMounted(async () => {
  menuTree.value = (await request.get('/system/menu/tree')) || []
  load()
})

async function load() {
  const data = await request.get('/system/role/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '' }
  load()
}

function openCreate() {
  form.value = { sort: 0, status: 1 }
  formVisible.value = true
}

function openEdit(row) {
  form.value = { ...row }
  formVisible.value = true
}

async function save() {
  if (!form.value.name || !form.value.code) {
    message.warning('请填写角色名称与标识')
    return
  }
  if (form.value.id) {
    await request.put(`/system/role/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/system/role', form.value)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm(`确定删除角色「${row.name}」吗？`)) return
  await request.delete(`/system/role/${row.id}`)
  message.success('删除成功')
  load()
}

async function openPerm(row) {
  current.value = row
  menuIds.value = (await request.get(`/system/role/${row.id}/menus`)) || []
  permVisible.value = true
}

function toggleParent(parent) {
  const ids = parent.children?.map((c) => c.id) || []
  if (menuIds.value.includes(parent.id)) {
    ids.forEach((id) => {
      if (!menuIds.value.includes(id)) menuIds.value.push(id)
    })
  } else {
    menuIds.value = menuIds.value.filter((id) => !ids.includes(id))
  }
}

async function savePerms() {
  await request.put(`/system/role/${current.value.id}`, {
    ...current.value,
    menuIds: menuIds.value,
  })
  message.success('菜单已分配')
  permVisible.value = false
}
</script>
