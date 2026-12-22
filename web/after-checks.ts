import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { get, type IncomingMessage } from 'node:http'
import { text } from 'node:stream/consumers'
import { after, afterEach, beforeEach, test } from 'node:test'
import { pages } from '../built/pages.js'
import { asRole, db, env as phoneEnv, Phone, reset } from '../server/stand-ins.ts'
import { closeSite, env, site, Visitor } from './browser-site.ts'

// What comes after the gifts, on the real build.

const open: Visitor[] = []
beforeEach(async () => {
  await reset()
  env.WRAPPED_READY = phoneEnv.WRAPPED_READY = 'yes'
})
afterEach(async () => {
  const problems = open.flatMap((visitor) => visitor.problems)
  for (const visitor of open.splice(0)) await visitor.close()
  assert.deepEqual(problems, [], 'no page errors and nothing blocked by the security policy')
})
after(closeSite)

/** A draw in a circle, in this order. Ada is the admin. */
async function party(...names: string[]) {
  const phones = Object.fromEntries(names.map((name) => [name, new Phone(name)]))
  for (const { email } of Object.values(phones)) await db.query('insert into auth.users (email, google_sub) values ($1, $2)', [email, `google-${email}`])
  const { rows } = await db.query<{ id: string; name: string }>(
    `insert into members (id, email, name, animal, status) select id, email, initcap(split_part(email, '@', 1)), 'cat', 'approved' from auth.users returning id, name`)
  for (const name of names) assert.equal((await phones[name]!.login()).status, 204)
  const ids = Object.fromEntries(rows.map(({ id, name }) => [name, id]))
  const [{ state }] = (await asRole('service_role', null, 'select draw_state() as state')) as [{ state: object }]
  const matches = names.map((name, i) => ({ giver: ids[name], receiver: ids[names[(i + 1) % names.length]!] }))
  await asRole('service_role', null, 'select save_draw($1, $2)', [state, JSON.stringify(matches)])
  return { phones, ids }
}

/** The same person in a browser, already logged in. */
async function visit(phone: Phone, options: Parameters<typeof Visitor.open>[2] = {}) {
  const visitor = await Visitor.open(phone.name, '/privacy', options)
  open.push(visitor)
  await visitor.page.browserContext().setCookie(...[...phone.cookies].map(([name, value]) => ({ name, value, domain: 'localhost', path: '/', secure: true, httpOnly: true })))
  await visitor.page.goto(site)
  return visitor
}

const step = (phone: Phone, from: string, to: string) => phone.send('POST /api/admin/step', { from, to })

test('a friend answers, changes it, and sees the story once the admin opens it', async () => {
  const { phones, ids } = await party('Ada', 'Bob', 'Cat')
  const bob = await visit(phones.Bob!)
  await bob.sees('Your match is ready')
  const admin = await visit(phones.Ada!)
  await admin.press('Admin')
  await admin.press('Draw')
  await admin.sees('Draw done')
  await admin.press('Everyone has their gift')
  await admin.waitForText('Nobody is emailed')
  await admin.press('Not yet')
  assert.equal((await phones.Bob!.send('GET /api/me')).body.page, undefined, 'only a yes moves it')
  await admin.press('Everyone has their gift')
  await admin.press('Yes, everyone')
  await admin.sees('Gifts given')
  await admin.waitForText('0 of 3 answered')
  assert.doesNotMatch(await admin.text(), /Draw again/)

  await admin.press('My gift')
  await admin.sees('How was your gift?')
  await bob.page.reload()
  await bob.sees('How was your gift?')
  await bob.type('#got', 'A mug with a <b>frog</b>')
  await bob.waitForText('24/60')
  await bob.press('Save')
  await bob.waitForText('Saved. You can change it until Wrapped opens.')
  await bob.type('#thanks', 'First\nsecond')
  await bob.waitForText('12/200')
  await bob.press('Settings')
  await bob.press('Back')
  await bob.sees('How was your gift?')
  assert.deepEqual(await bob.page.$$eval('#got, #thanks', (fields) => fields.map((f) => (f as HTMLInputElement).value)), ['A mug with a <b>frog</b>', 'First\nsecond'], 'what was typed is still there')
  await bob.waitForText('12/200')
  await bob.press('Save')
  await bob.waitForText('Saved.')
  assert.deepEqual((await phones.Bob!.send('GET /api/gifts')).body, { got: 'A mug with a <b>frog</b>', thanks: 'First\nsecond' })

  // Settings says nothing about someone taking over a gift that was already given.
  await bob.press('Settings')
  await bob.press('Delete my account')
  assert.doesNotMatch(await bob.text(), /take over/)
  await bob.press('Keep it')
  await bob.press('Back')

  await admin.press('Admin')
  await admin.press('Draw')
  await admin.waitForText('1 of 3 answered')
  assert.doesNotMatch(await admin.text(), /frog/)
  await admin.press('Open Wrapped')
  await admin.waitForText('2 people didn’t answer yet.')
  await admin.page.click('dialog .btn')
  await admin.sees('Wrapped is open')

  // Bob still has the form open. Saving now takes him to the story.
  await bob.type('#got', 'Too late')
  await bob.press('Save')
  await bob.sees('Your Wrapped is ready')
  assert.equal((await db.query<{ got: string }>('select got from answers where member_id = $1', [ids.Bob])).rows[0]!.got, 'A mug with a <b>frog</b>')
  await bob.press('Open it')
  await bob.waitForText('The slides go here.')
  await bob.press('Back')
  await bob.sees('Your Wrapped is ready')
})

test('stepping back returns friends to their match, and the story stays closed until it is finished', async () => {
  const { phones } = await party('Ada', 'Bob', 'Cat')
  env.WRAPPED_READY = 'no'
  await db.exec(`update members set language = 'el' where name = 'Ada'`)
  const admin = await visit(phones.Ada!)
  await admin.press('Διαχείριση')
  await admin.press('Κλήρωση')
  await admin.press('Όλοι πήραν το δώρο τους')
  await admin.press('Ναι, όλοι')
  await admin.sees('Τα δώρα δόθηκαν')
  assert.ok(await admin.page.$eval('[data-do=askWrapped]', (button) => (button as HTMLButtonElement).disabled))
  const bob = await visit(phones.Bob!)
  await bob.sees('How was your gift?')
  await bob.type('#got', 'Typed and not saved')
  await admin.press('Ένα βήμα πίσω')
  await admin.page.click('dialog .btn')
  await admin.sees('Η κλήρωση έγινε')
  await bob.press('Save')
  await bob.sees('Your match is ready')
})

test('a friend who is guessing when the gifts are given gets the questions', async () => {
  const { phones } = await party('Ada', 'Bob', 'Cat')
  const bob = await visit(phones.Bob!)
  await bob.press('Show me')
  await bob.page.locator('.guess').click()
  await bob.page.waitForSelector('.cast-list')
  await step(phones.Ada!, 'drawn', 'gifts')
  await bob.page.click('.cast-list button')
  await bob.sees('How was your gift?')
  assert.equal((await db.query('select from guesses')).rows.length, 0)
})

test('switching the language keeps what is typed, and no connection shows a way to try again', async () => {
  const { phones } = await party('Ada', 'Bob', 'Cat')
  await step(phones.Ada!, 'drawn', 'gifts')
  const bob = await visit(phones.Bob!)
  await bob.sees('How was your gift?')
  await bob.type('#thanks', 'Typed')
  bob.offline = true
  await bob.press('Save')
  await bob.waitForText('No connection')
  assert.equal(await bob.page.$eval('#thanks', (field) => (field as HTMLTextAreaElement).value), 'Typed')
  await bob.press('Settings')
  await bob.press('Back')
  bob.offline = false
  if (await bob.page.$('[data-do=start]')) await bob.press('Try again')
  await bob.sees('How was your gift?')
})

test('no file that anyone can fetch says anything about what comes later', async () => {
  const dist = new URL('../dist/', import.meta.url).pathname
  const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replace(/\/+/g, '/').slice(dist.length))
  assert.ok(files.length > 20)
  assert.deepEqual(files.filter((name) => /wrapped|story|gifts|steps|after|\.map$/i.test(name)), [])

  // Every sentence and name of the locked pages, except what the site already says itself.
  const quoted = Object.values(pages).flatMap((code) => code.split(/[`"<>]|\$\{[^}]*\}/)).map((text) => text.trim())
  const saidAnyway = ['Not yet', 'Άνοιξέ το', 'Όχι ακόμα', 'Αποθήκευση']
  const secret = [...new Set(quoted.filter((text) => !saidAnyway.includes(text) && /^[A-ZΑ-ΩΆ-Ώ][^=;(){}]{5,}$/.test(text)))]
  assert.ok(secret.includes('How was your gift?') && secret.includes('Όλοι πήραν το δώρο τους') && secret.length > 40, `${secret.length} sentences`)
  secret.push('/api/gifts', '/api/wrapped', 'page.js', 'Πώς ήταν το δώρο σου;', 'Τι δώρο πήρες;', 'saveGift', 'openStory', 'askGifts', 'askWrapped', 'askBack', 'gifts/', 'wrapped/')

  const { phones } = await party('Ada', 'Bob', 'Cat')
  const fetchAs = async (phone: Phone | undefined, path: string) => {
    const cookie = phone ? [...phone.cookies].map((pair) => pair.join('=')).join('; ') : ''
    const [response] = (await once(get(site + path, { headers: { cookie } }), 'response')) as [IncomingMessage]
    return { status: response.statusCode, text: await text(response) }
  }
  for (const when of ['before', 'gifts', 'wrapped']) {
    if (when === 'gifts') await step(phones.Ada!, 'drawn', 'gifts')
    if (when === 'wrapped') await step(phones.Ada!, 'gifts', 'wrapped')
    for (const phone of [undefined, phones.Bob, phones.Ada]) for (const name of files.filter((name) => /\.(js|css|html)$/.test(name))) {
      const file = (await fetchAs(phone, `/${name}`)).text
      assert.equal(file, readFileSync(dist + name, 'utf8'), name)
      assert.deepEqual(secret.filter((words) => file.includes(words)), [], `${name} ${when}`)
    }
    // The one place that names it is the sentence under the guess, which was there before.
    const names = files.filter((name) => /\.(js|css|html)$/.test(name)).flatMap((name) => readFileSync(dist + name, 'utf8').match(/.{4}wrapped.{11}/gi) ?? [])
    assert.deepEqual(names.sort(), [' In Wrapped, the story', 'Στο Wrapped, την ιστορ'])
    // The folders themselves look like any address that is not there.
    for (const path of ['/wrapped/', '/wrapped/page.js', '/gifts/page.js', '/built/pages.js', '/web/after/gifts.ts']) {
      assert.equal((await fetchAs(phones.Bob, path)).text, readFileSync(`${dist}index.html`, 'utf8'))
    }
    const steps = await Promise.all([undefined, phones.Bob, phones.Ada].map(async (phone) => (await fetchAs(phone, '/api/admin/page.js')).status))
    assert.deepEqual(steps, [401, 403, 200])
  }
})

for (const language of ['en', 'el'] as const) test(`nothing spills over on small and large screens, ${language}`, async () => {
  const { phones, ids } = await party('Ada', 'Bob', 'Cat')
  await db.query('update members set language = $1', [language])
  const spills: string[] = []
  const check = async (visitor: Visitor, what: string) => {
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 800]] as const) {
      await visitor.page.setViewport({ width, height, hasTouch: true, isMobile: true })
      const wide = await visitor.page.evaluate(() => [...document.querySelectorAll<HTMLElement>('html, h1, h2, p, .btn, .field, .under, dialog[open]')]
        .filter((el) => el.scrollWidth > Math.ceil(el.getBoundingClientRect().width) + 1 || el.getBoundingClientRect().right > innerWidth + 1).map((el) => el.textContent!.trim().slice(0, 30)))
      if (wide.length) spills.push(`${what} at ${width}: ${wide}`)
    }
  }
  const admin = await visit(phones.Ada!)
  const draw = async () => {
    await admin.page.locator('[data-do=admin]').click()
    await admin.page.locator('[data-do=tab][data-id=draw]').click()
  }
  const askIn = async (action: string) => {
    await admin.page.locator(`[data-do=${action}]`).click()
    await admin.page.waitForSelector('dialog[open]')
    await check(admin, action)
    await admin.page.keyboard.press('Escape')
  }
  await draw()
  await askIn('askGifts')
  await step(phones.Ada!, 'drawn', 'gifts')
  await asRole('authenticated', ids.Bob!, 'select save_answers($1, $2)', ['Ω'.repeat(60), 'Ω'.repeat(200)])
  const bob = await visit(phones.Bob!)
  await bob.page.waitForSelector('#got')
  await check(bob, 'the questions')
  await bob.page.locator('.snow .btn').click()
  await bob.page.waitForSelector('.note')
  await check(bob, 'the questions, saved')
  await admin.page.locator('[data-do=tab][data-id=draw]').click()
  await admin.page.waitForSelector('[data-do=askBack]')
  await check(admin, 'gifts given')
  await askIn('askWrapped')
  await askIn('askBack')
  await step(phones.Ada!, 'gifts', 'wrapped')
  await bob.page.reload()
  await bob.page.waitForSelector('[data-do=openStory]')
  await check(bob, 'the story is ready')
  await admin.page.locator('[data-do=tab][data-id=draw]').click()
  await admin.page.waitForFunction(() => !document.querySelector('[data-do=askBack]'))
  await check(admin, 'the story is open')
  assert.deepEqual(spills, [])
})
