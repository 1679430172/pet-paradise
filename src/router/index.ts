import { createRouter, createWebHashHistory } from 'vue-router'
import { useAuthStore, type TenantFeature } from '../stores/auth'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/checkins', name: 'photo-checkins',
      component: () => import('../pages/PhotoCheckinsPage.vue'),
      meta: { requiresAuth: true, role: 'student', feature: 'photo_checkin' },
    },
    {
      path: '/teacher/checkins', name: 'teacher-photo-checkins',
      component: () => import('../pages/PhotoCheckinsPage.vue'),
      meta: { requiresAuth: true, role: 'teacher', feature: 'photo_checkin' },
    },
    {
      path: '/teacher/hanzi', name: 'teacher-hanzi',
      component: () => import('../pages/HanziPage.vue'),
      meta: { requiresAuth: true, role: 'teacher', feature: 'hanzi' },
    },
    {
      path: '/hanzi', name: 'hanzi',
      component: () => import('../pages/HanziPage.vue'),
      meta: { requiresAuth: true, role: 'student', feature: 'hanzi' },
    },
    {
      path: '/teacher/picture-game', name: 'teacher-picture-game',
      component: () => import('../pages/PictureGamePage.vue'),
      meta: { requiresAuth: true, role: 'teacher', feature: 'picture_game' },
    },
    {
      path: '/picture-game', name: 'picture-game',
      component: () => import('../pages/PictureGamePage.vue'),
      meta: { requiresAuth: true, role: 'student', feature: 'picture_game' },
    },
    {
      path: '/teacher/geometry-game', name: 'teacher-geometry-game',
      component: () => import('../pages/GeometryGamePage.vue'),
      meta: { requiresAuth: true, role: 'teacher', feature: 'geometry_game' },
    },
    {
      path: '/geometry-game', name: 'geometry-game',
      component: () => import('../pages/GeometryGamePage.vue'),
      meta: { requiresAuth: true, role: 'student', feature: 'geometry_game' },
    },
    {
      path: '/teacher/pinyin', name: 'teacher-pinyin',
      component: () => import('../pages/PinyinPage.vue'),
      meta: { requiresAuth: true, role: 'teacher', feature: 'pinyin' },
    },
    {
      path: '/pinyin', name: 'pinyin',
      component: () => import('../pages/PinyinPage.vue'),
      meta: { requiresAuth: true, role: 'student', feature: 'pinyin' },
    },
    // 公开页面
    {
      path: '/login',
      name: 'login',
      component: () => import('../pages/LoginPage.vue'),
      meta: { requiresAuth: false },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('../pages/RegisterPage.vue'),
      meta: { requiresAuth: false },
    },
    // 学生页面
    {
      path: '/',
      name: 'home',
      component: () => import('../pages/HomePage.vue'),
      meta: { requiresAuth: true, role: 'student' },
    },
    {
      path: '/pet/create',
      name: 'pet-create',
      component: () => import('../pages/PetCreatePage.vue'),
      meta: { requiresAuth: true, role: 'student' },
    },
    {
      path: '/diary',
      name: 'diary',
      component: () => import('../pages/DiaryPage.vue'),
      meta: { requiresAuth: true, role: 'student' },
    },
    {
      path: '/diary/new',
      name: 'diary-new',
      component: () => import('../pages/DiaryEditorPage.vue'),
      meta: { requiresAuth: true, role: 'student' },
    },
    {
      path: '/diary/:id',
      name: 'diary-detail',
      component: () => import('../pages/DiaryDetailPage.vue'),
      meta: { requiresAuth: true, role: 'student' },
    },
    {
      path: '/feed',
      name: 'feed',
      redirect: { path: '/diary', query: { tab: 'square' } },
      meta: { requiresAuth: true, role: 'student' },
    },
    {
      path: '/travel',
      name: 'travel',
      component: () => import('../pages/TravelPage.vue'),
      meta: { requiresAuth: true, role: 'student', feature: 'travel' },
    },
    {
      path: '/shop',
      name: 'shop',
      component: () => import('../pages/ShopPage.vue'),
      meta: { requiresAuth: true, role: 'student', feature: 'shop' },
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../pages/ProfilePage.vue'),
      meta: { requiresAuth: true, role: 'student' },
    },
    // 教师页面
    {
      path: '/teacher',
      name: 'teacher-dashboard',
      component: () => import('../pages/teacher/TeacherDashboard.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/students',
      name: 'teacher-students',
      component: () => import('../pages/teacher/TeacherStudents.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/students/:id',
      name: 'teacher-student-detail',
      component: () => import('../pages/teacher/TeacherStudentDetail.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/tasks',
      name: 'teacher-tasks',
      component: () => import('../pages/teacher/TeacherTasks.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/tasks/new',
      name: 'teacher-task-new',
      component: () => import('../pages/teacher/TeacherTaskForm.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/tasks/:id/edit',
      name: 'teacher-task-edit',
      component: () => import('../pages/teacher/TeacherTaskForm.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/diary',
      name: 'teacher-diary',
      component: () => import('../pages/FeedPage.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/pets',
      name: 'teacher-pets',
      component: () => import('../pages/teacher/TeacherPets.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/settings',
      name: 'teacher-settings',
      component: () => import('../pages/teacher/TeacherSettings.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/teacher/stats',
      name: 'teacher-stats',
      component: () => import('../pages/teacher/TeacherStats.vue'),
      meta: { requiresAuth: true, role: 'teacher' },
    },
    {
      path: '/admin',
      name: 'admin-classes',
      component: () => import('../pages/admin/AdminClasses.vue'),
      meta: { requiresAuth: true, role: 'admin' },
    },
    {
      path: '/admin/announcements',
      name: 'admin-announcements',
      component: () => import('../pages/admin/AdminAnnouncements.vue'),
      meta: { requiresAuth: true, role: 'admin' },
    },
    {
      path: '/admin/login-logs',
      name: 'admin-login-logs',
      component: () => import('../pages/admin/AdminLoginLogs.vue'),
      meta: { requiresAuth: true, role: 'admin' },
    },
  ],
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()

  if (!authStore.initialized) {
    await authStore.init()
  }

  // 未登录访问需要认证的页面 → 去登录
  if (to.meta.requiresAuth && !authStore.user) {
    return { name: 'login' }
  }

  // 已登录访问公开页面 → 根据角色跳转
  if (!to.meta.requiresAuth && authStore.user) {
    return authStore.isAdmin
      ? { name: 'admin-classes' }
      : authStore.isTeacher
        ? { name: 'teacher-dashboard' }
        : { name: 'home' }
  }

  // 角色权限检查
  if (to.meta.role && authStore.user) {
    if (to.meta.role === 'teacher' && !authStore.isTeacher) {
      return { name: 'home' }
    }
    if (to.meta.role === 'teacher' && authStore.isAdmin) {
      return { name: 'admin-classes' }
    }
    if (to.meta.role === 'admin' && !authStore.isAdmin) {
      return authStore.isTeacher ? { name: 'teacher-dashboard' } : { name: 'home' }
    }
    if (to.meta.role === 'student' && authStore.isTeacher) {
      return authStore.isAdmin ? { name: 'admin-classes' } : { name: 'teacher-dashboard' }
    }
  }

  if (to.meta.feature && authStore.user && !authStore.isAdmin) {
    const { error } = await authStore.fetchTenantFeatures(
      to.meta.feature === 'geometry_game' || to.meta.feature === 'picture_game'
        || to.meta.feature === 'pinyin' || to.meta.feature === 'hanzi',
    )
    if (error || !authStore.hasFeature(to.meta.feature as TenantFeature)) {
      return authStore.isTeacher ? { name: 'teacher-dashboard', query: { featureUnavailable: '1' } } : { name: 'home', query: { featureUnavailable: '1' } }
    }
  }
})

export default router
