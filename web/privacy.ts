import type {} from './words.ts'

const root = document.documentElement
const englishTitle = document.title
const setTitle = () => (document.title = root.lang === 'el' ? 'Απόρρητο | Secret Santa' : englishTitle)
setTitle()

document.addEventListener('click', ({ target }) => {
  const button = (target as Element).closest<HTMLElement>('.languages button')
  if (!button) return
  setLanguage(button.lang === 'el' ? 'el' : 'en')
  setTitle()
  document.querySelector<HTMLElement>(`.screen[lang=${root.lang}] [aria-current]`)!.focus()
})
