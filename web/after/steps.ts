// The admin's buttons that move the draw on, and what the draw page shows after that.
import type { Kit } from './kit.ts'
import type { Html } from '../ui.ts'

const TRY = '/api/admin/try.js'

export type Steps = { step: 'drawn' | 'gifts' | 'wrapped'; answered: number; people: number; ready: boolean }

const words = {
  en: {
    allHave: 'Everyone has their gift',
    giftsTitle: 'Does everyone have their gift?',
    giftsText: 'Guesses close, and friends are asked about their gift when they open the site. Nobody is emailed. You can step back until Wrapped opens.',
    giftsYes: 'Yes, everyone',
    notYet: 'Not yet',
    given: 'Gifts given',
    answered: (n: number, of: number) => `${n} of ${of} answered`,
    secret: 'Nobody sees what they wrote yet, not even you.',
    openWrapped: 'Open Wrapped',
    notReady: 'The slides aren’t finished, so Wrapped can’t open yet.',
    wrapTitle: 'Open Wrapped?',
    wrapText: 'Everyone can watch it right away, and answers can’t be changed any more. You can’t undo this.',
    missing: (n: number) => (n === 0 ? '' : `${n} ${n === 1 ? 'person' : 'people'} didn’t answer yet. `),
    stepBack: 'Step back',
    backTitle: 'Step back?',
    backText: 'Guesses open again. What friends wrote is kept. Nobody is emailed.',
    stay: 'Stay here',
    isOpen: 'Wrapped is open',
    isOpenText: 'Everyone in the draw can watch it.',
    tryIt: 'Try it with made-up friends',
  },
  el: {
    allHave: 'Όλοι πήραν το δώρο τους',
    giftsTitle: 'Πήραν όλοι το δώρο τους;',
    giftsText: 'Δεν θα μπορούν πια να μαντέψουν και, όταν μπουν στη σελίδα, θα ερωτηθούν για το δώρο τους. Δεν στέλνεται email. Μπορείς να γυρίσεις πίσω μέχρι να ανοίξει το Wrapped.',
    giftsYes: 'Ναι, όλοι',
    notYet: 'Όχι ακόμα',
    given: 'Τα δώρα δόθηκαν',
    answered: (n: number, of: number) => `Απάντησαν: ${n} από ${of}`,
    secret: 'Κανείς δεν βλέπει ακόμα τι έγραψαν, ούτε εσύ.',
    openWrapped: 'Άνοιξε το Wrapped',
    notReady: 'Η ιστορία δεν είναι έτοιμη, οπότε το Wrapped δεν ανοίγει ακόμα.',
    wrapTitle: 'Να ανοίξει το Wrapped;',
    wrapText: 'Όλοι θα μπορούν να το δουν αμέσως και οι απαντήσεις δεν θα αλλάζουν πια. Αυτό δεν αναιρείται.',
    missing: (n: number) => (n === 0 ? '' : n === 1 ? '1 άτομο δεν απάντησε ακόμα. ' : `${n} άτομα δεν απάντησαν ακόμα. `),
    stepBack: 'Ένα βήμα πίσω',
    backTitle: 'Ένα βήμα πίσω;',
    backText: 'Θα μπορούν να μαντέψουν ξανά. Ό,τι έγραψαν μένει. Δεν στέλνεται email.',
    stay: 'Όχι, μένω εδώ',
    isOpen: 'Το Wrapped άνοιξε',
    isOpenText: 'Μπορούν να το δουν όλοι όσοι έπαιξαν.',
    tryIt: 'Δοκίμασέ το με φανταστικούς φίλους',
  },
}

/** What goes on the admin's draw page: a button under the list, or the whole page once the draw has moved on. */
export function drawPage(kit: Kit, steps: () => Steps, reload: () => Promise<void>): { button: Html } | { title: string; body: Html } {
  const { html, ask, api, actions } = kit
  const w = words[kit.language()]
  const { step, answered, people, ready } = steps()
  const move = (from: string, to: string) => async () => {
    try {
      await api('POST /api/admin/step', { from, to })
    } catch (error) {
      // Another tab moved it first. The page then shows where it is now.
      if ((error as { code?: string }).code !== 'draw-changed') throw error
    }
    await reload()
  }

  Object.assign(actions, {
    askGifts: () => ask({ mood: 'excited', title: w.giftsTitle, text: w.giftsText, yes: w.giftsYes, no: w.notYet, run: move('drawn', 'gifts') }),
    askBack: () => ask({ mood: 'idle', title: w.backTitle, text: w.backText, yes: w.stepBack, no: w.stay, run: move('gifts', 'drawn') }),
    askWrapped: () => ask({ careful: true, mood: 'excited', title: w.wrapTitle, text: w.missing(people - answered) + w.wrapText, yes: w.openWrapped, no: w.notYet, run: move('gifts', 'wrapped') }),
    // The story with made-up friends, which only the admin can fetch. Nothing in it reaches the server.
    tryWrapped: async () => (await import(/* @vite-ignore */ TRY)).open(kit),
  })
  const tryIt = html`<button class="btn plain" data-do="tryWrapped">${w.tryIt}</button>`

  if (step === 'drawn') return { button: html`<button class="btn" data-do="askGifts">${w.allHave}</button>${tryIt}` }
  if (step === 'wrapped') return { title: w.isOpen, body: html`<p>${w.isOpenText}</p>${tryIt}` }
  return {
    title: w.given,
    body: html`<section><h2>${w.answered(answered, people)}</h2><div class="meter" aria-hidden="true">${Array.from({ length: people }, (_, i) => html`<i class="${i < answered && 'on'}"></i>`)}</div></section>
      <p>${ready ? w.secret : w.notReady}</p>
      <button class="btn" data-do="askWrapped" ${!ready && html`disabled`}>${w.openWrapped}</button>
      <button class="btn plain" data-do="askBack">${w.stepBack}</button>${tryIt}`,
  }
}
