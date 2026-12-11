<template>
  <div class="ai-layout" style="height: 100%">
    <!-- 会话列表 -->
    <aside class="ai-sidebar">
      <div style="padding: 14px 16px; border-bottom: 1px solid #e5e7eb">
        <button class="btn btn-primary" style="width: 100%" @click="newSession">＋ 新建会话</button>
      </div>
      <div style="flex: 1; overflow-y: auto; padding: 8px">
        <div
          v-for="s in sessions"
          :key="s.id"
          class="srm-side-item"
          :class="{ active: s.id === sessionId }"
          style="border-left: none; border-radius: 6px; margin-bottom: 2px"
          @click="selectSession(s.id)"
        >
          <span style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
            {{ s.title }}
          </span>
          <span
            style="color: #9ca3af; font-size: 12px"
            @click.stop="removeSession(s.id)"
          >✕</span>
        </div>
        <div v-if="!sessions.length" style="padding: 20px; text-align: center; color: #9ca3af; font-size: 12px">
          还没有会话
        </div>
      </div>
      <!-- 会话质量（E5） -->
      <div
        v-if="sessionId && quality.total"
        style="padding: 12px 16px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280"
      >
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px">
          <span style="font-weight: 600; color: #374151">会话质量</span>
          <span>{{ quality.avgScore ?? '-' }} 分</span>
        </div>
        <div>{{ quality.total }} 轮 · 低分 {{ quality.poorCount }} 轮</div>
        <div v-if="quality.issueBreakdown && quality.issueBreakdown.length" style="margin-top: 6px">
          <span
            v-for="it in quality.issueBreakdown.slice(0, 3)"
            :key="it.type"
            style="display: inline-block; margin: 2px 4px 0 0; padding: 1px 6px; background: #f3f4f6; border-radius: 8px"
          >{{ issueLabel(it.type) }} ×{{ it.count }}</span>
        </div>
      </div>
    </aside>

    <!-- 对话主区 -->
    <div class="ai-main">
      <div ref="scrollBox" class="ai-scroll">
        <div style="max-width: 900px; margin: 0 auto">
          <!-- 欢迎语 -->
          <div v-if="!messages.length" style="text-align: center; padding: 60px 20px; color: #6b7280">
            <div style="font-size: 40px; margin-bottom: 12px">🤖</div>
            <div style="font-size: 18px; font-weight: 600; color: #374151; margin-bottom: 8px">
              我是 SRM 采购多 Agent 助手
            </div>
            <div style="font-size: 13px; line-height: 2">
              一位调度主管 + 五位领域专家，会按需派工、查真实数据、给你结论。<br />
              涉及写操作时，我会先生成待确认卡片，你点「确认执行」后才会真正生效。
            </div>

            <div style="margin-top: 28px; display: flex; flex-wrap: wrap; gap: 10px; justify-content: center">
              <button
                v-for="q in quickQuestions"
                :key="q"
                class="btn"
                style="max-width: 260px; height: auto; padding: 8px 14px; text-align: left"
                @click="ask(q)"
              >
                {{ q }}
              </button>
            </div>
          </div>

          <!-- 消息列表 -->
          <div v-for="(m, i) in messages" :key="i" style="margin-bottom: 22px">
            <!-- 用户 -->
            <div v-if="m.role === 'user'" style="display: flex; justify-content: flex-end">
              <div class="ai-bubble-user">{{ m.content }}</div>
            </div>

            <!-- 助手 -->
            <div v-else>
              <div style="display: flex; gap: 10px">
                <div
                  style="
                    width: 30px;
                    height: 30px;
                    border-radius: 8px;
                    background: #2563eb;
                    color: #fff;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 15px;
                    flex-shrink: 0;
                  "
                >
                  🤖
                </div>
                <div style="flex: 1; min-width: 0">
                  <!-- 执行轨迹 -->
                  <div v-if="m.trace?.length" style="margin-bottom: 8px">
                    <details>
                      <summary
                        style="cursor: pointer; font-size: 12px; color: #6b7280; user-select: none"
                      >
                        执行轨迹（{{ m.trace.length }} 步）
                      </summary>
                      <div style="margin-top: 6px; padding-left: 4px">
                        <div
                          v-for="(t, ti) in m.trace"
                          :key="ti"
                          class="ai-timeline-item"
                        >
                          <template v-if="t.type === 'route'">
                            → 派给 <strong>{{ t.payload.expertName }}</strong>
                            <span v-if="t.payload.reason">（{{ t.payload.reason }}）</span>
                          </template>
                          <template v-else-if="t.type === 'tool_start'">
                            🔧 {{ t.payload.toolName }}
                            <span style="color: #9ca3af">调用中…</span>
                          </template>
                          <template v-else-if="t.type === 'tool_end'">
                            ✓ {{ t.payload.toolName }} 完成
                          </template>
                          <template v-else-if="t.type === 'confirm'">
                            ⚠️ 待确认卡片：{{ t.payload.title }}
                          </template>
                        </div>
                      </div>
                    </details>
                  </div>

                  <!-- 正文 -->
                  <div class="ai-bubble-bot">
                    <div class="md-body" v-html="renderedContent(m)"></div>

                    <!-- 图表 -->
                    <div v-for="(c, ci) in chartsOf(m)" :key="ci" style="margin-top: 10px">
                      <ChartBlock :config="c" />
                    </div>

                    <!-- 待确认卡片 -->
                    <ConfirmCard
                      v-for="card in cardsOf(m)"
                      :key="card.id"
                      :card="card"
                      :loading="actionLoading === card.id"
                      @confirm="handleConfirm"
                      @cancel="handleCancel"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 正在输入 -->
          <div v-if="streaming" style="display: flex; gap: 10px">
            <div
              style="
                width: 30px;
                height: 30px;
                border-radius: 8px;
                background: #2563eb;
                color: #fff;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 15px;
              "
            >
              🤖
            </div>
            <div class="ai-bubble-bot" style="color: #6b7280; font-size: 13px">
              <span class="cursor-blink">{{ streamingText || '正在思考…' }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 输入区 -->
      <div class="ai-input-area">
        <div style="max-width: 900px; margin: 0 auto; display: flex; gap: 10px; align-items: flex-end">
          <textarea
            v-model="question"
            class="form-input"
            style="flex: 1; min-height: 44px; max-height: 140px"
            placeholder="问点业务上的事，例如：已截止的询价里综合得分最高的是哪家？"
            @keydown.enter.exact.prevent="ask()"
          ></textarea>
          <button class="btn btn-primary" style="height: 44px" :disabled="streaming || !question.trim()" @click="ask()">
            {{ streaming ? '生成中…' : '发送' }}
          </button>
          <button v-if="streaming" class="btn" style="height: 44px" @click="stopStream">停止</button>
        </div>
        <div style="max-width: 900px; margin: 6px auto 0; font-size: 12px; color: #9ca3af">
          Enter 发送 · Shift+Enter 换行 · 写操作需在卡片上二次确认
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import MarkdownIt from 'markdown-it'
import { streamChat, aiRequest } from '@/utils/ai'
import message from '@/utils/message'
import ChartBlock from '@/components/ChartBlock.vue'
import ConfirmCard from '@/components/ConfirmCard.vue'

const md = new MarkdownIt({ html: false, breaks: true, linkify: true })

const quickQuestions = [
  '有哪些待审批的采购申请？',
  '已截止的询价里综合得分最高的是哪家？',
  '统计一下询价单的状态分布',
  '帮我查一下核心供应商有哪些',
  '帮我把 RFQ2026120100003 定标给得分最高的那家',
]

const sessions = ref([])
const sessionId = ref(0)
const messages = ref([])
const question = ref('')
const streaming = ref(false)
const streamingText = ref('')
const actionLoading = ref(0)
const scrollBox = ref(null)
const quality = ref({ total: 0, avgScore: null, poorCount: 0, issueBreakdown: [] })

const issueLabel = (type) => ({
  TOOL_ERROR: '工具报错',
  HALLUCINATED_DATA: '疑似编造数据',
  EMPTY_ANSWER: '空回答',
  EMPTY_RESULT: '查询结果为空',
  TRUNCATED_RESULT: '结果被截断',
  NO_NUMBER: '缺关键数字',
}[type] || type)
let controller = null

// 待确认卡片按消息 id 归集
const actionMap = ref({})

onMounted(async () => {
  await loadSessions()
})

async function loadSessions() {
  try {
    sessions.value = await aiRequest.get('/api/ai/sessions')
    if (sessions.value.length && !sessionId.value) {
      await selectSession(sessions.value[0].id)
    }
  } catch {
    // AI 服务未启动时静默
  }
}

async function loadQuality(id) {
  try {
    quality.value = await aiRequest.get(`/api/ai/sessions/${id}/quality`)
  } catch {
    quality.value = { total: 0, avgScore: null, poorCount: 0, issueBreakdown: [] }
  }
}

function resetQuality() {
  quality.value = { total: 0, avgScore: null, poorCount: 0, issueBreakdown: [] }
}

async function newSession() {
  const data = await aiRequest.post('/api/ai/sessions')
  sessionId.value = data.id
  messages.value = []
  actionMap.value = {}
  resetQuality()
  await loadSessions()
}

async function selectSession(id) {
  sessionId.value = id
  const rows = await aiRequest.get(`/api/ai/sessions/${id}/messages`)
  messages.value = rows.map((r) => ({
    role: r.role,
    content: r.content,
    trace: r.trace || [],
  }))
  await loadActions(id)
  await loadQuality(id)
  scrollToBottom()
}

async function loadActions(id) {
  try {
    const actions = await aiRequest.get(`/api/ai/actions?sessionId=${id}`)
    const map = {}
    actions.forEach((a) => {
      map[a.messageId] = map[a.messageId] || []
      map[a.messageId].push(a)
    })
    actionMap.value = map
  } catch {
    actionMap.value = {}
  }
}

function cardsOf(m) {
  return m.cards || []
}

/** 从正文里抽出 ```chart 代码块，返回 ECharts 配置 */
function chartsOf(m) {
  const out = []
  const re = /```chart\s*([\s\S]*?)```/g
  let match
  const raw = m.rawContent ?? m.content ?? ''
  while ((match = re.exec(raw)) !== null) {
    try {
      const cfg = JSON.parse(match[1].trim())
      if (cfg && Array.isArray(cfg.data) && cfg.data.length) {
        out.push(cfg)
      }
    } catch {
      // 解析失败的 chart 块忽略
    }
  }
  return out
}

function renderMarkdown(text) {
  if (!text) return ''
  const withoutChart = text.replace(/```chart\s*[\s\S]*?```/g, '')
  return md.render(withoutChart)
}

function renderedContent(m) {
  return renderMarkdown(m.rawContent ?? m.content ?? '')
}

function scrollToBottom() {
  nextTick(() => {
    if (scrollBox.value) {
      scrollBox.value.scrollTop = scrollBox.value.scrollHeight
    }
  })
}

async function ask(text) {
  const q = (text ?? question.value).trim()
  if (!q || streaming.value) return
  question.value = ''

  messages.value.push({ role: 'user', content: q })
  scrollToBottom()

  streaming.value = true
  streamingText.value = ''

  let assistant = { role: 'assistant', content: '', rawContent: '', trace: [] }
  messages.value.push(assistant)

  controller = await streamChat({
    sessionId: sessionId.value,
    question: q,
    onEvent: (event) => {
      if (event.type === 'session') {
        sessionId.value = event.sessionId
        loadSessions()
      } else if (event.type === 'token') {
        assistant.rawContent += event.content
        assistant.content = renderMarkdown(assistant.rawContent)
        streamingText.value = '正在生成…'
        scrollToBottom()
      } else if (event.type === 'route') {
        assistant.trace.push(event)
        streamingText.value = `正在咨询${event.expertName}…`
        scrollToBottom()
      } else if (event.type === 'tool_start') {
        assistant.trace.push(event)
        streamingText.value = `正在查询：${event.toolName}`
        scrollToBottom()
      } else if (event.type === 'tool_end') {
        assistant.trace.push(event)
        scrollToBottom()
      } else if (event.type === 'confirm') {
        assistant.trace.push(event)
        scrollToBottom()
      } else if (event.type === 'error') {
        assistant.content = `<p style="color:#dc2626">${event.content}</p>`
      }
    },
    onError: (err) => {
      assistant.content = `<p style="color:#dc2626">${err}</p>`
      message.error(err)
    },
    onDone: async () => {
      streaming.value = false
      streamingText.value = ''
      await loadSessions()
      await loadActions(sessionId.value)
      await loadQuality(sessionId.value)
      // 把卡片挂到最新的助手消息上
      const actions = await aiRequest.get(`/api/ai/actions?sessionId=${sessionId.value}`)
      const pending = actions.filter((a) => a.status === 0 || a.status === 1)
      if (pending.length) {
        const last = messages.value[messages.value.length - 1]
        last.cards = pending
      }
      scrollToBottom()
    },
  })
}

function stopStream() {
  controller?.abort()
  streaming.value = false
  streamingText.value = ''
}

async function handleConfirm(card) {
  actionLoading.value = card.id
  try {
    const token = localStorage.getItem('srm_token') || ''
    const resp = await fetch(`/ai-api/api/ai/actions/${card.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ actionId: card.id, token }),
    })
    const body = await resp.json()
    if (body.code === 200) {
      message.success(body.message || '执行成功')
    } else {
      message.error(body.message || '执行失败')
    }
    await loadActions(sessionId.value)
    const last = messages.value[messages.value.length - 1]
    if (last) last.cards = []
    await loadActions(sessionId.value)
    const actions = await aiRequest.get(`/api/ai/actions?sessionId=${sessionId.value}`)
    if (last) last.cards = actions.filter((a) => a.status === 0 || a.status === 1 || a.status === 3)
  } catch (e) {
    message.error(e.message || '执行失败')
  } finally {
    actionLoading.value = 0
  }
}

async function handleCancel(card) {
  try {
    const resp = await fetch(`/ai-api/api/ai/actions/${card.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${localStorage.getItem('srm_token') || ''}` },
    })
    const body = await resp.json()
    if (body.code === 200) message.success(body.message || '已取消')
    else message.error(body.message || '取消失败')
    await loadActions(sessionId.value)
  } catch (e) {
    message.error(e.message || '取消失败')
  }
}

async function removeSession(id) {
  await aiRequest.delete(`/api/ai/sessions/${id}`)
  if (id === sessionId.value) {
    sessionId.value = 0
    messages.value = []
    actionMap.value = {}
  }
  await loadSessions()
}
</script>
