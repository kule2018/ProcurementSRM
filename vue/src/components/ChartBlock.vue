<template>
  <div ref="el" :style="{ width: '100%', height: height }"></div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'

const props = defineProps({
  /** chart 配置 JSON：{ type, title, data: [{name, value}] } */
  config: { type: Object, required: true },
  height: { type: String, default: '280px' },
})

const el = ref(null)
let chart = null

function render() {
  if (!el.value) return
  if (!chart) chart = echarts.init(el.value)
  const cfg = props.config || {}
  const data = cfg.data || []

  // 多系列模式：data 为 { categories: [...], series: [{ name, data: [] }] }
  if (cfg.categories && Array.isArray(cfg.series)) {
    const option = {
      title: { text: cfg.title, textStyle: { fontSize: 13, fontWeight: 'normal' } },
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, type: 'scroll' },
      grid: { left: 60, right: 20, top: 40, bottom: 50 },
      xAxis: { type: 'category', data: cfg.categories },
      yAxis: { type: 'value' },
      series: cfg.series.map((s) => ({
        name: s.name,
        type: cfg.type === 'line' ? 'line' : 'bar',
        data: (s.data || []).map((v) => Number(v) || 0),
        smooth: cfg.type === 'line',
        barMaxWidth: 40,
      })),
    }
    chart.setOption(option, true)
    return
  }

  const names = data.map((d) => d.name)
  const values = data.map((d) => Number(d.value) || 0)

  let option
  if (cfg.type === 'line') {
    option = {
      title: { text: cfg.title, textStyle: { fontSize: 13, fontWeight: 'normal' } },
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 20, top: 40, bottom: 30 },
      xAxis: { type: 'category', data: names },
      yAxis: { type: 'value' },
      series: [{ type: 'line', data: values, smooth: true, areaStyle: { opacity: 0.15 } }],
    }
  } else if (cfg.type === 'pie') {
    option = {
      title: { text: cfg.title, textStyle: { fontSize: 13, fontWeight: 'normal' } },
      tooltip: { trigger: 'item' },
      legend: { bottom: 0, type: 'scroll' },
      series: [
        {
          type: 'pie',
          radius: ['40%', '65%'],
          data: data.map((d) => ({ name: d.name, value: Number(d.value) || 0 })),
        },
      ],
    }
  } else {
    option = {
      title: { text: cfg.title, textStyle: { fontSize: 13, fontWeight: 'normal' } },
      tooltip: { trigger: 'axis' },
      grid: { left: 50, right: 20, top: 40, bottom: 30 },
      xAxis: { type: 'category', data: names, axisLabel: { interval: 0, rotate: names.length > 6 ? 30 : 0 } },
      yAxis: { type: 'value' },
      series: [{ type: 'bar', data: values, barMaxWidth: 40 }],
    }
  }

  chart.setOption(option, true)
}

function resize() {
  chart?.resize()
}

onMounted(() => {
  render()
  window.addEventListener('resize', resize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  chart?.dispose()
  chart = null
})

watch(() => props.config, render, { deep: true })
</script>
