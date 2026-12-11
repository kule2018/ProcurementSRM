<template>
  <div>
    <div class="srm-card">
      <div class="filter-bar">
        <div class="filter-item">
          <label>询价单号</label>
          <input v-model="query.keyword" class="form-input" style="width: 190px" placeholder="输入单号或标题" @keyup.enter="load" />
        </div>
        <div class="filter-item">
          <label>状态</label>
          <select v-model="query.status" class="form-input" style="width: 130px">
            <option value="">全部状态</option>
            <option v-for="o in dict.options('inquiryStatus')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
        <div style="display: flex; gap: 8px">
          <button class="btn btn-primary" @click="load">🔍 查询</button>
          <button class="btn" @click="doExport">📥 导出</button>
          <button class="btn" @click="reset">重置</button>
        </div>
        <div style="flex: 1"></div>
        <button class="btn btn-primary" @click="openCreate">＋ 新建询价</button>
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
        <template #inquiryNo="{ row }">
          <span style="color: #2563eb; cursor: pointer" @click="openDetail(row)">{{ row.inquiryNo }}</span>
        </template>
        <template #status="{ row }">
          <StatusTag group="inquiryStatus" :code="row.status" />
        </template>
        <template #itemCount="{ row }">{{ row.itemCount ?? '-' }} 项</template>
        <template #deadline="{ row }">{{ formatTime(row.deadline) }}</template>
        <template #actions="{ row }">
          <span class="link-btn" @click="openDetail(row)">详情</span>
          <span class="link-btn" @click="openCompare(row)">比价</span>
          <span v-if="row.status === 'DRAFT'" class="link-btn" @click="publish(row)">发布</span>
          <span v-if="row.status === 'QUOTING'" class="link-btn" @click="openQuote(row)">报价</span>
          <span v-if="row.status === 'CLOSED'" class="link-btn warn" @click="openAward(row)">定标</span>
          <span v-if="row.status === 'AWARDED' && !row.orderId" class="link-btn" @click="openToOrder(row)">转订单</span>
          <span v-if="row.status === 'AWARDED' && !row.contractId" class="link-btn" @click="openToContract(row)">生成合同</span>
        </template>
      </SrmTable>
    </div>

    <!-- 详情 -->
    <SrmModal v-model="detailVisible" title="询价单详情" width="960px">
      <div v-if="detail">
        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; margin-bottom: 18px">
          <div><span style="color: #6b7280">询价单号：</span><strong>{{ detail.inquiryNo }}</strong></div>
          <div><span style="color: #6b7280">状态：</span><StatusTag group="inquiryStatus" :code="detail.status" /></div>
          <div><span style="color: #6b7280">标题：</span>{{ detail.title }}</div>
          <div><span style="color: #6b7280">采购员：</span>{{ detail.buyerName || '-' }}</div>
          <div><span style="color: #6b7280">报价截止：</span>{{ formatTime(detail.deadline) }}</div>
          <div><span style="color: #6b7280">中标供应商：</span>{{ detail.awardSupplierName || '-' }}</div>
          <div v-if="detail.awardAmount"><span style="color: #6b7280">中标金额：</span>¥ {{ Number(detail.awardAmount).toFixed(2) }}</div>
          <div v-if="detail.inviteReason"><span style="color: #6b7280">邀请说明：</span>{{ detail.inviteReason }}</div>
        </div>

        <div style="font-weight: 500; margin-bottom: 6px">询价明细</div>
        <table class="srm-table">
          <thead><tr><th>物料</th><th>数量</th><th>目标价</th><th>需求日期</th><th>行金额</th></tr></thead>
          <tbody>
            <tr v-for="it in detail.items || []" :key="it.id">
              <td>
                <div>{{ it.materialName }}</div>
                <div style="font-size: 12px; color: #9ca3af">{{ it.materialCode }} {{ it.spec }}</div>
              </td>
              <td>{{ it.quantity }} {{ it.unit }}</td>
              <td>¥ {{ Number(it.targetPrice || 0).toFixed(2) }}</td>
              <td>{{ formatDate(it.requireDate) }}</td>
              <td>¥ {{ Number(it.lineAmount || 0).toFixed(2) }}</td>
            </tr>
          </tbody>
        </table>

        <div style="font-weight: 500; margin: 16px 0 6px">邀请供应商</div>
        <table class="srm-table">
          <thead><tr><th>供应商</th><th>编码</th><th>是否已报价</th></tr></thead>
          <tbody>
            <tr v-for="iv in detail.invites || []" :key="iv.id">
              <td>{{ iv.supplierName }}</td>
              <td>{{ iv.supplierCode }}</td>
              <td><span class="tag" :class="iv.invited === 1 ? 'tag-green' : 'tag-gray'">{{ iv.invited === 1 ? '已报价' : '待报价' }}</span></td>
            </tr>
            <tr v-if="!(detail.invites || []).length">
              <td colspan="3" style="text-align: center; color: #9ca3af">未邀请供应商</td>
            </tr>
          </tbody>
        </table>

        <div style="font-weight: 500; margin: 16px 0 6px">报价情况</div>
        <table class="srm-table">
          <thead><tr><th>报价单号</th><th>供应商</th><th>来源</th><th>总额</th><th>交期</th><th>中标</th></tr></thead>
          <tbody>
            <tr v-for="q in detail.quotes || []" :key="q.id">
              <td>{{ q.quoteNo }}</td>
              <td>{{ q.supplierName }}</td>
              <td>{{ dict.text('quoteSource', q.source) }}</td>
              <td>¥ {{ Number(q.totalAmount).toFixed(2) }}</td>
              <td>{{ q.deliveryDays || '-' }} 天</td>
              <td><span v-if="q.isWinner === 1" class="tag tag-green">中标</span></td>
            </tr>
            <tr v-if="!(detail.quotes || []).length">
              <td colspan="6" style="text-align: center; color: #9ca3af">暂无报价</td>
            </tr>
          </tbody>
        </table>
      </div>

      <template #footer>
        <button class="btn" @click="detailVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 新建询价 -->
    <SrmModal v-model="formVisible" title="新建询价单" width="900px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; margin-bottom: 16px">
        <div>
          <label class="form-label"><span class="required">*</span>询价标题</label>
          <input v-model="form.title" class="form-input" />
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>报价截止时间</label>
          <input v-model="form.deadline" type="datetime-local" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">邀请供应商（至少 2 家）</label>
          <div style="border: 1px solid #e5e7eb; border-radius: 6px; max-height: 160px; overflow-y: auto">
            <label
              v-for="s in qualifiedSuppliers"
              :key="s.id"
              style="display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-bottom: 1px solid #f3f4f6; cursor: pointer"
            >
              <input v-model="inviteIds" type="checkbox" :value="s.id" />
              <span>{{ s.name }}</span>
            </label>
          </div>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label">邀请不足 2 家的原因说明</label>
          <textarea v-model="form.inviteReason" class="form-input" rows="2"></textarea>
        </div>
      </div>

      <div style="font-weight: 500; margin-bottom: 6px">询价明细</div>
      <table class="srm-table">
        <thead><tr><th>物料</th><th style="width: 110px">数量</th><th style="width: 120px">目标价</th><th style="width: 130px">需求日期</th><th style="width: 60px">操作</th></tr></thead>
        <tbody>
          <tr v-for="(it, i) in items" :key="i">
            <td>
              <select v-model="it.materialId" class="form-input">
                <option value="">选择物料</option>
                <option v-for="m in materials" :key="m.id" :value="m.id">{{ m.name }}（{{ m.code }}）</option>
              </select>
            </td>
            <td><input v-model.number="it.quantity" type="number" class="form-input" /></td>
            <td><input v-model.number="it.targetPrice" type="number" step="0.01" class="form-input" /></td>
            <td><input v-model="it.requireDate" type="date" class="form-input" /></td>
            <td><span class="link-btn danger" @click="items.splice(i, 1)">删除</span></td>
          </tr>
        </tbody>
      </table>
      <button class="btn btn-sm" style="margin-top: 10px" @click="addItem">＋ 添加明细</button>

      <template #footer>
        <button class="btn" @click="formVisible = false">取消</button>
        <button class="btn btn-primary" @click="save">保存</button>
      </template>
    </SrmModal>

    <!-- 报价录入 -->
    <SrmModal v-model="quoteVisible" title="录入供应商报价" width="900px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; margin-bottom: 16px">
        <div>
          <label class="form-label"><span class="required">*</span>供应商</label>
          <select v-model="quoteForm.supplierId" class="form-input">
            <option value="">请选择供应商</option>
            <option v-for="s in qualifiedSuppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <div>
          <label class="form-label"><span class="required">*</span>报价来源</label>
          <select v-model="quoteForm.source" class="form-input">
            <option v-for="o in dict.options('quoteSource')" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
      </div>

      <table class="srm-table">
        <thead><tr><th>物料</th><th style="width: 100px">数量</th><th style="width: 110px">含税单价</th><th style="width: 100px">交期(天)</th><th style="width: 130px">承诺交货日期</th><th style="width: 110px">行金额</th></tr></thead>
        <tbody>
          <tr v-for="(it, i) in quoteItems" :key="i">
            <td>
              <div>{{ it.materialName }}</div>
              <div style="font-size: 12px; color: #9ca3af">{{ it.materialCode }}</div>
            </td>
            <td>{{ it.quantity }} {{ it.unit }}</td>
            <td><input v-model.number="it.price" type="number" step="0.01" class="form-input" /></td>
            <td><input v-model.number="it.deliveryDays" type="number" class="form-input" /></td>
            <td><input v-model="it.deliveryDate" type="date" class="form-input" /></td>
            <td style="color: #2563eb">¥ {{ quoteAmount(it).toFixed(2) }}</td>
          </tr>
        </tbody>
      </table>

      <div style="text-align: right; margin-top: 12px; font-size: 13px; color: #6b7280">
        报价总额 <strong style="color: #2563eb; font-size: 16px">¥ {{ quoteTotal.toFixed(2) }}</strong>
      </div>

      <template #footer>
        <button class="btn" @click="quoteVisible = false">取消</button>
        <button class="btn btn-primary" @click="saveQuote">保存报价</button>
      </template>
    </SrmModal>

    <!-- 比价矩阵 -->
    <SrmModal v-model="compareVisible" title="比价矩阵" width="1120px">
      <div v-if="compareData">
        <div style="margin-bottom: 12px; font-size: 13px; color: #6b7280">
          综合得分 = 价格分 × {{ compareData.weights?.price ?? 0.7 }} + 交期分 × {{ compareData.weights?.delivery ?? 0.3 }}
        </div>

        <div style="overflow-x: auto">
          <table class="srm-table">
            <thead>
              <tr>
                <th style="min-width: 200px">物料 / 供应商</th>
                <th v-for="s in compareData.suppliers" :key="s.quoteId" style="min-width: 160px">
                  {{ s.supplierName }}
                  <div v-if="s.rank === 1" style="margin-top: 3px"><span class="tag tag-green">第 1 名</span></div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in compareData.materials" :key="m.id">
                <td>
                  <div>{{ m.materialName }}</div>
                  <div style="font-size: 12px; color: #9ca3af">
                    数量 {{ m.quantity }} {{ m.unit }} · 最低价 ¥{{ m.lowestPrice ?? '-' }} · 最快 {{ m.fastestDays ?? '-' }} 天
                  </div>
                </td>
                <td v-for="s in compareData.suppliers" :key="s.quoteId">
                  <template v-if="itemOf(s, m.id)">
                    <div :style="{ color: itemOf(s, m.id).isLowestPrice ? '#059669' : '#374151', fontWeight: itemOf(s, m.id).isLowestPrice ? 600 : 400 }">
                      ¥ {{ Number(itemOf(s, m.id).price).toFixed(2) }}
                      <span v-if="itemOf(s, m.id).isLowestPrice" class="tag tag-green" style="margin-left: 4px">最低</span>
                    </div>
                    <div style="font-size: 12px; color: #6b7280">
                      {{ itemOf(s, m.id).deliveryDays || '-' }} 天
                      <span v-if="itemOf(s, m.id).isFastest" class="tag tag-blue">最快</span>
                    </div>
                  </template>
                  <span v-else style="color: #c7c7c7">未报价</span>
                </td>
              </tr>
              <tr style="background: #f9fafb; font-weight: 600">
                <td>报价总额</td>
                <td v-for="s in compareData.suppliers" :key="s.quoteId">
                  ¥ {{ Number(s.totalAmount).toFixed(2) }}
                </td>
              </tr>
              <tr style="background: #f9fafb">
                <td>价格分 / 交期分</td>
                <td v-for="s in compareData.suppliers" :key="s.quoteId">
                  {{ s.priceScore }} / {{ s.deliveryScore }}
                </td>
              </tr>
              <tr style="background: #eff6ff; font-weight: 600">
                <td>综合得分 / 名次</td>
                <td v-for="s in compareData.suppliers" :key="s.quoteId" style="color: #2563eb">
                  {{ s.totalScore }} <span class="tag tag-blue">第 {{ s.rank }} 名</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <template #footer>
        <button class="btn" @click="compareVisible = false">关闭</button>
        <button
          v-if="compareData?.inquiry?.status === 'CLOSED'"
          class="btn btn-primary"
          @click="openAward(compareData.inquiry)"
        >
          定标
        </button>
      </template>
    </SrmModal>

    <!-- 定标 -->
    <SrmModal v-model="awardVisible" title="询价定标" width="560px">
      <div v-if="awardData">
        <p style="font-size: 13px; color: #6b7280; margin-bottom: 12px">
          询价单 <strong>{{ awardData.inquiryNo }}</strong>，请选择中标供应商。
          中标供应商必须已完成全部明细报价。
        </p>
        <table class="srm-table">
          <thead><tr><th>供应商</th><th>总额</th><th>交期</th><th>综合得分</th><th>名次</th><th></th></tr></thead>
          <tbody>
            <tr v-for="s in awardData.suppliers" :key="s.quoteId">
              <td>{{ s.supplierName }}</td>
              <td>¥ {{ Number(s.totalAmount).toFixed(2) }}</td>
              <td>{{ s.deliveryDays || '-' }} 天</td>
              <td>{{ s.totalScore }}</td>
              <td>第 {{ s.rank }} 名</td>
              <td><span class="link-btn" @click="awardForm.quoteId = s.quoteId; awardForm.supplierId = s.supplierId; awardForm.amount = s.totalAmount">选择</span></td>
            </tr>
          </tbody>
        </table>

        <div style="margin-top: 14px">
          <label class="form-label">中标金额</label>
          <input v-model.number="awardForm.amount" type="number" step="0.01" class="form-input" />
        </div>
      </div>

      <template #footer>
        <button class="btn" @click="awardVisible = false">取消</button>
        <button class="btn btn-primary" @click="doAward">确认定标</button>
      </template>
    </SrmModal>

    <!-- 转订单 -->
    <SrmModal v-model="toOrderVisible" title="询价转订单" width="520px">
      <p style="font-size: 13px; color: #6b7280; line-height: 1.9">
        将询价单 <strong>{{ awardData?.inquiryNo }}</strong> 转成采购订单草稿，
        供应商、明细与中标价全部从中标报价带出。
      </p>
      <div style="margin-top: 12px">
        <label class="form-label">订单标题</label>
        <input v-model="orderTitle" class="form-input" />
      </div>

      <template #footer>
        <button class="btn" @click="toOrderVisible = false">取消</button>
        <button class="btn btn-primary" @click="doToOrder">确认转订单</button>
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
import StatusTag from '@/components/StatusTag.vue'
import { useDictStore } from '@/stores/dict'

const dict = useDictStore()

const columns = [
  { prop: 'inquiryNo', label: '询价单号', width: '165px' },
  { prop: 'title', label: '询价标题' },
  { prop: 'itemCount', label: '明细数', width: '80px' },
  { prop: 'status', label: '状态', width: '90px' },
  { prop: 'deadline', label: '报价截止时间', width: '150px' },
  { prop: 'createTime', label: '创建时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '280px', className: 'col-actions' },
]

const rows = ref([])
const total = ref(0)
const materials = ref([])
const qualifiedSuppliers = ref([])
const query = ref({ page: 1, pageSize: 10, keyword: '', status: '' })

const detailVisible = ref(false)
const formVisible = ref(false)
const quoteVisible = ref(false)
const compareVisible = ref(false)
const awardVisible = ref(false)
const toOrderVisible = ref(false)

const detail = ref(null)
const form = ref({ title: '', deadline: '', inviteReason: '' })
const items = ref([])
const inviteIds = ref([])
const quoteForm = ref({ supplierId: '', source: 'PHONE' })
const quoteItems = ref([])
const compareData = ref(null)
const awardData = ref(null)
const awardForm = ref({ quoteId: 0, supplierId: 0, amount: 0 })
const orderTitle = ref('')

onMounted(async () => {
  dict.load()
  materials.value = (await request.get('/srm/material/list')) || []
  qualifiedSuppliers.value = (await request.get('/srm/supplier/list')) || []
  load()
})

async function load() {
  const data = await request.get('/sourcing/inquiry/page', { ...query.value })
  rows.value = data.list || []
  total.value = data.total || 0
}

function reset() {
  query.value = { page: 1, pageSize: query.value.pageSize, keyword: '', status: '' }
  load()
}

async function openDetail(row) {
  detail.value = await request.get(`/sourcing/inquiry/${row.id}`)
  detailVisible.value = true
}

function openCreate() {
  form.value = { title: '', deadline: '', inviteReason: '' }
  items.value = [{ materialId: '', quantity: 0, targetPrice: 0, requireDate: '' }]
  inviteIds.value = []
  formVisible.value = true
}

function addItem() {
  items.value.push({ materialId: '', quantity: 0, targetPrice: 0, requireDate: '' })
}

async function save() {
  if (!form.value.title) {
    message.warning('请填写询价标题')
    return
  }
  if (inviteIds.value.length < 2 && !form.value.inviteReason.trim()) {
    message.warning('邀请不足 2 家时必须填写原因说明')
    return
  }
  const body = {
    ...form.value,
    inviteSupplierIds: inviteIds.value,
    deadline: form.value.deadline ? form.value.deadline.replace('T', ' ') + ':00' : null,
    items: items.value,
  }
  await request.post('/sourcing/inquiry', body)
  message.success('新建成功')
  formVisible.value = false
  load()
}

async function publish(row) {
  await request.post(`/sourcing/inquiry/${row.id}/publish`)
  message.success('已发布，状态变为报价中')
  load()
}

async function openQuote(row) {
  const d = await request.get(`/sourcing/inquiry/${row.id}`)
  quoteForm.value = { supplierId: '', source: 'PHONE' }
  quoteItems.value = (d.items || []).map((it) => ({
    inquiryItemId: it.id,
    materialName: it.materialName,
    materialCode: it.materialCode,
    quantity: it.quantity,
    unit: it.unit,
    price: 0,
    deliveryDays: null,
    deliveryDate: '',
  }))
  quoteVisible.value = true
}

function quoteAmount(it) {
  return (Number(it.quantity) || 0) * (Number(it.price) || 0)
}

const quoteTotal = computed(() => quoteItems.value.reduce((s, it) => s + quoteAmount(it), 0))

async function saveQuote() {
  if (!quoteForm.value.supplierId) {
    message.warning('请选择供应商')
    return
  }
  if (quoteItems.value.some((it) => !it.price || it.price <= 0)) {
    message.warning('请填写每项物料的报价')
    return
  }
  await request.post(`/sourcing/inquiry/${detail.value?.id ?? currentInquiryId.value}/quote`, {
    supplierId: Number(quoteForm.value.supplierId),
    source: quoteForm.value.source,
    items: quoteItems.value,
  })
  message.success('报价录入成功')
  quoteVisible.value = false
  load()
}

const currentInquiryId = ref(0)

async function openCompare(row) {
  currentInquiryId.value = row.id
  compareData.value = await request.get(`/sourcing/inquiry/${row.id}/compare`)
  compareVisible.value = true
}

function itemOf(s, inquiryItemId) {
  return (s.items || []).find((i) => i.inquiryItemId === inquiryItemId)
}

async function openAward(row) {
  const data = await request.get(`/sourcing/inquiry/${row.id}/compare`)
  awardData.value = { inquiryNo: row.inquiryNo, ...data }
  const top = data.suppliers?.[0]
  awardForm.value = {
    quoteId: top?.quoteId || 0,
    supplierId: top?.supplierId || 0,
    amount: top?.totalAmount || 0,
  }
  awardVisible.value = true
}

async function doAward() {
  if (!awardForm.value.quoteId) {
    message.warning('请选择中标供应商')
    return
  }
  const res = await request.post(`/sourcing/inquiry/${currentInquiryId.value}/award`, awardForm.value)
  message.success(`已定标给「${res.supplierName}」，中标金额 ${res.amount} 元`)
  awardVisible.value = false
  compareVisible.value = false
  load()
}

function openToOrder(row) {
  currentInquiryId.value = row.id
  awardData.value = { inquiryNo: row.inquiryNo }
  orderTitle.value = `${row.title}采购订单`
  toOrderVisible.value = true
}

async function doToOrder() {
  const res = await request.post(`/fulfillment/order/from-inquiry/${currentInquiryId.value}`, {
    title: orderTitle.value,
  })
  message.success(`已生成订单草稿 ${res.orderNo}`)
  toOrderVisible.value = false
  load()
}

async function openToContract(row) {
  const res = await request.post(`/fulfillment/contract/from-inquiry/${row.id}`, {})
  message.success(`已生成合同草稿 ${res.contractNo}`)
  load()
}

function formatDate(v) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}

/** 导出当前查询条件下的台账 */
async function doExport() {
  const { page, pageSize, ...rest } = query.value
  await exportExcel('/sourcing/inquiry/export', rest, '询价单')
}

</script>
