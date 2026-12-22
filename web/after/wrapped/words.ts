// Every word of the story, in both languages. Names are put in as subjects or after a colon, because Greek names would change their ending.
import type { Animal } from '../../api.ts'

export type Language = 'en' | 'el'

/** How a stretch of time is said: in full in a sentence, and short on a sign. `n` is the number the clock rolls up to. */
export type Duration = { n: number; long: string; short: string; unit: string }

const list = (names: string[], and: string) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`)
/** Up to two others of your kind are named in the title, if their names are short enough to keep it to two lines. Otherwise it says how many. */
const named = (others: string[], count: number) => count <= 3 && others.length === count - 1 && others.join('').length <= 16

const kinds = {
  en: {
    cat: ['cat', 'cats'], reindeer: ['reindeer', 'reindeer'], penguin: ['penguin', 'penguins'], bear: ['bear', 'bears'],
    fox: ['fox', 'foxes'], owl: ['owl', 'owls'], bunny: ['bunny', 'bunnies'],
  },
  // With the article of "one of the ..." and of "the only ...".
  el: {
    cat: ['γάτα', 'γάτες', 'τις', 'Η μόνη'], reindeer: ['τάρανδος', 'τάρανδοι', 'τους', 'Ο μόνος'], penguin: ['πιγκουίνος', 'πιγκουίνοι', 'τους', 'Ο μόνος'],
    bear: ['αρκούδα', 'αρκούδες', 'τις', 'Η μόνη'], fox: ['αλεπού', 'αλεπούδες', 'τις', 'Η μόνη'], owl: ['κουκουβάγια', 'κουκουβάγιες', 'τις', 'Η μόνη'],
    bunny: ['λαγουδάκι', 'λαγουδάκια', 'τα', 'Το μόνο'],
  },
} satisfies Record<Language, Record<Animal, string[]>>

/** Each unit is [from how many seconds, how many seconds one is, its names]. */
function time(seconds: number, units: [number, number, string, string, string, string][]): Duration {
  const [, size, one, many, shortOne, shortMany] = units.findLast(([from]) => seconds >= from) ?? units[0]!
  const n = Math.floor(seconds / size)
  return { n, long: `${n} ${n === 1 ? one : many}`, short: `${n} ${n === 1 ? shortOne : shortMany}`, unit: n === 1 ? shortOne : shortMany }
}
// From 60 seconds it says minutes, from an hour hours, and from two days days.
const MINUTE = 60, HOUR = 3600, DAY = 86400

const en = {
  event: 'Christmas 2026', wrapped: 'Your Wrapped', ready: 'Your Wrapped is ready', open: 'Open it',
  start: 'Start', next: 'Next', back: 'Back', close: 'Close', done: 'Done', you: 'You', left: 'a friend who left',
  step: (n: number, all: number) => `Part ${n} of ${all}`,
  people: (n: number) => `${n} ${n === 1 ? 'friend' : 'friends'}, ${n} ${n === 1 ? 'gift' : 'gifts'}`,
  coverText: (n: number) => `${en.people(n)} and one story.`,
  more: (n: number) => `+${n}`,

  arrivedLead: 'You were the', arrivedTail: 'to arrive in the snow',
  ordinal: (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`,
  there: (names: string[], count: number) =>
    count === 0 ? 'Nobody was there yet.' : names.length === count ? `Already there: ${list(names, 'and')}.` : `Already there: ${count} friends.`,

  openedLead: 'You opened your match', openedTail: 'after the draw',
  time: (seconds: number) => time(seconds, [[0, 1, 'second', 'seconds', 'sec', 'sec'], [MINUTE, MINUTE, 'minute', 'minutes', 'min', 'min'], [HOUR, HOUR, 'hour', 'hours', 'hour', 'hours'], [2 * DAY, DAY, 'day', 'days', 'day', 'days']]),
  fastestSign: (d: Duration) => d.long,
  fastestLine: (name: string, d: Duration) => `${name} was the fastest: ${d.long}.`,
  youFastest: 'Nobody was faster!',

  count: (animal: Animal, n: number) => `${n} ${kinds.en[animal][n === 1 ? 0 : 1]}`,
  kindTail: (others: string[], count: number) =>
    count === 1 ? 'in the snow: just you' : named(others, count) ? `in the snow: ${list(['you', ...others], 'and')}` : count === 2 ? 'in the snow: you and one more' : `in the snow: you and ${count - 1} more`,
  others: { ones: 'And one of everyone else.', mixed: 'And all the others.', none: 'No other animal in the snow.' },

  santaWas: 'Your Santa was', guessed: (name: string) => `You guessed ${name}`, guessedRight: 'You guessed right!',
  rightCount: (right: number, all: number) =>
    all === 0 ? 'Nobody guessed.'
      : all === 1 ? (right ? 'The only guess was right.' : 'The only guess was wrong.')
        : right === 0 ? `None of the ${all} guesses were right.`
          : right === all ? `All ${all} guesses were right!`
            : `${right} of ${all} guesses ${right === 1 ? 'was' : 'were'} right.`,
  wait: 'Wait a second...', eachOther: 'You had each other!', cameBack: 'Two gifts went out. Two gifts came right back.',
  allAlong: {
    wrong: (guess: string, santa: string) => `You guessed ${guess}. It was ${santa} all along.`,
    right: (santa: string) => `You guessed ${santa}. You knew it all along.`,
    none: (santa: string) => `You didn't guess. It was ${santa} all along.`,
  },
  fromYou: 'From you', fromThem: (name: string) => `From ${name}`,

  gifts: 'What everyone got', vote: 'Tap the funniest one.', voted: 'Voted. Tap another to change it.', yours: 'Your gift',
  votes: (n: number) => (n === 1 ? '1 vote' : `${n} votes`),
  voteFailed: 'Your vote didn’t save. Try again.', giftGone: 'That friend just left, so their gift isn’t here any more.',

  thanks: 'A note from', forYou: 'You were their Santa.', again: (name: string) => `${name} again!`,

  endTitle: 'See you next year!',

  share: 'Share your Wrapped', shareText: 'It only shows your animal and your numbers.', shareIt: 'Share', save: 'Save picture',
  picture: 'Your picture to share', poster: 'My Wrapped', file: 'my-wrapped.png',
  stat: {
    arrival: (n: number): [string, string] => [en.ordinal(n), 'to arrive in the snow'],
    opening: (d: Duration): [string, string] => [d.short, 'to open my match'],
    kind: (animal: Animal, n: number): [string, string] => (n === 1 ? ['The only', `${kinds.en[animal][0]} in the group`] : [`1 of ${n}`, `${kinds.en[animal][1]} in the group`]),
  },
}

const el: typeof en = {
  event: 'Χριστούγεννα 2026', wrapped: 'Το Wrapped σου', ready: 'Το Wrapped σου είναι έτοιμο', open: 'Άνοιξέ το',
  start: 'Πάμε', next: 'Επόμενο', back: 'Πίσω', close: 'Κλείσιμο', done: 'Τέλος', you: 'Εσύ', left: 'ένα άτομο που έφυγε',
  step: (n: number, all: number) => `Μέρος ${n} από ${all}`,
  people: (n: number) => `${n} ${n === 1 ? 'άτομο' : 'άτομα'}, ${n} ${n === 1 ? 'δώρο' : 'δώρα'}`,
  coverText: (n: number) => `${el.people(n)} και μία ιστορία.`,
  more: (n: number) => `+${n}`,

  arrivedLead: 'Η άφιξή σου στο χιόνι ήταν η', arrivedTail: '',
  ordinal: (n: number) => `${n}η`,
  there: (names: string[], count: number) =>
    count === 0 ? 'Δεν ήταν κανείς εκεί ακόμα.' : names.length === count ? `Ήταν ήδη εκεί: ${list(names, 'και')}.` : `Ήταν ήδη εκεί ${count} άτομα.`,

  openedLead: 'Άνοιξες το χαρτάκι σου', openedTail: 'μετά την κλήρωση',
  time: (seconds: number) => time(seconds, [[0, 1, 'δευτερόλεπτο', 'δευτερόλεπτα', 'δευτ.', 'δευτ.'], [MINUTE, MINUTE, 'λεπτό', 'λεπτά', 'λεπτό', 'λεπτά'], [HOUR, HOUR, 'ώρα', 'ώρες', 'ώρα', 'ώρες'], [2 * DAY, DAY, 'μέρα', 'μέρες', 'μέρα', 'μέρες']]),
  fastestSign: (d: Duration) => d.short,
  fastestLine: (name: string, d: Duration) => `Το πιο γρήγορο άνοιγμα: ${name}, σε ${d.long}.`,
  youFastest: 'Κανένα άνοιγμα δεν ήταν πιο γρήγορο!',

  count: (animal: Animal, n: number) => `${n} ${kinds.el[animal][n === 1 ? 0 : 1]}`,
  kindTail: (others: string[], count: number) =>
    count === 1 ? 'στο χιόνι: μόνο εσύ' : named(others, count) ? `στο χιόνι: ${list(['εσύ', ...others], 'και')}` : count === 2 ? 'στο χιόνι: εσύ κι ένα ακόμα άτομο' : `στο χιόνι: εσύ και άλλα ${count - 1} άτομα`,
  others: { ones: 'Κι από ένα όλα τα άλλα ζωάκια.', mixed: 'Και όλα τα άλλα ζωάκια.', none: 'Κανένα άλλο ζωάκι στο χιόνι.' },

  santaWas: 'Το χαρτάκι σου το είχε', guessed: (name: string) => `Μάντεψες: ${name}`, guessedRight: 'Σωστή μαντεψιά!',
  rightCount: (right: number, all: number) =>
    all === 0 ? 'Κανείς δεν έκανε μαντεψιά.'
      : all === 1 ? (right ? 'Η μόνη μαντεψιά έπεσε μέσα.' : 'Η μόνη μαντεψιά δεν έπεσε μέσα.')
        : right === 0 ? `Καμία από τις ${all} μαντεψιές δεν έπεσε μέσα.`
          : right === all ? `Έπεσαν μέσα και οι ${all} μαντεψιές!`
            : right === 1 ? `Έπεσε μέσα 1 από τις ${all} μαντεψιές.` : `Έπεσαν μέσα ${right} από τις ${all} μαντεψιές.`,
  wait: 'Μισό λεπτό...', eachOther: 'Ανταλλάξατε δώρα!', cameBack: 'Δύο δώρα έφυγαν. Δύο δώρα γύρισαν πίσω.',
  allAlong: {
    wrong: (guess: string, santa: string) => `Μάντεψες: ${guess}. Κι όμως, ήταν ${santa}.`,
    right: (santa: string) => `Μάντεψες: ${santa}. Το ήξερες από την αρχή!`,
    none: (santa: string) => `Δεν έκανες μαντεψιά. Ήταν ${santa} από την αρχή.`,
  },
  fromYou: 'Από εσένα', fromThem: (name: string) => `Από: ${name}`,

  gifts: 'Τα δώρα μας', vote: 'Πάτα το πιο αστείο.', voted: 'Ψήφισες. Πάτα άλλο για αλλαγή.', yours: 'Το δώρο σου',
  votes: (n: number) => (n === 1 ? '1 ψήφος' : `${n} ψήφοι`),
  voteFailed: 'Η ψήφος σου δεν αποθηκεύτηκε. Δοκίμασε ξανά.', giftGone: 'Αυτό το άτομο μόλις έφυγε, οπότε το δώρο του δεν είναι πια εδώ.',

  thanks: 'Σημείωμα από', forYou: 'Το δώρο ήταν από εσένα.', again: (name: string) => `Πάλι ${name}!`,

  endTitle: 'Τα λέμε του χρόνου!',

  share: 'Μοιράσου το Wrapped σου', shareText: 'Δείχνει μόνο το ζωάκι σου και τα νούμερά σου.', shareIt: 'Κοινοποίηση', save: 'Αποθήκευση',
  picture: 'Η εικόνα σου για κοινοποίηση', poster: 'Το Wrapped μου', file: 'to-wrapped-mou.png',
  stat: {
    arrival: (n: number): [string, string] => [el.ordinal(n), 'άφιξη στο χιόνι'],
    opening: (d: Duration): [string, string] => [d.short, 'μέχρι το χαρτάκι μου'],
    kind: (animal: Animal, n: number): [string, string] => {
      const [one, many, article, only] = kinds.el[animal]
      return n === 1 ? [only!, `${one} της παρέας`] : [`1 από ${article} ${n}`, `${many} της παρέας`]
    },
  },
}

export const words = { en, el }
export type Words = typeof en
