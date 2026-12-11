<template>
  <div>
    <div style="display: grid; grid-template-columns: 320px 1fr; gap: 16px; align-items: start">
      <!-- 左：个人信息卡 -->
      <div class="srm-card">
        <div style="display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 8px 0">
          <div
            style="
              width: 84px; height: 84px; border-radius: 50%;
              background: #2563eb; color: #fff;
              display: flex; align-items: center; justify-content: center;
              font-size: 30px; font-weight: 600; overflow: hidden;
            "
          >
            <img
              v-if="profile?.avatar"
              :src="profile.avatar"
              style="width: 100%; height: 100%; object-fit: cover"
              alt="头像"
            />
            <span v-else>{{ (profile?.nickname || '?').charAt(0) }}</span>
          </div>
          <div style="text-align: center">
            <div style="font-size: 17px; font-weight: 600">{{ profile?.nickname }}</div>
            <div style="color: #6b7280; font-size: 12px; margin-top: 3px">{{ profile?.username }}</div>
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: center">
            <span v-for="r in center?.roles || []" :key="r" class="tag" style="background: #eff6ff; color: #2563eb">
              {{ r }}
            </span>
          </div>
          <div style="width: 100%; border-top: 1px solid #f3f4f6; margin: 4px 0"></div>
          <div style="width: 100%; font-size: 12px; color: #6b7280; line-height: 2">
            <div>所属部门：{{ deptName }}</div>
            <div>手机号：{{ profile?.phone || '未填写' }}</div>
            <div>邮箱：{{ profile?.email || '未填写' }}</div>
            <div>最后登录：{{ formatTime(profile?.lastLoginAt) }}</div>
          </div>
        </div>
      </div>

      <!-- 右：标签页 -->
      <div class="srm-card">
        <div class="tabs">
          <button
            v-for="t in tabs"
            :key="t.key"
            class="tab"
            :class="{ active: activeTab === t.key }"
            @click="activeTab = t.key"
          >
            {{ t.name }}
          </button>
        </div>

        <!-- 基本资料 -->
        <div v-if="activeTab === 'profile'" style="padding: 16px 0">
          <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px">
            <div class="form-item">
              <label>姓名</label>
              <input v-model="form.nickname" class="form-input" placeholder="请输入姓名" />
            </div>
            <div class="form-item">
              <label>手机号</label>
              <input v-model="form.phone" class="form-input" placeholder="请输入手机号" />
            </div>
            <div class="form-item">
              <label>邮箱</label>
              <input v-model="form.email" class="form-input" placeholder="请输入邮箱" />
            </div>
            <div class="form-item">
              <label>头像地址</label>
              <input v-model="form.avatar" class="form-input" placeholder="图片 URL" />
            </div>
          </div>
          <div style="margin-top: 14px; display: flex; gap: 10px">
            <button class="btn btn-primary" @click="saveProfile">保存资料</button>
            <button class="btn" @click="load">重置</button>
          </div>
        </div>

        <!-- 修改密码 -->
        <div v-if="activeTab === 'password'" style="padding: 16px 0; max-width: 420px">
          <div class="form-item">
            <label>原密码</label>
            <input v-model="pwd.oldPassword" type="password" class="form-input" placeholder="请输入原密码" />
          </div>
          <div class="form-item">
            <label>新密码</label>
            <input v-model="pwd.newPassword" type="password" class="form-input" placeholder="至少 6 位，含字母和数字" />
          </div>
          <div class="form-item">
            <label>确认新密码</label>
            <input v-model="pwd.confirmPassword" type="password" class="form-input" placeholder="再次输入新密码" />
          </div>
          <div style="margin-top: 14px">
            <button class="btn btn-primary" @click="changePassword">修改密码</button>
          </div>
        </div>

        <!-- 登录记录 -->
        <div v-if="activeTab === 'logs'" style="padding: 16px 0">
          <table class="srm-table">
            <thead>
              <tr><th>时间</th><th>IP</th><th>结果</th><th>说明</th><th>浏览器</th></tr>
            </thead>
            <tbody>
              <tr v-for="l in logs" :key="l.id">
                <td>{{ formatTime(l.loginTime) }}</td>
                <td>{{ l.ip }}</td>
                <td>
                  <span :style="{ color: l.status === 1 ? '#059669' : '#dc2626' }">
                    {{ l.status === 1 ? '成功' : '失败' }}
                  </span>
                </td>
                <td>{{ l.message }}</td>
                <td style="max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
                  {{ l.userAgent }}
                </td>
              </tr>
              <tr v-if="!logs.length">
                <td colspan="5" style="text-align: center; color: #9ca3af; padding: 24px">暂无登录记录</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 最近操作 -->
        <div v-if="activeTab === 'ops'" style="padding: 16px 0">
          <table class="srm-table">
            <thead>
              <tr><th>时间</th><th>模块</th><th>动作</th><th>结果</th><th>耗时</th></tr>
            </thead>
            <tbody>
              <tr v-for="o in center?.recentOperations || []" :key="o.id">
                <td>{{ formatTime(o.createTime) }}</td>
                <td>{{ o.module }}</td>
                <td>{{ o.action }}</td>
                <td :style="{ color: o.result === 'SUCCESS' ? '#059669' : '#dc2626' }">
                  {{ o.result === 'SUCCESS' ? '成功' : '失败' }}
                </td>
                <td>{{ o.costMs }} ms</td>
              </tr>
              <tr v-if="!(center?.recentOperations || []).length">
                <td colspan="5" style="text-align: center; color: #9ca3af; padding: 24px">暂无操作记录</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 安全设置 -->
        <div v-if="activeTab === 'security'" style="padding: 16px 0">
          <div style="max-width: 520px">
            <div class="srm-card" style="background: #fff7ed; border-color: #fed7aa; margin-bottom: 12px">
              <div style="font-size: 13px; line-height: 1.8">
                <strong>退出所有设备</strong><br />
                将立即失效当前账号在所有设备上的登录状态（含手机、平板、其他浏览器），需要重新登录。
              </div>
            </div>
            <button class="btn btn-danger" @click="logoutAll">退出所有设备</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import message from '@/utils/message'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const store = useUserStore()

const tabs = [
  { key: 'profile', name: '基本资料' },
  { key: 'password', name: '修改密码' },
  { key: 'logs', name: '登录记录' },
  { key: 'ops', name: '最近操作' },
  { key: 'security', name: '安全设置' },
]
const activeTab = ref('profile')

const center = ref(null)
const profile = ref(null)
const logs = ref([])
const form = ref({ nickname: '', phone: '', email: '', avatar: '' })
const pwd = ref({ oldPassword: '', newPassword: '', confirmPassword: '' })

onMounted(load)

async function load() {
  center.value = await request.get('/auth/center')
  profile.value = center.value.profile
  form.value = {
    nickname: profile.value?.nickname || '',
    phone: profile.value?.phone || '',
    email: profile.value?.email || '',
    avatar: profile.value?.avatar || '',
  }
  logs.value = await request.get('/auth/center/login-logs')
}

const deptName = computed(() => {
  const d = center.value?.profile?.deptId
  return d ? `部门 #${d}` : '未分配'
})

async function saveProfile() {
  if (!form.value.nickname?.trim()) {
    message.error('姓名不能为空')
    return
  }
  const data = await request.put('/auth/center/profile', form.value)
  profile.value = data
  store.user = { ...(store.user || {}), nickname: data.nickname, avatar: data.avatar }
  localStorage.setItem('srm_user', JSON.stringify(store.user))
  message.success('资料已保存')
}

async function changePassword() {
  const { oldPassword, newPassword, confirmPassword } = pwd.value
  if (!oldPassword) return message.error('请输入原密码')
  if (!newPassword) return message.error('请输入新密码')
  if (newPassword !== confirmPassword) return message.error('两次输入的新密码不一致')
  if (newPassword.length < 6) return message.error('新密码至少 6 位')
  if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return message.error('新密码必须同时包含字母和数字')
  }
  await request.put('/auth/center/password', { oldPassword, newPassword })
  message.success('密码修改成功，请重新登录')
  await store.logout()
  router.push('/login')
}

async function logoutAll() {
  if (!confirm('确定要退出所有设备吗？当前设备也需要重新登录。')) return
  await request.post('/auth/logout-all')
  message.success('已在所有设备上退出登录')
  await store.logout()
  router.push('/login')
}

function formatTime(v) {
  if (!v) return '-'
  return String(v).replace('T', ' ').slice(0, 19)
}
</script>
