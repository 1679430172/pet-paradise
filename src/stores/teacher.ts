import { hungerReference, isPetTravelling } from '../lib/petTravel'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { ref } from 'vue'
import { rankingRange, readPeriodLeaderboard, type RankingPeriod } from '../lib/leaderboard'
import { cloudbaseLocal } from '../lib/cloudbase-local'
import { supabase } from '../lib/supabase'
import { hashPassword } from './auth'
import { feedPet, classroomRpc } from '../lib/classroomApi'
import { MAX_LEVEL, STAT_DECAY_PER_HOUR } from '../lib/constants'
import type { Profile } from './auth'
import { useAuthStore } from './auth'
import type { CosmeticSelection } from '../lib/cosmetics'
import type { ShopItem } from './shop'
import { randomUuid } from '../lib/uuid'

export interface TravelTicketUsage {
  tickets: number
  total: number
  page: number
  pageSize: number
  entries: { id: string; pet_name: string; destination_name: string; ticket_cost: number; started_at: string; returns_at: string; status: 'claimed' | 'returned' | 'travelling' }[]
}

export interface StudentLedger {
  points: number; tickets: number; total: number; page: number; pageSize: number
  entries: { id: string; created_at: string; kind: 'award' | 'earning' | 'feeding' | 'shop' | 'travel' | 'revoke'; description: string; points_delta: number; tickets_delta: number; balance_after: number | null; actor_name: string; actor_role: string }[]
}

export interface PointSpending {
  points: number; total: number; page: number; pageSize: number
  entries: { id: string; created_at: string; kind: 'feeding' | 'shop' | 'revoke'; description: string; cost: number; balance_after: number | null; actor_name: string; actor_role: string }[]
}

export interface TeacherPet {
  id: string
  owner_id?: string
  name: string
  species: string
  level: number
  xp?: number
  hunger?: number
  happiness?: number
  cleanliness?: number
  hunger_paused_until?: string | null
  last_fed_at?: string | null
  appearance?: any
  created_at?: string
  cosmetics?: CosmeticSelection
}

export interface StudentWithPet extends Profile {
  pets: TeacherPet[]
}

export interface LeaderboardEntry {
  rank: number | null
  id: string
  username: string
  points: number
  pet_level: number
  pet_name: string
  pet_species?: string
  pet_id?: string
  cosmetics?: CosmeticSelection
  current_title?: string | null
}

export const useTeacherStore = defineStore('teacher', () => {
  const students = ref<StudentWithPet[]>([])
  const studentsWithPets = ref<StudentWithPet[]>([])
  const leaderboard = ref<LeaderboardEntry[]>([])
  const loading = ref(false)
  const totalStudents = ref(0)
  const totalPointsGiven = ref(0)
  const cosmeticItems = ref<ShopItem[]>([])
  const cosmeticOwnedIds = ref<string[]>([])

  function teacherId(): string | null {
    return useAuthStore().user?.id || null
  }

  function hungerWithDecay(pet: TeacherPet): number {
    const hunger = pet.hunger ?? 0
    const referenceAt = hungerReference(pet)
    if (!referenceAt) return hunger
    const elapsed = Date.now() - new Date(referenceAt).getTime()
    const hours = Math.max(0, Math.floor(elapsed / (60 * 60 * 1000)))
    const decay = Math.floor(hours * STAT_DECAY_PER_HOUR)
    return Math.max(0, hunger - decay)
  }

  function applyHungerDecay<T extends TeacherPet>(pet: T): T {
    return { ...pet, hunger: hungerWithDecay(pet) }
  }

  async function fetchStudents(search?: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return
    loading.value = true
    if (cloudbaseLocal) {
      try {
        const { data, error } = await supabase.rpc('read_my_teacher_roster', { p_search: search ?? null })
        if (error) throw new Error(error.message)
        students.value = data ?? []
        totalStudents.value = students.value.length
      } finally {
        loading.value = false
      }
      return
    }
    let query = supabase
      .from('profiles')
      .select('*')
      .eq('role', 'student')
      .eq('teacher_id', currentTeacherId)
      .order('created_at', { ascending: false })

    if (search) {
      query = query.ilike('username', `%${search}%`)
    }

    const { data } = await query
    if (data) {
      students.value = data
      totalStudents.value = data.length
    }
    loading.value = false
  }

  async function fetchStudentsWithPets(search?: string, background = false) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return
    if (!background) loading.value = true
    try {
      if (cloudbaseLocal) {
        const { data, error } = await supabase.rpc('read_my_teacher_roster', { p_search: search ?? null })
        if (error) throw new Error(error.message)
        studentsWithPets.value = ((data ?? []) as StudentWithPet[]).map(student => ({
          ...student, pets: student.pets.map(applyHungerDecay),
        }))
        totalStudents.value = studentsWithPets.value.length
        return
      }
      let query = supabase
        .from('profiles')
        .select('*')
        .eq('role', 'student')
        .eq('teacher_id', currentTeacherId)
        .order('created_at', { ascending: false })
      if (search) {
        query = query.ilike('username', `%${search}%`)
      }
      const { data: studentsData } = await query
      if (!studentsData) return
      const ids = studentsData.map(s => s.id)
      let petsData: any[] = []
      if (ids.length > 0) {
        const { data, error } = await supabase
          .from('pets')
          .select('*')
          .in('owner_id', ids)
          .order('created_at', { ascending: true })
        if (error) return
        petsData = (data || []).map(applyHungerDecay)
        const petIds = petsData.map(p => p.id)
        if (petIds.length) {
          const { data: cosmeticData } = await supabase
            .from('pet_cosmetics')
            .select('pet_id,frame:shop_items!pet_cosmetics_frame_item_id_fkey(style_key),background:shop_items!pet_cosmetics_background_item_id_fkey(style_key)')
            .in('pet_id', petIds)
          const cosmeticMap = new Map((cosmeticData || []).map((row: any) => [row.pet_id, {
            frame: row.frame?.style_key || null, background: row.background?.style_key || null,
          }]))
          petsData = petsData.map(pet => ({ ...pet, cosmetics: cosmeticMap.get(pet.id) }))
        }
      }
      const petMap = new Map<string, TeacherPet[]>()
      petsData.forEach(p => {
        const arr = petMap.get(p.owner_id) || []
        arr.push(p)
        petMap.set(p.owner_id, arr)
      })
      studentsWithPets.value = studentsData.map(s => ({
        ...s,
        pets: petMap.get(s.id) || [],
      }))
      totalStudents.value = studentsData.length
    } finally {
      if (!background) loading.value = false
    }
  }

  const feedingStudents = new Set<string>()
  async function performActionForStudent(studentId: string, petId: string, action: 'basic' | 'nice' | 'luxury') {
    const actorId = teacherId()
    if (!actorId) return { error: new Error('未登录') }
    if (isPetTravelling(studentsWithPets.value.find(s => s.id === studentId)?.pets.find(p => p.id === petId))) return { error: new Error('宠物旅行中，暂不可喂食') }
    if (feedingStudents.has(studentId)) return { error: new Error('正在投喂该学生的宠物，请稍候') }
    feedingStudents.add(studentId)
    try {
      const result = await feedPet(actorId, studentId, petId, action)
      for (const list of [students.value, studentsWithPets.value]) {
        const student = list.find(s => s.id === studentId)
        if (!student) continue
        student.points = result.points
        const pet = student.pets?.find(p => p.id === petId)
        if (pet) Object.assign(pet, result.pet)
      }
      return { error: null, cost: result.cost, newLevel: result.pet.level, leveledUp: result.leveledUp }
    } catch (error) {
      return { error: error instanceof Error ? error : new Error('投喂失败') }
    } finally {
      feedingStudents.delete(studentId)
    }
  }

  async function fetchStudentLedger(studentId: string, page = 1) {
    const actorId = teacherId()
    if (!actorId) throw new Error('未登录')
    return classroomRpc<StudentLedger>('teacher_student_ledger', { p_actor_id: actorId, p_student_id: studentId, p_page: page })
  }
  async function fetchPointSpending(studentId: string, page = 1) {
    const actorId = teacherId()
    if (!actorId) throw new Error('未登录')
    return classroomRpc<PointSpending>('teacher_point_spending', { p_actor_id: actorId, p_student_id: studentId, p_page: page })
  }
  async function fetchTravelTicketUsage(studentId: string, page = 1) {
    const actorId = teacherId()
    if (!actorId) throw new Error('未登录')
    return classroomRpc<TravelTicketUsage>('teacher_travel_ticket_usage', { p_actor_id: actorId, p_student_id: studentId, p_page: page })
  }

  async function fetchStudentDetail(id: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return { profile: null, pets: [], completions: [] }
    const { data: profile } = await supabase
      .from('profiles')
      .select('id,username,avatar_url,class_name,created_at,role,points,teacher_id,is_admin,badges,current_title')
      .eq('id', id)
      .eq('teacher_id', currentTeacherId)
      .single()

    if (!profile) return { profile: null, pets: [], completions: [] }

    const { data: pets } = await supabase
      .from('pets')
      .select('*')
      .eq('owner_id', id)
      .order('created_at', { ascending: true })

    const { data: completions } = await supabase
      .from('task_completions')
      .select('*, task:tasks(name)')
      .eq('student_id', id)
      .order('created_at', { ascending: false })
      .limit(20)

    return { profile, pets: (pets || []).map(applyHungerDecay), completions }
  }

  const leaderboardError = ref('')
  const leaderboardLoading = ref(false)
  const leaderboardWeek = ref({ start: '', end: '' })
  let leaderboardRequest = 0
  async function fetchLeaderboard(period: RankingPeriod = 'week') {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return
    const request = ++leaderboardRequest
    leaderboardLoading.value = true
    leaderboardError.value = ''
    try {
      if (cloudbaseLocal) {
        const { start, end } = rankingRange(period)
        const { data, error } = await supabase.rpc('read_my_teacher_ranking', {
          p_start: start || null, p_end: end || null,
        })
        if (error) throw new Error(error.message)
        if (request !== leaderboardRequest) return
        leaderboard.value = ((data ?? []) as LeaderboardEntry[]).map((entry, index) => ({
          ...entry, rank: entry.points > 0 ? index + 1 : null,
        }))
        leaderboardWeek.value = { start, end }
        return
      }
      const result = await readPeriodLeaderboard(currentTeacherId, period)
      if (request !== leaderboardRequest) return
      // Assign unique positions after deterministic points, username and ID sorting.
      const rankedEntries = result.entries.map((entry, index) => ({
        ...entry,
        rank: entry.points > 0 ? index + 1 : null,
      }))
      const studentIds = rankedEntries.map(entry => entry.id)
      const { data: titleData, error: titleError } = studentIds.length
        ? await supabase.from('profiles').select('id,current_title').in('id', studentIds)
        : { data: [], error: null }
      // Keep the leaderboard usable while the title migration is still pending.
      if (titleError && titleError.code !== '42703' && titleError.code !== 'PGRST204') throw titleError
      const titleMap = new Map((titleData || []).map(row => [row.id, row.current_title]))
      const { data: rankingPets, error: petError } = studentIds.length
        ? await supabase.from('pets').select('id,owner_id,name,species,level,created_at').in('owner_id', studentIds)
        : { data: [], error: null }
      if (petError) throw petError
      // Match the weekly ranking's representative pet: highest level, then oldest adoption.
      const sortedPets = [...(rankingPets || [])].sort((a, b) =>
        b.level - a.level || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
      )
      const representativePets = new Map<string, typeof sortedPets[number]>()
      for (const pet of sortedPets) {
        if (!representativePets.has(pet.owner_id)) representativePets.set(pet.owner_id, pet)
      }
      const representativeIds = [...representativePets.values()].map(pet => pet.id)
      const { data: cosmeticData } = representativeIds.length
        ? await supabase.from('pet_cosmetics')
          .select('pet_id,frame:shop_items!pet_cosmetics_frame_item_id_fkey(style_key),background:shop_items!pet_cosmetics_background_item_id_fkey(style_key)')
          .in('pet_id', representativeIds)
        : { data: [] }
      const cosmeticMap = new Map((cosmeticData || []).map((row: any) => [row.pet_id, {
        frame: row.frame?.style_key || null, background: row.background?.style_key || null,
      }]))
      if (request !== leaderboardRequest) return
      leaderboard.value = rankedEntries.map(entry => {
        const pet = representativePets.get(entry.id)
        return { ...entry, current_title: titleMap.get(entry.id) || null, pet_id: pet?.id, pet_species: pet?.species, pet_name: pet?.name || '未领养', pet_level: pet?.level || 0,
          cosmetics: pet ? cosmeticMap.get(pet.id) : undefined }
      })
      leaderboardWeek.value = { start: result.weekStart, end: result.weekEnd }
    } catch (error) {
      if (request === leaderboardRequest) leaderboardError.value = error instanceof Error ? error.message : '排行榜加载失败'
    } finally {
      if (request === leaderboardRequest) leaderboardLoading.value = false
    }
  }

  async function createStudent(username: string, password: string) {
    const authStore = useAuthStore()
    if (!authStore.user) return { data: null, error: new Error('未登录') }
    loading.value = true
    try {
      const normalizedUsername = username.trim()
      if (cloudbaseLocal) {
        const { data, error } = await supabase.rpc('create_managed_pet_account', {
          p_username: normalizedUsername, p_password: await hashPassword(password), p_role: 'student',
        })
        if (error) throw error
        students.value = [{ ...data, pets: [] }, ...students.value]
        totalStudents.value = students.value.length
        return { data, error: null }
      }
      const { data: existing } = await supabase
        .from('profiles')
        .select('id')
        .eq('role', 'student')
        .eq('teacher_id', authStore.user.id)
        .eq('username', normalizedUsername)
        .maybeSingle()
      if (existing) {
        throw new Error('该班级已经有同名学生')
      }
      const hashedPwd = await hashPassword(password)
      const { data, error } = await supabase
        .from('profiles')
        .insert({
          username: normalizedUsername,
          password: hashedPwd,
          role: 'student',
          points: 0,
          teacher_id: authStore.user.id,
        })
        .select()
        .single()
      if (error) throw error
      if (data) {
        students.value = [data, ...students.value]
        totalStudents.value = students.value.length
      }
      return { data, error: null }
    } catch (error: any) {
      return { data: null, error }
    } finally {
      loading.value = false
    }
  }

  async function adoptPetForStudent(studentId: string, name: string, species: string, color: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return { data: null, error: new Error('未登录') }
    if (cloudbaseLocal) return await supabase.rpc('adopt_class_pet', {
      p_student_id: studentId, p_name: name, p_species: species, p_color: color,
    })
    loading.value = true
    try {
      const { data: ownedStudent } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', studentId)
        .eq('teacher_id', currentTeacherId)
        .maybeSingle()
      if (!ownedStudent) throw new Error('该学生不属于当前老师')
      const { data: existing } = await supabase
        .from('pets')
        .select('id, level')
        .eq('owner_id', studentId)
      const hasUnmaxed = (existing || []).some((p: any) => (p.level || 1) < MAX_LEVEL)
      if (hasUnmaxed) {
        throw new Error('该学生已有未满级（Lv.20）的宠物，暂不能领养新宠物')
      }
      const { data, error } = await supabase
        .from('pets')
        .insert({
          owner_id: studentId,
          name,
          species,
          appearance: { color },
          level: 1,
          xp: 0,
          hunger: 100,
          happiness: 100,
          cleanliness: 100,
          badges: ['first_pet'],
        })
        .select()
        .single()
      if (error) throw error
      return { data, error: null }
    } catch (error: any) {
      return { data: null, error }
    } finally {
      loading.value = false
    }
  }

  async function renameStudent(studentId: string, username: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return { error: new Error('未登录') }

    const normalizedUsername = username.trim()
    if (normalizedUsername.length < 2 || normalizedUsername.length > 12) {
      return { error: new Error('用户名需要 2-12 个字符') }
    }
    if (cloudbaseLocal) {
      const { error } = await supabase.rpc('rename_class_student', { p_student_id: studentId, p_name: normalizedUsername })
      if (!error) {
        for (const student of [...students.value, ...studentsWithPets.value]) {
          if (student.id === studentId) student.username = normalizedUsername
        }
      }
      return { error }
    }

    try {
      const { data: existing, error: existingError } = await supabase
        .from('profiles')
        .select('id')
        .eq('role', 'student')
        .eq('teacher_id', currentTeacherId)
        .eq('username', normalizedUsername)
        .neq('id', studentId)
        .maybeSingle()
      if (existingError) throw existingError
      if (existing) throw new Error('用户名已被使用')

      const { data, error } = await supabase
        .from('profiles')
        .update({ username: normalizedUsername })
        .eq('id', studentId)
        .eq('role', 'student')
        .eq('teacher_id', currentTeacherId)
        .select('id, username')
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('学生不存在或不属于当前班级')

      const student = students.value.find(item => item.id === studentId)
      if (student) student.username = data.username
      const studentWithPets = studentsWithPets.value.find(item => item.id === studentId)
      if (studentWithPets) studentWithPets.username = data.username
      return { error: null, username: data.username }
    } catch (error: any) {
      return { error }
    }
  }

  async function setStudentTitle(studentId: string, title: string | null) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return { error: new Error('未登录') }
    try {
      const result = await classroomRpc<{ title: string | null }>('teacher_set_student_title', {
        p_actor_id: currentTeacherId,
        p_student_id: studentId,
        p_title: title,
      })
      const savedTitle = result.title
      for (const list of [students.value, studentsWithPets.value]) {
        const student = list.find(item => item.id === studentId)
        if (student) student.current_title = savedTitle
      }
      const rankingEntry = leaderboard.value.find(item => item.id === studentId)
      if (rankingEntry) rankingEntry.current_title = savedTitle
      return { error: null }
    } catch (error) {
      return { error: error instanceof Error ? error : new Error('称号设置失败') }
    }
  }

  async function renamePetForStudent(studentId: string, petId: string, name: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return { error: new Error('未登录') }

    const normalizedName = name.trim()
    if (!normalizedName || normalizedName.length > 10) {
      return { error: new Error('宠物名字需要 1-10 个字符') }
    }
    if (cloudbaseLocal) {
      const { data, error } = await supabase.rpc('rename_class_pet', {
        p_student_id: studentId, p_pet_id: petId, p_name: normalizedName,
      })
      if (error) return { error }
      const target = studentsWithPets.value.find(student => student.id === studentId)?.pets.find(pet => pet.id === petId)
      if (target) target.name = data.name
      return { error: null, name: data.name }
    }

    const { data: ownedStudent, error: studentError } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', studentId)
      .eq('role', 'student')
      .eq('teacher_id', currentTeacherId)
      .maybeSingle()
    if (studentError) return { error: studentError }
    if (!ownedStudent) return { error: new Error('该学生不属于当前老师') }

    const { data, error } = await supabase
      .from('pets')
      .update({ name: normalizedName })
      .eq('id', petId)
      .eq('owner_id', studentId)
      .select('id, name')
      .maybeSingle()
    if (error) return { error }
    if (!data) return { error: new Error('宠物不存在或不属于该学生') }

    const targetStudent = studentsWithPets.value.find(student => student.id === studentId)
    const targetPet = targetStudent?.pets.find(pet => pet.id === petId)
    if (targetPet) targetPet.name = data.name
    return { error: null, name: data.name }
  }

  async function deleteStudent(id: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return { error: new Error('未登录') }
    const { error } = await (cloudbaseLocal ? supabase.rpc('update_managed_pet_account', {
      p_account_id: id, p_class_id: currentTeacherId, p_role: 'student', p_delete: true,
    }) : supabase
      .from('profiles')
      .delete()
      .eq('id', id)
      .eq('role', 'student')
      .eq('teacher_id', currentTeacherId))
    if (!error) {
      students.value = students.value.filter(s => s.id !== id)
      totalStudents.value = students.value.length
    }
    return { error }
  }

  async function fetchStats() {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return
    if (cloudbaseLocal) {
      const { data, error } = await supabase.rpc('read_my_teacher_awards')
      if (error) throw new Error(error.message)
      totalStudents.value = data.students
      totalPointsGiven.value = data.points
      return
    }
    const { data: studentsData } = await supabase
      .from('profiles')
      .select('id')
      .eq('role', 'student')
      .eq('teacher_id', currentTeacherId)
    totalStudents.value = studentsData?.length || 0

    const { data, error } = await supabase.rpc('teacher_award_total', { p_teacher_id: currentTeacherId })
    if (!error) totalPointsGiven.value = Number(data ?? 0)
  }

  async function resetStudentPassword(studentId: string, password: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) return { error: new Error('未登录') }
    if (password.length < 4) return { error: new Error('新密码至少 4 位') }
    if (cloudbaseLocal) return await supabase.rpc('update_managed_pet_account', {
      p_account_id: studentId, p_class_id: currentTeacherId, p_role: 'student',
      p_password: await hashPassword(password),
    })
    try {
      await classroomRpc('teacher_reset_student_password', {
        p_actor_id: currentTeacherId,
        p_student_id: studentId,
        p_new_password: await hashPassword(password),
      })
      return { error: null }
    } catch (error) {
      return { error: error instanceof Error ? error : new Error('重置密码失败') }
    }
  }

  async function fetchStudentCosmetics(studentId: string) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) throw new Error('未登录')
    const student = studentsWithPets.value.find(item => item.id === studentId)
    if (!student) throw new Error('该学生不属于当前老师')
    if (cloudbaseLocal) {
      const { data, error } = await supabase.rpc('read_my_student_cosmetics', { p_student_id: studentId })
      if (error) throw new Error(error.message)
      cosmeticItems.value = data.items
      cosmeticOwnedIds.value = data.ownedIds
      return data.wallet as { stamps: number; tickets: number } | null
    }
    const [catalog, owned] = await Promise.all([
      supabase.from('shop_items').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('user_items').select('item_id').eq('user_id', studentId),
    ])
    if (catalog.error?.code === '42P01') throw new Error('商城尚未启用，请先执行数据库迁移')
    if (catalog.error || owned.error) throw catalog.error || owned.error
    cosmeticOwnedIds.value = (owned.data || []).map(row => row.item_id)
    cosmeticItems.value = (catalog.data || []) as ShopItem[]
  }

  async function purchaseCosmeticForStudent(studentId: string, petId: string, item: ShopItem) {
    if (item.acquisition === 'travel') throw new Error('旅行专属装扮需通过旅行获得或印章兑换')
    const currentTeacherId = teacherId()
    if (!currentTeacherId) throw new Error('未登录')
    const result = await classroomRpc<{ balance: number; alreadyOwned: boolean }>('teacher_purchase_shop_item', {
      p_actor_id: currentTeacherId, p_student_id: studentId, p_item_id: item.id, p_request_id: randomUuid(),
    })
    const student = studentsWithPets.value.find(entry => entry.id === studentId)
    if (student) student.points = result.balance
    if (!cosmeticOwnedIds.value.includes(item.id)) cosmeticOwnedIds.value.push(item.id)
    await equipCosmeticForStudent(studentId, petId, item.category, item)
    return result
  }

  async function equipCosmeticForStudent(studentId: string, petId: string, category: 'frame' | 'background', item: ShopItem | null) {
    const currentTeacherId = teacherId()
    if (!currentTeacherId) throw new Error('未登录')
    await classroomRpc('teacher_equip_pet_cosmetic', {
      p_actor_id: currentTeacherId, p_student_id: studentId, p_pet_id: petId,
      p_category: category, p_item_id: item?.id || null,
    })
    const student = studentsWithPets.value.find(entry => entry.id === studentId)
    const pet = student?.pets.find(entry => entry.id === petId)
    if (pet) pet.cosmetics = { ...pet.cosmetics, [category]: item?.style_key || null }
  }

  return { students, studentsWithPets, leaderboardError, leaderboardLoading, leaderboardWeek, leaderboard, loading, totalStudents, totalPointsGiven, cosmeticItems, cosmeticOwnedIds, fetchStudents, fetchStudentsWithPets, performActionForStudent, fetchStudentDetail, fetchTravelTicketUsage, fetchPointSpending, fetchStudentLedger, fetchLeaderboard, fetchStats, fetchStudentCosmetics, purchaseCosmeticForStudent, equipCosmeticForStudent, createStudent, renameStudent, setStudentTitle, resetStudentPassword, adoptPetForStudent, renamePetForStudent, deleteStudent }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useTeacherStore, import.meta.hot))
}
