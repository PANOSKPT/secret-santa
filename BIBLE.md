# Project bible

Read this first. It records what the project is, what was decided, where things stand and how to work here.
The full build plan is in [PLAN.md](PLAN.md). How it all works, and the limits of each service, is in [docs/OVERVIEW.md](docs/OVERVIEW.md).

**Keep it current.** Whoever finishes a piece of work updates "Status" and, if a choice changed, "Decisions" in the same commit.
**This repo is public.** Never put passwords, keys, anyone's email address or other private details in it. If `PRIVATE.md` is here, read it too. It holds the private notes and is never committed.

## What it is

A website where friends log in on their own phones and privately see who they are buying a gift for.
The owner is the admin and runs the draw. Some friends will not be in the room, so nobody has to be on the site when it happens.

## Status

Last updated 2026-12-22.

- [x] GitHub repo, public since 2026-12-17 with a cleaned history. The older, private one is `secret-santa-private`
- [x] Plan written
- [x] Owner approves the plan
- [x] Stage 0: accounts and domain (all connected, the site is online, and the Google app is published)
- [x] Stage 1: design (the snow stage, in `design/`)
- [x] Stage 2: database and draw (reviewed, and checked against the real Supabase project)
- [ ] Stage 3: joining and login (screens built in `web/`, reviewed, and tested in a browser; real Google login works, and the owner confirmed an iPhone works)
- [x] Stage 4: admin tab and swipe-up card (a practice draw with 3 real people worked)
- [ ] Stage 5: emails (built, reviewed and tested with a stand-in for Resend; real emails land in Gmail's Primary tab; Apple Mail not checked)
- [ ] Stage 6: launch

**The site went online for testing on 2026-12-17** at https://santa.mphkamelathos.gr. The keys are in Cloudflare as Worker secrets. Emails use a Resend key that can only send, named `secret-santa-live-site`. The group password is set.
The owner logged in and published the Google app. `server/daily.ts` checks every day that the database and Google login answer, and emails the admin if not.
The practice draw with real people worked, and its data is cleared.
Also on 2026-12-17: the Greek login button says "Είσοδος", on phones every title starts at the same height whether or not the screen has the top bar, and the phone's address bar takes each screen's color (`theme-color`, set in `show()` in `web/ui.ts`). All three are online.
On 2026-12-18 the admin changes from the day before, the three new animals and the animal picker went online, with migrations 0005 and 0006 applied (all six now).
Online since 2026-12-18: a What's new card, which friends see once per phone on their home screen and can open again from Settings. Its entries are in `web/news.ts`. `scripts/announce.ts` emails the newest one to every member, see `server/README.md`.
Online since 2026-12-18: Settings → What's new opens an Updates page («Νέα») that lists every entry in `web/news.ts` as cards, newest first, in one centered column on PC.
Online since 2026-12-18: each update has a share link (`/updates/<id>`, Greek `/el/updates/<id>`) with its own link preview, and a Share button on its card. `design/share.ts` draws the previews and an Instagram story.
**Built on 2026-12-22, not online yet:** the guess. After opening their match, a friend guesses who has them. It needs migration `20261223000007_guesses.sql`, which only adds things and goes in before the deploy. Its news entry is `who-has-you`.
**The real draw has happened** (the owner confirmed it on 2026-12-19). The matches are real: never clear or redraw them unless the owner asks.
The public Google client ID and Turnstile site key are in `web/config.ts`.
To update the site, see "Updating the site" below.
The Supabase project is `Secret-Santa`, in Ireland. All six migrations are applied, new accounts are blocked without a join pass, and email login is off.
Other things run on the owner's domain. Only ever add or change records for `santa` and names under it.
Resend sends from `santa.mphkamelathos.gr`. Its four records are in Cloudflare with the comment "Secret Santa email (Resend)".
Google login is connected in Supabase. The Google client ID is public: `1073124669817-rkn4lj2v2lsj8mq1sm5qkvnpqorgp0d9.apps.googleusercontent.com`. The Turnstile widget `Secret Santa` exists, and its public site key is `0x4AAAAAAGzh25mTGdX0LpLV`. Google will not let the app be published until the site is online with its privacy page, `web/privacy.html`. Update that page when the site stores or shares anything new.

## Decisions

Chosen by the owner:

| Topic | Decision |
|---|---|
| Login | Google only |
| Getting in | Shared group password, which the admin can edit, then admin approval. The server checks the password, and no account can be created without it |
| Protection | The whole site sits behind Cloudflare, with a human check on every password try and rate limits. Bot Fight Mode stays off, because it covers the whole domain and can block the pictures in emails. The browser never talks to Supabase directly |
| Emails | Branded to match the site, with the pixel animals |
| Pairs | Admin can keep two people apart, or say one person buys for another |
| Deleting an account after the draw | The gap is fixed automatically and the affected people are emailed |
| Extras | No budget and no wishlists |
| Language | English and Greek. A switch on the first screen and in Settings. It starts in the phone's own language, and emails use the person's choice |
| Screens | Phones first, and a real layout on PC that fills the window, with no phone frame |
| Address | `santa.mphkamelathos.gr`. The owner already has the domain in Cloudflare |
| Look | Cute animated pixel-art animals in winter gear, on a clean, colorful, minimal layout with an ink-trap font. Version A, the snow stage |

Approved with the plan: Supabase (login and database), Cloudflare (domain and hosting), Resend (email), Vite with plain TypeScript.

## How to work here

1. Follow PLAN.md. Ask the owner before changing a decision in it.
2. Make the smallest change that fixes the cause. For a bug, reproduce it and find the cause before editing. If a fix passes about 30 lines, explain why a smaller one will not work.
3. Prove it. Show the check failing before the fix and passing after. For screens, use the real page at phone size.
4. Design work goes to a design subagent. Every stage gets a review by a fresh agent that did not write the code.
5. Ask for secrets through the private secret form, never in chat. Never commit them.
6. Ask before deploying, emailing real people, or deleting data.
7. Run subagents at high reasoning or lower. Tell each one this computer has only 4 GB of RAM: run one heavy thing at a time (tests, browser, database) and stop it when done.
8. After a change friends will notice, add an entry to `web/news.ts` with a short name as its `id` and no date, draw its pictures with `design/share.ts`, check that its share link shows the right preview, and ask the owner before emailing it. Admin-only changes are never news.
9. Never add `Co-Authored-By: Claude` or "Generated with Claude Code" to commits or pull requests, and tell subagents the same. README.md credits Claude instead. The history was rewritten on 2026-12-17 to remove those lines.

Checks: `npm run check` for types, `npm test` for tests. Node runs the TypeScript directly.
`npm run build` puts the site in `dist`. `BROWSER=/path/to/chrome npm run test:browser` builds it and tests it in a real browser, in about 100 seconds.
The site's words are in `web/words.ts` and `web/admin-words.ts`, English and Greek side by side. Every new word needs both.
An invite link is the site's address, then `#` and the group password.

If a push over 1 MB fails with HTTP 401, use `git -c http.postBuffer=10485760 push`.
Server code must stay under 10 ms of computing time per request, which is Cloudflare's free limit.

## Updating the site

Pushing to GitHub does not change the live site. Only a deploy does.

1. Change the code, run the checks, show the owner, and wait for their yes.
2. If there is a new entry in `web/news.ts`, run `node scripts/date-news.ts` on the day it goes online. Commit and push to GitHub.
3. If there are new migrations, apply them before deploying. Members and matches are real, so a migration must keep them.
4. `npm run build`, then `npx wrangler deploy`, which builds once more and stops if an update has no date. Then check the live site.

A deploy replaces the pages and the server code. It does not touch the database or the Worker secrets.

| To do this | You need |
|---|---|
| Push | This computer's GitHub login |
| Deploy | A Cloudflare API token (template "Edit Cloudflare Workers") |
| Apply migrations, or query the live database | A Supabase access token |
| Email an update with `scripts/announce.ts --send` | A Resend key |

Ask for these through the private secret form. The saved copies can disappear, for example after a restart, so check that the file exists and ask again if it does not. When only checking the live draw, read counts, never who got whom.

**The site does not use those tokens.** It has its own Supabase project keys, kept as Worker secrets in Cloudflare, which cannot be read back. Deleting a Supabase access token is safe. Deleting the project's API keys, or the Resend key `secret-santa-live-site`, breaks the site.

## Design references

The pictures that guided the design are other people's work, so they are not in this repo. In short: a swipe-up card, pixel art with a mood for each screen, a cast of animals, an ink-trap font, and flat bright colors with black outlines.
https://meetotty.app guided the animation: a small pixel otter with idle and running poses, all in one tiny image.
