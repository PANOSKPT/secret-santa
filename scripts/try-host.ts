// The page around the admin's preview in the try file: the site's own styles and screen code, with no server behind it.
import css from '../web/site.css?inline'
import { api } from '../web/api.ts'
import * as ui from '../web/ui.ts'
import { language, type Language } from '../web/words.ts'

declare global {
  /** The preview's own script, as the site's build makes it. scripts/try-wrapped.ts puts it here. */
  var tryPage: string
}

document.head.append(Object.assign(document.createElement('style'), { textContent: css }))
globalThis.setLanguage = (lang: Language) => {
  document.documentElement.lang = lang
}
// #thirty.el opens the made-up story "thirty" in Greek.
const [, asked] = location.hash.split('.')
setLanguage(asked === 'el' || (!asked && navigator.language.startsWith('el')) ? 'el' : 'en')
ui.actions.language = (button) => {
  setLanguage(button.dataset.id as Language)
  ui.redraw()
}

const { open } = await import(URL.createObjectURL(new Blob([tryPage], { type: 'text/javascript' })))
open({ ...ui, api, language, stillHere: async () => true, offerNews() {}, seen() {} })
