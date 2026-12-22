import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { asRole, db, env, expireAccessTokens, newDatabase, PASSWORD, Phone, reset, resend } from './stand-ins.ts'

// What comes after the gifts: the admin's steps, the two questions, and the data for the story.

beforeEach(async () => {
  await reset()
  env.WRAPPED_READY = 'yes'
})

const NAMES = ['Ada', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']
type Pair = { giver: string; receiver: string }

/** A draw with these matches, by name. Ada is the admin. Everyone has opened theirs unless said otherwise. */
async function party(circles: string[][], { opened = true } = {}) {
  const names = NAMES.filter((name) => circles.flat().includes(name))
  const phones = Object.fromEntries(names.map((name) => [name, new Phone(name)]))
  for (const name of names) assert.equal((await phones[name]!.login(PASSWORD)).status, 204)
  const admin = phones.Ada!
  const { people } = (await admin.send('GET /api/admin')).body as { people: { id: string; name: string }[] }
  for (const { id } of people) await admin.send('POST /api/admin/approve', { id })
  const ids = Object.fromEntries(people.map(({ id, name }) => [name, id]))
  const pairs = circles.flatMap((circle) => circle.map((giver, i) => ({ giver, receiver: circle[(i + 1) % circle.length]! })))
  const seen = (await asRole('service_role', null, 'select draw_state() as state'))[0]!.state
  const matches = pairs.map(({ giver, receiver }) => ({ giver: ids[giver], receiver: ids[receiver] }))
  await asRole('service_role', null, 'select save_draw($1, $2)', [seen, JSON.stringify(matches)])
  await passes(admin.send('POST /api/admin/emails'))
  if (opened) for (const name of names) await passes(phones[name]!.send('POST /api/match'), 200)
  const step = (from: string, to: string) => admin.send('POST /api/admin/step', { from, to })
  return { admin, phones, ids, names, step, story: async (name: string) => (await phones[name]!.send('GET /api/wrapped')).body }
}

async function passes(reply: Promise<{ status: number; body: any }>, wanted = 204) {
  const { status, body } = await reply
  assert.equal(status, wanted, JSON.stringify(body))
  return body
}
const says = async (reply: Promise<{ status: number; body: any }>, status: number, error: string) => {
  const { status: actual, body } = await reply
  assert.deepEqual([actual, body], [status, { error }])
}
const countOf = async (table: string) => (await db.query<{ n: number }>(`select count(*)::int n from ${table}`)).rows[0]!.n
const pairsNow = async () => (await db.query<Pair>(
  `select g.name giver, r.name receiver from matches m join members g on g.id = giver join members r on r.id = receiver where draw_id = current_draw() order by 1`)).rows

const LOCKED = {
  gifts: [['GET /api/gifts/page.js'], ['GET /api/gifts'], ['POST /api/gifts', { got: 'x' }]],
  wrapped: [['GET /api/wrapped/page.js'], ['GET /api/wrapped'], ['POST /api/wrapped/vote', { id: 'x' }]],
} as const

/** The whole answer, to compare one with another. */
async function answer(phone: Phone, route: string, body?: object | string) {
  const [method, path] = route.split(' ') as [string, string]
  const { default: worker } = await import('./worker.ts')
  const response = await worker.fetch(new Request(env.SITE + path, {
    method,
    headers: { origin: env.SITE, 'cf-connecting-ip': phone.ip, cookie: [...phone.cookies].map((pair) => pair.join('=')).join('; ') },
    body: typeof body === 'object' ? JSON.stringify(body) : body,
  }), env, { waitUntil() {} })
  return { status: response.status, headers: [...response.headers], text: await response.text() }
}

test('the pages after the gifts answer only friends in the draw, in their own step, and like nothing is there to anyone else', async () => {
  const { phones, step } = await party([['Ada', 'Bob', 'Cat']])
  const late = new Phone('Zoe') // Has an account, and is not in the draw.
  await late.login(PASSWORD)
  const stranger = new Phone('Yan')

  const isHidden = async (phone: Phone, group: keyof typeof LOCKED, when: string) => {
    for (const [route, body] of LOCKED[group]) for (const sent of [body, body && 'not json', body && 'x'.repeat(30_000)]) {
      const nothing = await answer(phone, `${route.split(' ')[0]} /api/no-such-page.js`, sent)
      assert.equal(nothing.status, 404)
      assert.deepEqual(await answer(phone, route, sent), nothing, `${route} ${when} for ${phone.name}`)
    }
  }
  const everyone = [...Object.values(phones), late, stranger]
  for (const phone of everyone) for (const group of ['gifts', 'wrapped'] as const) await isHidden(phone, group, 'before')
  for (const phone of everyone) assert.ok(!('page' in (await phone.send('GET /api/me')).body) || phone === stranger)

  await passes(step('drawn', 'gifts'))
  for (const phone of [late, stranger]) for (const group of ['gifts', 'wrapped'] as const) await isHidden(phone, group, 'during')
  await isHidden(phones.Bob!, 'wrapped', 'during')
  assert.equal((await phones.Bob!.send('GET /api/me')).body.page, '/api/gifts/page.js')
  assert.ok(!('page' in (await late.send('GET /api/me')).body))
  const page = await answer(phones.Bob!, 'GET /api/gifts/page.js')
  assert.equal(page.text, env.PAGES.gifts)
  assert.deepEqual(page.headers, [['cache-control', 'private, no-store'], ['content-type', 'text/javascript; charset=utf-8'], ['x-content-type-options', 'nosniff']])
  await passes(phones.Bob!.send('POST /api/gifts', { got: 'A mug' }))

  await passes(step('gifts', 'wrapped'))
  for (const phone of [late, stranger]) for (const group of ['gifts', 'wrapped'] as const) await isHidden(phone, group, 'after')
  await isHidden(phones.Bob!, 'gifts', 'after')
  assert.equal((await phones.Bob!.send('GET /api/me')).body.page, '/api/wrapped/page.js')
  assert.equal((await phones.Bob!.send('GET /api/wrapped/page.js')).body, env.PAGES.wrapped)

  // An old access token is not renewed here, because a new cookie would give the address away. GET /api/me renews it.
  expireAccessTokens()
  await isHidden(phones.Bob!, 'wrapped', 'with an old login')
  assert.equal((await phones.Bob!.send('GET /api/me')).status, 200)
  assert.equal((await phones.Bob!.send('GET /api/wrapped')).status, 200)
})

test('the admin moves the draw on one step at a time, back only before the story opens, and nobody else can', async () => {
  const { admin, phones, step } = await party([['Ada', 'Bob', 'Cat']])
  const steps = async () => (await admin.send('GET /api/admin')).body.steps
  assert.deepEqual(await steps(), { step: 'drawn', answered: 0, people: 3, ready: true })
  await says(phones.Bob!.send('POST /api/admin/step', { from: 'drawn', to: 'gifts' }), 403, 'not-allowed')
  for (const [from, to, status, error] of [
    ['drawn', 'wrapped', 409, 'bad-request'], ['drawn', 'drawn', 409, 'bad-request'], ['gifts', 'wrapped', 409, 'draw-changed'], ['x', 'gifts', 409, 'draw-changed'],
  ] as const) await says(step(from, to), status, error)
  assert.equal((await steps()).step, 'drawn')

  const sent = resend.sent.length
  const pressed = await Promise.all([step('drawn', 'gifts'), step('drawn', 'gifts')])
  assert.deepEqual(pressed.map((r) => r.status).sort(), [204, 409])
  await passes(step('gifts', 'drawn'))
  assert.equal((await steps()).step, 'drawn')
  await passes(step('drawn', 'gifts'))
  env.WRAPPED_READY = 'no'
  await says(step('gifts', 'wrapped'), 409, 'not-ready')
  env.WRAPPED_READY = 'yes'
  await passes(step('gifts', 'wrapped'))
  for (const to of ['gifts', 'drawn']) await says(step('wrapped', to), 409, 'bad-request')
  assert.deepEqual(await steps(), { step: 'wrapped', answered: 0, people: 3, ready: true })
  assert.equal(resend.sent.length, sent, 'no step emails anyone')
})

test('without a draw there are no steps', async () => {
  const ada = new Phone('Ada')
  await ada.login(PASSWORD)
  const { body } = await ada.send('GET /api/admin')
  assert.deepEqual(Object.keys(body).sort(), ['draw', 'people', 'rules'])
  await says(ada.send('POST /api/admin/step', { from: 'drawn', to: 'gifts' }), 409, 'draw-changed')
})

test('answers are optional, limited, changeable until the story opens, and the admin sees only how many there are', async () => {
  const { admin, phones, step } = await party([['Ada', 'Bob', 'Cat']])
  await passes(step('drawn', 'gifts'))
  const bob = phones.Bob!
  assert.deepEqual((await bob.send('GET /api/gifts')).body, { got: null, thanks: null })
  await passes(bob.send('POST /api/gifts', { got: '  A   mug ', thanks: 'Line one\r\nline two  ' }))
  assert.deepEqual((await bob.send('GET /api/gifts')).body, { got: 'A mug', thanks: 'Line one\nline two' })
  assert.deepEqual((await phones.Cat!.send('GET /api/gifts')).body, { got: null, thanks: null })
  await says(bob.send('POST /api/gifts', { got: 'x'.repeat(61) }), 400, 'too-long')
  await says(bob.send('POST /api/gifts', { thanks: 'x'.repeat(201) }), 400, 'too-long')
  await passes(bob.send('POST /api/gifts', { got: 'ψ'.repeat(60), thanks: 'ψ'.repeat(200) }))
  await passes(phones.Cat!.send('POST /api/gifts', { thanks: 'Secret words' }))

  const seen = (await admin.send('GET /api/admin')).body
  assert.equal(seen.steps.answered, 2)
  assert.doesNotMatch(JSON.stringify(seen), /Secret|ψψ/)
  await passes(bob.send('POST /api/gifts', { got: ' ', thanks: '' }))
  assert.equal((await admin.send('GET /api/admin')).body.steps.answered, 1)

  await passes(step('gifts', 'drawn'))
  await says(bob.send('POST /api/gifts', { got: 'x' }), 404, 'not-found')
  await passes(step('drawn', 'gifts'))
  assert.deepEqual((await phones.Cat!.send('GET /api/gifts')).body, { got: null, thanks: 'Secret words' }, 'stepping back keeps them')
  await passes(step('gifts', 'wrapped'))
  await says(phones.Cat!.send('POST /api/gifts', { got: 'x' }), 404, 'not-found')
  assert.equal((await asRole('authenticated', seen.people.find((p: any) => p.name === 'Cat').id, `select save_answers('x', 'y') as r`))[0]!.r, 'not-found')
})

test('a guess is refused once the gifts are given, also straight at the database, and works again after stepping back', async () => {
  const { phones, ids, step } = await party([['Ada', 'Bob', 'Cat']])
  await passes(phones.Bob!.send('POST /api/guess', { id: ids.Ada }))
  await passes(step('drawn', 'gifts'))
  await says(phones.Bob!.send('POST /api/guess', { id: ids.Cat }), 409, 'guesses-closed')
  assert.equal((await asRole('authenticated', ids.Bob!, 'select save_guess($1) as r', [ids.Cat]))[0]!.r, 'guesses-closed')
  assert.equal((await phones.Bob!.send('GET /api/guess')).body.guess, ids.Ada)
  await passes(step('gifts', 'drawn'))
  await passes(phones.Bob!.send('POST /api/guess', { id: ids.Cat }))
  await passes(step('drawn', 'gifts'))
  await passes(step('gifts', 'wrapped'))
  await says(phones.Bob!.send('POST /api/guess', { id: ids.Ada }), 409, 'guesses-closed')
})

test('nothing is redrawn after the gifts, whoever asks, and a redraw after stepping back starts the answers again', async () => {
  const { admin, phones, ids, step } = await party([['Ada', 'Bob', 'Cat', 'Dan']])
  const before = await pairsNow()
  const redraw = () => admin.send('POST /api/admin/draw', { people: Object.values(ids), redraw: true })
  // The way the server before this one did it, which may be online again after going back.
  const oldRedraw = async () => {
    const [{ state }] = (await asRole('service_role', null, 'select draw_state() as state')) as [{ state: { matches: Pair[] } }]
    return asRole('service_role', null, 'select save_draw($1, $2)', [state, JSON.stringify(state.matches)])
  }
  await passes(step('drawn', 'gifts'))
  await passes(phones.Bob!.send('POST /api/gifts', { got: 'A mug' }))
  for (const next of ['gifts', 'wrapped']) {
    if (next === 'wrapped') await passes(step('gifts', 'wrapped'))
    await says(redraw(), 409, 'draw-changed')
    await assert.rejects(oldRedraw(), /no new draw/)
    assert.deepEqual(await pairsNow(), before)
    assert.equal(await countOf('draws'), 1)
  }
  await db.exec('update draw_steps set opened_at = null')
  await passes(step('gifts', 'drawn'))
  assert.equal(await countOf('answers'), 1)
  await passes(redraw())
  assert.equal(await countOf('answers'), 0)
  assert.equal(await countOf('draws'), 2)
})

test('someone who leaves after the gifts changes nobody\'s match, emails nobody, and the others keep their pages', async () => {
  for (const until of ['gifts', 'wrapped']) {
    await reset()
    const { admin, phones, ids, step, story } = await party([['Ada', 'Bob', 'Cat', 'Dan', 'Eve']])
    await passes(phones.Bob!.send('POST /api/guess', { id: ids.Cat }))
    await passes(step('drawn', 'gifts'))
    for (const name of ['Ada', 'Bob', 'Cat', 'Dan']) await passes(phones[name]!.send('POST /api/gifts', { got: `gift of ${name}`, thanks: `thanks from ${name}` }))
    if (until === 'wrapped') {
      await passes(step('gifts', 'wrapped'))
      await passes(phones.Ada!.send('POST /api/wrapped/vote', { id: ids.Cat }))
      await passes(phones.Cat!.send('POST /api/wrapped/vote', { id: ids.Bob }))
    }
    const sent = resend.sent.length
    // Half the time the friend leaves alone, and half the time the admin removes them.
    await passes(until === 'gifts' ? phones.Cat!.send('DELETE /api/me') : admin.send('POST /api/admin/remove', { id: ids.Cat }))
    assert.deepEqual(await pairsNow(), [['Ada', 'Bob'], ['Dan', 'Eve'], ['Eve', 'Ada']].map(([giver, receiver]) => ({ giver, receiver })))
    assert.equal(resend.sent.length, sent)
    const overview = (await admin.send('GET /api/admin')).body
    assert.equal(overview.draw.needsRedraw, false)
    assert.deepEqual(overview.steps, { step: until, answered: 3, people: 4, ready: true })
    if (until === 'gifts') {
      // Bob bought for Cat and has no match any more. He is still asked about his own gift.
      assert.equal((await phones.Bob!.send('GET /api/me')).body.page, '/api/gifts/page.js')
      assert.equal((await phones.Bob!.send('GET /api/gifts')).body.got, 'gift of Bob')
      await passes(step('gifts', 'wrapped'))
    }
    const bob = await story('Bob'), dan = await story('Dan'), ada = await story('Ada')
    assert.deepEqual([bob.match, bob.santa, bob.guess, bob.thanks, bob.total, bob.people.length], [null, ids.Ada, null, null, 5, 4])
    assert.deepEqual([dan.match, dan.santa, dan.thanks], [ids.Eve, null, null], 'Eve wrote nothing')
    assert.equal(ada.vote, null, 'the vote for a gift that is gone is gone')
    assert.doesNotMatch(JSON.stringify([bob, dan, ada]), /gift of Cat|thanks from Cat|"Cat"/)
    assert.ok(!JSON.stringify([bob, dan, ada]).includes(ids.Cat!))
  }
})

test('someone who left while the gifts were given counts as a gap again after stepping back', async () => {
  const { admin, phones, step } = await party([['Ada', 'Bob', 'Cat', 'Dan']])
  await passes(step('drawn', 'gifts'))
  await passes(step('gifts', 'drawn'))
  const needsRedraw = async () => (await admin.send('GET /api/admin')).body.draw.needsRedraw
  assert.equal(await needsRedraw(), false)
  await passes(step('drawn', 'gifts'))
  await passes(phones.Cat!.send('DELETE /api/me'))
  assert.equal(await needsRedraw(), false)
  await passes(step('gifts', 'drawn'))
  assert.equal(await needsRedraw(), true)
  // In this step leaving works as before.
  await passes(admin.send('POST /api/admin/draw', { people: (await admin.send('GET /api/admin')).body.people.map((p: any) => p.id), redraw: true }))
  assert.equal(await needsRedraw(), false)
  assert.equal((await pairsNow()).length, 3)
})

test('before the first button, leaving and drawing again work as they did', async () => {
  const { phones, admin, ids } = await party([['Ada', 'Bob', 'Cat', 'Dan']])
  await passes(phones.Cat!.send('DELETE /api/me'))
  assert.deepEqual(await pairsNow(), [['Ada', 'Bob'], ['Bob', 'Dan'], ['Dan', 'Ada']].map(([giver, receiver]) => ({ giver, receiver })))
  assert.ok(resend.sent.some((e) => e.to[0] === 'bob@example.com'))
  await passes(admin.send('POST /api/admin/draw', { people: [ids.Ada, ids.Bob, ids.Dan], redraw: true }))
})

const KEYS = ['me', 'people', 'total', 'arrived', 'opened', 'fastest', 'match', 'santa', 'guess', 'guesses', 'gifts', 'thanks', 'vote', 'votes'].sort()

test('each story holds only that person\'s own match, Santa, guess and thank-you', async () => {
  const { phones, ids, names, step, story } = await party([['Ada', 'Bob', 'Cat', 'Dan'], ['Eve', 'Fay']])
  const nameOf = (id: string | null) => names.find((name) => ids[name] === id) ?? null
  for (const [name, guess] of [['Ada', 'Dan'], ['Bob', 'Dan'], ['Eve', 'Fay']] as const) await passes(phones[name]!.send('POST /api/guess', { id: ids[guess] }))
  await passes(step('drawn', 'gifts'))
  for (const name of names.slice(0, 5)) await passes(phones[name]!.send('POST /api/gifts', { got: `gift of ${name}`, thanks: name === 'Bob' ? '' : `thanks from ${name}` }))
  await passes(step('gifts', 'wrapped'))

  const pairs = await pairsNow()
  const stories = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await story(name)])))
  for (const name of names) {
    const it = stories[name], match = pairs.find((p) => p.giver === name)!.receiver, santa = pairs.find((p) => p.receiver === name)!.giver
    assert.deepEqual(Object.keys(it).sort(), KEYS)
    assert.deepEqual([nameOf(it.me), nameOf(it.match), nameOf(it.santa)], [name, match, santa])
    assert.equal(it.thanks, ['Bob', 'Fay'].includes(match) ? null : `thanks from ${match}`)
    assert.equal(nameOf(it.guess), { Ada: 'Dan', Bob: 'Dan', Eve: 'Fay' }[name] ?? null)
    assert.deepEqual(it.guesses, { all: 3, right: 2 })
    assert.deepEqual(it.gifts, names.slice(0, 5).map((n) => ({ id: ids[n], got: `gift of ${n}` })))
    assert.deepEqual(it.people.map((p: any) => [p.id, p.name, p.animal]), names.map((n) => [ids[n], n, null]))
    assert.deepEqual([it.total, it.vote, it.votes], [6, null, null])
    assert.deepEqual(it.arrived.map(nameOf), names.slice(0, names.indexOf(name) + 1))
    // Without their own parts, the story is the same for everyone.
    const shared = ({ me, match, santa, guess, thanks, arrived, opened, ...rest }: any) => rest
    assert.deepEqual(shared(it), shared(stories.Ada))
    for (const other of names) if (other !== match) assert.ok(!JSON.stringify(it).includes(`thanks from ${other}`))
  }
})

test('two people who had each other can tell from their own names, and nobody else\'s answer differs because of it', async () => {
  const stories = async (circles: string[][]) => {
    await reset()
    const { ids, names, step, story } = await party(circles)
    await passes(step('drawn', 'gifts'))
    await passes(step('gifts', 'wrapped'))
    const out: Record<string, any> = {}
    for (const name of names) {
      let text = JSON.stringify(await story(name))
      for (const [n, id] of Object.entries(ids)) text = text.replaceAll(id, n)
      const { opened, fastest, ...rest } = JSON.parse(text)
      out[name] = rest
    }
    return out
  }
  const withPair = await stories([['Ada', 'Bob', 'Cat'], ['Dan', 'Eve']])
  const without = await stories([['Ada', 'Bob', 'Cat', 'Dan', 'Eve']])
  for (const name of ['Dan', 'Eve']) assert.equal(withPair[name].match, withPair[name].santa)
  for (const name of ['Ada', 'Bob', 'Cat']) assert.notEqual(withPair[name].match, withPair[name].santa)
  assert.deepEqual(withPair.Bob, without.Bob, 'the same person with the same match and Santa gets the same answer')
  assert.doesNotMatch(JSON.stringify(withPair), /pair|each|circle|loop|mutual/i)
})

test('only the two who had each other get the script with their slide, at the same address, and only while both are here', async () => {
  const { phones, ids, names, step } = await party([['Ada', 'Bob', 'Cat'], ['Dan', 'Eve'], ['Fay', 'Gus']])
  await passes(step('drawn', 'gifts'))
  await passes(step('gifts', 'wrapped'))
  const pages = async () => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await answer(phones[name]!, 'GET /api/wrapped/page.js')] as const)))
  const ordinary = (await pages()).Ada!
  assert.equal(ordinary.text, env.PAGES.wrapped)
  for (const [name, page] of Object.entries(await pages())) {
    const two = ['Dan', 'Eve', 'Fay', 'Gus'].includes(name)
    assert.deepEqual(page, { ...ordinary, text: two ? env.PAGES.wrappedEach : env.PAGES.wrapped }, name)
  }
  // Fay leaves: Gus is no longer one of two, and gets the ordinary one. Nobody else changes.
  await passes(phones.Fay!.send('DELETE /api/me'))
  const after = await pages()
  for (const name of names.filter((n) => n !== 'Fay')) assert.equal(after[name]!.text, ['Dan', 'Eve'].includes(name) ? env.PAGES.wrappedEach : env.PAGES.wrapped, name)
  assert.ok(ids.Gus)
})

test('the numbers of who opened first leave out matches that were changed, and never name the slowest', async () => {
  const { ids, step, story } = await party([['Ada', 'Bob', 'Cat', 'Dan']])
  await db.exec(`update matches m set opened_at = d.drawn_at + (case (select name from members where id = giver)
    when 'Ada' then 720 when 'Bob' then 40 when 'Cat' then 5 else 90000 end) * interval '1 second' from draws d where d.id = draw_id`)
  await db.query('update matches set version = 2 where giver = $1', [ids.Cat])
  await db.query('update matches set opened_at = null where giver = $1', [ids.Dan])
  await passes(step('drawn', 'gifts'))
  await passes(step('gifts', 'wrapped'))
  for (const [name, opened] of [['Ada', 720], ['Bob', 40], ['Cat', null], ['Dan', null]] as const) {
    const it = await story(name)
    assert.deepEqual([it.opened, it.fastest], [opened, { id: ids.Bob, seconds: 40 }])
  }
  assert.equal((await story('Dan')).match, ids.Ada, 'never opened, and the match is still theirs to see')
})

test('a story with no answers and no guesses at all still comes', async () => {
  const { step, story, ids } = await party([['Ada', 'Bob', 'Cat']], { opened: false })
  await passes(step('drawn', 'gifts'))
  await passes(step('gifts', 'wrapped'))
  const it = await story('Bob')
  assert.deepEqual(
    [it.gifts, it.guesses, it.guess, it.thanks, it.opened, it.fastest, it.votes, it.match, it.santa],
    [[], { all: 0, right: 0 }, null, null, null, null, null, ids.Cat, ids.Ada])
})

test('one vote each for someone else\'s gift, changeable, and the counts come only after voting', async () => {
  const { phones, ids, step, story } = await party([['Ada', 'Bob', 'Cat', 'Dan']])
  await passes(step('drawn', 'gifts'))
  for (const name of ['Ada', 'Bob']) await passes(phones[name]!.send('POST /api/gifts', { got: 'x' }))
  await passes(phones.Cat!.send('POST /api/gifts', { thanks: 'only thanks' }))
  await passes(step('gifts', 'wrapped'))
  const vote = (name: string, id: unknown) => phones[name]!.send('POST /api/wrapped/vote', { id })
  await passes(vote('Ada', ids.Bob))
  assert.deepEqual([(await story('Bob')).vote, (await story('Bob')).votes], [null, null])
  await passes(vote('Bob', ids.Ada))
  await passes(vote('Dan', ids.Bob))
  await passes(vote('Dan', ids.Ada))
  const { vote: mine, votes } = await story('Dan')
  assert.deepEqual([mine, votes], [ids.Ada, { [ids.Ada!]: 2, [ids.Bob!]: 1 }])
  for (const id of [ids.Dan, ids.Cat, crypto.randomUUID(), undefined]) await says(vote('Dan', id), 409, 'no-gift')
  await says(vote('Dan', 'not an id'), 400, 'bad-request')
})

test('the update changes nothing that is there, and the site before it keeps working', async () => {
  const file = '20261227000008_after_the_gifts.sql'
  const live = await newDatabase(file)
  await live.exec(`
    insert into auth.users (email) select 'friend' || n || '@x' from generate_series(1, 6) n;
    insert into public.members (id, email, name, animal, status, is_admin)
      select id, email, email, 'cat', 'approved', email = 'friend1@x' from auth.users;
    insert into public.draws (is_current) values (false), (true);
    with ordered as (select id, row_number() over (order by email) n from auth.users)
    insert into public.matches (draw_id, giver, receiver, opened_at)
      select d.id, a.id, b.id, now() from public.draws d, ordered a join ordered b on b.n = a.n % 6 + 1;
    insert into public.emails (draw_id, member_id, type, version, status) select draw_id, giver, 'match-ready', 1, 'sent' from public.matches;
    insert into public.guesses select draw_id, giver, receiver from public.matches where draw_id = 2 limit 3;
  `)
  const tables = ['members', 'pair_rules', 'draws', 'matches', 'emails', 'guesses', 'settings']
  const contents = async () => Promise.all(tables.map(async (table) => (await live.query(`select * from public.${table} t order by t::text`)).rows))
  const functions = async () => (await live.query<{ name: string; code: string }>(
    `select proname as name, pg_get_functiondef(oid) || coalesce(proacl::text, '') as code from pg_proc where pronamespace = 'public'::regnamespace`)).rows
  const [before, old] = [await contents(), await functions()]
  await live.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'))
  assert.deepEqual(await contents(), before)
  const now = await functions()
  assert.deepEqual(old.filter(({ name, code }) => now.find((f) => f.name === name)!.code !== code).map((f) => f.name), ['save_guess'])
  for (const table of ['draw_steps', 'answers', 'votes']) assert.equal((await live.query(`select from public.${table}`)).rows.length, 0)
})
