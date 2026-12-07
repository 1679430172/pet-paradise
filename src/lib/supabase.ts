import { createClient } from '@supabase/supabase-js'
import { cloudbaseLocal, cloudbaseLocalFetch } from './cloudbase-local'

// Docker serves this path through Nginx on both the domain and IP origins.
// Local development and GitHub Pages keep their direct connection by default.
const proxyPath = import.meta.env.VITE_SUPABASE_PROXY_PATH?.trim()
const supabaseUrl = cloudbaseLocal ? `${window.location.origin}/__pet_cloudbase` : proxyPath
  ? new URL(proxyPath, window.location.origin).href.replace(/\/$/, '')
  : import.meta.env.VITE_SUPABASE_URL || 'https://ctffjscvkspyqnihvetf.supabase.co'
const supabaseAnonKey = cloudbaseLocal ? 'local-cloudbase-adapter' : import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_6Cc1YHvGqR7HZvKqGRMAwA_X4t0Uq9Z'

const cloudbaseOptions = cloudbaseLocal ? { global: { fetch: cloudbaseLocalFetch }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } } : undefined
export const supabase = createClient(supabaseUrl, supabaseAnonKey, cloudbaseOptions)

export const loginAuditSupabase = createClient(supabaseUrl, supabaseAnonKey, {
  ...cloudbaseOptions,
  auth: {
    storage: window.sessionStorage,
    storageKey: 'pet-login-audit-auth',
    detectSessionInUrl: false,
  },
})

export function loginAuditEmail(profileId: string) {
  return `${profileId}@admin.pet-paradise.example`
}

export async function clearLoginAuditSession() {
  try {
    await loginAuditSupabase.auth.signOut({ scope: 'local' })
  } finally {
    sessionStorage.removeItem('pet-login-audit-auth')
  }
}
