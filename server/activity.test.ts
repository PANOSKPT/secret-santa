import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { dailyCheck } from './daily.ts'
import { asRole, db, env, expireAccessTokens, newDatabase, PASSWORD, Phone, reset, supabase } from './stand-ins.ts'

// The admin's Analytics page: what it counts, and above all what it must never give away.

beforeEach(reset)

const NAMES = ['Ada', 'Bob', 'Cat', 'Dan', 'Eve']

/** Five friends who each buy for the next one, unless told otherwise. Ada is the admin. */
async function party(circle: string[] = NAMES) {
  const phones = Object.fromEntries(NAMES.map((name) => [name, new Phone(name)]))
  for (const name of NAMES) await phones[name]!.login(PASSWORD)
  const admin = phones.Ada!
  const { people } = (await admin.send('GET /api/admin')).body as { people: { id: string; name: string }[] }
  for (const { id } of people) await admin.send('POST /api/admin/approve', { id })
  const ids = Object.fromEntries(people.map(({ id, name }) => [name, id])) as Record<string, string>
  const [{ state }] = (await asRole('service_role', null, 'select draw_state() as state')) as [{ state: object }]
  const matches = circle.map((giver, i) => ({ giver: ids[giver], receiver: ids[circle[(i + 1) % circle.length]!] }))
  await asRole('service_role', null, 'select save_draw($1, $2)', [state, JSON.stringify(matches)])
  const step = async (from: string, to: string) => assert.equal((await admin.send('POST /api/admin/step', { from, to })).status, 204)
  const page = async () => {
    const { status, body } = await admin.send('GET /api/admin/activity')
    assert.equal(status, 200)
    return body
  }
  const of = async (name: string) => (await page()).people.find((p: any) => p.name === name)
  return { admin, phones, ids, step, page, of }
}
const seen = async (phone: Phone, ...names: unknown[]) => {
  const reply = await phone.send('POST /api/seen', { seen: names })
  assert.deepEqual([reply.status, reply.body, reply.setCookies], [204, '', []])
}
const rows = async (table: string) => (await db.query<Record<string, any>>(`select * from ${table}`)).rows

test('the page shows who did which step, only the steps that are open, and never what they chose', async () => {
  const { phones, ids, step, page, of } = await party()
  assert.deepEqual((await of('Bob')).done, [])
  await phones.Bob!.send('POST /api/match')
  await phones.Bob!.send('POST /api/guess', { id: ids.Dan })
  assert.deepEqual((await of('Bob')).done, ['guessed', 'opened'])
  await phones.Bob!.send('POST /api/guess', { id: ids.Ada })
  assert.deepEqual((await of('Bob')).done, ['guessed', 'opened'], 'a change of mind does not show')
  await step('drawn', 'gifts')
  await phones.Bob!.send('POST /api/gifts', { got: 'A secret mug', thanks: 'Secret thanks' })
  await phones.Cat!.send('POST /api/gifts', { thanks: 'Only thanks' })
  assert.deepEqual((await of('Bob')).done, ['guessed', 'opened', 'said'])
  assert.deepEqual((await of('Cat')).done, [], 'a note is not what they got, and is not told apart')
  await step('gifts', 'wrapped')
  await phones.Cat!.send('POST /api/wrapped/vote', { id: ids.Bob })
  assert.deepEqual((await of('Cat')).done, ['voted'])

  const all = await page()
  assert.deepEqual(Object.keys(all).sort(), ['page', 'people', 'since', 'step', 'today', 'visits'])
  for (const person of all.people) {
    assert.deepEqual(Object.keys(person).sort(), ['animal', 'days', 'done', 'id', 'inDraw', 'lastAt', 'name', 'used'])
    // Nobody's id, name or words are on anyone else's row.
    for (const [name, id] of Object.entries(ids)) if (person.name !== name) assert.ok(!JSON.stringify(person).includes(id) && !JSON.stringify(person).includes(name))
  }
  assert.doesNotMatch(JSON.stringify(all), /[Ss]ecret|thanks/)
})

test('what the page says is the same whoever was guessed, voted for or drawn', async () => {
  const pages: any[] = []
  for (const [guess, vote, circle] of [
    ['Ada', 'Dan', ['Ada', 'Bob', 'Cat', 'Dan', 'Eve']], // Ada has Bob: a right guess
    ['Eve', 'Eve', ['Ada', 'Cat', 'Bob', 'Eve', 'Dan']],
  ] as const) {
    await reset()
    const { phones, ids, step, page } = await party([...circle])
    await phones.Bob!.send('POST /api/match')
    await phones.Bob!.send('POST /api/guess', { id: ids[guess] })
    await seen(phones.Bob!, 'home', 'match')
    await step('drawn', 'gifts')
    for (const name of ['Dan', 'Eve']) await phones[name]!.send('POST /api/gifts', { got: 'x' })
    await step('gifts', 'wrapped')
    await phones.Bob!.send('POST /api/wrapped/vote', { id: ids[vote] })
    await seen(phones.Bob!, 'home', 'started', 'finished')
    const { people, ...rest } = await page()
    pages.push({ ...rest, people: people.map(({ id, lastAt, ...p }: any) => p) })
  }
  assert.deepEqual(pages[0], pages[1])
})

for (const left of ['before', 'after'] as const) test(`when someone leaves ${left} the gifts, nobody else's steps change, so it never shows who had, guessed or voted for them`, async () => {
  const { phones, ids, step, page } = await party() // Bob buys for Cat
  for (const phone of Object.values(phones)) await phone.send('POST /api/match')
  await phones.Dan!.send('POST /api/guess', { id: ids.Cat })
  await phones.Eve!.send('POST /api/guess', { id: ids.Ada })
  if (left === 'after') {
    await step('drawn', 'gifts')
    for (const phone of Object.values(phones)) await phone.send('POST /api/gifts', { got: 'x' })
    await step('gifts', 'wrapped')
    await phones.Dan!.send('POST /api/wrapped/vote', { id: ids.Cat })
    await phones.Eve!.send('POST /api/wrapped/vote', { id: ids.Bob })
  }
  const steps = async () => (await page()).people.filter((p: any) => p.name !== 'Cat').map((p: any) => [p.name, p.inDraw, p.done])
  const before = await steps()
  assert.deepEqual(before.find(([name]: [string]) => name === 'Dan'), ['Dan', true, left === 'after' ? ['guessed', 'opened', 'said', 'voted'] : ['guessed', 'opened']])
  assert.equal((await phones.Cat!.send('DELETE /api/me')).status, 204)
  // The guess and the vote themselves are gone, and before the gifts Bob has a new match to open.
  assert.equal((await rows('guesses')).length, 1)
  assert.equal((await rows('votes')).length, left === 'after' ? 1 : 0)
  if (left === 'before') assert.equal((await rows('matches')).find((m) => m.giver === ids.Bob)!.opened_at, null)
  assert.deepEqual(await steps(), before)
  assert.ok(!(await page()).people.some((p: any) => p.name === 'Cat'))
})

test('a match that nobody can take over does not single out who lost it', async () => {
  const { phones, ids, page } = await party(['Ada', 'Bob', 'Cat', 'Dan', 'Eve'])
  await phones.Bob!.send('POST /api/match')
  await db.query('delete from matches where giver = $1', [ids.Bob])
  const bob = (await page()).people.find((p: any) => p.name === 'Bob')
  assert.deepEqual([bob.inDraw, bob.done], [true, ['opened']])
})

test('only names on the list count, a name that is not open yet leaves no trace, and nothing says so', async () => {
  const { phones, step, of } = await party()
  const bob = phones.Bob!
  const locked = ['started', 'finished', 'shared', 'saved']
  await seen(bob, ...locked, 'guess', 'gifts', 'admin-people', 'admin', 'page', 'slide-7', '', null, 5, { home: 1 }, 'x'.repeat(5000))
  assert.deepEqual([await rows('activity'), await rows('friend_steps')], [[], []])
  for (const body of [{}, { seen: 'home' }, { seen: {} }, { seen: [] }]) assert.equal((await bob.send('POST /api/seen', body)).status, 204)
  assert.deepEqual(await rows('activity'), [])
  await step('drawn', 'gifts')
  await seen(bob, ...locked)
  assert.deepEqual(await rows('friend_steps'), [])
  await step('gifts', 'wrapped')
  await seen(bob, 'home', 'started', 'started', 'guesses', '9')
  await seen(bob, 'finished', 'started')
  const { done, used } = await of('Bob')
  assert.deepEqual([done, used.home], [['finished', 'started'], 1])
  // Only that it happened: no time, count or slide is kept with it.
  assert.deepEqual(Object.keys((await rows('friend_steps'))[0]!).sort(), ['draw_id', 'member_id', 'step'])
})

test('activity keeps a day, a device, counts and one time, and nothing about the browser or address', async () => {
  const { phones, of, page } = await party()
  const bob = phones.Bob!
  const { default: worker } = await import('./worker.ts')
  const sendFrom = (agent: string, names: string[]) => worker.fetch(new Request(`${env.SITE}/api/seen`, {
    method: 'POST',
    headers: { origin: env.SITE, 'cf-connecting-ip': '198.51.100.9', 'user-agent': agent, cookie: [...bob.cookies].map((pair) => pair.join('=')).join('; ') },
    body: JSON.stringify({ seen: names }),
  }), env, { waitUntil() {} })
  await sendFrom('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148', ['home', 'match', 'home'])
  await sendFrom('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', ['settings'])
  const kept = await rows('activity')
  assert.deepEqual(kept.map((row) => Object.keys(row).sort())[0], ['day', 'home', 'last_at', 'match', 'member_id', 'phone', 'settings', 'updates', 'visits'])
  assert.doesNotMatch(JSON.stringify([kept, await page()]), /Mozilla|iPhone|Windows|198\.51/)
  assert.deepEqual((await of('Bob')).used, { phone: 1, pc: 0, home: 2, match: 1, settings: 1, updates: 0 }, 'one visit, though it went on at a PC')

  // Half an hour later it is a new visit. The day before is a day of its own.
  await db.exec(`update activity set last_at = now() - interval '31 minutes'`)
  await seen(bob, 'home')
  const { used, days } = await of('Bob')
  assert.deepEqual([used.phone + used.pc, days.length], [2, 1])
  const { today, since, visits } = await page()
  assert.deepEqual([since, visits], [today, { [today]: 2 }])
})

test('someone without a working login, or not let in yet, counts for nothing and learns nothing', async () => {
  const { phones } = await party()
  const zoe = new Phone('Zoe')
  await zoe.login(PASSWORD) // still waiting for the admin
  await seen(zoe, 'home')
  await seen(new Phone('Yan'), 'home')
  // An old login is not renewed here: a page that is closing would lose the new one.
  expireAccessTokens()
  await seen(phones.Bob!, 'home')
  assert.deepEqual(await rows('activity'), [])
  assert.equal((await phones.Bob!.send('GET /api/me')).status, 200)
  await seen(phones.Bob!, 'home')
  assert.equal((await rows('activity')).length, 1)
  supabase.isDown = true
  await seen(phones.Bob!, 'home')
  assert.equal((await phones.Bob!.send('POST /api/seen', { seen: ['home'] }, 'https://elsewhere.example')).status, 403)
})

test('friends can read none of it, through the site or straight from the database', async () => {
  const { phones, ids } = await party()
  await seen(phones.Cat!, 'home')
  await phones.Cat!.send('POST /api/match')
  for (const route of ['GET /api/admin/activity', 'GET /api/admin/activity.js']) {
    assert.deepEqual([(await phones.Bob!.send(route)).status, (await new Phone('Yan').send(route)).status], [403, 401])
  }
  for (const [role, id] of [['authenticated', ids.Bob!], ['authenticated', ids.Ada!], ['anon', null]] as const) for (const sql of [
    'select * from activity', 'select * from friend_steps', 'select admin_activity()', 'select forget_activity()', 'select keep_step()',
    `insert into activity (member_id, day, phone) values ('${ids.Cat}', now(), true)`,
    `insert into friend_steps values (1, '${ids.Cat}', 'voted')`, 'delete from activity', 'delete from friend_steps',
  ]) await assert.rejects(asRole(role, id, sql), /permission denied/, `${role}: ${sql}`)
  await assert.rejects(asRole('service_role', null, 'select * from activity'), /permission denied/)
  // The one function a friend may call writes only their own row and says nothing.
  assert.deepEqual(await asRole('authenticated', ids.Bob!, `select save_activity(array['home', 'started'], true)::text as said`), [{ said: '' }])
  assert.deepEqual((await rows('activity')).map((row) => row.member_id).sort(), [ids.Bob, ids.Cat].sort())
  for (const route of ['GET /api/me', 'POST /api/match', 'GET /api/guess']) assert.doesNotMatch(JSON.stringify((await phones.Bob!.send(route)).body), /visits|lastAt|activity/)
})

test('a new draw starts the steps again, and deleting an account deletes everything about it', async () => {
  const { admin, phones, ids, of } = await party()
  await phones.Bob!.send('POST /api/match')
  await phones.Bob!.send('POST /api/guess', { id: ids.Cat })
  await seen(phones.Bob!, 'home')
  assert.equal((await admin.send('POST /api/admin/draw', { people: Object.values(ids), redraw: true })).status, 204)
  const bob = await of('Bob')
  assert.deepEqual([bob.done, bob.inDraw, bob.used.home], [[], true, 1])
  await phones.Bob!.send('POST /api/match')
  assert.deepEqual((await of('Bob')).done, ['opened'])
  assert.equal((await phones.Bob!.send('DELETE /api/me')).status, 204)
  assert.deepEqual([...(await rows('activity')), ...(await rows('friend_steps'))].filter((row) => row.member_id === ids.Bob), [])
})

test('the daily check deletes activity after 90 days and the steps of an old draw, and its problems stop no email', async () => {
  const { admin, phones, ids } = await party()
  await phones.Bob!.send('POST /api/match')
  await db.query(`insert into activity (member_id, day, phone) select $1, (now() at time zone 'Europe/Athens')::date - n, true from generate_series(89, 92) n`, [ids.Bob])
  await dailyCheck(env, 0)
  assert.equal((await rows('activity')).length, 2)
  assert.equal((await rows('friend_steps')).length, 1)
  await admin.send('POST /api/admin/draw', { people: Object.values(ids), redraw: true })
  await dailyCheck(env, 0)
  assert.equal((await rows('friend_steps')).length, 0)
})

test('opening a match while the draw changes never blocks either of them', async () => {
  const { phones, admin, ids } = await party()
  await Promise.all([
    ...Object.values(phones).map((phone) => phone.send('POST /api/match')),
    admin.send('POST /api/admin/remove', { id: ids.Dan }),
    ...['Bob', 'Cat', 'Eve'].map((name) => seen(phones[name]!, 'home')),
  ])
  assert.equal((await rows('members')).length, 4)
  assert.ok((await rows('friend_steps')).every((row) => row.member_id !== ids.Dan))
})

test('the update changes nothing that is there, and takes over the steps done before it', async () => {
  const file = '20261230000009_activity.sql'
  const live = await newDatabase(file)
  await live.exec(`
    insert into auth.users (email) select 'friend' || n || '@x' from generate_series(1, 6) n;
    insert into public.members (id, email, name, animal, status, is_admin)
      select id, email, email, 'cat', 'approved', email = 'friend1@x' from auth.users;
    insert into public.draws (is_current) values (false), (true);
    with ordered as (select id, row_number() over (order by email) n from auth.users)
    insert into public.matches (draw_id, giver, receiver, opened_at)
      select d.id, a.id, b.id, case when a.n < 6 then now() end from public.draws d, ordered a join ordered b on b.n = a.n % 6 + 1;
    insert into public.emails (draw_id, member_id, type, version, status) select draw_id, giver, 'match-ready', 1, 'sent' from public.matches;
    insert into public.guesses select draw_id, giver, receiver from public.matches where draw_id = 2 limit 3;
  `)
  const tables = ['members', 'pair_rules', 'draws', 'matches', 'emails', 'guesses', 'settings', 'draw_steps', 'answers', 'votes']
  const contents = async () => Promise.all(tables.map(async (table) => (await live.query(`select * from public.${table} t order by t::text`)).rows))
  const functions = async () => (await live.query<{ code: string }>(
    `select pg_get_functiondef(oid) || coalesce(proacl::text, '') as code from pg_proc where pronamespace = 'public'::regnamespace order by oid`)).rows.map((row) => row.code)
  const [before, old] = [await contents(), await functions()]
  await live.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'))
  assert.deepEqual(await contents(), before)
  assert.deepEqual((await functions()).slice(0, old.length), old)
  const steps = (await live.query<{ step: string; n: number }>('select step, count(*)::int n from public.friend_steps group by step order by step')).rows
  assert.deepEqual(steps, [{ step: 'guessed', n: 3 }, { step: 'opened', n: 5 }])
  assert.equal((await live.query('select from public.activity')).rows.length, 0)
})
