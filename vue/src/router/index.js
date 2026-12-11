import { createRouter, createWebHashHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'
import Layout from '@/layouts/Layout.vue'

/**
 * 路由：登录页 + 布局容器是静态路由；
 * 业务页面由后端菜单动态下发，通过 registerDynamicRoutes() 动态注册，
 * 这样后端新增菜单后前端无需改代码即可打开。
 */
const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue'),
    meta: { public: true },
  },
  {
    path: '/',
    name: 'Root',
    component: Layout,
    redirect: '/ai/chat',
    children: [
      {
        path: 'ai/chat',
        name: 'AiChat',
        component: () => import('@/views/ai/Chat.vue'),
        meta: { title: 'AI 对话' },
      },
      {
        path: 'supplier/list',
        name: 'SupplierList',
        component: () => import('@/views/supplier/List.vue'),
        meta: { title: '供应商档案' },
      },
      {
        path: 'material/list',
        name: 'MaterialList',
        component: () => import('@/views/material/List.vue'),
        meta: { title: '物料档案' },
      },
      {
        path: 'material/price',
        name: 'PriceList',
        component: () => import('@/views/material/Price.vue'),
        meta: { title: '采购价目表' },
      },
      {
        path: 'sourcing/request',
        name: 'RequestList',
        component: () => import('@/views/sourcing/Request.vue'),
        meta: { title: '采购申请' },
      },
      {
        path: 'sourcing/inquiry',
        name: 'InquiryList',
        component: () => import('@/views/sourcing/Inquiry.vue'),
        meta: { title: '询价管理' },
      },
      {
        path: 'contract/list',
        name: 'ContractList',
        component: () => import('@/views/contract/List.vue'),
        meta: { title: '合同台账' },
      },
      {
        path: 'order/list',
        name: 'OrderList',
        component: () => import('@/views/order/List.vue'),
        meta: { title: '订单台账' },
      },
      {
        path: 'receipt/list',
        name: 'ReceiptList',
        component: () => import('@/views/receipt/List.vue'),
        meta: { title: '收货台账' },
      },
      {
        path: 'system/user',
        name: 'SystemUser',
        component: () => import('@/views/system/User.vue'),
        meta: { title: '用户管理' },
      },
      {
        path: 'system/role',
        name: 'SystemRole',
        component: () => import('@/views/system/Role.vue'),
        meta: { title: '角色管理' },
      },
      {
        path: 'system/menu',
        name: 'SystemMenu',
        component: () => import('@/views/system/Menu.vue'),
        meta: { title: '菜单管理' },
      },
      {
        path: 'system/dept',
        name: 'SystemDept',
        component: () => import('@/views/system/Dept.vue'),
        meta: { title: '部门管理' },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/ai/chat' },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

router.beforeEach(async (to, from, next) => {
  const store = useUserStore()

  if (to.meta.public) {
    next()
    return
  }

  if (!store.isLogin) {
    next('/login')
    return
  }

  // 首次进入或权限未加载时，先拉权限与动态路由
  if (!store.permissions.length || !store.routes.length) {
    try {
      if (!store.permissions.length) await store.loadProfile()
      if (!store.routes.length) await store.loadRoutes()
    } catch {
      next('/login')
      return
    }
  }

  next()
})

export default router
