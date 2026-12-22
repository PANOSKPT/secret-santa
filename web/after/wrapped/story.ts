// What one person's story says, worked out from the server's answer alone. Nothing here draws: slides.ts does.
import type { Animal } from '../../api.ts'

export type Person = { id: string; name: string; animal: Animal | null }

/** The answer of GET /api/wrapped, from my_story() in the database. */
export type Story = {
  me: string
  /** Everyone still here, by name. */
  people: Person[]
  /** Everyone who was in the draw when the gifts were given, also those who left since. */
  total: number
  /** Who arrived up to you, in order. You are last. */
  arrived: string[] | null
  /** Seconds from the draw to opening your match, if you opened the one you were first given. */
  opened: number | null
  fastest: { id: string; seconds: number } | null
  /** Who you bought for and who bought for you, while they are still here. */
  match: string | null
  santa: string | null
  guess: string | null
  guesses: { all: number; right: number } | null
  gifts: { id: string; got: string }[]
  thanks: string | null
  vote: string | null
  /** Only once you have voted. */
  votes: Record<string, number> | null
}

/** Someone in a scene. null is a friend who left, and a snowman stands in their place. */
export type Figure = Person | null
export type Placed = { who: Figure; x: number; y: number; px: number; py: number; back: boolean }
/** Everyone together. Rows that would not fit show some of them, and `hidden` says how many more there are. */
export type Crowd = { placed: Placed[]; hidden: number; many: boolean; sign: { x: number; y: number; px: number; py: number } | null }
export type Stat = { kind: 'arrival'; rank: number } | { kind: 'opening'; seconds: number } | { kind: 'animal'; animal: Animal; count: number }

export type Slide =
  | { kind: 'cover'; total: number; crowd: Crowd }
  | { kind: 'arrival'; rank: number; before: { who: Person; rank: number }[] }
  | { kind: 'opening'; seconds: number; fastest: 'you' | { who: Figure; seconds: number } }
  | { kind: 'animals'; animal: Animal; mine: Person[]; rest: { animal: Animal; count: number; who: Person }[]; others: 'ones' | 'mixed' | 'none' }
  | { kind: 'guesses'; santa: Figure; guess: Person | null; count: { all: number; right: number }; each: boolean }
  | { kind: 'gifts' }
  | { kind: 'thanks'; from: Person; text: string; again: boolean }
  | { kind: 'ending'; total: number; crowd: Crowd }
  | { kind: 'share'; stats: Stat[] }

export type Kind = Slide['kind']

/** The most animals a crowd shows. Two rows of six still leave each of them clear on a 320 px phone. */
export const CROWD_MOST = 12
/** From this many on, the crowd stands smaller. */
export const CROWD_SMALL = 9

/** The slides this person gets, in order. A slide with nothing to say is left out, so the progress marks count only these. */
export function plan(story: Story): Slide[] {
  const byId = new Map(story.people.map((p) => [p.id, p]))
  const me = byId.get(story.me) ?? { id: story.me, name: '', animal: null }
  const others = story.people.filter((p) => p.id !== me.id)
  const alone = others.length === 0
  const left = Math.max(0, story.total - story.people.length)
  const everyone = [...others, ...Array<Figure>(left).fill(null)]
  const slides: Slide[] = [{ kind: 'cover', total: story.total, crowd: crowd(me, everyone, 'cover') }]

  const arrived = story.arrived ?? []
  const rank = arrived.length
  if (!alone && rank > 0) {
    const before = arrived.slice(0, -1).map((id, i) => ({ who: byId.get(id)!, rank: i + 1 })).filter((b) => b.who).slice(-2)
    slides.push({ kind: 'arrival', rank, before })
  }

  if (story.opened !== null) {
    const { fastest } = story
    slides.push({
      kind: 'opening',
      seconds: story.opened,
      fastest: !fastest || fastest.id === me.id ? 'you' : { who: byId.get(fastest.id) ?? null, seconds: fastest.seconds },
    })
  }

  const kindOf = me.animal
  const mine = others.filter((p) => kindOf && p.animal === kindOf)
  const rest = kindsOf(others.filter((p) => p.animal && p.animal !== kindOf))
  if (!alone && kindOf) {
    slides.push({ kind: 'animals', animal: kindOf, mine, rest, others: rest.length === 0 ? 'none' : rest.every((k) => k.count === 1) ? 'ones' : 'mixed' })
  }

  const santa = (story.santa && byId.get(story.santa)) || null
  const guess = (story.guess && byId.get(story.guess)) || null
  // Only the two who had each other get this version, and only while both are still here.
  const each = santa !== null && story.santa === story.match
  slides.push({ kind: 'guesses', santa, guess, count: story.guesses ?? { all: 0, right: 0 }, each })

  if (story.gifts.some((g) => g.id !== me.id)) slides.push({ kind: 'gifts' })

  const from = story.match ? byId.get(story.match) : undefined
  if (from && story.thanks) slides.push({ kind: 'thanks', from, text: story.thanks, again: each })

  slides.push({ kind: 'ending', total: story.total, crowd: crowd(me, everyone, 'ending') })
  slides.push({ kind: 'share', stats: stats(story, me, mine.length + 1) })
  return slides
}

/** Only your own numbers, the same for everyone whatever their story was. */
function stats(story: Story, me: Person, ofYourKind: number): Stat[] {
  const all: Stat[] = []
  if (story.arrived?.length) all.push({ kind: 'arrival', rank: story.arrived.length })
  if (story.opened !== null) all.push({ kind: 'opening', seconds: story.opened })
  if (me.animal) all.push({ kind: 'animal', animal: me.animal, count: ofYourKind })
  return all
}

/** Each other kind of animal once, with how many came as it: the most first. */
function kindsOf(people: Person[]) {
  const kinds = new Map<Animal, Person[]>()
  for (const p of people) kinds.set(p.animal!, [...(kinds.get(p.animal!) ?? []), p])
  return [...kinds].map(([animal, all]) => ({ animal, count: all.length, who: all[0]! })).sort((a, b) => b.count - a.count || a.animal.localeCompare(b.animal))
}

/** One row: where its middle is and how far apart they stand, on a phone (x) and in a wide window (px). */
type Row = { y: number; py: number; center: number; step: number; pcenter: number; pstep: number }
const ROWS: Record<'cover' | 'ending', { front: Row; back: Row }> = {
  cover: { front: { y: 0, py: 0, center: 50.5, step: 25, pcenter: 43, pstep: 20 }, back: { y: 33, py: 34, center: 50, step: 22, pcenter: 53, pstep: 20 } },
  ending: { front: { y: 0, py: 0, center: 50.5, step: 25, pcenter: 50, pstep: 20 }, back: { y: 28, py: 32, center: 50, step: 22, pcenter: 50.05, pstep: 12.7 } },
}

/** Spread evenly around a middle, closer together when there are more, and never nearer the edge than 8%, or than `end` on the right. */
function spread(n: number, center: number, step: number, i: number, end = 92) {
  const room = 2 * Math.min(center - 8, end - center)
  const gap = n < 2 ? 0 : Math.min(step, room / (n - 1))
  return Math.round((center + (i - (n - 1) / 2) * gap) * 10) / 10
}

/** Everyone in two rows, you in the middle of the front one. A friend who left is a snowman.
    A crowd too big to show whole keeps the last place of the back row for a sign that says how many more there are. */
export function crowd(me: Person, others: Figure[], scene: 'cover' | 'ending'): Crowd {
  let shown = others
  const many = others.length + 1 > CROWD_MOST
  if (many) {
    // Friends still here come first, but a snowman stays in the picture, so someone who left is still seen to have been there.
    const people = others.filter(Boolean)
    const gone = others.filter((who) => !who)
    const room = CROWD_MOST - 2
    shown = [...people.slice(0, gone.length ? room - 1 : room), ...gone].slice(0, room)
  }
  const hidden = others.length - shown.length
  const n = shown.length + 1
  const front = Math.ceil(n / 2)
  const behind = n - front + Number(many)
  const you = Math.floor((front - 1) / 2)
  const order: Figure[] = [...shown]
  order.splice(you, 0, me)
  const { front: f, back: b } = ROWS[scene]
  // On a phone the sign stands at the right end of the back row, as wide as an animal, so that row keeps left of it. In a wide window
  // it takes one more place: at the end of the back row on the cover, and at the end of the front row at the end, where the back row stands closer.
  const inFront = many && scene === 'ending'
  const back = (i: number) => ({
    x: many ? spread(behind - 1, 39, b.step, i, 70) : spread(behind, b.center, b.step, i),
    px: spread(behind - Number(inFront), b.pcenter, b.pstep, i, many ? 90 : 92),
  })
  const ahead = (i: number) => spread(front + Number(inFront), f.pcenter, f.pstep, i)
  const placed = order.map((who, i) => i >= front
    ? { who, back: true, ...back(i - front), y: b.y, py: b.py }
    : { who, back: false, x: spread(front, f.center, f.step, i), px: ahead(i), y: f.y, py: f.py })
  const sign = !many ? null : inFront ? { x: 90, y: b.y, px: ahead(front), py: f.py } : { x: 90, y: b.y, px: back(behind - 1).px, py: b.py }
  return { placed, hidden, many: n >= CROWD_SMALL, sign }
}

/** The gifts to vote on, in the server's order, with the counts once you have voted. */
export function giftList(story: Story) {
  const byId = new Map(story.people.map((p) => [p.id, p]))
  return story.gifts.flatMap(({ id, got }) => {
    const who = byId.get(id)
    if (!who) return []
    const count = story.votes?.[id] ?? 0
    const picked = story.vote === id
    return [{ who, text: got, count, mine: id === story.me, picked, most: count - Number(picked) + 1 }]
  })
}
