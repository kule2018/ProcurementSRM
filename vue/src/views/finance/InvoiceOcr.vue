<template>
  <div>
    <!-- 查询区 -->
    <div class="srm-card">
      <div class="filter-bar">
        <input
          v-model="query.keyword"
          class="form-input"
          style="width: 220px"
          placeholder="发票号码 / 供应商 / 文件名"
          @keyup.enter="load"
        />
        <select v-model="query.status" class="form-input" style="width: 130px">
          <option value="">全部状态</option>
          <option value="PENDING">待匹配</option>
          <option value="MATCHED">匹配成功</option>
          <option value="DIFF">存在差异</option>
          <option value="RESOLVED">已人工处理</option>
        </select>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openSubmit">＋ 提交 OCR 识别</button>
      </div>
    </div>

    <!-- 识别记录 -->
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
          <span class="tag" :class="statusClass(row.status)">{{ statusText(row.status) }}</span>
        </template>
        <template #invoiceAmount="{ row }">¥{{ Number(row.invoiceAmount || 0).toFixed(2) }}</template>
        <template #taxAmount="{ row }">¥{{ Number(row.taxAmount || 0).toFixed(2) }}</template>
        <template #createTime="{ row }">{{ formatTime(row.createTime) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span v-if="row.status === 'DIFF' || row.status === 'PENDING'" class="link-btn" @click="openResolve(row)">
            人工处理
          </span>
        </template>
      </SrmTable>
    </div>

    <!-- 提交识别 -->
    <SrmModal v-model="submitVisible" title="提交发票 OCR 识别" width="720px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px">
        <div>
          <label class="form-label">源文件名</label>
          <input v-model="form.fileName" class="form-input" placeholder="如 invoice-20261210.pdf" />
        </div>
        <div>
          <label class="form-label">发票号码</label>
          <input v-model="form.invoiceNo" class="form-input" placeholder="留空则从识别文本解析" />
        </div>
        <div>
          <label class="form-label">供应商名称</label>
          <input v-model="form.supplierName" class="form-input" placeholder="留空则从识别文本解析" />
        </div>
        <div>
          <label class="form-label">发票金额</label>
          <input v-model.number="form.invoiceAmount" class="form-input" type="number" step="0.01" />
        </div>
        <div>
          <label class="form-label">税额</label>
          <input v-model.number="form.taxAmount" class="form-input" type="number" step="0.01" />
        </div>
        <div>
          <label class="form-label">开票日期</label>
          <input v-model="form.invoiceDate" class="form-input" type="date" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">OCR 原始文本</label>
          <textarea
            v-model="form.rawText"
            class="form-input"
            rows="6"
            placeholder="粘贴 OCR 识别出的文本，系统会自动提取发票号码、销售方、价税合计、税额与开票日期"
          ></textarea>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">备注</label>
          <input v-model="form.remark" class="form-input" />
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="submitVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitOcr">提交并自动匹配</button>
      </template>
    </SrmModal>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="OCR 识别详情" width="860px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 14px">
          <div><span style="color: #6b7280">发票号码：</span><strong>{{ detail.invoiceNo || '-' }}</strong></div>
          <div>
            <span style="color: #6b7280">匹配状态：</span>
            <span class="tag" :class="statusClass(detail.status)">{{ statusText(detail.status) }}</span>
          </div>
          <div><span style="color: #6b7280">供应商：</span>{{ detail.supplierName || '-' }}</div>
          <div><span style="color: #6b7280">识别金额：</span>¥{{ Number(detail.invoiceAmount || 0).toFixed(2) }}</div>
          <div><span style="color: #6b7280">税额：</span>¥{{ Number(detail.taxAmount || 0).toFixed(2) }}</div>
          <div><span style="color: #6b7280">开票日期：</span>{{ detail.invoiceDate || '-' }}</div>
          <div><span style="color: #6b7280">匹配订单：</span>{{ detail.order?.orderNo || '-' }}</div>
          <div><span style="color: #6b7280">生成发票：</span>{{ detail.invoice?.invoiceNo || '-' }}</div>
        </div>

        <div v-if="diffs.length" style="margin-bottom: 14px">
          <strong style="color: #dc2626">匹配差异</strong>
          <ul style="margin: 8px 0 0 20px; color: #dc2626; line-height: 1.8">
            <li v-for="(diff, index) in diffs" :key="index">{{ diff }}</li>
          </ul>
        </div>
        <div v-else style="color: #059669; margin-bottom: 14px">自动三单匹配通过，无差异。</div>

        <div style="margin-bottom: 12px">
          <strong>三单金额</strong>
          <div style="margin-top: 8px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px">
            <div class="srm-card" style="box-shadow: none">订单：¥{{ money(detail.match?.orderAmount) }}</div>
            <div class="srm-card" style="box-shadow: none">收货：¥{{ money(detail.match?.receiptAmount) }}</div>
            <div class="srm-card" style="box-shadow: none">发票：¥{{ money(detail.match?.invoiceAmount) }}</div>
          </div>
        </div>

        <div>
          <strong>OCR 原始文本</strong>
          <pre style="background: #f9fafb; padding: 12px; border-radius: 6px; white-space: pre-wrap; max-height: 220px; overflow: auto">{{ detail.rawText || '无' }}</pre>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
        <button v-if="detail && detail.status === 'DIFF'" class="btn btn-primary" @click="openResolve(detail)">
          人工处理
        </button>
      </template>
    </SrmModal>

    <!-- 人工处理 -->
    <SrmModal v-model="resolveVisible" title="人工处理匹配差异" width="560px">
      <div style="display: grid; gap: 12px">
        <div>
          <label class="form-label">采购订单 ID（留空则保持当前匹配结果）</label>
          <input v-model.number="resolveForm.orderId" class="form-input" type="number" placeholder="如 1024" />
        </div>
        <div>
          <label class="form-label">供应商 ID（可修正供应商归属）</label>
          <input v-model.number="resolveForm.supplierId" class="form-input" type="number" placeholder="如 18" />
        </div>
        <div>
          <label class="form-label">处理后状态</label>
          <select v-model="resolveForm.status" class="form-input">
            <option value="RESOLVED">已人工处理</option>
            <option value="MATCHED">匹配成功</option>
            <option value="DIFF">仍有差异</option>
          </select>
        </div>
        <div>
          <label class="form-label">处理说明</label>
          <textarea v-model="resolveForm.remark" class="form-input" rows="3"></textarea>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="resolveVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitResolve">确认处理</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'

const columns = [
  { prop: 'invoiceNo', label: '发票号码', width: '150px' },
  { prop: 'supplierName', label: '供应商', width: '160px' },
  { prop: 'invoiceAmount', label: '识别金额', width: '120px' },
  { prop: 'taxAmount', label: '税额', width: '110px' },
  { prop: 'invoiceDate', label: '开票日期', width: '120px' },
  { prop: 'matchedOrderId', label: '匹配订单ID', width: '120px' },
  { prop: 'status', label: '状态', width: '110px' },
  { prop: 'createTime', label: '识别时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '140px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })

const submitVisible = ref(false)
const form = ref({})
const detail = ref(null)
const detailVisible = ref(false)
const resolveVisible = ref(false)
const resolveForm = ref({})
let currentId = null

const diffs = computed(() => {
  const detailData = detail.value
  if (!detailData?.matchDetail) return []
  const value = detailData.matchDetail
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    return Array.isArray(parsed?.diffs) ? parsed.diffs : []
  } catch {
    return []
  }
})

onMounted(load)

async function load() {
  const data = await request.get('/invoice-ocr/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

function openSubmit() {
  form.value = { fileName: '', invoiceNo: '', supplierName: '', invoiceAmount: null, taxAmount: null, invoiceDate: '', rawText: '', remark: '' }
  submitVisible.value = true
}

async function submitOcr() {
  if (!form.value.rawText && !form.value.invoiceNo) {
    message.warning('请填写发票号码或粘贴 OCR 识别文本')
    return
  }
  const data = await request.post('/invoice-ocr/submit', {
    ...form.value,
    invoiceAmount: Number(form.value.invoiceAmount || 0),
    taxAmount: Number(form.value.taxAmount || 0),
  })
  submitVisible.value = false
  message.success('识别已提交，自动匹配状态：' + statusText(data.status))
  await load()
  await openDetail(data)
}

async function openDetail(row) {
  currentId = row.id
  detail.value = await request.get(`/invoice-ocr/${currentId}`)
  detailVisible.value = true
}

function openResolve(row) {
  currentId = row.id
  resolveForm.value = { orderId: row.matchedOrderId || null, supplierId: null, status: 'RESOLVED', remark: '' }
  resolveVisible.value = true
}

async function submitResolve() {
  if (!resolveForm.value.orderId && !resolveForm.value.supplierId && !resolveForm.value.remark) {
    message.warning('请填写订单ID、供应商ID或处理说明')
    return
  }
  const payload = { ...resolveForm.value }
  if (!payload.orderId) delete payload.orderId
  if (!payload.supplierId) delete payload.supplierId
  const data = await request.post(`/invoice-ocr/${currentId}/resolve`, payload)
  resolveVisible.value = false
  detailVisible.value = false
  message.success('已处理，状态：' + statusText(data.status))
  load()
}

function statusText(status) {
  return { PENDING: '待匹配', MATCHED: '匹配成功', DIFF: '存在差异', RESOLVED: '已人工处理' }[status] || status || '-'
}

function statusClass(status) {
  return {
    PENDING: 'tag-orange',
    MATCHED: 'tag-green',
    DIFF: 'tag-red',
    RESOLVED: 'tag-blue',
  }[status] || 'tag-gray'
}

function money(value) {
  return Number(value || 0).toFixed(2)
}

function formatTime(value) {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 19)
}
</script>
