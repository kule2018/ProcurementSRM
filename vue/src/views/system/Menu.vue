<template>
  <div>
    <div class="srm-card">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
        <strong>菜单结构</strong>
        <button class="btn btn-primary btn-sm" @click="openCreate()">＋ 新增菜单</button>
      </div>

      <table class="srm-table">
        <thead>
          <tr>
            <th>名称</th><th style="width: 140px">路由路径</th><th style="width: 150px">组件</th>
            <th style="width: 170px">权限标识</th><th style="width: 70px">类型</th>
            <th style="width: 60px">排序</th><th style="width: 150px">操作</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="m in menuTree" :key="m.id">
            <tr>
              <td><strong>{{ m.name }}</strong></td>
              <td>{{ m.path || '-' }}</td>
              <td>{{ m.component || '-' }}</td>
              <td>{{ m.permission || '-' }}</td>
              <td><span class="tag tag-blue">{{ m.type === 1 ? '目录' : '菜单' }}</span></td>
              <td>{{ m.sort }}</td>
              <td class="col-actions">
                <span class="link-btn" @click="openCreate(m)">新增子项</span>
                <span class="link-btn" @click="openEdit(m)">编辑</span>
                <span class="link-btn danger" @click="remove(m)">删除</span>
              </td>
            </tr>
            <tr v-for="c in m.children || []" :key="c.id">
              <td style="padding-left: 30px">└ {{ c.name }}</td>
              <td>{{ c.path || '-' }}</td>
              <td>{{ c.component || '-' }}</td>
              <td>{{ c.permission || '-' }}</td>
              <td><span class="tag tag-gray">菜单</span></td>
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

    <SrmModal v-model="formVisible" :title="form.id ? '编辑菜单' : '新增菜单'" width="620px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>菜单名称</label>
          <input v-model="form.name" class="form-input" />
        </div>
        <div>
          <label class="form-label">父级</label>
          <select v-model.number="form.parentId" class="form-input">
            <option :value="0">顶级菜单</option>
            <option v-for="m in menuTree" :key="m.id" :value="m.id">{{ m.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label">路由路径</label>
          <input v-model="form.path" class="form-input" placeholder="/sourcing/request" />
        </div>
        <div>
          <label class="form-label">组件路径</label>
          <input v-model="form.component" class="form-input" placeholder="sourcing/Request" />
        </div>
        <div>
          <label class="form-label">图标</label>
          <input v-model="form.icon" class="form-input" placeholder="mdi:cart" />
        </div>
        <div>
          <label class="form-label">权限标识</label>
          <input v-model="form.permission" class="form-input" placeholder="srm:inquiry:list" />
        </div>
        <div>
          <label class="form-label">类型</label>
          <select v-model.number="form.type" class="form-input">
            <option :value="1">目录</option>
            <option :value="2">菜单</option>
          </select>
        </div>
        <div>
          <label class="form-label">排序</label>
          <input v-model.number="form.sort" type="number" class="form-input" />
        </div>
        <div>
          <label class="form-label">是否显示</label>
          <select v-model.number="form.visible" class="form-input">
            <option :value="1">显示</option>
            <option :value="0">隐藏</option>
          </select>
        </div>
        <div>
          <label class="form-label">状态</label>
          <select v-model.number="form.status" class="form-input">
            <option :value="1">启用</option>
            <option :value="0">停用</option>
          </select>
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

const menuTree = ref([])
const formVisible = ref(false)
const form = ref({})

onMounted(load)

async function load() {
  menuTree.value = (await request.get('/system/menu/tree')) || []
}

function openCreate(parent) {
  form.value = {
    parentId: parent ? parent.id : 0,
    type: parent ? 2 : 1,
    sort: 0,
    visible: 1,
    status: 1,
  }
  formVisible.value = true
}

function openEdit(row) {
  form.value = { ...row }
  formVisible.value = true
}

async function save() {
  if (!form.value.name) {
    message.warning('请填写菜单名称')
    return
  }
  if (form.value.id) {
    await request.put(`/system/menu/${form.value.id}`, form.value)
    message.success('已保存')
  } else {
    await request.post('/system/menu', form.value)
    message.success('新增成功')
  }
  formVisible.value = false
  load()
}

async function remove(row) {
  if (!confirm(`确定删除菜单「${row.name}」吗？`)) return
  await request.delete(`/system/menu/${row.id}`)
  message.success('删除成功')
  load()
}
</script>
