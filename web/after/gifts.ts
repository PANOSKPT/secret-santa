// The two questions, after everyone has their gift.
import type { Kit } from './kit.ts'

type Answers = { got: string | null; thanks: string | null }

const words = {
  en: {
    title: 'How was your gift?',
    optional: 'Skip anything you like.',
    got: 'What did you get?',
    gotWho: 'Everyone in the draw will see it.',
    thanks: 'Say thanks to your Santa',
    thanksWho: 'Only your Santa will see it.',
    save: 'Save',
    saved: 'Saved. You can change it until Wrapped opens.',
  },
  el: {
    title: 'Πώς ήταν το δώρο σου;',
    optional: 'Άφησε κενό ό,τι θέλεις.',
    got: 'Τι δώρο πήρες;',
    gotWho: 'Θα το δουν όλοι όσοι έπαιξαν.',
    thanks: 'Πες ένα ευχαριστώ για το δώρο',
    thanksWho: 'Θα το δει μόνο το άτομο που σου το πήρε.',
    save: 'Αποθήκευση',
    saved: 'Αποθηκεύτηκε. Το αλλάζεις μέχρι να ανοίξει το Wrapped.',
  },
}

/** Typed and not saved yet, so a look at Settings loses nothing. It belongs to one person. */
let draft: { of: string; answers: Answers } | undefined

export async function open(kit: Kit) {
  const { html, scene, bar, head, stage, sprite, note, show, state, actions } = kit
  const w = () => words[kit.language()]

  const style = html`<style>
    .form .stage { min-height: 0; }
    .form .snow form { gap: 18px; }
    @media (orientation: portrait) { .form .stage:not(.crowd) .sprite { --s: 3; } }
    .under { display: flex; justify-content: space-between; gap: 12px; margin: 6px 4px 0; font-size: 14px; line-height: 1.35; color: #57526a; }
    .field .under span { margin: 0; font-size: 14px; font-weight: 500; }
    .field textarea { display: block; width: 100%; padding: 14px 18px; border: var(--line); border-radius: 20px; background: #fff; color: inherit; font: 600 19px/1.35 var(--text); resize: none; }
    .field input { padding-left: 14px; text-indent: 4px; }
    output { font-variant-numeric: tabular-nums; }
    @media (hover: hover) { .field textarea:hover { border-width: 4px; padding: 13px 17px; } }
  </style>`

  const counted = (name: keyof Answers, label: string, hint: string, max: number, value: string) => html`<div class="field"><label><span>${label}</span>
    ${name === 'got'
      ? html`<input name="${name}" id="${name}" value="${value}" maxlength="${max}" aria-describedby="${name}-hint" autocomplete="off">`
      : html`<textarea name="${name}" id="${name}" rows="3" maxlength="${max}" aria-describedby="${name}-hint" autocomplete="off">
${value}</textarea>`}</label>
    <p class="under"><span id="${name}-hint">${hint}</span><output for="${name}">${value.length}/${max}</output></p></div>`

  const screen = ({ got, thanks }: Answers, isSaved: boolean) =>
    show('page', () => scene('pink', html`${style}${bar()}${head(w().title)}${stage(sprite(state.me!.animal, isSaved ? 'excited' : 'idle'))}
      <div class="snow"><form data-do="saveGift"><p>${w().optional}</p>
      ${counted('got', w().got, w().gotWho, 60, got ?? '')}${counted('thanks', w().thanks, w().thanksWho, 200, thanks ?? '')}
      ${isSaved && note(w().saved)}<button class="btn">${w().save}</button></form></div>`, 'form'), { keep: isSaved, after: () => { count(); if (!isSaved) kit.offerNews() } })

  actions.saveGift = async (form) => {
    const answers = { got: kit.textIn(form, 'got'), thanks: kit.textIn(form, 'thanks').replace(/\r\n/g, '\n') }
    if (!(await kit.stillHere())) return
    await kit.api('POST /api/gifts', answers)
    draft = undefined
    screen(answers, true)
  }
  document.oninput = () => {
    const form = document.querySelector<HTMLElement>('[data-do=saveGift]')
    if (form) draft = { of: state.me!.id, answers: { got: kit.textIn(form, 'got'), thanks: kit.textIn(form, 'thanks') } }
  }
  const saved = await kit.api<Answers>('GET /api/gifts')
  screen(draft?.of === state.me!.id ? draft.answers : saved, false)
}

function count() {
  for (const field of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('#got, #thanks')) {
    document.querySelector(`output[for=${field.id}]`)!.textContent = `${field.value.length}/${field.maxLength}`
  }
}
document.addEventListener('input', count)
