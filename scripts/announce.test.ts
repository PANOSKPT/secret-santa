import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, test } from 'node:test'
import { newsMessage } from '../server/emails.ts'
import { env, reset, resend } from '../server/stand-ins.ts'
import { news } from '../web/news.ts'
import { announce } from './announce.ts'

const entry = news[0]!
beforeEach(() => void (entry.date = '2026-01-02'))
const site = new URL(env.SITE)
const members = [
  { id: '1', email: 'ada@example.com', name: 'Ada', language: 'en' },
  { id: '2', email: 'bob@example.com', name: 'Bob', language: 'el' },
  { id: '3', email: 'cat@example.com', name: 'Cat', language: 'en' },
]

let folder: string
let calls: number
beforeEach(async () => {
  await reset()
  folder = mkdtempSync(join(tmpdir(), 'announce-'))
  writeFileSync(join(folder, 'members.json'), JSON.stringify(members))
})
const standIns = globalThis.fetch
globalThis.fetch = (input, init) => {
  if (String(input).startsWith('https://api.resend.com/')) calls++
  return standIns(input, init)
}
const run = (args: string[], key?: string) => {
  calls = 0
  return announce([join(folder, 'members.json'), ...args], { RESEND_KEY: key, SITE: env.SITE })
}
const links = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map(([, link]) => link)

test('the news email is in the person’s language, shows its animals and opens the site without a #', () => {
  const english = newsMessage({ email: 'ada@example.com', name: 'Ada <b>', language: 'en' }, entry, site)
  const greek = newsMessage({ email: 'bob@example.com', name: 'Bob', language: 'el' }, entry, site)
  assert.equal(english.subject, entry.en.title)
  assert.equal(greek.subject, entry.el.title)
  assert.match(english.html, /<html lang="en">/)
  assert.match(greek.html, /<html lang="el">/)
  assert.ok(english.html.includes(`Hi Ada &#60;b&#62;! ${entry.en.text}`))
  assert.doesNotMatch(greek.html + greek.text, /Bob/)
  for (const email of [english, greek]) {
    assert.equal(email.from, 'Secret Santa <hello@santa.example>')
    assert.deepEqual(links(email.html), ['https://santa.example/'])
    assert.ok(email.text.includes(': https://santa.example/\n'))
    for (const animal of entry.animals) assert.ok(email.html.includes(`src="https://santa.example/email/${animal}-excited.gif"`))
  }
})

test('without --send the script writes a preview per language and sends nothing', async () => {
  const said = await run([join(folder, 'previews')], 're_test')
  assert.equal(calls, 0)
  assert.deepEqual(readdirSync(join(folder, 'previews')).sort(), ['announce-el.html', 'announce-en.html'])
  assert.ok(readFileSync(join(folder, 'previews', 'announce-el.html'), 'utf8').includes(entry.el.title))
  assert.match(said, /^Nothing sent\. 3 would get/)
  assert.doesNotMatch(said, /@|re_test/)
})

test('--send sends one batch with a key from the entry, so a second run emails nobody twice', async () => {
  const said = await run(['--send'], 're_test')
  assert.equal(calls, 1)
  assert.deepEqual([...resend.keys], [`news-${entry.id}`])
  assert.deepEqual(resend.sent.map(({ to, subject }) => `${to}: ${subject}`), [
    `ada@example.com: ${entry.en.title}`,
    `bob@example.com: ${entry.el.title}`,
    `cat@example.com: ${entry.en.title}`,
  ])
  assert.doesNotMatch(said, /@|re_test/)
  await run(['--send'], 're_test')
  assert.equal(resend.sent.length, 3)
})

test('an update that is not online yet is never emailed', async () => {
  delete entry.date
  await assert.rejects(run(['--send'], 're_test'), /not online yet/)
  assert.equal(calls, 0)
})

test('the script refuses to send without a key, and a failed send says so', async () => {
  await assert.rejects(run(['--send']), /Set RESEND_KEY/)
  resend.isDown = true
  await assert.rejects(run(['--send'], 're_test'), /did not confirm/)
  assert.equal(resend.sent.length, 0)
})

test('a bad member list is refused without showing anyone’s address', async () => {
  writeFileSync(join(folder, 'members.json'), JSON.stringify([members[0], { email: 'dan@example.com', name: 'Dan', language: 'fr' }]))
  await assert.rejects(run(['--send'], 're_test'), (error: Error) => error.message === 'Member 2 needs an email, a name and a language (en or el).')
  writeFileSync(join(folder, 'members.json'), '[{"email": "dan@example.com",')
  await assert.rejects(run(['--send'], 're_test'), (error: Error) => !error.message.includes('@'))
  assert.equal(calls, 0)
})
