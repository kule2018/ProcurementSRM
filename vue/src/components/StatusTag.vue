<template>
  <span class="tag" :class="tagClass">{{ label }}</span>
</template>

<script setup>
import { computed } from 'vue'
import { useDictStore } from '@/stores/dict'

const props = defineProps({
  group: { type: String, required: true },
  code: { type: String, default: '' },
})

const dict = useDictStore()

const label = computed(() => dict.text(props.group, props.code))

const COLOR_MAP = {
  DRAFT: 'gray',
  APPROVING: 'orange',
  APPROVED: 'blue',
  CONVERTED: 'purple',
  REJECTED: 'red',
  QUOTING: 'blue',
  CLOSED: 'gray',
  AWARDED: 'green',
  FAILED: 'red',
  CANCELLED: 'gray',
  SIGNING: 'orange',
  EFFECTIVE: 'green',
  TERMINATED: 'red',
  VOIDED: 'red',
  TO_SHIP: 'blue',
  PARTIAL: 'orange',
  COMPLETED: 'green',
  QUALIFIED: 'green',
  SUSPENDED: 'orange',
  ELIMINATED: 'red',
  BLACKLIST: 'red',
  STRATEGIC: 'purple',
  CORE: 'blue',
  GENERAL: 'gray',
  ALTERNATE: 'green',
  NOT_EFFECTIVE: 'gray',
  EXPIRING: 'orange',
  EXPIRED: 'red',
}

const tagClass = computed(() => {
  const base = COLOR_MAP[props.code]
  return base ? `tag-${base}` : 'tag-gray'
})
</script>
