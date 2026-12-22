import { pages } from '../built/pages.js'
import type { Env } from './supabase.ts'
import worker from './worker.ts'

// What runs on Cloudflare: the Worker, with the pages that `npm run build` made for it.
export default {
  scheduled: worker.scheduled,
  fetch: (request: Request, env: Env, context: { waitUntil(work: Promise<unknown>): void }) => worker.fetch(request, { ...env, PAGES: pages }, context),
}
