import { readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import puppeteer, { type Page } from 'puppeteer-core'
import { Phone } from '../server/stand-ins.ts'
import { pages } from '../built/pages.js'
import worker from '../server/worker.ts'
import { news } from './news.ts'

// Serves dist the way Cloudflare does, with the real Worker in front of the stand-ins for Supabase and Google.
export const env = {
  SITE: 'https://santa.example',
  SUPABASE_URL: 'https://project.supabase.example',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
  GOOGLE_CLIENT_ID: 'our-site.apps.googleusercontent.com',
  TURNSTILE_SECRET_KEY: 'turnstile_test',
  ADMIN_EMAIL: 'Ada@example.com',
  RESEND_KEY: 're_test',
  WRAPPED_READY: 'yes',
  PAGES: pages,
  VISITOR_LIMIT: { limit: async () => ({ success: true }) },
}

// Like the real Turnstile, this accepts each token once. The stand-in alone would accept it again and again.
const standIns = globalThis.fetch
const usedTokens = new Set<string>()
globalThis.fetch = async (input, init) => {
  if (!String(input).includes('/siteverify')) return standIns(input, init)
  const body = JSON.parse(String(init!.body))
  const isNew = /^human-/.test(body.response) && !usedTokens.has(body.response)
  usedTokens.add(body.response)
  return standIns(input, { ...init, body: JSON.stringify({ ...body, response: isNew ? 'human' : 'used' }) })
}

const dist = new URL('../dist/', import.meta.url)
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.gif': 'image/gif', '.png': 'image/png' }
const isFile = (name: string) => statSync(new URL(name, dist), { throwIfNoEntry: false })?.isFile()
const headerRules = readFileSync(new URL('_headers', dist), 'utf8')
  .trim()
  .split('\n\n')
  .map((block) => {
    const [path, ...lines] = block.split('\n')
    return { prefix: path!.replace('*', ''), headers: lines.map((line) => line.trim().split(/: (.*)/).slice(0, 2) as [string, string]) }
  })

/** What the browsers sent, in order. */
export const received: { route: string; body: string }[] = []

const server = createServer(async (request, response) => {
  const url = new URL(request.url!, site)
  if (url.pathname.startsWith('/api/')) {
    const chunks = await request.toArray()
    const headers = new Headers(request.headers as Record<string, string>)
    headers.set('cf-connecting-ip', '203.0.113.7')
    const body = chunks.length ? Buffer.concat(chunks) : undefined
    received.push({ route: `${request.method} ${url.pathname}`, body: String(body ?? '') })
    const reply = await worker.fetch(new Request(url, { method: request.method, headers, body }), env, { waitUntil() {} })
    response.writeHead(reply.status, { 'content-type': reply.headers.get('content-type') ?? 'application/json', 'set-cookie': reply.headers.getSetCookie() })
    return response.end(await reply.text())
  }
  // Like Cloudflare, /privacy is privacy.html, and an address with no file gets the site.
  const file = url.pathname.slice(1)
  const name = [file, `${file}.html`].find((name) => name && isFile(name)) ?? 'index.html'
  for (const rule of headerRules) if (url.pathname.startsWith(rule.prefix)) response.setHeaders(new Map(rule.headers))
  response.setHeader('content-type', types[extname(name)]!)
  response.end(readFileSync(new URL(name, dist)))
})
await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
export const site = `http://localhost:${(server.address() as { port: number }).port}`

if (!process.env.BROWSER) throw new Error('Set BROWSER to the path of a Chrome or Chromium program.')
const browser = await puppeteer.launch({
  executablePath: process.env.BROWSER,
  headless: 'shell',
  // Visitors without touch have a mouse, even when the computer running this has none.
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4'],
})
export async function closeSite() {
  await browser.close()
  server.close()
}

const fakeTurnstile = `window.turnstile = {
  render(box, options) { setTimeout(() => options.callback('human-' + crypto.randomUUID())); return 'widget' },
  remove() {},
}`
const fakeGoogle = `{
  let options
  window.google = { accounts: { id: {
    initialize(given) { options = given },
    renderButton(box, { locale }) {
      const button = document.createElement('button')
      button.textContent = locale === 'el' ? 'Συνέχεια με Google' : 'Continue with Google'
      button.onclick = async () => options.callback({ credential: await window.signInWithGoogle(options.nonce) })
      box.append(button)
    },
  } } }
}`

/** Generous, because a small computer is slow to start. */
const PATIENCE = 15_000

type Options = { width?: number; height?: number; userAgent?: string; scale?: number; language?: string; touch?: boolean; newsSeen?: boolean }

/** Someone with their own browser and Google account. */
export class Visitor {
  readonly page: Page
  readonly requests: string[] = []
  readonly problems: string[] = []
  offline = false

  private constructor(page: Page) {
    this.page = page
  }

  static async open(name: string, path = '/', { width = 390, height = 844, userAgent, scale = 1, language = 'en-GB', touch = true, newsSeen = true }: Options = {}) {
    const context = await browser.createBrowserContext()
    const visitor = new Visitor(await context.newPage())
    const { page, requests, problems } = visitor
    page.on('pageerror', (error) => problems.push(String(error)))
    page.on('console', (message) => {
      if (/Content Security Policy/.test(message.text())) problems.push(message.text())
    })
    await page.setViewport({ width, height, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale })
    if (userAgent) await page.setUserAgent({ userAgent })
    await page.evaluateOnNewDocument((language) => Object.defineProperty(navigator, 'languages', { value: [language, 'fr'] }), language)
    // Only the tests of the What's new card want to see it.
    if (newsSeen) await page.evaluateOnNewDocument((id) => { localStorage.newsSeen = id }, news[0]!.id)
    await page.exposeFunction('signInWithGoogle', (nonce: string) => new Phone(name).googleToken({ name, nonce }))
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const { origin, pathname } = new URL(request.url())
      const script = (body: string) => request.respond({ contentType: 'text/javascript', body })
      if (origin === 'https://challenges.cloudflare.com') return script(fakeTurnstile)
      if (origin === 'https://accounts.google.com') return script(fakeGoogle)
      requests.push(`${request.method()} ${pathname}`)
      return visitor.offline ? request.abort('internetdisconnected') : request.continue()
    })
    await page.goto(site + path)
    return visitor
  }

  /** Waits for a screen whose heading holds this text. */
  async sees(heading: string, timeout = PATIENCE) {
    await this.page
      .waitForFunction((text) => document.querySelector('h1')?.textContent?.includes(text), { timeout }, heading)
      .catch(async () => {
        throw new Error(`expected the screen "${heading}" but saw: ${await this.text()}`)
      })
  }

  async text() {
    return this.page.$eval('body', (body) => body.innerText.replace(/\s+/g, ' ').trim())
  }

  async waitForText(text: string) {
    await this.page.waitForFunction((text) => document.body.innerText.replace(/\s+/g, ' ').includes(text), { timeout: PATIENCE }, text).catch(async () => {
      throw new Error(`expected "${text}" but saw: ${await this.text()}`)
    })
  }

  /** Presses a button by the name a screen reader would say. */
  async press(name: string) {
    await this.page.locator(`::-p-aria([name="${name}"][role="button"])`).setTimeout(PATIENCE).click()
  }

  async type(selector: string, text: string) {
    await this.page.locator(selector).setTimeout(PATIENCE).fill(text)
  }

  async close() {
    await this.page.browserContext().close()
  }
}
