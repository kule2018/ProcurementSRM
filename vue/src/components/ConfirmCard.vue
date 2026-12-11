<template>
  <div class="ai-confirm-card">
    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">
      <span style="font-size: 15px">⚠️</span>
      <strong style="font-size: 13px">{{ card.title }}</strong>
    </div>
    <div style="font-size: 13px; color: #78350f; line-height: 1.7">{{ card.summary }}</div>

    <div v-if="status !== 0" style="margin-top: 8px; font-size: 12px" :style="{ color: statusColor }">
      {{ statusText }}
    </div>

    <div v-if="status === 0" style="margin-top: 10px; display: flex; gap: 8px">
      <button class="btn btn-primary btn-sm" :disabled="loading" @click="$emit('confirm', card)">
        {{ loading ? '执行中…' : '确认执行' }}
      </button>
      <button class="btn btn-sm" :disabled="loading" @click="$emit('cancel', card)">取消</button>
      <span style="font-size: 12px; color: #92400e; align-self: center">
        确认前不会改动任何业务数据
      </span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  card: { type: Object, required: true },
  loading: { type: Boolean, default: false },
})

const status = computed(() => props.card.status ?? 0)

const statusText = computed(() => {
  const map = { 1: '✓ 已执行', 2: '已取消', 3: '执行失败', 4: '执行中' }
  return map[status.value] || ''
})

const statusColor = computed(() => {
  const map = { 1: '#059669', 2: '#6b7280', 3: '#dc2626', 4: '#ea580c' }
  return map[status.value] || '#6b7280'
})

defineEmits(['confirm', 'cancel'])
</script>
