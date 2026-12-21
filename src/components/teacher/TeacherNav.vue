<template>
  <nav class="teacher-nav">
    <router-link
      v-for="item in navItems"
      :key="item.route"
      :to="item.route"
      class="teacher-nav-item"
      :class="{ active: isActive(item.route) }"
    >
      <span v-if="item.icon" class="nav-icon">{{ item.icon }}</span>
      <span v-else class="nav-icon geometry-game-icon" aria-hidden="true"></span>
      <span class="nav-label">{{ item.label }}</span>
    </router-link>
  </nav>
</template>

<script setup lang="ts">
import { useRoute } from 'vue-router'
import { computed } from 'vue'
import { useAuthStore } from '../../stores/auth'
import type { TenantFeature } from '../../stores/auth'

const route = useRoute()
const authStore = useAuthStore()

const teacherItems: { icon?: string; label: string; route: string; feature?: TenantFeature }[] = [
  { icon: '📊', label: '总览', route: '/teacher' },
  { icon: '👥', label: '学生', route: '/teacher/students' },
  { icon: '🐾', label: '宠物', route: '/teacher/pets' },
  { icon: '📋', label: '任务', route: '/teacher/tasks' },
  { icon: '📖', label: '日记', route: '/teacher/diary' },
  { icon: '📷', label: '打卡', route: '/teacher/checkins', feature: 'photo_checkin' },
  { icon: '📚', label: '识字探险', route: '/teacher/hanzi', feature: 'hanzi' },
  { icon: '✂', label: '图片切切乐', route: '/teacher/picture-game', feature: 'picture_game' },
  { label: '几何切切乐', route: '/teacher/geometry-game', feature: 'geometry_game' },
  { icon: '🔤', label: '拼音探险', route: '/teacher/pinyin', feature: 'pinyin' },
  { icon: '🏆', label: '排行', route: '/teacher/stats' },
  { icon: '⚙️', label: '设置', route: '/teacher/settings' },
]

const navItems = computed(() => authStore.isAdmin
  ? [
      { icon: '🏫', label: '班级管理', route: '/admin' },
      { icon: '📣', label: '公告管理', route: '/admin/announcements' },
      { icon: '📋', label: '登录日志', route: '/admin/login-logs' },
    ]
  : teacherItems.filter(item => !item.feature || authStore.hasFeature(item.feature)))

function isActive(path: string) {
  if (path === '/admin') return route.path === '/admin'
  if (path === '/teacher') return route.path === '/teacher'
  return route.path.startsWith(path)
}
</script>

<style scoped>
.teacher-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  background: white;
  border-top: 1px solid #eee;
  padding: 8px 0;
  padding-bottom: env(safe-area-inset-bottom, 8px);
  z-index: 100;
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.06);
}

.teacher-nav-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  text-decoration: none;
  color: #999;
  font-size: 0.72rem;
  transition: color 0.2s;
}

.teacher-nav-item.active {
  color: var(--color-primary);
}

.nav-icon {
  font-size: 1.3rem;
}

.nav-label {
  font-weight: 500;
}

@media (max-width: 1023px) {
  .teacher-nav { overflow-x: auto; }
  .teacher-nav-item {
    flex: 1 0 auto;
    min-width: 44px;
    padding-inline: 8px;
    white-space: nowrap;
  }
}
</style>
