import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { defineConfig } from 'vite'
import { sharePages } from './share-pages.ts'

// The sprites, fonts and shared styles live in ../design, so the prototype and the site use the same files.
export default defineConfig({
  build: { outDir: '../dist', emptyOutDir: true, modulePreload: { polyfill: false }, rolldownOptions: { input: ['web/index.html', 'web/privacy.html'] } },
  plugins: [{
    name: 'share-pages',
    writeBundle({ dir }) {
      for (const [file, page] of sharePages(readFileSync(join(dir!, 'index.html'), 'utf8'))) {
        mkdirSync(dirname(join(dir!, file)), { recursive: true })
        writeFileSync(join(dir!, file), page)
      }
    },
  }],
})
