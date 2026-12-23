import assert from 'node:assert/strict'
import { after, afterEach, beforeEach, test } from 'node:test'
import { asRole, db, Phone, reset } from '../server/stand-ins.ts'
import { closeSite, received, site, Visitor } from './browser-site.ts'

// What the browser tells the server about someone's visit, and the admin's Analytics page, on the real build.

const open: Visitor[] = []
beforeEach(async () => {
  await reset()
  received.length = 0
})
afterEach(async () => {
  const problems = open.flatMap((visitor) => visitor.problems)
  for (const visitor of open.splice(0)) await visitor.close()
  assert.deepEqual(problems, [], 'no page errors and nothing blocked by the security policy')
})
after(closeSite)

/** Each group of friends buys in a circle. Ada is the admin. */
async function party(...circles: string[][]) {
  const names = circles.flat()
  const phones = Object.fromEntries(names.map((name) => [name, new Phone(name)]))
  for (const { email } of Object.values(phones)) await db.query('insert into auth.users (email, google_sub) values ($1, $2)', [email, `google-${email}`])
  const { rows } = await db.query<{ id: string; name: string }>(
    `insert into members (id, email, name, animal, status) select id, email, initcap(split_part(email, '@', 1)), 'cat', 'approved' from auth.users returning id, name`)
  for (const name of names) assert.equal((await phones[name]!.login()).status, 204)
  const ids = Object.fromEntries(rows.map(({ id, name }) => [name, id]))
  const [{ state }] = (await asRole('service_role', null, 'select draw_state() as state')) as [{ state: object }]
  const matches = circles.flatMap((group) => group.map((name, i) => ({ giver: ids[name], receiver: ids[group[(i + 1) % group.length]!] })))
  await asRole('service_role', null, 'select save_draw($1, $2)', [state, JSON.stringify(matches)])
  return { phones, ids }
}

async function visit(phone: Phone, options: Parameters<typeof Visitor.open>[2] = {}) {
  const visitor = await Visitor.open(phone.name, '/privacy', options)
  open.push(visitor)
  await visitor.page.browserContext().setCookie(...[...phone.cookies].map(([name, value]) => ({ name, value, domain: 'localhost', path: '/', secure: true, httpOnly: true })))
  await visitor.page.goto(site)
  return visitor
}
const step = (phone: Phone, from: string, to: string) => phone.send('POST /api/admin/step', { from, to })

/** Puts the page away, as a phone does when someone leaves the browser, and back. */
const setHidden = (visitor: Visitor, hidden: boolean) =>
  visitor.page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
const counted = () => received.filter(({ route }) => route === 'POST /api/seen').map(({ body }) => JSON.parse(body))
async function sends(visitor: Visitor) {
  const before = counted().length
  await setHidden(visitor, true)
  for (let i = 0; i < 40 && counted().length === before; i++) await new Promise((done) => setTimeout(done, 50))
  await setHidden(visitor, false)
  return counted().slice(before)
}

test('a visit sends only names from the list, in one small request', async () => {
  const { phones, ids } = await party(['Ada', 'Bob', 'Cat'])
  const bob = await visit(phones.Bob!)
  await bob.press('Show me')
  await bob.press('Who do you think has you? Take a guess')
  await bob.page.locator('.cast-list button').click()
  await bob.page.waitForSelector('.guess .who small')
  await bob.press('Settings')
  await bob.press('What’s new')
  await bob.press('Back')
  assert.deepEqual(counted(), [], 'nothing is sent while they look around')
  assert.deepEqual(await sends(bob), [{ seen: ['home', 'match', 'settings', 'updates', 'settings'] }], 'no guess, no name, and the guess list is not told apart')
  assert.deepEqual(await sends(bob), [], 'nothing new, nothing sent')
  const [row] = (await db.query<Record<string, unknown>>('select * from activity')).rows
  assert.deepEqual([row!.member_id, row!.visits, row!.home, row!.match, row!.settings, row!.updates], [ids.Bob, 1, 1, 1, 2, 1])

  // Even in a hurry it stays at a few requests a minute. The rest waits.
  for (let i = 0; i < 8; i++) {
    await bob.press('Back')
    await bob.press('Settings')
    await setHidden(bob, true)
    await setHidden(bob, false)
  }
  assert.ok(counted().length <= 4, `${counted().length} requests`)
})

test('what one friend did is not counted for the next one on the same phone', async () => {
  const { phones } = await party(['Ada', 'Bob', 'Cat'])
  const bob = await visit(phones.Bob!)
  await bob.press('Settings')
  await bob.press('Log out')
  await bob.sees('secret word')
  await bob.page.browserContext().setCookie(...[...phones.Cat!.cookies].map(([name, value]) => ({ name, value, domain: 'localhost', path: '/', secure: true, httpOnly: true })))
  assert.deepEqual(await sends(bob), [])
})

test('coming back to a page left open is a visit, and a failing count shows nobody anything', async () => {
  const { phones } = await party(['Ada', 'Bob', 'Cat'])
  const bob = await visit(phones.Bob!)
  await bob.sees('Your match is ready')
  assert.deepEqual(await sends(bob), [{ seen: ['home'] }])
  await bob.page.evaluate(() => {
    const now = Date.now
    Date.now = () => now() + 31 * 60 * 1000
  })
  await setHidden(bob, true)
  await setHidden(bob, false)
  assert.deepEqual(await sends(bob), [{ seen: ['home'] }])
  bob.offline = true
  await bob.press('Settings')
  await setHidden(bob, true)
  await setHidden(bob, false)
  await bob.sees('Settings')
  assert.equal(await bob.page.$('.problem'), null)
})

test('someone who is not logged in, and the admin in the admin pages and the preview, count for nothing', async () => {
  const stranger = await Visitor.open('Eve')
  open.push(stranger)
  await stranger.sees('secret word')
  assert.deepEqual(await sends(stranger), [])

  const { phones } = await party(['Ada', 'Bob', 'Cat'])
  const admin = await visit(phones.Ada!)
  await admin.sees('Your match is ready')
  assert.deepEqual(await sends(admin), [{ seen: ['home'] }], 'their own visit')
  await admin.press('Admin')
  for (const tab of ['Analytics', 'More', 'Draw']) await admin.press(tab)
  await admin.press('Try it with made-up friends')
  await admin.press('A normal story')
  await admin.page.waitForSelector('.w-story')
  for (let i = 0; i < 14 && !(await admin.page.$('.w-looks.w-s-share')); i++) {
    await admin.page.keyboard.press('ArrowRight')
    await new Promise((done) => setTimeout(done, 120))
  }
  await admin.page.waitForSelector('.w-looks.w-s-share .w-picture[src]')
  await admin.page.click('[data-story=save]')
  assert.deepEqual(await sends(admin), [], 'the made-up story counts for nothing')
  await admin.press('Close')
  await admin.press('Back')
  await admin.press('My gift')
  await admin.sees('Your match is ready')
  assert.deepEqual(await sends(admin), [{ seen: ['home'] }])
})

test('the story tells only started, finished, shared and saved, the same for two who had each other', async () => {
  const { phones } = await party(['Ada', 'Bob', 'Cat'], ['Dan', 'Eve'])
  await step(phones.Ada!, 'drawn', 'gifts')
  await step(phones.Ada!, 'gifts', 'wrapped')
  const told: Record<string, unknown> = {}
  for (const name of ['Bob', 'Dan']) {
    const friend = await visit(phones[name]!)
    await friend.press('Open it')
    await friend.page.waitForSelector('.w-story')
    const first = await sends(friend)
    let steps = 0
    for (; steps < 14 && !(await friend.page.$('.w-looks.w-s-share')); steps++) {
      await friend.page.keyboard.press('ArrowRight')
      await new Promise((done) => setTimeout(done, 120))
    }
    await friend.page.waitForSelector('.w-looks.w-s-share .w-picture[src]')
    await friend.page.evaluate(() => Object.assign(navigator, { canShare: undefined }))
    for (const how of ['share', 'save', 'save']) await friend.page.click(`[data-story=${how}]`)
    await friend.page.keyboard.press('ArrowLeft')
    await new Promise((done) => setTimeout(done, 200))
    await friend.page.keyboard.press('ArrowRight')
    told[name] = [first, await sends(friend)]
  }
  assert.deepEqual(told.Bob, [[{ seen: ['home', 'started'] }], [{ seen: ['finished', 'shared', 'saved'] }]])
  assert.deepEqual(told.Dan, told.Bob)
})

const WIDTHS = [[320, 568], [360, 640], [390, 844], [820, 1180], [1366, 768], [1920, 1080]] as const
for (const language of ['en', 'el'] as const) test(`the Analytics page fits every size in each step, with long names, ${language}`, async () => {
  const { phones, ids } = await party(['Ada', 'Bob', 'Cat', 'Dan', 'Eve'])
  await db.query('update members set language = $1', [language])
  await db.query(`update members set name = 'Κωνσταντίνος-Αλέξανδρος Παπαδόπουλος' where name = 'Dan'`)
  await db.query(`update members set animal = null where name = 'Eve'`)
  const admin = await visit(phones.Ada!)
  const wrong: string[] = []
  const show = async (what: string, words: string[]) => {
    await admin.page.reload()
    await admin.page.locator('[data-do=admin]').click()
    await admin.page.waitForSelector('nav [data-id=activity]')
    if (what === 'empty') await db.exec('delete from activity') // the admin's own visit
    await admin.page.locator('nav [data-id=activity]').click()
    await admin.page.waitForSelector('.a-page')
    await admin.page.$$eval('.a-friends details', (all) => all.forEach((d) => (d.open = true)))
    const text = await admin.text()
    for (const word of words) assert.ok(text.includes(word), `${what}: "${word}" in ${text}`)
    for (const [width, height] of WIDTHS) {
      await admin.page.setViewport({ width, height, hasTouch: true, isMobile: true })
      wrong.push(...(await admin.page.evaluate((at) => [...document.querySelectorAll<HTMLElement>('html, nav.tabs, nav.tabs button, .a-page *')]
        .filter((el) => !el.closest('.sr') && el.getClientRects().length)
        .filter((el) => el.getBoundingClientRect().right > innerWidth + 1 || (getComputedStyle(el).display !== 'inline' && !el.matches('.sprite, .face, .a-asleep, .a-snow *') && el.scrollWidth > el.clientWidth + 5 && el.clientWidth > 0))
        .map((el) => `${at}: ${el.tagName} ${el.className} "${el.textContent!.trim().slice(0, 30)}"`), `${what} ${width}`)))
    }
    return text
  }
  const en = language === 'en'
  const first = await show('empty', en ? ['No paw prints yet', 'Opened their match 0 of 5', 'Nobody yet.'] : ['Καμία πατουσίτσα ακόμα', 'Άνοιξαν το χαρτάκι 0 από 5'])
  assert.doesNotMatch(first, /Said|Voted|Wrapped|Είπαν|Ψήφισαν/, 'only the steps that are open')

  for (const name of ['Bob', 'Dan']) await phones[name]!.send('POST /api/match')
  await phones.Bob!.send('POST /api/guess', { id: ids.Dan })
  await phones.Bob!.send('POST /api/seen', { seen: ['home', 'match'] })
  await db.query(`insert into activity (member_id, day, phone, visits, home, last_at) select $1, (now() at time zone 'Europe/Athens')::date - n, n % 2 = 0, 12, 1234, now() - n * interval '1 day' from generate_series(1, 20) n`, [ids.Dan])
  await show('drawn', en ? ['Opened their match 2 of 5', 'Made a guess 1 of 5', 'Not here since counting began', 'Last here today at', 'Last here yesterday'] : ['Μάντεψαν 1 από 5', 'σήμερα στις', 'χθες'])

  await step(phones.Ada!, 'drawn', 'gifts')
  for (const phone of Object.values(phones)) await phone.send('POST /api/gifts', { got: 'x' })
  const gifts = await show('gifts', en ? ['Said what they got 5 of 5', 'Everyone!'] : ['Είπαν τι πήραν 5 από 5', 'Όλοι!'])
  assert.doesNotMatch(gifts, /Voted|Wrapped|Ψήφισαν/)
  await step(phones.Ada!, 'gifts', 'wrapped')
  await phones.Bob!.send('POST /api/seen', { seen: ['started', 'shared'] })
  await show('wrapped', en ? ['Voted 0 of 5', 'Wrapped', 'Started it 1 of 5', 'Tapped Share 1 of 5 Bob'] : ['Ψήφισαν 0 από 5', 'Το ξεκίνησαν 1 από 5'])
  assert.deepEqual([...new Set(wrong)], [])
})

test('before a draw the page says so', async () => {
  const { phones } = await party(['Ada', 'Bob', 'Cat'])
  await db.exec('delete from draws')
  const admin = await visit(phones.Ada!)
  await admin.press('Admin')
  await admin.press('Analytics')
  await admin.waitForText('The steps start with the draw.')
})
