import { sendAlarm, sendEmails } from './emails.ts'
import { Visit, type Env } from './supabase.ts'

/** Emails the admin when logins are broken. When they work, it deletes old activity and sends any email that failed before. */
export async function dailyCheck(env: Env, waitMs = 60_000) {
  const site = new URL(env.SITE)
  const visit = new Visit(new Request(site), env)
  if (!(await loginsWork(visit, env))) {
    // Not an alarm for a short hiccup.
    await new Promise((done) => setTimeout(done, waitMs))
    if (!(await loginsWork(visit, env))) return void (await sendAlarm(env, site))
  }
  await visit.asServer('forget_activity').catch((error) => console.error(`daily check: ${error}`))
  await sendEmails(visit, env, site)
}

async function loginsWork(visit: Visit, env: Env) {
  try {
    await visit.asServer('draw_state')
    const response = await fetch(`${env.SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(20_000),
    })
    const { external } = (await response.json()) as { external?: { google?: boolean } }
    if (external?.google) return true
    console.error(`daily check: logins answered ${response.status}`)
  } catch (error) {
    console.error(`daily check: ${error}`)
  }
  return false
}
