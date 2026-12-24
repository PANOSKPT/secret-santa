import { animals, api, Problem, type Animal, type GuessList, type Match, type Me, type Opened } from './api.ts'
import { arrived, seen } from './count.ts'
import { news, sharePath, today, type News } from './news.ts'
import { humanToken, isInAppBrowser, showGoogleButton, startHumanCheck } from './outside.ts'
import * as ui from './ui.ts'
import {
  actions,
  ask,
  bar,
  currentScreen,
  face,
  head,
  html,
  icon,
  isBusy,
  languageSwitch,
  note,
  problemBox,
  redraw,
  run,
  scene,
  show,
  sprite,
  stage,
  state,
  textIn,
  type Html,
} from './ui.ts'
import { language, words, type Language } from './words.ts'

const WAIT_MS = 15 * 60 * 1000
const CHECK_EVERY_MS = 15 * 1000
/** The match gets a moment to itself before any news. */
const NEWS_AFTER_MATCH_MS = 2000

/** From an invite link, which can carry it after the #. Browsers never send that part to a server. */
let invited = ''
/** The group password once the server has accepted it. Kept only in memory, because login needs it too. */
let password = ''
/** The update a share link points to, until the first screen shows it. */
let shared = news.find((entry) => (['en', 'el'] as const).some((language) => sharePath(entry, language) === location.pathname))

function setMe(me: Me | null) {
  state.me = me
  if (me) setLanguage(me.language)
}

/* Joining */

const passwordForm = (again = false) => html`<div class="snow"><form data-do="password">
  <label class="field ${again && 'bad'}"><span>${words().groupPassword}</span>
  <input name="password" value="${again ? '' : invited}" autocomplete="off" autocapitalize="none" spellcheck="false" required data-invalid="${words().typePassword}" ${again && html`aria-invalid="true" aria-describedby="wrong"`}></label>
  <div id="human"></div><button class="btn">${again ? words().tryAgain : words().letMeIn}</button></form>${haveAccount()}
  <div class="foot"><a class="link" href="/privacy">${words().privacy}</a>${languageSwitch()}</div></div>`
const haveAccount = () => html`<button class="link" data-do="google">${words().haveAccount}</button>`

function passwordScreen(isNew = false) {
  show('password', () => scene('sky', html`${head(words().secretWord, isNew && words().newHere)}${stage(sprite('penguin', 'idle'))}${passwordForm()}`),
    { after: startHumanCheck })
}

function wrongScreen() {
  password = ''
  show('wrong', () => scene('coral', html`${head(words().wrongPassword, html`<span id="wrong">${words().wrongPasswordText}</span>`)}
    ${stage(sprite('penguin', 'sad'))}${passwordForm(true)}`), { after: startHumanCheck })
}

function lockedScreen() {
  password = ''
  const until = Date.now() + WAIT_MS
  show('locked', () => scene('lilac', html`<div class="sky"><h1 tabindex="-1">${words().tooManyTries}</h1><p>${words().tooManyTriesText}</p>
    <p class="big" id="clock" role="timer"></p></div>${stage(sprite('penguin', 'sleepy'))}
    <div class="snow"><p>${words().askForPassword}</p>${haveAccount()}${languageSwitch()}</div>`), { after: () => countDown(until) })
}

function countDown(until: number) {
  const clock = document.getElementById('clock')!
  const tick = () => {
    if (!clock.isConnected) return clearInterval(timer)
    const left = Math.ceil((until - Date.now()) / 1000)
    if (left <= 0) return passwordScreen()
    clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  }
  const timer = setInterval(tick, 1000)
  tick()
}

const googleScreen = (problem?: Problem) =>
  showGoogleScreen(() => html`<button class="btn" disabled>${words().loading}</button>`, problem, loadGoogleButton)

async function loadGoogleButton() {
  if (password) startHumanCheck()
  const box = document.getElementById('google')!
  try {
    // Nothing else can be pressed while a login runs, because a second one would fail.
    await showGoogleButton(box, (idToken) => void run(box, () => login(idToken)))
  } catch (error) {
    if (box.isConnected) showGoogleScreen(() => html`<button class="btn" data-do="google">${words().tryAgain}</button>`, error as Problem)
  }
}

function showGoogleScreen(button: () => Html, problem?: Problem, after?: () => void) {
  const title = () =>
    password ? head(words().rightPassword, words().rightPasswordText) : head(words().welcomeBack, words().welcomeBackText)
  show('google', () => scene(problem ? 'coral' : 'lime', html`${title()}${stage(sprite('penguin', problem ? 'sad' : 'excited'))}
    <div class="snow">${problem && problemBox(problem.text)}<div id="human"></div><div id="google">${button()}</div>
    ${!password && html`<button class="link" data-do="newHere">${words().imNew}</button>`}${languageSwitch()}</div>`), { after })
}

async function login(idToken: string) {
  const box = document.getElementById('google')
  if (!box) return
  box.className = ''
  box.innerHTML = html`<button class="btn" disabled>${words().loggingIn}</button>`.text
  try {
    await api('POST /api/login', { idToken, language: language(), ...(password && { password, turnstile: await humanToken() }) })
    setMe(await api<Me>('GET /api/me'))
    password = ''
    home()
  } catch (error) {
    const problem = error instanceof Problem ? error : new Problem('server-error')
    if (problem.code === 'password-needed') passwordScreen(true)
    else if (!passwordRefused(problem)) googleScreen(problem)
  }
}

function passwordRefused(error: unknown) {
  if (!(error instanceof Problem)) return false
  if (error.code === 'wrong-password') wrongScreen()
  else if (error.code === 'too-many-tries') lockedScreen()
  else return false
  return true
}

const inAppScreen = () =>
  show('in-app', () => scene('coral', html`${head(words().openInBrowser, words().openInBrowserText)}
    ${stage(sprite('penguin', 'sad'))}<div class="snow"><p>${words().openInBrowserHow}</p>${languageSwitch()}</div>`))

/* Name and animal. The big animal opens a grid of all of them. The grid sits beside the screen, and its radios join the form by its id. */

const isAnimal = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement && target.name === 'animal'
const picker = () => document.getElementById('picker') as HTMLDialogElement

/** Someone without an animal yet sees a gift, so nobody gets one they did not pick. */
const bigAnimal = (animal: Animal | null, mood: 'idle' | 'excited' = 'idle') => html`${animal ? sprite(animal, mood) : html`<i class="sprite gift" aria-hidden="true"></i>`}
  ${animal && html`<span class="sr">${words().animals[animal]},</span>`} <span class="tip">${animal ? words().tapToChange : words().tapToPick}</span>`

const animalPicker = (me: Me) => html`<div class="stage picking"><button type="button" class="pick" data-do="pickAnimal" aria-haspopup="dialog">${bigAnimal(me.animal)}</button></div>`

const animalGrid = (me: Me) => html`<dialog class="picker" id="picker" aria-labelledby="picker-title"><div class="snow">
  <div class="spread"><h2 id="picker-title">${words().pickAnimal}</h2><button type="button" class="round" data-do="closePicker" aria-label="${words().close}">${icon('cross')}</button></div>
  <div class="animals" role="radiogroup" aria-labelledby="picker-title">${animals.map((animal, i) => {
    const picked = animal === me.animal
    return html`<label><input type="radio" name="animal" value="${animal}" form="me" ${picked && html`checked`}>
      ${sprite(animal, picked ? 'excited' : 'idle', ['', 'late', 'later'][i % 3])}<span>${words().animals[animal]}</span></label>`
  })}</div></div></dialog>`

const nameField = (me: Me) => html`<label class="field"><span>${words().yourName}</span><input name="name" value="${me.name}" maxlength="40" pattern=".*\\S.*" data-invalid="${words().typeName}" autocomplete="name" required></label>`

function openPicker() {
  picker().showModal()
  ;(picker().querySelector<HTMLElement>('input:checked') ?? picker().querySelector('input'))!.focus()
}

document.addEventListener('change', ({ target }) => {
  if (!isAnimal(target)) return
  document.querySelector('.pick')!.innerHTML = bigAnimal(target.value as Animal, 'excited').text
  for (const el of picker().querySelectorAll('.sprite')) {
    const picked = el.classList.contains(target.value)
    el.classList.toggle('excited', picked)
    el.classList.toggle('idle', !picked)
  }
})
// A tap on an animal, or on the dimmed page around the grid, closes it. Arrow keys only move the pick, so Enter closes.
document.addEventListener('click', ({ target, detail }) => {
  if ((isAnimal(target) && detail) || target === picker()) picker().close()
})
document.addEventListener('keydown', (event) => {
  if (!isAnimal(event.target) || event.key !== 'Enter') return
  event.preventDefault()
  picker().close()
})

async function saveProfile(form: HTMLElement) {
  const saved = await api<Match>('PATCH /api/me', { name: textIn(form, 'name'), animal: textIn(form, 'animal') })
  state.me = { ...state.me!, ...saved }
}

const profileScreen = (me: Me) =>
  show('profile', () => html`${scene('orange', html`${head(words().whoAreYou, words().whoAreYouText)}${animalPicker(me)}
    <div class="snow"><form id="me" data-do="profile">${nameField(me)}<button class="btn">${words().thatsMe}</button></form></div>`)}${animalGrid(me)}`)

function settingsScreen(saved = false) {
  const me = state.me!
  show('settings', () => html`${scene('lilac', html`<div class="bar"><button class="round" data-do="home" aria-label="${words().back}">${icon('back')}</button></div>
    ${head(words().settings)}${animalPicker(me)}
    <div class="snow"><form id="me" data-do="saveSettings">${nameField(me)}<button class="btn">${words().save}</button></form>${saved && note(words().saved)}
    ${languageSwitch()}
    <button class="link" data-do="whatsNew">${words().whatsNew}</button>
    <button class="btn plain" data-do="logout">${words().logOut}</button>
    ${me.isAdmin ? html`<p>${words().adminStays}</p>` : html`<button class="link" data-do="askDelete">${words().deleteAccount}</button>`}</div>`)}${animalGrid(me)}`, { keep: saved })
}

/* Waiting */

const approvalScreen = (me: Me) =>
  show('approval', () => scene('mint', html`${head(words().knockKnock, words().knockKnockText)}${stage(sprite(me.animal, 'idle'))}
    <div class="snow"><button class="link" data-do="logout">${words().wrongAccount}</button></div>`), { after: offerNews })

const waitingScreen = () =>
  show('waiting', () => scene('night', html`${bar()}<div class="sky night"><h1 tabindex="-1">${words().inTheHat}</h1><p>${words().inTheHatText}</p></div>
    ${stage(html`${sprite('reindeer', 'sleepy')}${sprite('cat', 'sleepy', 'late')}${sprite('penguin', 'sleepy', 'later')}${sprite('bear', 'sleepy', 'late')}`, 'crowd')}
    <div class="snow"><p>${words().sleepWell}</p></div>`, 'dim'), { after: offerNews })

/* The match. It is fetched when the curtain opens and is in the page only while it is showing. */

const matchScene = (title: Html, animal: Animal | null, guess?: Html) => scene('yellow', html`${bar()}
  <div class="sky">${title}</div>${stage(html`${sprite(animal, 'excited')}<i class="prop"></i>`)}
  <div class="snow">${guess}<button class="btn" data-do="home">${words().hideIt}</button></div>`)

/** Only while the match or the list of guesses is showing. Going home forgets it. */
let opened: Opened | undefined
let guessable: GuessList['people'] = []

const guessButton = ({ guess }: Opened) => html`<button type="button" class="guess" data-do="pickGuess">
  ${guess ? face(guess.animal) : html`<span class="face unknown">${icon('question', 27)}</span>`}
  <span class="who">${guess && html`<small>${words().yourGuess}</small>`}${guess ? guess.name : words().whoHasYou}</span>
  <span class="tag">${guess ? words().changeGuess : words().takeGuess}</span></button>`

/** The site counts days in Greek time, wherever the phone is. */
function countdown() {
  const today = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Athens' })
  const days = (Date.parse(state.me?.giftDay ?? '') - Date.parse(today)) / 86_400_000
  return days >= 0 && html`<p class="countdown">${words().untilGifts(days)}</p>`
}

function matchScreen(match: Opened) {
  opened = match
  const { name, animal } = match
  const longestWord = Math.max(...name.split(/[\s-]/).map((word) => word.length))
  show('match', () => matchScene(html`<h1 tabindex="-1" class="name ${name.length > 8 && 'long'}" style="--letters:${longestWord + 1}">
    <span class="lead">${words().buyingFor}</span>${name}</h1>${countdown()}`, animal, guessButton(match)), { after: () => setTimeout(() => currentScreen() === 'match' && offerNews(), NEWS_AFTER_MATCH_MS) })
}

/** Everyone else in the draw, and which one they picked. */
function guessScreen({ guess, people }: GuessList, problem?: Problem) {
  guessable = people
  show('guess', () => scene('yellow', html`<div class="bar"><button class="round" data-do="backToMatch" aria-label="${words().back}">${icon('back')}</button></div>
    <div class="top"><h1 tabindex="-1">${words().whoHasYou}</h1></div>
    <div class="snow"><p>${words().guessText}</p>${problem && problemBox(problem.text)}<ul class="cast-list" role="list">${people.map(({ id, name, animal }, i) => html`<li>
      <button type="button" data-do="guess" data-id="${id}" aria-pressed="${id === guess ? 'true' : 'false'}">
      ${animal ? sprite(animal, id === guess ? 'excited' : 'idle', ['', 'late', 'later'][i % 3]) : html`<i class="sprite" aria-hidden="true"></i>`}<span>${name}</span></button></li>`)}</ul></div>`, 'long'))
}

/** The match again, with the focus on the guess they came from. */
function backToMatch() {
  if (!opened) return home()
  matchScreen(opened)
  document.querySelector<HTMLElement>('.guess')!.focus({ preventScroll: true })
}

async function saveGuess(button: HTMLElement) {
  const { id } = button.dataset
  try {
    await api('POST /api/guess', { id })
  } catch (error) {
    if (error instanceof Problem && error.code === 'guesses-closed') return void (await stillHere())
    // They left while the list was open, so it is out of date.
    if (!(error instanceof Problem) || error.code !== 'not-in-draw') throw error
    return guessScreen(await api<GuessList>('GET /api/guess'), error)
  }
  if (opened) opened.guess = guessable.find((person) => person.id === id)!
  if (currentScreen() === 'guess') backToMatch()
}

function curtainScreen(me: Me) {
  show('curtain', () => html`<div class="curtain">${scene('pink', html`${bar()}${head(words().matchReady)}${stage(sprite(me.animal, 'excited'))}
      <div class="snow"><p class="hint">${icon('up', 27)}<span class="touch">${words().swipeUp}</span><span class="mouse">${words().orDrag}</span></p><button class="btn" data-do="open">${words().showMe}</button></div>`)}</div>
    <div class="screen behind" inert>${matchScene(html`<h1><span class="lead">${words().buyingFor}</span></h1>`, null)}</div>`, { after: letCurtainSlide })
}

function letCurtainSlide() {
  const curtain = document.querySelector<HTMLElement>('.curtain')!
  const distance = curtain.offsetHeight * 0.6
  let from: number | undefined
  const pulled = (event: PointerEvent) => Math.min(distance, Math.max(0, from! - event.clientY))
  const letGo = () => {
    from = undefined
    curtain.classList.remove('dragging')
    curtain.style.transform = ''
  }
  curtain.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || isBusy() || (event.target as Element).closest('button')) return
    from = event.clientY
    curtain.setPointerCapture(event.pointerId)
    curtain.classList.add('dragging')
  })
  curtain.addEventListener('pointermove', (event) => {
    if (from !== undefined) curtain.style.transform = `translateY(${-pulled(event)}px)`
  })
  curtain.addEventListener('pointercancel', letGo)
  curtain.addEventListener('pointerup', (event) => {
    if (from === undefined) return
    const farEnough = pulled(event) > distance * 0.35
    letGo()
    if (farEnough) run(curtain.querySelector<HTMLElement>('[data-do=open]')!, openCurtain)
  })
}

async function openCurtain() {
  const curtain = document.querySelector<HTMLElement>('.curtain')!
  const slideMs = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380
  curtain.style.transform = 'translateY(-105%)'
  try {
    const [match] = await Promise.all([api<Opened>('POST /api/match'), new Promise((done) => setTimeout(done, slideMs))])
    state.me = { ...state.me!, match: 'opened' }
    matchScreen(match)
  } catch (error) {
    curtain.style.transform = ''
    throw error
  }
}

/* What's new. The newest entry opens once on each phone, over a home screen but never over the curtain.
   Opening it remembers it, so a screen change that closes it cannot bring it back. */

const newsCard = document.getElementById('news') as HTMLDialogElement

function seenNews() {
  try {
    return localStorage.newsSeen ?? ''
  } catch {
    return '' // This browser blocks storage, so the card comes back with each visit.
  }
}
function rememberNews() {
  try {
    if (news[0]) localStorage.newsSeen = news[0].id
  } catch {
    // The same.
  }
}

const isNew = () => !!news[0] && seenNews() !== news[0].id
/** The pop-up hides it from screen readers, which read the title first; the Updates page keeps it as news. */
const sticker = (hidden = false) => html`<span class="sticker" ${hidden && html`aria-hidden="true"`}>${words().newSticker}</span>`
const cast = (entry: News) => html`<div class="cast" aria-hidden="true">${entry.animals.map((animal) => sprite(animal, 'excited'))}</div>`
const newsAction = (entry: News) => entry.action && html`<button class="btn" data-do="${entry.action.do}">${entry.action[language()]}</button>`
const shareButton = (entry: News) =>
  html`<button type="button" class="link share" data-do="share" data-id="${entry.id}">${icon('share')}<span aria-live="polite">${words().share}</span></button>`

function openNews() {
  const entry = news[0]
  if (!entry || newsCard.open) return
  const { title, text } = entry[language()]
  newsCard.innerHTML = html`<header>${sticker(true)}
    <button type="button" class="round" data-do="closeNews" aria-label="${words().close}">${icon('cross')}</button>${cast(entry)}</header>
    <div class="snow"><h2 id="news-title">${title}</h2><p id="news-text">${text}</p>
    ${newsAction(entry) || html`<button class="btn" data-do="closeNews">${words().gotIt}</button>`}${shareButton(entry)}</div>`.text
  newsCard.querySelector<HTMLElement>('.btn')!.autofocus = true
  newsCard.showModal()
  rememberNews()
}

const offerNews = () => isNew() && openNews()

/** One update on a page. Someone logged out gets neither its button nor Share. */
function updateCard(entry: News, { fresh = false, member = true } = {}) {
  const day = new Intl.DateTimeFormat(language() === 'el' ? 'el' : 'en-GB', { day: 'numeric', month: 'long' })
  const { title, text } = entry[language()]
  const date = entry.date ?? today()
  return html`<li class="news"><article aria-labelledby="update-${entry.id}"><header>${fresh && sticker()}${cast(entry)}</header>
    <div class="snow"><time datetime="${date}">${day.format(new Date(`${date}T12:00`))}</time>
    <h2 id="update-${entry.id}" tabindex="-1">${title}</h2><p>${text}</p>${member && html`${newsAction(entry)}${shareButton(entry)}`}</div></article></li>`
}

/** Every update, newest first, as a stream of cards like the one that pops up. Seeing it here counts as seeing the newest.
    From a share link it starts at that card, and Back goes home. */
function updatesScreen(linked?: News) {
  const fresh = isNew()
  rememberNews()
  show('updates', () => scene('sky', html`<div class="bar"><button class="round" data-do="${linked ? 'home' : 'backFromUpdates'}" aria-label="${words().back}">${icon('back')}</button></div>
    <div class="top"><h1 tabindex="-1">${words().updates}</h1>${sprite('owl', 'idle')}</div>
    <div class="snow"><ol class="updates" role="list">${news.map((entry, i) => updateCard(entry, { fresh: i === 0 && fresh }))}</ol></div>`, 'long reading'),
    { after: () => linked && document.getElementById(`update-${linked.id}`)!.focus() })
}

/** A share link opened by someone logged out shows only that update, which holds nothing private, and the way in. */
const sharedScreen = (entry: News) =>
  show('shared', () => scene('sky', html`<div class="top"><h1 tabindex="-1">Secret Santa</h1>${sprite('owl', 'idle')}</div>
    <div class="snow"><ol class="updates" role="list">${updateCard(entry, { member: false })}</ol>
    <button class="btn" data-do="enter">${words().joinOrLogIn}</button>${languageSwitch()}</div>`, 'long reading'))

/** What was typed or picked in Settings before opening Updates, so coming back loses nothing. */
let unsaved: { name: string; animal: string } | undefined

function settingsAgain() {
  settingsScreen()
  if (!unsaved) return
  document.querySelector<HTMLInputElement>('#me [name=name]')!.value = unsaved.name
  const animal = document.querySelector<HTMLInputElement>(`[name=animal][value="${unsaved.animal}"]`)
  if (animal && !animal.checked) {
    animal.checked = true
    animal.dispatchEvent(new Event('change', { bubbles: true }))
  }
  unsaved = undefined
}

newsCard.addEventListener('click', ({ target }) => target === newsCard && newsCard.close())

/* Which page is next, and keeping it up to date */

function home() {
  opened = undefined
  guessable = []
  const { me } = state
  if (!me) isInAppBrowser() ? inAppScreen() : passwordScreen()
  else if (!me.animal) profileScreen(me)
  else if (me.status === 'pending') approvalScreen(me)
  else if (me.page) return openPage(me.page)
  else if (!me.match) waitingScreen()
  else curtainScreen(me)
}

const brokenScreen = (problem: Problem) =>
  show('broken', () => scene('coral', html`${head(words().didntWork, problem.text)}${stage(sprite('penguin', 'sad'))}
    <div class="snow"><button class="btn" data-do="start">${words().tryAgain}</button>${languageSwitch()}</div>`))

/** A page that is not in these files. The server hands out its script, with its own words and styles. */
async function openPage(path: string) {
  try {
    const { open } = await import(/* @vite-ignore */ path)
    await open({ ...ui, api, language, stillHere, offerNews, seen })
    arrived('curtain') // It is their home screen now.
  } catch (error) {
    brokenScreen(error instanceof Problem ? error : new Problem('offline'))
  }
}

async function stillHere() {
  const before = state.me?.page
  setMe(await api<Me>('GET /api/me'))
  if (state.me!.page === before) return true
  await home()
  return false
}

async function refresh() {
  const before = state.me
  if (!before || isBusy()) return
  let now: Me | null
  try {
    now = await api<Me>('GET /api/me')
  } catch (error) {
    if (!(error instanceof Problem) || error.code !== 'logged-out') return // The next check may work.
    now = null
  }
  // Something the person did meanwhile is newer than this answer.
  if (isBusy() || state.me !== before || JSON.stringify(now) === JSON.stringify(before)) return
  setMe(now)
  if (!now || ['approval', 'waiting', 'curtain', 'match', 'guess'].includes(currentScreen()!) || (currentScreen() === 'page' && now.page !== before.page)) home()
}
setInterval(() => {
  if (!document.hidden && ['approval', 'waiting'].includes(currentScreen()!)) refresh()
}, CHECK_EVERY_MS)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh()
})

async function start() {
  try {
    setMe(await api<Me>('GET /api/me'))
  } catch (error) {
    if ((error as Problem).code !== 'logged-out') {
      return brokenScreen(error as Problem)
    }
  }
  const linked = shared
  shared = undefined
  if (!linked) return home()
  if (!state.me) return sharedScreen(linked)
  history.replaceState(null, '', '/')
  updatesScreen(linked)
}

Object.assign(actions, {
  start,
  home,
  settings: () => settingsScreen(),
  google: () => googleScreen(),
  newHere: () => passwordScreen(),
  open: openCurtain,
  pickGuess: async () => guessScreen(await api<GuessList>('GET /api/guess')),
  guess: saveGuess,
  backToMatch,

  async password(form: HTMLElement) {
    const typed = textIn(form, 'password')
    try {
      await api('POST /api/password', { password: typed, turnstile: await humanToken() })
    } catch (error) {
      if (passwordRefused(error)) return
      startHumanCheck()
      throw error
    }
    password = typed
    googleScreen()
  },

  async language(button: HTMLElement) {
    const language = button.dataset.id as Language
    if (state.me) state.me = { ...state.me, ...(await api<Partial<Me>>('PATCH /api/me', { language })) }
    setLanguage(language)
    redraw()
  },

  pickAnimal: openPicker,
  closePicker: () => picker().close(),

  whatsNew() {
    const form = document.getElementById('me') as HTMLFormElement
    unsaved = { name: textIn(form, 'name'), animal: textIn(form, 'animal') }
    updatesScreen()
  },
  closeNews: () => newsCard.close(),
  async share(button: HTMLElement) {
    const entry = news.find((entry) => entry.id === button.dataset.id)!
    const url = location.origin + sharePath(entry, language())
    if (navigator.share) {
      try {
        return await navigator.share({ title: entry[language()].title, url })
      } catch (error) {
        if ((error as Error).name === 'AbortError') return // They closed the phone's share sheet.
      }
    }
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // No copying allowed here, so the link itself goes on the button for them to copy by hand.
      button.querySelector('span')!.textContent = url
      return
    }
    button.querySelector('svg')!.outerHTML = icon('check').text
    button.querySelector('span')!.textContent = words().linkCopied
  },
  enter() {
    history.replaceState(null, '', '/')
    home()
  },
  backFromUpdates() {
    settingsAgain()
    document.querySelector<HTMLElement>('[data-do=whatsNew]')!.focus()
  },
  newAnimal() {
    if (currentScreen() === 'updates') settingsAgain()
    else settingsScreen()
    openPicker()
  },

  async profile(form: HTMLElement) {
    if (!textIn(form, 'animal')) return openPicker()
    await saveProfile(form)
    // They just saw every animal in the picker, so new ones are no news.
    rememberNews()
    home()
  },

  async saveSettings(form: HTMLElement) {
    await saveProfile(form)
    settingsScreen(true)
  },

  async logout() {
    await api('POST /api/logout')
    state.me = null
    home()
  },

  askDelete: () =>
    ask({
      careful: true,
      mood: 'sad',
      title: words().deleteTitle,
      text: state.me!.match && !state.me!.page ? words().deleteTextAfterDraw : words().deleteText,
      yes: words().deleteAccount,
      no: words().keepAccount,
      async run() {
        await api('DELETE /api/me')
        state.me = null
        home()
      },
    }),

  admin: async () => (await import('./admin.ts')).openAdmin(),
})

if (location.hash && !isInAppBrowser()) {
  try {
    invited = decodeURIComponent(location.hash.slice(1)).trim()
  } catch {
    // A broken link. They can type it.
  }
  history.replaceState(null, '', location.pathname)
}
// Opening an invite link in a tab that already shows the site changes only the part after the #.
addEventListener('hashchange', () => location.reload())
document.querySelector('[role=status]')!.textContent = words().loading
start()
