# Technical overview

How the site is built, what each service does, and where the limits are. Limits were read on the services' own pages on 2026-12-17, and all of them are for the free plans.

**State on 2026-12-17:** online for testing at https://santa.mphkamelathos.gr. The pages, the database rules, the human check and Google's button were checked on the real services. The owner has logged in for real. [What is not proven yet](#not-proven-yet) lists the rest.

## The short version

| Part | Service | What it does | Cost |
|---|---|---|---|
| Address, website, server | Cloudflare | Sends the pages and runs our small server | Free |
| "Are you human" check | Cloudflare Turnstile | Runs on every group password try | Free |
| Who you are | Google | Proves your email address | Free |
| Accounts and data | Supabase, in Ireland | Keeps logins, people, rules and matches | Free |
| Emails | Resend | Sends "your match is ready" | Free |

You only pay for the domain you already have.

```mermaid
flowchart LR
  Phone["Phone or PC"] -->|pages and /api| CF["Cloudflare: site + server"]
  Phone -->|Google button| G[Google]
  Phone -->|human check| T[Turnstile]
  CF -->|is this token real?| T
  CF -->|logins and data| S[("Supabase")]
  CF -->|send emails| R[Resend]
  R -->|email| Phone
```

The phone never talks to Supabase or Resend. Everything goes through our server, so the rules are checked in one place.

## What happens when

**Joining**
1. The friend types the group password, or the invite link fills it in. The part of a link after `#` is never sent to any server.
2. Turnstile checks that they are human. Our server checks the password in the database.
3. They log in with Google. Our server checks Google's signed proof, then checks the password again.
4. Only then does the database allow that one email to create an account, for 10 minutes. A database rule refuses every other new account, even if someone goes around our site.
5. They pick a name and an animal, then wait until the admin approves them.

**Staying logged in.** The login is in cookies that page code cannot read. They last up to a year. An iPhone may clear them sooner, and then the friend logs in with Google again. Nothing is lost.

**The draw**
1. The server lines up the people the admin's rules say buy for each other. Rules that come full circle stand alone. Everyone else goes into one random loop with those lines in it, so nobody gets themselves.
2. The draw is saved all at once or not at all. If someone left in that same second, the server refuses and asks the admin to look again.
3. Everyone in the draw gets an email in their own language. It never says who the match is, because emails show on lock screens.

**Opening a match.** The name is fetched only when the curtain opens. It is not hidden in the page before that.

**The guess.** After opening their match, a friend can guess who has them, and change it. The list is everyone else in the draw. The site never says whether a guess is right. A new draw clears every guess, and someone who leaves takes along their own guess and any guess of them.

**Counting visits.** The browser notes the names of the main screens someone opens and sends them in small batches: at most 4 requests a minute, and nothing while they only look. The server knows who it is from the login, and the database drops every name that is not on its list or not open yet. It keeps one row per friend, day, and phone or PC, and deletes it after 90 days. The admin's Analytics page shows this by name, with the steps each friend has done. A step is remembered apart from the guess or vote behind it. Otherwise, when someone leaves and the guesses of them go, the page would show who had guessed them.

**Someone leaves after the draw.** Their data is deleted at once. The person who was buying for them takes over the leaver's match, and gets an email. If the leaver and someone else had to buy for each other, two people's matches change instead. Everyone else's stays the same. If no fix respects the rules, the admin gets an email to draw again.

**The daily check.** Every day at 08:00 UTC (10:00 in Greece in winter, 11:00 in summer) the server checks that the database and Google login answer. If they don't, it waits a minute and tries again, then emails the admin once a day until they work.

**Emails.** Each email is a row in the database: waiting, sent or failed. Only one request can take a row, and Resend also recognizes repeats for 24 hours, so pressing "Send again" twice does not email anyone twice. One rare exception: Resend's answer gets lost, and then a day passes or someone changes their name before the retry. If sending fails, the draw still counts and the Draw tab shows who was not emailed. Press "Send again" there. If you don't, the daily check tries again by itself. Replies to these emails go nowhere.

## Who can see what

| | Friend | Admin, on the site | Owner of the Supabase account |
|---|---|---|---|
| Names and animals | Everyone in their draw, once they open their match | Everyone | Everyone |
| Email addresses | Only their own, in their Google account | Everyone | Everyone |
| Matches | Only their own | Hidden. [The secret sauce](../README.md#the-small-print) has the details | Everything |
| Guesses | Only their own | Hidden. Only that one was made | Everything |
| Visits and steps | Nothing, not even their own | Everyone's | Everything |
| Group password | Whoever was given it | Can change it, cannot read it | Cannot read it |

The database enforces the friend column by itself. A friend who found a way to ask it directly would still get only their own rows, and the names in their draw.

## Limits

### Ours

| Limit | Value | What people notice |
|---|---|---|
| Wrong passwords | 5 per internet connection | A 15-minute wait. **Friends on the same Wi-Fi share the 5 tries** |
| Wrong passwords, everyone together | 100 in an hour | Nobody can join until it drops. This stops attacks from many places. People with an account can still log in |
| Requests | About 120 a minute per internet connection | "That was a bit fast." An open waiting page uses 4 a minute, so about 25 phones on one Wi-Fi can reach it |
| Group size | At least 3 people. Most rules are fine, but in a group of 12 or more, blocking over half of all pairs can make it refuse a draw that was possible | A message that says what to remove |
| Adding someone after the draw | Not built | Draw again, and everyone gets a new match and an email |

### Resend (emails)

| Limit | Value | For us |
|---|---|---|
| Per day | **100 emails**, resets at midnight UTC (02:00 in Greece in winter) | **The tightest limit.** One draw sends one email per person. With 20 people, that is 5 draws in a day |
| Per month | 3,000 | Plenty |
| Over the limit | Refused, not delayed | The admin sees "email not sent" and can send again the next day |
| One request | 100 emails | A group over 100 would need "Send again" for the rest |
| Email history | 30 days | Enough to look into a problem |

"Sent" means Resend accepted the email. The site cannot tell whether it landed in spam. The address is new, so some first emails may.

### Cloudflare (site and server)

| Limit | Value | For us |
|---|---|---|
| Server requests | 100,000 a day | One waiting page open all day uses about 5,800. Pages in the background stop asking |
| Pages, pictures and fonts | Free and unlimited | |
| Counting visits | Uses the same 100,000 | About 10 requests a day per friend, each one small write in the database. Even 30 friends make about 300 |
| Computing time | 10 ms per request | Measured only on this computer. A draw with impossible rules is the heaviest job |
| Calls to other services | 50 per request | We use fewer than 15 |
| Logs | Up to 7 days | |
| Turnstile | Unlimited checks | |

Cloudflare's "Bot Fight Mode" stays **off**. On the free plan it covers the whole domain with no exceptions, and it could block email apps from loading our pictures.

### Supabase (logins and data)

| Limit | Value | For us |
|---|---|---|
| Sleep | **Pauses after about 7 quiet days** | **The most likely surprise.** Nobody can log in until you press Restore in its dashboard. The data stays. You can restore it for up to a year |
| Backups | None | A deleted person or draw cannot be brought back |
| People | 50,000 a month | Plenty |
| Database | 500 MB | We use a tiny part |
| Logins | 150 per 5 minutes per internet connection, 30 at once | Fine for a group |
| Logs | 1 day | |

### Google (login)

- The app is in testing mode until you press **Publish app**. Wait until the site and its privacy page are online.
- We ask only for the name and email. Google's rules for apps like that are light: its page says no 7-day expiry applies.
- Google does not allow logging in inside Instagram, Messenger and similar apps. The site spots most of them and tells people to open Safari or Chrome.

### Phones and browsers

Current iPhones, Android phones and PCs. An iPhone needs iOS 15.4 or newer. The site needs JavaScript and an internet connection.

## If something breaks

| What | What people see | What to do |
|---|---|---|
| Supabase is paused | "Something broke on our side" | The daily check emails you. Press Restore in the Supabase dashboard |
| Resend is down or over its limit | The draw works, and the admin sees "email not sent" | Press "Send again" later |
| Google login is down | New logins fail. People already logged in are fine | Wait |
| Cloudflare is down, or over its daily limit | The site does not answer | Wait. The daily limit resets at 02:00 in Greece |
| A friend lost their login | They log in with Google again | If that fails too, see [the secret sauce](../README.md#the-small-print) |
| The group password got out | Strangers can ask to join, but see nothing until approved | Change it in the People tab |

## Where things are kept

- **Code:** the private GitHub repo. `web/` is the site, `server/` the server, `src/draw.ts` the draw, and `supabase/migrations/` the database.
- **Secret keys:** in Cloudflare, set once when the site goes online. Never in the code.
- **Group password:** scrambled in the database. Nobody can read it back.
- **Personal data:** name, email, Google account number, animal, language, who buys for whom, guesses, visits and steps. "Delete my account" removes it from our database at once. Resend keeps its copy of sent emails for 30 days, and services may keep short technical logs.

## Not proven yet

These need the real site, real phones or real inboxes:

- Safari in the automatic tests. They use only Chrome's engine. The owner confirmed the site works on an iPhone
- How the emails look in Apple Mail. In Gmail they land in the Primary tab
- The 10 ms limit on Cloudflare itself
- The daily check warning about a real pause. It was tested with a stand-in
