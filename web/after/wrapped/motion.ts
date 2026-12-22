// Moving through the story, from design/part-two/wrapped/story.js: the buttons, arrow keys, a swipe, or a tap on the right two thirds
// (the left third goes back). The old slide goes on from where it was, the new one follows it in, the sky colour blends,
// the ground stays and runs on, and your animal walks over to where it stands on the new slide. All by transform and opacity.
import type { Html } from '../../ui.ts'
import type { Kit } from '../kit.ts'
import { skies, type View } from './slides.ts'
import type { Kind } from './story.ts'
import { words, type Language } from './words.ts'

/** One step of the story. Steps with the same mark are one part of it, like the three of two people who had each other. */
export type Step = { mark: number; kind: Kind; view: () => View }
export type Player = {
  /** Draws the step again in place, as after a vote. */
  redraw(): void
  kind(): Kind
  /** The story is no longer on the screen. */
  readonly gone: boolean
}
type Hooks = {
  close(): void
  share(how: 'share' | 'save'): void
  vote(id: string, button: HTMLElement): void | Promise<void>
  /** Runs each time a step is on the page. */
  shown?(kind: Kind): void
}

type Leaving = { node: HTMLElement; by: number; x: number; you?: DOMRect; box: DOMRect; sky: string; looks: string }
type Parts = { slide: HTMLElement; land: HTMLElement | null; hills: HTMLElement[]; floor: HTMLElement | null }

let player: { move(by: number): void; close(back?: boolean): void; hooks: Hooks; kind(): Kind; first(): boolean; still: boolean } | undefined
const app = () => document.getElementById('app')!
/** The admin's preview and the real story are two scripts with their own copy of this. Each answers only for its own story. */
const OWNER = Math.random().toString(36).slice(2)
const onStory = () => app().dataset.screen === 'story' && app().dataset.story === OWNER && player

export function play(kit: Kit, lang: Language, steps: Step[], hooks: Hooks): Player {
  const { html, icon } = kit
  const w = words[lang]
  // Reduced motion on the phone shows every slide finished and still.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const marks = Math.max(...steps.map((s) => s.mark)) + 1
  let at = 0
  let leaving: Leaving | null = null
  let gone = false

  /** One step. The marks, close, back and next stay put. Its looks are on a wrapper that takes no room, so two slides can be on the page together. */
  function frame(step: Step): { color: View['color']; page: Html } {
    const { color, inner, more = '', next } = step.view()
    const looks = `w-c-${color} w-s-${step.kind} ${more}`
    return { color, page: html`<section class="w-story w-a w-c-${color} ${still && 'w-still'}" style="--sky:${skies[color]}" aria-roledescription="slide">
      <div class="w-a ${looks} w-looks"><div class="w-slide">${inner}</div></div>
      <div class="w-marks" role="img" aria-label="${w.step(step.mark + 1, marks)}">${Array.from({ length: marks }, (_, i) => html`<i class="${i <= step.mark && 'w-on'}"></i>`)}</div>
      <button class="round w-quit" data-story="close" aria-label="${w.close}">${icon('cross')}</button>
      <div class="w-steps">${step.mark ? html`<button class="round" data-story="back" aria-label="${w.back}">${icon('back')}</button>` : html`<span></span>`}
        <button class="btn w-forward" data-story="next">${next ?? w.next}</button></div>
    </section>` }
  }

  /** Puts the step on the page, after enter() has set up the change while it is not on the page yet, so the browser works out the styles once. */
  function draw(focus: boolean) {
    const page = document.createElement('template')
    const { color, page: markup } = frame(steps[at]!)
    page.innerHTML = markup.text
    enter(page.content)
    for (const open of document.querySelectorAll<HTMLDialogElement>('body > dialog[open]')) open.close()
    app().dataset.screen = 'story'
    app().dataset.story = OWNER
    app().replaceChildren(page.content)
    // The phone's browser bar takes the slide's sky colour, as on the site's screens.
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', skies[color])
    if (focus) {
      scrollTo(0, 0)
      app().querySelector<HTMLElement>('.w-looks h1')?.focus({ preventScroll: true })
    }
    arrive()
    hooks.shown?.(steps[at]!.kind)
  }

  function move(by: number) {
    const to = at + by
    if (to < 0) return
    if (to >= steps.length) return close()
    const story = app().querySelector<HTMLElement>('.w-story')!
    const current = story.querySelector<HTMLElement>('.w-slide:not(.w-gone)')!
    // The steps of one part stay in place: only what is new comes in.
    const within = steps[to]!.mark === steps[at]!.mark
    // Where the slide is right now, also in the middle of a swipe or of the last change, so it goes on from there.
    const transform = getComputedStyle(current).transform
    const x = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform).m41
    // Your animal is where you see it: still walking over from the last change, or standing on the slide.
    const you = (story.querySelector(':scope > .w-walker') ?? current.querySelector('[data-you] .sprite'))?.getBoundingClientRect()
    // Only the sky colour goes with the old slide: the rest of the story's style belongs to the last change.
    const sky = `--sky:${story.style.getPropertyValue('--sky')}`
    leaving = within ? null : { node: current, by, x, you, box: story.getBoundingClientRect(), sky, looks: (current.parentNode as HTMLElement).className }
    // The pressed button lets go of the focus first: taking a focused button off the page makes the browser work out every style at once.
    if (leaving && current.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
    at = to
    draw(true)
  }

  /** Back is true when the phone's Back has already taken the story's step out of the history. */
  function close(back = false) {
    gone = true
    player = undefined
    fits.disconnect()
    words_.disconnect()
    if (!back && isOurs(history.state)) history.back()
    hooks.close()
  }

  /** The old slide, kept on the page while it walks or flies off, with its own looks on a wrapper. */
  function departing({ node, sky, looks }: Leaving) {
    const wrapper = document.createElement('div')
    wrapper.className = `${looks.replace(/\bw-looks\b/, '')} w-leaving`
    wrapper.append(node)
    node.className = 'w-slide w-gone'
    node.style.cssText = sky
    node.inert = true
    node.setAttribute('aria-hidden', 'true')
    node.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
    return wrapper
  }

  function enter(page: DocumentFragment) {
    const story = page.querySelector<HTMLElement>('.w-story')
    if (!leaving || still || !story) return
    const { node, by, x, you, sky, box } = leaving
    const dir = by > 0 ? 1 : -1
    const was = document.createElement('i')
    node.querySelectorAll<HTMLElement>('[style*="transform"]').forEach((el) => { el.style.transform = '' })
    was.className = 'w-was'
    was.style.cssText = sky
    story.classList.add('w-moving')
    // Going back, the slide was seen already: it comes back finished, with no moment to play again.
    story.classList.toggle('w-seen', dir < 0)
    for (const [name, value] of Object.entries({ out0: `${x}px`, out: `${-dir * box.width}px`, in: `${dir * box.width + x}px`, dir })) story.style.setProperty(`--${name}`, String(value))
    const actor = story.querySelector<HTMLElement>('[data-you]')
    const old = node.querySelector<HTMLElement>('[data-you] .sprite')
    if (actor && you) {
      actor.style.animation = 'none'
      actor.querySelector<HTMLElement>('.sprite')?.style.setProperty('visibility', 'hidden')
      old?.style.setProperty('visibility', 'hidden')
    }
    const lit = [...story.querySelectorAll('.w-marks i')]
    const last = lit.findLastIndex((m) => m.classList.contains('w-on'))
    if (dir > 0) lit[last]?.classList.add('w-fill')
    else lit[last + 1]?.classList.add('w-drain')
    story.prepend(was, departing(leaving))
  }

  function arrive() {
    const story = app().querySelector<HTMLElement>('.w-story')!
    fits.disconnect()
    words_.disconnect()
    words_.observe(story)
    fitWords(story)
    const bank = story.querySelector<HTMLElement>('.w-looks .w-bank')
    if (bank) {
      fits.observe(bank)
      // Once the list has moved, its top edge fades too, like its foot.
      bank.onscroll = () => bank.classList.toggle('w-moved', bank.scrollTop > 0)
    }
    // The font changes how long each text is, so measure again once it is in.
    if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => story.isConnected && (fitWords(story), bank && fit(bank)))
    const going = leaving
    leaving = null
    if (going && !still) walkOver(story, going)
  }

  /** Your animal walks across on its own layer, from where it stood to where it stands now, and the one on the slide waits for it. */
  function walkOver(story: HTMLElement, { by, x, you, box }: Leaving) {
    const sprite = story.querySelector<HTMLElement>('.w-looks [data-you] .sprite')
    let walker: HTMLElement | undefined
    const done = () => {
      story.querySelectorAll(':scope > .w-was, :scope > .w-leaving').forEach((el) => el.remove())
      walker?.remove()
      if (sprite) sprite.style.visibility = ''
      story.classList.remove('w-moving')
    }
    const later = setTimeout(done, glide(story).duration + 60)
    // A phone that cannot play the walk, such as one that cannot read the easing, gets the new slide at once.
    try {
      walk()
    } catch {
      clearTimeout(later)
      done()
    }
    function walk() {
      if (!you || !sprite) return
      // The new slide has not moved yet, so where it stands is its place now without the way the slide still has to go.
      const now = sprite.getBoundingClientRect()
      const way = ((by > 0 ? 1 : -1) * box.width + x) * (sprite.closest('.w-land') ? 1.15 : 1)
      const left = now.left - way
      walker = sprite.cloneNode() as HTMLElement
      walker.classList.add('w-walker')
      walker.style.cssText = `--s:${now.width / 48};left:${left - box.left}px;top:${now.top - box.top}px`
      story.append(walker)
      walker.animate([{ transform: `translate(${you.left + you.width / 2 - left - now.width / 2}px, ${you.bottom - now.bottom}px) scale(${you.width / now.width})` }, { transform: 'none' }], glide(story))
    }
  }

  player = { move, close, hooks, kind: () => steps[at]!.kind, first: () => at === 0, still }
  // The phone's Back goes back one step. One step in the history stands for the whole story, and one left by a reload is used again.
  if (isOurs(history.state)) history.replaceState({ story: OWNER }, '')
  else history.pushState({ story: OWNER }, '')
  draw(true)
  return {
    kind: () => steps[at]!.kind,
    redraw() {
      if (gone) return
      const focused = (document.activeElement as HTMLElement | null)?.dataset.vote
      draw(false)
      app().querySelector<HTMLElement>(`[data-vote="${focused}"]`)?.focus({ preventScroll: true })
    },
    get gone() {
      return gone
    },
  }
}

/** The change's length and easing, read once from --dur and --glide in slides.css so the script and the styles cannot drift apart. */
let motion: { duration: number; easing: string } | undefined
function glide(story: HTMLElement) {
  if (!motion) {
    const css = getComputedStyle(story)
    motion = { duration: parseFloat(css.getPropertyValue('--dur')), easing: css.getPropertyValue('--glide').trim() }
  }
  return motion
}

/* The gifts fit the screen when they can: each step in slides.css makes the cards shorter, and the last lets them scroll.
   It measures after the browser has laid the list out and before it paints, so nothing jumps. */
function fit(bank: HTMLElement) {
  bank.classList.remove('w-fit1', 'w-fit2', 'w-fit3', 'w-scrolls')
  for (const step of ['w-fit1', 'w-fit2', 'w-fit3', 'w-scrolls']) {
    if (bank.scrollHeight <= bank.clientHeight) return
    bank.classList.add(step)
  }
}
const fits = new ResizeObserver((all) => all.forEach(({ target }) => fit(target as HTMLElement)))

/** A word in a title that is wider than its line, such as a long name, makes that part of the title smaller until it fits. */
function fitWords(story: HTMLElement) {
  for (const part of story.querySelectorAll<HTMLElement>('.w-looks .w-fit')) {
    part.style.removeProperty('--fit')
    const line = part.closest('h1')!.clientWidth
    const widest = Math.max(...[...part.querySelectorAll<HTMLElement>('.w-word')].map((word) => word.offsetWidth))
    if (widest > line) part.style.setProperty('--fit', String(Math.floor((line / widest) * 100) / 100))
  }
}
const words_ = new ResizeObserver((all) => all.forEach(({ target }) => target.isConnected && fitWords(target as HTMLElement)))

/** The parts of a slide that move at their own speed: near animals a little faster, far hills slower, the ground not at all. */
const layers = (slide: HTMLElement): Parts => ({ slide, land: slide.querySelector('.w-land'), hills: [...slide.querySelectorAll<HTMLElement>('.w-land > .w-hill')], floor: slide.querySelector(':scope > .w-floor') })
function place({ slide, land, hills, floor }: Parts, x: number) {
  const t = (n: number) => (x ? `translateX(${x * n}px)` : '')
  slide.style.transform = t(1)
  if (land) land.style.transform = t(0.15)
  hills.forEach((h) => { h.style.transform = t(-0.45) })
  if (floor) floor.style.transform = t(-1)
}

/* A swipe follows the finger and springs back if it was not far or fast enough. These listen once, for whichever story is on the screen. */
let from: { x: number; y: number; t: number } | null = null
let swiped = false
let drag: { parts: Parts; first: boolean; x: number; v?: number; last?: number; at?: number } | null = null
function springBack() {
  if (!drag) return
  const { parts, x } = drag
  drag = null
  place(parts, 0)
  const each: [HTMLElement | null, number][] = [[parts.slide, 1], [parts.land, 0.15], [parts.floor, -1], ...parts.hills.map((h): [HTMLElement, number] => [h, -0.45])]
  try {
    for (const [el, n] of each) el?.animate([{ transform: `translateX(${x * n}px)` }, { transform: 'none' }], glide(parts.slide))
  } catch {
    // It is back in place already, only without the spring.
  }
  const story = parts.slide.closest('.w-story')!
  setTimeout(() => story.classList.remove('w-held'), glide(parts.slide).duration)
}
/** The slide follows the finger at first and gives less the further it goes, so little empty sky shows beside it. */
const pull = (dx: number) => {
  const k = innerWidth * 0.4
  return Math.sign(dx) * k * (1 - Math.exp(-Math.abs(dx) / k))
}
const storyOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('.w-story') : null)

addEventListener('pointerdown', (e) => {
  swiped = false
  drag = null
  from = onStory() && storyOf(e.target) ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null
})
addEventListener('pointermove', (e) => {
  const story = from && storyOf(e.target)
  if (!story || !player || player.still || (!drag && e.buttons === 0 && e.pointerType === 'mouse')) return
  const dx = e.clientX - from!.x
  const dy = e.clientY - from!.y
  if (!drag) {
    if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return
    const slide = story.querySelector<HTMLElement>('.w-slide:not(.w-gone)')
    if (!slide || story.classList.contains('w-moving')) return
    drag = { parts: layers(slide), first: !story.querySelector('[data-story=back]'), x: 0 }
    // While it is held, the snow runs on past the slide's edge.
    story.classList.add('w-held')
  }
  // The first slide has nothing before it: it gives a little and comes back.
  drag.x = dx > 0 && drag.first ? dx * 0.25 : pull(dx)
  drag.v = (dx - (drag.last ?? 0)) / Math.max(1, e.timeStamp - (drag.at ?? from!.t))
  drag.last = dx
  drag.at = e.timeStamp
  place(drag.parts, drag.x)
})
addEventListener('pointercancel', springBack)
addEventListener('pointerup', (e) => {
  if (!from || !player) return
  const dx = e.clientX - from.x
  const dy = e.clientY - from.y
  from = null
  if (drag) {
    swiped = true
    const way = dx < 0 ? 1 : -1
    const far = Math.abs(dx) > Math.min(110, innerWidth * 0.22) || Math.abs(drag.v ?? 0) > 0.45
    if (far && !(way < 0 && drag.first)) {
      drag.parts.slide.closest('.w-story')!.classList.remove('w-held')
      drag = null
      player.move(way)
    } else springBack()
    return
  }
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    swiped = true
    player.move(dx < 0 ? 1 : -1)
  }
})
addEventListener('click', (e) => {
  if (swiped) {
    swiped = false
    e.stopPropagation()
    return
  }
  const story = onStory() ? storyOf(e.target) : null
  if (!story || !player) return
  const target = e.target as Element
  const button = target.closest<HTMLElement>('[data-story]')
  const kind = button?.dataset.story
  if (kind === 'close') return player.close()
  if (kind === 'next' || kind === 'back') return player.move(kind === 'next' ? 1 : -1)
  if (kind === 'share' || kind === 'save') return player.hooks.share(kind)
  const ballot = target.closest<HTMLElement>('[data-vote]')
  if (ballot) return player.hooks.vote(ballot.dataset.vote!, ballot)
  // Slides full of things to tap only move with the buttons, the keys or a swipe.
  if (!['gifts', 'share'].includes(player.kind()) && !target.closest('button')) player.move(e.clientX < innerWidth / 3 ? -1 : 1)
}, true)
addEventListener('keydown', (e) => {
  if (!onStory() || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.key === 'ArrowRight') player!.move(1)
  if (e.key === 'ArrowLeft') player!.move(-1)
  if (e.key === 'Escape') player!.close()
})
const isOurs = (state: unknown) => typeof state === 'object' && state !== null && 'story' in state
addEventListener('popstate', () => {
  if (!onStory()) return
  if (player!.first()) return player!.close(true)
  player!.move(-1)
  history.pushState({ story: OWNER }, '')
})
// Lets a phone show the pressed look (:active) the moment a finger lands.
addEventListener('touchstart', () => {}, { passive: true })
