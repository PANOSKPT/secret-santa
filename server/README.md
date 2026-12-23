# Server setup

`worker.ts` serves the site and the API. `supabase.ts` holds the login cookies and the calls to Supabase. `emails.ts` writes and sends the emails. `daily.ts` runs once a day, see `triggers` in `wrangler.jsonc`. `live.ts` is what Cloudflare runs: the Worker with the pages from `web/after`, which `npm run build` puts in `built/pages.js` and never in `dist`. The Worker hands each one only to the people and in the step it is for, see `lockedRoutes`. `activity.js` is the admin's Analytics page. It is there and not in `dist` because its words name the later steps. `POST /api/seen` counts visits and always answers the same, so nobody can use it to ask what is open. The admin cannot open the story while `WRAPPED_READY` in `wrangler.jsonc` is `no`. `stand-ins.ts` is only for tests.

Do this once for the test project and once for the real one. Setting names are in `.dev.vars.example`. Set each with `npx wrangler secret put NAME`.

1. **Google:** in Google Cloud, set up the consent screen with only the email and profile scopes, then publish it. Create an OAuth client of type "Web application" with the site's address as an authorized JavaScript origin. Its ID is `GOOGLE_CLIENT_ID`. The client secret is only needed if Supabase insists on one.
2. **Supabase:** create a project, then run every file in `supabase/migrations` in order. Under Authentication:
   - turn on Google and add the client ID
   - turn email login off, but keep "Allow new users to sign up" on, because our hook decides
   - under Rate Limits, turn on IP address forwarding, or all friends share one login limit
   - set the Before User Created hook to the Postgres function `public.before_user_created`
3. **First password:** run `select public.set_password('...')` in the Supabase SQL editor. It needs at least 8 characters. Later changes happen in the admin tab.
4. **Cloudflare Turnstile:** add a widget for the site's address. The page uses the site key, and `TURNSTILE_SECRET_KEY` is the secret.
5. **Admin:** `ADMIN_EMAIL` is the Google email that becomes admin when it logs in. It still needs the group password the first time.
6. **Resend:** verify the site's address as a domain. `RESEND_KEY` is a key that can only send, from that domain. Emails come from `hello@` the site's address.
7. **Cloudflare protection:** `wrangler.jsonc` limits each visitor and holds the site's address, which is also in `web/index.html` for the link preview. Leave Bot Fight Mode off. The free plan applies it to the whole domain with no exceptions, and it can block email apps from loading the pictures.
8. **Deploy:** build the site into `dist`, then run `npx wrangler deploy`.

Each person's language, `en` or `el`, is in `members.language`. Emails use it. Run every migration before deploying the Worker that needs it.

## Telling friends about an update

Add an entry at the top of `web/news.ts`, in both languages. Its `id` is a short name such as `who-has-you`, used in its link, its picture names and the email's key, and it never changes. Leave `date` out. Right before the deploy run `node scripts/date-news.ts`, which writes today's date in Greece, and commit it. `wrangler deploy` stops if a date is missing or not committed. So does `wrangler dev`. After the deploy, each friend sees it once on their home screen. Closing it is remembered on that phone only. Every entry stays on the Updates page in Settings, newest first.

Each entry has a share link, `/updates/<id>` in English and `/el/updates/<id>` in Greek. The build gives each one a copy of `index.html` with that entry's title, text and picture, because chat apps read the preview without running the page. Before the build, draw the pictures with `BROWSER=/path/to/chrome node design/share.ts <id> <folder>`. It saves the link previews in `web/public/updates`, which `npm test` checks, and an Instagram story per language in the folder. Someone logged out who opens the link sees only that card and a way in. A friend lands on the Updates page at that card.
To email it too, deploy first, so its button works. Then save the members from the Supabase SQL editor to a file outside the repo:

```sql
select json_agg(json_build_object('id', id, 'email', email, 'name', name, 'language', language)) from public.members where status = 'approved';
```

`node scripts/announce.ts ~/members.json ~/preview` writes one preview per language and sends nothing. `RESEND_KEY=... node scripts/announce.ts ~/members.json --send` sends one batch. Its key comes from the entry, so Resend skips a second run within 24 hours. After 24 hours the same run emails everyone again, and nothing records that it was sent, so send each entry once. One bad address makes Resend refuse the whole batch. The script prints counts, never addresses. Delete the member list when done.

## Checked on the real Supabase project, 2026-12-17

A stranger signing up directly is refused with 403, members and the public key cannot read other people's data, logout ends the login, 40 wrong passwords at once count 5, and 10 redraws at once leave one current draw.

## Still to prove with real accounts

- Supabase accepts Google's token with our nonce
- `sb-forwarded-for` gives each visitor their own Supabase login limit
- Turnstile accepts real people. The page needs a new Turnstile token for the password and again for the login
- Each request stays under 10 ms of computing time on Cloudflare
- Cookies keep people logged in on real iPhones and Android phones
