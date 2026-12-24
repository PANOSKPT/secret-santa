import assert from 'node:assert/strict'
import { once } from 'node:events'
import { get, type IncomingMessage } from 'node:http'
import { text } from 'node:stream/consumers'
import { after, afterEach, beforeEach, test } from 'node:test'
import { message } from '../server/emails.ts'
import { animals } from './api.ts'
import { news, sharePath, today, type News } from './news.ts'
import { db, PASSWORD, reset, resend } from '../server/stand-ins.ts'
import { closeSite, site, Visitor } from './browser-site.ts'

const open: Visitor[] = []
async function visit(...args: Parameters<typeof Visitor.open>) {
  const visitor = await Visitor.open(...args)
  open.push(visitor)
  return visitor
}

beforeEach(reset)
afterEach(async () => {
  const problems = open.flatMap((visitor) => visitor.problems)
  for (const visitor of open.splice(0)) await visitor.close()
  assert.deepEqual(problems, [], 'no page errors and nothing blocked by the security policy')
})
after(closeSite)

async function join(name: string, animal = 'bear') {
  const friend = await visit(name)
  await friend.type('[name=password]', PASSWORD)
  await friend.press('Let me in')
  await friend.press('Continue with Google')
  await friend.sees('Who are you?')
  await friend.page.click('.pick')
  await friend.page.locator(`[value=${animal}]`).click()
  await friend.press('That’s me')
  return friend
}

async function joinAdmin() {
  const admin = await join('Ada', 'reindeer')
  await admin.sees('Names are still in the hat')
  return admin
}

/** People who are already approved, without a browser each. Returns their ids in order. */
async function addPeople(...names: string[]) {
  const ids: string[] = []
  for (const name of names) {
    const email = `${name.replace(/\s/g, '').toLowerCase()}@example.com`
    const { rows } = await db.query<{ id: string }>(
      'insert into auth.users (email, google_sub) values ($1, $2) returning id', [email, `google-${email}`])
    await db.query(
      `insert into public.members (id, email, name, animal, status) values ($1, $2, $3, 'cat', 'approved')`,
      [rows[0]!.id, email, name])
    ids.push(rows[0]!.id)
  }
  return ids
}
const addRule = (a: string, b: string, type: string) => db.query('select public.save_rule($1, $2, $3)', [a, b, type])

/** Draws through the admin's screens. */
async function drawNames(admin: Visitor) {
  await admin.press('Admin')
  await admin.press('Draw')
  await admin.page.locator('::-p-text(Who’s in?)').wait()
  await admin.page.click('[data-do=askDraw]')
  await admin.press('Start the draw')
  await admin.sees('Draw done')
}

const matchOf = async (name: string) =>
  (await db.query<{ name: string }>(
    `select r.name from public.matches m join public.members g on g.id = giver join public.members r on r.id = receiver
     where g.name = $1 and draw_id = public.current_draw()`, [name])).rows[0]!.name

test('a new friend joins, gets approved and drawn, and opens the match', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy')
  const maya = await join('Maya', 'penguin')
  await maya.sees('Knock, knock')

  await admin.press('Admin')
  await admin.waitForText('maya@example.com')
  await admin.press('Approve Maya')
  await admin.waitForText('Maya is in.')
  await maya.sees('Names are still in the hat', 30_000)

  await admin.press('My gift')
  await drawNames(admin)
  await admin.press('See who has done what')
  await admin.waitForText('Opened their match 0 of 4')
  await maya.sees('Your match is ready', 30_000)

  const receiver = await matchOf('Maya')
  assert.ok(!maya.requests.includes('POST /api/match'), 'no match request before opening')
  assert.ok(!(await maya.page.content()).includes(receiver), 'the match is not in the page before opening')

  await maya.page.evaluate(() => scrollTo(0, 0))
  const pull = async (distance: number) => {
    const touch = await maya.page.touchscreen.touchStart(195, 600)
    for (let y = 0; y < distance; y += 20) await touch.move(195, 600 - y)
    await touch.end()
  }
  await pull(60)
  await new Promise((done) => setTimeout(done, 500))
  await maya.sees('Your match is ready')
  assert.ok(!maya.requests.includes('POST /api/match'), 'a short pull does not open it')

  await pull(400)
  await maya.sees(receiver)
  await maya.press('Hide it')
  await maya.sees('Your match is ready')
  assert.ok(!(await maya.page.content()).includes(receiver), 'hiding takes the match out of the page')

  await admin.press('Analytics')
  await admin.waitForText('Opened their match 1 of 4')

  assert.ok(!maya.requests.some((request) => /admin/.test(request)), 'a member never downloads the admin code')
  assert.ok(admin.requests.some((request) => /assets\/admin/.test(request)))
})

test('the admin sets the gift day, and friends count down to it', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy')
  await drawNames(admin)
  const away = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Athens' })
  const save = async (days: number) => {
    await admin.page.waitForSelector('[name=day]')
    await admin.page.$eval('[name=day]', (field, day) => ((field as HTMLInputElement).value = day), away(days))
    await admin.page.click('[data-do=saveDay] .btn')
  }
  const countdown = async () => {
    await admin.press('My gift')
    await admin.press('Show me')
    await admin.page.waitForSelector('.guess')
    const text = await admin.page.evaluate(() => document.querySelector('.countdown')?.textContent ?? null)
    await admin.press('Hide it')
    await admin.press('Admin')
    await admin.press('More')
    return text
  }
  await admin.press('More')
  assert.equal(await countdown(), null)
  for (const [days, text] of [[14, '14 sleeps until gifts'], [1, '1 sleep until gifts'], [0, 'It’s gift day!']] as const) {
    await save(days)
    await admin.waitForText('The countdown is on.')
    assert.equal(await countdown(), text)
  }
  await db.query('update public.settings set gift_day = $1', [away(-1)])
  await admin.page.reload()
  await admin.press('Admin')
  await admin.press('More')
  assert.equal(await countdown(), null, 'nothing once the day has passed')
  await admin.press('Remove the countdown')
  await admin.waitForText('The countdown is off.')
  assert.equal((await db.query<{ gift_day: string | null }>('select gift_day from public.settings')).rows[0]!.gift_day, null)
})

test('the button opens the match too, and a failure closes the curtain again', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy')
  await drawNames(admin)
  await admin.press('My gift')
  await admin.sees('Your match is ready')
  admin.offline = true
  await admin.press('Show me')
  await admin.waitForText('No connection')
  await admin.sees('Your match is ready')
  admin.offline = false
  await admin.press('Show me')
  await admin.sees(await matchOf('Ada'))
})

test('a friend guesses who has them, changes it, and it is there next time', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy', 'Tom')
  await drawNames(admin)
  await admin.press('My gift')
  await admin.sees('Your match is ready')
  await admin.press('Show me')
  const match = await matchOf('Ada')
  await admin.sees(match)
  const asked = () => admin.requests.filter((request) => request.includes('/api/guess'))
  assert.deepEqual(asked(), [], 'the match screen asks for nothing more')

  const guess = () => admin.page.$eval('.guess', (button) => (button as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
  const pick = async (name: string) => {
    await admin.page.locator('.guess').click()
    await admin.sees('Who do you think has you?')
    await admin.waitForText('Only you will see your guess.')
    assert.deepEqual(await admin.page.$$eval('.cast-list li', (all) => all.map((one) => one.textContent!.trim())), ['Ben', 'Lucy', 'Tom'])
    assert.ok(!(await admin.text()).includes('buying for'), 'the match is not on this screen')
    await admin.press(name)
    await admin.sees(match)
  }
  const animation = () => admin.page.$eval('.guess', (button) => getComputedStyle(button).animationName)
  assert.equal(await guess(), 'Who do you think has you? Take a guess')
  assert.equal(await animation(), 'glow')
  await pick('Lucy')
  assert.equal(await guess(), 'Your guess Lucy Change')
  assert.equal(await animation(), 'none', 'it glows only until the first guess')
  assert.ok(await admin.page.evaluate(() => document.activeElement!.matches('.guess')), 'focus returns to the guess')
  await pick('Ben')
  assert.equal(await guess(), 'Your guess Ben Change')
  assert.deepEqual(asked(), ['GET /api/guess', 'POST /api/guess', 'GET /api/guess', 'POST /api/guess'])

  await admin.page.locator('.guess').click()
  await admin.page.waitForSelector('.cast-list [aria-pressed=true]')
  assert.equal(await admin.page.$eval('.cast-list [aria-pressed=true]', (one) => one.textContent!.trim()), 'Ben')
  await admin.press('Back')
  await admin.sees(match)

  await admin.press('Hide it')
  await admin.sees('Your match is ready')
  assert.equal(await admin.page.$('.guess'), null)
  await admin.page.reload()
  await admin.sees('Your match is ready')
  await admin.press('Show me')
  await admin.sees(match)
  assert.equal(await guess(), 'Your guess Ben Change')

  // Someone leaves while the list is open.
  const leaver = match === 'Lucy' ? 'Tom' : 'Lucy'
  await admin.page.locator('.guess').click()
  await admin.sees('Who do you think has you?')
  await db.query('delete from auth.users where email = $1', [`${leaver.toLowerCase()}@example.com`])
  await admin.press(leaver)
  await admin.waitForText('They’re not in the draw anymore.')
  assert.deepEqual(await admin.page.$$eval('.cast-list li', (all) => all.map((one) => one.textContent!.trim())), ['Ben', 'Lucy', 'Tom'].filter((name) => name !== leaver))
})

test('the match comes up after the card, “Hide it” brings the card down, and a last row of friends is centered', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy', 'Tom', 'Zoe', 'Rob')
  await drawNames(admin)
  await admin.press('My gift')
  await admin.sees('Your match is ready')
  /** What moves by itself in the frame after a tap, without the loops. */
  const moves = (selector: string, screen: string) => admin.page.evaluate(async (selector, screen) => {
    document.querySelector<HTMLElement>(selector)!.click()
    while (document.getElementById('app')!.dataset.screen !== screen) await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    return document.getAnimations()
      .filter((a) => a.effect!.getTiming().iterations === 1 && !(a.effect as KeyframeEffect).target!.closest('.btn'))
      .map((a) => (a.effect as KeyframeEffect).target!.className.split(' ')[0]).sort()
  }, selector, screen)
  assert.deepEqual(await moves('[data-do=open]', 'match'), ['lead', 'name', 'snow', 'stage'])
  await admin.page.waitForFunction(() => !document.getElementById('app')!.hasAttribute('data-from')) // or turning the phone brings it up again
  assert.deepEqual(await moves('.btn[data-do=home]', 'curtain'), ['curtain'])
  await admin.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  assert.deepEqual(await moves('[data-do=open]', 'match'), [])
  assert.deepEqual(await moves('.btn[data-do=home]', 'curtain'), [])

  await admin.press('Show me')
  await admin.page.locator('.guess').click()
  await admin.sees('Who do you think has you?')
  const [left, right] = await admin.page.$$eval('.cast-list li', (all) => [all[3]!.getBoundingClientRect().left, innerWidth - all[4]!.getBoundingClientRect().right])
  assert.ok(Math.abs(left! - right!) < 2, `the last two of five friends stand in the middle, not ${left} and ${right} from the sides`)
})

test('a new draw while guessing goes back to the curtain', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy')
  await drawNames(admin)
  await admin.press('My gift')
  await admin.press('Show me')
  await admin.page.locator('.guess').click()
  await admin.sees('Who do you think has you?')
  await db.query('update public.matches set opened_at = null')
  await admin.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await admin.sees('Your match is ready')
})

test('wrong passwords lead to a 15-minute wait', async () => {
  const friend = await visit('Eve')
  await friend.page.evaluate(() => {
    const realNow = Date.now
    Date.now = () => realNow() + ((window as any).skipped ?? 0)
  })
  for (let i = 0; i < 5; i++) {
    await friend.type('[name=password]', `guess ${i}`)
    await friend.press(i ? 'Try again' : 'Let me in')
    await friend.sees('Nope, not that one')
    assert.equal(await friend.page.$eval('meta[name=theme-color]', (meta) => meta.getAttribute('content')), '#ff8d7d', 'the browser bar is coral too')
    await friend.page.waitForFunction(() => document.querySelector<HTMLInputElement>('[name=password]')?.value === '')
  }
  await friend.type('[name=password]', PASSWORD)
  await friend.press('Try again')
  await friend.sees('Too many tries')
  assert.match(await friend.text(), /1[45]:\d\d/)
  await friend.page.evaluate(() => ((window as any).skipped = 15 * 60 * 1000))
  await friend.sees('What’s the secret word?')
})

test('an invite link fills in the password and leaves the address bar', async () => {
  const friend = await visit('Maya', `/#${encodeURIComponent(PASSWORD)}`)
  await friend.sees('What’s the secret word?')
  assert.equal(await friend.page.$eval('[name=password]', (input) => (input as HTMLInputElement).value), PASSWORD)
  assert.equal(new URL(friend.page.url()).hash, '')
  await friend.press('Let me in')
  await friend.sees('That’s the one!')
})

test('people with an account skip the password, and new ones are sent back to it', async () => {
  await addPeople('Ben')
  const ben = await visit('Ben')
  await ben.press('I already have an account')
  await ben.press('Continue with Google')
  await ben.sees('Names are still in the hat')

  const eve = await visit('Eve')
  await eve.press('I already have an account')
  await eve.press('Continue with Google')
  await eve.sees('What’s the secret word?')
  await eve.waitForText('You’re new here')
})

test('apps that block Google get told to open a real browser', async () => {
  const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 400.0'
  const friend = await visit('Maya', '/#secret', { userAgent })
  await friend.sees('Open in Safari or Chrome')
  assert.equal(new URL(friend.page.url()).hash, '#secret', 'the link still works when opened elsewhere')
})

test('settings change the name, log out and delete the account', async () => {
  await addPeople('Ben')
  const ben = await visit('Ben')
  await ben.press('I already have an account')
  await ben.press('Continue with Google')
  await ben.press('Settings')
  await ben.type('[name=name]', 'Benny')
  await ben.page.click('.pick')
  await ben.page.locator('[value=penguin]').click()
  await ben.press('Save')
  await ben.waitForText('Saved.')
  assert.deepEqual((await db.query('select name, animal from public.members')).rows, [{ name: 'Benny', animal: 'penguin' }])

  await ben.press('Log out')
  await ben.press('I already have an account')
  await ben.press('Continue with Google')
  await ben.press('Settings')
  await ben.press('Delete my account')
  await ben.press('Keep it')
  assert.equal((await db.query('select from auth.users')).rows.length, 1)
  await ben.press('Delete my account')
  await ben.page.locator('dialog .btn:not(.plain)').click()
  await ben.sees('What’s the secret word?')
  assert.equal((await db.query('select from auth.users')).rows.length, 0)
})

test('“Saved” comes up once, and stands still when only the language changes', async () => {
  const ben = await join('Ben')
  await ben.page.locator('[data-do=logout]').wait()
  await db.query(`update public.members set status = 'approved'`)
  await ben.page.reload()
  await ben.press('Settings')
  await ben.press('Save')
  const note = () => ben.page.waitForSelector('.note').then((note) => note!.evaluate((el) => getComputedStyle(el).animationName))
  assert.equal(await note(), 'arrive')
  await ben.press('Ελληνικά')
  await ben.waitForText('Αποθηκεύτηκε.')
  assert.equal(await note(), 'none')
  await ben.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await ben.press('Αποθήκευση')
  await ben.page.waitForSelector('.note.arrived')
  assert.equal(await note(), 'none')
})

test('a name with HTML in it is shown as text', async () => {
  const name = '<img src=x onerror=alert(1)>'
  const admin = await joinAdmin()
  await addPeople(name, 'Lucy')
  await admin.press('Admin')
  await admin.waitForText(name)
  await admin.press('More')
  await admin.sees('More')
  await admin.press('Draw')
  await admin.waitForText(name)
  assert.equal(await admin.page.$('#app img'), null)
})

test('the draw explains every problem and cannot start', async () => {
  const admin = await joinAdmin()
  const [ben, lucy, tom] = (await addPeople('Ben', 'Lucy', 'Tom')) as [string, string, string]
  const { id: ada } = (await db.query<{ id: string }>('select id from public.members where is_admin')).rows[0]!
  await admin.press('Admin')
  const problem = async (expected: string) => {
    await admin.press('Draw')
    await admin.waitForText(expected)
    assert.ok(await admin.page.$eval('[data-do=askDraw]', (button) => (button as HTMLButtonElement).disabled))
  }
  await addRule(ben, lucy, 'force')
  await addRule(lucy, ben, 'force')
  await problem('Ada and Tom would just get each other. Add 1 more or remove a “Buys for” rule.')
  await admin.page.click(`#in-${lucy}`)
  await admin.waitForText('but Lucy isn’t in. Add Lucy or remove that rule.')
  await addRule(ben, tom, 'force')
  await problem('Ben buys for two people.')
  await db.exec('delete from public.pair_rules')
  await addRule(ben, tom, 'force')
  await addRule(lucy, tom, 'force')
  await problem('Two people buy for Tom.')
  await db.exec('delete from public.pair_rules')
  await addRule(ben, ada, 'block')
  await addRule(ben, tom, 'block')
  await problem('The blocked pairs leave no way to match everyone.')
})

test('the knob of an admin switch slides after a tap, and stands still when the page is opened', async () => {
  const admin = await joinAdmin()
  await admin.press('Admin')
  await admin.press('Draw')
  await admin.page.waitForSelector('[role=switch]')
  const knob = (id: string) => admin.page.$eval(id, (el) => getComputedStyle(el.querySelector('.knob')!, '::after').animationName)
  const id = await admin.page.$eval('[role=switch]', (el) => `#${el.id}`)
  const turn = async (to: boolean) => {
    await admin.page.locator(id).click()
    await admin.page.waitForSelector(`${id}[aria-checked=${to}]`)
  }
  assert.equal(await knob(id), 'none')
  await turn(false)
  assert.equal(await knob(id), 'knob')
  await turn(true)
  assert.equal(await knob(id), 'knob')
  await admin.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await turn(false)
  assert.equal(await knob(id), 'none')
})

test('the admin sets pairs, removes someone, changes the password and reveals the matches', async () => {
  const admin = await joinAdmin()
  const [ben, lucy] = (await addPeople('Ben', 'Lucy', 'Tom', 'Zoe')) as [string, string]
  await admin.press('Admin')
  await admin.press('More')
  await admin.sees('More')
  await admin.page.select('[name=a]', ben)
  await admin.page.select('[name=b]', ben)
  await admin.press('Add rule')
  await admin.waitForText('Pick two different people.')
  const labels = () => admin.page.$$eval('.two .field > span', (spans) => spans.filter((span) => span.offsetParent).map((span) => span.textContent))
  assert.deepEqual(await labels(), ['Person', 'And'])
  await admin.page.select('[name=b]', lucy)
  await admin.page.click('[value=force]')
  assert.deepEqual(await labels(), ['From', 'For'])
  await admin.press('Add rule')
  await admin.waitForText('Ben buys for Lucy')
  await admin.page.select('[name=a]', lucy)
  await admin.page.select('[name=b]', ben)
  await admin.page.click('[value=force]')
  await admin.press('Add rule')
  await admin.waitForText('Lucy buys for Ben')
  await admin.press('My gift')
  await drawNames(admin)
  assert.equal(await matchOf('Ben'), 'Lucy')
  assert.equal(await matchOf('Lucy'), 'Ben')

  await admin.press('More')
  await admin.sees('More')
  await admin.press('Show all matches')
  assert.ok(!admin.requests.includes('GET /api/admin/reveal'), 'it asks first')
  await admin.press('Show matches')
  await admin.sees('Every match')
  await admin.waitForText('Ben buys for Lucy')
  await admin.press('Hide matches')
  await admin.sees('More')

  await admin.press('People')
  await admin.press('Remove Zoe')
  await admin.press('Remove')
  await admin.waitForText('Zoe was removed.')

  await admin.press('Change')
  await admin.type('dialog [name=password]', 'new secret')
  await admin.press('Save')
  await admin.waitForText('/#new%20secret')
  assert.equal((await db.query<any>(`select public.check_password('new secret', '203.0.113.7', null) as refusal`)).rows[0].refusal, null)
})

test('the admin is told when a draw needs a redo, and can redraw', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy', 'Tom')
  await drawNames(admin)
  await db.exec('update public.draws set needs_redraw = true')
  await admin.press('Draw')
  await admin.waitForText('Draw again.')
  const first = (await db.query<any>('select public.current_draw() as id')).rows[0].id
  await admin.press('Draw again')
  await admin.press('Draw 4 names')
  await admin.press('Keep this draw')
  await admin.press('Draw 4 names')
  await admin.page.locator('dialog .btn:not(.plain)').click()
  await admin.waitForText('New draw done.')
  assert.doesNotMatch(await admin.text(), /Someone left/)
  assert.notEqual((await db.query<any>('select public.current_draw() as id')).rows[0].id, first)
})

test('a problem replaces the note from the last action', async () => {
  const admin = await joinAdmin()
  const [ben, lucy] = await addPeople('Ben', 'Lucy')
  await admin.press('Admin')
  await admin.press('More')
  for (const result of ['Rule added.', 'already have a rule']) {
    await admin.page.locator('[name=a]').wait()
    await admin.page.select('[name=a]', ben!)
    await admin.page.select('[name=b]', lucy!)
    await admin.press('Add rule')
    await admin.waitForText(result)
  }
  assert.doesNotMatch(await admin.text(), /Rule added/)
})

test('a language the site does not have is never used or kept', async () => {
  const friend = await visit('Maya', '/', { language: 'el-GR' })
  const languages = () => friend.page.evaluate(() => [document.documentElement.lang, localStorage.language])
  await friend.page.evaluate(() => (window as any).setLanguage(undefined))
  assert.deepEqual(await languages(), ['el', null])
  await friend.page.evaluate(() => (localStorage.language = 'undefined'))
  await friend.page.reload()
  assert.equal((await languages())[0], 'el')
})

test('the admin sees someone new after coming back to the page', async () => {
  const admin = await joinAdmin()
  await admin.press('Admin')
  await admin.sees('People')
  await addPeople('Ben')
  await admin.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await admin.waitForText('Ben')
})

test('the security policy is sent with the page', async () => {
  const friend = await visit('Maya')
  const { headers } = await friend.page.evaluate(async () => ({ headers: (await fetch('/')).headers.get('content-security-policy') }))
  assert.match(headers!, /^default-src 'none'; script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client https:\/\/challenges\.cloudflare\.com;/)
})

test('the admin sees which emails were not sent and sends them again', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy')
  resend.isDown = true
  await drawNames(admin)
  await admin.waitForText('3 emails weren’t sent.')
  await admin.press('Send again')
  await admin.waitForText('3 emails weren’t sent.')
  resend.isDown = false
  await admin.press('Send again')
  await admin.waitForText('Emails sent.')
  assert.doesNotMatch(await admin.text(), /not sent|Send again/)
  assert.equal(resend.sent.length, 3)
})

test('the pictures and fonts in the emails are on the site', async () => {
  for (const type of ['match-ready', 'needs-redraw'] as const) {
    for (const animal of [...animals, null]) {
      const { html } = message({ draw_id: 1, member_id: '', type, version: 1, email: '', name: '', animal, language: 'en', told_before: true }, new URL(site))
      for (const [file] of html.matchAll(/http[^")]*\/email\/[^")]+/g)) {
        const [{ headers }] = (await once(get(file, { agent: false }), 'response')) as [IncomingMessage]
        assert.match(headers['content-type']!, /^(image\/gif|font\/woff2)$/, file)
        assert.equal(headers['access-control-allow-origin'], '*')
      }
    }
  }
})

test('without a connection the site says so and recovers', async () => {
  const friend = await visit('Maya')
  await friend.sees('What’s the secret word?')
  await friend.type('[name=password]', PASSWORD)
  friend.offline = true
  await friend.press('Let me in')
  await friend.waitForText('No connection')
  friend.offline = false
  await friend.press('Let me in')
  await friend.sees('That’s the one!')
})

test('two quick taps send one request', async () => {
  const friend = await visit('Maya')
  await friend.type('[name=password]', PASSWORD)
  await friend.page.$eval('.btn', (button) => {
    ;(button as HTMLElement).click()
    ;(button as HTMLElement).click()
  })
  await friend.sees('That’s the one!')
  assert.equal(friend.requests.filter((request) => request === 'POST /api/password').length, 1)
})

test('a waiting page asks the server nothing while hidden, and catches up when it is back', async () => {
  const maya = await join('Maya')
  await maya.sees('Knock, knock')
  const setHidden = (hidden: boolean) =>
    maya.page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await setHidden(true)
  await db.exec(`update public.members set status = 'approved'`)
  const before = maya.requests.length
  await new Promise((done) => setTimeout(done, 16_000))
  assert.equal(maya.requests.length, before)
  await setHidden(false)
  await maya.sees('Names are still in the hat', 5000)
})

const languageOf = async (name: string) =>
  (await db.query<{ language: string }>('select language from public.members where name = $1', [name])).rows[0]!.language
const valueOf = (visitor: Visitor, selector: string) =>
  visitor.page.$eval(selector, (input) => (input as HTMLInputElement).value)

test('the site starts in the phone’s language, on the privacy page too', async () => {
  for (const [phone, lang, heading, privacy] of [
    ['el-GR', 'el', 'Ποιο είναι το σύνθημα;', 'Απόρρητο'],
    ['en-GB', 'en', 'What’s the secret word?', 'Privacy'],
    ['de-DE', 'en', 'What’s the secret word?', 'Privacy'],
  ] as const) {
    const friend = await visit('Maya', '/', { language: phone })
    await friend.sees(heading)
    assert.equal(await friend.page.$eval('html', (html) => html.lang), lang)
    const fonts = friend.requests.filter((request) => /moderustic/.test(request)).length
    assert.equal(fonts, lang === 'el' ? 1 : 0, 'people reading English download no Greek font')
    await friend.page.goto(`${new URL(friend.page.url()).origin}/privacy`)
    const shown = () => friend.page.$$eval('h1', (all) => all.filter((h1) => h1.offsetParent).map((h1) => h1.innerText).join())
    assert.equal(await shown(), privacy)
    assert.equal(await friend.page.title(), `${privacy} | Secret Santa`)
  }
})

test('switching the language before login loses nothing and checks nothing again', async () => {
  const friend = await visit('Maya', '/', { language: 'en-GB' })
  await friend.type('[name=password]', PASSWORD)
  await friend.press('Ελληνικά')
  await friend.sees('Ποιο είναι το σύνθημα;')
  assert.equal(await valueOf(friend, '[name=password]'), PASSWORD)
  assert.equal(await friend.page.evaluate(() => document.activeElement?.textContent), 'Ελληνικά')
  await friend.press('English')
  await friend.sees('What’s the secret word?')
  assert.equal(await valueOf(friend, '[name=password]'), PASSWORD)

  await friend.press('Let me in')
  await friend.press('Continue with Google')
  await friend.sees('Who are you?')
  assert.equal(await languageOf('Maya'), 'en')

  const giannis = await visit('Giannis', '/', { language: 'en-GB' })
  await giannis.type('[name=password]', PASSWORD)
  await giannis.press('Let me in')
  await giannis.sees('That’s the one!')
  await giannis.press('Ελληνικά')
  await giannis.sees('Αυτό είναι!')
  await giannis.press('Συνέχεια με Google')
  await giannis.sees('Πώς σε λένε;')
  assert.equal(await languageOf('Giannis'), 'el')
  assert.equal(giannis.requests.filter((request) => request === 'POST /api/password').length, 1)
  await giannis.page.reload()
  await giannis.sees('Πώς σε λένε;')
})

test('a sheet rises, goes back down without holding up the page, and reaches both edges of a wide phone', async () => {
  const ben = await visit('Ben', '/', { width: 430, height: 932 })
  await ben.type('[name=password]', PASSWORD)
  await ben.press('Let me in')
  await ben.press('Continue with Google')
  await ben.sees('Who are you?')
  /** Where the sheet's snow is, in the frame after a tap and once it stands still. */
  const opening = () => ben.page.evaluate(async () => {
    document.querySelector<HTMLElement>('.pick')!.click()
    await new Promise(requestAnimationFrame)
    const box = () => document.querySelector('dialog[open] .snow')!.getBoundingClientRect()
    const first = box().top
    await Promise.all(document.getAnimations().filter((a) => a.effect!.getTiming().iterations === 1).map((a) => a.finished))
    return { rises: first - box().top > 100, left: box().left, right: innerWidth - box().right }
  })
  const closing = () => ben.page.evaluate(() => {
    const sheet = document.querySelector<HTMLDialogElement>('dialog[open]')!
    sheet.querySelector<HTMLElement>('.round')!.click()
    return { open: sheet.open, shown: getComputedStyle(sheet).display !== 'none', touchable: getComputedStyle(sheet).pointerEvents !== 'none', behind: !!document.elementFromPoint(215, 300)!.closest('#app .screen') }
  })
  assert.deepEqual(await opening(), { rises: true, left: 0, right: 0 })
  assert.deepEqual(await closing(), { open: false, shown: true, touchable: false, behind: true })
  await ben.page.waitForFunction(() => getComputedStyle(document.querySelector('dialog.picker')!).display === 'none')
  await ben.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  assert.deepEqual(await opening(), { rises: false, left: 0, right: 0 })
  assert.equal((await closing()).shown, false)
})

const bigAnimal = (visitor: Visitor) => visitor.page.$eval('.pick .sprite', (sprite) => sprite.classList[1])
const pickerOpen = (visitor: Visitor) => visitor.page.$eval('#picker', (picker) => (picker as HTMLDialogElement).open)
const focused = (visitor: Visitor) => visitor.page.evaluate(() => (document.activeElement as HTMLInputElement).value)

test('the animal picker opens, picks and saves with a finger or a keyboard', async () => {
  const maya = await visit('Maya')
  await maya.type('[name=password]', PASSWORD)
  await maya.press('Let me in')
  await maya.press('Continue with Google')
  await maya.sees('Who are you?')
  assert.equal(await bigAnimal(maya), 'gift', 'nobody is given an animal they did not pick')
  await maya.press('That’s me')
  await maya.page.waitForSelector('#picker[open]')
  await maya.page.locator('[value=fox]').click()
  assert.equal(await pickerOpen(maya), false)
  assert.equal(await bigAnimal(maya), 'fox')
  await maya.press('That’s me')
  await maya.sees('Knock, knock')
  assert.deepEqual((await db.query('select animal from public.members')).rows, [{ animal: 'fox' }])

  await addPeople('Ben')
  const ben = await visit('Ben')
  await ben.press('I already have an account')
  await ben.press('Continue with Google')
  await ben.press('Settings')
  assert.equal(await bigAnimal(ben), 'cat')
  await ben.page.click('.pick')
  await ben.page.locator('[value=owl]').click()
  assert.equal(await pickerOpen(ben), false)
  assert.equal(await bigAnimal(ben), 'owl')

  await ben.page.focus('.pick')
  await ben.page.keyboard.press('Enter')
  await ben.page.waitForSelector('#picker[open]')
  assert.equal(await focused(ben), 'owl')
  await ben.page.keyboard.press('ArrowRight')
  assert.equal(await pickerOpen(ben), true, 'the arrows move between animals without closing')
  await ben.page.keyboard.press('Enter')
  assert.equal(await pickerOpen(ben), false)
  assert.equal(await ben.page.evaluate(() => document.activeElement!.className), 'pick')
  assert.equal(await bigAnimal(ben), 'bunny')
  await ben.sees('Settings')

  await ben.press('Save')
  await ben.waitForText('Saved.')
  assert.deepEqual((await db.query(`select animal from public.members where name = 'Ben'`)).rows, [{ animal: 'bunny' }])
  await ben.press('Back')
  await ben.page.waitForSelector('.round .face.bunny-tint .sprite.bunny')
})

test('a language chosen in settings applies at once and follows the account to another phone', async () => {
  await addPeople('Ben')
  const ben = await visit('Ben', '/', { language: 'en-GB' })
  await ben.press('I already have an account')
  await ben.press('Continue with Google')
  await ben.press('Settings')
  await ben.type('[name=name]', 'Βαγγέλης')
  await ben.page.click('.pick')
  await ben.page.locator('[value=bear]').click()
  await ben.press('Ελληνικά')
  await ben.sees('Ρυθμίσεις')
  assert.equal(await valueOf(ben, '[name=name]'), 'Βαγγέλης')
  assert.equal(await bigAnimal(ben), 'bear')
  assert.equal(await languageOf('Ben'), 'el', 'the language is saved, and the unsaved name is not')

  const otherPhone = await visit('Ben', '/', { language: 'en-GB' })
  await otherPhone.press('I already have an account')
  await otherPhone.press('Continue with Google')
  await otherPhone.sees('Τα χαρτάκια είναι ακόμα στο καπέλο')

  ben.offline = true
  await ben.press('English')
  await ben.waitForText('Δεν υπάρχει σύνδεση.')
  await ben.sees('Ρυθμίσεις')
  ben.offline = false
  await ben.press('English')
  await ben.sees('Settings')
  assert.equal(await languageOf('Ben'), 'en')
})

test('an empty field is explained in the language of the page', async () => {
  const friend = await visit('Maya', '/', { language: 'el' })
  await friend.press('Είσοδος')
  const message = () => friend.page.$eval('[name=password]', (input) => (input as HTMLInputElement).validationMessage)
  assert.equal(await message(), 'Γράψε τον κωδικό της παρέας')
  await friend.type('[name=password]', PASSWORD)
  assert.equal(await message(), '')
  await friend.press('Είσοδος')
  await friend.sees('Αυτό είναι!')
})

test('a button sinks under a finger or mouse, and stands still with reduced motion', async () => {
  const maya = await visit('Maya', '/', { touch: false })
  await maya.sees('What’s the secret word?')
  const held = async (button: string, reduce: boolean) => {
    await maya.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }])
    await maya.page.hover(button)
    await maya.page.mouse.down()
    await new Promise((done) => setTimeout(done, 200))
    const { transform } = await maya.page.$eval(button, (el) => ({ transform: getComputedStyle(el).transform }))
    // Let go beside it, so nothing is sent.
    await maya.page.mouse.move(1, 1)
    await maya.page.mouse.up()
    await new Promise((done) => setTimeout(done, 500)) // it springs back
    return transform
  }
  assert.equal(await held('.languages [data-id=el]', false), 'matrix(0.95, 0, 0, 0.95, 0, 0)')
  assert.equal(await held('.btn', false), 'matrix(0.97, 0, 0, 0.97, 0, 0)', 'a wide one sinks less under a mouse')
  assert.equal(await held('.btn', true), 'none')
})

test('with a mouse or keyboard the curtain opens without swiping', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy')
  await drawNames(admin)
  await admin.press('My gift')
  await admin.waitForText('Swipe up')

  const ben = await visit('Ben', '/', { width: 1366, height: 768, touch: false })
  await ben.press('I already have an account')
  await ben.press('Continue with Google')
  await ben.sees('Your match is ready')
  assert.match(await ben.text(), /Or drag the curtain up/)
  assert.doesNotMatch(await ben.text(), /Swipe/)
  const { mouse, keyboard } = ben.page
  const drag = async (button: 'left' | 'right') => {
    await mouse.move(300, 300)
    await mouse.down({ button })
    await mouse.move(300, 20, { steps: 5 })
    await mouse.up({ button })
  }
  await drag('right')
  await ben.sees('Your match is ready')
  await drag('left')
  await ben.sees(await matchOf('Ben'))
  await keyboard.press('Tab')
  await keyboard.press('Tab')
  await keyboard.press('Enter')
  await ben.sees('Your match is ready')
  await keyboard.press('Tab')
  await keyboard.press('Enter')
  await ben.sees(await matchOf('Ben'))
})

/** An update the way its card shows it. */
const shown = (entry: News, language: 'en' | 'el') =>
  [new Intl.DateTimeFormat(language === 'el' ? 'el' : 'en-GB', { day: 'numeric', month: 'long' }).format(new Date(`${entry.date ?? today()}T12:00`)), entry[language].title]
const newsOpen = (visitor: Visitor) => visitor.page.$eval('#news', (news) => (news as HTMLDialogElement).open)
/** Each update's date and title, top to bottom. */
const updatesListed = (visitor: Visitor) =>
  visitor.page.$$eval('.updates > li', (cards) => cards.map((card) => ['time', 'h2'].map((part) => card.querySelector(part)!.textContent!.trim())))
const focusedText = (visitor: Visitor) => visitor.page.evaluate(() => document.activeElement?.textContent?.trim())

async function returns(name: string, options = {}) {
  const friend = await visit(name, '/', { newsSeen: false, ...options })
  await friend.page.locator('[data-do=google]').click()
  await friend.page.locator('#google.ready button').click()
  return friend
}

test('what’s new shows once on the waiting screen, and stays closed after the X and a reload', async () => {
  await addPeople('Ben')
  const ben = await returns('Ben')
  await ben.sees('Names are still in the hat')
  await ben.page.waitForSelector('#news[open]')
  // A phone that closed the update before this one sees the new one once.
  await ben.page.evaluate((id) => { localStorage.newsSeen = id }, news[1]!.id)
  await ben.page.reload()
  await ben.sees('Names are still in the hat')
  await ben.page.waitForSelector('#news[open]')
  assert.match(await ben.page.$eval('#news', (news) => news.textContent!), /Who has you\?.*Open your match and guess/s)
  assert.equal(await focusedText(ben), 'Got it')
  await ben.press('Close')
  assert.equal(await newsOpen(ben), false)
  assert.equal(await focusedText(ben), 'Names are still in the hat', 'focus goes back to the screen')

  await ben.page.reload()
  await ben.sees('Names are still in the hat')
  await new Promise((done) => setTimeout(done, 500))
  assert.equal(await newsOpen(ben), false)
})

test('what’s new is in Greek too, and its page opens the animal picker', async () => {
  await addPeople('Lucy')
  await db.query(`update public.members set language = 'el'`)
  const lucy = await returns('Lucy', { language: 'el' })
  await lucy.page.waitForSelector('#news[open]')
  assert.match(await lucy.page.$eval('#news', (news) => news.textContent!), /Ώρα να μαντέψεις/)
  await lucy.press('Εντάξει')
  await lucy.press('Ρυθμίσεις')
  await lucy.press('Τι νέο υπάρχει')
  await lucy.sees('Νέα')
  assert.deepEqual(await updatesListed(lucy), news.map((entry) => shown(entry, 'el')))
  await lucy.press('Διάλεξε νέο ζωάκι')
  await lucy.sees('Ρυθμίσεις')
  await lucy.page.waitForSelector('#picker[open]')
  assert.equal(await newsOpen(lucy), false)
  await lucy.page.keyboard.press('Escape')
  await lucy.press('Πίσω')
  await lucy.sees('Τα χαρτάκια είναι ακόμα στο καπέλο')
  await new Promise((done) => setTimeout(done, 500))
  assert.equal(await newsOpen(lucy), false)
})

test('Settings lists every update newest first, each with its action, and Back returns to Settings', async () => {
  await addPeople('Ben')
  const ben = await returns('Ben')
  await ben.sees('Names are still in the hat')
  await ben.page.waitForSelector('#news[open]')
  await ben.press('Close')
  await ben.press('Settings')
  await ben.type('[name=name]', 'Benny')
  await ben.page.$eval('[name=animal][value=owl]', (owl) => {
    ;(owl as HTMLInputElement).checked = true
    owl.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await ben.press('What’s new')
  await ben.sees('Updates')
  const days = await ben.page.$$eval('.updates time', (times) => times.map((time) => time.getAttribute('datetime')))
  assert.deepEqual(days, news.map((entry) => entry.date ?? today()), 'every update, newest first')
  assert.deepEqual(await updatesListed(ben), news.map((entry) => shown(entry, 'en')))
  assert.equal(await ben.page.$('.updates .sticker'), null, 'an update already seen is not new')
  await new Promise((done) => setTimeout(done, 500))
  assert.equal(await newsOpen(ben), false)

  await ben.press('Back')
  await ben.sees('Settings')
  assert.equal(await valueOf(ben, '[name=name]'), 'Benny', 'an unsaved name survives the visit')
  assert.equal(await ben.page.$eval('[name=animal]:checked', (input) => (input as HTMLInputElement).value), 'owl', 'and so does an unsaved animal')
  assert.equal(await ben.page.evaluate(() => (document.activeElement as HTMLElement).dataset.do), 'whatsNew', 'focus returns to the link')
  await ben.press('What’s new')
  await ben.sees('Updates')
  await ben.press('Pick a new animal')
  await ben.sees('Settings')
  await ben.page.waitForSelector('#picker[open]')
  assert.equal(await newsOpen(ben), false)
})

test('an update not yet seen is marked new on the page, which counts as seeing it', async () => {
  await addPeople('Ben')
  const ben = await returns('Ben', { newsSeen: true })
  await ben.sees('Names are still in the hat')
  await ben.press('Settings')
  await ben.page.evaluate(() => localStorage.removeItem('newsSeen'))
  await ben.press('What’s new')
  await ben.sees('Updates')
  assert.equal(await ben.page.$eval('.updates > li:first-child .sticker', (sticker) => sticker.textContent), 'NEW')
  await new Promise((done) => setTimeout(done, 500))
  assert.equal(await newsOpen(ben), false, 'the card never opens over the page')
  await ben.press('Back')
  await ben.sees('Settings')
  await ben.press('Back')
  await ben.sees('Names are still in the hat')
  await new Promise((done) => setTimeout(done, 500))
  assert.equal(await newsOpen(ben), false)
  assert.equal(await ben.page.evaluate(() => localStorage.newsSeen), news[0]!.id)
})

test('what’s new never covers the curtain, and waits a moment after the match', async () => {
  const admin = await joinAdmin()
  await addPeople('Ben', 'Lucy')
  await drawNames(admin)
  const ben = await returns('Ben')
  await ben.sees('Your match is ready')
  await new Promise((done) => setTimeout(done, 2500))
  assert.equal(await newsOpen(ben), false)
  await ben.press('Show me')
  await ben.sees(await matchOf('Ben'))
  assert.equal(await newsOpen(ben), false)
  await ben.page.waitForSelector('#news[open]')
})

test('someone new never gets the news, because they just picked from every animal', async () => {
  const maya = await visit('Maya', '/', { newsSeen: false })
  await maya.type('[name=password]', PASSWORD)
  await maya.press('Let me in')
  await maya.press('Continue with Google')
  await maya.sees('Who are you?')
  await maya.page.click('.pick')
  await maya.page.locator('[value=fox]').click()
  await maya.press('That’s me')
  await maya.sees('Knock, knock')
  await new Promise((done) => setTimeout(done, 500))
  assert.equal(await newsOpen(maya), false)
})

const pageAt = async (path: string) => {
  const [response] = (await once(get(site + path, { agent: false }), 'response')) as [IncomingMessage]
  return text(response)
}
const preview = (page: string, tag: string) => page.match(new RegExp(`property="og:${tag}" content="([^"]*)"`))?.[1]

test('each share link has its own preview, and any other address gets the site’s', async () => {
  for (const entry of news) {
    for (const language of ['en', 'el'] as const) {
      const page = await pageAt(sharePath(entry, language))
      assert.equal(preview(page, 'title'), entry[language].title)
      assert.equal(preview(page, 'description'), entry[language].text)
      assert.equal(preview(page, 'image'), `https://santa.mphkamelathos.gr/updates/${entry.id}-${language}.png`)
      assert.match(await pageAt(`/updates/${entry.id}-${language}.png`), /^\uFFFDPNG/)
    }
  }
  for (const path of ['/updates/1999-01-01', '/el/updates/nope', '/']) {
    const page = await pageAt(path)
    assert.equal(preview(page, 'title'), 'Secret Santa', path)
    assert.equal(preview(page, 'image'), 'https://santa.mphkamelathos.gr/preview.png', path)
  }
  const lost = await visit('Eve', '/updates/1999-01-01')
  await lost.sees('What’s the secret word?')
})

test('a share link shows someone logged out only that update, and the way in', async () => {
  await addPeople('Ben')
  const eve = await visit('Eve', sharePath(news[0]!, 'el'))
  await eve.sees('Secret Santa')
  assert.deepEqual(await updatesListed(eve), [shown(news[0]!, 'el')], 'a Greek link opens in Greek on an English phone')
  assert.equal(await eve.page.$('.updates button'), null, 'nothing on the card needs an account')
  assert.deepEqual(eve.requests.filter((request) => request.includes('/api/')), ['GET /api/me'], 'nothing about members is asked for')
  await eve.press('Είσοδος ή εγγραφή')
  await eve.sees('Ποιο είναι το σύνθημα;')
  assert.equal(new URL(eve.page.url()).pathname, '/')
})

test('a share link opened from an invite keeps the password for the way in', async () => {
  const maya = await visit('Maya', `${sharePath(news[0]!, 'en')}#${encodeURIComponent(PASSWORD)}`)
  await maya.sees('Secret Santa')
  await maya.press('Join or log in')
  await maya.sees('What’s the secret word?')
  assert.equal(await valueOf(maya, '[name=password]'), PASSWORD)
})

test('a friend who opens a share link lands on Updates at that card, and Back goes home', async () => {
  await addPeople('Ben')
  const ben = await returns('Ben', { newsSeen: true })
  await ben.sees('Names are still in the hat')
  await ben.page.goto(site + sharePath(news[0]!, 'en'))
  await ben.sees('Updates')
  assert.equal(await ben.page.evaluate(() => document.activeElement!.id), `update-${news[0]!.id}`)
  assert.equal(new URL(ben.page.url()).pathname, '/', 'a reload goes home')
  await ben.press('Back')
  await ben.sees('Names are still in the hat')
})

test('Share uses the phone’s share sheet, and copies the link where there is none', async () => {
  await addPeople('Ben')
  const ben = await returns('Ben')
  await ben.sees('Names are still in the hat')
  await ben.page.waitForSelector('#news[open]')
  await ben.page.evaluate(() => {
    ;(window as any).shared = []
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => (window as any).shared.push(data) })
  })
  await ben.press('Share')
  assert.deepEqual(await ben.page.evaluate(() => (window as any).shared), [{ title: 'Who has you?', url: `${site}/updates/${news[0]!.id}` }])

  await ben.press('Close')
  await ben.page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => ((window as any).copied = text) } })
  })
  await ben.press('Settings')
  await ben.press('Ελληνικά')
  await ben.press('Τι νέο υπάρχει')
  await ben.press('Κοινοποίηση')
  await ben.waitForText('Ο σύνδεσμος αντιγράφηκε')
  assert.equal(await ben.page.evaluate(() => (window as any).copied), `${site}/el/updates/${news[0]!.id}`)

  // Where copying is not allowed, the link itself shows on the button, and nothing looks broken.
  await ben.page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new DOMException('denied', 'NotAllowedError') } } })
  })
  await ben.page.click('[data-do=backFromUpdates]')
  await ben.press('Τι νέο υπάρχει')
  await ben.press('Κοινοποίηση')
  await ben.waitForText(`${site}/el/updates/${news[0]!.id}`)
  assert.equal(await ben.page.$('.problem'), null)
})

let misfits: string[] = []
const SIZES = [[360, 600], [390, 844], [844, 390], [820, 1180], [1366, 768], [1920, 1080]] as const

/** Looks for anything too wide, cut off, covered or out of reach on the current screen, at every size. */
async function fits(visitor: Visitor, screen: string) {
  const { page } = visitor
  const { hasTouch, isMobile } = page.viewport()!
  for (const [width, height] of SIZES) {
    await page.setViewport({ width, height, hasTouch, isMobile })
    // A card that is still rising cannot be tapped yet, and one rises again when a wide window becomes a phone.
    await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getTiming().iterations === 1).map((a) => a.finished)))
    const wrong = await page.evaluate(() => {
      const found: string[] = []
      const root = document.querySelector('dialog[open]') ?? document.querySelector('.curtain') ?? document.getElementById('app')!
      const shown = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)].filter((el) => el.offsetParent)
      const name = (el: Element) => `${el.tagName} "${(el.textContent?.trim() || el.getAttribute('name') || el.className).slice(0, 30)}"`
      if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways')
      for (const el of shown('h1, h2, p, a, button, input, select, label, li, .animals :is(.sprite, span), .meter')) {
        const { left, right } = el.getBoundingClientRect()
        if (left < 0 || right > innerWidth + 0.5) found.push(`${name(el)} is outside the screen`)
        if (!el.matches('input, select, .round, .pick, .animals *') && el.scrollWidth > el.clientWidth + 1) found.push(`${name(el)} is cut off`)
      }
      for (const el of shown('a, button, input:not([type=radio]), select, label')) {
        el.scrollIntoView({ block: 'center' })
        const { left, top, width, height } = el.getBoundingClientRect()
        const there = document.elementFromPoint(left + width / 2, top + height / 2)
        if (!there || !(el.contains(there) || there.contains(el) && there.closest('label'))) found.push(`${name(el)} cannot be reached`)
      }
      const animals = shown('.stage .sprite, .animals .sprite').map((el) => el.getBoundingClientRect())
      for (const el of shown('h1, .sky p, .snow p, .btn, .link, .field, .tabs button')) {
        const text = document.createRange()
        text.selectNodeContents(el)
        for (const box of [...(el.matches('.btn, .field') ? [el.getBoundingClientRect()] : text.getClientRects())]) {
          for (const animal of animals) {
            const edge = animal.width * 0.15 // The pictures have empty edges.
            if (box.right > animal.left + edge && box.left < animal.right - edge && box.bottom > animal.top + edge && box.top < animal.bottom - edge / 4) {
              found.push(`${name(el)} is under an animal`)
            }
          }
        }
      }
      return [...new Set(found)]
    })
    misfits.push(...wrong.map((problem) => `${screen} at ${width}x${height}: ${problem}`))
  }
}

for (const language of ['en', 'el'] as const) {
  test(`every screen fits every size, with long names, in ${language}`, async () => {
    misfits = []
    const [LONG, LONGER] = ['Κωνσταντίνος-Αλέξανδρος Παπαδόπουλος', 'Παναγιώτα Χατζηγεωργίου']
    const button = '.snow .btn'
    const reaches = (visitor: Visitor, screen: string) =>
      visitor.page.waitForFunction((screen) => document.getElementById('app')!.dataset.screen === screen, { timeout: 15_000 }, screen)
    const press = async (visitor: Visitor, selector: string, screen: string) => {
      await visitor.page.locator(selector).click()
      await reaches(visitor, screen)
      await visitor.page.waitForFunction(() => !document.querySelector('[aria-busy]'))
      await fits(visitor, screen)
    }
    const signIn = async (visitor: Visitor) => {
      await visitor.type('[name=password]', PASSWORD)
      await press(visitor, button, 'google')
      await press(visitor, '#google.ready button', 'profile')
    }
    const dialog = async (visitor: Visitor, selector: string) => {
      await visitor.page.locator(selector).click()
      await visitor.page.waitForSelector('dialog[open]')
      await fits(visitor, `the dialog of ${selector}`)
      await visitor.page.keyboard.press('Escape')
    }

    const friend = await visit('Maya', '/', { language })
    await reaches(friend, 'password')
    await fits(friend, 'password')
    await friend.type('[name=password]', 'a wrong one')
    await press(friend, button, 'wrong')
    await signIn(friend)
    await friend.type('[name=name]', LONGER)
    await dialog(friend, '.pick')
    await friend.page.click('.pick')
    await friend.page.locator('[value=bunny]').click()
    await press(friend, button, 'approval')

    const admin = await visit('Ada', '/', { language, touch: false })
    await signIn(admin)
    await admin.page.click('.pick')
    await admin.page.locator('[value=reindeer]').click()
    await press(admin, button, 'waiting')
    await press(admin, '[data-do=admin]', 'admin-people')
    await press(admin, '[data-do=approve]', 'admin-people')
    const [long, , ben, lucy] = await addPeople(LONG, 'Ελευθερία', 'Ben', 'Lucy')
    await addRule(long!, ben!, 'block')
    await db.query("update public.settings set gift_day = (now() at time zone 'Europe/Athens')::date + 14")
    await addRule(lucy!, long!, 'force')
    await press(admin, '[data-id=people]', 'admin-people')
    await dialog(admin, `[data-do=askRemove][data-id="${long}"]`)
    await dialog(admin, '[data-do=askPassword]')
    await press(admin, '[data-id=more]', 'admin-more')
    await press(admin, '[data-id=draw]', 'admin-draw')
    await dialog(admin, '[data-do=askDraw]')
    await admin.page.click('[data-do=askDraw]')
    await press(admin, 'dialog .btn', 'admin-draw')
    await press(admin, '[data-id=activity]', 'admin-activity')
    await press(admin, '[data-id=more]', 'admin-more')
    await admin.page.click('[data-do=askReveal]')
    await admin.page.locator('dialog .btn').click()
    await admin.page.waitForSelector('.match')
    await fits(admin, 'every match')

    const friendId = (await db.query<{ id: string }>('select id from public.members where name = $1', [LONGER])).rows[0]!.id
    await db.query('update public.members set name = $1 where id = (select receiver from public.matches where giver = $2)', [LONG, friendId])
    await friend.page.reload()
    await reaches(friend, 'curtain')
    await fits(friend, 'curtain')
    await press(friend, '[data-do=open]', 'match')
    await press(friend, '.guess', 'guess')
    await friend.page.click('.cast-list li:nth-child(3) button')
    await reaches(friend, 'match')
    await fits(friend, 'match with a guess')
    await press(friend, '[data-do=settings]', 'settings')
    await dialog(friend, '[data-do=askDelete]')
    await press(friend, '[data-do=whatsNew]', 'updates')

    const stranger = await visit('Eve', sharePath(news[0]!, language), { language })
    await reaches(stranger, 'shared')
    await fits(stranger, 'shared')

    const reader = await visit('Maya', '/privacy', { language })
    await fits(reader, 'privacy')
    assert.deepEqual(misfits, [])
  })
}
