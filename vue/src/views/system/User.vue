<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>关键词</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="账号/姓名/手机号" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 110px">
            <option value="">全部</option>
            <option value="1">启用</option>
            <option value="0">停用</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新增用户</button>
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
        <template #isAdmin="{ row }">
          <span v-if="row.isAdmin === 1" class="tag tag-purple">超管</span>
        </template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openEdit(row)">编辑</span>
          <span class="link-btn warn" @click="resetPassword(row)">重置密码</span>
          <span class="link-btn danger" @click="remove(row)">删除</span>
        </template>
      </SrmTable>
    </div>

    <SrmModal v-model="formVisible" :title="form.id ? '编辑用户' : '新增用户'" width="640px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>登录账号</label>
          <input v-model="form.username" class="form-input" :disabled="!!form.id" />
        </div>
        <div>
          <label class="form-label">姓名</label>
          <input v-model="form.nickname" class="form-input" />
        </div>
        <div>
          <label class="form-label">{{ form.id ? '重置密码（留空不改）' : '密码（默认 123456）' }}</label>
          <input v-model="form.password" type="password" class="form-input" />
        </div>
        <div>
          <label class="form-label">手机号</label>
          <input v-model="form.phone" class="form-input" />
        </div>
        <div>
          <label class="form-label">邮箱</label>
          <input v-model="form.email" class="form-input" />
        </div>
        <div>
          <label class="form-label">状态</label>
          <select v-model.number="form.status" class="form-input">
            <option :value="1">启用</option>
            <option :value="0">停用</option>
          </select>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">角色</label>
          <label
            v-for="r in roles"
            :key="r.id"
            style="display: inline-flex; align-items: center; gap: 6px; margin-right: 18px; font-size: 13px"
          >
            <input v-model="form.roleIds" type="checkbox" :value="r.id" />
            {{ r.name }}
          </label>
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
  { prop: 'username', label: '登录账号', width: '120px' },
  { prop: 'nickname', label: '姓名', width: '110px' },
  { prop: 'phone', label: '手机号', width: '130px' },
  { prop: 'email', label: '邮箱', width: '190px' },
  { prop: 'isAdmin', label: '角色标记', width: '90px' },
  { prop: 'status', label: '状态', width: '80px' },
  { prop: 'createTime', label: '创建时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '170px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const roles = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })
const formVisible = ref(false)
const form = ref({})

onMounted(async () => {
  roles.value = (await request.get('/system/role/list')) || []
  load()
})

async function load() {
  const data = await request.get('/system/user/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

function openCreate() {
  form.value = { status: 1, roleIds: [] }
  formVisible.value = true
}

async function openEdit(row) {
  const roleIds = await request.get(`/system/user/${row.id}/roles`)
  form.value = { ...row, roleIds: roleIds || [] }
  formVisible.value = true
}

async function save() {
  if (!form.value.username) {
    message.warning('请填写登录账号')
    return
  }
  if (form.value.id) {
    await request.put(`/system/user/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/system/user', form.value)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm(`确定删除用户「${row.nickname}」吗？`)) return
  await request.delete(`/system/user/${row.id}`)
  message.success('删除成功')
  load()
}

async function resetPassword(row) {
  const pwd = prompt('请输入新密码（留空则为 123456）', '')
  if (pwd === null) return
  await request.put(`/system/user/${row.id}/reset-password`, { password: pwd })
  message.success('密码已重置')
}
</script>
