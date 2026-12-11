<template>
  <svg
    class="app-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="d" />
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: [String, Number], default: '' },
})

// 统一使用 24x24 线性 SVG 图形，避免菜单的 mdi: 名称被当成文字渲染出来
const P = {
  default: 'M4 4h16v16H4z M8 12h8',
  logo: 'M12 2l9 5v10l-9 5-9-5V7z M12 7l4.5 2.5v5L12 17l-4.5-2.5v-5z',
  star: 'M12 2.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  truck: 'M2.5 6h11v9h-11z M13.5 9.5h4l3.5 3.5V15h-7.5z M7 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M17.5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  box: 'M12 2.5l9 4.5v10l-9 4.5-9-4.5v-10z M3 7l9 4.5L21 7 M12 11.5v10',
  cart: 'M2.5 4h2.2l2.4 10.5h10.2l2.2-7.5H6 M9 19a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 9 19z M17 19a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 17 19z',
  doc: 'M6 2.5h8l4 4v15H6z M14 2.5v5h5 M9 12h6 M9 16h6',
  clip: 'M6 5h12a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a2 2 0 0 1 2-2z M9 3h6v4H9z M8 12h8 M8 16h5',
  todo: 'M5 4h14v17H5z M8 9l1.5 1.5L12 8 M14 9h2 M8 14l1.5 1.5L12 13 M14 14h2 M8 18h8',
  cog: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
  building: 'M3 21V8l6-3 6 3v13 M15 21V11l6 3v7 M2 21h20 M6 11h2 M6 15h2 M11 11h2 M11 15h2',
  chart: 'M3 3v18h18 M7 15l4-4 3 3 5-6 M17 8h2',
  grid: 'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  table: 'M3 4h18v16H3z M3 9h18 M3 14h18 M9 4v16 M15 4v16',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0',
  shield: 'M12 2l8 3v7c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5z M9 12l2 2 4-4',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  folder: 'M3 6h6l2 2h10v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  robot: 'M5 8h14v11H5z M12 3v5 M9 13h.01 M15 13h.01 M9 17h6 M2.5 11h2.5 M19 11h2.5',
  bell: 'M6 16V10a6 6 0 0 1 12 0v6l2 2H4z M10 21h4',
  money: 'M3 6h18v12H3z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M6 9v.01 M18 15v.01',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3 M16 4h3a1 1 0 0 1 1 1v3 M20 16v3a1 1 0 0 1-1 1h-3 M8 20H5a1 1 0 0 1-1-1v-3 M4 12h16',
  phone: 'M7 2h10v20H7z M10 5h4 M11 19h2',
  merge: 'M6 3v6a4 4 0 0 0 4 4h8 M14 9l4 4-4 4 M6 21v-4',
  mail: 'M3 6h18v12H3z M3 7l9 6 9-6',
  login: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5 M14 8l4 4-4 4 M8 12h10',
  warehouse: 'M3 21V9l9-5 9 5v12z M7 21v-8h10v8 M3 9l9 4 9-4',
  home: 'M3 11l9-8 9 8 M5 10v10h14V10 M10 20v-6h4v6',
  chat: 'M4 4h16v12H8l-4 4z M8 9h8 M8 12h5',
  approval: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8 12l3 3 5-6',
  factory: 'M3 21V10l6 4V10l6 4V6h6v15z M7 17h.01 M13 17h.01 M18 17h.01',
  material: 'M13 2L4 14h7l-1 8 9-12h-7z',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.6 M20 4v5h-5',
  upload: 'M12 16V4 M8 8l4-4 4 4 M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
}

// 页面内语义图标名 -> 图形
const SEMANTIC = {
  logo: 'logo', bell: 'bell', notice: 'bell', todo: 'todo',
  home: 'home', approval: 'approval', check: 'approval',
  doc: 'doc', request: 'doc', contract: 'clip', order: 'clip',
  cart: 'cart', box: 'box', receipt: 'box', money: 'money',
  factory: 'factory', material: 'material', truck: 'truck',
  scan: 'scan', chart: 'chart', user: 'user', refresh: 'refresh',
  upload: 'upload',
}

function resolvePath(raw) {
  const n = String(raw || '').trim().toLowerCase()
  const key = n.replace(/^mdi:/, '')
  if (SEMANTIC[key]) return P[SEMANTIC[key]]

  // 按语义分组匹配 mdi 图标名，未知的回退到通用图形
  if (/truck|delivery/.test(key)) return P.truck
  if (/view-dashboard|scoreboard/.test(key)) return P.grid
  if (/chart/.test(key)) return P.chart
  if (/package|inbox/.test(key)) return P.box
  if (/cart/.test(key)) return P.cart
  if (/file-|document|certificate/.test(key)) return P.doc
  if (/clipboard|recognition/.test(key)) return P.clip
  if (/table/.test(key)) return P.table
  if (/shield/.test(key)) return P.shield
  if (/home-account/.test(key)) return P.home
  if (/account|user/.test(key)) return P.user
  if (/message/.test(key)) return P.chat
  if (/email|mail/.test(key)) return P.mail
  if (/warehouse/.test(key)) return P.warehouse
  if (/domain/.test(key)) return P.building
  if (/cellphone|phone/.test(key)) return P.phone
  if (/cog|setting/.test(key)) return P.cog
  if (/folder/.test(key)) return P.folder
  if (/menu/.test(key)) return P.menu
  if (/creation/.test(key)) return P.star
  if (/robot|brain/.test(key)) return P.robot
  if (/cash|finance/.test(key)) return P.money
  if (/text-recognition|scan|ocr/.test(key)) return P.scan
  if (/merge/.test(key)) return P.merge
  if (/login/.test(key)) return P.login
  if (/home/.test(key)) return P.home
  if (/check/.test(key)) return P.approval
  return P.default
}

const d = computed(() => resolvePath(props.name))
</script>

<style scoped>
.app-icon {
  width: 1em;
  height: 1em;
  display: inline-block;
  vertical-align: -0.15em;
  flex-shrink: 0;
}
</style>
