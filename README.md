<!-- The first source has no space in "scheme:dark" on purpose. With one, GitHub shows the phone banner on PCs to people who picked its dark theme. -->
<p>
  <picture>
    <source media="(max-width: 600px) and (prefers-color-scheme:dark)" srcset="docs/readme/banner-night-phone.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-night.svg">
    <source media="(max-width: 600px)" srcset="docs/readme/banner-day-phone.svg">
    <img src="docs/readme/banner-day.svg" width="100%" alt="Secret Santa. A pixel reindeer, cat, penguin, fox, owl, bunny and bear in winter hats stand in the snow.">
  </picture>
</p>

**A Secret Santa draw for friends who can't all be in the same room.** Everyone gets their match privately, on their own phone.

It lives at [santa.mphkamelathos.gr](https://santa.mphkamelathos.gr). It's for invited friends only, and it's still being tested.

## How it works

<p>
  <img src="docs/readme/step-1-join.svg" width="112" align="left" alt="The penguin waits in the snow.">
  <br>
  <b>1. Get in</b><br>
  Open the invite link, or type the group password. Then log in with Google.
</p>
<br clear="left">
<p>
  <img src="docs/readme/step-2-pick.svg" width="112" align="left" alt="The cat jumps for joy.">
  <br>
  <b>2. Pick an animal</b><br>
  Tap the gift and pick from seven: cat, reindeer, penguin, bear, fox, owl or bunny. Add your name, and the admin lets you in.
</p>
<br clear="left">
<p>
  <img src="docs/readme/step-3-wait.svg" width="112" align="left" alt="The reindeer sleeps under a night sky.">
  <br>
  <b>3. Sleep well</b><br>
  The names stay in the hat until the draw. You get an email when it's time.
</p>
<br clear="left">
<p>
  <img src="docs/readme/step-4-open.svg" width="112" align="left" alt="The bear cheers next to a present.">
  <br>
  <b>4. Lift the curtain</b><br>
  Swipe up to see who you're buying for. Friends only ever see their own match.
</p>
<br clear="left">

## A look inside

Every screen is a small snowy scene, in English and Greek.

<p>
  <picture>
    <source media="(max-width: 600px)" srcset="docs/readme/phones-phone.png">
    <img src="docs/readme/phones.png" width="100%" alt="Four phone screens. A fox cheers after being picked, in Greek. Names are still in the hat, with four sleeping animals. Your match is ready, in Greek. You're buying for Lucy, with a cheering reindeer and a present.">
  </picture>
</p>

On a PC, the same scenes fill the window. The admin gets a few extra pages to let people in and run the draw.

<p>
  <picture>
    <source media="(max-width: 600px)" srcset="docs/readme/pc-phone.png">
    <img src="docs/readme/pc.png" width="100%" alt="Two PC screens. You're buying for Tom, with a big cheering bear. The admin's draw page in Greek, with nine people switched on.">
  </picture>
</p>

The emails match. They never say who your match is, because emails show on lock screens.

<p align="center">
  <img src="docs/readme/emails.png" width="500" alt="Two emails that say your match is ready, in English with the cat and in Greek with the reindeer.">
</p>

## The small print

- **Nobody draws themselves.**
- **Someone leaves after the draw?** The gap is fixed automatically, and the people it affects get an email. If no fix fits the rules, the admin is asked to draw again.
- **No budgets and no wishlists.** Just a name.
- **Something new on the site?** A small card says so once, and an email can too. Each update has its own link to share, with its own preview.

<details>
<summary><b>The secret sauce</b></summary>

<br>

**Pairs.** The admin can keep two people apart, or say one person buys for another. One rule each way makes two people draw each other.

**How the draw works.** Everyone goes into one random loop, where each person buys for the next, and a “buys for” rule keeps those two side by side. Two people who buy for each other make a loop of their own. That's why nobody gets themselves.

**What the admin can do.** Matches are hidden from the admin too. For emergencies, like someone losing their account, the admin can open the full list. The site doesn't tell anyone when that happens, so pick an admin you trust.

</details>

## Built with

| Part | Made with |
|---|---|
| **The site** | TypeScript and [Vite](https://vite.dev), with no framework |
| **The server** | One small [Cloudflare](https://workers.cloudflare.com) Worker, with Turnstile to keep bots out |
| **Login and data** | Google and [Supabase](https://supabase.com) |
| **Emails** | [Resend](https://resend.com) |
| **The animals** | Drawn as text in [`art.mjs`](design/sprites/art.mjs), and turned into pictures by [a script](design/sprites/build.mjs) |

## Run it

For a quick look, open [`design/a/index.html`](design/a/index.html) in a browser. It's the design prototype, with made-up people and no setup.

For the code, use Node.js 24:

```sh
npm install
npm run check   # types
npm test        # draw, database, server
npm run build   # puts the site in dist/
```

This one clicks through the real site in a browser, in about 100 seconds:

```sh
BROWSER=/path/to/chrome npm run test:browser
```

The tests use stand-ins for Google, Supabase and Resend, so they need no accounts and email nobody. To put the site online, follow [`server/README.md`](server/README.md).

## Find out more

- [How it all works](docs/OVERVIEW.md), and the limits of each service
- [The design](design/README.md): colors, fonts and animals
- [The build plan](PLAN.md)
- [The project bible](BIBLE.md): decisions, and where things stand

## Made with AI

Most of the code and design was made with [Claude](https://claude.com), directed by the owner.

<p>
  <img src="design/sprites/cat-idle.gif" width="72" alt="Cat">
  <img src="design/sprites/reindeer-idle.gif" width="72" alt="Reindeer">
  <img src="design/sprites/penguin-idle.gif" width="72" alt="Penguin">
  <img src="design/sprites/bear-idle.gif" width="72" alt="Bear">
  <img src="design/sprites/fox-idle.gif" width="72" alt="Fox">
  <img src="design/sprites/owl-idle.gif" width="72" alt="Owl">
  <img src="design/sprites/bunny-idle.gif" width="72" alt="Bunny">
</p>
