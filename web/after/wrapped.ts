// The story at the end. It opens for everyone at once when the admin presses "Open Wrapped".
import type { Kit } from './kit.ts'
import { tell } from './wrapped/tell.ts'
import type { Story } from './wrapped/story.ts'
import { words } from './wrapped/words.ts'

export function open(kit: Kit) {
  const { html, scene, bar, head, stage, sprite, show, actions } = kit
  const w = () => words[kit.language()]
  const crowd = () => stage(html`${sprite('penguin', 'excited')}${sprite('cat', 'excited', 'late')}${sprite('bunny', 'excited', 'later')}${sprite('fox', 'excited', 'late')}`, 'crowd')
  const ready = () => show('page', () => scene('lime', html`${bar()}${head(w().ready)}${crowd()}
    <div class="snow"><button class="btn" data-do="openStory">${w().open}</button></div>`), { after: kit.offerNews })

  actions.openStory = async () => {
    if (!(await kit.stillHere())) return
    await tell(kit, { story: () => kit.api<Story>('GET /api/wrapped'), vote: (id) => kit.api('POST /api/wrapped/vote', { id }), did: kit.seen }, ready)
  }
  ready()
}
