// The admin's preview: the real slides with made-up friends. It is handed out only to the admin, and also makes the try file
// (scripts/try-wrapped.ts). Nothing here reaches the server: a vote stays on the phone.
import type { Kit } from './kit.ts'
import { cases, fakeSource, type Case } from './wrapped/fake.ts'
import { tell } from './wrapped/tell.ts'

const words = {
  en: {
    title: 'Try it with made-\u2060up friends', // the word joiner keeps made-up on one line
    text: 'The real slides, with friends who don’t exist. A vote here stays on this phone.',
    normal: 'A normal story', each: 'Two who had each other', left: 'Someone left',
    back: 'Back',
  },
  el: {
    title: 'Δοκίμασέ το με φανταστικούς φίλους',
    text: 'Η κανονική ιστορία, με φίλους που δεν υπάρχουν. Μια ψήφος εδώ μένει σε αυτό το κινητό.',
    normal: 'Μια κανονική ιστορία', each: 'Δύο άτομα που είχαν το ένα το άλλο', left: 'Ένα άτομο έφυγε',
    back: 'Πίσω',
  },
}

export function open(kit: Kit) {
  const { html, scene, head, stage, sprite, show, actions, languageSwitch } = kit
  const w = () => words[kit.language()]
  const choose = () => show('page', () => scene('lime', html`${head(w().title, w().text)}
    ${stage(html`${sprite('penguin', 'excited')}${sprite('cat', 'excited', 'late')}${sprite('bunny', 'excited', 'later')}${sprite('fox', 'excited', 'late')}`, 'crowd')}
    <div class="snow">${(['normal', 'each', 'left'] as const).map((which) => html`<button class="btn" data-do="tryStory" data-case="${which}">${w()[which]}</button>`)}
    ${actions.admin ? html`<button class="btn plain" data-do="admin">${w().back}</button>` : languageSwitch()}</div>`))
  const play = (which: Case) => tell(kit, fakeSource(kit.language(), which), choose)

  actions.tryStory = (button) => play(button.dataset.case as Case)
  // The checks open the other made-up stories by address, such as #thirty or #thirty.el in Greek.
  const asked = location.hash.slice(1).split('.')[0] as Case
  if (cases.includes(asked)) return play(asked)
  choose()
}
