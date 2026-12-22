// Made-up friends, for the admin's preview, the try file and the checks. Nothing here is anyone real, and a vote stays on the phone.
import type { Animal } from '../../api.ts'
import type { Source } from './tell.ts'
import type { Person, Story } from './story.ts'
import type { Language } from './words.ts'

export const cases = ['normal', 'each', 'left', 'three', 'twelve', 'thirty', 'long', 'same', 'fastest', 'quiet'] as const
export type Case = (typeof cases)[number]

const NAMES = ['Alex', 'Maya', 'Tom', 'Γιάννης', 'Elena', 'Sofia', 'Ben', 'Lucy', 'Nikos', 'Eva', 'Leo', 'Δάφνη', 'Kostas', 'Ivy', 'Max', 'Ρένα',
  'Theo', 'Zoe', 'Πέτρος', 'Anna', 'Sam', 'Iris', 'Δήμητρα', 'Jack', 'Mia', 'Στέλιος', 'Nora', 'Paul', 'Βάσω', 'Kim']
const ANIMALS: Animal[] = ['cat', 'penguin', 'bear', 'cat', 'reindeer', 'bunny', 'fox', 'owl']
const LONG = ['Κωνσταντίνος-Αλέξανδρος Παπαδόπουλος', 'Αναστασία-Μαρία Χριστοδουλοπούλου']

const GIFTS = {
  en: ['A mug with a frog at the bottom', 'Socks with tiny avocados on them', 'A cheese grater shaped like a hedgehog', 'Επιτραπέζιο με κατσίκες',
    'A puzzle of 1000 pieces. It is all sky', 'A plant named Gary', 'A lamp that looks like a sleepy cloud', 'A cactus in a knitted sweater'],
  el: ['Κούπα με έναν βάτραχο στον πάτο', 'Κάλτσες με μικρά αβοκάντο', 'Τρίφτης τυριού σε σχήμα σκαντζόχοιρου', 'Επιτραπέζιο με κατσίκες',
    'Παζλ 1000 κομματιών. Είναι όλο ουρανός', 'Ένα φυτό που το λένε Μπάμπη', 'Φωτιστικό σαν νυσταγμένο σύννεφο', 'Κάκτος με πλεκτό πουλόβερ'],
}
const NOTE = {
  en: 'I opened it on the bus and screamed. Everyone looked at me. Thank you, whatever animal you are!',
  el: 'Το άνοιξα στο λεωφορείο και ούρλιαξα. Με κοίταζαν όλοι. Σε ευχαριστώ, όποιο ζωάκι κι αν είσαι!',
}

/** One made-up story. Alex is you, a cat, and the third to arrive. */
export function fakeStory(lang: Language, which: Case): Story {
  const size = which === 'three' ? 3 : which === 'twelve' ? 12 : which === 'thirty' ? 30 : 8
  let people: Person[] = NAMES.slice(0, size).map((name, i) => ({
    id: `f${i}`,
    name: which === 'long' && (i === 3 || i === 4) ? LONG[i - 3]! : name,
    animal: which === 'same' ? 'cat' : ANIMALS[i % ANIMALS.length]!,
  }))
  const id = (name: string) => people.find((p) => p.name === name || p.id === `f${NAMES.indexOf(name)}`)!.id
  const me = id('Alex')
  const santa = which === 'three' ? id('Tom') : id('Elena')
  const match = which === 'each' ? santa : which === 'three' ? id('Maya') : id('Maya')
  const long = (text: string) => (which === 'long' ? `${text}, <b>${text}</b>`.slice(0, 60) : text)
  const gifts = which === 'quiet' ? [] : people.map((p, i) => ({ id: p.id, got: long(GIFTS[lang][i % GIFTS[lang].length]!) })).filter((_, i) => i !== 6)
  let story: Story = {
    me,
    people,
    total: size,
    arrived: which === 'three' ? [id('Tom'), me] : [id('Tom'), id('Lucy'), me],
    opened: which === 'quiet' ? null : which === 'fastest' ? 25 : which === 'thirty' ? 3 * 3600 + 400 : 720,
    fastest: which === 'fastest' ? { id: me, seconds: 25 } : { id: id(size === 3 ? 'Maya' : 'Sofia'), seconds: 40 },
    match,
    santa,
    guess: which === 'quiet' ? null : which === 'long' ? id('Elena') : id(size === 3 ? 'Maya' : 'Ben'),
    guesses: which === 'quiet' ? { all: 0, right: 0 } : { all: size - 1, right: Math.min(3, size - 2) },
    gifts,
    thanks: which === 'quiet' ? null : which === 'long' ? `${NOTE[lang]} ${NOTE[lang]} <b>!</b>`.slice(0, 200) : NOTE[lang],
    vote: null,
    votes: null,
  }
  // Elena left after the gifts were given: no Santa to show, a snowman in the crowd, and her gift is gone.
  if (which === 'left') {
    people = people.filter((p) => p.id !== santa)
    story = { ...story, people, santa: null, gifts: gifts.filter((g) => g.id !== santa), guesses: { all: 6, right: 2 } }
  }
  return story
}

/** Everyone else's votes, made up. Yours is added when you vote, and stays on this phone. */
export function fakeSource(lang: Language, which: Case): Source {
  const story = fakeStory(lang, which)
  const others: Record<string, number> = Object.fromEntries(story.gifts.filter((g) => g.id !== story.me).slice(0, 4).map((g, i) => [g.id, [2, 2, 1, 1][i]!]))
  let vote: string | null = null
  return {
    async story() {
      const votes = vote ? { ...others, [vote]: (others[vote] ?? 0) + 1 } : null
      return { ...story, vote, votes }
    },
    async vote(id) {
      if (id === story.me || !story.gifts.some((g) => g.id === id)) throw Object.assign(new Error('no-gift'), { code: 'no-gift' })
      vote = id
    },
  }
}
