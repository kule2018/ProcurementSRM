<template>
  <div>
    <!-- 页签 -->
    <div class="srm-card" style="display: flex; gap: 8px; align-items: center">
      <button class="btn" :class="activeTab === 'message' ? 'btn-primary' : ''" @click="switchTab('message')">
        消息与公告
      </button>
      <button class="btn" :class="activeTab === 'dispute' ? 'btn-primary' : ''" @click="switchTab('dispute')">
        业务争议
      </button>
    </div>

    <!-- 消息列表 -->
    <template v-if="activeTab === 'message'">
      <div class="srm-card">
        <div class="filter-bar">
          <input
            v-model="messageQuery.keyword"
            class="form-input"
            style="width: 220px"
            placeholder="标题 / 内容 / 供应商"
            @keyup.enter="loadMessages"
          />
          <select v-model="messageQuery.messageType" class="form-input" style="width: 130px">
            <option value="">全部类型</option>
            <option value="MESSAGE">定向消息</option>
            <option value="ANNOUNCEMENT">公告</option>
          </select>
          <select v-model="messageQuery.readStatus" class="form-input" style="width: 110px">
            <option value="">全部状态</option>
            <option value="UNREAD">未读</option>
            <option value="READ">已读</option>
          </select>
          <div style="display: flex; gap: 8px">
            <button class="btn btn-primary" @click="loadMessages">🔍 查询</button>
            <button class="btn" @click="resetMessage">重置</button>
          </div>
          <div style="flex: 1"></div>
          <button class="btn" @click="openSend('ANNOUNCEMENT')">📢 发布公告</button>
          <button class="btn btn-primary" @click="openSend('MESSAGE')">＋ 发送消息</button>
        </div>
      </div>

      <div class="srm-card">
        <SrmTable
          :columns="messageColumns"
          :rows="messageRows"
          :total="messageTotal"
          :page="messageQuery.page"
          :page-size="messageQuery.pageSize"
          @update:page="(v) => { messageQuery.page = v; loadMessages() }"
          @update:page-size="(v) => { messageQuery.pageSize = v; messageQuery.page = 1; loadMessages() }"
        >
          <template #messageType="{ row }">
            <span class="tag" :class="row.messageType === 'ANNOUNCEMENT' ? 'tag-blue' : 'tag-gray'">
              {{ row.messageType === 'ANNOUNCEMENT' ? '公告' : '消息' }}
            </span>
          </template>
          <template #readStatus="{ row }">
            <span class="tag" :class="row.readStatus === 'READ' ? 'tag-green' : 'tag-orange'">
              {{ row.readStatus === 'READ' ? '已读' : '未读' }}
            </span>
          </template>
          <template #createTime="{ row }">{{ formatTime(row.createTime) }}</template>
          <template #actions="{ row }">
            <span class="link-btn" @click="openMessageDetail(row)">详情</span>
            <span v-if="row.readStatus !== 'READ'" class="link-btn" @click="markRead(row)">标记已读</span>
            <span class="link-btn" @click="openReply(row)">回复</span>
          </template>
        </SrmTable>
      </div>
    </template>

    <!-- 争议列表 -->
    <template v-else>
      <div class="srm-card">
        <div class="filter-bar">
          <input
            v-model="disputeQuery.keyword"
            class="form-input"
            style="width: 220px"
            placeholder="争议单号 / 业务单号 / 内容"
            @keyup.enter="loadDisputes"
          />
          <select v-model="disputeQuery.bizType" class="form-input" style="width: 120px">
            <option value="">全部类型</option>
            <option value="ORDER">订单</option>
            <option value="RECEIPT">收货</option>
            <option value="INVOICE">发票</option>
          </select>
          <select v-model="disputeQuery.status" class="form-input" style="width: 120px">
            <option value="">全部状态</option>
            <option value="OPEN">待受理</option>
            <option value="PROCESSING">处理中</option>
            <option value="RESOLVED">已解决</option>
            <option value="CLOSED">已关闭</option>
          </select>
          <div style="display: flex; gap: 8px">
            <button class="btn btn-primary" @click="loadDisputes">🔍 查询</button>
            <button class="btn" @click="resetDispute">重置</button>
          </div>
          <div style="flex: 1"></div>
          <button class="btn btn-primary" @click="openDisputeCreate">＋ 发起争议</button>
        </div>
      </div>

      <div class="srm-card">
        <SrmTable
          :columns="disputeColumns"
          :rows="disputeRows"
          :total="disputeTotal"
          :page="disputeQuery.page"
          :page-size="disputeQuery.pageSize"
          @update:page="(v) => { disputeQuery.page = v; loadDisputes() }"
          @update:page-size="(v) => { disputeQuery.pageSize = v; disputeQuery.page = 1; loadDisputes() }"
        >
          <template #bizType="{ row }">{{ bizTypeText(row.bizType) }}</template>
          <template #status="{ row }">
            <span class="tag" :class="disputeClass(row.status)">{{ disputeText(row.status) }}</span>
          </template>
          <template #createTime="{ row }">{{ formatTime(row.createTime) }}</template>
          <template #actions="{ row }">
            <span class="link-btn" @click="openDisputeDetail(row)">详情</span>
            <span v-if="row.status === 'OPEN'" class="link-btn" @click="openDisputeAction(row, 'handle')">受理</span>
            <span v-if="row.status === 'OPEN' || row.status === 'PROCESSING'" class="link-btn" @click="openDisputeAction(row, 'resolve')">
              解决
            </span>
            <span v-if="row.status === 'RESOLVED'" class="link-btn" @click="openDisputeAction(row, 'close')">关闭</span>
          </template>
        </SrmTable>
      </div>
    </template>

    <!-- 发送消息 / 公告 -->
    <SrmModal v-model="sendVisible" :title="sendForm.messageType === 'ANNOUNCEMENT' ? '发布公告' : '发送消息'" width="700px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px">
        <div>
          <label class="form-label">接收供应商 ID</label>
          <input
            v-model.number="sendForm.supplierId"
            class="form-input"
            type="number"
            :placeholder="sendForm.messageType === 'ANNOUNCEMENT' ? '留空则群发全部供应商' : '请输入供应商 ID'"
          />
        </div>
        <div>
          <label class="form-label">消息类型</label>
          <select v-model="sendForm.messageType" class="form-input" disabled>
            <option value="MESSAGE">定向消息</option>
            <option value="ANNOUNCEMENT">公告</option>
          </select>
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label"><span class="required">*</span>标题</label>
          <input v-model="sendForm.title" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label"><span class="required">*</span>内容</label>
          <textarea v-model="sendForm.content" class="form-input" rows="5"></textarea>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="sendVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitSend">确认发送</button>
      </template>
    </SrmModal>

    <!-- 消息详情 -->
    <SrmModal v-model="messageDetailVisible" title="消息详情" width="720px">
      <div v-if="messageDetail">
        <div style="display: grid; gap: 10px; margin-bottom: 12px">
          <div><span style="color: #6b7280">标题：</span><strong>{{ messageDetail.title }}</strong></div>
          <div><span style="color: #6b7280">接收供应商：</span>{{ messageDetail.supplierName || '-' }}</div>
          <div><span style="color: #6b7280">发送时间：</span>{{ formatTime(messageDetail.createTime) }}</div>
          <div><span style="color: #6b7280">类型：</span>{{ messageDetail.messageType === 'ANNOUNCEMENT' ? '公告' : '消息' }}</div>
        </div>
        <div style="background: #f9fafb; padding: 12px; border-radius: 6px; white-space: pre-wrap">{{ messageDetail.content }}</div>
        <div v-if="messageDetail.replyContent" style="margin-top: 12px; color: #2563eb">
          <strong>回复：</strong>{{ messageDetail.replyContent }}
          <span style="color: #9ca3af; margin-left: 8px">{{ formatTime(messageDetail.replyTime) }}</span>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="messageDetailVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 回复 -->
    <SrmModal v-model="replyVisible" title="回复消息" width="560px">
      <label class="form-label"><span class="required">*</span>回复内容</label>
      <textarea v-model="replyContent" class="form-input" rows="5"></textarea>
      <template #footer>
        <button class="btn" @click="replyVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitReply">提交回复</button>
      </template>
    </SrmModal>

    <!-- 发起争议 -->
    <SrmModal v-model="disputeCreateVisible" title="发起业务争议" width="700px">
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px">
        <div>
          <label class="form-label"><span class="required">*</span>业务类型</label>
          <select v-model="disputeForm.bizType" class="form-input">
            <option value="ORDER">订单</option>
            <option value="RECEIPT">收货</option>
            <option value="INVOICE">发票</option>
          </select>
        </div>
        <div>
          <label class="form-label">供应商 ID</label>
          <input v-model.number="disputeForm.supplierId" class="form-input" type="number" placeholder="供应商门户账号可留空" />
        </div>
        <div>
          <label class="form-label">业务单据 ID</label>
          <input v-model.number="disputeForm.bizId" class="form-input" type="number" />
        </div>
        <div>
          <label class="form-label">业务单号</label>
          <input v-model="disputeForm.bizNo" class="form-input" />
        </div>
        <div style="grid-column: 1 / -1">
          <label class="form-label"><span class="required">*</span>争议内容</label>
          <textarea v-model="disputeForm.content" class="form-input" rows="4"></textarea>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="disputeCreateVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitDisputeCreate">提交争议</button>
      </template>
    </SrmModal>

    <!-- 争议详情 -->
    <SrmModal v-model="disputeDetailVisible" title="争议详情" width="760px">
      <div v-if="disputeDetail" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px 24px">
        <div><span style="color: #6b7280">争议单号：</span><strong>{{ disputeDetail.disputeNo }}</strong></div>
        <div>
          <span style="color: #6b7280">状态：</span>
          <span class="tag" :class="disputeClass(disputeDetail.status)">{{ disputeText(disputeDetail.status) }}</span>
        </div>
        <div><span style="color: #6b7280">业务类型：</span>{{ bizTypeText(disputeDetail.bizType) }}</div>
        <div><span style="color: #6b7280">业务单号：</span>{{ disputeDetail.bizNo || '-' }}</div>
        <div><span style="color: #6b7280">供应商：</span>{{ disputeDetail.supplierName || disputeDetail.supplierId }}</div>
        <div><span style="color: #6b7280">发起人：</span>{{ disputeDetail.raisedBy || '-' }}</div>
        <div><span style="color: #6b7280">处理人：</span>{{ disputeDetail.handlerId || '-' }}</div>
        <div><span style="color: #6b7280">发起时间：</span>{{ formatTime(disputeDetail.createTime) }}</div>
        <div style="grid-column: 1 / -1"><span style="color: #6b7280">争议内容：</span>{{ disputeDetail.content }}</div>
        <div style="grid-column: 1 / -1"><span style="color: #6b7280">解决方案：</span>{{ disputeDetail.solution || '-' }}</div>
        <div style="grid-column: 1 / -1"><span style="color: #6b7280">备注：</span>{{ disputeDetail.remark || '-' }}</div>
      </div>
      <template #footer>
        <button class="btn" @click="disputeDetailVisible = false">关闭</button>
      </template>
    </SrmModal>

    <!-- 争议处理 -->
    <SrmModal v-model="disputeActionVisible" :title="disputeActionTitle" width="560px">
      <div style="display: grid; gap: 12px">
        <div v-if="disputeAction === 'resolve'">
          <label class="form-label"><span class="required">*</span>解决方案</label>
          <textarea v-model="disputeActionForm.solution" class="form-input" rows="4"></textarea>
        </div>
        <div>
          <label class="form-label">备注</label>
          <textarea v-model="disputeActionForm.remark" class="form-input" rows="3"></textarea>
        </div>
      </div>
      <template #footer>
        <button class="btn" @click="disputeActionVisible = false">取消</button>
        <button class="btn btn-primary" @click="submitDisputeAction">确认提交</button>
      </template>
    </SrmModal>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import SrmModal from '@/components/SrmModal.vue'
import SrmTable from '@/components/SrmTable.vue'

const messageColumns = [
  { prop: 'title', label: '标题' },
  { prop: 'supplierName', label: '接收供应商', width: '160px' },
  { prop: 'messageType', label: '类型', width: '100px' },
  { prop: 'readStatus', label: '状态', width: '90px' },
  { prop: 'createTime', label: '发送时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '150px', className: 'col-actions' },
]

const disputeColumns = [
  { prop: 'disputeNo', label: '争议单号', width: '170px' },
  { prop: 'bizType', label: '业务类型', width: '100px' },
  { prop: 'bizNo', label: '业务单号', width: '150px' },
  { prop: 'supplierName', label: '供应商', width: '150px' },
  { prop: 'content', label: '争议内容' },
  { prop: 'status', label: '状态', width: '100px' },
  { prop: 'createTime', label: '发起时间', width: '150px' },
  { prop: 'actions', label: '操作', width: '150px', className: 'col-actions' },
]

const activeTab = ref('message')

const messageRows = ref([])
const messageTotal = ref(0)
const messageQuery = ref({ page: 1, pageSize: 10, keyword: '', messageType: '', readStatus: '' })
const sendVisible = ref(false)
const sendForm = ref({ messageType: 'MESSAGE', supplierId: null, title: '', content: '' })
const messageDetailVisible = ref(false)
const messageDetail = ref(null)
const replyVisible = ref(false)
const replyContent = ref('')
let currentMessageId = null

const disputeRows = ref([])
const disputeTotal = ref(0)
const disputeQuery = ref({ page: 1, pageSize: 10, keyword: '', bizType: '', status: '' })
const disputeCreateVisible = ref(false)
const disputeForm = ref({ bizType: 'ORDER', supplierId: null, bizId: null, bizNo: '', content: '' })
const disputeDetailVisible = ref(false)
const disputeDetail = ref(null)
const disputeActionVisible = ref(false)
const disputeAction = ref('handle')
const disputeActionForm = ref({ solution: '', remark: '' })
let currentDisputeId = null

const disputeActionTitle = computed(() => ({
  handle: '受理争议',
  resolve: '解决争议',
  close: '关闭争议',
}[disputeAction.value] || '处理争议'))

onMounted(loadMessages)

function switchTab(tab) {
  activeTab.value = tab
  if (tab === 'message') loadMessages()
  else loadDisputes()
}

// ---------------- 消息 ----------------

async function loadMessages() {
  const data = await request.get('/supplier-collab/messages/page', { ...messageQuery.value })
  messageRows.value = data.list || []
  messageTotal.value = data.total || 0
}

function resetMessage() {
  messageQuery.value = { page: 1, pageSize: messageQuery.value.pageSize, keyword: '', messageType: '', readStatus: '' }
  loadMessages()
}

function openSend(messageType) {
  sendForm.value = { messageType, supplierId: null, title: '', content: '' }
  sendVisible.value = true
}

async function submitSend() {
  if (!sendForm.value.title || !sendForm.value.content) {
    message.warning('请填写标题和内容')
    return
  }
  const url = sendForm.value.messageType === 'ANNOUNCEMENT'
    ? '/supplier-collab/messages/announcement'
    : '/supplier-collab/messages'
  const payload = { ...sendForm.value }
  if (!payload.supplierId) delete payload.supplierId
  const data = await request.post(url, payload)
  sendVisible.value = false
  message.success(`已发送 ${data.total || 1} 条消息`)
  loadMessages()
}

async function openMessageDetail(row) {
  messageDetail.value = await request.get(`/supplier-collab/messages/${row.id}`)
  messageDetailVisible.value = true
}

async function markRead(row) {
  await request.post(`/supplier-collab/messages/${row.id}/read`)
  message.success('已标记为已读')
  loadMessages()
}

function openReply(row) {
  currentMessageId = row.id
  replyContent.value = ''
  replyVisible.value = true
}

async function submitReply() {
  if (!replyContent.value.trim()) {
    message.warning('请填写回复内容')
    return
  }
  await request.post(`/supplier-collab/messages/${currentMessageId}/reply`, {
    replyContent: replyContent.value,
  })
  replyVisible.value = false
  message.success('回复已提交')
  loadMessages()
}

// ---------------- 争议 ----------------

async function loadDisputes() {
  const data = await request.get('/supplier-collab/disputes/page', { ...disputeQuery.value })
  disputeRows.value = data.list || []
  disputeTotal.value = data.total || 0
}

function resetDispute() {
  disputeQuery.value = { page: 1, pageSize: disputeQuery.value.pageSize, keyword: '', bizType: '', status: '' }
  loadDisputes()
}

function openDisputeCreate() {
  disputeForm.value = { bizType: 'ORDER', supplierId: null, bizId: null, bizNo: '', content: '' }
  disputeCreateVisible.value = true
}

async function submitDisputeCreate() {
  if (!disputeForm.value.content) {
    message.warning('请填写争议内容')
    return
  }
  const payload = { ...disputeForm.value }
  if (!payload.supplierId) delete payload.supplierId
  if (!payload.bizId) delete payload.bizId
  const data = await request.post('/supplier-collab/disputes', payload)
  disputeCreateVisible.value = false
  message.success('争议已发起：' + data.disputeNo)
  loadDisputes()
}

async function openDisputeDetail(row) {
  disputeDetail.value = await request.get(`/supplier-collab/disputes/${row.id}`)
  disputeDetailVisible.value = true
}

function openDisputeAction(row, action) {
  currentDisputeId = row.id
  disputeAction.value = action
  disputeActionForm.value = { solution: '', remark: '' }
  disputeActionVisible.value = true
}

async function submitDisputeAction() {
  if (disputeAction.value === 'resolve' && !disputeActionForm.value.solution) {
    message.warning('请填写解决方案')
    return
  }
  const payload = { ...disputeActionForm.value }
  if (disputeAction.value !== 'resolve') delete payload.solution
  await request.post(`/supplier-collab/disputes/${currentDisputeId}/${disputeAction.value}`, payload)
  disputeActionVisible.value = false
  message.success('争议状态已更新')
  loadDisputes()
}

function bizTypeText(type) {
  return { ORDER: '订单', RECEIPT: '收货', INVOICE: '发票' }[type] || type || '-'
}

function disputeText(status) {
  return { OPEN: '待受理', PROCESSING: '处理中', RESOLVED: '已解决', CLOSED: '已关闭' }[status] || status || '-'
}

function disputeClass(status) {
  return {
    OPEN: 'tag-orange',
    PROCESSING: 'tag-blue',
    RESOLVED: 'tag-green',
    CLOSED: 'tag-gray',
  }[status] || 'tag-gray'
}

function formatTime(value) {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 19)
}
</script>
