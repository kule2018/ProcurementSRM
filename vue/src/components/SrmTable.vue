<template>
  <div>
    <table class="srm-table">
      <thead>
        <tr>
          <th v-for="col in columns" :key="col.prop" :style="col.width ? { width: col.width } : {}">
            {{ col.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row.id ?? index">
          <td v-for="col in columns" :key="col.prop" :class="col.className">
            <slot :name="col.prop" :row="row" :index="index">{{ row[col.prop] ?? '-' }}</slot>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="columns.length" style="text-align: center; color: #9ca3af; padding: 32px">
            暂无数据
          </td>
        </tr>
      </tbody>
    </table>

    <div v-if="total > 0" class="pagination">
      <span>共 {{ total }} 条</span>
      <select class="form-input" style="width: 90px; height: 28px" @change="$emit('update:pageSize', Number($event.target.value))">
        <option :value="10">10条/页</option>
        <option :value="20">20条/页</option>
        <option :value="50">50条/页</option>
      </select>
      <button class="btn btn-sm" :disabled="page <= 1" @click="$emit('update:page', page - 1)">上一页</button>
      <span
        style="background: #2563eb; color: #fff; border-radius: 4px; padding: 3px 9px; font-size: 12px"
      >
        {{ page }}
      </span>
      <button class="btn btn-sm" :disabled="page * pageSize >= total" @click="$emit('update:page', page + 1)">
        下一页
      </button>
    </div>
  </div>
</template>

<script setup>
defineProps({
  columns: { type: Array, required: true },
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  page: { type: Number, default: 1 },
  pageSize: { type: Number, default: 10 },
})
defineEmits(['update:page', 'update:pageSize'])
</script>
