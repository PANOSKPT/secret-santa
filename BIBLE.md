# Project bible

Read this first. It records what the project is, what was decided, where things stand and how to work here.
The full build plan is in [PLAN.md](PLAN.md).

**Keep it current.** Whoever finishes a piece of work updates "Status" and, if a choice changed, "Decisions" in the same commit.
Never put passwords, keys, or anyone's email address in this file.

## What it is

A website where friends log in on their own phones and privately see who they are buying a gift for.
The owner is the admin and runs the draw. Some friends will not be in the room, so nobody has to be on the site when it happens.

## Status

Last updated 2026-12-17.

- [x] Private GitHub repo
- [x] Plan written
- [x] Owner approves the plan
- [ ] Stage 0: accounts and domain
- [ ] Stage 1: design (in progress: 2 clickable versions for the owner to pick from)
- [ ] Stage 2: database and draw (in progress: draw logic first)
- [ ] Stage 3: joining and login
- [ ] Stage 4: admin tab and reveal
- [ ] Stage 5: emails
- [ ] Stage 6: launch

**Next step:** owner picks a design version. Stage 0 accounts are needed before the database can go live.

## Decisions

Chosen by the owner:

| Topic | Decision |
|---|---|
| Login | Google only |
| Getting in | Shared group password, which the admin can edit, then admin approval. The server checks the password, and no account can be created without it |
| Protection | The whole site sits behind Cloudflare, with bot checks and rate limits. The browser never talks to Supabase directly |
| Emails | Branded to match the site, with the pixel animals |
| Pairs | Admin can block two people from drawing each other, or force two people to draw each other |
| Deleting an account after the draw | The gap is fixed automatically and the affected people are emailed |
| Extras | No budget and no wishlists |
| Language | English |
| Address | A subdomain, probably `santa.panoskpt.com`. Domain not bought yet |
| Look | Cute animated pixel-art animals in winter gear, on a clean, colorful, minimal layout with an ink-trap font |

Approved with the plan: Supabase (login and database), Cloudflare (domain and hosting), Resend (email), Vite with plain TypeScript.

## How to work here

1. Follow PLAN.md. Ask the owner before changing a decision in it.
2. Make the smallest change that fixes the cause. For a bug, reproduce it and find the cause before editing. If a fix passes about 30 lines, explain why a smaller one will not work.
3. Prove it. Show the check failing before the fix and passing after. For screens, use the real page at phone size.
4. Design work goes to a design subagent. Every stage gets a review by a fresh agent that did not write the code.
5. Ask for secrets through the private secret form, never in chat. Never commit them.
6. Ask before deploying, emailing real people, or deleting data.

## Design references


- https://meetotty.app for animation: a small pixel otter with idle and running poses, all in one tiny image
