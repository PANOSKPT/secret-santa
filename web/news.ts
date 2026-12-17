// What changed for friends, newest first. The site shows the newest entry once on each phone, and
// scripts/announce.ts emails it. Admin-only changes are not news.
import type { Animal } from './api.ts'
import type { Language } from './words.ts'

type Words = {
  title: string
  text: string
  /** The email's button, which opens the site. */
  link: string
}

export type News = {
  /** The day it went online. A newer entry has a later id. */
  id: string
  animals: Animal[]
  /** The card's main button and what it does, from the actions in main.ts. Without one the card has a plain "Got it". */
  action?: { do: 'newAnimal' } & Record<Language, string>
} & Record<Language, Words>

export const news: News[] = [
  {
    id: '2026-12-18',
    animals: ['fox', 'owl', 'bunny'],
    action: { do: 'newAnimal', en: 'Pick a new animal', el: 'Διάλεξε νέο ζωάκι' },
    en: {
      title: 'Three new friends',
      text: 'A fox, an owl and a bunny just joined the snow. Tap your animal in Settings to see all seven and pick a new one.',
      link: 'See the new animals',
    },
    el: {
      title: 'Τρία νέα ζωάκια',
      text: 'Μια αλεπού, μια κουκουβάγια κι ένα λαγουδάκι ήρθαν στο χιόνι. Πάτα το ζωάκι σου στις Ρυθμίσεις για να δεις και τα επτά και να διαλέξεις καινούργιο.',
      link: 'Δες τα νέα ζωάκια',
    },
  },
]

/** The address that opens this entry. Chat apps show its preview, drawn by design/share.ts, in the link's language. */
export const sharePath = (entry: News, language: Language) => `${language === 'el' ? '/el' : ''}/updates/${entry.id}`
