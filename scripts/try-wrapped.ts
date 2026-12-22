// Writes one HTML file with the admin's preview in it, the real slides with made-up friends, to try before anything is online.
// Fonts, art and code are all inside it, so it opens straight from the file, also on a phone. The file never goes in the repo.
// Run: node scripts/try-wrapped.ts <out.html>
import { writeFileSync } from 'node:fs'
import { build, type Rolldown } from 'vite'
import { buildPage } from './build-pages.ts'

const out = process.argv[2]
if (!out) throw new Error('Say where to write it: node scripts/try-wrapped.ts <out.html>')

// The same script the Worker hands to the admin, built the same way.
const page = await buildPage('try')
const { output } = (await build({
  configFile: false,
  logLevel: 'warn',
  build: { write: false, modulePreload: false, assetsInlineLimit: () => true, rolldownOptions: { input: new URL('try-host.ts', import.meta.url).pathname } },
})) as Rolldown.RolldownOutput
if (output.length !== 1) throw new Error(`the page around it must be one file, but it makes ${output.map((file) => file.fileName)}`)
const host = output[0].code
if (/<\/script/i.test(host)) throw new Error('the page code would end its own script element')

writeFileSync(out, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#c5ec4b">
<title>Wrapped with made-up friends</title>
</head>
<body>
<main id="app"></main>
<dialog id="dialog" aria-labelledby="dialog-title"></dialog>
<script>var tryPage = ${JSON.stringify(page).replace(/</g, '\\u003c')}</script>
<script type="module">${host}</script>
</body>
</html>
`)
console.log(`${out}: ${Math.round((page.length + host.length) / 1024)} KB`)
