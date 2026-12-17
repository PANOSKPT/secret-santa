import { defineConfig } from 'vite'

// The sprites, fonts and shared styles live in ../design, so the prototype and the site use the same files.
export default defineConfig({ build: { outDir: '../dist', emptyOutDir: true, modulePreload: { polyfill: false }, rolldownOptions: { input: ['web/index.html', 'web/privacy.html'] } } })
