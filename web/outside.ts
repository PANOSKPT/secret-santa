import { api, Problem } from './api.ts'
import { GOOGLE_CLIENT_ID, TURNSTILE_SITE_KEY } from './config.ts'
import { language } from './words.ts'

declare const google: {
  accounts: {
    id: {
      initialize(options: { client_id: string; nonce: string; callback(reply: { credential: string }): void }): void
      renderButton(box: HTMLElement, options: object): void
    }
  }
}
declare const turnstile: { render(box: HTMLElement, options: object): string; remove(widget: string): void }

const scripts = new Map<string, Promise<void>>()
function loadScript(src: string) {
  const loading =
    scripts.get(src) ??
    new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.onload = () => resolve()
      script.onerror = () => {
        scripts.delete(src)
        reject(new Problem('offline'))
      }
      document.head.append(script)
    })
  scripts.set(src, loading)
  return loading
}

/* Turnstile, the "are you human" check. A token works once, so every try needs a new one. */

let widget: string | undefined
let token: string | undefined
let failed = false
let settle: (passed: boolean) => void = () => {}

export async function startHumanCheck() {
  const box = document.getElementById('human')!
  const fail = () => {
    failed = true
    settle(false)
    return true
  }
  token = undefined
  failed = false
  try {
    await loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit')
  } catch {
    return fail()
  }
  if (!box.isConnected) return
  if (widget) turnstile.remove(widget)
  widget = turnstile.render(box, {
    sitekey: TURNSTILE_SITE_KEY,
    appearance: 'interaction-only',
    size: 'flexible',
    theme: 'light',
    language: language(),
    callback(passed: string) {
      token = passed
      settle(true)
    },
    'before-interactive-callback': () => box.classList.add('asking'),
    'expired-callback': () => (token = undefined),
    'error-callback': fail,
  })
}

export async function humanToken() {
  if (failed) startHumanCheck()
  if (!token) {
    await new Promise<void>((resolve, reject) => {
      settle = (passed) =>
        passed ? resolve() : reject(new Problem('not-human'))
      setTimeout(settle, 30_000, false)
    })
  }
  const once = token
  token = undefined
  return once
}

/* Google's own button */

export async function showGoogleButton(box: HTMLElement, onLogin: (idToken: string) => void) {
  const [{ nonce }] = await Promise.all([
    api<{ nonce: string }>('GET /api/nonce'),
    loadScript(`https://accounts.google.com/gsi/client?hl=${language()}`),
  ])
  if (!box.isConnected) return
  google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    nonce,
    callback: ({ credential }) => onLogin(credential),
  })
  box.replaceChildren()
  box.className = 'ready'
  google.accounts.id.renderButton(box, {
    theme: 'filled_black',
    shape: 'pill',
    size: 'large',
    text: 'continue_with',
    locale: language(),
    width: Math.min(400, box.offsetWidth), // Google's limit.
  })
}

/** Google refuses to log anyone in inside another app's built-in browser. */
export const isInAppBrowser = () =>
  /FBAN|FBAV|FB_IAB|Instagram|Messenger|Snapchat|TikTok|musical_ly|Bytedance|Line\/|MicroMessenger|Twitter|LinkedInApp|Pinterest|; wv\)/i.test(
    navigator.userAgent,
  ) ||
  (/iPhone|iPad|iPod/.test(navigator.userAgent) &&
    !/Safari\//.test(navigator.userAgent) &&
    !matchMedia('(display-mode: standalone)').matches)
