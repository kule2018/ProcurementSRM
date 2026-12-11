<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>关键字</label>
          <input v-model="query.keyword" class="form-input" style="width: 200px" placeholder="账号/动作/路径" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>模块</label>
          <select v-model="query.module" class="form-input" style="width: 150px" @change="load">
            <option value="">全部</option>
            <option v-for="m in modules" :key="m" :value="m">{{ m }}</option>
          </select>
        </div>
        <div class="filter-item">
          <label>结果</label>
          <select v-model="query.result" class="form-input" style="width: 110px" @change="load">
            <option value="">全部</option>
            <option value="SUCCESS">成功</option>
            <option value="FAIL">失败</option>
          </select>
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
        <template #result="{ row }">
          <span :style="{ color: row.result === 'SUCCESS' ? '#059669' : '#dc2626', fontWeight: '600' }">
            {{ row.result === 'SUCCESS' ? '成功' : '失败' }}
          </span>
        </template>
        <template #costMs="{ row }">{{ row.costMs }} ms</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="showDetail(row)">详情</span>
        </template>
      </SrmTable>
    </div>

    <SrmModal v-model="detailVisible" title="操作详情" width="720px">
      <div v-if="current" style="font-size: 13px; line-height: 2">
        <div><span style="color: #6b7280">操作人：</span>{{ current.nickname || '-' }}（{{ current.username || '-' }}）</div>
        <div><span style="color: #6b7280">模块 / 动作：</span>{{ current.module }} / {{ current.action }}</div>
        <div><span style="color: #6b7280">请求：</span>{{ current.method }} {{ current.url }}</div>
        <div><span style="color: #6b7280">IP：</span>{{ current.ip }}</div>
        <div><span style="color: #6b7280">时间：</span>{{ formatTime(current.createTime) }}</div>
        <div><span style="color: #6b7280">耗时：</span>{{ current.costMs }} ms</div>
        <div v-if="current.errorMsg" style="color: #dc2626">
          <span style="color: #6b7280">失败原因：</span>{{ current.errorMsg }}
        </div>
        <div style="margin-top: 10px">
          <span style="color: #6b7280">请求参数：</span>
          <pre style="background: #f9fafb; padding: 10px; border-radius: 6px; overflow: auto; font-size: 12px; margin-top: 4px">{{ pretty(current.params) }}</pre>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import request from '@/utils/request'
import SrmTable from '@/components/SrmTable.vue'
import SrmModal from '@/components/SrmModal.vue'

const columns = [
  { prop: 'createTime', label: '操作时间', width: '150px' },
  { prop: 'nickname', label: '操作人', width: '100px' },
  { prop: 'module', label: '模块', width: '110px' },
  { prop: 'action', label: '动作' },
  { prop: 'method', label: '方法', width: '70px' },
  { prop: 'result', label: '结果', width: '70px' },
  { prop: 'costMs', label: '耗时', width: '80px' },
  { prop: 'actions', label: '操作', width: '70px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 20, keyword: '', module: '', result: '' })
const detailVisible = ref(false)
const current = ref(null)

onMounted(load)

async function load() {
  const data = await request.get('/portal/oper-log', { params: query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', module: '', result: '' }
  load()
}

function showDetail(row) {
  current.value = row
  detailVisible.value = true
}

const modules = computed(() => {
  const set = new Set(rows.value.map((r) => r.module).filter(Boolean))
  return [...set]
})

function pretty(v) {
  if (!v) return '-'
  try {
    return JSON.stringify(JSON.parse(v), null, 2)
  } catch {
    return v
  }
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}
</script>
