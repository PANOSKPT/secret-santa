import type { News } from '../web/news.ts'
import type { Env, Visit } from './supabase.ts'

type Type = 'match-ready' | 'match-changed' | 'needs-redraw'
type Language = 'en' | 'el'
export type Email = {
  draw_id: number
  member_id: string
  type: Type
  version: number
  email: string
  name: string
  animal: string | null
  language: Language
  /** An earlier email about a match was sent. Without one, "changed" would make no sense. */
  told_before: boolean
}

// No email says who the match is, because lock screens show emails.
// Greek leaves out the name, because a greeting would have to decline it.
const words: Record<Language, { hi(name: string): string; foot: string } & Record<Type, { title: string; text: string; button: string }>> = {
  en: {
    hi: (name) => `Hi ${name}, `,
    foot: 'You got this because you joined our Secret Santa.',
    'match-ready': { title: 'Your match is ready', text: 'the names are drawn.', button: 'See who it is' },
    'match-changed': { title: 'Your match has changed', text: 'take another look. The old one no longer counts.', button: 'See who it is' },
    'needs-redraw': { title: 'Time to draw again', text: 'someone left and nobody could take over their gift.', button: 'Open the site' },
  },
  el: {
    hi: () => '',
    foot: 'Το έλαβες επειδή συμμετέχεις στο Secret Santa της παρέας μας.',
    'match-ready': { title: 'Το χαρτάκι σου είναι έτοιμο', text: 'Η κλήρωση έγινε.', button: 'Δες το χαρτάκι σου' },
    'match-changed': { title: 'Το χαρτάκι σου άλλαξε', text: 'Ρίξε ξανά μια ματιά. Το παλιό δεν ισχύει πια.', button: 'Δες το χαρτάκι σου' },
    'needs-redraw': { title: 'Χρειάζεται νέα κλήρωση', text: 'Ένα άτομο έφυγε και δεν βρέθηκε ποιος να αναλάβει το δώρο του.', button: 'Άνοιξε τη σελίδα' },
  },
}

/** Sends every email that is waiting. A failure is logged and shown to the admin, who can send again. */
export async function sendEmails(visit: Visit, env: Env, site: URL) {
  try {
    const emails = await visit.asServer<Email[]>('claim_emails')
    if (!emails.length) return
    const sent = await send(env, await sha256(JSON.stringify(emails)), emails.map((email) => message(email, site)))
    await visit.asServer('finish_emails', { p_emails: emails, p_status: sent ? 'sent' : 'failed' })
  } catch (error) {
    console.error(`emails failed: ${error}`)
  }
}

/** If an answer got lost, Resend recognizes the key and does not send the same emails again. */
export async function send(env: Pick<Env, 'RESEND_KEY'>, key: string, messages: object[]) {
  const response = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_KEY}`, 'content-type': 'application/json', 'idempotency-key': key },
    body: JSON.stringify(messages),
    // Someone deleting their account waits for this, and their browser gives up after 20 seconds.
    signal: AbortSignal.timeout(10_000),
  }).catch((error) => console.error(`emails failed: ${error}`))
  if (response && !response.ok) console.error(`emails failed: ${response.status}`)
  return response?.ok === true
}

/** For when the database may be down, so it uses nothing from there. That includes the admin's language. */
export function sendAlarm(env: Env, site: URL) {
  const title = 'Nobody can log in'
  const text = 'The daily check got no good answer. Supabase has probably gone to sleep, so open it and press Restore. If it is awake, check that Google login is still on.'
  const link = `https://supabase.com/dashboard/project/${new URL(env.SUPABASE_URL).hostname.split('.')[0]}`
  const foot = 'You get this once a day until it works again.'
  return send(env, `alarm-${new Date().toISOString().slice(0, 10)}`, [{
    from: from(site),
    to: [env.ADMIN_EMAIL],
    subject: title,
    text: `${text}\n\n${link}\n\n${foot}`,
    html: page({ language: 'en', title, text, button: 'Open Supabase', foot, link, files: `${site.origin}/email`, pictures: ['penguin-sad'] }),
  }])
}

export function message({ type: queued, email, name, animal, language, told_before }: Email, site: URL) {
  const type = queued === 'match-changed' && !told_before ? 'match-ready' : queued
  const { hi, foot, [type]: { title, text, button } } = words[language]
  return {
    from: from(site),
    to: [email],
    subject: title,
    text: `${hi(name)}${text}\n\n${button}: ${site.origin}/\n\n${foot}`,
    html: page({
      language,
      title,
      text: escape(hi(name)) + text,
      button,
      foot,
      link: `${site.origin}/`,
      files: `${site.origin}/email`,
      pictures: [`${animal ?? 'penguin'}-${type === 'needs-redraw' ? 'sad' : 'excited'}`],
    }),
  }
}

export type Member = { email: string; name: string; language: Language }

/** The newest entry of web/news.ts, with its animals cheering. It links to the site without a #, which would hold the group password. */
export function newsMessage({ email, name, language }: Member, entry: News, site: URL) {
  const { title, text, link } = entry[language]
  const { foot } = words[language]
  const hi = language === 'en' ? `Hi ${name}! ` : ''
  return {
    from: from(site),
    to: [email],
    subject: title,
    text: `${hi}${text}\n\n${link}: ${site.origin}/\n\n${foot}`,
    html: page({
      language,
      title,
      text: escape(hi + text),
      button: link,
      foot,
      link: `${site.origin}/`,
      files: `${site.origin}/email`,
      pictures: entry.animals.map((animal) => `${animal}-excited`),
    }),
  }
}

const from = (site: URL) => `Secret Santa <hello@${site.hostname}>`

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

export async function sha256(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/* Tables and styles on each tag, because email apps ignore most other layout. It looks finished without the font and the picture. */
const heading = `'Bricolage Display','Moderustic Greek','Trebuchet MS',Arial,sans-serif`
const body = `Bricolage,'Moderustic Greek','Trebuchet MS',Arial,sans-serif`
type Page = Record<'language' | 'title' | 'text' | 'button' | 'foot' | 'link' | 'files', string> & { pictures: string[] }
// One animal at 5 pixels to an art pixel, or a row of them at 3 that shrinks to fit a phone.
const pictures = ({ files, pictures }: Page) =>
  pictures.length === 1
    ? `<img src="${files}/${pictures[0]}.gif" width="240" height="280" alt="" style="display:block;border:0;width:240px;height:auto;margin:0 auto -8px;">`
    : pictures.map((picture) => `<img src="${files}/${picture}.gif" width="144" height="168" alt="" style="display:inline-block;border:0;width:144px;max-width:${Math.floor(100 / pictures.length)}%;height:auto;margin-bottom:-8px;">`).join('')
const page = (p: Page) => `<!doctype html>
<html lang="${p.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${p.title}</title>
<style>
@font-face { font-family: "Bricolage Display"; src: url(${p.files}/bricolage-display.woff2) format("woff2"); font-weight: 800; }
@font-face { font-family: Bricolage; src: url(${p.files}/bricolage-text.woff2) format("woff2"); font-weight: 500 750; }
@font-face { font-family: "Moderustic Greek"; src: url(${p.files}/moderustic-greek.woff2) format("woff2"); font-weight: 300 800; unicode-range: U+0370-03FF; }
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (prefers-color-scheme: dark) { .outer { background: #1b1726 !important; } .foot { color: #cfc9dc !important; } }
</style>
</head>
<body class="outer" style="margin:0;padding:0;background:#efedf4;">
<table role="presentation" class="outer" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#efedf4;">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border:4px solid #1b1726;border-radius:36px;border-collapse:separate;overflow:hidden;background:#7cc8ff;">
    <tr><td bgcolor="#7cc8ff" style="padding:32px 28px 0;background:#7cc8ff;color:#1b1726;font-family:${body};font-size:18px;line-height:26px;">
      <h1 style="margin:0 0 12px;font-family:${heading};font-weight:800;font-size:46px;line-height:48px;letter-spacing:-1px;color:#1b1726;">${p.title}</h1>
      ${p.text}
    </td></tr>
    <tr><td bgcolor="#7cc8ff" align="center" style="background:#7cc8ff;border-bottom:4px solid #1b1726;font-size:0;line-height:0;padding-top:8px;">
      ${pictures(p)}
    </td></tr>
    <tr><td bgcolor="#ffffff" align="center" style="background:#ffffff;padding:26px 28px 30px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#1b1726" style="mso-padding-alt:18px 24px;background:#1b1726;border:3px solid #1b1726;border-radius:32px;">
        <a href="${p.link}" style="display:block;padding:18px 24px;font-family:${body};font-size:20px;line-height:24px;font-weight:700;color:#ffffff;text-decoration:none;">${p.button}</a>
      </td></tr></table>
    </td></tr>
  </table>
  <p class="foot" style="margin:18px 12px 0;font-family:${body};font-size:14px;line-height:20px;color:#57526a;">${p.foot}</p>
</td></tr>
</table>
</body>
</html>`
