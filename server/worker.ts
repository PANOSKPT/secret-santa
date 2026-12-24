import { createRemoteJWKSet, jwtVerify } from 'jose'
import { draw, repair, type Match, type Rules } from '../src/draw.ts'
import { dailyCheck } from './daily.ts'
import { sendEmails, sha256 } from './emails.ts'
import { Refusal, Visit, type Env, type Login } from './supabase.ts'

type Body = Record<string, any>
type Handler = (visit: Visit, body: Body, env: Env, site: URL) => Promise<unknown>
type Me = { id: string; isAdmin: boolean; step: Step | null }
type Step = 'drawn' | 'gifts' | 'wrapped'
type DrawState = { draw: number | null; people: string[]; rules: Rules; matches: Match[] }

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

const routes: Record<string, Handler> = {
  async 'GET /api/nonce'(visit) {
    const nonce = visit.cookie('nonce') ?? crypto.randomUUID()
    visit.setCookie('nonce', nonce, 60 * 60)
    return { nonce: await sha256(nonce) }
  },

  async 'POST /api/password'(visit, body, env) {
    await checkPassword(visit, body, env)
  },

  async 'POST /api/login'(visit, body, env) {
    const { idToken, password, language } = body
    const nonce = visit.cookie('nonce')
    const google = await readGoogleToken(idToken, nonce, env)
    const exchange = () => visit.auth('token?grant_type=id_token', { provider: 'google', id_token: idToken, nonce })

    let response = await exchange()
    // 403 is our own database hook refusing a new account. People who have one never get here.
    if (response.status === 403) {
      if (!password) throw new Refusal(403, 'password-needed')
      await checkPassword(visit, body, env, google.email)
      response = await exchange()
    }
    if (!response.ok) {
      console.error(`login failed: ${response.status} ${await response.text()}`)
      throw new Refusal(503, 'try-again')
    }

    const login = (await response.json()) as Login
    await visit.asServer('add_member', {
      p_id: login.user.id,
      p_email: google.email,
      p_name: google.name,
      p_is_admin: google.email === env.ADMIN_EMAIL.toLowerCase(),
      p_language: language,
    })
    visit.saveLogin(login)
    visit.setCookie('nonce', '', 0)
  },

  async 'POST /api/logout'(visit) {
    // Supabase only ends a login for someone holding a fresh access token, and this renews it.
    await whoIs(visit)
    const authorization = `Bearer ${visit.cookie('access')}`
    visit.forgetLogin()
    await visit.auth('logout?scope=local', undefined, { authorization })
  },

  /** Only someone whose draw has moved on is told where their page is. */
  async 'GET /api/me'(visit) {
    const { step, ...me } = await whoIs(visit)
    return step === 'gifts' || step === 'wrapped' ? { ...me, page: `/api/${step}/page.js` } : me
  },

  async 'PATCH /api/me'(visit, { name, animal, language }) {
    return visit.asMember('update_me', { p_name: name, p_animal: animal, p_language: language })
  },

  async 'DELETE /api/me'(visit, _, env, site) {
    await removeMember(visit, (await whoIs(visit)).id)
    visit.forgetLogin()
    await sendEmails(visit, env, site)
  },

  async 'POST /api/match'(visit) {
    const match = await visit.asMember('open_match_and_guess')
    if (!match) throw new Refusal(404, 'no-match')
    return match
  },

  async 'GET /api/guess'(visit) {
    const list = await visit.asMember('guess_list')
    if (!list) throw new Refusal(404, 'no-match')
    return list
  },

  async 'POST /api/guess'(visit, { id }) {
    refuseIf(await visit.asMember('save_guess', { p_guess: id }), 409)
  },

  /** Which screens someone opened, by name. It says nothing back, not even that a name is unknown or not open yet, and a
      problem here must never reach anyone. It also never renews the login: a page that is closing would lose the new one. */
  async 'POST /api/seen'(visit, { seen }) {
    const names = Array.isArray(seen) ? seen.slice(0, 50).filter((name) => typeof name === 'string' && name.length < 20) : []
    if (names.length) await visit.ifLoggedIn('save_activity', { p_seen: names, p_phone: visit.onPhone }).catch(() => {})
  },

  async 'GET /api/admin'(visit, _, env) {
    // How many answered stays here: it counts thank-you notes too, and next to the Analytics page it would tell who wrote only one.
    const { step, answered: _answered, people_now: _people, ...overview } = await visit.asServer<Record<string, unknown>>('admin_overview_and_step')
    return step ? { ...overview, settled: step !== 'drawn', page: '/api/admin/page.js', steps: { step, ready: env.WRAPPED_READY === 'yes' } } : overview
  },

  async 'GET /api/admin/page.js'(_, __, env) {
    return new Script(env.PAGES.steps)
  },

  /** The story with made-up friends, for the admin to try. It also works while the story is not ready to open. */
  async 'GET /api/admin/try.js'(_, __, env) {
    return new Script(env.PAGES.try)
  },

  /** Who has done which step and who was here. Its page is as hidden as the others, because it names what comes later. */
  async 'GET /api/admin/activity'(visit) {
    return { ...(await visit.asServer<object>('admin_activity')), page: '/api/admin/activity.js' }
  },

  async 'GET /api/admin/activity.js'(_, __, env) {
    return new Script(env.PAGES.activity)
  },

  async 'POST /api/admin/step'(visit, { from, to }, env) {
    if (to === 'wrapped' && env.WRAPPED_READY !== 'yes') throw new Refusal(409, 'not-ready')
    refuseIf(await visit.asServer('set_step', { p_from: from, p_to: to }), 409)
  },

  async 'POST /api/admin/approve'(visit, { id }) {
    await visit.asServer('approve_member', { p_member: id })
  },

  async 'POST /api/admin/remove'(visit, { id }, env, site) {
    await removeMember(visit, id)
    await sendEmails(visit, env, site)
  },

  async 'POST /api/admin/password'(visit, { password }) {
    refuseIf(await visit.asServer('set_password', { p_password: password }), 400)
  },

  async 'POST /api/admin/gift-day'(visit, { day }) {
    await visit.asServer('set_gift_day', { p_day: day || null })
  },

  async 'POST /api/admin/rules'(visit, { a, b, type }) {
    await visit.asServer('save_rule', { p_a: a, p_b: b, p_type: type })
  },

  async 'DELETE /api/admin/rules'(visit, { a, b }) {
    await visit.asServer('delete_rule', { p_a: a, p_b: b })
  },

  async 'POST /api/admin/draw'(visit, { people, redraw }, env, site) {
    const seen = await visit.asServer<DrawState>('draw_state')
    if (seen.draw !== null && redraw !== true) throw new Refusal(409, 'already-drawn')
    // The database refuses this too. Here the admin's page learns why.
    const { step } = await visit.asServer<{ step: Step | null }>('admin_overview_and_step')
    if (step && step !== 'drawn') throw new Refusal(409, 'draw-changed')
    if (!Array.isArray(people) || !people.every((id) => seen.people.includes(id))) {
      throw new Refusal(400, 'not-approved')
    }
    const drawn = draw(people, seen.rules)
    if ('problem' in drawn) throw new Refusal(422, drawn.problem)
    refuseIf(await visit.asServer('save_draw', { p_seen: seen, p_matches: drawn.matches }), 409)
    await sendEmails(visit, env, site)
  },

  async 'POST /api/admin/emails'(visit, _, env, site) {
    await sendEmails(visit, env, site)
  },

  async 'GET /api/admin/reveal'(visit) {
    return (await visit.asServer<DrawState>('draw_state')).matches
  },
}

/** For friends in the draw, in one step only. To anyone else, and at any other time, these answer like an address that does not exist. */
const lockedRoutes: Record<string, { step: Step; run: Handler }> = {
  'GET /api/gifts/page.js': { step: 'gifts', run: async (_, __, env) => new Script(env.PAGES.gifts) },
  'GET /api/gifts': { step: 'gifts', run: (visit) => visit.asMember('my_answers') },
  'POST /api/gifts': {
    step: 'gifts',
    async run(visit, { got, thanks }) {
      const problem = await visit.asMember<string | null>('save_answers', { p_got: got, p_thanks: thanks })
      refuseIf(problem, problem === 'not-found' ? 404 : 400)
    },
  },
  // The two who had each other get the story with their slide, everyone else one with no trace of it. my_story() names only
  // people still here, so if one of them has left, the other gets the ordinary one.
  'GET /api/wrapped/page.js': {
    step: 'wrapped',
    async run(visit, _, env) {
      const { match, santa } = await visit.asMember<{ match: string | null; santa: string | null }>('my_story')
      return new Script(santa && santa === match ? env.PAGES.wrappedEach : env.PAGES.wrapped)
    },
  },
  'GET /api/wrapped': { step: 'wrapped', run: (visit) => visit.asMember('my_story') },
  'POST /api/wrapped/vote': {
    step: 'wrapped',
    async run(visit, { id }) {
      refuseIf(await visit.asMember('save_vote', { p_gift_of: id }), 409)
    },
  },
}

/** A page's code, which the site's own files say nothing about. */
class Script {
  readonly code: string
  constructor(code: string) {
    this.code = code
  }
}

export default {
  async scheduled(_: unknown, env: Env) {
    await dailyCheck(env)
  },

  async fetch(request: Request, env: Env, context: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
    const visit = new Visit(request, env)
    try {
      const work = handle(request, visit, env)
      // Closing the page halfway must not stop a draw or its emails.
      context.waitUntil(work.catch(() => {}))
      return respond(visit, 200, await work)
    } catch (error) {
      if (error instanceof Refusal) return respond(visit, error.status, { error: error.code })
      console.error(error)
      return respond(visit, 500, { error: 'server-error' })
    }
  },
}

async function handle(request: Request, visit: Visit, env: Env) {
  if (!(await env.VISITOR_LIMIT.limit({ key: visit.ip })).success) throw new Refusal(429, 'too-fast')

  const site = new URL(request.url)
  const { origin, pathname } = site
  if (request.method !== 'GET' && request.headers.get('origin') !== origin) throw new Refusal(403, 'bad-origin')

  // Checked before looking up the route, so nobody else can learn which admin routes exist.
  if (pathname.startsWith('/api/admin') && !(await whoIs(visit)).isAdmin) throw new Refusal(403, 'not-allowed')

  const route = `${request.method} ${pathname}`
  // Decided before the body is read, and without renewing the login, so nothing about the answer gives the address away.
  if (Object.hasOwn(lockedRoutes, route) && (await visit.ifLoggedIn<Step>('my_step')) === lockedRoutes[route]!.step) {
    return lockedRoutes[route]!.run(visit, await readBody(request), env, site)
  }
  if (!Object.hasOwn(routes, route)) throw new Refusal(404, 'not-found')
  return routes[route]!(visit, await readBody(request), env, site)
}

async function readBody(request: Request): Promise<Body> {
  const text = await request.text()
  if (text.length > 20_000) throw new Refusal(413, 'too-large')
  try {
    return Object(JSON.parse(text || '{}'))
  } catch {
    throw new Refusal(400, 'bad-request')
  }
}

function respond(visit: Visit, status: number, body: unknown) {
  const headers = new Headers({ 'cache-control': 'no-store' })
  for (const cookie of visit.setCookies) headers.append('set-cookie', cookie)
  if (body instanceof Script) {
    headers.set('content-type', 'text/javascript; charset=utf-8')
    headers.set('cache-control', 'private, no-store')
    headers.set('x-content-type-options', 'nosniff')
    return new Response(body.code, { status, headers })
  }
  return body === undefined
    ? new Response(null, { status: 204, headers })
    : Response.json(body, { status, headers })
}

function refuseIf(problem: string | null, status: number) {
  if (problem) throw new Refusal(status, problem)
}

async function whoIs(visit: Visit): Promise<Me> {
  const me = await visit.asMember<Me | null>('me_and_step')
  if (me) return me
  visit.forgetLogin()
  throw new Refusal(401, 'logged-out')
}

/** With an email, the right password also lets that email create an account for 10 minutes. */
async function checkPassword(visit: Visit, { password, turnstile }: Body, env: Env, email?: string) {
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: turnstile, remoteip: visit.ip }),
  })
  const { success } = (await response.json()) as { success: boolean }
  if (success !== true) throw new Refusal(403, 'not-human')

  const problem = await visit.asServer('check_password', { p_password: password, p_ip: visit.ip, p_email: email })
  refuseIf(problem, problem === 'too-many-tries' ? 429 : 403)
}

async function readGoogleToken(idToken: string, nonce: string | undefined, env: Env) {
  try {
    const { payload } = await jwtVerify(idToken, googleKeys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
    })
    if (payload.aud !== env.GOOGLE_CLIENT_ID) throw new Error('meant for another site')
    if (!nonce || payload.nonce !== (await sha256(nonce))) throw new Error('wrong nonce')
    if (payload.email_verified !== true) throw new Error('email not verified')
    return { email: String(payload.email).toLowerCase(), name: payload.name }
  } catch (error) {
    console.error(`google token refused: ${error}`)
    throw new Refusal(401, 'google-login-failed')
  }
}

/** Deletes the account and hands its match on. The draw may change meanwhile, so it tries again. */
async function removeMember(visit: Visit, id: string) {
  for (let attempt = 1; ; attempt++) {
    const seen = await visit.asServer<DrawState>('draw_state')
    const problem = await visit.asServer('remove_member', {
      p_member: id,
      p_seen: seen,
      p_changes: repair(seen.matches, id, seen.rules),
    })
    if (problem !== 'draw-changed' || attempt === 3) return refuseIf(problem, 409)
  }
}
