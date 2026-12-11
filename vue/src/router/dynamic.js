/**
 * 动态路由注册（独立模块，避免 router ↔ store 循环依赖）。
 *
 * 后端菜单接口下发 component 相对 views 的路径（如 'portal/Home'），
 * 这里用 import.meta.glob 预先收集页面组件并注册到根 Layout 下。
 */
const modules = import.meta.glob('../views/**/*.vue')

/** 已注册的路径，避免重复注册 */
const registered = new Set()

export async function registerDynamicRoutes(router, menuRoutes) {
  const added = []

  const walk = (list) => {
    for (const item of list || []) {
      // 一级菜单是目录：递归处理子菜单
      if (item.children && item.children.length) {
        walk(item.children)
        continue
      }
      if (item.type === 1 && !item.component) continue

      const compPath = item.component ? `../views/${item.component}.vue` : ''
      const loader = compPath ? modules[compPath] : null
      if (!loader) continue

      const fullPath = (item.path || '').replace(/^\//, '')
      if (!fullPath) continue
      if (registered.has(fullPath)) continue

      router.addRoute('Root', {
        path: fullPath,
        name: `Dyn_${fullPath.replace(/\//g, '_')}`,
        component: loader,
        meta: { title: item.name || '', dynamic: true },
      })
      registered.add(fullPath)
      added.push(fullPath)
    }
  }

  walk(menuRoutes || [])
  return added
}
