import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { defineConfig } from 'vite'
import { news } from './news.ts'
import { sharePages } from './share-pages.ts'

// The sprites, fonts and shared styles live in ../design, so the prototype and the site use the same files.
export default defineConfig({
  build: { outDir: '../dist', emptyOutDir: true, modulePreload: { polyfill: false }, rolldownOptions: { input: ['web/index.html', 'web/privacy.html'] } },
  plugins: [{
    name: 'share-pages',
    writeBundle({ dir }) {
      // A share link whose preview picture is missing would show a broken preview, so the build stops instead.
      for (const entry of news) for (const language of ['en', 'el']) {
        const picture = new URL(`public/updates/${entry.id}-${language}.png`, import.meta.url)
        if (!existsSync(picture)) throw new Error(`Draw the pictures for ${entry.id} first: node design/share.ts ${entry.id} <folder>`)
      }
      for (const [file, page] of sharePages(readFileSync(join(dir!, 'index.html'), 'utf8'))) {
        mkdirSync(dirname(join(dir!, file)), { recursive: true })
        writeFileSync(join(dir!, file), page)
      }
    },
  }],
})
