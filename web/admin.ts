import { draw, type Problem as DrawProblem, type Rules } from '../src/draw.ts'
import { adminWords as words } from './admin-words.ts'
import { api, Problem, type Match, type Me } from './api.ts'
import type { Activity } from './after/activity.ts'
import type { Steps } from './after/steps.ts'
import * as ui from './ui.ts'
import { language } from './words.ts'
import {
  actions,
  ask,
  bar,
  currentScreen,
  face,
  html,
  icon,
  isBusy,
  note,
  problemBox,
  scene,
  show,
  sprite,
  state,
  textIn,
  type Html,
  type Sky,
} from './ui.ts'

type Person = Me & { email: string; notEmailed: boolean }
type Rule = { a: string; b: string; type: 'block' | 'force' }
type Overview = { people: Person[]; rules: Rule[]; draw: { drawnAt: string; needsRedraw: boolean } | null; page?: string; steps?: Steps; settled?: boolean }
type Tab = 'people' | 'draw' | 'activity' | 'more'

let data: Overview
/** Part of the draw page, which only the admin can fetch. */
let more: typeof import('./after/steps.ts') | undefined
/** The Analytics page, which only the admin can fetch, and what it shows. */
let activity: { page: typeof import('./after/activity.ts'); data: Activity }
/** Who sits out of the draw being prepared. */
let out = new Set<string>()

const approved = () => data.people.filter((p) => p.status === 'approved')
const inDraw = () => data.people.filter((p) => p.match)
const person = (id: string): Match => data.people.find((p) => p.id === id) ?? { name: words().someone, animal: null }
const nameOf = (id: string) => person(id).name

function page(tab: Tab, sky: Sky, title: string, picture: Html, message: Html | undefined, body: Html, keep = !!message) {
  show(`admin-${tab}`, () => scene(sky, html`${bar(true)}
    <div class="top"><h1 tabindex="-1">${title}</h1>${picture}</div>
    <div class="snow"><nav class="tabs" aria-label="${words().nav}">${Object.entries(words().tabs).map(([id, label]) =>
      html`<button data-do="tab" data-id="${id}" ${id === tab && html`aria-current="page"`}>${label}</button>`)}</nav>
    ${data.draw?.needsRedraw && problemBox(words().needsRedraw)}${message}${body}</div>`, 'long'), { keep })
}

/** For the pages from the server. Nothing the admin does in them is counted. */
const kit = { ...ui, api, language, stillHere: async () => true, offerNews() {}, seen() {} }

const pages: Record<Tab, (message?: Html) => void> = {
  people(message) {
    const pending = data.people.filter((p) => p.status === 'pending')
    page('people', 'sky', words().people, sprite('cat', 'idle'), message, html`
      ${pending.length > 0 && html`<section><h2>${words().waiting}</h2><ul class="rows">${pending.map((p) => html`<li class="ask">${face(p.animal)}
        <p class="who">${p.name}<small>${p.email}</small></p>
        <div class="acts"><button class="small yes" data-do="approve" data-id="${p.id}" aria-label="${words().approveName(p.name)}">${words().approve}</button>
        <button class="small square" data-do="decline" data-id="${p.id}" aria-label="${words().declineName(p.name)}">${icon('cross', 14)}</button></div></li>`)}</ul></section>`}
      <section><h2>${words().peopleIn(approved().length)}</h2><ul class="rows">${approved().map((p) => html`<li>${face(p.animal)}
        <p class="who">${p.name}${p.id === state.me!.id && html`<small>${words().youAdmin}</small>`}</p>
        ${p.id !== state.me!.id && html`<button class="small" data-do="askRemove" data-id="${p.id}" aria-label="${words().removeName(p.name)}">${words().remove}</button>`}</li>`)}</ul></section>
      <section><h2>${words().groupPassword}</h2><ul class="rows"><li><p class="who"><small>${words().passwordHidden}</small></p>
        <button class="small" data-do="askPassword">${words().change}</button></li></ul></section>`)
  },

  draw(message) {
    if (!data.draw) return chooser(message)
    const own = more?.drawPage(kit, () => data.steps!, async () => {
      state.me = await api<Me>('GET /api/me')
      await open('draw')
    })
    if (own && 'body' in own) return page('draw', 'orange', own.title, sprite('bear', 'excited'), message, own.body)
    // Only how many, never who: when someone leaves, the one person who gets a new email was buying for them.
    const notEmailed = inDraw().filter((p) => p.notEmailed).length
    page('draw', 'orange', words().drawDone, sprite('bear', 'excited'), message, html`
      ${notEmailed > 0 && html`${problemBox(words().notEmailed(notEmailed))}<button class="btn" data-do="sendEmails">${words().sendAgain}</button>`}
      <p>${words().drawDoneText}</p><button class="btn plain" data-do="tab" data-id="activity">${words().seeSteps}</button>
      ${own?.button}<button class="btn plain" data-do="chooseAgain">${words().drawAgain}</button>
      <section><h2>${words().giftDay}</h2>
      <form data-do="saveDay"><p>${words().giftDayText}</p><label class="field"><span>${words().giftDayLabel}</span>
        <input type="date" name="day" value="${state.me!.giftDay ?? ''}" min="${new Date().toLocaleDateString('sv', { timeZone: 'Europe/Athens' })}" data-invalid="${words().pickDay}" required></label>
        <button class="btn">${words().save}</button>
        ${state.me!.giftDay && html`<button type="button" class="btn plain" data-do="removeDay">${words().removeDay}</button>`}</form></section>`)
  },

  activity(message) {
    page('activity', 'yellow', words().tabs.activity, sprite('owl', 'idle'), message, activity.page.body(kit, activity.data))
  },

  more(message) {
    const pick = (name: string, apart: string, buys: string) => html`<label class="field"><span class="apart">${apart}</span><span class="buys">${buys}</span>
      <select name="${name}" required data-invalid="${words().pickPerson}"><option value="">${words().pick}</option>
      ${approved().map((p) => html`<option value="${p.id}">${p.name}</option>`)}</select></label>`
    page('more', 'lime', words().more, sprite('reindeer', 'idle'), message, html`<section><h2>${words().pairs}</h2><div class="columns">
      <form data-do="addRule"><div class="two">${pick('a', words().person, words().from)}${pick('b', words().and, words().for)}</div>
      <div class="seg" role="radiogroup" aria-label="${words().rule}"><label><input type="radio" name="type" value="block" checked><span>${words().keepApart}</span></label>
      <label><input type="radio" name="type" value="force"><span>${words().buyFor}</span></label></div><button class="btn">${words().addRule}</button></form>
      ${data.rules.length === 0 ? html`<p>${words().noRules}</p>` : html`<ul class="rows">${data.rules.map(({ a, b, type }) => html`<li class="pair">
        ${face(person(a).animal)}<span class="arrow">${icon(type === 'force' ? 'right' : 'cross')}</span>${face(person(b).animal)}
        <span class="half"><p class="who">${type === 'force' ? words().buysForName(nameOf(a), nameOf(b)) : words().keptApart(nameOf(a), nameOf(b))}</p>
        <button class="small square" data-do="removeRule" data-a="${a}" data-b="${b}" aria-label="${words().removeRule(nameOf(a), nameOf(b))}">${icon('cross', 14)}</button></span></li>`)}</ul>`}</div></section>
      <section><h2>${words().emergency}</h2><p>${words().emergencyText}</p>
      ${data.draw ? html`<button class="btn" data-do="askReveal">${words().showAll}</button>` : html`<p class="note">${words().noDraw}</p>`}</section>`)
  },
}

/* The draw */

const chosen = () => approved().map((p) => p.id).filter((id) => !out.has(id))

/** Runs the server's own code on the same people and rules. Only the problem is used. */
function findProblem() {
  const pairs = (type: Rule['type']) => data.rules.filter((r) => r.type === type).map((r) => [r.a, r.b] as const)
  const rules: Rules = { forced: pairs('force'), blocked: pairs('block') }
  const result = draw(chosen(), rules)
  return 'problem' in result ? explain[result.problem](chosen(), rules) : undefined
}

const explain: Record<DrawProblem, (people: string[], rules: Rules) => string> = {
  'too-few-people'(people, { forced }) {
    if (people.length === 0) return words().pick3
    // Whoever is on a closed loop of forced rules is out of the draw's own loop.
    const receiverOf = new Map(forced)
    const onClosedLoop = (id: string) => {
      let at = receiverOf.get(id)
      for (let steps = 0; at !== undefined && at !== id && steps < people.length; steps++) at = receiverOf.get(at)
      return at === id
    }
    const left = people.filter((id) => !onClosedLoop(id)).map(nameOf)
    return words().tooFew(left, left.length < people.length)
  },
  'forced-partner-missing'(people, { forced }) {
    const [giver, receiver] = forced.find(([a, b]) => people.includes(a) !== people.includes(b))!
    return words().partnerMissing(nameOf(giver), nameOf(receiver), nameOf(people.includes(giver) ? receiver : giver))
  },
  'forced-twice'(people, { forced }) {
    const twice = (side: 0 | 1) => people.find((id) => forced.filter((rule) => rule[side] === id).length > 1)
    const giver = twice(0)
    return giver ? words().givesTwice(nameOf(giver)) : words().getsTwice(nameOf(twice(1)!))
  },
  'forced-and-blocked': () => words().forcedAndBlocked,
  'too-many-blocks': () => words().tooManyBlocks,
}

function chooser(message?: Html, keep?: boolean) {
  const problem = findProblem()
  const again = !!data.draw
  page('draw', 'orange', again ? words().drawAgain : words().draw, sprite('bear', problem ? 'sad' : 'idle'), message, html`
    <section><h2>${words().whosIn}</h2><ul class="rows">${approved().map((p) => html`<li><button class="switch" id="in-${p.id}" role="switch" aria-checked="${out.has(p.id) ? 'false' : 'true'}" data-do="toggle" data-id="${p.id}">
      ${face(p.animal)}<span class="who">${p.name}</span><i class="knob"></i></button></li>`)}</ul></section>
    ${problem && problemBox(problem)}
    <button class="btn" data-do="askDraw" ${problem && html`disabled`}>${words().drawNames(chosen().length)}</button>`, keep)
}

async function startDraw() {
  const again = !!data.draw
  try {
    await api('POST /api/admin/draw', { people: chosen(), redraw: again })
  } catch (error) {
    const { code } = error as Problem
    const isStale = code in explain || ['draw-changed', 'already-drawn', 'not-approved'].includes(code)
    if (!isStale) throw error
    await load()
    return pages.draw(problemBox(words().changed))
  }
  // The admin has a match now too.
  state.me = await api<Me>('GET /api/me')
  await load()
  pages.draw(again ? note(words().newDrawDone) : undefined)
}

/* What the buttons do */

async function load() {
  data = await api<Overview>('GET /api/admin')
  more = data.page ? await import(/* @vite-ignore */ data.page) : undefined
}
async function open(tab: Tab, message?: string) {
  if (tab !== 'activity') await load()
  else {
    const { page, ...data } = await api<Activity & { page: string }>('GET /api/admin/activity')
    activity = { page: await import(/* @vite-ignore */ page), data }
  }
  pages[tab](message ? note(message) : undefined)
}
async function setGiftDay(day: string | null, message: string) {
  await api('POST /api/admin/gift-day', { day })
  state.me = await api<Me>('GET /api/me')
  await open('draw', message)
}
const remove = (id: string) => api('POST /api/admin/remove', { id })
const idOf = (button: HTMLElement) => button.dataset.id!

Object.assign(actions, {
  tab(button: HTMLElement) {
    out.clear()
    return open(idOf(button) as Tab)
  },

  async approve(button: HTMLElement) {
    await api('POST /api/admin/approve', { id: idOf(button) })
    await open('people', words().approved(nameOf(idOf(button))))
  },

  async decline(button: HTMLElement) {
    const name = nameOf(idOf(button))
    await remove(idOf(button))
    await open('people', words().declined(name))
  },

  askRemove(button: HTMLElement) {
    const id = idOf(button)
    const { name, animal } = person(id)
    ask({
      careful: true,
      mood: 'sad',
      animal,
      title: words().removeTitle(name),
      text: data.draw && !data.settled ? words().removeTextAfterDraw : words().removeText,
      yes: words().remove,
      no: words().keepThem,
      async run() {
        await remove(id)
        await open('people', words().removed(name))
      },
    })
  },

  askPassword: () =>
    ask({
      mood: 'idle',
      title: words().newPassword,
      text: words().newPasswordText,
      field: html`<label class="field"><span>${words().atLeast8}</span><input name="password" minlength="8" data-invalid="${words().atLeast8}" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>`,
      yes: words().save,
      no: words().cancel,
      async run(form) {
        const password = textIn(form, 'password')
        await api('POST /api/admin/password', { password })
        await open('people', words().passwordSaved(`${location.origin}/#${encodeURIComponent(password)}`))
      },
    }),

  saveDay: (form: HTMLElement) => setGiftDay(textIn(form, 'day'), words().giftDaySaved),
  removeDay: () => setGiftDay(null, words().giftDayRemoved),

  async addRule(form: HTMLElement) {
    const [a, b, type] = ['a', 'b', 'type'].map((name) => textIn(form, name)) as [string, string, string]
    if (a === b) throw new Problem('same-person', words().samePerson)
    // Only two people who each buy for the other may have two rules.
    const between = data.rules.filter((r) => [r.a, r.b].includes(a) && [r.a, r.b].includes(b))
    if (between.some((r) => type === 'block' || r.type === 'block' || r.a === a)) {
      throw new Problem('rule-exists', words().ruleExists(nameOf(a), nameOf(b)))
    }
    const forced = data.rules.filter((r) => r.type === 'force')
    if (type === 'force' && forced.some((r) => r.a === a)) throw new Problem('forced-twice', words().alreadyGives(nameOf(a)))
    if (type === 'force' && forced.some((r) => r.b === b)) throw new Problem('forced-twice', words().alreadyGets(nameOf(b)))
    await api('POST /api/admin/rules', { a, b, type })
    await open('more', words().ruleAdded)
  },

  async removeRule({ dataset: { a, b } }: HTMLElement) {
    await api('DELETE /api/admin/rules', { a, b })
    await open('more', words().ruleRemoved)
  },

  toggle(button: HTMLElement) {
    const id = idOf(button)
    if (!out.delete(id)) out.add(id)
    chooser(undefined, true)
    document.getElementById(`in-${id}`)!.classList.add('flipped') // its knob slides
  },

  chooseAgain() {
    out = new Set(approved().filter((p) => !p.match).map((p) => p.id))
    chooser()
  },

  async sendEmails() {
    await api('POST /api/admin/emails')
    await load()
    pages.draw(inDraw().some((p) => p.notEmailed) ? undefined : note(words().emailsSent))
  },

  askDraw: () =>
    data.draw
      ? ask({
          careful: true,
          mood: 'sad',
          title: words().againTitle,
          text: words().againText,
          yes: words().drawAgain,
          no: words().keepDraw,
          run: startDraw,
        })
      : ask({
          mood: 'excited',
          title: words().startTitle(chosen().length),
          text: words().startText,
          yes: words().start,
          no: words().notYet,
          run: startDraw,
        }),

  askReveal: () =>
    ask({
      careful: true,
      mood: 'idle',
      title: words().showTitle,
      text: words().showText,
      yes: words().showMatches,
      no: words().goBack,
      async run() {
        const matches = await api<{ giver: string; receiver: string }[]>('GET /api/admin/reveal')
        page('more', 'coral', words().everyMatch, sprite('penguin', 'idle'), undefined, html`
          <ul class="rows">${matches.map(({ giver, receiver }) => html`<li class="pair match">${face(person(giver).animal)}<p class="who">${nameOf(giver)}<small>${words().buysFor}</small></p>
            <span class="half"><span class="arrow">${icon('right')}</span>${face(person(receiver).animal)}<p class="who">${nameOf(receiver)}</p></span></li>`)}</ul>
          <button class="btn" data-do="tab" data-id="more">${words().hideMatches}</button>`)
      },
    }),
})

// Someone may have joined while the admin was away.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !isBusy() && currentScreen() === 'admin-people' && !document.querySelector('dialog[open]')) open('people').catch(() => {})
})

export const openAdmin = () => open('people')
