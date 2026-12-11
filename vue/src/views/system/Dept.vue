<template>
  <div>
    <div class="srm-card">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
        <strong>部门结构</strong>
        <button class="btn btn-primary btn-sm" @click="openCreate()">＋ 新增部门</button>
      </div>

      <table class="srm-table">
        <thead>
          <tr><th>部门名称</th><th style="width: 140px">编码</th><th style="width: 80px">排序</th><th style="width: 150px">操作</th></tr>
        </thead>
        <tbody>
          <template v-for="d in deptTree" :key="d.id">
            <tr>
              <td><strong>{{ d.name }}</strong></td>
              <td>{{ d.code || '-' }}</td>
              <td>{{ d.sort }}</td>
              <td class="col-actions">
                <span class="link-btn" @click="openCreate(d)">新增下级</span>
                <span class="link-btn" @click="openEdit(d)">编辑</span>
                <span class="link-btn danger" @click="remove(d)">删除</span>
              </td>
            </tr>
            <tr v-for="c in d.children || []" :key="c.id">
              <td style="padding-left: 30px">└ {{ c.name }}</td>
              <td>{{ c.code || '-' }}</td>
              <td>{{ c.sort }}</td>
              <td class="col-actions">
                <span class="link-btn" @click="openEdit(c)">编辑</span>
                <span class="link-btn danger" @click="remove(c)">删除</span>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <SrmModal v-model="formVisible" :title="form.id ? '编辑部门' : '新增部门'" width="480px">
      <div style="margin-bottom: 14px">
        <label class="form-label"><span class="required">*</span>部门名称</label>
        <input v-model="form.name" class="form-input" />
      </div>
      <div style="margin-bottom: 14px">
        <label class="form-label">父级</label>
        <select v-model.number="form.parentId" class="form-input">
          <option :value="0">顶级部门</option>
          <option v-for="d in deptTree" :key="d.id" :value="d.id">{{ d.name }}</option>
        </select>
      </div>
      <div style="margin-bottom: 14px">
        <label class="form-label">编码</label>
        <input v-model="form.code" class="form-input" />
      </div>
      <div>
        <label class="form-label">排序</label>
        <input v-model.number="form.sort" type="number" class="form-input" />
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

const deptTree = ref([])
const formVisible = ref(false)
const form = ref({})

onMounted(load)

async function load() {
  deptTree.value = (await request.get('/system/dept/tree')) || []
}

function openCreate(parent) {
  form.value = { parentId: parent ? parent.id : 0, sort: 0, status: 1 }
  formVisible.value = true
}

function openEdit(row) {
  form.value = { ...row }
  formVisible.value = true
}

async function save() {
  if (!form.value.name) {
    message.warning('请填写部门名称')
    return
  }
  if (form.value.id) {
    await request.put(`/system/dept/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/system/dept', form.value)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm(`确定删除部门「${row.name}」吗？`)) return
  await request.delete(`/system/dept/${row.id}`)
  message.success('删除成功')
  load()
}
</script>
