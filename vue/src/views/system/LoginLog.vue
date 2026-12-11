<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>关键字</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="账号/IP" @keyup.enter="load" />
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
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
        <template #status="{ row }">
          <span :style="{ color: row.status === 1 ? '#059669' : '#dc2626', fontWeight: '600' }">
            {{ row.status === 1 ? '成功' : '失败' }}
          </span>
        </template>
        <template #loginTime="{ row }">{{ formatTime(row.loginTime) }}</template>
        <template #userAgent="{ row }">
          <span :title="row.userAgent" style="display: inline-block; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
            {{ row.userAgent }}
          </span>
        </template>
      </SrmTable>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import request from '@/utils/request'
import SrmTable from '@/components/SrmTable.vue'

const columns = [
  { prop: 'loginTime', label: '登录时间', width: '150px' },
  { prop: 'username', label: '账号', width: '110px' },
  { prop: 'ip', label: 'IP', width: '130px' },
  { prop: 'status', label: '结果', width: '70px' },
  { prop: 'message', label: '说明', width: '160px' },
  { prop: 'userAgent', label: '客户端' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 20, keyword: '' })

onMounted(load)

async function load() {
  const data = await request.get('/portal/login-log', { params: query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '' }
  load()
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}
</script>
