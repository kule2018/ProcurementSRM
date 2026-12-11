<template>
  <Teleport to="body">
    <div v-if="modelValue" class="modal-mask" @click.self="handleClose">
      <div class="modal-body" :style="{ maxWidth: width }">
        <div class="modal-header">
          <span>{{ title }}</span>
          <span style="cursor: pointer; color: #9ca3af" @click="handleClose">✕</span>
        </div>
        <div class="modal-content">
          <slot />
        </div>
        <div class="modal-footer">
          <slot name="footer">
            <button class="btn" @click="handleClose">关闭</button>
          </slot>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  width: { type: String, default: '900px' },
})
const emit = defineEmits(['update:modelValue'])
function handleClose() {
  emit('update:modelValue', false)
}
</script>
