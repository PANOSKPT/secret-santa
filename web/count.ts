// Which screens someone opens, for the admin's Analytics page. The browser sends only names, and the server decides whose they
// are, from the login. It must never slow or break the site: a few small requests a minute at most, and problems stay silent.

/** Screens that count, and the name each one goes by. Anything else is never sent, such as the admin's pages. */
const names: Record<string, string> = {
  waiting: 'home',
  curtain: 'home',
  match: 'match',
  // Not counted apart: someone picks again when the person they guessed leaves, so its number could give a guess away.
  guess: 'match',
  settings: 'settings',
  updates: 'updates',
}
const WAIT_MS = 15_000
const AWAY_MS = 30 * 60 * 1000

let queue: string[] = []
let timer: ReturnType<typeof setTimeout> | undefined
/** When the last few were sent. */
let sent: number[] = []
/** What is on the screen, if it counts, and when something last counted. */
let here: string | undefined
let last = 0

/** Counts one name. The pages the server hands out bring their own. */
export function seen(name: string) {
  last = Date.now()
  if (queue.length < 50) queue.push(name)
  timer ??= setTimeout(send, WAIT_MS)
}

/** A screen came on. Only a change counts, not the same one drawn again. */
export function arrived(screen: string) {
  // From the server. Whoever opens it says what it counts as, and the admin's never do.
  if (screen === 'page') return
  // Logged out. What waits was theirs, and the next login may be someone else.
  if (screen === 'password') queue = []
  const name = Object.hasOwn(names, screen) ? names[screen] : undefined
  if (name && name !== here) seen(name)
  here = name
}

function send() {
  clearTimeout(timer)
  timer = undefined
  if (!queue.length) return
  sent = sent.filter((at) => at > Date.now() - 60_000)
  if (sent.length >= 4) {
    timer = setTimeout(send, WAIT_MS)
    return
  }
  sent.push(Date.now())
  try {
    // A beacon also goes out while the page closes, and nothing waits for its answer.
    navigator.sendBeacon('/api/seen', JSON.stringify({ seen: queue }))
  } catch {
    // Not counted, then.
  }
  queue = []
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) send()
  // Phones keep the page open for days, so coming back to it is a visit too.
  else if (here && Date.now() - last > AWAY_MS) seen(here)
})
