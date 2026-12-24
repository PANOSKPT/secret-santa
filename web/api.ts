import { words, type Language } from './words.ts'

export const animals = ['cat', 'reindeer', 'penguin', 'bear', 'fox', 'owl', 'bunny'] as const
export type Animal = (typeof animals)[number]
export type Match = { name: string; animal: Animal | null }
/** Who they guessed has them, once they have. */
export type Opened = Match & { guess: Match | null }
export type GuessList = { guess: string | null; people: (Match & { id: string })[] }
export type Me = Match & {
  id: string
  status: 'pending' | 'approved'
  isAdmin: boolean
  language: Language
  match: 'sealed' | 'opened' | null
  /** When everyone swaps gifts, like 2027-01-06, once the admin has set it. */
  giftDay?: string
  /** Where the script of their page is, when the server has one for them. */
  page?: string
}

/** Something to tell the person. The code is the server's, when it came from there. */
export class Problem extends Error {
  readonly code: string
  private readonly special?: string
  constructor(code: string, special?: string) {
    super(code)
    this.code = code
    this.special = special
  }

  /** In the language the page has now, which may have changed since the problem happened. */
  get text() {
    const { problems, broken } = words()
    return this.special ?? (problems as Record<string, string>)[this.code] ?? broken
  }
}

export async function api<T = void>(route: string, body?: object): Promise<T> {
  const [method, path] = route.split(' ') as [string, string]
  let response: Response
  let text: string
  try {
    // iPhones older than iOS 16 have no timeout here, and wait as long as the browser does.
    response = await fetch(path, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(20_000) })
    text = await response.text()
  } catch {
    throw new Problem('offline')
  }
  let reply
  try {
    reply = text ? JSON.parse(text) : undefined
  } catch {
    throw new Problem('server-error')
  }
  if (!response.ok) throw new Problem(reply?.error ?? 'server-error')
  return reply
}
