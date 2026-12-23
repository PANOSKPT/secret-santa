// One person's story from start to end: the slides they get, their vote, and their picture to share.
// The real story and the admin's preview both run this, with a different place the story comes from.
import type { Kit } from '../kit.ts'
import { play } from './motion.ts'
import css from './slides.css?inline'
import { poster, type Picture } from './poster.ts'
import { stepsOf, views } from './slides.ts'
import { plan, type Story } from './story.ts'
import { words } from './words.ts'

/** Where the story comes from: the server, or a made-up one that stays on the phone. */
export type Source = {
  story(): Promise<Story>
  vote(id: string): Promise<void>
  /** Only the real story tells the server, and only these four. Never which slides or how many: some exist for only two people. */
  did?(what: 'started' | 'finished' | 'shared' | 'saved'): void
}

export async function tell(kit: Kit, source: Source, close: () => void) {
  // The story's styles name only its own classes, so they change nothing else on the site.
  if (!document.getElementById('wrapped-style')) document.head.append(Object.assign(document.createElement('style'), { id: 'wrapped-style', textContent: css }))
  const lang = kit.language()
  const w = words[lang]
  let story = await source.story()
  const told = new Set<string>()
  const did = (what: Parameters<NonNullable<Source['did']>>[0]) => {
    if (!told.has(what)) source.did?.(what)
    told.add(what)
  }
  did('started')
  const slides = plan(story)
  const ballot = { busy: false, problem: null as string | null }
  let picture: Picture | undefined
  let noPicture = false
  const v = views(kit, lang, () => story, ballot, () => (noPicture ? false : picture?.url ?? null))
  // A line only screen readers read, outside the slides, which are drawn again after each vote: it says when a vote did not save.
  const said = document.getElementById('wrapped-said') ?? document.body.appendChild(Object.assign(document.createElement('p'), { id: 'wrapped-said', className: 'sr' }))
  said.setAttribute('role', 'status')
  said.textContent = ''
  const share = slides.find((s) => s.kind === 'share')!
  const me = story.people.find((p) => p.id === story.me)

  const player = play(kit, lang, stepsOf(slides, v), {
    close() {
      said.textContent = ''
      close()
    },
    shown(kind) {
      // A message about the vote is for the gifts slide only: it is gone once they move on.
      if (kind !== 'gifts' && ballot.problem) {
        ballot.problem = null
        said.textContent = ''
      }
      if (kind === 'share') {
        did('finished')
        showPicture()
      }
    },
    async vote(id, button) {
      if (ballot.busy || (story.vote === id && story.votes)) return
      ballot.busy = true
      ballot.problem = null
      button.setAttribute('aria-busy', 'true')
      try {
        await source.vote(id)
      } catch (error) {
        ballot.problem = (error as { code?: string }).code === 'no-gift' ? w.giftGone : w.voteFailed
      }
      try {
        // The counts come with the story once you have voted. Someone who just left has taken their gift with them.
        const { gifts, vote, votes } = await source.story()
        story = { ...story, gifts, vote, votes }
      } catch {
        ballot.problem ??= w.voteFailed
      }
      ballot.busy = false
      if (player.kind() !== 'gifts') return void (ballot.problem = null)
      player.redraw()
      const problem = ballot.problem
      said.textContent = ''
      if (problem) setTimeout(() => (said.textContent = problem), 50)
    },
    share(how) {
      if (!picture) return
      did(how === 'share' ? 'shared' : 'saved')
      const { file, url } = picture
      // Called straight from the tap, with the picture made before: iPhones refuse to share after a wait.
      if (how === 'share' && navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file] }).catch((error: Error) => error.name !== 'AbortError' && save(url, file.name))
      } else save(url, file.name)
    },
  })

  /** The picture is ready before the share slide, or comes onto it the moment it is. Until then its buttons wait. */
  function showPicture() {
    const img = document.querySelector<HTMLImageElement>('.w-looks img.w-picture')
    if (img && picture && !img.getAttribute('src')) img.src = picture.url
    for (const button of document.querySelectorAll<HTMLButtonElement>('.w-looks .w-two .btn')) button.disabled = !picture
  }
  try {
    picture = await poster(lang, me?.animal ?? null, share.kind === 'share' ? share.stats : [])
  } catch (error) {
    console.error(error)
    noPicture = true
  }
  if (player.kind() !== 'share' || player.gone) return
  if (noPicture) player.redraw()
  else showPicture()
}

function save(url: string, name: string) {
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(link)
  link.click()
  link.remove()
}
