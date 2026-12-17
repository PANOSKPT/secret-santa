// Draws the pictures for sharing an update from web/news.ts, in English and Greek: the link preview the site serves,
// into web/public/updates, and an Instagram story to post by hand. The layout is share.html.
// Run: BROWSER=/path/to/chrome node design/share.ts [id, the newest by default] [folder for the stories, here by default]
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import puppeteer from 'puppeteer-core'
import { news } from '../web/news.ts'

const [id = news[0]!.id, stories = '.'] = process.argv.slice(2)
const entry = news.find((entry) => entry.id === id)
if (!entry) throw new Error(`web/news.ts has no entry ${id}`)
if (!process.env.BROWSER) throw new Error('Set BROWSER to the path of a Chrome or Chromium program.')

const root = new URL('../', import.meta.url)
const address = new URL(readFileSync(new URL('web/index.html', root), 'utf8').match(/property="og:url" content="([^"]+)"/)![1]!).host
const words = {
  en: { sticker: 'NEW', cta: 'See what’s new at' },
  el: { sticker: 'ΝΕΟ', cta: 'Δες τι νέο υπάρχει στο' },
}
// One cheering frame each, so the animals do not all strike the same pose.
const frames = [4, 3]

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
function picture(kind: 'preview' | 'story', language: 'en' | 'el') {
  const { title, text } = entry![language]
  const cast = `<div class="cast ${entry!.animals.length < 3 ? 'few' : ''}">${entry!.animals
    .map((animal, i) => `<i class="sprite ${animal}" style="--frame:${frames[i % frames.length]}"></i>`).join('')}</div>`
  const sticker = `<span class="sticker">${words[language].sticker}</span>`
  return kind === 'preview'
    ? `<div class="sky">${sticker}<h1>${escape(title)}</h1></div>${cast}<div class="snow"></div>`
    : `<div class="sky"><div class="brand">Secret Santa ${sticker}</div><h1>${escape(title)}</h1><p>${escape(text)}</p></div>${cast}
      <div class="snow"><p>${words[language].cta}</p><span class="address">${address}</span></div>`
}

const types: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' }
const server = createServer((request, response) => {
  const file = new URL(`design${new URL(request.url!, 'http://x').pathname}`, root)
  if (!file.pathname.startsWith(new URL('design/', root).pathname) || !existsSync(file)) return response.writeHead(404).end()
  response.writeHead(200, { 'content-type': types[extname(file.pathname)] ?? 'application/octet-stream' }).end(readFileSync(file))
})
await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: 'shell', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] })

try {
  const page = await browser.newPage()
  const sizes = { preview: [600, 315], story: [540, 960] } as const
  mkdirSync(new URL('web/public/updates/', root), { recursive: true })
  mkdirSync(stories, { recursive: true })
  for (const kind of ['preview', 'story'] as const) {
    for (const language of ['en', 'el'] as const) {
      const [width, height] = sizes[kind]
      await page.setViewport({ width, height, deviceScaleFactor: 2 })
      await page.goto(`http://localhost:${(server.address() as { port: number }).port}/share.html`)
      await page.evaluate(async (kind, language, body) => {
        document.documentElement.lang = language
        document.body.className = kind
        document.body.innerHTML = body
        await Promise.all([...document.fonts].map((font) => font.load()))
        // A title too long for its line gets smaller until it fits.
        const title = document.querySelector('h1')!
        for (let size = parseFloat(getComputedStyle(title).fontSize); title.scrollWidth > title.clientWidth; size -= 2) title.style.fontSize = `${size}px`
      }, kind, language, picture(kind, language))
      await page.waitForNetworkIdle()
      const file = kind === 'preview' ? new URL(`web/public/updates/${entry.id}-${language}.png`, root).pathname : join(stories, `story-${entry.id}-${language}.png`)
      await page.screenshot({ path: file as `${string}.png` })
      console.log(file)
    }
  }
} finally {
  await browser.close()
  server.close()
}
