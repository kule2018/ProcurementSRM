<template>
  <div
    style="
      height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #eff6ff 0%, #f5f7fa 50%, #ecfdf5 100%);
    "
  >
    <div
      style="
        width: 400px;
        background: #fff;
        border-radius: 12px;
        padding: 36px;
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.08);
      "
    >
      <div style="text-align: center; margin-bottom: 28px">
        <div style="font-size: 30px; color: #2563eb; font-weight: 700">⬢ SRM 采购协同</div>
        <div style="color: #6b7280; font-size: 13px; margin-top: 8px">
          采购全流程管理 + 采购多 Agent
        </div>
      </div>

      <div style="margin-bottom: 16px">
        <label class="form-label">账号</label>
        <input v-model="form.username" class="form-input" placeholder="请输入登录账号" />
      </div>

      <div style="margin-bottom: 20px">
        <label class="form-label">密码</label>
        <input
          v-model="form.password"
          type="password"
          class="form-input"
          placeholder="请输入密码"
          @keyup.enter="handleLogin"
        />
      </div>

      <button class="btn btn-primary" style="width: 100%; height: 38px" :disabled="loading" @click="handleLogin">
        {{ loading ? '登录中…' : '登 录' }}
      </button>

      <div
        style="
          margin-top: 20px;
          padding: 12px;
          background: #f9fafb;
          border-radius: 6px;
          font-size: 12px;
          color: #6b7280;
          line-height: 1.9;
        "
      >
        <div style="color: #374151; font-weight: 500; margin-bottom: 4px">演示账号（密码均为 123456）</div>
        <div>admin —— 超级管理员</div>
        <div>buyer01 / buyer02 —— 采购员</div>
        <div>user01 —— 普通用户</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import message from '@/utils/message'

const router = useRouter()
const store = useUserStore()
const loading = ref(false)
const form = reactive({ username: 'admin', password: '123456' })

async function handleLogin() {
  if (!form.username || !form.password) {
    message.warning('请输入账号与密码')
    return
  }
  loading.value = true
  try {
    await store.login(form.username, form.password)
    message.success('登录成功')
    router.push('/ai/chat')
  } catch (e) {
    // 错误提示已由拦截器处理
  } finally {
    loading.value = false
  }
}
</script>
