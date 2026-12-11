<template>
  <div>
    <div class="srm-card" style="padding: 16px; margin-bottom: 16px">
      <div class="card-header"><span class="card-title">上传文件</span></div>
      <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 12px">
        <input ref="fileInput" type="file" class="form-input" style="max-width: 320px" @change="onPick" />
        <button class="btn btn-primary" :disabled="!picked || uploading" @click="doUpload">
          <AppIcon name="upload" style="width: 14px; height: 14px" />
          {{ uploading ? '上传中…' : '上传' }}
        </button>
        <button class="btn" @click="load">
          <AppIcon name="refresh" style="width: 14px; height: 14px" /> 刷新
        </button>
        <span v-if="picked" style="color: #6b7280; font-size: 13px">{{ picked.name }}</span>
      </div>
      <div v-if="tip" style="margin-top: 10px; font-size: 13px" :style="{ color: tipError ? '#dc2626' : '#059669' }">{{ tip }}</div>
    </div>

    <div class="srm-card">
      <div class="card-header"><span class="card-title">已上传文件（{{ files.length }}）</span></div>
      <table class="srm-table">
        <thead>
          <tr>
            <th>文件名</th>
            <th style="width: 130px">大小</th>
            <th style="width: 190px">上传时间</th>
            <th style="width: 130px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="f in files" :key="f.path">
            <td>{{ f.fileName }}</td>
            <td>{{ formatSize(f.size) }}</td>
            <td>{{ formatTime(f.uploadTime) }}</td>
            <td><a :href="f.path" target="_blank" rel="noopener" class="link-btn">打开 / 下载</a></td>
          </tr>
          <tr v-if="!files.length">
            <td colspan="4" style="text-align: center; color: #9ca3af; padding: 24px">暂无文件，先上传一个吧</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import request from '@/utils/request'
import message from '@/utils/message'
import AppIcon from '@/components/AppIcon.vue'

const files = ref([])
const picked = ref(null)
const uploading = ref(false)
const tip = ref('')
const tipError = ref(false)
const fileInput = ref(null)

onMounted(load)

async function load() {
  try {
    const data = await request.get('/system/file/list')
    // 后端返回数组；若结构异常也不让页面崩
    files.value = Array.isArray(data) ? data : []
  } catch (e) {
    tipError.value = true
    tip.value = e?.message || '加载文件列表失败'
  }
}

function onPick(e) {
  picked.value = e.target.files?.[0] || null
  tip.value = ''
}

async function doUpload() {
  if (!picked.value) return
  uploading.value = true
  tipError.value = false
  try {
    const form = new FormData()
    form.append('file', picked.value)
    const data = await request.post('/system/file/upload', form)
    tip.value = `上传成功：${data?.originalName || picked.value.name}`
    message.success('上传成功')
    picked.value = null
    if (fileInput.value) fileInput.value.value = ''
    await load()
  } catch (e) {
    tipError.value = true
    tip.value = e?.message || '上传失败'
    message.error(tip.value)
  } finally {
    uploading.value = false
  }
}

function formatSize(v) {
  const n = Number(v) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}
</script>
