import { ref, watch } from 'vue'
import { getFestival, type Festival } from '../data/festivals'
import { checkinToken } from '../lib/photoCheckins'
import { supabase } from '../lib/supabase'
import { useAuthStore, type AnnouncementSetting } from '../stores/auth'

interface Publication extends AnnouncementSetting {
  id: string
  festival_key: string
  is_read: boolean
  is_reminded: boolean
}
export type FestivalGift = Publication & { page: Festival }
interface Schedule {
  server_now: string
  next_change_at: string | null
  items: Publication[]
}

// One instance per home / dashboard / classroom. Leaving that page stops all polling.
export function useFestivalGifts() {
  const auth = useAuthStore()
  const gifts = ref<FestivalGift[]>([])
  const foreground = ref(document.visibilityState === 'visible')
  const reminded = new Set<string>()
  const opened = new Set<string>()

  watch(() => auth.user?.id, (id, _, onCleanup) => {
    gifts.value = []
    reminded.clear()
    opened.clear()
    if (!id || auth.isAdmin || !checkinToken(id)) return
    let timer: ReturnType<typeof setTimeout>
    let request: AbortController | undefined
    let serverOffset = 0
    function expire() {
      const now = Date.now() + serverOffset
      gifts.value = gifts.value.filter(item => !item.end_at || Date.parse(item.end_at) > now)
    }
    async function refresh() {
      clearTimeout(timer)
      request?.abort()
      expire()
      if (document.visibilityState !== 'visible') return
      const token = id && checkinToken(id)
      if (!token) { gifts.value = []; return }
      const current = request = new AbortController()
      const { data, error } = await supabase.rpc('get_active_festivals', { p_session_token: token })
        .abortSignal(current.signal)
      if (current.signal.aborted) return
      let delay = 60_000
      if (!error && data) {
        const schedule: Schedule = data
        const now = Date.parse(schedule.server_now)
        serverOffset = now - Date.now()
        gifts.value = schedule.items.flatMap(item => {
          const page = getFestival(item.festival_key)
          if (!page) return []
          return [{
            ...item, page,
            is_reminded: item.is_reminded || reminded.has(item.id),
            is_read: item.is_read || opened.has(item.id),
          }]
        })
        if (schedule.next_change_at) delay = Math.min(delay, Date.parse(schedule.next_change_at) - now + 100)
      } else if (error?.code === 'PGRST202') {
        // An older installation can still use ordinary announcements.
        return
      }
      for (const gift of gifts.value) {
        if (gift.end_at) delay = Math.min(delay, Date.parse(gift.end_at) - serverOffset - Date.now() + 100)
      }
      timer = setTimeout(refresh, Math.max(250, delay))
    }
    function onVisibilityChange() {
      foreground.value = document.visibilityState === 'visible'
      void refresh()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('online', refresh)
    onCleanup(() => {
      clearTimeout(timer)
      request?.abort()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', refresh)
    })
    void refresh()
  }, { immediate: true })

  function record(item: FestivalGift, action: 'remind' | 'open') {
    const token = auth.user && checkinToken(auth.user.id)
    if (!token) return
    const read = action === 'open'
    const recorded = read ? opened : reminded
    if (recorded.has(item.id) || (read ? item.is_read : item.is_reminded)) return
    recorded.add(item.id)
    if (read) item.is_read = true
    else item.is_reminded = true
    void supabase.rpc(read ? 'confirm_announcement_read' : 'mark_festival_reminded', {
      p_announcement_id: item.id, p_session_token: token,
    }).then(({ data, error }) => {
      if (error || !data) recorded.delete(item.id)
    })
  }

  return { gifts, foreground, record }
}
