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

/**
 * A forced rule makes its giver buy for its receiver. Forced rules that come back to where they
 * started stand alone. Everyone else forms one random loop, where a chain of forced rules moves as one block.
 */
export function draw(people: readonly string[], rules: Rules): DrawResult {
  const everyone = new Set(people)
  const isBlocked = pairLookup(rules.blocked)
  const receiverOf = new Map<string, string>()
  const giverOf = new Map<string, string>()

  for (const [giver, receiver] of rules.forced) {
    const giverIsIn = everyone.has(giver)
    if (!giverIsIn && !everyone.has(receiver)) continue
    if (giverIsIn !== everyone.has(receiver)) return { problem: 'forced-partner-missing' }
    if (receiverOf.has(giver) || giverOf.has(receiver)) return { problem: 'forced-twice' }
    if (isBlocked(giver, receiver)) return { problem: 'forced-and-blocked' }
    receiverOf.set(giver, receiver)
    giverOf.set(receiver, giver)
  }

  const blocks = [...everyone].filter((person) => !giverOf.has(person)).map((start) => {
    const chain = [start]
    for (let next = receiverOf.get(start); next !== undefined; next = receiverOf.get(next)) chain.push(next)
    return chain
  })
  const inLoop = new Set(blocks.flat())
  const matches: Match[] = [...everyone]
    .filter((giver) => !inLoop.has(giver))
    .map((giver) => ({ giver, receiver: receiverOf.get(giver)! }))

  if (inLoop.size === 0 && matches.length > 0) return { matches }
  if (inLoop.size < 3) return { problem: 'too-few-people' }

  const loop = randomLoop(blocks, isBlocked)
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

  const isForced = (m: Match) => rules.forced.some(([a, b]) => a === m.giver && b === m.receiver)
  const openings = matches.filter(
    (m) =>
      m.giver !== leaver &&
      m.receiver !== leaver &&
      !isForced(m) &&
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

const SHUFFLES = 50
const TRIES = 20
const STEPS_PER_TRY = 60

/**
 * Puts the blocks in a random order where nobody buys for someone they are kept apart from.
 * A try backs up through every order. One that runs out of steps starts over in a new random order,
 * since an early wrong turn can hide a quick answer. A try that finishes in time proves there is no loop.
 */
function randomLoop(blocks: string[][], isBlocked: PairLookup): string[] | null {
  const fits = (from: string[], to: string[]) => from.at(-1) !== to[0] && !isBlocked(from.at(-1)!, to[0]!)
  // Plain shuffles are cheap and pick every good loop equally often. They nearly always do when few people are kept apart.
  for (let attempt = 0; attempt < SHUFFLES; attempt++) {
    const order = shuffled([...blocks])
    if (order.every((block, i) => fits(block, order[(i + 1) % order.length]!))) return order.flat()
  }
  const after = blocks.map((from) => blocks.flatMap((to, j) => (fits(from, to) ? [j] : [])))
  const before = blocks.map((to) => blocks.flatMap((from, j) => (fits(from, to) ? [j] : [])))
  for (let attempt = 0; attempt < TRIES; attempt++) {
    after.forEach(shuffled)
    const order = tryLoop(after, before)
    if (order !== 'out-of-steps') return order && order.flatMap((i) => blocks[i]!)
  }
  return null
}

/** `after` and `before` list, for each block, the blocks that may come right after it and right before it. */
function tryLoop(after: number[][], before: number[][]): number[] | null | 'out-of-steps' {
  const links = (i: number) => after[i]!.length + before[i]!.length
  // Every loop goes through each block, so it may start at the hardest one to place, where dead ends show up soonest.
  const first = after.reduce((best, _, i) => (links(i) < links(best) ? i : best), 0)
  const order = [first]
  const used = after.map((_, i) => i === first)
  let steps = 0

  /** Counts the unused blocks a walk through unused blocks can reach from `start`. */
  const reachable = (start: number, neighbours: number[][]) => {
    const found = [start]
    const seen = [...used]
    for (let i = 0; i < found.length; i++) {
      for (const next of neighbours[found[i]!]!) {
        if (!seen[next]) {
          seen[next] = true
          found.push(next)
        }
      }
    }
    return found.length - 1
  }
  // Every unused block must still be reachable from the end of the line, and must still lead back to the start.
  const canStillClose = (last: number) => {
    const left = after.length - order.length
    return reachable(last, after) === left && reachable(first, before) === left
  }

  const extend = (last: number): boolean => {
    if (order.length === after.length) return after[last]!.includes(first)
    if (++steps > STEPS_PER_TRY || !canStillClose(last)) return false
    for (const next of after[last]!) {
      if (used[next]) continue
      used[next] = true
      order.push(next)
      if (extend(next)) return true
      used[next] = false
      order.pop()
    }
    return false
  }
  if (extend(first)) return order
  return steps > STEPS_PER_TRY ? 'out-of-steps' : null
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
