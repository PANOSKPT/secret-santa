import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { dailyCheck } from './daily.ts'
import { askHook, asRole, db, env, expireAccessTokens, googleLogin, newDatabase, PASSWORD, Phone, reset, resend, supabase, visitors } from './stand-ins.ts'

beforeEach(reset)

const NAMES = ['Ada', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']

/** Ada is the admin. Everyone has joined and been approved. */
async function group(size: number, phones: Phone[] = []) {
  for (let i = phones.length; i < size; i++) phones.push(new Phone(NAMES[i] ?? `Friend${i}`))
  for (const phone of phones) assert.equal((await phone.login(PASSWORD)).status, 204)
  const admin = phones[0]!
  for (const { id } of await people(admin)) await admin.send('POST /api/admin/approve', { id })
  const ids = Object.fromEntries((await people(admin)).map((p) => [p.name, p.id])) as Record<string, string>
  return { admin, phones, ids, startDraw: (more = {}) => admin.send('POST /api/admin/draw', { people: Object.values(ids), ...more }) }
}

type Person = { id: string; name: string; status: string; match: string | null; notEmailed: boolean }
const people = async (admin: Phone): Promise<Person[]> => (await admin.send('GET /api/admin')).body.people
const overview = async (admin: Phone) => (await admin.send('GET /api/admin')).body
const reveal = async (admin: Phone): Promise<{ giver: string; receiver: string }[]> =>
  (await admin.send('GET /api/admin/reveal')).body
const count = async (from: string) => (await db.query<{ n: number }>(`select count(*)::int n from ${from}`)).rows[0]!.n
const says = async (reply: Promise<{ status: number; body: any }>, status: number, error: string) => {
  const { status: actual, body } = await reply
  assert.deepEqual([actual, body], [status, { error }])
}
const passes = async (reply: Promise<{ status: number; body: any }>) => {
  const { status, body } = await reply
  assert.equal(status, 204, JSON.stringify(body))
}

// Joining

test('a new person joins with the password, waits as pending, and is approved by the admin', async () => {
  const [ada, bob] = [new Phone('Ada'), new Phone('Bob')]
  await passes(ada.login(PASSWORD))
  await passes(bob.tryPassword(PASSWORD))
  await passes(bob.login(PASSWORD))
  const me = (await bob.send('GET /api/me')).body
  assert.deepEqual(me, { id: me.id, name: 'Bob', animal: null, language: 'en', status: 'pending', isAdmin: false, match: null })

  await passes(ada.send('POST /api/admin/approve', { id: me.id }))
  assert.equal((await bob.send('GET /api/me')).body.status, 'approved')
})

test('someone with an account logs in again without the password', async () => {
  await passes(new Phone('Bob').login(PASSWORD))
  const newPhone = new Phone('Bob')
  await passes(newPhone.login())
  await passes(newPhone.login('an old password'))
  assert.equal((await newPhone.send('GET /api/me')).body.name, 'Bob')
})

test('no account is made through the site without the right password', async () => {
  await says(new Phone('Bob').login(), 403, 'password-needed')
  await says(new Phone('Bob').login('wrong'), 403, 'wrong-password')
  await db.exec('update settings set password_hash = null')
  await says(new Phone('Bob').login(PASSWORD), 403, 'wrong-password')
  assert.equal(await count('auth.users'), 0)
})

test('no account is made directly at Supabase without a join pass, and a pass works once for one email', async () => {
  const bob = new Phone('Bob')
  const direct = async (phone: Phone) => (await googleLogin(await phone.googleToken(), phone.cookies.get('__Host-nonce'))).status
  assert.equal(await direct(bob), 403)

  await db.exec(`insert into join_passes values ('bob@example.com', now() - interval '1 second')`)
  assert.equal(await direct(bob), 403)

  await db.exec(`update join_passes set expires_at = now() + interval '10 minutes'`)
  assert.equal(await direct(new Phone('Eve')), 403)
  assert.ok(await askHook('bob@example.com', 'email'), 'a pass is only for a Google login')
  assert.equal(await direct(bob), 200)

  await db.exec('delete from auth.users')
  assert.equal(await direct(bob), 403)
})

test('a Google login that is not ours, not verified or not for this visit is refused and earns no pass', async () => {
  const bob = new Phone('Bob')
  for (const claims of [
    { aud: 'another-site.apps.googleusercontent.com' },
    { iss: 'https://accounts.example' },
    { email_verified: false },
    { nonce: 'from-another-visit' },
    { nonce: undefined },
    { exp: 1 },
  ]) {
    await says(bob.login(PASSWORD, claims), 401, 'google-login-failed')
  }
  await says(bob.login(PASSWORD, {}, 'stranger'), 401, 'google-login-failed')
  await says(bob.send('POST /api/login', { password: PASSWORD }), 401, 'google-login-failed')
  const stolen = await bob.googleToken()
  await says(new Phone('Eve').send('POST /api/login', { idToken: stolen, password: PASSWORD }), 401, 'google-login-failed')
  assert.equal(await count('join_passes'), 0)
  assert.equal(await count('auth.users'), 0)
  await passes(bob.login(PASSWORD))
})

test('every password check needs a passed Turnstile check', async () => {
  const bob = new Phone('Bob')
  await says(bob.send('POST /api/password', { password: PASSWORD, turnstile: 'robot' }), 403, 'not-human')
  await says(bob.send('POST /api/password', { password: PASSWORD }), 403, 'not-human')
  await says(bob.send('POST /api/login', { idToken: await bob.googleToken(), password: PASSWORD }), 403, 'not-human')
  assert.equal(await count('auth.users'), 0)
})

test('a visitor sending too many requests is refused, and others are not', async () => {
  const [ada, bob] = [new Phone('Ada'), new Phone('Bob')]
  visitors.tooFast = bob.ip
  await says(bob.login(PASSWORD), 429, 'too-fast')
  await passes(ada.login(PASSWORD))
})

// Wrong passwords

test('after 5 wrong tries even the right password is refused for a full 15 minutes', async () => {
  const bob = new Phone('Bob')
  for (let i = 0; i < 4; i++) await says(bob.tryPassword('wrong'), 403, 'wrong-password')
  await later('14 minutes')
  await says(bob.login('wrong'), 403, 'wrong-password')
  await says(bob.tryPassword(PASSWORD), 429, 'too-many-tries')
  await says(bob.login(PASSWORD), 429, 'too-many-tries')

  const neighbour = new Phone('Cat')
  neighbour.ip = bob.ip.replace('::1', '::2')
  await says(neighbour.tryPassword(PASSWORD), 429, 'too-many-tries')
  await passes(new Phone('Dan').tryPassword(PASSWORD))

  await later('14 minutes')
  await says(bob.tryPassword(PASSWORD), 429, 'too-many-tries')
  await later('1 minute')
  await passes(bob.tryPassword(PASSWORD))
})

test('wrong tries sent at the same moment are all counted', async () => {
  const bob = new Phone('Bob')
  const replies = await Promise.all(Array.from({ length: 20 }, () => bob.tryPassword('wrong')))
  assert.equal(replies.filter((r) => r.body.error === 'wrong-password').length, 5)
  assert.equal(replies.filter((r) => r.body.error === 'too-many-tries').length, 15)
  await says(bob.tryPassword(PASSWORD), 429, 'too-many-tries')
})

test('100 wrong tries in an hour from many addresses stop everyone, and old rows are cleaned up', async () => {
  await db.exec(`insert into password_tries select 'address ' || n from generate_series(1, 99) n`)
  await says(new Phone('Bob').tryPassword('wrong'), 403, 'wrong-password')
  await says(new Phone('Cat').tryPassword(PASSWORD), 429, 'too-many-tries')
  await later('61 minutes')
  await passes(new Phone('Cat').tryPassword(PASSWORD))
  assert.equal(await count('password_tries'), 0)
})

test('the password and addresses are stored scrambled', async () => {
  const { admin } = await group(1)
  await says(admin.send('POST /api/admin/password', { password: 'short' }), 400, 'password-too-short')
  await passes(admin.send('POST /api/admin/password', { password: 'sleigh ride' }))
  const bob = new Phone('Bob')
  await says(bob.login(PASSWORD), 403, 'wrong-password')
  const stored = JSON.stringify([(await db.query('select * from settings')).rows, (await db.query('select * from password_tries')).rows])
  assert.match(stored, /\$2a\$10\$/)
  assert.ok(!stored.includes('sleigh') && !stored.includes(bob.ip.split('::')[0]!), stored)
  await passes(bob.login('sleigh ride'))
  assert.equal((await admin.send('GET /api/me')).status, 200)
})

const later = (time: string) => db.exec(`update password_tries set tried_at = tried_at - interval '${time}'`)

// Staying logged in

test('login cookies are unreadable to scripts, and renew themselves', async () => {
  const bob = new Phone('Bob')
  const { setCookies } = await bob.login(PASSWORD)
  for (const cookie of setCookies) assert.match(cookie, /^__Host-\w+=.*; Path=\/; HttpOnly; Secure; SameSite=Lax; /)

  expireAccessTokens()
  const renewed = await bob.send('GET /api/me')
  assert.equal(renewed.body.name, 'Bob')
  assert.equal(renewed.setCookies.length, 2)

  bob.cookies.delete('__Host-access')
  assert.equal((await bob.send('GET /api/me')).body.name, 'Bob')
})

test('an outage logs nobody out', async () => {
  const bob = new Phone('Bob')
  await bob.login(PASSWORD)
  bob.cookies.delete('__Host-access')
  supabase.isDown = true
  await says(bob.send('GET /api/me'), 503, 'try-again')
  supabase.isDown = false
  assert.equal((await bob.send('GET /api/me')).body.name, 'Bob')
})

test('logging out ends the login itself, not only the cookie', async () => {
  const bob = new Phone('Bob')
  await bob.login(PASSWORD)
  const copy = new Phone('Bob')
  for (const [name, value] of bob.cookies) copy.cookies.set(name, value)
  await passes(bob.send('POST /api/logout'))
  assert.equal(bob.cookies.size, 0)
  await says(bob.send('GET /api/me'), 401, 'logged-out')
  await says(copy.send('GET /api/me'), 401, 'logged-out')
})

test('logging out an hour later still ends the login', async () => {
  const bob = new Phone('Bob')
  await bob.login(PASSWORD)
  const copy = new Phone('Bob')
  for (const [name, value] of bob.cookies) copy.cookies.set(name, value)
  expireAccessTokens()
  bob.cookies.delete('__Host-access')
  await passes(bob.send('POST /api/logout'))
  await says(copy.send('GET /api/me'), 401, 'logged-out')
})

test('changes sent from another site are refused', async () => {
  const { admin, ids } = await group(2)
  for (const origin of ['https://evil.example', 'null', null]) {
    await says(admin.send('POST /api/admin/remove', { id: ids.Bob }, origin), 403, 'bad-origin')
    await says(admin.send('DELETE /api/me', undefined, origin), 403, 'bad-origin')
  }
  assert.equal((await people(admin)).length, 2)
})

test('a member changes their name and animal, within limits', async () => {
  const bob = new Phone('Bob')
  await bob.login(PASSWORD)
  assert.deepEqual((await bob.send('PATCH /api/me', { name: ' Μπάμπης ', animal: 'bear' })).body, { name: 'Μπάμπης', animal: 'bear', language: 'en' })
  assert.deepEqual((await bob.send('PATCH /api/me', { animal: 'cat' })).body, { name: 'Μπάμπης', animal: 'cat', language: 'en' })
  for (const animal of ['fox', 'owl', 'bunny']) {
    assert.deepEqual((await bob.send('PATCH /api/me', { animal })).body, { name: 'Μπάμπης', animal, language: 'en' })
  }
  for (const bad of [{ name: ' ' }, { name: 'x'.repeat(41) }, { animal: 'wolf' }, { language: 'fr' }, { language: '' }]) {
    await says(bob.send('PATCH /api/me', bad), 400, 'bad-request')
  }
})

test('a language is kept with the account, and only its owner can change it', async () => {
  const bob = new Phone('Bob')
  bob.language = 'el'
  await passes(bob.login(PASSWORD))
  const newPhone = new Phone('Bob')
  newPhone.language = 'en'
  await passes(newPhone.login())
  const { id, language } = (await newPhone.send('GET /api/me')).body
  assert.equal(language, 'el', 'a login on another phone does not change it')

  const eve = new Phone('Eve')
  eve.language = 'fr'
  await passes(eve.login(PASSWORD))
  assert.equal((await eve.send('GET /api/me')).body.language, 'en', 'an unknown one at login becomes English')
  assert.equal((await eve.send('PATCH /api/me', { id, p_id: id, language: 'en' })).body.name, 'Eve')
  await assert.rejects(asRole('authenticated', id, `update members set language = 'en'`), /permission denied/)
  assert.equal((await bob.send('GET /api/me')).body.language, 'el')

  assert.deepEqual((await bob.send('PATCH /api/me', { language: 'en' })).body, { name: 'Bob', animal: null, language: 'en' })
  assert.equal((await newPhone.send('GET /api/me')).body.language, 'en')
})

// Privacy

test('a member asking the database directly gets their own row and match, and nothing else', async () => {
  const { admin, ids, startDraw } = await group(5)
  await admin.send('POST /api/admin/rules', { a: ids.Cat, b: ids.Dan, type: 'block' })
  await passes(startDraw())
  await passes(startDraw({ redraw: true }))
  const bob = ids.Bob!
  const mine = (await reveal(admin)).find((m) => m.giver === bob)!
  const asBob = (sql: string) => asRole('authenticated', bob, sql)

  assert.deepEqual(await asBob('select id, email from members'), [{ id: bob, email: 'bob@example.com' }])
  assert.deepEqual(await asBob('select giver, receiver from matches'), [mine])
  const [opened] = await asBob('select open_match() as match')
  assert.deepEqual(opened!.match, { name: Object.keys(ids).find((name) => ids[name] === mine.receiver), animal: null })

  for (const table of ['pair_rules', 'draws', 'emails', 'settings', 'join_passes', 'password_tries', 'unsent_emails', 'guesses', 'draw_steps', 'answers', 'votes', 'friend_steps', 'activity']) {
    await assert.rejects(asBob(`select * from ${table}`), /permission denied/, table)
  }
  for (const change of [
    'update members set is_admin = true',
    'update matches set opened_at = now()',
    'delete from matches',
    `insert into members (id, email, name) values (gen_random_uuid(), 'x', 'x')`,
    'select draw_state()',
    'select admin_overview()',
    'select admin_overview_and_step()',
    'select admin_activity()',
    'select forget_activity()',
    `select set_step('drawn', 'gifts')`,
    'select step_of(1)',
    `select check_password('x', '1.1.1.1', 'eve@example.com')`,
    `select add_member(auth.uid(), 'x', 'x', true, 'el')`,
    `select before_user_created('{}')`,
  ]) {
    await assert.rejects(asBob(change), /permission denied/, change)
  }
})

test('someone who is not logged in gets nothing from the database', async () => {
  await group(3)
  const { rows } = await db.query<{ name: string }>(`select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')`)
  assert.equal(rows.length, 15)
  for (const { name } of rows) await assert.rejects(asRole('anon', null, `select * from ${name}`), /permission denied/, name)
  const views = await db.query(`select from pg_class where relkind = 'v' and relnamespace = 'public'::regnamespace and reloptions @> '{security_invoker=on}'`)
  assert.equal(views.rows.length, 1)
  const callableBy = async (role: string) =>
    (await db.query<{ name: string }>(
      `select proname as name from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege($1, oid, 'execute') order by 1`,
      [role],
    )).rows.map((row) => row.name)
  assert.deepEqual(await callableBy('anon'), [])
  assert.deepEqual(await callableBy('authenticated'), ['current_draw', 'gift_day', 'guess_list', 'me', 'me_and_step', 'my_answers', 'my_step', 'my_story', 'open_match', 'open_match_and_guess', 'save_activity', 'save_answers', 'save_guess', 'save_vote', 'update_me'])
})

test('the admin sets the gift day, approved friends see it, and it can be taken away', async () => {
  const { admin, phones } = await group(3)
  const pending = new Phone('Zoe')
  await pending.login(PASSWORD)
  const day = async (phone: Phone) => (await phone.send('GET /api/me')).body
  assert.equal('giftDay' in (await day(phones[1]!)), false)
  await passes(admin.send('POST /api/admin/gift-day', { day: '2027-01-06' }))
  assert.equal((await day(phones[1]!)).giftDay, '2027-01-06')
  assert.equal('giftDay' in (await day(pending)), false)
  await passes(admin.send('POST /api/admin/gift-day', { day: null }))
  assert.equal('giftDay' in (await day(phones[1]!)), false)
})

const ADMIN_ROUTES = [
  'GET /api/admin',
  'POST /api/admin/approve',
  'POST /api/admin/remove',
  'POST /api/admin/password',
  'POST /api/admin/rules',
  'POST /api/admin/gift-day',
  'DELETE /api/admin/rules',
  'POST /api/admin/draw',
  'POST /api/admin/emails',
  'GET /api/admin/reveal',
  'GET /api/admin/page.js',
  'GET /api/admin/try.js',
  'GET /api/admin/activity',
  'GET /api/admin/activity.js',
  'POST /api/admin/step',
  'GET /api/admin/no-such-route',
]

test('every admin route refuses members, pending people and strangers, and hints at nothing', async () => {
  const { admin, phones, ids, startDraw } = await group(4)
  await startDraw()
  const pending = new Phone('Zoe')
  await pending.login(PASSWORD)
  const before = await overview(admin)
  const body = { id: ids.Cat, a: ids.Bob, b: ids.Cat, type: 'block', password: 'taken over', people: Object.values(ids), redraw: true }
  for (const route of ADMIN_ROUTES) {
    const sent = route.startsWith('GET') ? undefined : body
    await says(phones[1]!.send(route, sent), 403, 'not-allowed')
    await says(pending.send(route, sent), 403, 'not-allowed')
    await says(new Phone('Eve').send(route, sent), 401, 'logged-out')
  }
  assert.deepEqual(await overview(admin), before)
  await passes(new Phone('Yan').login(PASSWORD))
})

test('no reply to a member names anyone but their own match, and admin replies hide matches', async () => {
  const { admin, phones, ids, startDraw } = await group(6)
  const drawn = await startDraw()
  const bob = phones[1]!
  const theirs = (await reveal(admin)).find((m) => m.giver === ids.Bob)!.receiver
  const before = JSON.stringify((await bob.send('GET /api/me')).body)
  for (const [name, id] of Object.entries(ids)) if (id !== ids.Bob) assert.ok(!before.includes(name) && !before.includes(id))

  const replies = [
    await bob.send('GET /api/me'),
    await bob.send('POST /api/match'),
    await bob.send('PATCH /api/me', { animal: 'cat' }),
    await bob.send('GET /api/nonce'),
    await bob.send('GET /api/admin/reveal'),
    await bob.send('GET /api/matches'),
    await bob.send('DELETE /api/me'),
  ]
  const text = JSON.stringify(replies)
  assert.match(text, /"name":/)
  for (const [name, id] of Object.entries(ids)) {
    if (id !== ids.Bob && id !== theirs) assert.ok(!text.includes(`"${name}"`), name)
    if (id !== ids.Bob) assert.ok(!text.includes(id), name)
  }
  assert.doesNotMatch(text, /receiver|giver|@example/)
  assert.doesNotMatch(JSON.stringify([drawn, await overview(admin)]), /receiver|giver/)
})

// The draw

test('each person opens only their own match, and the admin sees who has opened', async () => {
  const { admin, phones, ids, startDraw } = await group(5)
  await admin.send('POST /api/admin/rules', { a: ids.Bob, b: ids.Dan, type: 'force' })
  await says(phones[1]!.send('POST /api/match'), 404, 'no-match')
  await passes(startDraw())

  const all = await reveal(admin)
  assert.deepEqual(all.map((m) => m.giver).sort(), Object.values(ids).sort())
  assert.equal((await phones[1]!.send('GET /api/me')).body.match, 'sealed')
  for (const phone of phones) {
    const { receiver } = all.find((m) => m.giver === ids[phone.name])!
    assert.equal(ids[(await phone.send('POST /api/match')).body.name], receiver)
    assert.deepEqual((await people(admin)).filter((p) => p.match === 'opened').map((p) => p.name), phones.slice(0, phones.indexOf(phone) + 1).map((p) => p.name))
  }
  assert.equal((await phones[1]!.send('GET /api/me')).body.match, 'opened')
  assert.equal((await phones[1]!.send('POST /api/match')).body.name, 'Dan')
})

test('a draw is refused with its reason, and a redraw only happens when asked for', async () => {
  const { admin, ids, startDraw } = await group(3)
  const pending = new Phone('Zoe')
  await pending.login(PASSWORD)
  const { id } = (await pending.send('GET /api/me')).body
  await says(startDraw({ people: [...Object.values(ids), id] }), 400, 'not-approved')
  await says(startDraw({ people: undefined }), 400, 'not-approved')
  await says(startDraw({ people: [ids.Ada, ids.Bob] }), 422, 'too-few-people')

  await passes(admin.send('POST /api/admin/rules', { a: ids.Bob, b: ids.Ada, type: 'block' }))
  await says(startDraw(), 422, 'too-many-blocks')
  await passes(admin.send('POST /api/admin/rules', { a: ids.Ada, b: ids.Bob, type: 'force' }))
  await passes(admin.send('POST /api/admin/rules', { a: ids.Bob, b: ids.Ada, type: 'force' }))
  assert.equal((await overview(admin)).rules.length, 2)
  await says(startDraw(), 422, 'too-few-people')
  await passes(admin.send('DELETE /api/admin/rules', { a: ids.Bob, b: ids.Ada }))
  for (const type of ['block', 'force']) {
    await says(admin.send('POST /api/admin/rules', { a: ids.Bob, b: ids.Bob, type }), 400, 'bad-request')
  }
  assert.equal((await overview(admin)).draw, null)

  await passes(startDraw())
  await says(startDraw(), 409, 'already-drawn')
  await passes(startDraw({ redraw: true }))
})

test('a rule that someone buys for someone keeps its direction', async () => {
  const { admin, ids, startDraw } = await group(4)
  const [low, high] = [ids.Bob!, ids.Cat!].sort()
  const rules = async () => (await overview(admin)).rules
  await passes(admin.send('POST /api/admin/rules', { a: high, b: low, type: 'force' }))
  assert.deepEqual(await rules(), [{ a: high, b: low, type: 'force' }])
  await passes(startDraw())
  const all = await reveal(admin)
  assert.equal(all.find((m) => m.giver === high)!.receiver, low)
  assert.notEqual(all.find((m) => m.giver === low)!.receiver, high)

  await passes(admin.send('DELETE /api/admin/rules', { a: low, b: high }))
  assert.equal((await rules()).length, 1)
  await passes(admin.send('DELETE /api/admin/rules', { a: high, b: low }))
  assert.deepEqual(await rules(), [])
})

test('a new rule between two people replaces the other kind, and a block works both ways', async () => {
  const { admin, ids } = await group(3)
  const [low, high] = [ids.Bob!, ids.Cat!].sort()
  const rules = async () => (await overview(admin)).rules
  await passes(admin.send('POST /api/admin/rules', { a: high, b: low, type: 'force' }))
  await passes(admin.send('POST /api/admin/rules', { a: low, b: high, type: 'force' }))
  await passes(admin.send('POST /api/admin/rules', { a: high, b: low, type: 'block' }))
  assert.deepEqual(await rules(), [{ a: low, b: high, type: 'block' }])
  await passes(admin.send('POST /api/admin/rules', { a: high, b: low, type: 'force' }))
  assert.deepEqual(await rules(), [{ a: high, b: low, type: 'force' }])
  await passes(admin.send('POST /api/admin/rules', { a: high, b: low, type: 'block' }))
  await passes(admin.send('DELETE /api/admin/rules', { a: high, b: low }))
  assert.deepEqual(await rules(), [])
})

test('the update to one-way rules turns each old pair into one rule each way', async () => {
  const before = await newDatabase('20261218000005')
  const [a, b, c] = (await before.query<{ id: string }>(
    `insert into auth.users (email) values ('a@x'), ('b@x'), ('c@x') returning id`)).rows.map((row) => row.id).sort()
  await before.query(`insert into public.members (id, email, name) select id, email, email from auth.users`)
  await before.query(`insert into public.pair_rules values ($1, $2, 'force'), ($1, $3, 'block')`, [a, b, c])
  await before.exec(readFileSync(new URL('../supabase/migrations/20261218000005_one_way_rules.sql', import.meta.url), 'utf8'))
  const { rows } = await before.query('select a, b, type from public.pair_rules order by type, a')
  assert.deepEqual(rows, [{ a, b: c, type: 'block' }, { a, b, type: 'force' }, { a: b, b: a, type: 'force' }])
})

test('draws started at the same moment leave exactly one', async () => {
  const { admin, startDraw } = await group(4)
  for (const redraw of [false, true]) {
    const replies = await Promise.all(Array.from({ length: 5 }, () => startDraw({ redraw })))
    assert.equal(replies.filter((r) => r.status === 204).length, 1, JSON.stringify(replies))
    assert.equal(await count('draws where is_current'), 1)
    assert.equal((await reveal(admin)).length, 4)
  }
})

test('a draw of 30 people takes under 1 second', async () => {
  const { admin, startDraw } = await group(30)
  const start = performance.now()
  await passes(startDraw())
  const took = performance.now() - start
  assert.ok(took < 1000, `${took} ms`)
  assert.equal((await reveal(admin)).length, 30)
})

// The guess

const names = (list: { body: any }) => list.body.people.map((p: { name: string }) => p.name)

test('a friend guesses after opening their match, changes it, and sees it again later', async () => {
  const { phones, ids, startDraw } = await group(4)
  const bob = phones[1]!
  await says(bob.send('GET /api/guess'), 404, 'no-match')
  await passes(startDraw())
  await says(bob.send('GET /api/guess'), 404, 'no-match')
  await says(bob.send('POST /api/guess', { id: ids.Cat }), 409, 'no-match')

  assert.equal((await bob.send('POST /api/match')).body.guess, null)
  await bob.send('PATCH /api/me', { animal: 'cat' })
  const list = await bob.send('GET /api/guess')
  assert.deepEqual(list.body, { guess: null, people: ['Ada', 'Cat', 'Dan'].map((name) => ({ id: ids[name], name, animal: null })) })
  for (const name of ['Cat', 'Dan']) {
    const reply = await bob.send('POST /api/guess', { id: ids[name] })
    assert.deepEqual([reply.status, reply.body], [204, ''], 'the same answer for every guess, right or wrong')
    assert.equal((await bob.send('GET /api/guess')).body.guess, ids[name])
    assert.deepEqual((await bob.send('POST /api/match')).body.guess, { name, animal: null })
  }
  assert.equal(await count('guesses'), 1)
})

test('a guess can only be someone else in the draw, by someone in the draw', async () => {
  const { admin, phones, ids, startDraw } = await group(5)
  await passes(startDraw({ people: ['Ada', 'Bob', 'Cat', 'Dan'].map((name) => ids[name]) }))
  const [, bob, , , eve] = phones as [Phone, Phone, Phone, Phone, Phone]
  await bob.send('POST /api/match')
  assert.deepEqual(names(await bob.send('GET /api/guess')), ['Ada', 'Cat', 'Dan'])
  for (const id of [ids.Bob, ids.Eve, crypto.randomUUID(), undefined]) await says(bob.send('POST /api/guess', { id }), 409, 'not-in-draw')
  await says(bob.send('POST /api/guess', { id: 'Cat' }), 400, 'bad-request')
  await says(eve.send('GET /api/guess'), 404, 'no-match')
  await says(eve.send('POST /api/guess', { id: ids.Bob }), 409, 'no-match')
  await says(new Phone('Zoe').send('GET /api/guess'), 401, 'logged-out')
  await says(bob.send('POST /api/guess', { id: ids.Cat }, 'https://elsewhere.example'), 403, 'bad-origin')
  assert.equal(await count('guesses'), 0)
  assert.doesNotMatch(JSON.stringify(await overview(admin)), /guess/)
})

test('nobody can read or change anyone else\'s guess, or learn whether theirs is right', async () => {
  const { admin, phones, ids, startDraw } = await group(4)
  await passes(startDraw())
  for (const phone of phones) await phone.send('POST /api/match')
  const matches = await reveal(admin)
  const santaOf = (id: string) => matches.find((m) => m.receiver === id)!.giver
  const [, bob, cat] = phones as [Phone, Phone, Phone]
  await passes(cat.send('POST /api/guess', { id: ids.Dan }))

  const answers = []
  for (const id of Object.values(ids).filter((id) => id !== ids.Bob).sort((a) => (a === santaOf(ids.Bob!) ? -1 : 1))) {
    answers.push([await bob.send('POST /api/guess', { id }), Object.keys((await bob.send('POST /api/match')).body), Object.keys((await bob.send('GET /api/guess')).body)])
  }
  assert.deepEqual(answers[0], answers[1], 'the right guess gets the same answer as a wrong one')

  const asBob = (sql: string) => asRole('authenticated', ids.Bob!, sql)
  for (const role of ['anon', 'authenticated', 'service_role']) {
    for (const sql of ['select * from guesses', 'update guesses set guess = guess', 'delete from guesses']) await assert.rejects(asRole(role, ids.Bob!, sql), /permission denied/, role)
  }
  await assert.rejects(asBob(`insert into guesses values (current_draw(), '${ids.Cat}', '${ids.Ada}')`), /permission denied/)
  await assert.rejects(asBob('select clear_guesses()'), /permission denied/)
  assert.deepEqual((await asBob('select giver from matches')).map((row) => row.giver), [ids.Bob])
  const [mine] = await asBob('select guess_list() list, open_match_and_guess() match')
  assert.deepEqual(Object.keys(mine!.list).sort(), ['guess', 'people'])
  assert.doesNotMatch(JSON.stringify(mine), /receiver|giver|@example/)
  assert.equal((await cat.send('GET /api/guess')).body.guess, ids.Dan, 'the other guess is untouched')
})

test('a redraw clears every guess, and nobody guesses again before opening the new match', async () => {
  const { phones, ids, startDraw } = await group(4)
  await passes(startDraw())
  const bob = phones[1]!
  await bob.send('POST /api/match')
  await passes(bob.send('POST /api/guess', { id: ids.Cat }))
  await passes(startDraw({ redraw: true }))
  assert.equal(await count('guesses'), 0)
  await says(bob.send('GET /api/guess'), 404, 'no-match')
  await says(bob.send('POST /api/guess', { id: ids.Cat }), 409, 'no-match')
  assert.equal((await bob.send('POST /api/match')).body.guess, null)
})

test('someone who leaves takes along their guess and every guess of them, and the repair still works', async () => {
  const { admin, phones, ids, startDraw } = await group(5)
  await passes(startDraw())
  for (const phone of phones) await phone.send('POST /api/match')
  const guess = (name: string, of: string) => passes(phones[NAMES.indexOf(name)]!.send('POST /api/guess', { id: ids[of] }))
  await guess('Ada', 'Bob')
  await guess('Bob', 'Cat')
  await guess('Cat', 'Dan')
  await guess('Dan', 'Bob')
  const before = await reveal(admin)
  const giver = before.find((m) => m.receiver === ids.Bob)!.giver
  const receiver = before.find((m) => m.giver === ids.Bob)!.receiver

  await passes(phones[1]!.send('DELETE /api/me'))
  assert.deepEqual(await reveal(admin), before.filter((m) => m.giver !== ids.Bob).map((m) => (m.giver === giver ? { giver, receiver } : m)))
  const { rows } = await db.query('select member_id, guess from public.guesses')
  assert.deepEqual(rows, [{ member_id: ids.Cat, guess: ids.Dan }])
  const stayed = phones.find((phone) => phone.name !== 'Bob' && ids[phone.name] !== giver)!
  assert.ok(!names(await stayed.send('GET /api/guess')).includes('Bob'))
  await says(stayed.send('POST /api/guess', { id: ids.Bob }), 409, 'not-in-draw')
})

test('someone who loses their match when another person leaves stays in the list', async () => {
  const { phones, ids, startDraw } = await group(5)
  await passes(startDraw())
  await db.exec(`delete from matches; insert into matches (draw_id, giver, receiver, opened_at)
    select current_draw(), g::uuid, r::uuid, now() from (values ('${ids.Ada}', '${ids.Cat}'), ('${ids.Cat}', '${ids.Ada}'), ('${ids.Bob}', '${ids.Dan}'), ('${ids.Dan}', '${ids.Eve}'), ('${ids.Eve}', '${ids.Bob}')) m (g, r)`)
  await db.exec(`delete from auth.users where id = '${ids.Ada}'`)
  assert.equal(await count(`matches where '${ids.Cat}' in (giver, receiver)`), 0)
  const bob = phones[1]!
  assert.deepEqual(names(await bob.send('GET /api/guess')), ['Cat', 'Dan', 'Eve'])
  assert.equal((await bob.send('POST /api/guess', { id: ids.Cat })).status, 204)
})

// The stand-in runs these one after another, so this checks the order, not the locks.
test('guesses mixed with a redraw and someone leaving leave no old guess', async () => {
  const { phones, ids, startDraw } = await group(6)
  await passes(startDraw())
  for (const phone of phones) await phone.send('POST /api/match')
  const stay = phones.filter((phone) => phone.name !== 'Bob')
  await Promise.all([
    ...stay.map((phone) => phone.send('POST /api/guess', { id: ids.Bob })),
    startDraw({ people: stay.map((phone) => ids[phone.name]), redraw: true }),
    phones[1]!.send('DELETE /api/me'),
    ...stay.map((phone, i) => phone.send('POST /api/guess', { id: ids[stay[(i + 1) % stay.length]!.name] })),
  ])
  assert.equal(await count('guesses where draw_id <> public.current_draw()'), 0)
})

test('the update to guesses changes nothing that is there, and the site before it keeps working', async () => {
  const file = '20261223000007_guesses.sql'
  const live = await newDatabase(file)
  await live.exec(`
    insert into auth.users (email) select 'friend' || n || '@x' from generate_series(1, 6) n;
    insert into public.members (id, email, name, animal, status, is_admin)
      select id, email, email, 'cat', 'approved', email = 'friend1@x' from auth.users;
    insert into public.pair_rules (a, b, type) select min(id::text)::uuid, max(id::text)::uuid, 'block' from auth.users;
    insert into public.draws (is_current) values (false), (true);
    with ordered as (select id, row_number() over (order by email) n from auth.users)
    insert into public.matches (draw_id, giver, receiver, opened_at)
      select d.id, a.id, b.id, now() - a.n * interval '1 hour 1 second'
      from public.draws d, ordered a join ordered b on b.n = a.n % 6 + 1;
    insert into public.emails (draw_id, member_id, type, version, status)
      select draw_id, giver, 'match-ready', 1, 'sent' from public.matches;
  `)
  const tables = ['auth.users', ...['members', 'pair_rules', 'draws', 'matches', 'emails', 'settings', 'join_passes', 'password_tries'].map((t) => `public.${t}`)]
  const contents = async () => Object.fromEntries(await Promise.all(tables.map(async (table) =>
    [table, (await live.query<{ hash: string }>(`select count(*) || ' ' || coalesce(md5(string_agg(t::text, '|' order by t::text)), '') as hash from ${table} t`)).rows[0]!.hash])))
  const functions = async () => (await live.query<{ code: string }>(
    `select pg_get_functiondef(oid) || coalesce(proacl::text, '') as code from pg_proc where pronamespace = 'public'::regnamespace order by oid`)).rows.map((row) => row.code)
  const [before, oldFunctions] = [await contents(), await functions()]
  assert.match(before['public.matches']!, /^12 /)

  await live.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'))
  assert.deepEqual(await contents(), before)
  // The worker that is online now calls only these. They are the same, so it works before the deploy and after going back.
  assert.deepEqual((await functions()).slice(0, oldFunctions.length), oldFunctions)
  assert.equal((await live.query('select from public.guesses')).rows.length, 0)
})

// Leaving

test('when someone deletes their account, only the person buying for them gets a new match', async () => {
  const { admin, phones, ids, startDraw } = await group(5)
  const bob = phones[1]!
  await admin.send('POST /api/admin/rules', { a: ids.Bob, b: ids.Cat, type: 'block' })
  await passes(startDraw())
  for (const phone of phones) await phone.send('POST /api/match')
  const before = await reveal(admin)
  const giver = before.find((m) => m.receiver === ids.Bob)!.giver
  const receiver = before.find((m) => m.giver === ids.Bob)!.receiver

  await passes(bob.send('DELETE /api/me'))
  const expected = before.filter((m) => m.giver !== ids.Bob).map((m) => (m.giver === giver ? { giver, receiver } : m))
  assert.deepEqual(await reveal(admin), expected)
  const { people: left, rules, draw } = await overview(admin)
  assert.deepEqual(left.filter((p: Person) => p.match === 'sealed').map((p: Person) => p.id), [giver])
  assert.deepEqual([left.length, rules.length, draw.needsRedraw], [4, 0, false])

  assert.equal(await count('auth.users'), 4)
  assert.equal(bob.cookies.size, 0)
  await says(bob.login(), 403, 'password-needed')
})

test('a login copied before the account was deleted stops working at once', async () => {
  const { phones } = await group(2)
  const copy = new Phone('Bob')
  for (const [name, value] of phones[1]!.cookies) copy.cookies.set(name, value)
  await passes(phones[1]!.send('DELETE /api/me'))
  await says(copy.send('GET /api/me'), 401, 'logged-out')
})

test('when one of a forced pair is removed, the partner joins the loop', async () => {
  const { admin, ids, startDraw } = await group(6)
  await admin.send('POST /api/admin/rules', { a: ids.Bob, b: ids.Cat, type: 'force' })
  await admin.send('POST /api/admin/rules', { a: ids.Cat, b: ids.Bob, type: 'force' })
  await passes(startDraw())
  await passes(admin.send('POST /api/admin/remove', { id: ids.Bob }))
  const left = Object.values(ids).filter((id) => id !== ids.Bob).sort()
  const after = await reveal(admin)
  assert.deepEqual(after.map((m) => m.giver).sort(), left)
  assert.deepEqual(after.map((m) => m.receiver).sort(), left)
  assert.equal(await count(`emails where type = 'match-changed' and version = 2`), 2)
  assert.equal((await overview(admin)).draw.needsRedraw, false)
})

test('when no repair is allowed, the person still goes and the admin is told to redraw', async () => {
  const { admin, phones, ids, startDraw } = await group(4)
  await passes(startDraw())
  const all = await reveal(admin)
  const giver = all.find((m) => m.receiver === ids.Bob)!.giver
  const receiver = all.find((m) => m.giver === ids.Bob)!.receiver
  await admin.send('POST /api/admin/rules', { a: giver, b: receiver, type: 'block' })

  await passes(phones[1]!.send('DELETE /api/me'))
  const { people: left, draw } = await overview(admin)
  assert.deepEqual([left.length, draw.needsRedraw], [3, true])
  await passes(admin.send('DELETE /api/admin/rules', { a: giver, b: receiver }))
  await passes(startDraw({ people: left.map((p: Person) => p.id), redraw: true }))
  assert.equal((await overview(admin)).draw.needsRedraw, false)
})

test('people leaving and a redraw at the same moment never leave a broken draw', async () => {
  const { admin, phones, ids, startDraw } = await group(8)
  await passes(startDraw())
  const leavers = phones.slice(1, 3)
  const stay = phones.filter((p) => !leavers.includes(p)).map((p) => ids[p.name]!)
  const [redrawn, ...left] = await Promise.all([
    startDraw({ people: stay, redraw: true }),
    ...leavers.map((p) => p.send('DELETE /api/me')),
  ])
  assert.ok([204, 409].includes(redrawn.status))
  for (const reply of left) assert.equal(reply.status, 204, JSON.stringify(reply.body))
  const after = await reveal(admin)
  assert.deepEqual(after.map((m) => m.giver).sort(), stay.sort())
  assert.deepEqual(after.map((m) => m.receiver).sort(), stay)
})

test('the only admin cannot leave', async () => {
  const { admin } = await group(3)
  await says(admin.send('DELETE /api/me'), 409, 'only-admin')
  assert.equal((await admin.send('GET /api/me')).status, 200)
})

// Emails

const sentTo = () => resend.sent.map(({ to, subject }) => `${to}: ${subject}`).sort()
const notEmailed = async (admin: Phone) => (await people(admin)).filter((p) => p.notEmailed).map((p) => p.name)
const expireClaims = () => db.exec(`update emails set claimed_at = now() - interval '2 minutes' where claimed_at is not null`)

test('a draw emails everyone in it once, and nobody else', async () => {
  const { admin, ids, startDraw } = await group(4)
  await passes(startDraw({ people: [ids.Ada, ids.Bob, ids.Cat] }))
  const ready = ['ada', 'bob', 'cat'].map((name) => `${name}@example.com: Your match is ready`)
  assert.deepEqual(sentTo(), ready)
  await Promise.all([1, 2, 3].map(() => admin.send('POST /api/admin/emails')))
  assert.deepEqual(sentTo(), ready)
  assert.deepEqual(await notEmailed(admin), [])
})

test('only people whose match changed get another email', async () => {
  const { phones, startDraw, admin, ids } = await group(4)
  await passes(startDraw())
  const giver = (await reveal(admin)).find((m) => m.receiver === ids.Bob)!.giver
  resend.sent = []
  await passes(phones[1]!.send('DELETE /api/me'))
  const email = phones.find((p) => ids[p.name] === giver)!.email
  assert.deepEqual(sentTo(), [`${email}: Your match has changed`])
  resend.sent = []
  await passes(startDraw({ people: [ids.Ada, ids.Cat, ids.Dan], redraw: true }))
  assert.deepEqual(sentTo(), ['ada', 'cat', 'dan'].map((name) => `${name}@example.com: Your match has changed`))
})

test('emails are in the person\'s language, link to the site, and never say who the match is', async () => {
  const bob = new Phone('Bob')
  bob.language = 'el'
  const { startDraw } = await group(4, [new Phone('Ada'), bob])
  await passes(startDraw())
  const [greek, ...english] = ['bob', 'ada', 'cat', 'dan'].map((name) => resend.sent.find((e) => e.to[0] === `${name}@example.com`)!)
  assert.equal(greek!.subject, 'Το χαρτάκι σου είναι έτοιμο')
  assert.match(greek!.html, /<html lang="el">/)
  assert.doesNotMatch(greek!.html + greek!.text, /Ada|Bob|Cat|Dan/)
  for (const email of english) {
    const own = email.to[0]!.split('@')[0]!.replace(/^./, (c) => c.toUpperCase())
    const names = (email.html + email.text).match(/\b(Ada|Bob|Cat|Dan)\b/g)
    assert.deepEqual(new Set(names), new Set([own]))
    assert.equal(email.from, 'Secret Santa <hello@santa.example>')
    assert.match(email.html, /<a href="https:\/\/santa\.example\/"/)
  }
})

test('a name with HTML in it is shown as text in the email', async () => {
  const { phones, startDraw } = await group(3)
  await phones[1]!.send('PATCH /api/me', { name: '<img src=x>&"' })
  await passes(startDraw())
  const { html } = resend.sent.find((e) => e.to[0] === phones[1]!.email)!
  assert.ok(html.includes('Hi &#60;img src=x&#62;&#38;&#34;, the names'))
})

test('when sending fails the draw still counts, the admin sees it and can send again', async () => {
  const { admin, startDraw } = await group(3)
  resend.isDown = true
  await passes(startDraw())
  assert.equal((await reveal(admin)).length, 3)
  assert.deepEqual(await notEmailed(admin), ['Ada', 'Bob', 'Cat'])
  resend.isDown = false
  await passes(admin.send('POST /api/admin/emails'))
  assert.equal(resend.sent.length, 3)
  assert.deepEqual(await notEmailed(admin), [])
})

test('when the answer from Resend is lost, sending again does not email anyone twice', async () => {
  const { admin, startDraw } = await group(3)
  resend.losesAnswers = true
  await passes(startDraw())
  assert.equal((await notEmailed(admin)).length, 3)
  resend.losesAnswers = false
  await passes(admin.send('POST /api/admin/emails'))
  assert.equal(resend.sent.length, 3)
  assert.deepEqual(await notEmailed(admin), [])
})

test('two requests never claim the same email, and a claim that was never finished counts again', async () => {
  const { admin, startDraw } = await group(3)
  resend.isDown = true
  await passes(startDraw())
  const claim = async () => (await db.query<{ n: number }>('select jsonb_array_length(claim_emails()) n')).rows[0]!.n
  assert.deepEqual([await claim(), await claim()], [3, 0])
  assert.deepEqual(await notEmailed(admin), [])
  await expireClaims()
  assert.equal((await notEmailed(admin)).length, 3)
  assert.equal(await claim(), 3)
})

test('an email that failed is not sent once a newer one replaces it', async () => {
  const { admin, phones, startDraw } = await group(4)
  resend.isDown = true
  await passes(startDraw())
  await passes(phones[1]!.send('DELETE /api/me'))
  resend.isDown = false
  await passes(admin.send('POST /api/admin/emails'))
  assert.equal(new Set(resend.sent.map((e) => e.to[0])).size, 3)
  assert.deepEqual(resend.sent.map((e) => e.subject).sort(), ['Your match is ready', 'Your match is ready', 'Your match is ready'])
})

test('the admin gets one email when the draw needs a redo', async () => {
  const { admin, phones, ids, startDraw } = await group(5)
  await passes(startDraw())
  const all = await reveal(admin)
  const bob = all.find((m) => m.giver === ids.Bob)!
  await admin.send('POST /api/admin/rules', { a: all.find((m) => m.receiver === ids.Bob)!.giver, b: bob.receiver, type: 'block' })
  resend.sent = []
  await passes(phones[1]!.send('DELETE /api/me'))
  assert.equal((await overview(admin)).draw.needsRedraw, true)
  assert.deepEqual(sentTo(), ['ada@example.com: Time to draw again'])
  await passes(admin.send('POST /api/admin/emails'))
  assert.equal(resend.sent.length, 1)
})

test('someone left without a match is not told that it is ready', async () => {
  const { admin, phones, ids, startDraw } = await group(5)
  resend.isDown = true
  await passes(startDraw())
  const all = await reveal(admin)
  const giver = all.find((m) => m.receiver === ids.Bob)!.giver
  await db.query('delete from matches where giver = $1', [giver])
  resend.isDown = false
  await passes(admin.send('POST /api/admin/emails'))
  assert.equal(resend.sent.length, 4)
  assert.ok(!resend.sent.some((e) => e.to[0] === phones.find((p) => ids[p.name] === giver)!.email))
})

test('someone who never got an email is told their match is ready, not that it changed', async () => {
  const { startDraw } = await group(3)
  resend.isDown = true
  await passes(startDraw())
  resend.isDown = false
  await passes(startDraw({ redraw: true }))
  assert.deepEqual(sentTo(), ['ada', 'bob', 'cat'].map((name) => `${name}@example.com: Your match is ready`))
  await passes(startDraw({ redraw: true }))
  assert.equal(resend.sent.filter((e) => e.subject === 'Your match has changed').length, 3)
})

// The daily check

test('the daily check emails the admin once a day while logins are broken, and stays quiet otherwise', async () => {
  await dailyCheck(env, 0)
  assert.equal(resend.sent.length, 0)
  for (const broken of [{ isDown: true }, { hasGoogle: false }, { hangs: true }]) {
    Object.assign(supabase, broken)
    await dailyCheck(env, 0)
    await dailyCheck(env, 0)
    assert.deepEqual(sentTo(), ['Ada@example.com: Nobody can log in'])
    assert.match(resend.sent[0]!.html, /href="https:\/\/supabase\.com\/dashboard\/project\/project"/)
    Object.assign(supabase, { isDown: false, hasGoogle: true, hangs: false })
    Object.assign(resend, { sent: [], keys: new Set() })
  }
})

test('the daily check does not alarm for a short hiccup', async () => {
  supabase.isDown = true
  const check = dailyCheck(env, 50)
  setTimeout(() => (supabase.isDown = false), 20)
  await check
  assert.deepEqual(resend.sent, [])
})

test('the daily check sends emails that failed before', async () => {
  const { admin, startDraw } = await group(3)
  resend.isDown = true
  await passes(startDraw())
  resend.isDown = false
  await dailyCheck(env, 0)
  assert.equal(resend.sent.length, 3)
  assert.deepEqual(await notEmailed(admin), [])
  await dailyCheck(env, 0)
  assert.equal(resend.sent.length, 3)
})
