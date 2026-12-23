import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { get, type IncomingMessage } from 'node:http'
import { text } from 'node:stream/consumers'
import { after, afterEach, beforeEach, test } from 'node:test'
import type { KeyInput } from 'puppeteer-core'
import { pages } from '../built/pages.js'
import { traces } from '../scripts/build-pages.ts'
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
const party = (...names: string[]) => circles(names)

/** A draw in several circles: each one gives to the next in its own circle. */
async function circles(...groups: string[][]) {
  const names = groups.flat()
  const phones = Object.fromEntries(names.map((name) => [name, new Phone(name)]))
  for (const { email } of Object.values(phones)) await db.query('insert into auth.users (email, google_sub) values ($1, $2)', [email, `google-${email}`])
  const { rows } = await db.query<{ id: string; name: string }>(
    `insert into members (id, email, name, animal, status) select id, email, initcap(split_part(email, '@', 1)), 'cat', 'approved' from auth.users returning id, name`)
  for (const name of names) assert.equal((await phones[name]!.login()).status, 204)
  const ids = Object.fromEntries(rows.map(({ id, name }) => [name, id]))
  const [{ state }] = (await asRole('service_role', null, 'select draw_state() as state')) as [{ state: object }]
  const matches = groups.flatMap((group) => group.map((name, i) => ({ giver: ids[name], receiver: ids[group[(i + 1) % group.length]!] })))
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
  await admin.waitForText('Nobody sees what they wrote yet')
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
  await admin.sees('Gifts given')
  assert.doesNotMatch(await admin.text(), /frog/)
  await admin.press('Open Wrapped')
  await admin.waitForText('2 people didn’t say what they got yet.')
  await admin.page.locator('dialog .btn').click()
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
/** The phone's Back, at once, without waiting for a navigation that a step inside the page never has. */
const back = (visitor: Visitor) => visitor.page.evaluate(() => history.back())

/** Waits for a selector, and if it does not come, says what it waited for and what was on the screen instead. */
async function waitFor(visitor: Visitor, selector: string, what: string) {
  await visitor.page.waitForSelector(selector, { timeout: 10_000 }).catch(async (error: Error) => {
    const at = await visitor.page.evaluate(() => JSON.stringify({ path: location.pathname, slide: document.querySelector('.w-story .w-looks')?.className ?? null, h1: document.querySelector('h1')?.textContent ?? null, history: [history.length, history.state] }))
    throw new Error(`waited for ${what} (${selector}): ${error.message}; on the screen: ${at}`)
  })
}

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
  await admin.sees('Try it with made-\u2060up friends')
  assert.ok(admin.requests.includes('GET /api/admin/try.js'))
  for (const which of ['A normal story', 'Two who had each other', 'Someone left']) {
    await admin.press(which)
    await admin.page.waitForSelector('.w-story')
    if (which === 'A normal story') {
      // Back steps back here too, and on the first slide closes the story to the preview.
      await forward(admin)
      await back(admin)
      await waitFor(admin, '.w-story .w-looks.w-s-cover', 'the cover after Back')
      await back(admin)
      await waitFor(admin, '[data-do=tryStory]', 'the preview after Back on the cover')
      assert.equal(await admin.page.$('.w-story'), null)
      await admin.press(which)
      await waitFor(admin, '.w-story', 'the story opened again')
    }
    const seen = await walk(admin, async () => {})
    assert.ok(seen.includes('gifts') && seen.at(-1) === 'share', which)
    await admin.press('Close')
    await admin.sees('Try it with made-\u2060up friends')
  }
  await admin.press('Back')
  await admin.page.waitForSelector('[data-do=tab]')
})

/** Bob, with the story open: three in a circle, everyone answered and the story is open. */
async function storyFor(language: 'en' | 'el' = 'en', before?: () => void) {
  const { phones, ids } = await party('Ada', 'Bob', 'Cat')
  await db.query('update members set language = $1', [language])
  for (const name of ['Ada', 'Bob', 'Cat']) await phones[name]!.send('POST /api/match')
  await step(phones.Ada!, 'drawn', 'gifts')
  await asRole('authenticated', ids.Ada!, 'select save_answers($1, $2)', ['A mug', null])
  await asRole('authenticated', ids.Cat!, 'select save_answers($1, $2)', ['Socks', 'Thank you, Bob!'])
  await step(phones.Ada!, 'gifts', 'wrapped')
  const bob = await visit(phones.Bob!, language === 'el' ? { language: 'el-GR' } : {})
  if (before) {
    await bob.page.evaluateOnNewDocument(before)
    await bob.page.reload()
  }
  await bob.page.locator('[data-do=openStory]').click()
  await bob.page.waitForSelector('.w-story')
  return { bob, phones, ids }
}

/** Goes on until a slide of this kind is shown. */
async function goTo(visitor: Visitor, kind: string) {
  for (let n = 0; n < 12 && (await kindOn(visitor)) !== kind; n++) await forward(visitor)
  assert.equal(await kindOn(visitor), kind)
}

test('a phone that cannot play an easing still moves on cleanly, one slide at a time', async () => {
  // iOS 17.1 and older throw on linear() easings in Element.animate().
  const { bob } = await storyFor('en', () => {
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      if (JSON.stringify([frames, options]).includes('linear(')) throw new TypeError('The provided easing is not valid')
      return animate.call(this, frames, options)
    }
  })
  for (const kind of ['arrival', 'opening', 'animals']) {
    await forward(bob)
    assert.equal(await kindOn(bob), kind)
    await bob.page.waitForFunction(() => !document.querySelector('.w-story > :is(.w-leaving, .w-was, .w-walker)'), { timeout: 3000 })
    assert.equal(await bob.page.$$eval('.w-story .w-slide:not(.w-gone)', (all) => all.length), 1, kind)
  }
  await forward(bob, 'ArrowLeft')
  assert.equal(await kindOn(bob), 'opening')
})

test('Back goes back one slide, and on the first one closes the story; closing leaves nothing behind', async () => {
  const { bob } = await storyFor()
  const url = bob.page.url()
  await forward(bob)
  await forward(bob)
  assert.equal(await kindOn(bob), 'opening')
  for (const kind of ['arrival', 'cover']) {
    await back(bob)
    await waitFor(bob, `.w-story .w-looks.w-s-${kind}`, `the ${kind} after Back`)
  }
  assert.equal(bob.page.url(), url)
  await back(bob)
  await waitFor(bob, '[data-do=openStory]', 'the closed story after Back on the cover')
  assert.equal(await bob.page.$('.w-story'), null)
  assert.equal(bob.page.url(), url, 'still on the site')
  // Closing with the cross or Done takes its own entry with it: the next Back leaves the site as it would have before.
  for (const close of ['.w-quit', 'done']) {
    await bob.page.locator('[data-do=openStory]').click()
    await bob.page.waitForSelector('.w-story')
    await forward(bob)
    if (close === 'done') {
      await goTo(bob, 'share')
      await bob.page.locator('.w-steps .w-forward').click()
    } else await bob.page.click(close)
    await bob.page.waitForSelector('[data-do=openStory]')
    assert.equal(await bob.page.evaluate(() => (history.state as { story?: string } | null)?.story), undefined, `no entry of the story is left after ${close}`)
  }
  await Promise.all([bob.page.waitForNavigation(), bob.page.goBack()])
  assert.match(bob.page.url(), /\/privacy$/)
})

test('a sideways swipe over the gifts moves the story on, and the list still scrolls', async () => {
  const { phones, ids } = await party('Ada', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal')
  for (const name of Object.keys(phones)) await phones[name]!.send('POST /api/match')
  await step(phones.Ada!, 'drawn', 'gifts')
  for (const name of Object.keys(ids)) await asRole('authenticated', ids[name]!, 'select save_answers($1, $2)', [`A long present from ${name}, with stars and a ribbon`, null])
  await step(phones.Ada!, 'gifts', 'wrapped')
  const bob = await visit(phones.Bob!, { width: 320, height: 568 })
  await bob.page.locator('[data-do=openStory]').click()
  await bob.page.waitForSelector('.w-story')
  await goTo(bob, 'gifts')
  await bob.page.waitForFunction(() => !document.querySelector('.w-story > .w-leaving'))
  const bank = (await bob.page.$eval('.w-bank', (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, scrolls: el.scrollHeight > el.clientHeight } }))
  assert.ok(bank.scrolls, 'the list is longer than its room')
  // Up and down scrolls the list.
  await bob.page.touchscreen.touchStart(bank.x, bank.y + 60)
  for (let i = 1; i <= 6; i++) await bob.page.touchscreen.touchMove(bank.x, bank.y + 60 - i * 20)
  await bob.page.touchscreen.touchEnd()
  await bob.page.waitForFunction(() => document.querySelector('.w-bank')!.scrollTop > 20)
  assert.equal(await kindOn(bob), 'gifts')
  // Sideways moves on.
  await bob.page.touchscreen.touchStart(bank.x + 100, bank.y)
  for (let i = 1; i <= 8; i++) await bob.page.touchscreen.touchMove(bank.x + 100 - i * 25, bank.y)
  await bob.page.touchscreen.touchEnd()
  await bob.page.waitForFunction(() => !document.querySelector('.w-story .w-looks.w-s-gifts'), { timeout: 3000 })
})

test('if the picture to share cannot be made, the slide says so instead of showing buttons that do nothing', async () => {
  for (const language of ['en', 'el'] as const) {
    await reset()
    env.WRAPPED_READY = phoneEnv.WRAPPED_READY = 'yes'
    const { bob } = await storyFor(language, () => {
      HTMLCanvasElement.prototype.toBlob = function () { throw new Error('no canvas here') }
    })
    await goTo(bob, 'share')
    await bob.waitForText(language === 'en' ? 'Your picture couldn’t be made on this device. Everything else is still here.' : 'Η εικόνα σου δεν μπόρεσε να φτιαχτεί σε αυτή τη συσκευή. Όλα τα άλλα είναι εδώ.')
    assert.equal(await bob.page.$('[data-story=share], [data-story=save], .w-frame'), null)
    bob.problems.length = 0
  }
})

test('a vote that fails is said out loud, and the message goes with the slide', async () => {
  const { bob } = await storyFor()
  await goTo(bob, 'gifts')
  bob.offline = true
  await bob.page.click('[data-vote]')
  await bob.page.waitForFunction(() => document.querySelector('#wrapped-said[role=status]')?.textContent?.trim())
  const said = await bob.page.$eval('#wrapped-said', (el) => el.textContent)
  assert.equal(said, 'Your vote didn’t save. Try again.')
  assert.ok(await bob.page.$eval('#wrapped-said', (el) => !el.closest('.w-story') && el.classList.contains('sr')))
  bob.offline = false
  await forward(bob)
  assert.equal(await bob.page.$eval('#wrapped-said', (el) => el.textContent), '')
  await forward(bob, 'ArrowLeft')
  assert.equal(await bob.page.$eval('#wrapped-said', (el) => el.textContent), '')
  bob.problems.length = 0 // the vote that could not reach the server
})

test('only two who had each other get their slide, and nobody else can tell it exists', async () => {
  const { phones, ids } = await circles(['Ada', 'Bob', 'Cat'], ['Dan', 'Eve'])
  for (const name of Object.keys(phones)) await phones[name]!.send('POST /api/match')
  await step(phones.Ada!, 'drawn', 'gifts')
  await asRole('authenticated', ids.Eve!, 'select save_answers($1, $2)', ['A scarf', 'Thanks, Dan!'])
  await step(phones.Ada!, 'gifts', 'wrapped')
  const shown: Record<string, string[]> = {}
  for (const name of ['Dan', 'Bob']) {
    const visitor = await visit(phones[name]!)
    await visitor.page.locator('[data-do=openStory]').click()
    await visitor.page.waitForSelector('.w-story')
    const style = await visitor.page.$eval('#wrapped-style', (el) => el.textContent!)
    assert.equal(style.includes('.w-each'), name === 'Dan', `${name}'s styles`)
    shown[name] = await walk(visitor, async () => {})
    assert.ok(visitor.requests.includes('GET /api/wrapped/page.js'))
  }
  assert.equal(shown.Dan!.filter((kind) => kind === 'guesses').length, 3, 'wait, each other and the guess')
  assert.equal(shown.Bob!.filter((kind) => kind === 'guesses').length, 1)
  assert.deepEqual(traces(pages.wrapped), [], 'the ordinary script holds none of its words, classes or keyframes')
  assert.ok(traces(pages.wrappedEach).length > 20)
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
  await admin.page.locator('dialog .btn').click()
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
  const saidAnyway = ['Not yet', 'Άνοιξέ το', 'Όχι ακόμα', 'Αποθήκευση', 'Someone left', 'Ένα άτομο έφυγε', 'Κλείσιμο', 'Κοινοποίηση', 'AbortError', 'Bricolage Display',
    // The admin's Analytics page names the screens as the site does.
    'Settings', 'What’s new', 'Ρυθμίσεις',
    // The public admin script opens that page. The draw's locked page asks it for one number.
    'GET /api/admin/activity',
    // The site names the first of these under the guess, which is checked by itself below.
    'Wrapped', 'Europe/Athens']
  const secret = [...new Set(quoted.filter((text) => !saidAnyway.includes(text) && /^[A-ZΑ-ΩΆ-Ώ][^=;(){}]{5,}$/.test(text)))]
  assert.ok(secret.includes('How was your gift?') && secret.includes('Όλοι πήραν το δώρο τους') && secret.length > 40, `${secret.length} sentences`)
  assert.ok(secret.includes('Wait a second...') && secret.includes('Τα λέμε του χρόνου!') && secret.includes('Try it with made-up friends'), 'the slides and the preview')
  secret.push('/api/gifts', '/api/wrapped', 'page.js', 'try.js', 'Πώς ήταν το δώρο σου;', 'Τι δώρο πήρες;', 'saveGift', 'openStory', 'askGifts', 'askWrapped', 'askBack', 'tryWrapped', 'tryStory', 'gifts/', 'wrapped/')
  // The slides' own class names and keyframes, and their art, which is drawn inside the script.
  secret.push('w-story', 'w-slide', 'w-looks', 'w-bank', 'w-stamp', 'w-each', 'w-picture')
  const art = [...readFileSync(new URL('after/wrapped/art.ts', import.meta.url), 'utf8').matchAll(/rows\(\s*['`]\s*([^'`\n]{10})/g)].map((found) => found[1]!.trim())
  assert.ok(art.length >= 5 && art.every((rows) => pages.wrappedEach.includes(rows)), 'the art is in the script')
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
