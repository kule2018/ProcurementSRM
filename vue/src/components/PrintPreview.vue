<template>
  <SrmModal v-model="visible" :title="title" width="820px">
    <div v-if="data" class="print-preview">
      <div class="print-head">
        <div class="print-title">{{ title }}</div>
        <div class="print-meta">
          <span>单据编号：{{ data.docNo }}</span>
          <span>打印时间：{{ formatTime(new Date()) }}</span>
        </div>
      </div>

      <table class="print-info">
        <tbody>
          <tr v-for="(row, i) in infoRows" :key="i">
            <template v-for="(cell, j) in row" :key="j">
              <th>{{ cell.label }}</th>
              <td>{{ cell.value }}</td>
            </template>
          </tr>
        </tbody>
      </table>

      <table class="srm-table" style="margin-top: 12px">
        <thead>
          <tr>
            <th style="width: 45px">#</th>
            <th>物料编码</th>
            <th>物料名称</th>
            <th>规格</th>
            <th style="width: 70px">单位</th>
            <th style="width: 80px">数量</th>
            <th style="width: 90px">单价</th>
            <th style="width: 100px">金额</th>
            <th style="width: 100px">交期</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(it, i) in items" :key="i">
            <td>{{ i + 1 }}</td>
            <td>{{ it.materialCode }}</td>
            <td>{{ it.materialName }}</td>
            <td>{{ it.spec }}</td>
            <td>{{ it.unit }}</td>
            <td>{{ it.quantity }}</td>
            <td>{{ money(it.price) }}</td>
            <td>{{ money(it.lineAmount) }}</td>
            <td>{{ fmtDate(it.deliveryDate || it.requireDate) }}</td>
          </tr>
          <tr v-if="!items.length">
            <td colspan="9" style="text-align: center; color: #9ca3af">无明细</td>
          </tr>
        </tbody>
      </table>

      <div style="display: flex; justify-content: flex-end; margin-top: 10px; font-size: 13px">
        <div>
          合计金额：
          <strong style="font-size: 16px; color: #dc2626">{{ money(total) }}</strong>
        </div>
      </div>

      <div v-if="remark" style="margin-top: 12px; font-size: 13px">
        <span style="color: #6b7280">备注：</span>{{ remark }}
      </div>

      <div class="print-sign">
        <div>制单人：{{ data.createdBy || '-' }}</div>
        <div>审核人：{{ data.approvedBy || '-' }}</div>
        <div>供应商确认：________________</div>
      </div>
    </div>

    <template #footer>
      <button class="btn" @click="visible = false">关闭</button>
      <button class="btn btn-primary" @click="doPrint">打印</button>
    </template>
  </SrmModal>
</template>

<script setup>
import { computed } from 'vue'
import SrmModal from '@/components/SrmModal.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 打印数据：{ docNo, rows: [{label,value}...], items: [], total, remark, createdBy, approvedBy } */
  data: { type: Object, default: null },
  title: { type: String, default: '打印预览' },
})

const emit = defineEmits(['update:modelValue'])

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})

const items = computed(() => props.data?.items || [])
const total = computed(
  () =>
    props.data?.total ??
    items.value.reduce((s, it) => s + Number(it.lineAmount || 0), 0),
)
const remark = computed(() => props.data?.remark || '')

/** infoRows: 把扁平的 rows 两两分组，方便两列表格排版 */
const infoRows = computed(() => {
  const rows = props.data?.rows || []
  const out = []
  for (let i = 0; i < rows.length; i += 2) {
    out.push(rows.slice(i, i + 2))
  }
  return out
})

function doPrint() {
  window.print()
}

function money(v) {
  return `¥ ${Number(v || 0).toFixed(2)}`
}

function fmtDate(v) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}
</script>
