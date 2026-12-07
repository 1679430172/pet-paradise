<template>
  <Transition name="announcement-fade">
    <div v-if="visible" class="announcement-overlay" @click.self="dismiss">
      <section class="announcement-dialog" :class="`type-${announcement?.type || 'notice'}`" role="dialog" aria-modal="true" aria-labelledby="announcement-title">
        <div class="announcement-icon" aria-hidden="true">{{ appearance.icon }}</div>
        <span class="announcement-label">{{ appearance.label }}</span>
        <h2 id="announcement-title">{{ announcement?.title }}</h2>
        <div class="announcement-content">{{ announcement?.content }}</div>
        <span v-if="pendingCount > 1" class="announcement-progress">{{ currentIndex + 1 }} / {{ pendingCount }}</span>
        <p v-if="readError" class="read-error" role="status">{{ readError }}</p>
        <button type="button" :disabled="confirming" @click="confirmRead">{{ confirming ? '正在确认…' : currentIndex < pendingCount - 1 ? '查看下一条' : '我知道了' }}</button>
        <button v-if="readError" type="button" class="skip-read" @click="dismiss">关闭并跳过确认</button>
      </section>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuthStore, type AnnouncementSetting } from '../../stores/auth'
import { checkinToken } from '../../lib/photoCheckins'
import { supabase } from '../../lib/supabase'
import { cloudbaseLocal } from '../../lib/cloudbase-local'

const authStore = useAuthStore()
const announcements = ref<AnnouncementSetting[]>([])
const currentIndex = ref(0)
const confirming = ref(false)
const readError = ref('')
let readRequest = 0
const seenKey = computed(() => authStore.user ? `announcement_seen:${authStore.user.id}` : '')
const announcement = computed(() => announcements.value[currentIndex.value] || null)
const pendingCount = computed(() => announcements.value.length)
const visible = computed(() => !!authStore.user && !authStore.isAdmin && !!announcement.value?.content)
const appearances = {
  notice: { icon: '📣', label: '最新通知' },
  celebration: { icon: '🎉', label: '一起庆祝' },
  reminder: { icon: '⏰', label: '温馨提醒' },
  maintenance: { icon: '🛠️', label: '维护公告' },
  other: { icon: '💬', label: '其他公告' },
} as const
const appearance = computed(() => appearances[announcement.value?.type || 'notice'])

watch(() => authStore.user?.id, async (userId, _previousId, onCleanup) => {
  readRequest += 1
  confirming.value = false
  readError.value = ''
  announcements.value = []
  currentIndex.value = 0
  if (!userId || authStore.isAdmin) return
  let cancelled = false
  onCleanup(() => { cancelled = true })
  const result = await authStore.fetchAnnouncements()
  if (cancelled || result.error) return
  const seenIds = getSeenIds()
  announcements.value = result.data.filter(item => item.id && !seenIds.has(item.id))
}, { immediate: true })

async function confirmRead() {
  const accountId = authStore.user?.id
  const announcementId = announcement.value?.id
  if (!accountId || !announcementId || confirming.value) return
  const token = checkinToken(accountId)
  if (!cloudbaseLocal && !token) {
    readError.value = '登录凭证不可用，请重新登录后确认。'
    return
  }
  const request = ++readRequest
  confirming.value = true
  readError.value = ''
  try {
    const { data, error } = await (cloudbaseLocal
      ? supabase.rpc('confirm_my_announcement_read', { p_announcement_id: announcementId })
      : supabase.rpc('confirm_announcement_read', {
      p_announcement_id: announcementId,
      p_session_token: token,
      }))
    if (request !== readRequest || authStore.user?.id !== accountId) return
    if (error || data !== true) throw new Error()
    confirming.value = false
    dismiss()
  } catch {
    if (request === readRequest) readError.value = '未能保存已读记录，请重试。'
  } finally {
    if (request === readRequest) confirming.value = false
  }
}

function dismiss() {
  if (confirming.value) return
  readError.value = ''
  if (seenKey.value && announcement.value?.id) {
    const seenIds = getSeenIds()
    seenIds.add(announcement.value.id)
    sessionStorage.setItem(seenKey.value, JSON.stringify([...seenIds]))
  }
  if (currentIndex.value < announcements.value.length - 1) currentIndex.value += 1
  else announcements.value = []
}

function getSeenIds() {
  if (!seenKey.value) return new Set<string>()
  const stored = sessionStorage.getItem(seenKey.value)
  if (!stored) return new Set<string>()
  try {
    const parsed = JSON.parse(stored)
    return new Set<string>(Array.isArray(parsed) ? parsed : [String(parsed)])
  } catch {
    return new Set<string>([stored])
  }
}
</script>

<style scoped>
.read-error { color: #a93452; font-size: .82rem; }
.announcement-dialog .skip-read { margin-top: 8px; background: transparent; color: #655d69; box-shadow: none; }
.announcement-overlay { position:fixed; inset:0; z-index:1000; display:grid; place-items:center; padding:20px; background:rgba(45,35,54,.48); backdrop-filter:blur(4px); }
.announcement-dialog { --accent:#e96391; --accent-soft:#fff0f5; --surface:#fff9f3; box-sizing:border-box; width:min(440px,100%); padding:30px 28px 24px; border:1px solid color-mix(in srgb,var(--accent) 25%,transparent); border-radius:24px; background:linear-gradient(160deg,#fff 0%,var(--surface) 100%); box-shadow:0 24px 70px rgba(55,38,62,.2); text-align:center; }
.announcement-dialog.type-celebration { --accent:#e99a19; --accent-soft:#fff3cf; --surface:#fffaf0; }
.announcement-dialog.type-reminder { --accent:#7a58d5; --accent-soft:#f0ebff; --surface:#faf8ff; }
.announcement-dialog.type-maintenance { --accent:#287e9c; --accent-soft:#e5f5fa; --surface:#f4fbfd; }
.announcement-dialog.type-other { --accent:#567166; --accent-soft:#eaf2ee; --surface:#f7faf8; }
.announcement-icon { display:grid; place-items:center; width:58px; height:58px; margin:0 auto 12px; border-radius:18px; background:var(--accent-soft); font-size:1.75rem; transform:rotate(-5deg); }
.announcement-label { color:var(--accent); font-size:.72rem; font-weight:800; letter-spacing:.14em; }
h2 { margin:8px 0 14px; color:#3a3040; font-size:1.45rem; }
.announcement-content { max-height:42vh; overflow:auto; color:#655d69; line-height:1.8; text-align:left; white-space:pre-wrap; overflow-wrap:anywhere; }
button { width:100%; margin-top:22px; padding:12px 18px; border:0; border-radius:12px; color:white; background:var(--accent); box-shadow:0 8px 20px color-mix(in srgb,var(--accent) 28%,transparent); cursor:pointer; font-weight:800; }
.announcement-progress { display:block; margin-top:18px; color:#99909f; font-size:.7rem; font-weight:700; }
.announcement-progress + button { margin-top:8px; }
.announcement-fade-enter-active,.announcement-fade-leave-active { transition:opacity .2s ease; }
.announcement-fade-enter-active .announcement-dialog,.announcement-fade-leave-active .announcement-dialog { transition:transform .2s ease; }
.announcement-fade-enter-from,.announcement-fade-leave-to { opacity:0; }
.announcement-fade-enter-from .announcement-dialog,.announcement-fade-leave-to .announcement-dialog { transform:translateY(10px) scale(.98); }
</style>
