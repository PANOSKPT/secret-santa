// Emails every member about the newest entry in web/news.ts.
//
//   node scripts/announce.ts members.json preview-folder     writes one preview per language and sends nothing
//   RESEND_KEY=re_... node scripts/announce.ts members.json --send
//
// members.json is a list of { "id", "email", "name", "language" }. It prints counts, never addresses or keys.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { newsMessage, send, type Member } from '../server/emails.ts'
import { news } from '../web/news.ts'

/** Resend takes at most this many emails in one call. */
const BATCH_LIMIT = 100
const languages = ['en', 'el'] as const

export async function announce(args: string[], env: { RESEND_KEY?: string; SITE?: string }) {
  const [file, target] = args
  const entry = news[0]
  if (!file || !target || !entry) throw new Error('Use: node scripts/announce.ts members.json (preview-folder | --send)')
  const members = readMembers(file)
  const site = new URL(env.SITE ?? 'https://santa.mphkamelathos.gr')
  const count = languages.map((language) => `${members.filter((m) => m.language === language).length} in ${language}`).join(', ')

  if (target !== '--send') {
    mkdirSync(target, { recursive: true })
    const files = languages.map((language) => {
      const reader = members.find((m) => m.language === language) ?? { email: 'friend@example.com', name: 'Maya', language }
      const path = join(target, `announce-${language}.html`)
      writeFileSync(path, newsMessage(reader, entry, site).html)
      return path
    })
    return `Nothing sent. ${members.length} would get "${entry.id}" (${count}). Previews: ${files.join(', ')}`
  }

  if (!entry.date) throw new Error(`"${entry.id}" has no date, so it is not online yet.`)
  if (!env.RESEND_KEY) throw new Error('Set RESEND_KEY to send.')
  if (members.length > BATCH_LIMIT) throw new Error(`Resend sends at most ${BATCH_LIMIT} emails at once, and there are ${members.length}.`)
  // The same key within 24 hours makes Resend skip the batch, so running this twice emails nobody twice.
  const sent = await send({ RESEND_KEY: env.RESEND_KEY }, `news-${entry.id}`, members.map((member) => newsMessage(member, entry, site)))
  if (!sent) throw new Error('Resend did not confirm the emails. Some may have gone out: check the Resend dashboard before sending again, above all after 24 hours.')
  return `Sent "${entry.id}" to ${members.length} people (${count}).`
}

/** Says which entry is wrong by its place in the list, so no address ends up on the screen. */
function readMembers(file: string): Member[] {
  let list: unknown
  try {
    list = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new Error(`${file} is not JSON.`) // The parser's own message quotes the file.
  }
  if (!Array.isArray(list) || !list.length) throw new Error(`${file} should hold a list of members.`)
  return list.map((m, i) => {
    const ok = typeof m?.email === 'string' && m.email.includes('@') && typeof m.name === 'string' && m.name.trim() && languages.includes(m.language)
    if (!ok) throw new Error(`Member ${i + 1} needs an email, a name and a language (en or el).`)
    return { email: m.email, name: m.name.trim(), language: m.language }
  })
}

if (import.meta.main) {
  announce(process.argv.slice(2), process.env).then(console.log, (error: Error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
