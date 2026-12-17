# Build plan

Goal: friends log in with Google on their own phones, the admin runs the draw, and each person privately sees who they are buying for.

Nothing here is built yet. Decisions and current status are in [BIBLE.md](BIBLE.md).

## 1. How it works

**A friend**

1. Opens the invite link and enters the group password. The link can fill it in.
2. Taps "Continue with Google".
3. Confirms their name and picks an animal.
4. Sees "Waiting for approval", then "Waiting for the draw". The page updates by itself.
5. Gets an email when the draw is done, opens the site and swipes up to see their person. They can look again at any time.

Settings has name, animal, log out and delete account. People stay logged in on their phone.

**The admin** has everything above plus an Admin tab:

- **People:** approve, decline or remove someone, and edit the group password. Changing it does not affect people already in.
- **Pairs:** block two people from drawing each other, or force them to draw each other.
- **Draw:** choose who is in, see any problem with the rules, and start. Afterwards, see who has opened their match and whose email failed. Redraw asks for confirmation.

## 2. Services

| Job | Choice | Cost |
|---|---|---|
| Login and database | Supabase | Free |
| Domain and hosting | Cloudflare | Domain about $10 a year for a .com (check at checkout), hosting free |
| Email | Resend | Free up to 100 emails a day |
| Website code | Vite with plain TypeScript | Free |

**Why Supabase and not Firebase**

- Supabase can refuse a new account before it is created, on the free plan. In Firebase that takes server code, which needs its pay-as-you-go plan with billing set up.
- The data is people, rules and matches that refer to each other, which suits Supabase's relational database. Saving a draw or fixing a gap can be all-or-nothing.
- The rule "you can read only your own match" is enforced by the database itself.

**The catch:** a free Supabase project pauses after about a week with little activity, and then nobody can log in until the owner restores it from the dashboard. Data is kept. The site will run a small daily health check that emails the admin if login stops working. Check the project before inviting people next year.

**Why a separate email service.** Supabase sends only login emails, such as password resets. For any other email, its own guide uses Resend. Google login needs no emails from us, so Resend sends all of ours.

**Email needs the domain.** Resend must verify a domain before it will email friends. Building and testing can start without it.

## 3. Rules the app must keep

**Getting in.** No correct password, no account:

1. The server checks the group password as soon as it is entered. The browser never decides.
2. After the Google login, the server checks the password again together with Google's proof of who the person is. Only then does it allow that email to create an account.
3. The database refuses any new account that the server has not allowed.
4. The admin still approves each person.

People who already have an account skip the password. Only a scrambled form of it is stored.

**Spam and attacks.** The browser talks only to our own address. A small server program on Cloudflare passes allowed requests to Supabase and keeps the Supabase key to itself, so there is no side door around Cloudflare. The whole site gets:

- Cloudflare's attack protection and its free bot blocking
- Turnstile on the password page, an invisible "are you human" check
- limits per visitor on every request, and stricter ones on the password: 5 wrong tries, then a 15-minute wait

Cloudflare's free plan allows only one simple rate limit rule, so the password limit is our own code. No setup removes every possibility of spam. Here a bot would need to pass all of these and then be approved by the admin.

**Privacy.** Friends see only names and animals, never email addresses. Nobody can fetch another person's match, or learn that a pair was blocked or forced. Draw emails say "your match is ready" and do not contain the name, because email previews show on lock screens.


**The draw.** Forced pairs are set first. Everyone else goes in one random loop: A buys for B, B for C, and so on back to A. Nobody gets themselves and nobody is missed. The app refuses to start, and says why, when:

- fewer than 3 people are left outside the forced pairs (zero is allowed), because 2 people would simply get each other
- the blocked pairs make a valid draw impossible
- someone is in two forced pairs, or a pair is both blocked and forced

**Someone deletes their account after the draw**

- In the loop: if A was buying for them and they were buying for B, A now buys for B. Only A's match changes.
- In a forced pair: the partner left behind is inserted between two other people, so one other person's match also changes.
- People whose match changed get an email. If no fix respects the blocked pairs, the admin is told to redraw.
- The admin account cannot delete itself while it is the only admin.

## 4. Data

| Table | Holds |
|---|---|
| `members` | Login id, name, animal, email, status (pending or approved), admin or not |
| `pair_rules` | Two members, and `block` or `force` |
| `draws` | When it ran, and whether it is the current one |
| `matches` | Draw, giver, receiver, when it was opened |
| `emails` | Draw, person, type, sent or failed. One row per email, so a retry never sends twice |
| `settings` | The scrambled group password |
| `join_passes` | Emails allowed to create an account, valid for 10 minutes |
| `password_tries` | Recent wrong tries per visitor |

Friends can read their own member row and their own match. Everything else goes through server code that checks who is asking.

## 5. Design

- **Layout:** one bright color per screen, black outlines, large rounded cards, one main button. Little text.
- **Characters:** original pixel-art cat, reindeer, penguin and bear in scarves and hats. Moods follow the screen: curious at the password, sleepy while waiting, excited at the reveal, sad when something fails.
- **Animation:** like Otty, each animal's poses sit in one tiny image that the browser steps through. Otty's whole set is under 4 KB. Motion stops for people who have reduced motion turned on.
- **Reveal:** a card that swipes up, with a button for anyone who cannot swipe.
- **Font:** Bricolage Grotesque, which is free and has visible ink traps. The design agent compares it with Familjen Grotesk. The font in the reference image appears to be called Visore, and its license has not been checked. Names in alphabets the font lacks use the phone's own font.
- **Google button:** it must be Google's own, so its styling is limited. It comes in black and pill-shaped, which fits.

- **Emails:** they look like the site, with the same colors, outlines, big heading, one button and an animated pixel animal. The sender is "Secret Santa" at our own domain. Some email apps show only the first animation frame or swap the font, so each email must look finished without them, and in dark mode.

A design subagent makes 2 clickable versions of the password, waiting, reveal and admin screens, each with a matching "your match is ready" email. The owner picks one before any real screen is built.

## 6. Stages

Stages 1 and 2 can run at the same time. The others go in order. Each is one pull request.

### Stage 0: accounts (owner, with step-by-step help)

- [ ] Supabase account with 2 projects, one for testing and one real
- [ ] Google Cloud project for the login button
- [ ] Cloudflare account, and buy the domain there
- [ ] Resend account with the domain verified
- [ ] Browser libraries installed on this machine, so screens can be tested (needs the computer's admin password)

Access keys for Supabase, Cloudflare and Resend, and the computer password, are each requested in a private form when needed. None go in chat or in the repo.

### Stage 1: design

- [ ] 2 clickable versions, owner picks one
- [ ] Final animal images, colors and font

Done when the chosen version reads well at 360 px and 430 px wide and text contrast passes WCAG AA.

### Stage 2: database and draw

- [ ] Tables and access rules
- [ ] Draw and gap fixing
- [ ] Cloudflare server program, password check and limits

Done when:

- [ ] 10,000 random draws of 3 to 30 people all obey every rule, and impossible rules are refused
- [ ] A logged-in friend who asks the database directly for other matches, emails or pair rules gets nothing
- [ ] Creating an account without the password fails, through our site and directly at Supabase
- [ ] The 6th wrong password in a row is refused, even if it is correct
- [ ] Two draws started at once produce one current draw
- [ ] A draw of 30 people takes under 1 second

### Stage 3: joining and login

- [ ] Password, Google login, name and animal, waiting, settings, delete account

Done when a new person can join on a real iPhone and a real Android phone, is still logged in after closing the browser, and is gone from the database after deleting.

### Stage 4: admin tab and reveal


Done when a test group of 6 goes from joining to opening matches, including one forced pair, one blocked pair and one person deleting their account afterwards.

### Stage 5: emails

- [ ] Match ready, match changed, retry for failures

Done when real emails reach test inboxes outside spam, look right in Gmail and Apple Mail in light and dark mode, and pressing send twice delivers one email.

### Stage 6: launch

- [ ] Connect the subdomain, daily health check, full rehearsal with 3 real people
- [ ] Owner gives the go, then the invite link goes out

### Can wait

Apple login, adding someone after the draw, custom messages from the admin, reminder emails, keeping past years.

## 7. Speed and quality

**Speed of the site.** Target: under 150 KB for the first load, excluding Google's login script, and usable within 2 seconds on simulated 4G. Both are measured in stages 3, 4 and 6, and missing them blocks the stage.

**Speed of the work**

1. Reproduce the problem and find its cause before editing.
2. Write a check that fails.
3. Make the smallest fix. If one character fixes it, the change is one character.
4. Show the same check passing.
5. A fix over about 30 lines must explain why a smaller one will not work.

**Second pair of eyes.** After each stage, a fresh agent that did not write the code reviews it for bugs, privacy leaks and unnecessary code. The stage merges after its findings are fixed or answered. Only Claude is enabled in T3 Code now. Enabling Codex would give reviews from a different company's model.

## 8. Known risks

| Risk | What we do |
|---|---|
| Google blocks login inside some apps' built-in browsers, such as Instagram | Detect it and show "Open in Safari or Chrome" |
| A friend has no Google account | They must create one, since login is Google only |
| iPhones may clear a login after about a week without visits | They log in again. Their match is stored on the server |
| First emails from a new domain land in spam | Set up the domain's email records, rehearse, and tell friends to check spam |
| Supabase pauses | Daily health check, restore from the dashboard |

## Sources

Checked 2026-12-17.

- [Supabase pricing](https://supabase.com/pricing) and [project pausing](https://supabase.com/kb/faqs/platform/free-project-pausing)
- [Supabase Google login](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
- [Resend pricing](https://resend.com/pricing)
- [Supabase sending emails](https://supabase.com/docs/guides/functions/examples/send-emails) and [refusing new accounts](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook)
- [Cloudflare rate limits](https://developers.cloudflare.com/waf/rate-limiting-rules/) and [bot blocking](https://developers.cloudflare.com/use-cases/solutions/stop-malicious-bots/)
- [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Google on blocked in-app browsers](https://developers.googleblog.com/en/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/)
- [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) and [Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk)

From general knowledge, to confirm during setup: the .com price, the iPhone login clearing, Resend's domain requirement, and that Supabase's account refusal also applies to Google's login button. Stage 2 tests the last one.
