<template>
  <div>
    <div class="srm-card">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
        <strong>来料检验</strong>
        <button class="btn btn-primary btn-sm" @click="openCreate">＋ 由收货单生成检验单</button>
      </div>

      <div style="display: flex; gap: 10px; margin-bottom: 12px">
        <input v-model="query.keyword" class="form-input" style="width: 220px" placeholder="检验单号 / 物料 / 供应商" @keyup.enter="load" />
        <select v-model="query.result" class="form-input" style="width: 150px">
          <option value="">全部结果</option>
          <option value="PENDING">待检</option>
          <option value="PASS">合格</option>
          <option value="CONCEDED">让步接收</option>
          <option value="REJECT">退货</option>
        </select>
        <button class="btn btn-sm" @click="load">查询</button>
      </div>

      <table class="srm-table">
        <thead>
          <tr>
            <th>检验单号</th><th>收货单</th><th>供应商</th><th>物料</th>
            <th>送检/抽检</th><th>结果</th><th>检验时间</th><th style="width: 130px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in list" :key="row.id">
            <td>{{ row.inspectNo }}</td>
            <td>{{ row.receiptNo || '-' }}</td>
            <td>{{ row.supplierName || '-' }}</td>
            <td>{{ row.materialName || '-' }} <span style="color:#9ca3af">{{ row.materialCode }}</span></td>
            <td>{{ row.inspectQty }} / {{ row.sampleQty }}</td>
            <td><span :style="{ color: resultColor(row.result) }">{{ resultName(row.result) }}</span></td>
            <td>{{ row.inspectTime || '-' }}</td>
            <td class="col-actions">
              <span class="link-btn" @click="openDetail(row)">详情</span>
              <span v-if="row.result === 'PENDING'" class="link-btn" @click="openSubmit(row)">提交结果</span>
            </td>
          </tr>
          <tr v-if="!list.length"><td colspan="8" style="text-align:center;color:#9ca3af">暂无检验单</td></tr>
        </tbody>
      </table>
      <div style="margin-top: 12px; display: flex; align-items: center; gap: 8px">
        <span>共 {{ total }} 条</span>
        <button class="btn btn-sm" :disabled="query.page <= 1" @click="changePage(-1)">上一页</button>
        <span>第 {{ query.page }} / {{ pageCount }} 页</span>
        <button class="btn btn-sm" :disabled="query.page >= pageCount" @click="changePage(1)">下一页</button>
      </div>
    </div>

    <!-- 由收货单生成 -->
    <SrmModal v-model="createVisible" title="由收货单生成检验单" width="420px">
      <div style="margin-bottom: 14px">
        <label class="form-label"><span class="required">*</span>收货单 ID</label>
        <input v-model.number="receiptId" type="number" class="form-input" placeholder="请输入收货单 id" />
      </div>
      <template #footer>
        <button class="btn" @click="createVisible = false">取消</button>
        <button class="btn btn-primary" @click="createInspection">生成</button>
      </template>
    </SrmModal>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="检验单详情" width="620px">
      <div v-if="detail.id" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px 20px; font-size: 13px">
        <div>单号：{{ detail.inspectNo }}</div><div>状态：{{ resultName(detail.result) }}</div>
        <div>供应商：{{ detail.supplierName || '-' }}</div><div>物料：{{ detail.materialName || '-' }}</div>
        <div>送检数量：{{ detail.inspectQty }}</div><div>抽检数量：{{ detail.sampleQty }}</div>
        <div>检验人：{{ detail.inspectorId || '-' }}</div><div>检验时间：{{ detail.inspectTime || '-' }}</div>
      </div>
      <table v-if="detail.items && detail.items.length" class="srm-table" style="margin-top: 14px">
        <thead><tr><th>检验项目</th><th>标准</th><th>抽检数</th><th>实测值</th><th>判定</th></tr></thead>
        <tbody>
          <tr v-for="(it, i) in detail.items" :key="i">
            <td>{{ it.itemName }}</td><td>{{ it.standard || '-' }}</td>
            <td>{{ it.sampleQty || '-' }}</td><td>{{ it.actualValue || '-' }}</td>
            <td>{{ it.result || '-' }}</td>
          </tr>
        </tbody>
      </table>
      <template #footer><button class="btn" @click="detailVisible = false">关闭</button></template>
    </SrmModal>

    <!-- 提交结果 -->
    <SrmModal v-model="submitVisible" title="提交检验结果" width="620px">
      <div style="margin-bottom: 14px">
        <label class="form-label"><span class="required">*</span>检验结论</label>
        <select v-model="submitForm.result" class="form-input">
          <option value="PASS">合格</option>
          <option value="CONCEDED">让步接收</option>
          <option value="REJECT">退货</option>
        </select>
      </div>
      <div v-if="submitForm.items && submitForm.items.length">
        <div style="font-weight:600; margin-bottom:8px">检验项判定</div>
        <div v-for="(it, i) in submitForm.items" :key="i" style="display:flex; gap:8px; margin-bottom:8px; align-items:center">
          <span style="width:140px">{{ it.itemName }}</span>
          <input v-model="it.actualValue" class="form-input" style="flex:1" placeholder="实测值" />
          <select v-model="it.result" class="form-input" style="width:100px">
            <option value="">-</option><option value="OK">OK</option><option value="NG">NG</option>
          </select>
        </div>
      </div>
      <div style="margin-top: 10px">
        <label class="form-label">备注</label>
        <input v-model="submitForm.remark" class="form-input" />
      </div>
      <template #footer>
        <button class="btn" @click="submitVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitInspection">提交</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'

const list = ref([])
const total = ref(0)
const query = ref({ keyword: '', result: '', page: 1, pageSize: 20 })
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / query.value.pageSize)))

const createVisible = ref(false)
const receiptId = ref(null)
const detailVisible = ref(false)
const detail = ref({})
const submitVisible = ref(false)
const submitForm = ref({ id: 0, result: 'PASS', remark: '', items: [] })

const RESULT = {
  PENDING: '待检', PASS: '合格', CONCEDED: '让步接收', REJECT: '退货',
}
const resultName = (v) => RESULT[v] || v || '-'
const resultColor = (v) => ({ PENDING: '#d97706', PASS: '#059669', CONCEDED: '#2563eb', REJECT: '#dc2626' }[v] || '#6b7280')

onMounted(load)

async function load() {
  const data = await request.get('/inspection/page', { params: query.value })
  list.value = data?.list || data || []
  total.value = data?.total || list.value.length
}

function changePage(delta) {
  query.value.page = Math.max(1, query.value.page + delta)
  load()
}

function openCreate() {
  receiptId.value = null
  createVisible.value = true
}

async function createInspection() {
  if (!receiptId.value) {
    message.warning('请填写收货单 id')
    return
  }
  await request.post('/inspection/from-receipt', { receiptId: Number(receiptId.value) })
  message.success('检验单已生成')
  createVisible.value = false
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/inspection/${row.id}`)
  detailVisible.value = true
}

async function openSubmit(row) {
  const data = await request.get(`/inspection/${row.id}`)
  submitForm.value = {
    id: row.id,
    result: 'PASS',
    remark: '',
    items: (data?.items || []).map((it) => ({ id: it.id, itemName: it.itemName, actualValue: it.actualValue || '', result: it.result || '' })),
  }
  submitVisible.value = true
}

async function submitInspection() {
  const { id, result, remark, items } = submitForm.value
  await request.post(`/inspection/${id}/submit`, { result, remark, items })
  message.success('检验结果已提交')
  submitVisible.value = false
  load()
}
</script>
