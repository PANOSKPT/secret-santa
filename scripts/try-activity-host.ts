// The admin's pages in the try file: the real screens and the real Analytics script, with made-up friends and no server.
import css from '../web/site.css?inline'
import type { Activity } from '../web/after/activity.ts'
import type { Language } from '../web/words.ts'

declare global {
  /** The page's own script, as the site's build makes it. scripts/try-activity.ts puts it here. */
  var tryPage: string
}
type Friend = Activity['people'][number]

document.head.append(Object.assign(document.createElement('style'), { textContent: css }))
globalThis.setLanguage = (lang: Language) => void (document.documentElement.lang = lang)
// #wrapped.el opens the made-up state "wrapped" in Greek.
const [state = 'drawn', lang = 'en'] = location.hash.slice(1).split('.')
setLanguage(lang as Language)

const DAY = 24 * 60 * 60 * 1000
const dayBefore = (n: number) => new Date(Date.now() - n * DAY).toLocaleDateString('sv', { timeZone: 'Europe/Athens' })
/** Name, animal, days ago they came, steps, and visits on a phone and a PC. */
const cast: [string, Friend['animal'], number[], Friend['done'], number, number][] = [
  ['Alex', 'cat', [0, 1, 2, 3, 5, 6, 8, 9, 12], ['opened', 'guessed', 'said', 'voted', 'started', 'finished', 'shared'], 14, 6],
  ['Maya', 'penguin', [0, 2, 3, 7, 10], ['opened', 'guessed', 'said', 'voted', 'started', 'finished', 'shared', 'saved'], 9, 0],
  ['Tom', 'bear', [1, 6, 7], ['opened', 'said', 'started'], 1, 3],
  ['Elena', 'reindeer', [0, 1, 4, 5, 11], ['opened', 'guessed', 'said', 'voted', 'started', 'finished'], 8, 0],
  ['Γιάννης', 'bunny', [], [], 0, 0],
  ['Lucy', 'owl', [3, 4, 9], ['opened', 'guessed'], 4, 0],
]
const isNew = state === 'new'
const people: Friend[] = cast.map(([name, animal, ago, done, phone, pc], i) => ({
  id: `f${i}`, name, animal, inDraw: true, done: isNew ? done.filter((s) => s === 'opened') : done,
  lastAt: ago.length && !isNew ? new Date(Date.now() - ago[0]! * DAY).toISOString() : null,
  days: isNew ? [] : ago.map(dayBefore),
  used: isNew ? { phone: 0, pc: 0, home: 0, match: 0, settings: 0, updates: 0 } : { phone, pc, home: (phone + pc) * 2, match: phone + pc, settings: i, updates: Math.ceil(phone / 4) },
}))
const visits: Record<string, number> = {}
for (const friend of people) for (const day of friend.days) visits[day] = (visits[day] ?? 0) + 1 + (friend.name.length % 2)
const step = isNew ? 'drawn' : (state as Activity['step'])
const open: Friend['done'] = step === 'drawn' ? ['opened', 'guessed'] : step === 'gifts' ? ['opened', 'guessed', 'said'] : ['opened', 'guessed', 'said', 'voted', 'started', 'finished', 'shared', 'saved']
const replies: Record<string, unknown> = {
  '/api/me': { id: 'f0', name: 'Alex', animal: 'cat', language: lang, status: 'approved', isAdmin: true, match: 'opened' },
  '/api/admin': { people: people.map(({ id, name, animal }) => ({ id, name, animal, email: `${id}@example.com`, status: 'approved', isAdmin: id === 'f0', match: 'opened', notEmailed: false })), rules: [], draw: { drawnAt: new Date().toISOString(), needsRedraw: false } },
  '/api/admin/activity': {
    page: URL.createObjectURL(new Blob([tryPage], { type: 'text/javascript' })),
    step, today: dayBefore(0), since: isNew ? null : dayBefore(20), visits,
    people: people.map((p) => ({ ...p, done: p.done.filter((s) => open.includes(s)) })),
  } satisfies Activity & { page: string },
}
globalThis.fetch = async (path) => Response.json(replies[String(path)] ?? { error: 'offline' }, { status: replies[String(path)] ? 200 : 503 })

const ui = await import('../web/ui.ts')
ui.state.me = replies['/api/me'] as NonNullable<typeof ui.state.me>
await import('../web/admin.ts')
const tab = document.createElement('button')
tab.dataset.id = 'activity'
await ui.actions.tab!(tab)
