import { Problem, type Animal, type Me } from './api.ts'
import { arrived } from './count.ts'
import { language, words } from './words.ts'

class Html {
  readonly text: string
  constructor(text: string) {
    this.text = text
  }
}
export type { Html }
type Part = Html | Html[] | string | number | false | null | undefined

/** Text put into the template is escaped. Only other html`` parts go in as they are. */
export function html(strings: TemplateStringsArray, ...parts: Part[]) {
  return new Html(String.raw({ raw: strings }, ...parts.map(toText)))
}
function toText(part: Part): string {
  if (part instanceof Html) return part.text
  if (Array.isArray(part)) return part.map(toText).join('')
  if (part === false || part === null || part === undefined) return ''
  return String(part).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

export const state: { me: Me | null } = { me: null }

const app = document.getElementById('app')!
const dialog = document.getElementById('dialog') as HTMLDialogElement

type Options = {
  /** The scroll and focus stay where they were. */
  keep?: boolean
  /** Runs when the screen is on the page, also after `redraw`. */
  after?: () => void
}
let redrawScreen = () => {}
let drawn: (() => Html) | undefined

/** Swaps the page and moves focus to it. */
export function show(name: string, draw: () => Html, { keep, after }: Options = {}) {
  redrawScreen = () => show(name, draw, { keep: true, after })
  const focusedId = keep && document.activeElement?.id
  for (const open of document.querySelectorAll<HTMLDialogElement>('body > dialog')) open.close()
  if (app.dataset.screen !== name) arrived(name)
  app.dataset.from = app.dataset.screen ?? '' // for the styles that carry one screen into the next
  app.dataset.screen = name
  app.innerHTML = draw().text
  // A new note comes up. In another language it is the same one, so it stands still.
  if (draw !== drawn) app.querySelector('.note[role=status]')?.classList.add('arrived')
  drawn = draw
  // The phone's browser bar takes the screen's sky color.
  const sky = app.querySelector<HTMLElement>('.screen')?.style.getPropertyValue('--sky')
  if (sky) document.querySelector('meta[name=theme-color]')!.setAttribute('content', sky)
  if (!keep) {
    app.scrollTop = 0
    scrollTo(0, 0)
  }
  const target =
    (focusedId && document.getElementById(focusedId)) || (keep && app.querySelector('.note')) || app.querySelector('h1')
  ;(target as HTMLElement | null)?.focus({ preventScroll: true })
  after?.()
}

// Once the match is up, turning the phone does not bring it up again.
app.addEventListener('animationend', ({ animationName }) => animationName === 'come-up' && delete app.dataset.from)

/** The same screen in the language the page has now. What was typed or picked stays. */
export function redraw() {
  const fields = () => [...app.querySelectorAll<HTMLInputElement>('input, textarea')]
  const before = fields()
  redrawScreen()
  fields().forEach((input, i) => {
    input.value = before[i]!.value
    input.checked = before[i]!.checked
    if (input.checked) input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
export const currentScreen = () => app.dataset.screen

/* What buttons and forms do. Each one names its action in data-do. */

type Action = (element: HTMLElement) => unknown
export const actions: Record<string, Action> = {}
export const textIn = (form: HTMLElement, name: string) =>
  String(new FormData(form as HTMLFormElement).get(name) ?? '').trim()

let busy = false
export const isBusy = () => busy

/** Runs one action at a time, so a double tap does nothing. Failures show up next to the button. */
export async function run(button: HTMLElement, job: Action) {
  if (busy) return
  busy = true
  document.getElementById('problem')?.remove()
  app.querySelector('.note[role=status]')?.remove()
  button.setAttribute('aria-busy', 'true')
  try {
    await job(button.closest<HTMLElement>('form[data-do]') ?? button)
  } catch (error) {
    if (error instanceof Problem && error.code === 'logged-out') {
      state.me = null
      actions.home!(button)
    } else {
      showProblem(button, error)
    }
  } finally {
    busy = false
    button.removeAttribute('aria-busy')
  }
}

function showProblem(button: HTMLElement, error: unknown) {
  if (!(error instanceof Problem)) console.error(error)
  const { text } = error instanceof Problem ? error : new Problem('server-error')
  const spot = button.closest('form > *, .snow > *') ?? app.querySelector('.snow')!.firstElementChild!
  spot.insertAdjacentHTML('beforebegin', problemBox(text, 'problem').text)
  document.getElementById('problem')!.scrollIntoView({ block: 'nearest' })
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('button[data-do]')
  if (button) run(button, actions[button.dataset.do!]!)
})
// Safari on an iPhone shows a pressed button (:active) only on a page that listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true })
document.addEventListener('submit', (event) => {
  event.preventDefault()
  const form = event.target as HTMLFormElement
  run(form.querySelector<HTMLElement>('.btn')!, actions[form.dataset.do!]!)
})

// The browser's own messages are in the browser's language, so each field brings its own.
document.addEventListener('invalid', ({ target }) => {
  const field = target as HTMLInputElement
  field.setCustomValidity(field.dataset.invalid!)
}, true)
document.addEventListener('input', ({ target }) => (target as HTMLInputElement).setCustomValidity(''))

type Question = {
  title: string
  text: string
  yes: string
  no: string
  mood: Mood
  animal?: Animal | null
  /** For things that cannot be undone, the safe button gets the focus. */
  careful?: boolean
  field?: Html
  run: Action
}

/** Asks first. It closes when `run` shows the next page, and stays open with the problem when that fails. */
export function ask(question: Question) {
  actions.confirm = question.run
  dialog.innerHTML = html`<div class="rider">${sprite(question.animal ?? state.me!.animal, question.mood)}</div>
    <form class="snow" data-do="confirm"><h2 id="dialog-title">${question.title}</h2><p>${question.text}</p>
    ${question.field}<button class="btn">${question.yes}</button>
    <button type="button" class="btn plain" data-do="close" ${question.careful && html`autofocus`}>${question.no}</button></form>`.text
  dialog.showModal()
}
actions.close = () => dialog.close()

/* Pieces of the snow stage. The look is in design/a/style.css. */

export type Mood = 'idle' | 'excited' | 'sleepy' | 'sad' | 'idle still' | 'sad still'
const skies = {
  sky: '#7cc8ff',
  coral: '#ff8d7d',
  lilac: '#c3a6ff',
  lime: '#c5ec4b',
  pink: '#ff9bd2',
  mint: '#6fe0ae',
  night: '#2e2a72',
  orange: '#ff9f4a',
  yellow: '#ffd23f',
}
export type Sky = keyof typeof skies

/** Someone who has not picked an animal yet gets an empty spot. */
export const sprite = (animal: Animal | null, mood: Mood, delay = '') =>
  animal ? html`<i class="sprite ${animal} ${mood} ${delay}" aria-hidden="true"></i>` : html``
export const face = (animal: Animal | null, mood: 'idle still' | 'sad still' = 'idle still') =>
  html`<span class="face ${animal}-tint" aria-hidden="true">${sprite(animal, mood)}</span>`

export const scene = (sky: Sky, parts: Html, kind = '') =>
  html`<div class="screen ${kind}" style="--sky:${skies[sky]}">${parts}</div>`
export const head = (title: string, text?: Html | string | false) =>
  html`<div class="sky"><h1 tabindex="-1">${title}</h1>${text && html`<p>${text}</p>`}</div>`
export const stage = (inner: Html, kind = '') => html`<div class="stage ${kind}" aria-hidden="true">${inner}</div>`

export const note = (text: string) => html`<p class="note" role="status" tabindex="-1">${text}</p>`
export const problemBox = (text: string, id = '') =>
  html`<p class="problem" role="alert" ${id && html`id="${id}"`}>${face(state.me?.animal ?? 'penguin', 'sad still')}<span>${text}</span></p>`

export const bar = (inAdmin = false) => html`<div class="bar">
  ${state.me!.isAdmin ? html`<button class="chip" data-do="${inAdmin ? 'home' : 'admin'}">${inAdmin ? words().myGift : words().admin}</button>` : html`<span></span>`}
  <button class="round" data-do="settings" aria-label="${words().settings}">${face(state.me!.animal)}</button></div>`

export const languageSwitch = () => html`<div class="tabs languages" role="group" aria-label="${words().language}">
  ${[['en', 'English'] as const, ['el', 'Ελληνικά'] as const].map(([id, name]) =>
    html`<button type="button" id="language-${id}" lang="${id}" data-do="language" data-id="${id}" ${id === language() && html`aria-current="true"`}>${name}</button>`)}</div>`

const art = {
  up: '....#....|...###...|..#####..|.##.#.##.|##..#..##|....#....|....#....|....#....|....#....',
  back: '....#....|...##....|..##.....|.##......|#########|.##......|..##.....|...##....|....#....',
  right: '....#....|....##...|.....##..|......##.|#########|......##.|.....##..|....##...|....#....',
  cross: '##.....##|###...###|.###.###.|..#####..|...###...|..#####..|.###.###.|###...###|##.....##',
  share: '....#....|...###...|..#.#.#..|....#....|....#....|##..#..##|#.......#|#.......#|#########',
  question: '..#####..|.##...##.|.##...##.|.....##..|....##...|....##...|.........|....##...|....##...',
  check: '.........|........#|.......##|......##.|#....##..|##..##...|.####....|..##.....|.........',
}
export function icon(name: keyof typeof art, size = 18) {
  const d = art[name]
    .split('|')
    .flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : '')))
    .join('')
  return html`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`
}
