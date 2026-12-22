// Direction A, the parade, from design/part-two/wrapped/parade.js. One long snowy landscape: the story walks along it, and animals act out every slide.
// Every slide is written finished and is all there when it arrives. Each has one moment, which starts at --start in slides.css,
// and afterwards only the animals blink and the snow falls. An animal with `w-cheer` cheers once, in the moment, and then blinks again.
import type { Html } from '../../ui.ts'
import type { Kit } from '../kit.ts'
import type { Step } from './motion.ts'
import * as art from './art.ts'
import { extra } from './each.ts'
import { giftList, type Crowd, type Figure, type Person, type Slide, type Stat, type Story } from './story.ts'
import { words, type Language } from './words.ts'

export type Sky = 'sky' | 'lilac' | 'yellow' | 'mint' | 'orange' | 'lime' | 'pink' | 'night'
export const skies: Record<Sky, string> = { sky: '#7cc8ff', lilac: '#c3a6ff', yellow: '#ffd23f', mint: '#6fe0ae', orange: '#ff9f4a', lime: '#c5ec4b', pink: '#ff9bd2', night: '#2e2a72' }

/** What a step of the story shows. `more` goes on the slide's looks, `next` names the forward button. */
export type View = { color: Sky; inner: Html; more?: string; next?: string }
/** The gifts slide's state between votes. */
export type Ballot = { busy: boolean; problem: string | null }

/** The picture to share: its address once it is made, null while it is being made, and false if this device could not make it. */
export type Shot = string | null | false

export function views(kit: Kit, lang: Language, current: () => Story, ballot: Ballot, picture: () => Shot) {
  const { html, icon } = kit
  const w = words[lang]
  const raw = (text: string) => html(Object.assign([text], { raw: [text] }))
  const me = () => current().people.find((p) => p.id === current().me)
  const name = (who: Figure) => (!who ? w.left : who.id === current().me ? w.you : who.name)
  /** Names on labels in the art. The words around them always say the whole name. */
  const short = (text: string) => (text.length > 18 ? `${text.slice(0, 17)}…` : text)
  const figure = (who: Figure, mood = 'idle', more = '') =>
    !who ? html`<i class="prop snowman"></i>` : who.animal ? html`<i class="sprite ${who.animal} ${mood} ${more}"></i>` : html`<i class="sprite gift"></i>`

  /** Words in a title that must not run past the screen's edge: each is kept whole, and slides.ts makes them smaller if one is too long. */
  const fit = (text: string) => html`<span class="w-fit">${text.split(' ').map((word, i) => html`${i ? ' ' : ''}<span class="w-word">${word}</span>`)}</span>`
  /** The words of a slide. A title can hold a .w-big part, the one fact to read first, and a .w-tail after it. */
  const say = (title: Html, text = '', lead = '', more?: Html) =>
    html`<div class="w-say"><h1 tabindex="-1">${lead && html`<span class="w-lead">${lead}</span>`}${title}</h1>${text && html`<p>${sentences(text)}</p>`}${more}</div>`
  /** Lines break between sentences before they break inside one. */
  const sentences = (text: string) => text.replace(/([.!?]) /g, '$1\n').split('\n').map((one, i) => html`${i ? ' ' : ''}<span class="w-sentence">${one}</span>`)
  /** A line that changes in place: it always keeps the room of the other one too, so nothing under it moves. */
  const held = (now: string, other: string) => html`<p class="w-held-line"><span>${sentences(now)}</span><span aria-hidden="true">${sentences(other)}</span></p>`
  const big = (text: string) => html`<span class="w-big">${fit(text)}</span>`
  const tail = (text: string) => html`<span class="w-tail">${text}</span>`
  const land = (inner: Html, floor?: Html) => html`<div class="w-land" aria-hidden="true"><i class="w-flurry"></i>${inner}</div><div class="w-floor">${floor}</div>`
  type Spot = [number, number]
  /** Someone on the snow. x and y are percent of the land, with another spot for a wide window in pc,
      and one in cl for a short wide window, where the land stands beside the words. */
  const spot = (x: number, y: number, pc: Spot, cl: Spot) => `--x:${x};--y:${y};--px:${pc[0]};--py:${pc[1]};--cx:${cl[0]};--cy:${cl[1]}`
  type Actor = { x: number; y?: number; pc?: Spot; cl?: Spot; size?: string; mood?: string; tag?: Html | string; more?: Html; act?: string; art?: Html; you?: boolean }
  const actor = (who: Figure, { x, y = 0, pc = [x, y], cl = pc, size = 'M', mood = 'idle', tag, more, act = '', art: drawing, you = false }: Actor) =>
    html`<div class="w-actor w-${size} ${act}" ${you && html`data-you`} style="${spot(x, y, pc, cl)}"><span class="w-bob">${drawing ?? figure(who, mood, ['', 'late', 'later'][Math.round(x) % 3])}</span>${tag && html`<span class="w-tag">${tag}</span>`}${more}</div>`
  const hill = (y: number, shift = 0, pc = y, cl = pc) => html`<i class="w-hill" style="--y:${y};--py:${pc};--cy:${cl};--shift:${shift}px"></i>`
  const tree = (x: number, y: number, pc: Spot = [x, y], cl = pc) => html`<div class="w-actor w-S w-tree-at" style="${spot(x, y, pc, cl)}"><i class="prop tree"></i></div>`
  const sign = (text: Html | string, x: number, y = 0, kind = '', pc = x, cl: Spot = [pc, y]) => html`<div class="w-sign ${kind}" style="${spot(x, y, [pc, y], cl)}"><b>${text}</b><i></i></div>`
  const prints = html`<i class="w-prints">${Array.from({ length: 9 }, (_, i) => html`<i style="--i:${i}"></i>`)}</i>`
  const rank = (n: number, who: string) => html`<b class="w-rank">${n}</b>${who}`
  const you = me()

  /** Everyone together, in two rows. Someone who left is a snowman, and a crowd too big to show whole has a sign saying how many more there are. */
  const people = ({ placed, hidden, sign: more }: Crowd, front: Partial<Actor>, back: Partial<Actor>, mine: Partial<Actor>) =>
    // The back row first, so the front row stands in front of it.
    html`${[...placed].sort((a, b) => Number(b.back) - Number(a.back)).map(({ who, x, y, px, py, back: behind }) => {
      const isYou = who?.id === you?.id
      return actor(who, { x, y, pc: [px, py], ...(behind ? back : front), ...(isYou ? mine : {}), you: isYou })
    })}${more && html`<div class="w-sign w-little w-more" style="${spot(more.x, more.y, [more.px, more.py], [more.px, more.py])}"><b>${w.more(hidden)}</b><i></i></div>`}`

  /* Cover: everyone is there. The moment: your animal jumps. */
  const cover = ({ total, crowd }: Extract<Slide, { kind: 'cover' }>): View => ({
    color: 'sky',
    next: w.start,
    more: crowd.many ? 'w-many' : '',
    inner: html`${say(html`${w.event}`, w.coverText(total), w.wrapped)}${land(html`${hill(38, 40)}${tree(6, 37)}${crowd.hidden === 0 && tree(95, 37, [94, 37])}
      ${people(crowd, { size: 'S' }, { size: 'S', act: 'w-back' }, { mood: 'idle w-cheer', act: 'w-leap' })}`)}`,
  })

  /* Arrival: the two who came just before you have their numbers, and your prints lead in. The moment: your number lands on your label. */
  const arrival = ({ rank: place, before }: Extract<Slide, { kind: 'arrival' }>): View => {
    const spots: [Spot, Spot, Spot][] = [[[62, 50], [78, 50], [70, 16]], [[87, 50], [91, 50], [88, 16]]]
    return {
      color: 'lilac',
      inner: html`${say(html`${big(w.ordinal(place))}${w.arrivedTail && html` ${tail(w.arrivedTail)}`}`, w.there(before.map((b) => b.who.name), place - 1), w.arrivedLead)}${land(html`
        ${hill(54, 90, 54, 16)}${tree(14, 52, [5, 38], [6, 16])}${prints}
        ${actor(you!, { x: 26, pc: [58, 0], cl: [40, 0], size: 'L', mood: 'idle w-cheer', tag: rank(place, w.you), you: true })}
        ${before.map(({ who, rank: n }, i) => {
          const [[x, y], pc, cl] = spots[i]!
          return actor(who, { x, y, pc, cl, size: 'T', tag: rank(n, short(who.name)) })
        })}`)}`,
    }
  }

  /* Opening: the fastest stands at their time. The moment: your clock rolls up to yours. */
  const opening = ({ seconds, fastest }: Extract<Slide, { kind: 'opening' }>): View => {
    const time = w.time(seconds)
    const roll = html`<span class="w-roll"><span class="w-digits" style="--n:${time.n}">${Array.from({ length: time.n + 1 }, (_, i) => html`<span>${i}</span>`)}</span></span>`
    const line = fastest === 'you' ? w.youFastest : w.fastestLine(name(fastest.who), w.time(fastest.seconds))
    return {
      color: 'yellow',
      more: fastest === 'you' ? 'w-first' : '',
      inner: html`${say(html`${big(time.long)} ${tail(w.openedTail)}`, line, w.openedLead)}${land(html`${hill(62, 60, 62, 26)}
        ${fastest !== 'you' && html`${actor(fastest.who, { x: 82, y: 58, pc: [92, 58], cl: [92, 26], size: 'S', act: 'w-fastest' })}${sign(w.fastestSign(w.time(fastest.seconds)), 46, 60, 'w-little', 77, [68, 26])}`}
        ${actor(you!, { x: 29, pc: [55, 0], cl: [20, 0], size: 'L', you: true })}${sign(html`${roll} ${time.unit}`, 78, 0, 'w-edge w-clock', 80, [58, 0])}`)}`,
    }
  }

  /* The animals: one of every other kind stands in two rows. The moment: you and one of your own kind high-five, or you jump if you are the only one. */
  const animals = ({ animal, mine, rest, others }: Extract<Slide, { kind: 'animals' }>): View => {
    const count = mine.length + 1
    // Where k kinds stand: on a phone in a near row (row2) and a far one (row3), in a wide window in a group each side of the middle.
    const near = [[], [50], [30, 70], [18, 50, 82], [30, 70], [30, 70], [18, 50, 82]][rest.length]!
    const far = [[], [], [], [], [30, 70], [18, 50, 82], [18, 50, 82]][rest.length]!
    const left: Spot[][] = [[], [[16, 20]], [[9, 34], [23, 20]], [[6.5, 34], [16, 20], [26, 34]]]
    const right: Spot[][] = [[], [[84, 20]], [[77, 20], [91, 34]], [[73, 34], [83.5, 20], [94, 34]]]
    const wide = [...left[Math.ceil(rest.length / 2)]!, ...right[Math.floor(rest.length / 2)]!]
    const phone = [...far.map((x) => [x, 68, 'w-row3'] as const), ...near.map((x) => [x, 40, 'w-row2'] as const)]
    const other = mine[0]
    return {
      color: 'mint',
      inner: html`${say(html`${big(w.count(animal, count))} ${tail(w.kindTail(mine.map((p) => p.name), count))}`, w.others[others])}${land(html`
        ${hill(66, 20, 30)}${hill(38, 110, 30)}
        ${rest.map(({ animal: kind, count: n, who }, i) => {
          const [x, y, row] = phone[i]!
          const label = w.count(kind, n)
          // A long name of a kind, such as owls in Greek, is a little smaller in a wide window, so it stays clear of the edge and its neighbours.
          return actor(who, { x, y, pc: wide[i], size: 'T', act: row, tag: label.length > 12 ? html`<span class="w-longer">${label}</span>` : label })
        })}
        ${other
          ? html`${actor(you!, { x: 28, pc: [42, 0], mood: 'idle w-cheer', act: 'w-five', tag: w.you, you: true })}${actor(other, { x: 72, pc: [58, 0], mood: 'idle w-cheer', act: 'w-five w-other', tag: short(other.name) })}
            <span class="w-clap" style="--x:50;--px:50">${raw(art.spark())}</span>`
          : actor(you!, { x: 50, pc: [50, 0], mood: 'idle w-cheer', act: 'w-leap', tag: w.you, you: true })}`)}`,
    }
  }

  /** The moment: a short drum roll, the lid comes off and your Santa comes out, and only then their name, the sad face of a wrong guess
      or the sign of a right one. Until then nothing gives the answer away. With no guess the box stands alone in the middle. */
  const burst = [[-150, -40], [-110, -150], [0, -190], [110, -150], [150, -40], [-60, -95], [60, -95]].map(([x, y]) => html`<i style="--bx:${x};--by:${y}">${raw(art.spark())}</i>`)
  const guesses = ({ santa, guess, count }: Extract<Slide, { kind: 'guesses' }>): View => {
    const right = guess !== null && guess.id === santa?.id
    const x = guess ? 70 : 50
    const side = !guess ? '' : right
      ? sign(w.guessedRight, 0, 0, 'w-little w-happy', 0, [32, 0])
      : actor(guess, { x: 24, pc: [20, 0], cl: [26, 0], size: 'S', tag: w.guessed(short(guess.name)), act: 'w-guessed', art: html`${figure(guess, 'idle')}${figure(guess, 'sad')}` })
    return {
      color: 'orange',
      more: santa ? '' : 'w-gone-santa',
      inner: html`${say(html`<span class="w-answer ${name(santa).length > 16 && 'w-long'}"><span>${fit(name(santa))}</span></span>`, w.rightCount(count.right, count.all), w.santaWas)}${land(html`
        ${hill(56, 30, 45, 10)}${tree(20, 54, [8, 43], [8, 10])}${tree(84, 54, [92, 43], [94, 10])}${side}
        <div class="w-surprise" style="--x:${x}"><span class="w-burst">${burst}</span><span class="w-out">${figure(santa, 'idle w-cheer')}</span>${raw(art.box())}</div>
        <div class="w-cap" style="--x:${x}">${raw(art.lid())}</div>`)}`,
    }
  }

  /* The gifts are all there, to read and vote on, with everyone looking over the top of theirs. After a vote the counts stamp on. */
  const gifts = (): View => {
    const story = current()
    const done = story.vote !== null && story.votes !== null
    const list = giftList(story)
    const top = Math.max(...list.map((g) => g.count))
    let v = 0
    /* Every card keeps the room of the biggest stamp it can get, its votes and yours, from before the vote on,
       so nothing moves and no word is covered when the stamps land. Until then the stamp is there but not seen. */
    const stamp = (g: (typeof list)[number]) => {
      const shown = done && g.count > 0
      return html`<em class="${shown ? 'w-shown' : 'w-room'}" ${shown ? html`style="--v:${v++}"` : html`aria-hidden="true"`}><span class="w-most">${w.votes(g.most)}</span><span>${shown && w.votes(g.count)}</span>${shown && g.picked && icon('check', 16)}</em>`
    }
    return {
      color: 'lime',
      inner: html`${say(html`${w.gifts}`, '', '', held(ballot.problem ?? (done ? w.voted : w.vote), done ? w.vote : w.voted))}<ul class="w-bank ${done && 'w-voted'}"><i class="w-flurry" aria-hidden="true"></i>${list.map((g, i) => {
        const inner = html`<span class="w-peek">${figure(g.who, done && g.count === top ? 'idle w-cheer' : 'idle', ['', 'late', 'later'][i % 3])}</span><span class="w-card">${stamp(g)}<small>${g.mine ? w.yours : g.who.name}</small> <span>${g.text}</span></span>`
        return html`<li style="--i:${i}">${g.mine ? html`<div class="w-pickable w-mine">${inner}</div>` : html`<button class="w-pickable" data-vote="${g.who.id}" aria-pressed="${String(g.picked)}" ${ballot.busy && html`aria-busy="true"`}>${inner}</button>`}</li>`
      })}</ul><div class="w-floor"></div>`,
    }
  }

  /* The thank-you: the note is there at once. The moment: three hearts fly from your gift to them. */
  const thanks = (slide: Extract<Slide, { kind: 'thanks' }>): View => ({
    color: 'pink',
    inner: html`${say(fit(extra?.title(lang, slide) ?? slide.from.name), w.forYou, w.thanks)}<blockquote class="w-bubble ${slide.text.length > 120 && 'w-lots'}"><p>${slide.text}</p><i></i></blockquote>${land(html`
      ${hill(40, 70)}${tree(12, 37, [94, 37])}${actor(slide.from, { x: 50, size: 'L', mood: 'idle w-cheer', more: html`<span class="w-heart w-h1">${raw(art.heart())}</span><span class="w-heart w-h2">${raw(art.heart())}</span><span class="w-heart w-h3">${raw(art.heart())}</span>` })}
      <div class="w-actor w-present-for" style="--x:85;--y:0;--px:89;--py:0"><i class="prop"></i></div>`)}`,
  })

  /** Everyone together under the stars, posing in the camera's frame. The moment: they jump all at once and the camera flashes.
      Someone who left still took part: a snowman stands in their place. */
  const stars = [[8, 92], [30, 80], [52, 96], [74, 84], [92, 70], [18, 60], [64, 66], [42, 56]].map(([x, y], i) => html`<span class="w-star w-dab" style="--x:${x};--y:${y};--d:${(i % 4) * 0.7}s">${raw(art.star())}</span>`)
  const ending = ({ total, crowd }: Extract<Slide, { kind: 'ending' }>): View => ({
    color: 'night',
    more: crowd.many ? 'w-many' : '',
    inner: html`${say(html`${w.endTitle}`, '', w.people(total))}${land(html`${stars}<span class="w-moon">${raw(art.moon())}</span>${hill(30, 50, 34)}${tree(5, 29, [4, 33])}${crowd.hidden === 0 && tree(95, 29, [96, 33])}
      ${people(crowd, { size: 'M', mood: 'idle w-cheer', act: 'w-leap' }, { size: 'S', mood: 'idle w-cheer', act: 'w-leap w-back' }, {})}
      <i class="w-finder"><i></i><i></i><i></i><i></i></i><i class="w-flash"></i>`)}`,
  })

  /* Share. The moment: the picture slides out of a slot, like an instant photo. */
  const share = (): View => {
    const src = picture()
    // Without the picture the slide says so, with no buttons that do nothing.
    if (src === false) return { color: 'yellow', next: w.done, inner: html`<div class="w-sharing">${say(html`${w.share}`, w.noPicture)}</div><div class="w-floor"></div>` }
    return {
      color: 'yellow',
      next: w.done,
      inner: html`<div class="w-sharing">${say(html`${w.share}`, w.shareText)}<div class="w-eject"><i class="w-slot"></i><div class="w-out"><div class="w-frame">
        <img class="w-picture" alt="${w.picture}" ${src && html`src="${src}"`}></div></div></div>
        <div class="w-two"><button class="btn" data-story="share">${icon('share')}${w.shareIt}</button><button class="btn plain" data-story="save">${w.save}</button></div></div><div class="w-floor"></div>`,
    }
  }

  const more = extra && extra.views({ lang, you: you!, youWord: w.you, html, raw, say, sentences, land, hill, spot, figure, short })
  return { cover, arrival, opening, animals, guesses, gifts, thanks, ending, share, ...(more && { more }) }
}

/** Only the person's own numbers, as the share picture says them. */
export const statWords = (lang: Language, stat: Stat): [string, string] => {
  const w = words[lang]
  return stat.kind === 'arrival' ? w.stat.arrival(stat.rank) : stat.kind === 'opening' ? w.stat.opening(w.time(stat.seconds)) : w.stat.kind(stat.animal, stat.count)
}

/** Each step, in order. The three steps of two people who had each other fill one mark, like the guess slide they replace. */
export function stepsOf(slides: Slide[], v: ReturnType<typeof views>): Step[] {
  return slides.flatMap((slide, mark): Step[] => {
    const step = (view: () => View): Step => ({ mark, kind: slide.kind, view })
    switch (slide.kind) {
      case 'cover': return [step(() => v.cover(slide))]
      case 'arrival': return [step(() => v.arrival(slide))]
      case 'opening': return [step(() => v.opening(slide))]
      case 'animals': return [step(() => v.animals(slide))]
      case 'guesses': return [step(() => v.guesses(slide)), ...((extra && v.more?.steps(slide, step)) || [])]
      case 'gifts': return [step(() => v.gifts())]
      case 'thanks': return [step(() => v.thanks(slide))]
      case 'ending': return [step(() => v.ending(slide))]
      case 'share': return [step(() => v.share())]
    }
  })
}
