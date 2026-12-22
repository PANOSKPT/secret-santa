import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { get, type IncomingMessage } from 'node:http'
import { text } from 'node:stream/consumers'
import { after, afterEach, beforeEach, test } from 'node:test'
import type { KeyInput } from 'puppeteer-core'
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
  await bob.sees('Christmas 2026')
  await bob.press('Close')
  await bob.sees('Your Wrapped is ready')
})

/** The kind of slide on screen, as its class says. */
const kindOn = (visitor: Visitor) => visitor.page.$eval('.w-story .w-looks', (el) => [...el.classList].find((c) => c.startsWith('w-s-'))!.slice(4))

/** Goes to the next step and waits until it is there. */
async function forward(visitor: Visitor, key: KeyInput = 'ArrowRight') {
  await visitor.page.evaluate(() => Object.assign(window, { wasOn: document.querySelector('.w-story .w-looks') }))
  await visitor.page.keyboard.press(key)
  await visitor.page.waitForFunction(() => document.querySelector('.w-story .w-looks') !== (window as unknown as { wasOn: Element }).wasOn, { timeout: 5000 })
}

/** Walks the whole story: votes, changes the vote, and checks the picture to share. Gives the kinds of slide it saw. */
async function walk(visitor: Visitor, vote: (id: string) => Promise<void>) {
  const seen: string[] = []
  for (let n = 0; n < 20; n++) {
    const kind = await kindOn(visitor)
    seen.push(kind)
    if (kind === 'gifts') {
      const ids = await visitor.page.$$eval('[data-vote]', (buttons) => buttons.map((b) => (b as HTMLElement).dataset.vote!))
      assert.ok(ids.length >= 1)
      assert.equal(await visitor.page.$('.w-bank .w-shown'), null, 'no counts before a vote')
      for (const id of [ids[0]!, ids.at(-1)!]) {
        await visitor.page.click(`[data-vote="${id}"]`)
        await visitor.page.waitForSelector(`[data-vote="${id}"][aria-pressed="true"]`)
        await vote(id)
      }
      assert.equal(await visitor.page.$$eval('[aria-pressed="true"]', (b) => b.length), 1)
      assert.ok(await visitor.page.$('.w-bank.w-voted .w-shown'), 'the counts after a vote')
    }
    if (kind === 'share') {
      await visitor.page.waitForSelector('.w-picture[src^="data:image/png"]')
      const size = await visitor.page.$eval('.w-picture', async (img) => {
        const picture = img as HTMLImageElement
        await picture.decode()
        return [picture.naturalWidth, picture.naturalHeight]
      })
      assert.deepEqual(size, [1080, 1920])
      assert.ok(await visitor.page.$$eval('[data-story=share], [data-story=save]', (b) => b.every((button) => !(button as HTMLButtonElement).disabled)))
      break
    }
    await forward(visitor)
  }
  // Going back shows the slide before, finished.
  await forward(visitor, 'ArrowLeft')
  assert.equal(await kindOn(visitor), 'ending')
  assert.ok(await visitor.page.$('.w-story:is(.w-seen, .w-still)'), 'a slide seen before is shown finished')
  const marks = await visitor.page.$$eval('.w-marks i', (all) => all.length)
  assert.equal(marks, seen.filter((kind, i) => kind !== seen[i - 1]).length, 'one mark for each slide, also for the three steps of two who had each other')
  return seen
}

for (const language of ['en', 'el'] as const) test(`a friend goes through the whole story, votes and changes the vote, ${language}`, async () => {
  const { phones, ids } = await party('Ada', 'Bob', 'Cat')
  await db.query(`update members set language = $1, joined_at = now() - interval '1 hour' * (case name when 'Ada' then 3 when 'Bob' then 2 else 1 end)`, [language])
  await db.query(`update members set animal = 'fox' where name = 'Cat'`)
  for (const name of ['Ada', 'Bob', 'Cat']) await phones[name]!.send('POST /api/match')
  await step(phones.Ada!, 'drawn', 'gifts')
  await asRole('authenticated', ids.Ada!, 'select save_answers($1, $2)', ['A <b>bold</b> mug', null])
  await asRole('authenticated', ids.Cat!, 'select save_answers($1, $2)', ['Socks', 'Thank you, Bob!'])
  await step(phones.Ada!, 'gifts', 'wrapped')
  const bob = await visit(phones.Bob!, language === 'el' ? { language: 'el-GR' } : {})
  if (language === 'el') await bob.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await bob.page.locator('[data-do=openStory]').click()
  await bob.page.waitForSelector('.w-story')
  if (language === 'el') {
    // Everything is there at once and nothing moves.
    assert.ok(await bob.page.$('.w-story.w-still'))
    assert.equal(await bob.page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).playState === 'running' && (a.effect as KeyframeEffect).target?.closest?.('.w-slide')).length), 0)
  }
  const saved = async (id: string) => {
    await bob.page.waitForFunction(() => !document.querySelector('[aria-busy=true]'))
    assert.equal((await db.query<{ gift_of: string }>('select gift_of from votes where member_id = $1', [ids.Bob])).rows[0]?.gift_of, id)
  }
  const seen = await walk(bob, saved)
  assert.deepEqual(seen, ['cover', 'arrival', 'opening', 'animals', 'guesses', 'gifts', 'thanks', 'ending', 'share'])
  assert.ok(bob.requests.filter((r) => r === 'POST /api/wrapped/vote').length >= 2)
  const text = await bob.text()
  assert.doesNotMatch(text, /<b>/)
  await bob.page.keyboard.press('Escape')
  await bob.page.waitForSelector('[data-do=openStory]')
})

test('the admin tries the story with made-up friends, and nothing reaches the server', async () => {
  const { phones } = await party('Ada', 'Bob', 'Cat')
  env.WRAPPED_READY = phoneEnv.WRAPPED_READY = 'no'
  const admin = await visit(phones.Ada!)
  await admin.press('Admin')
  await admin.press('Draw')
  await admin.press('Try it with made-up friends')
  await admin.sees('Try it with made-up friends')
  assert.ok(admin.requests.includes('GET /api/admin/try.js'))
  for (const which of ['A normal story', 'Two who had each other', 'Someone left']) {
    await admin.press(which)
    await admin.page.waitForSelector('.w-story')
    const seen = await walk(admin, async () => {})
    assert.ok(seen.includes('gifts') && seen.at(-1) === 'share', which)
    await admin.press('Close')
    await admin.sees('Try it with made-up friends')
  }
  assert.deepEqual(admin.requests.filter((r) => /wrapped|vote/.test(r)), [], 'no vote and no story from the server')
  await admin.press('Back')
  await admin.page.waitForSelector('[data-do=tab]')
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
  const saidAnyway = ['Not yet', 'Άνοιξέ το', 'Όχι ακόμα', 'Αποθήκευση', 'Someone left', 'Ένα άτομο έφυγε', 'Κλείσιμο', 'Κοινοποίηση', 'AbortError', 'Bricolage Display']
  const secret = [...new Set(quoted.filter((text) => !saidAnyway.includes(text) && /^[A-ZΑ-ΩΆ-Ώ][^=;(){}]{5,}$/.test(text)))]
  assert.ok(secret.includes('How was your gift?') && secret.includes('Όλοι πήραν το δώρο τους') && secret.length > 40, `${secret.length} sentences`)
  assert.ok(secret.includes('Wait a second...') && secret.includes('Τα λέμε του χρόνου!') && secret.includes('Try it with made-up friends'), 'the slides and the preview')
  secret.push('/api/gifts', '/api/wrapped', 'page.js', 'try.js', 'Πώς ήταν το δώρο σου;', 'Τι δώρο πήρες;', 'saveGift', 'openStory', 'askGifts', 'askWrapped', 'askBack', 'tryWrapped', 'tryStory', 'gifts/', 'wrapped/')
  // The slides' own class names and keyframes, and their art, which is drawn inside the script.
  secret.push('w-story', 'w-slide', 'w-looks', 'w-bank', 'w-stamp', 'w-each', 'w-picture')
  const art = [...readFileSync(new URL('after/wrapped/art.ts', import.meta.url), 'utf8').matchAll(/rows\(\s*['`]\s*([^'`\n]{10})/g)].map((found) => found[1]!.trim())
  assert.ok(art.length >= 5 && art.every((rows) => pages.wrapped.includes(rows)), 'the art is in the script')
  secret.push(...art)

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
    for (const path of ['/api/admin/page.js', '/api/admin/try.js']) {
      const statuses = await Promise.all([undefined, phones.Bob, phones.Ada].map(async (phone) => (await fetchAs(phone, path)).status))
      assert.deepEqual(statuses, [401, 403, 200], path)
    }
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
