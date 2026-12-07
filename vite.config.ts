import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

function localRegistration() {
  const script = fileURLToPath(new URL('./scripts/cloudbase-student-preview.cjs', import.meta.url))
  return {
    name: 'local-cloudbase-registration',
    configureServer(server: import('vite').ViteDevServer) {
      server.middlewares.use('/__pet_cloudbase_registration', (request, response) => {
        response.setHeader('Cache-Control', 'no-store')
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        if (request.method !== 'POST' || request.headers.origin !== 'http://127.0.0.1:5177') {
          response.statusCode = 403
          response.end(JSON.stringify({ status: 'forbidden' }))
          return
        }
        execFile(process.execPath, [script, '--registration'], { timeout: 20_000, windowsHide: true }, (error, output) => {
          try {
            if (error) throw error
            const row = JSON.parse(JSON.parse(output).data.Rows[0])
            response.end(JSON.stringify(JSON.parse(row[0])))
          } catch {
            response.statusCode = 502
            response.end(JSON.stringify({ status: 'temporarily_unavailable' }))
          }
        })
      })
    },
  }
}

export default defineConfig(({ command, mode }) => ({
  plugins: [vue(), command === 'serve' && mode === 'cloudbase-local' && localRegistration()],
  base: process.env.DEPLOY_TARGET === 'github' ? '/pet-paradise/' : '/',
  server: command === 'serve' && mode === 'cloudbase-local' ? {
    host: '127.0.0.1',
    port: 5177,
    strictPort: true,
    proxy: {
      '/__pet_cloudbase_login': {
        target: 'http://127.0.0.1:4317', changeOrigin: true,
        rewrite: () => '/preview/app-login',
      },
      '/__pet_cloudbase/rest/v1': {
        target: 'https://foolish-hummingbird-d2bl08f4f601.api.tcloudbasegateway.com', changeOrigin: true,
        rewrite: path => path.replace(/^\/__pet_cloudbase\/rest\/v1/, '/v1/rdb/rest'),
      },
      '/__pet_cloudbase/v1/storages': {
        target: 'https://foolish-hummingbird-d2bl08f4f601.api.tcloudbasegateway.com', changeOrigin: true,
        rewrite: path => path.replace(/^\/__pet_cloudbase/, ''),
      },
    },
  } : undefined,
}))
