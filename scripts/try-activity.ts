// Writes one HTML file with the admin's Analytics page in it, with made-up friends, to try before anything is online.
// The page and its script are the real ones. Everything is inside the file. The file never goes in the repo.
// Run: node scripts/try-activity.ts <out.html>
import { writeFileSync } from 'node:fs'
import { build, type Rolldown } from 'vite'
import { buildPage } from './build-pages.ts'

const out = process.argv[2]
if (!out) throw new Error('Say where to write it: node scripts/try-activity.ts <out.html>')

const page = await buildPage('activity')
const { output } = (await build({
  configFile: false,
  logLevel: 'warn',
  build: { write: false, modulePreload: false, assetsInlineLimit: () => true, rolldownOptions: { input: new URL('try-activity-host.ts', import.meta.url).pathname, output: { codeSplitting: false } } },
})) as Rolldown.RolldownOutput
if (output.length !== 1) throw new Error(`the page must be one file, but it makes ${output.map((file) => file.fileName)}`)
const host = output[0].code
if (/<\/script/i.test(host)) throw new Error('the page code would end its own script element')

const inner = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#ffd23f"><title>Analytics</title></head>
<body><main id="app"></main><dialog id="dialog" aria-labelledby="dialog-title"></dialog>
<script>var tryPage = ${JSON.stringify(page).replace(/</g, '\\u003c')}</script>
<script type="module">${host}</script></body></html>`

writeFileSync(out, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Analytics with made-up friends</title>
<style>
body { margin: 0; background: #e9e6f2; color: #1b1726; font: 600 15px/1.4 system-ui, sans-serif; }
header { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; gap: 8px 20px; padding: 10px 14px; background: #1b1726; color: #fff; }
header label { display: flex; align-items: center; gap: 8px; }
select { min-height: 40px; padding: 0 10px; border: 0; border-radius: 10px; font: inherit; }
main { display: flex; align-items: flex-start; gap: 24px; padding: 20px; overflow: hidden; }
iframe { box-sizing: border-box; flex: none; border: 3px solid #1b1726; border-radius: 20px; background: #fff; }
.phone { width: 396px; height: 850px; }
/* The PC is drawn smaller when the window is too narrow for both. */
.pc { width: 1286px; height: calc(850px / var(--fit, 1)); transform: scale(var(--fit, 1)); transform-origin: 0 0; }
@media (max-width: 700px) { main { padding: 0; } .phone { width: 100%; height: calc(100dvh - 110px); border: 0; border-radius: 0; } .pc { display: none; } }
</style>
</head>
<body>
<header>
  <label>When <select id="state"><option value="drawn">Now</option><option value="gifts">After the gifts</option><option value="wrapped">Wrapped is open</option><option value="new">The first day, nobody came yet</option></select></label>
  <label>Language <select id="lang"><option value="en">English</option><option value="el">Ελληνικά</option></select></label>
  <span>The friends are made up.</span>
</header>
<main><iframe class="phone" title="On a phone"></iframe><iframe class="pc" title="On a PC"></iframe></main>
<script>
const inner = URL.createObjectURL(new Blob([${JSON.stringify(inner).replace(/</g, '\\u003c')}], { type: 'text/html' }))
const pick = (id) => document.getElementById(id)
const [state, lang] = location.hash.slice(1).split('.')
if (state) pick('state').value = state
if (lang) pick('lang').value = lang
function show() {
  for (const frame of document.querySelectorAll('iframe')) {
    const fresh = frame.cloneNode()
    fresh.src = inner + '#' + pick('state').value + '.' + pick('lang').value
    frame.replaceWith(fresh)
  }
}
for (const id of ['state', 'lang']) pick(id).onchange = show
const fit = () => document.body.style.setProperty('--fit', Math.max(0.3, Math.min(1, (document.documentElement.clientWidth - 460) / 1286)))
addEventListener('resize', fit)
fit()
show()
</script>
</body>
</html>
`)
console.log(`${out}: ${Math.round((page.length + host.length) / 1024)} KB`)
