import type { api } from '../api.ts'
import type * as ui from '../ui.ts'

/** What the site hands to a page in this folder. These pages may import only types from the rest of the site. */
export type Kit = typeof ui & {
  api: typeof api
  language: () => 'en' | 'el'
  /** Whether this page is still the one for them. If not, the right one is on its way to the screen. */
  stillHere: () => Promise<boolean>
  offerNews: () => void
  /** Tells the server that this person did something on its list. The admin's previews get one that does nothing. */
  seen: (name: string) => void
}
