// The story at the end. The slides are not built yet: a plain page stands in their place, and WRAPPED_READY keeps it closed.
import type { Kit } from './kit.ts'

const words = {
  en: { ready: 'Your Wrapped is ready', open: 'Open it', title: 'Your Wrapped', soon: 'The slides go here.', back: 'Back' },
  el: { ready: 'Το Wrapped σου είναι έτοιμο', open: 'Άνοιξέ το', title: 'Το Wrapped σου', soon: 'Εδώ μπαίνει η ιστορία.', back: 'Πίσω' },
}

export function open(kit: Kit) {
  const { html, scene, bar, head, stage, sprite, show, actions } = kit
  const w = () => words[kit.language()]
  const crowd = () => stage(html`${sprite('penguin', 'excited')}${sprite('cat', 'excited', 'late')}${sprite('bunny', 'excited', 'later')}${sprite('fox', 'excited', 'late')}`, 'crowd')

  actions.openStory = async () => {
    if (!(await kit.stillHere())) return
    await kit.api('GET /api/wrapped')
    show('story', () => scene('lime', html`${head(w().title, w().soon)}${crowd()}<div class="snow"><button class="btn" data-do="home">${w().back}</button></div>`))
  }
  show('page', () => scene('lime', html`${bar()}${head(w().ready)}${crowd()}
    <div class="snow"><button class="btn" data-do="openStory">${w().open}</button></div>`), { after: kit.offerNews })
}
