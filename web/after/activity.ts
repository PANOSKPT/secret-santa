// The admin's Analytics page: who has done which step, who was here, and the story at the end once it is open.
// The server hands it out only to the admin, because its words name things that open later.
// It shows that someone guessed or voted, never what. A number that could give a match or a guess away has no place here.
import type { Animal } from '../api.ts'
import type { Html } from '../ui.ts'
import type { Kit } from './kit.ts'

type Step = 'opened' | 'guessed' | 'said' | 'voted' | 'started' | 'finished' | 'shared' | 'saved'
const SCREENS = ['home', 'match', 'settings', 'updates'] as const
type Friend = {
  id: string
  name: string
  animal: Animal | null
  inDraw: boolean
  done: Step[]
  lastAt: string | null
  /** The days they came, such as 2026-12-24. */
  days: string[]
  used: Record<'phone' | 'pc' | (typeof SCREENS)[number], number>
}
export type Activity = {
  step: 'drawn' | 'gifts' | 'wrapped' | null
  today: string
  /** The first day that is still kept, or null when nobody came yet. */
  since: string | null
  visits: Record<string, number>
  people: Friend[]
}

/** The steps that are open in each part of the draw. */
const OPEN: Record<'drawn' | 'gifts' | 'wrapped', Step[]> = {
  drawn: ['opened', 'guessed'],
  gifts: ['opened', 'guessed', 'said'],
  wrapped: ['opened', 'guessed', 'said', 'voted'],
}
const STORY: Step[] = ['started', 'finished', 'shared', 'saved']
/** How many days the paw prints and the bars go back. */
const DAYS = 14

const words = {
  en: {
    steps: 'Steps',
    step: {
      opened: 'Opened their match', guessed: 'Made a guess', said: 'Said what they got', voted: 'Voted',
      started: 'Started it', finished: 'Finished it', shared: 'Tapped Share', saved: 'Tapped Save',
    },
    of: (n: number, all: number) => `${n} of ${all}`,
    notYet: (names: string) => `Not yet: ${names}`,
    did: (names: string) => names,
    everyone: 'Everyone!',
    nobody: 'Nobody yet.',
    noDraw: 'The steps start with the draw.',
    guessSecret: 'What someone guessed stays with them.',
    story: 'Wrapped',
    here: 'Who came by',
    hereToday: (n: number) => (n === 0 ? 'Nobody today yet.' : `${n} ${n === 1 ? 'friend' : 'friends'} today.`),
    paws: (n: number) => (n === 1 ? 'A paw print is a day they came.' : `A paw print is a day they came, over the last ${n} days.`),
    cameOn: (n: number, of: number) => `Came on ${n} of the last ${of} days`,
    last: (day: string) => `Last here ${day}`,
    todayAt: (time: string) => `today at ${time}`,
    yesterday: 'yesterday',
    on: (day: string) => `on ${day}`,
    never: 'Not here since counting began',
    visits: 'Visits per day',
    onPhone: 'Visits on a phone',
    onPc: 'Visits on a PC',
    screens: 'Most used screens',
    screen: { home: 'First screen', match: 'Their match', settings: 'Settings', updates: 'What’s new' },
    emptyTitle: 'No paw prints yet',
    empty: 'Friends show up here from their next visit.',
    since: (day: string) => `Counted since ${day}.`,
    kept: 'Visits are deleted after 90 days, and someone who leaves takes theirs along. Your own time in these admin pages is never counted.',
  },
  el: {
    steps: 'Βήματα',
    step: {
      opened: 'Άνοιξαν το χαρτάκι', guessed: 'Μάντεψαν', said: 'Είπαν τι πήραν', voted: 'Ψήφισαν',
      started: 'Το ξεκίνησαν', finished: 'Το είδαν όλο', shared: 'Πάτησαν Κοινοποίηση', saved: 'Πάτησαν Αποθήκευση',
    },
    of: (n: number, all: number) => `${n} από ${all}`,
    notYet: (names: string) => `Όχι ακόμα: ${names}`,
    did: (names: string) => names,
    everyone: 'Όλοι!',
    nobody: 'Κανείς ακόμα.',
    noDraw: 'Τα βήματα ξεκινούν με την κλήρωση.',
    guessSecret: 'Το τι μάντεψε κάθε άτομο μένει δικό του.',
    story: 'Wrapped',
    here: 'Ποιοι πέρασαν',
    hereToday: (n: number) => (n === 0 ? 'Κανείς σήμερα ακόμα.' : `${n} ${n === 1 ? 'άτομο' : 'άτομα'} σήμερα.`),
    paws: (n: number) => (n === 1 ? 'Κάθε πατουσίτσα είναι μια μέρα που ήρθαν.' : `Κάθε πατουσίτσα είναι μια μέρα που ήρθαν, για τις τελευταίες ${n} μέρες.`),
    cameOn: (n: number, of: number) => `Μέρες που ήρθε: ${n} από τις τελευταίες ${of}`,
    last: (day: string) => `Τελευταία φορά ${day}`,
    todayAt: (time: string) => `σήμερα στις ${time}`,
    yesterday: 'χθες',
    on: (day: string) => `στις ${day}`,
    never: 'Δεν έχει έρθει από τότε που μετράμε',
    visits: 'Επισκέψεις ανά μέρα',
    onPhone: 'Επισκέψεις από κινητό',
    onPc: 'Επισκέψεις από υπολογιστή',
    screens: 'Οθόνες που ανοίγουν πιο πολύ',
    screen: { home: 'Αρχική οθόνη', match: 'Το χαρτάκι τους', settings: 'Ρυθμίσεις', updates: 'Τα νέα' },
    emptyTitle: 'Καμία πατουσίτσα ακόμα',
    empty: 'Οι φίλοι θα εμφανιστούν εδώ από την επόμενη επίσκεψή τους.',
    since: (day: string) => `Μετράμε από τις ${day}.`,
    kept: 'Οι επισκέψεις σβήνονται μετά από 90 μέρες, και όποιος φεύγει παίρνει μαζί του τις δικές του. Ο χρόνος σου σε αυτές τις σελίδες διαχείρισης δεν μετριέται ποτέ.',
  },
}

const style = `
.a-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 34px; }
.a-page h2 { font-size: 28px; }
.a-page p { max-width: 34em; }
.a-page [hidden] { display: none; }
.a-line { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.a-line h3 { margin: 0; font: 700 19px/1.2 var(--text); }
.a-line b { flex: none; font: 800 24px/1 var(--display); font-variant-numeric: tabular-nums; }
.a-steps { display: grid; grid-template-columns: minmax(0, 1fr); gap: 26px; margin-top: 16px; }
.a-under { margin-top: 8px; font-size: 15px; line-height: 1.35; color: #57526a; overflow-wrap: anywhere; }
.a-all { color: var(--ink); font-weight: 700; }
/* Everyone on the snow line: who did it stands on the left, who did not sleeps on the right. */
.a-snow { display: flex; flex-wrap: wrap; justify-content: space-between; margin-top: 4px; background: repeating-linear-gradient(#0000 0 51px, var(--ink) 51px 54px); clip-path: inset(1px -9px -9px); } /* zoomed, the line repeats at the very top */
.a-snow > span { display: flex; flex-wrap: wrap; }
.a-snow .sprite { --s: 1; height: 54px; margin-inline: -3px; animation: none; }
.a-snow .none { width: 42px; height: 54px; display: grid; place-items: end center; padding-bottom: 5px; }
.a-snow .none::after { content: ""; width: 20px; height: 20px; border: 2px solid var(--ink); border-radius: 50%; background: #fff; }
.a-asleep { margin-left: auto; opacity: .5; }
.a-two { display: grid; grid-template-columns: minmax(0, 1fr); gap: 34px; }
.a-bars { display: flex; align-items: flex-end; gap: 4px; height: 150px; margin-top: 14px; border-bottom: 3px solid var(--ink); }
.a-bars li { flex: 1; max-width: 56px; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; height: 100%; text-align: center; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
.a-bars i { display: block; height: calc(var(--h) * 1.2px); border: 2px solid var(--ink); border-bottom: 0; border-radius: 7px 7px 0 0; background: #fff; }
.a-bars li:last-child i { background: var(--sky); }
.a-page .a-ends { display: flex; max-width: none; justify-content: space-between; margin-top: 6px; font-size: 14px; font-weight: 600; color: #57526a; }
.a-used { display: grid; gap: 14px; margin-top: 14px; }
.a-used .a-line { font-weight: 700; }
.a-used i { display: block; height: 16px; margin-top: 5px; width: max(12px, var(--w)); border: 2px solid var(--ink); border-radius: 8px; background: var(--sky); }
.a-friends { margin-top: 14px; }
.a-friends > li { align-items: flex-start; }
.a-friends details, .a-friends .a-row { flex: 1; min-width: 0; }
.a-row { display: grid; grid-template-columns: 44px minmax(0, 1fr) 24px; align-items: center; gap: 8px 12px; list-style: none; }
.a-row::-webkit-details-marker { display: none; }
summary.a-row { cursor: pointer; border-radius: 12px; }
summary.a-row::after { content: ""; grid-area: 1 / 3; width: 18px; height: 18px; background: var(--down) center / 18px no-repeat; }
details[open] > summary.a-row::after { rotate: 180deg; }
.a-paws { grid-column: 1 / -1; display: flex; }
.a-paws > i { flex: 0 0 calc(100% / ${DAYS}); display: grid; place-items: center; height: 20px; }
.a-paws > i:not(.on)::after { content: ""; width: 4px; height: 4px; background: #b9b5c6; }
.a-away .face { opacity: .45; }
.a-more { display: grid; gap: 4px; margin: 10px 0 6px; padding: 12px 14px; border: 2px solid var(--ink); border-radius: 18px; font-size: 15px; font-weight: 600; }
.a-more div { display: flex; justify-content: space-between; gap: 12px; }
.a-more dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
.a-empty { display: grid; justify-items: center; gap: 6px; margin-top: 14px; padding: 8px 20px 20px; border: var(--line); border-radius: 28px; text-align: center; }
.a-empty .sprite { --s: 3; }
.a-foot { font-size: 15px; color: #57526a; }
@media (min-width: 700px) {
  .a-page { gap: 46px; }
  .a-steps { grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 30px 48px; }
  .a-steps:has(> :nth-child(4)) { grid-template-columns: 1fr 1fr; }
  .a-steps > div { max-width: 600px; }
  .a-two { grid-template-columns: 1fr 1fr; gap: 48px; }
  .a-friends { row-gap: 0; }
}
@media (hover: hover) { summary.a-row:hover .who { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; } .a-row:hover small { text-decoration: none; display: inline-block; } }
`

/** The last days, oldest first, and never from before the first one that counts. */
export function lastDays(today: string, since: string) {
  const days: string[] = []
  const day = new Date(`${today}T12:00Z`)
  while (days.length < DAYS) {
    const name = day.toISOString().slice(0, 10)
    if (name < since) break
    days.unshift(name)
    day.setUTCDate(day.getUTCDate() - 1)
  }
  return days
}

export function body(kit: Kit, { step, today, since, visits, people }: Activity): Html {
  const { html, sprite, face } = kit
  const w = words[kit.language()]
  const raw = (text: string) => html(Object.assign([text], { raw: [text] }))
  const locale = kit.language() === 'el' ? 'el' : 'en-GB'
  const dayName = (day: string, month: 'long' | 'short' = 'long') => new Intl.DateTimeFormat(locale, { day: 'numeric', month, timeZone: 'UTC' }).format(new Date(`${day}T12:00Z`))
  const names = (friends: Friend[]) => friends.map((p) => p.name).join(', ')
  const players = people.filter((p) => p.inDraw)

  /** The animals on the snow line. The words under it say the same, by name. */
  const stand = (friend: Friend, mood: 'excited' | 'sleepy') => (friend.animal ? sprite(friend.animal, mood) : html`<i class="none"></i>`)
  const line = (name: Step) => {
    const did = players.filter((p) => p.done.includes(name))
    const left = players.filter((p) => !p.done.includes(name))
    // Nobody has to share or save, so for those it says who did.
    const optional = name === 'shared' || name === 'saved'
    const under = did.length === 0 ? w.nobody : left.length === 0 ? w.everyone : optional ? w.did(names(did)) : w.notYet(names(left))
    return html`<div><div class="a-line"><h3>${w.step[name]}</h3><b>${w.of(did.length, players.length)}</b></div>
      <div class="a-snow" aria-hidden="true"><span>${did.map((p) => stand(p, 'excited'))}</span><span class="a-asleep">${left.map((p) => stand(p, 'sleepy'))}</span></div>
      <p class="a-under ${left.length === 0 && 'a-all'}">${under}</p></div>`
  }
  const steps = html`<section><h2>${w.steps}</h2>${step ? html`<div class="a-steps">${OPEN[step].map(line)}</div>` : html`<p>${w.noDraw}</p>`}</section>
    ${step === 'wrapped' && html`<section><h2>${w.story}</h2><div class="a-steps">${STORY.map(line)}</div></section>`}`

  const days = since ? lastDays(today, since) : []
  const when = (friend: Friend) => {
    const at = new Date(friend.lastAt!)
    const day = friend.days.reduce((a, b) => (a > b ? a : b))
    const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Athens' }).format(at)
    const yesterday = lastDays(today, '')[DAYS - 2]
    return w.last(day === today ? w.todayAt(time) : day === yesterday ? w.yesterday : w.on(dayName(day)))
  }
  const paw = raw('<svg width="18" height="18" viewBox="0 0 9 9" shape-rendering="crispEdges" fill="currentColor"><path d="M2 0h2v2h-2zM5 0h2v2h-2zM0 3h2v2h-2zM7 3h2v2h-2zM3 3h3v1h1v1h1v3h-2v-1h-3v1h-2v-3h1v-1h1z"/></svg>')
  const row = (friend: Friend) => html`${face(friend.animal, friend.lastAt ? 'idle still' : 'sad still')}<span class="who">${friend.name}<small>${friend.lastAt ? when(friend) : w.never}</small></span>`
  const friendRow = (friend: Friend) => {
    if (!friend.lastAt) return html`<li><div class="a-row a-away">${row(friend)}</div></li>`
    const came = days.filter((day) => friend.days.includes(day)).length
    const more = [[w.onPhone, friend.used.phone], [w.onPc, friend.used.pc], ...SCREENS.map((name) => [w.screen[name], friend.used[name]] as const)] as const
    return html`<li><details><summary class="a-row">${row(friend)}
      <span class="a-paws" role="img" aria-label="${w.cameOn(came, days.length)}">${days.map((day) => (friend.days.includes(day) ? html`<i class="on">${paw}</i>` : html`<i></i>`))}</span></summary>
      <dl class="a-more">${more.map(([name, n]) => html`<div><dt>${name}</dt><dd>${n}</dd></div>`)}</dl></details></li>`
  }
  const latest = [...people].sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''))
  const cameToday = people.filter((p) => p.days.includes(today)).length

  const most = Math.max(1, ...days.map((day) => visits[day] ?? 0))
  const bars = html`<section><h2>${w.visits}</h2><ol class="a-bars" role="list">${days.map((day) => {
    const n = visits[day] ?? 0
    return html`<li><span class="sr">${dayName(day)}: </span>${n}<i style="--h:${Math.round((n / most) * 100)}" ${n === 0 && html`hidden`}></i></li>`
  })}</ol><p class="a-ends" aria-hidden="true">${days.length > 1 && html`<span>${dayName(days[0]!, 'short')}</span>`}<span>${dayName(today, 'short')}</span></p></section>`
  const totals = SCREENS.map((name) => [name, people.reduce((sum, p) => sum + p.used[name], 0)] as const).sort((a, b) => b[1] - a[1])
  const screens = html`<section><h2>${w.screens}</h2><ol class="a-used" role="list">${totals.map(([name, n]) =>
    html`<li><div class="a-line"><span>${w.screen[name]}</span><span>${n}</span></div><i style="--w:${(n / Math.max(1, totals[0]![1])) * 100}%" ${n === 0 && html`hidden`}></i></li>`)}</ol></section>`

  const activity = since
    ? html`<section><h2>${w.here}</h2><p>${w.hereToday(cameToday)} ${w.paws(days.length)}</p><ul class="rows a-friends">${latest.map(friendRow)}</ul></section>
      <div class="a-two">${bars}${screens}</div>`
    : html`<section><h2>${w.here}</h2><div class="a-empty">${sprite('owl', 'sleepy')}<h3>${w.emptyTitle}</h3><p>${w.empty}</p></div></section>`

  return html`<style>${raw(style)}</style><div class="a-page">${steps}${activity}
    <p class="a-foot">${since && w.since(dayName(since))} ${step && w.guessSecret} ${w.kept}</p></div>`
}
