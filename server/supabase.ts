export type Env = {
  SITE: string
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
  SUPABASE_SECRET_KEY: string
  GOOGLE_CLIENT_ID: string
  TURNSTILE_SECRET_KEY: string
  ADMIN_EMAIL: string
  RESEND_KEY: string
  /** 'yes' once the story at the end is finished. Until then the admin cannot open it. */
  WRAPPED_READY: string
  /** The code of the pages that come later, from scripts/build-pages.ts. They are never in dist, where anyone could fetch them. */
  PAGES: { gifts: string; wrapped: string; wrappedEach: string; steps: string; try: string; activity: string }
  VISITOR_LIMIT: { limit(visitor: { key: string }): Promise<{ success: boolean }> }
}

export class Refusal extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

type Tokens = { access_token: string; refresh_token: string; expires_in: number }
export type Login = Tokens & { user: { id: string; email: string } }

const YEAR = 365 * 24 * 60 * 60

/** One API request: the visitor's cookies, and the Supabase calls made for them. */
export class Visit {
  readonly ip: string
  /** Whether they are on a phone. Of what the browser says about itself, only this yes or no is ever used. */
  readonly onPhone: boolean
  readonly setCookies: string[] = []
  private readonly env: Env
  private readonly cookies: Record<string, string | undefined>

  constructor(request: Request, env: Env) {
    this.env = env
    this.ip = request.headers.get('cf-connecting-ip') ?? '0.0.0.0'
    this.onPhone = /Mobi|Android|iPhone|iPad/i.test(request.headers.get('user-agent') ?? '')
    this.cookies = Object.fromEntries((request.headers.get('cookie') ?? '').split('; ').map((c) => c.split('=')))
  }

  cookie(name: string) {
    return this.cookies[`__Host-${name}`]
  }

  setCookie(name: string, value: string, maxAge: number) {
    this.cookies[`__Host-${name}`] = value
    this.setCookies.push(`__Host-${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`)
  }

  saveLogin(tokens: Tokens) {
    this.setCookie('access', tokens.access_token, tokens.expires_in)
    this.setCookie('refresh', tokens.refresh_token, YEAR)
  }

  forgetLogin() {
    this.setCookie('access', '', 0)
    this.setCookie('refresh', '', 0)
  }

  /** Supabase Auth. The address lets it limit each visitor instead of this server. */
  auth(path: string, body?: object, headers?: HeadersInit) {
    return fetch(`${this.env.SUPABASE_URL}/auth/v1/${path}`, {
      method: 'POST',
      headers: {
        apikey: this.env.SUPABASE_SECRET_KEY,
        'sb-forwarded-for': this.ip,
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    })
  }

  /** A database function run as this server, which may do anything. */
  async asServer<T = string | null>(name: string, args: object = {}): Promise<T> {
    return result(name, await this.rpc(name, args, { apikey: this.env.SUPABASE_SECRET_KEY }))
  }

  /** A database function run with the visitor's own login. */
  async asMember<T>(name: string, args: object = {}): Promise<T> {
    let response = this.cookie('access') ? await this.memberCall(name, args) : undefined
    if (!response || response.status === 401) {
      await this.refreshLogin()
      response = await this.memberCall(name, args)
    }
    return result(name, response)
  }

  /** The same for someone whose login works right now, and null for anyone else. It changes no cookies. */
  async ifLoggedIn<T>(name: string, args: object = {}): Promise<T | null> {
    const response = this.cookie('access') ? await this.memberCall(name, args) : undefined
    return response && response.status !== 401 ? result(name, response) : null
  }

  private memberCall(name: string, args: object) {
    return this.rpc(name, args, {
      apikey: this.env.SUPABASE_PUBLISHABLE_KEY,
      authorization: `Bearer ${this.cookie('access')}`,
    })
  }

  private async refreshLogin() {
    const refresh_token = this.cookie('refresh')
    if (!refresh_token) throw new Refusal(401, 'logged-out')
    const response = await this.auth('token?grant_type=refresh_token', { refresh_token })
    if (response.status === 400) {
      this.forgetLogin()
      throw new Refusal(401, 'logged-out')
    }
    if (!response.ok) throw new Refusal(503, 'try-again')
    this.saveLogin((await response.json()) as Tokens)
  }

  private rpc(name: string, args: object, headers: HeadersInit) {
    return fetch(`${this.env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      // A missing argument would make the function impossible to find, so it is sent as null.
      body: JSON.stringify(args, (_, value) => value ?? null),
      signal: AbortSignal.timeout(15_000),
    })
  }
}

async function result(name: string, response: Response) {
  if (response.status === 204) return null
  if (response.ok) return response.json()
  const { code } = (await response.json().catch(() => ({}))) as { code?: string }
  console.error(`${name} failed: ${response.status} ${code}`)
  throw response.status === 400 || response.status === 409
    ? new Refusal(400, 'bad-request')
    : new Refusal(502, 'server-error')
}
