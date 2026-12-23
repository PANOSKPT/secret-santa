import { readdirSync, readFileSync } from 'node:fs'
import { after } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { dataDir } from '@electric-sql/pglite-prepopulatedfs'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose'
import worker from './worker.ts'

const SITE = 'https://santa.example'
export const PASSWORD = 'jingle bells'
export const env = {
  SITE,
  SUPABASE_URL: 'https://project.supabase.example',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
  GOOGLE_CLIENT_ID: 'our-site.apps.googleusercontent.com',
  TURNSTILE_SECRET_KEY: 'turnstile_test',
  ADMIN_EMAIL: 'Ada@example.com',
  RESEND_KEY: 're_test',
  WRAPPED_READY: 'yes',
  PAGES: { gifts: '// gifts', wrapped: '// wrapped', wrappedEach: '// wrapped for two', steps: '// steps', try: '// try', activity: '// activity' },
  VISITOR_LIMIT: { limit: async ({ key }: { key: string }) => ({ success: key !== visitors.tooFast }) },
}

const migrations = new URL('../supabase/migrations/', import.meta.url)

/** A database like the Supabase one, with the migrations that come before the one named. */
export async function newDatabase(beforeMigration = '~') {
  const db = await PGlite.create({ loadDataDir: await dataDir(), extensions: { pgcrypto } })
  after(() => db.close())
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role supabase_auth_admin;
    create schema extensions;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, google_sub text unique);
    create function auth.uid() returns uuid language sql stable
      as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    -- What projects that expose new tables by default do.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `)
  for (const file of readdirSync(migrations).sort()) {
    if (file < beforeMigration) await db.exec(readFileSync(new URL(file, migrations), 'utf8'))
  }
  return db
}
export const db = await newDatabase()

/** Runs SQL directly in the database as a Supabase role, the way someone holding its key could. */
export function asRole(role: string, userId: string | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId })])
    await tx.exec(`set local role ${role}`)
    return (await tx.query<Record<string, any>>(sql, params)).rows
  })
}

const google = await generateKeyPair('RS256')
const strangerKey = (await generateKeyPair('RS256')).privateKey
const googleJwks = { keys: [{ ...(await exportJWK(google.publicKey)), kid: 'key-1', alg: 'RS256' }] }

const logins = new Map<string, { userId: string; session: string; expired?: boolean }>()
export const supabase = { isDown: false, hasGoogle: true, hangs: false }
export const visitors = { tooFast: '' }

type Sent = { from: string; to: string[]; subject: string; text: string; html: string }
/** Like Resend, it gives the old answer when a key comes back. */
export const resend = { isDown: false, losesAnswers: false, sent: [] as Sent[], keys: new Set<string>() }

export async function reset() {
  logins.clear()
  Object.assign(supabase, { isDown: false, hasGoogle: true, hangs: false })
  visitors.tooFast = ''
  Object.assign(resend, { isDown: false, losesAnswers: false, sent: [], keys: new Set() })
  await db.exec(`
    truncate auth.users, public.draws, public.password_tries, public.join_passes cascade;
    update public.settings set password_hash = extensions.crypt('${PASSWORD}', extensions.gen_salt('bf', 4));
  `)
}

export function expireAccessTokens() {
  for (const [token, login] of logins) if (token.startsWith('access')) login.expired = true
}

const json = (status: number, body: unknown) => Response.json(body, { status })

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init)
  const url = new URL(request.url)
  const call = `${request.method} ${url.origin === env.SUPABASE_URL ? '' : url.origin}${url.pathname}`
  if (call === 'GET https://www.googleapis.com/oauth2/v3/certs') return json(200, googleJwks)
  if (call === 'POST https://challenges.cloudflare.com/turnstile/v0/siteverify') {
    const { secret, response } = (await request.json()) as any
    return json(200, { success: secret === env.TURNSTILE_SECRET_KEY && response === 'human' })
  }
  if (call === 'POST https://api.resend.com/emails/batch') {
    if (request.headers.get('authorization') !== `Bearer ${env.RESEND_KEY}`) return json(401, {})
    if (resend.isDown) return json(500, {})
    const key = request.headers.get('idempotency-key')!
    if (!resend.keys.has(key)) resend.sent.push(...((await request.json()) as Sent[]))
    resend.keys.add(key)
    if (resend.losesAnswers) throw new TypeError('connection lost')
    return json(200, { data: [] })
  }
  if (supabase.isDown) return json(503, {})
  // Only a caller with a time limit ever gets out.
  if (supabase.hangs) return init?.signal ? Promise.reject(new DOMException('too slow', 'TimeoutError')) : new Promise(() => {})
  if (call.startsWith('POST /rest/v1/rpc/')) return postgrest(request, url.pathname.split('/').at(-1)!)
  if (call === 'GET /auth/v1/settings') return json(200, { external: { google: supabase.hasGoogle } })
  if (call === 'POST /auth/v1/token') return supabaseToken(request, url.searchParams.get('grant_type')!)
  if (call === 'POST /auth/v1/logout') {
    const ending = logins.get(request.headers.get('authorization')!.replace('Bearer ', ''))
    if (!ending || ending.expired) return json(401, { error_code: 'no_authorization' })
    for (const [token, login] of logins) if (login.session === ending.session) logins.delete(token)
    return new Response(null, { status: 204 })
  }
  throw new Error(`no stand-in for ${call}`)
}

async function postgrest(request: Request, name: string) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '')
  const login = token === undefined ? undefined : logins.get(token)
  if (token !== undefined && (!login || login.expired)) return json(401, { code: 'PGRST303' })
  const role = login ? 'authenticated' : request.headers.get('apikey') === env.SUPABASE_SECRET_KEY ? 'service_role' : 'anon'

  const { rows } = await db.query<{ names: string[] | null; types: string[]; returns: string }>(
    `select proargnames names, proargtypes::oid[]::regtype[]::text[] types, prorettype::regtype::text returns
     from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`,
    [name],
  )
  const args = (await request.json()) as object
  const names = rows[0]?.names ?? []
  if (!rows[0] || names.join() !== Object.keys(args).join()) return json(404, { code: 'PGRST202' })
  const columns = names.map((arg, i) => `${arg} ${rows[0]!.types[i]}`).join()
  const from = names.length ? `from json_to_record($1) as args (${columns})` : ''
  try {
    const result = await asRole(
      role,
      login?.userId ?? null,
      `select public.${name}(${names.map((arg) => `args.${arg}`)}) as value ${from}`,
      names.length ? [JSON.stringify(args)] : [],
    )
    return rows[0].returns === 'void' ? new Response(null, { status: 204 }) : json(200, result[0]!.value)
  } catch (error) {
    const { code } = error as { code: string }
    return json(code === '23503' || code === '23505' ? 409 : code === '42501' ? 403 : 400, { code, message: String(error) })
  }
}

async function supabaseToken(request: Request, grantType: string) {
  const body = (await request.json()) as Record<string, string>
  if (grantType === 'refresh_token') {
    const login = logins.get(body.refresh_token!)
    const user = login && (await db.query('select from auth.users where id = $1', [login.userId])).rows[0]
    return user ? json(200, newLogin(login.userId, login.session)) : json(400, { error_code: 'refresh_token_not_found' })
  }
  return googleLogin(body.id_token!, body.nonce)
}

/** Follows IdTokenGrant in github.com/supabase/auth: checks the token, then asks the hook only about new people. */
export async function googleLogin(idToken: string, nonce: string | undefined) {
  const { payload } = await jwtVerify(idToken, google.publicKey, { audience: env.GOOGLE_CLIENT_ID })
  if (payload.nonce !== (nonce && (await hashOf(nonce)))) return json(400, { error: 'invalid nonce' })
  const known = await db.query<{ id: string }>('select id from auth.users where google_sub = $1', [payload.sub])
  if (known.rows[0]) return json(200, newLogin(known.rows[0].id))

  const refusal = await askHook(String(payload.email), 'google')
  if (refusal) return json(refusal.http_code, { msg: refusal.message })
  const created = await db.query<{ id: string }>(
    'insert into auth.users (email, google_sub) values ($1, $2) returning id',
    [payload.email, payload.sub],
  )
  return json(200, newLogin(created.rows[0]!.id))
}

export async function askHook(email: string, provider: string) {
  const event = { metadata: {}, user: { email, app_metadata: { provider, providers: [provider] } } }
  const [row] = await asRole('supabase_auth_admin', null, 'select public.before_user_created($1) as value', [event])
  return row!.value.error as { http_code: number; message: string } | undefined
}

function newLogin(userId: string, session: string = crypto.randomUUID()) {
  const token = crypto.randomUUID()
  logins.set(`access-${token}`, { userId, session })
  logins.set(`refresh-${token}`, { userId, session })
  return { access_token: `access-${token}`, refresh_token: `refresh-${token}`, expires_in: 3600, user: { id: userId } }
}

async function hashOf(text: string) {
  return Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(text))).toString('hex')
}

type Reply = { status: number; body: any; setCookies: string[] }

/** Someone's phone. It keeps cookies and talks only to the Worker. */
export class Phone {
  readonly name: string
  readonly email: string
  readonly cookies = new Map<string, string>()
  language?: string
  ip = `2001:db8:${(++phones).toString(16)}::1`

  constructor(name: string) {
    this.name = name
    this.email = `${name.toLowerCase()}@example.com`
  }

  async send(route: string, body?: object, origin: string | null = SITE): Promise<Reply> {
    const [method, path] = route.split(' ') as [string, string]
    const response = await worker.fetch(
      new Request(SITE + path, {
        method,
        headers: {
          cookie: [...this.cookies].map((pair) => pair.join('=')).join('; '),
          'cf-connecting-ip': this.ip,
          ...(origin && { origin }),
        },
        body: body && JSON.stringify(body),
      }),
      env,
      { waitUntil() {} },
    )
    const setCookies = response.headers.getSetCookie()
    for (const cookie of setCookies) {
      const [, name, value, maxAge] = cookie.match(/^([^=]+)=([^;]*);.*Max-Age=(\d+)/)!
      if (maxAge === '0') this.cookies.delete(name!)
      else this.cookies.set(name!, value!)
    }
    const text = await response.text()
    const isJson = response.headers.get('content-type')?.includes('json')
    return { status: response.status, body: isJson ? JSON.parse(text) : text, setCookies }
  }

  tryPassword(password: string) {
    return this.send('POST /api/password', { password, turnstile: 'human' })
  }

  async googleToken(claims: object = {}, key: 'google' | 'stranger' = 'google') {
    const { nonce } = (await this.send('GET /api/nonce')).body
    return new SignJWT({
      iss: 'https://accounts.google.com',
      aud: env.GOOGLE_CLIENT_ID,
      sub: `google-${this.email}`,
      email: this.email,
      email_verified: true,
      name: this.name,
      nonce,
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'key-1' })
      .sign(key === 'google' ? google.privateKey : strangerKey)
  }

  async login(password?: string, claims?: object, key?: 'google' | 'stranger') {
    return this.send('POST /api/login', { idToken: await this.googleToken(claims, key), password, turnstile: password && 'human', language: this.language })
  }
}
let phones = 0
