export type Pair = readonly [string, string]
export type Match = { giver: string; receiver: string }
export type Rules = { forced: readonly Pair[]; blocked: readonly Pair[] }

export type Problem =
  | 'too-few-people'
  | 'forced-partner-missing'
  | 'forced-twice'
  | 'forced-and-blocked'
  | 'too-many-blocks'

export type DrawResult = { matches: Match[] } | { problem: Problem }

/** Forced pairs draw each other. Everyone else forms one random loop. */
export function draw(people: readonly string[], rules: Rules): DrawResult {
  const isBlocked = pairLookup(rules.blocked)
  const loose = new Set(people)
  const matches: Match[] = []

  for (const [a, b] of rules.forced) {
    const aIsIn = people.includes(a)
    const bIsIn = people.includes(b)
    if (!aIsIn && !bIsIn) continue
    if (aIsIn !== bIsIn) return { problem: 'forced-partner-missing' }
    if (!loose.has(a) || !loose.has(b)) return { problem: 'forced-twice' }
    if (isBlocked(a, b)) return { problem: 'forced-and-blocked' }
    loose.delete(a)
    loose.delete(b)
    matches.push({ giver: a, receiver: b }, { giver: b, receiver: a })
  }

  if (loose.size === 0 && matches.length > 0) return { matches }
  if (loose.size < 3) return { problem: 'too-few-people' }

  const loop = randomLoop([...loose], isBlocked)
  if (!loop) return { problem: 'too-many-blocks' }
  loop.forEach((giver, i) => matches.push({ giver, receiver: loop[(i + 1) % loop.length]! }))
  return { matches }
}

/** The new matches needed when someone leaves, or null when only a redraw can fix it. */
export function repair(matches: readonly Match[], leaver: string, rules: Rules): Match[] | null {
  const giver = matches.find((m) => m.receiver === leaver)?.giver
  const receiver = matches.find((m) => m.giver === leaver)?.receiver
  if (giver === undefined || receiver === undefined) return giver === receiver ? [] : null

  const isBlocked = pairLookup(rules.blocked)
  if (giver !== receiver) return isBlocked(giver, receiver) ? null : [{ giver, receiver }]

  const isForced = pairLookup(rules.forced)
  const openings = matches.filter(
    (m) =>
      m.giver !== leaver &&
      m.receiver !== leaver &&
      !isForced(m.giver, m.receiver) &&
      !isBlocked(m.giver, giver) &&
      !isBlocked(giver, m.receiver),
  )
  if (openings.length === 0) return null
  const opening = openings[randomBelow(openings.length)]!
  return [
    { giver: opening.giver, receiver: giver },
    { giver, receiver: opening.receiver },
  ]
}

const ATTEMPTS = 50

function randomLoop(people: string[], isBlocked: PairLookup): string[] | null {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const loop = shuffled([...people])
    if (separateBlocked(loop, isBlocked)) return loop
  }
  return null
}

/** Each flip removes a blocked neighbour and adds none, so this always ends. */
function separateBlocked(loop: string[], isBlocked: PairLookup): boolean {
  for (;;) {
    const bad = loop.findIndex((person, i) => isBlocked(person, loop[(i + 1) % loop.length]!))
    if (bad === -1) return true

    loop.push(...loop.splice(0, bad + 1))
    const first = loop[0]!
    const last = loop.at(-1)!
    const flipEnd = loop.findIndex(
      (person, i) => i > 0 && i < loop.length - 1 && !isBlocked(last, person) && !isBlocked(first, loop[i + 1]!),
    )
    if (flipEnd === -1) return false
    loop.unshift(...loop.splice(0, flipEnd + 1).reverse())
  }
}

type PairLookup = (a: string, b: string) => boolean

function pairLookup(pairs: readonly Pair[]): PairLookup {
  const partners = new Map<string, Set<string>>()
  for (const [a, b] of [...pairs, ...pairs.map(([a, b]): Pair => [b, a])]) {
    partners.set(a, (partners.get(a) ?? new Set()).add(b))
  }
  return (a, b) => partners.get(a)?.has(b) ?? false
}

function shuffled<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1)
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

const randomPool = new Uint32Array(256)
let poolUsed = randomPool.length

/** Skips the few values at the top of the range that would make low numbers more likely. */
function randomBelow(limit: number): number {
  const fairRange = 2 ** 32 - (2 ** 32 % limit)
  for (;;) {
    if (poolUsed === randomPool.length) {
      crypto.getRandomValues(randomPool)
      poolUsed = 0
    }
    const value = randomPool[poolUsed++]!
    if (value < fairRange) return value % limit
  }
}
