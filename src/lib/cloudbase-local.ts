import type { Profile } from '../stores/auth'

export const cloudbaseLocal = import.meta.env.MODE === 'cloudbase-local' || import.meta.env.MODE === 'cloudbase-production'
export const cloudbaseProduction = import.meta.env.MODE === 'cloudbase-production'
export const cloudbaseGateway = import.meta.env.VITE_CLOUDBASE_GATEWAY ||
  'https://foolish-hummingbird-d2bl08f4f601.api.tcloudbasegateway.com'
const sessionKey = 'pet_cloudbase_local_access_token'
let token = cloudbaseLocal ? sessionStorage.getItem(sessionKey) ?? undefined : undefined

interface RegistrationInfo {
  enabled: boolean
  classes: { id: string; username: string; class_name: string | null }[]
}

let registrationRequest: Promise<RegistrationInfo> | undefined

export function readCloudbaseLocalRegistration() {
  registrationRequest ??= fetch('/__pet_cloudbase_registration', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  }).then(async response => {
    if (!response.ok) throw new Error('班级与注册设置加载失败')
    return await response.json() as RegistrationInfo
  }).finally(() => { registrationRequest = undefined })
  return registrationRequest
}

export function clearCloudbaseLocalSession() {
  token = undefined
  if (cloudbaseLocal) sessionStorage.removeItem(sessionKey)
}

export async function signInCloudbaseLocal(username: string, password: string, teacherId?: string, signup = false): Promise<Profile> {
  clearCloudbaseLocalSession()
  const response = await fetch(signup ? '/__pet_cloudbase_signup' : '/__pet_cloudbase_login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password, teacherId: teacherId || null }),
  })
  const result = await response.json()
  if (result.status === 'invalid_credentials') throw new Error('用户名或密码错误')
  if (result.status === 'class_required') throw new Error('该名字存在于多个班级，请选择班级后登录')
  if (result.status === 'registration_closed') throw new Error('账号注册已关闭，请联系管理员')
  if (result.status === 'invalid_registration') throw new Error('请检查用户名、密码和班级')
  if (result.status === 'class_unavailable') throw new Error('所选班级暂不可用')
  if (result.status === 'account_exists') throw new Error('该账号已存在，请直接登录')
  if (result.status === 'rate_limited') throw new Error('操作过于频繁，请稍后再试')
  if (!response.ok || result.status !== 'ok' || !result.profile || typeof result.token !== 'string') {
    throw new Error('CloudBase 登录暂不可用')
  }
  token = result.token
  sessionStorage.setItem(sessionKey, result.token)
  return result.profile
}

export async function restoreCloudbaseLocalSession(): Promise<Profile | null> {
  if (!token) return null
  const response = await cloudbaseLocalFetch(new URL('/__pet_cloudbase/rest/v1/rpc/read_my_pet_profile', window.location.origin), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  })
  if (!response.ok) return null
  const profile = await response.json()
  return profile && typeof profile.id === 'string' ? profile : null
}

export async function cloudbaseLocalFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = new Request(input, init)
  const url = new URL(request.url)
  if (url.origin !== window.location.origin || !(
    url.pathname.startsWith('/__pet_cloudbase/rest/v1/') ||
    /^\/__pet_cloudbase\/v1\/storages\/object\/(?:sign\/)?(?:pet-checkins|pet-diary)\//.test(url.pathname)
  )) {
    return new Response(JSON.stringify({ message: '此 CloudBase 接口尚未接入', code: 'LOCAL_UNMAPPED' }), {
      status: 501, headers: { 'Content-Type': 'application/json' },
    })
  }
  const headers = new Headers(request.headers)
  headers.delete('apikey')
  headers.delete('authorization')
  if (token) headers.set('authorization', `Bearer ${token}`)
  return fetch(request, { headers })
}
