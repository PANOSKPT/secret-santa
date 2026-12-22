// The slide for two people who had each other, with its words and its art. Only those two ever get this file's code:
// scripts/build-pages.ts builds the ordinary story with none.ts in its place, and leaves out every style of the classes named here.
import type { Html } from '../../ui.ts'
import * as art from './art.ts'
import type { Figure, Person, Slide, Story } from './story.ts'
import type { Language } from './words.ts'

const en = {
  wait: 'Wait a second...', eachOther: 'You had each other!', cameBack: 'Two gifts went out. Two gifts came right back.',
  allAlong: {
    wrong: (guess: string, santa: string) => `You guessed ${guess}. It was ${santa} all along.`,
    right: (santa: string) => `You guessed ${santa}. You knew it all along.`,
    none: (santa: string) => `You didn't guess. It was ${santa} all along.`,
  },
  fromYou: 'From you', fromThem: (name: string) => `From ${name}`,
  again: (name: string) => `${name} again!`,
}
const el: typeof en = {
  wait: 'Μισό λεπτό...', eachOther: 'Ανταλλάξατε δώρα!', cameBack: 'Δύο δώρα έφυγαν. Δύο δώρα γύρισαν πίσω.',
  allAlong: {
    wrong: (guess: string, santa: string) => `Μάντεψες: ${guess}. Κι όμως, ήταν ${santa}.`,
    right: (santa: string) => `Μάντεψες: ${santa}. Το ήξερες από την αρχή!`,
    none: (santa: string) => `Δεν έκανες μαντεψιά. Ήταν ${santa} από την αρχή.`,
  },
  fromYou: 'Από εσένα', fromThem: (name: string) => `Από: ${name}`,
  again: (name: string) => `Πάλι ${name}!`,
}
export const words = { en, el }

/** The classes and keyframes only this slide uses. The ordinary story's styles have none of them. */
export const CLASSES = ['w-each', 'w-each-2', 'w-each-3', 'w-P', 'w-look-r', 'w-look-l', 'w-huh', 'w-q1', 'w-q2', 'w-dot', 'w-blue', 'w-green', 'w-lane', 'w-g1', 'w-g2', 'w-present', 'w-from', 'w-at-you', 'w-at-them', 'w-after']
export const KEYFRAMES = ['w-double-take', 'w-throw-x', 'w-throw-y', 'w-catch']

type Guesses = Extract<Slide, { kind: 'guesses' }>
type View = { color: 'orange'; inner: Html; more: string }
/** What slides.ts lends this slide to draw with. */
export type Parts = {
  lang: Language
  you: Person
  youWord: string
  html: (strings: TemplateStringsArray, ...parts: (Html | Html[] | string | number | false | null | undefined)[]) => Html
  raw: (text: string) => Html
  say: (title: Html, text?: string, lead?: string, more?: Html) => Html
  sentences: (text: string) => Html[]
  land: (inner: Html) => Html
  hill: (y: number, shift?: number, pc?: number, cl?: number) => Html
  spot: (x: number, y: number, pc: [number, number], cl: [number, number]) => string
  figure: (who: Figure, mood?: string, more?: string) => Html
  short: (text: string) => string
}

/** Marks the guess and the thank-you of the two who had each other, while both are still here. */
function plan(slides: Slide[], story: Story) {
  const both = story.santa !== null && story.santa === story.match && story.people.some((p) => p.id === story.santa)
  for (const slide of slides) {
    if (slide.kind === 'guesses') slide.each = both
    if (slide.kind === 'thanks') slide.again = both
  }
  return slides
}

/** The thank-you's title for the two who had each other. */
const title = (lang: Language, slide: Extract<Slide, { kind: 'thanks' }>) => (slide.again ? words[lang].again(slide.from.name) : undefined)

function views({ lang, you, youWord, html, raw, say, sentences, land, hill, spot, figure, short }: Parts) {
  const w = words[lang]
  /* You and your Santa had each other. Three steps fill the guess slide's one part: the normal slide, a double take, and the swap.
     Each holds the gift they bought. In the swap both lift theirs and throw: yours goes over on a high arc, theirs comes back on a low one,
     and each lands in the other's hands under a tag that says who it is from. A trail of dots stays behind to show the way they went. */
  const ARCS = [['w-g1', 'blue', 27, 73, 40, 60, 30, 72, 14], ['w-g2', 'green', 73, 27, 60, 40, 72, 30, 7]] as const
  const pair = (santa: Person, step: number) => ([[you, 27, 40, 30, 'w-look-r'], [santa, 73, 60, 72, 'w-look-l']] as const).map(([who, x, px, cx, look], i) =>
    html`<div class="w-actor w-P" ${i === 0 && html`data-you`} style="${spot(x, 0, [px, 0], [cx, 0])}">
      <span class="w-bob">${figure(who, step === 3 ? 'idle w-cheer' : 'idle still', step === 3 ? ['', 'late'][i] : look)}</span><span class="w-tag">${i === 0 ? youWord : short(who.name)}</span>${step === 2 && html`<span class="w-huh w-q${i + 1}">${raw(art.huh())}</span>`}</div>`)
  const trail = (step: number) => (step < 3 ? [] : ARCS.flatMap(([k, color, a, b, pa, pb, ca, cb, peak]) => [0.3, 0.4, 0.5, 0.6, 0.7].map((t) =>
    html`<i class="w-dot w-${color}" style="--a:${a};--b:${b};--pa:${pa};--pb:${pb};--ca:${ca};--cb:${cb};--t:${t};--k:${(4 * t * (1 - t) * peak).toFixed(2)};--w:${k === 'w-g1' ? t : t + 0.06}"></i>`)))
  const presents = (santa: Person, step: number) => html`${ARCS.map(([k, color, a, b, pa, pb, ca, cb, peak]) =>
    html`<div class="w-lane ${k}" style="--a:${a};--b:${b};--pa:${pa};--pb:${pb};--ca:${ca};--cb:${cb};--peak:${peak}"><div class="w-present">${raw(art.gifts[color]())}</div></div>`)}
    ${step === 3 && html`<span class="w-from w-at-you" style="--x:27;--px:40;--cx:30">${w.fromThem(short(santa.name))}</span><span class="w-from w-at-them" style="--x:73;--px:60;--cx:72">${w.fromYou}</span>`}`
  /* The same snow as the guess slide, with a clear sky for the throw: no trees for the gifts to pass in front of. */
  const scene = (santa: Person, step: number) => land(html`${hill(56, 30, 45, 4)}${trail(step)}${pair(santa, step)}${presents(santa, step)}`)
  const wait = ({ santa }: Guesses): View => ({ color: 'orange', more: 'w-each w-each-2', inner: html`${say(html`${w.wait}`)}${scene(santa!, 2)}` })
  const eachOther = ({ santa, guess }: Guesses): View => {
    const line = !guess ? w.allAlong.none(santa!.name) : guess.id === santa!.id ? w.allAlong.right(santa!.name) : w.allAlong.wrong(guess.name, santa!.name)
    return { color: 'orange', more: 'w-each w-each-3', inner: html`${say(html`${w.eachOther}`, w.cameBack, '', html`<p class="w-after">${sentences(line)}</p>`)}${scene(santa!, 3)}` }
  }
  return {
    /** The two steps after the guess slide, for the two who had each other. */
    steps: <T>(slide: Guesses, step: (view: () => View) => T): T[] => (slide.each ? [step(() => wait(slide)), step(() => eachOther(slide))] : []),
  }
}

const all = { plan, title, views }
export type Extra = typeof all
export const extra: Extra | null = all
