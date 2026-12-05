import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { sectionMeta, withPageMeta } from './src/pageMeta.js'

// Writes gamba.html, admin.html and help.html next to index.html, each with its own
// title, description and embed tags, so link previews for those sections do
// not describe the club dashboards.
function sectionPages(): Plugin {
  return {
    name: 'section-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') return
      const html = String(index.source)
      for (const [section, meta] of Object.entries(sectionMeta)) {
        this.emitFile({ type: 'asset', fileName: `${section}.html`, source: withPageMeta(html, meta) })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // CI sets GITHUB_REPOSITORY on process.env; loadEnv only reads .env files.
  const repository = String(process.env.GITHUB_REPOSITORY || env.GITHUB_REPOSITORY || '')
    .split('/')
    .pop()
  const pagesBase = repository ? `/${repository}/` : '/DustBunnyDashboard/'

  return {
    base: mode === 'public' ? pagesBase : '/',
    plugins: [react(), sectionPages()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      proxy: {
        '/api': process.env.TAZUNA_API_PROXY || 'http://127.0.0.1:3000',
      },
    },
  }
})
