// Every word on the friends' screens. The admin's are in admin-words.ts, so friends never download them.
// The privacy page has its own text in both languages, in privacy.html.

export type Language = 'en' | 'el'

declare global {
  /** Changes the page's language and remembers it on this phone. It is in public/language.js. */
  function setLanguage(language: Language): void
}
export const language = () => document.documentElement.lang as Language

const en = {
  language: 'Language',
  loading: 'Loading',
  tryAgain: 'Try again',

  secretWord: 'What’s the secret word?',
  newHere: 'You’re new here, so start with the group password.',
  groupPassword: 'Group password',
  typePassword: 'Type the group password',
  letMeIn: 'Let me in',
  haveAccount: 'I already have an account',
  privacy: 'Privacy',
  wrongPassword: 'Nope, not that one',
  wrongPasswordText: 'After 5 wrong tries you have to wait 15 minutes.',
  tooManyTries: 'Too many tries',
  tooManyTriesText: 'Take a break. You can try again in',
  askForPassword: 'Not sure of the password? Ask whoever invited you.',

  rightPassword: 'That’s the one!',
  rightPasswordText: 'Now log in so we know it’s you.',
  welcomeBack: 'Welcome back',
  welcomeBackText: 'Use the same Google account as before.',
  imNew: 'I’m new here',
  loggingIn: 'Logging you in',
  openInBrowser: 'Open in Safari or Chrome',
  openInBrowserText: 'Google doesn’t allow logging in from inside this app.',
  openInBrowserHow: 'Tap the menu in the corner, then “Open in browser”.',

  whoAreYou: 'Who are you?',
  whoAreYouText: 'Pick an animal. Friends will see it next to your name.',
  pickAnimal: 'Pick your animal',
  animals: { cat: 'Cat', reindeer: 'Reindeer', penguin: 'Penguin', bear: 'Bear', fox: 'Fox', owl: 'Owl', bunny: 'Bunny' },
  tapToPick: 'Tap to pick',
  tapToChange: 'Tap to change',
  close: 'Close',
  yourName: 'Your name',
  typeName: 'Type a name',
  thatsMe: 'That’s me',

  knockKnock: 'Knock, knock',
  knockKnockText: 'The host will let you in soon. This page updates by itself.',
  wrongAccount: 'Wrong account? Log out',
  inTheHat: 'Names are still in the hat',
  inTheHatText: 'You’ll get an email when it’s time.',
  sleepWell: 'Nothing to do until then. Sleep well.',

  matchReady: 'Your match is ready',
  swipeUp: 'Swipe up',
  orDrag: 'Or drag the curtain up',
  showMe: 'Show me',
  buyingFor: 'You’re buying for',
  hideIt: 'Hide it',

  admin: 'Admin',
  myGift: 'My gift',
  settings: 'Settings',
  back: 'Back',
  save: 'Save',
  saved: 'Saved.',
  whatsNew: 'What’s new',
  newSticker: 'NEW',
  gotIt: 'Got it',
  logOut: 'Log out',
  adminStays: 'You’re the admin, so you can’t delete your account.',
  deleteAccount: 'Delete my account',
  deleteTitle: 'Delete your account?',
  deleteText: 'You can’t undo this.',
  deleteTextAfterDraw: 'Someone else will take over your gift. You can’t undo this.',
  keepAccount: 'Keep it',

  didntWork: 'That didn’t work',
  broken: 'Something broke on our side. Try again in a moment.',
  /** The server's codes, and a few of our own. */
  problems: {
    offline: 'No connection. Check your internet and try again.',
    'too-fast': 'That was a bit fast. Wait a minute and try again.',
    'not-human': 'We couldn’t check that you’re human. Try again.',
    'google-login-failed': 'Google didn’t let you in. Try again.',
    'no-match': 'Your match isn’t ready right now. Come back in a bit.',
    'only-admin': 'You’re the only admin, so you can’t delete your account.',
    'password-too-short': 'Use at least 8 characters.',
  },
}

const el: typeof en = {
  language: 'Γλώσσα',
  loading: 'Φορτώνει',
  tryAgain: 'Δοκίμασε ξανά',

  secretWord: 'Ποιο είναι το σύνθημα;',
  newHere: 'Είναι η πρώτη σου φορά εδώ, οπότε ξεκίνα με τον κωδικό της παρέας.',
  groupPassword: 'Κωδικός της παρέας',
  typePassword: 'Γράψε τον κωδικό της παρέας',
  letMeIn: 'Είσοδος',
  haveAccount: 'Έχω ήδη λογαριασμό',
  privacy: 'Απόρρητο',
  wrongPassword: 'Μπα, δεν είναι αυτό',
  wrongPasswordText: 'Μετά από 5 λάθος προσπάθειες πρέπει να περιμένεις 15 λεπτά.',
  tooManyTries: 'Πάρα πολλές προσπάθειες',
  tooManyTriesText: 'Κάνε ένα διάλειμμα. Μπορείς να ξαναδοκιμάσεις σε',
  askForPassword: 'Δεν ξέρεις τον κωδικό; Ρώτα το άτομο που σε κάλεσε.',

  rightPassword: 'Αυτό είναι!',
  rightPasswordText: 'Τώρα συνδέσου, για να ξέρουμε ότι είσαι εσύ.',
  welcomeBack: 'Καλώς ήρθες ξανά',
  welcomeBackText: 'Μπες με τον ίδιο λογαριασμό Google όπως πριν.',
  imNew: 'Είμαι πρώτη φορά εδώ',
  loggingIn: 'Σε συνδέουμε',
  openInBrowser: 'Άνοιξέ το σε Safari ή Chrome',
  openInBrowserText: 'Η Google δεν αφήνει να συνδεθείς μέσα από αυτή την εφαρμογή.',
  openInBrowserHow: 'Πάτα το μενού στη γωνία και μετά «Άνοιγμα στο πρόγραμμα περιήγησης».',

  whoAreYou: 'Πώς σε λένε;',
  whoAreYouText: 'Διάλεξε κι ένα ζωάκι. Η παρέα θα το βλέπει δίπλα στο όνομά σου.',
  pickAnimal: 'Διάλεξε το ζωάκι σου',
  animals: { cat: 'Γάτα', reindeer: 'Τάρανδος', penguin: 'Πιγκουίνος', bear: 'Αρκούδα', fox: 'Αλεπού', owl: 'Κουκουβάγια', bunny: 'Λαγουδάκι' },
  tapToPick: 'Πάτα να διαλέξεις',
  tapToChange: 'Πάτα για αλλαγή',
  close: 'Κλείσιμο',
  yourName: 'Το όνομά σου',
  typeName: 'Γράψε ένα όνομα',
  thatsMe: 'Εγώ είμαι',

  knockKnock: 'Τοκ τοκ',
  knockKnockText: 'Σε λίγο θα σου ανοίξουν. Η σελίδα ανανεώνεται μόνη της.',
  wrongAccount: 'Λάθος λογαριασμός; Αποσύνδεση',
  inTheHat: 'Τα χαρτάκια είναι ακόμα στο καπέλο',
  inTheHatText: 'Θα σου στείλουμε email μόλις έρθει η ώρα.',
  sleepWell: 'Μέχρι τότε δεν χρειάζεται να κάνεις κάτι. Όνειρα γλυκά.',

  matchReady: 'Το χαρτάκι σου είναι έτοιμο',
  swipeUp: 'Σύρε προς τα πάνω',
  orDrag: 'Ή τράβα την κουρτίνα προς τα πάνω',
  showMe: 'Δείξε μου',
  buyingFor: 'Σου έτυχε',
  hideIt: 'Κρύψε το',

  admin: 'Διαχείριση',
  myGift: 'Το δώρο μου',
  settings: 'Ρυθμίσεις',
  back: 'Πίσω',
  save: 'Αποθήκευση',
  saved: 'Αποθηκεύτηκε.',
  whatsNew: 'Τι νέο υπάρχει',
  newSticker: 'ΝΕΟ',
  gotIt: 'Εντάξει',
  logOut: 'Αποσύνδεση',
  adminStays: 'Έχεις τη διαχείριση, οπότε δεν μπορείς να διαγράψεις τον λογαριασμό σου.',
  deleteAccount: 'Διαγραφή λογαριασμού',
  deleteTitle: 'Να διαγραφεί ο λογαριασμός σου;',
  deleteText: 'Αυτό δεν αναιρείται.',
  deleteTextAfterDraw: 'Το δώρο που ετοιμάζεις θα το αναλάβει άλλο άτομο. Αυτό δεν αναιρείται.',
  keepAccount: 'Να μείνει',

  didntWork: 'Κάτι δεν πήγε καλά',
  broken: 'Κάτι χάλασε από τη μεριά μας. Δοκίμασε ξανά σε λίγο.',
  problems: {
    offline: 'Δεν υπάρχει σύνδεση. Έλεγξε το ίντερνετ και δοκίμασε ξανά.',
    'too-fast': 'Πήγες λίγο γρήγορα. Περίμενε ένα λεπτό και δοκίμασε ξανά.',
    'not-human': 'Δεν καταφέραμε να επιβεβαιώσουμε ότι είσαι άνθρωπος. Δοκίμασε ξανά.',
    'google-login-failed': 'Η Google δεν σε άφησε να μπεις. Δοκίμασε ξανά.',
    'no-match': 'Το χαρτάκι σου δεν είναι έτοιμο αυτή τη στιγμή. Ξαναπέρνα σε λίγο.',
    'only-admin': 'Μόνο εσύ έχεις τη διαχείριση, οπότε δεν μπορείς να διαγράψεις τον λογαριασμό σου.',
    'password-too-short': 'Βάλε τουλάχιστον 8 χαρακτήρες.',
  },
}

export const words = () => (language() === 'el' ? el : en)
