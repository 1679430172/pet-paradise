import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Only ship a directory of page metadata in the app. The HTML stays a separate static asset.
function festivalCatalog() {
  const root = join(process.cwd(), 'public', 'festivals')
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true }).flatMap(dir => {
    const key = dir.name
    const page = join(root, key, 'index.html')
    if (!dir.isDirectory() || !existsSync(page)) return []
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(key)) throw new Error('节日目录名无效：' + key)
    const file = join(root, key, 'festival.json')
    const meta = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
    const name = meta.name?.trim() || readFileSync(page, 'utf8').match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || key
    return [{
      key, name,
      icon: meta.icon?.trim() || '🎁',
      title: (meta.title?.trim() || name).slice(0, 50),
      wish: meta.wish?.trim() || '',
      classAction: meta.classAction?.trim() || '为全班打开祝福',
      waitForReady: meta.waitForReady === true,
    }]
  })
}

export default defineConfig({
  plugins: [vue()],
  define: { __FESTIVALS__: JSON.stringify(festivalCatalog()) },
  base: process.env.DEPLOY_TARGET === 'github' ? '/pet-paradise/' : '/',
})
