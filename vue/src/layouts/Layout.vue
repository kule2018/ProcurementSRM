<template>
  <div style="height: 100%; display: flex; flex-direction: column">
    <!-- 顶部导航 -->
    <header class="srm-header">
      <div class="srm-logo">
        <AppIcon name="logo" style="width: 20px; height: 20px; color: #2563eb" />
        <span>SRM 采购协同</span>
      </div>

      <nav style="display: flex; flex: 1; overflow-x: auto">
        <div
          v-for="menu in topMenus"
          :key="menu.id"
          class="srm-nav-item"
          :class="{ active: isActive(menu) }"
          @click="handleTopClick(menu)"
        >
          <AppIcon :name="menu.icon" style="width: 16px; height: 16px" />
          <span>{{ menu.name }}</span>
        </div>
      </nav>

      <div style="display: flex; align-items: center; gap: 12px; flex-shrink: 0">
        <!-- 通知铃铛 -->
        <div style="position: relative; cursor: pointer" title="通知中心" @click="router.push('/portal/notice')">
          <AppIcon name="bell" style="width: 17px; height: 17px" />
          <span
            v-if="unreadCount > 0"
            :style="{
              position: 'absolute', top: '-6px', right: '-8px',
              background: '#dc2626', color: '#fff', borderRadius: '9px',
              fontSize: '10px', padding: '0 5px', minWidth: '16px', textAlign: 'center',
              lineHeight: '16px',
            }"
          >
            {{ unreadCount > 99 ? '99+' : unreadCount }}
          </span>
        </div>

        <!-- 待办徽标 -->
        <div style="position: relative; cursor: pointer" title="我的待办" @click="router.push('/portal/todo')">
          <AppIcon name="todo" style="width: 17px; height: 17px" />
          <span
            v-if="todoCount > 0"
            :style="{
              position: 'absolute', top: '-6px', right: '-8px',
              background: '#d97706', color: '#fff', borderRadius: '9px',
              fontSize: '10px', padding: '0 5px', minWidth: '16px', textAlign: 'center',
              lineHeight: '16px',
            }"
          >
            {{ todoCount > 99 ? '99+' : todoCount }}
          </span>
        </div>

        <!-- 用户 -->
        <div style="display: flex; align-items: center; gap: 8px; cursor: pointer" @click="router.push('/portal/profile')">
          <div
            style="
              width: 28px; height: 28px; border-radius: 50%; overflow: hidden;
              background: #2563eb; color: #fff;
              display: flex; align-items: center; justify-content: center;
              font-size: 13px; font-weight: 600;
            "
          >
            <img v-if="store.user?.avatar" :src="store.user.avatar" style="width: 100%; height: 100%; object-fit: cover" alt="" />
            <span v-else>{{ (store.nickname || '?').charAt(0) }}</span>
          </div>
          <span style="color: #6b7280; font-size: 13px">{{ store.nickname }}</span>
        </div>

        <button class="btn btn-sm" @click="handleLogout">退出</button>
      </div>
    </header>

    <!-- 主体 -->
    <div style="flex: 1; display: flex; overflow: hidden">
      <aside v-if="sideMenus.length" class="srm-sidebar">
        <div
          v-for="item in sideMenus"
          :key="item.id"
          class="srm-side-item"
          :class="{ active: route.path === item.path }"
          @click="router.push(item.path)"
        >
          <AppIcon :name="item.icon" style="width: 16px; height: 16px" />
          <span>{{ item.name }}</span>
        </div>
      </aside>

      <main class="srm-content">
        <router-view v-slot="{ Component }">
          <keep-alive>
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import AppIcon from '@/components/AppIcon.vue'
import message from '@/utils/message'
import request from '@/utils/request'

const store = useUserStore()
const route = useRoute()
const router = useRouter()
const menus = ref([])
const unreadCount = ref(0)
const todoCount = ref(0)

onMounted(async () => {
  if (!store.routes.length) {
    try {
      await store.loadRoutes()
    } catch {
      // 路由拉取失败时留空即可
    }
  }
  menus.value = store.routes
  refreshBadges()
  // 每 60 秒刷新一次未读数与待办数
  timer = window.setInterval(refreshBadges, 60000)
})

let timer = null
onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
})

/** 顶部一级导航：parentId = 0 的菜单 */
const topMenus = computed(() => menus.value.filter((m) => m.type === 1 || !m.parentId))

/**
 * 当前应高亮的一级菜单，全局只允许一个。
 * 菜单里 /portal/todo 等页面挂在「工作台」下，但路径又以 /portal 开头，
 * 若每个菜单各自用前缀判断，「工作台」和「用户前台」会同时高亮，
 * 两条相邻的 border-bottom 就连成一条长线。
 * 优先按「子菜单精确命中」判定，其次才按最长路径前缀匹配。
 */
const activeTopId = computed(() => {
  const list = topMenus.value
  const path = route.path

  const exact = list.find((m) => (m.children || []).some((c) => c.path === path))
  if (exact) return exact.id

  const matched = list
    .filter((m) => m.path && (path === m.path || path.startsWith(m.path + '/')))
    .sort((a, b) => (b.path?.length || 0) - (a.path?.length || 0))
  return matched[0]?.id ?? null
})

/** 左侧二级菜单：当前一级导航下的子菜单 */
const sideMenus = computed(() => {
  const current = topMenus.value.find((m) => isActive(m))
  if (!current) return []
  const children = (current.children || []).filter((c) => c.visible !== 0)
  return children
})

async function refreshBadges() {
  try {
    const [cnt, todo] = await Promise.all([
      request.get('/portal/notification/unread-count'),
      request.get('/portal/todo'),
    ])
    unreadCount.value = cnt.count || 0
    todoCount.value = (todo.todos || []).filter((t) => t.canHandle).length
  } catch {
    // 徽标刷新失败不打扰用户
  }
}

function isActive(menu) {
  return menu.id === activeTopId.value
}

function handleTopClick(menu) {
  const children = (menu.children || []).filter((c) => c.visible !== 0)
  if (children.length) {
    router.push(children[0].path)
  } else if (menu.path) {
    router.push(menu.path)
  }
}

async function handleLogout() {
  await store.logout()
  message.success('已退出登录')
  router.push('/login')
}
</script>
