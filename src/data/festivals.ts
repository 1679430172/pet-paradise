export interface Festival {
  key: string
  name: string
  icon: string
  title: string
  wish: string
  classAction: string
  waitForReady: boolean
}

declare const __FESTIVALS__: Festival[]
export const festivals = __FESTIVALS__

export function getFestival(key?: string | null) {
  return festivals.find(festival => festival.key === key)
}

export function festivalUrl(key: string, recipient: string, wish: string) {
  const festival = getFestival(key)
  if (!festival) return null
  const params = new URLSearchParams({ recipient: recipient.slice(0, 60), wish: wish.slice(0, 220) })
  return `${import.meta.env.BASE_URL}festivals/${festival.key}/index.html#${params}`
}
