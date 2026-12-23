// The story's slides from the server's answer, without a browser: which slides each person gets, what they say, and that no text runs as HTML.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Animal } from '../../api.ts'
import type { Kit } from '../kit.ts'
import { CROWD_MOST, crowd, giftList, plan, type Person, type Slide, type Story } from './story.ts'
import { words, type Language } from './words.ts'

// ui.ts looks for the page when it loads. These tests only need its html`` and icon().
Object.assign(globalThis, { document: { getElementById: () => ({ dataset: {}, addEventListener() {} }), addEventListener() {}, documentElement: { lang: 'en' } } })
const ui = await import('../../ui.ts')
const { stepsOf, statWords, views } = await import('./slides.ts')
const kit = ui as unknown as Kit

const ANIMALS: Animal[] = ['cat', 'reindeer', 'penguin', 'bear', 'fox', 'owl', 'bunny']
const people = (n: number, animal?: (i: number) => Animal | null): Person[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Friend ${i}`, animal: animal ? animal(i) : ANIMALS[i % ANIMALS.length]! }))

/** An 8-person story for p0: third to arrive, opened in 5 minutes, bought for p1, and p2 was their Santa. */
function story(change: Partial<Story> = {}, group = people(8)): Story {
  return {
    me: 'p0', people: group, total: group.length, arrived: ['p3', 'p4', 'p0'], opened: 300, fastest: { id: 'p5', seconds: 40 },
    match: 'p1', santa: 'p2', guess: 'p2', guesses: { all: 6, right: 2 },
    gifts: group.map((p) => ({ id: p.id, got: `A gift for ${p.name}` })), thanks: 'Thank you!', vote: null, votes: null, ...change,
  }
}
const kinds = (slides: Slide[]) => slides.map((s) => s.kind)
const one = <K extends Slide['kind']>(slides: Slide[], kind: K) => slides.find((s): s is Extract<Slide, { kind: K }> => s.kind === kind)

/** Every step of the story as the page would draw it, joined. */
function drawn(s: Story, lang: Language = 'en') {
  const v = views(kit, lang, () => s, { busy: false, problem: null }, () => null)
  return stepsOf(plan(s), v).map((step) => step.view().inner.text).join('\n')
}

test('a normal story has every slide, and the marks count the slides', () => {
  const slides = plan(story())
  assert.deepEqual(kinds(slides), ['cover', 'arrival', 'opening', 'animals', 'guesses', 'gifts', 'thanks', 'ending', 'share'])
  const v = views(kit, 'en', story, { busy: false, problem: null }, () => null)
  const steps = stepsOf(slides, v)
  assert.equal(new Set(steps.map((s) => s.mark)).size, slides.length)
  assert.deepEqual(one(slides, 'arrival'), { kind: 'arrival', rank: 3, before: [{ who: people(8)[3], rank: 1 }, { who: people(8)[4], rank: 2 }] })
})

test('a slide with nothing to say is left out', () => {
  const left = (change: Partial<Story>, group?: Person[]) => kinds(plan(story(change, group)))
  assert.ok(!left({ opened: null }).includes('opening'), 'never opened, or opened a match that was changed')
  assert.ok(!left({ gifts: [] }).includes('gifts'), 'no gifts typed')
  assert.ok(!left({ gifts: [{ id: 'p0', got: 'Socks' }] }).includes('gifts'), 'only your own gift')
  assert.ok(!left({ thanks: null }).includes('thanks'), 'no thank-you')
  assert.ok(!left({ match: null, thanks: null }).includes('thanks'), 'the friend you bought for left')
  assert.ok(!left({ arrived: null }).includes('arrival'))
  assert.ok(!left({}, people(8, (i) => (i === 0 ? null : 'cat'))).includes('animals'), 'you have no animal')
  // Only you are still here: the others are snowmen, and there is nobody to compare with.
  const alone = plan(story({ people: people(1), total: 8, arrived: ['p0'], match: null, santa: null, guess: null, thanks: null, gifts: [{ id: 'p0', got: 'Socks' }], fastest: { id: 'p0', seconds: 300 } }, people(1)))
  assert.deepEqual(kinds(alone), ['cover', 'opening', 'guesses', 'ending', 'share'])
  assert.equal(one(alone, 'cover')!.crowd.placed.filter((p) => p.who === null).length, 7)
})

test('nobody guessed, and the counts of right guesses in both languages', () => {
  const slide = one(plan(story({ guess: null, guesses: { all: 0, right: 0 } })), 'guesses')!
  assert.equal(slide.guess, null)
  assert.deepEqual(slide.count, { all: 0, right: 0 })
  assert.equal(one(plan(story({ guesses: null })), 'guesses')!.count.all, 0)
  const said = (lang: Language) => [[0, 0], [1, 1], [0, 1], [0, 4], [4, 4], [1, 4], [2, 4]].map(([r, a]) => words[lang].rightCount(r!, a!))
  assert.deepEqual(said('en'), ['Nobody guessed.', 'The only guess was right.', 'The only guess was wrong.', 'None of the 4 guesses were right.', 'All 4 guesses were right!', '1 of 4 guesses was right.', '2 of 4 guesses were right.'])
  for (const line of said('el')) assert.ok(line.length > 0)
  assert.equal(new Set(said('el')).size, 7)
})

test('a Santa who left is a snowman, never a name', () => {
  const s = story({ santa: null, guess: 'p2' })
  const slide = one(plan(s), 'guesses')!
  assert.equal(slide.santa, null)
  assert.equal(slide.each, false)
  const page = drawn(s)
  assert.match(page.replace(/<[^>]+>/g, ''), /a friend who left/)
  assert.match(page, /prop snowman/)
})

test('the fastest is you, or someone who is still here, or someone who left', () => {
  assert.equal(one(plan(story({ fastest: { id: 'p0', seconds: 300 } })), 'opening')!.fastest, 'you')
  assert.deepEqual(one(plan(story()), 'opening')!.fastest, { who: people(8)[5], seconds: 40 })
  assert.deepEqual(one(plan(story({ fastest: { id: 'gone', seconds: 3 } })), 'opening')!.fastest, { who: null, seconds: 3 })
  assert.match(drawn(story({ fastest: { id: 'p0', seconds: 300 } })), /Nobody was faster!/)
})

test('groups from 3 to 30 stand in two rows, all of them or with a sign for the rest', () => {
  for (const n of [3, 4, 8, 9, 12, 13, 20, 30]) {
    const group = people(n)
    for (const scene of ['cover', 'ending'] as const) {
      const c = crowd(group[0]!, group.slice(1), scene)
      assert.equal(c.placed.length + c.hidden, n, `${n} in the ${scene}`)
      assert.ok(c.placed.length <= CROWD_MOST)
      assert.equal(c.many, Math.min(n, CROWD_MOST) >= 9)
      assert.equal(c.placed.filter((p) => p.who?.id === 'p0').length, 1, 'you are always there')
      for (const p of c.placed) for (const x of [p.x, p.px]) assert.ok(x >= 8 && x <= 92, `${x} stays off the edge`)
      // The sign for the rest has the last place of the back row to itself.
      assert.equal(c.sign !== null, c.hidden > 0)
      if (c.sign) for (const x of ['x', 'px'] as const) assert.ok(c.placed.filter((p) => p.back).every((p) => p[x] < c.sign![x] - 5) && c.sign[x] <= 92)
      if (c.sign) assert.ok(c.placed.every((p) => p.px !== c.sign!.px || p.py !== c.sign!.py), 'nobody stands on the sign')
    }
    assert.equal(drawn(story({ total: n, arrived: ['p0'] }, group)).includes('w-more'), n > CROWD_MOST, `the +N sign in a group of ${n}`)
  }
  // 30 in the draw, only 5 still here: the sign still counts everyone not shown, and a snowman is among those shown.
  const few = people(5)
  const c = crowd(few[0]!, [...few.slice(1), ...Array(25).fill(null)], 'cover')
  assert.equal(c.placed.length, CROWD_MOST - 1)
  assert.equal(c.hidden, 30 - (CROWD_MOST - 1))
  assert.equal(c.placed.filter((p) => p.who && p.who.id !== 'p0').length, 4)
  // 30 still here except one: the one who left is a snowman in the picture.
  const many = people(29)
  assert.ok(crowd(many[0]!, [...many.slice(1), null], 'ending').placed.some((p) => p.who === null))
})

test('animals of every mix', () => {
  const same = one(plan(story({}, people(8, () => 'fox'))), 'animals')!
  assert.equal(same.mine.length, 7)
  assert.equal(same.others, 'none')
  const ones = one(plan(story()), 'animals')!
  assert.equal(ones.others, 'ones')
  const mixed = one(plan(story({}, people(8, (i) => (i < 2 ? 'cat' : i < 6 ? 'owl' : 'bear')))), 'animals')!
  assert.deepEqual(mixed.rest.map((k) => [k.animal, k.count]), [['owl', 4], ['bear', 2]])
  assert.equal(mixed.others, 'mixed')
  // Nobody of your kind: you are the only one.
  assert.equal(one(plan(story({}, people(7))), 'animals')!.mine.length, 0)
  assert.equal(words.en.kindTail([], 1), 'in the snow: just you')
  assert.equal(words.en.kindTail(['Ann'], 2), 'in the snow: you and Ann')
  assert.equal(words.en.kindTail(['A very long name indeed'], 2), 'in the snow: you and one more')
  assert.equal(words.en.kindTail(Array(6).fill('Ann'), 7), 'in the snow: you and 6 more')
  assert.equal(words.en.count('fox', 1), '1 fox')
  assert.equal(words.en.count('fox', 3), '3 foxes')
  assert.equal(words.en.count('reindeer', 2), '2 reindeer')
  assert.equal(words.el.count('cat', 1), '1 γάτα')
  assert.equal(words.el.count('cat', 2), '2 γάτες')
})

test('ordinals, times and counts in both languages', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(words.en.ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th'])
  assert.deepEqual([1, 3, 30].map(words.el.ordinal), ['1η', '3η', '30η'])
  const long = (lang: Language, s: number) => words[lang].time(s).long
  assert.deepEqual([1, 25, 60, 61, 300, 3600, 7200, 86400, 172800].map((s) => long('en', s)), ['1 second', '25 seconds', '1 minute', '1 minute', '5 minutes', '1 hour', '2 hours', '24 hours', '2 days'])
  assert.deepEqual([1, 25, 60, 3600, 7200, 172800].map((s) => long('el', s)), ['1 δευτερόλεπτο', '25 δευτερόλεπτα', '1 λεπτό', '1 ώρα', '2 ώρες', '2 μέρες'])
  assert.deepEqual([1, 2].map(words.en.people), ['1 friend, 1 gift', '2 friends, 2 gifts'])
  assert.deepEqual([1, 2].map(words.el.people), ['1 άτομο, 1 δώρο', '2 άτομα, 2 δώρα'])
  assert.deepEqual([1, 2].map(words.en.votes), ['1 vote', '2 votes'])
  assert.deepEqual([1, 2].map(words.el.votes), ['1 ψήφος', '2 ψήφοι'])
  // Every word has a Greek one too.
  const shape = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? shape(v).map((s) => `${k}.${s}`) : [k]))
  assert.deepEqual(shape(words.el).sort(), shape(words.en).sort())
})

test('the counts of the vote show only after your own vote, and never on your own gift', () => {
  const before = giftList(story())
  assert.ok(before.every((g) => g.count === 0 && !g.picked))
  assert.equal(before.filter((g) => g.mine).length, 1)
  const after = giftList(story({ vote: 'p3', votes: { p3: 3, p4: 1 } }))
  assert.deepEqual(after.filter((g) => g.count).map((g) => [g.who.id, g.count, g.picked]), [['p3', 3, true], ['p4', 1, false]])
  // A gift of someone who left is not in the list.
  assert.equal(giftList(story({ gifts: [{ id: 'gone', got: 'x' }, { id: 'p1', got: 'y' }] })).length, 1)
  const page = drawn(story({ vote: 'p3', votes: { p3: 3 } }))
  assert.match(page, /3 votes/)
  assert.ok(!/data-vote="p0"/.test(page), 'no button to vote for your own gift')
  // Before a vote each card only keeps the room of its biggest stamp, hidden.
  assert.ok(!drawn(story({ votes: null })).includes('w-shown'), 'no counts before voting')
  assert.ok(page.includes('w-shown'))
})

test('two people who had each other: only the guess part and the thank-you title differ', () => {
  const each = story({ santa: 'p1', guess: 'p1' })
  const plain = story({ santa: 'p2', guess: 'p1' })
  const a = plan(each)
  const b = plan(plain)
  assert.deepEqual(kinds(a), kinds(b))
  assert.deepEqual(one(a, 'share'), one(b, 'share'), 'the same picture to share')
  assert.equal(one(a, 'guesses')!.each, true)
  assert.equal(one(b, 'guesses')!.each, false)
  assert.equal(one(a, 'thanks')!.again, true)
  const v = (s: Story) => views(kit, 'en', () => s, { busy: false, problem: null }, () => null)
  const stepsA = stepsOf(a, v(each))
  const stepsB = stepsOf(b, v(plain))
  assert.equal(stepsA.length, stepsB.length + 2, 'three steps for the guess part')
  assert.equal(new Set(stepsA.map((s) => s.mark)).size, new Set(stepsB.map((s) => s.mark)).size, 'the same number of marks')
  assert.deepEqual(stepsA.filter((s) => s.kind === 'guesses').map((s) => s.mark), [4, 4, 4])
  const thanks = (steps: typeof stepsA) => steps.find((s) => s.kind === 'thanks')!.view().inner.text
  assert.match(thanks(stepsA), /again!/)
  assert.ok(!/again/.test(thanks(stepsB)))
  for (const kind of ['cover', 'arrival', 'opening', 'animals', 'gifts', 'ending', 'share'] as const) {
    assert.equal(stepsA.find((s) => s.kind === kind)!.view().inner.text, stepsB.find((s) => s.kind === kind)!.view().inner.text, kind)
  }
  // Both of them get it, and the one who left breaks it: a Santa who left cannot have been had back.
  assert.equal(one(plan(story({ me: 'p1', match: 'p0', santa: 'p0' })), 'guesses')!.each, true)
  assert.equal(one(plan(story({ santa: null, match: null })), 'guesses')!.each, false)
})

test('names and gifts are always text, also long and hostile ones', () => {
  const hostile = '<b>bold</b> & "quotes" <img src=x onerror=alert(1)>'
  const long = 'Κωνσταντίνος-Αλέξανδρος Παπαδοπουλόπουλος'.slice(0, 40)
  const group = people(8).map((p, i) => ({ ...p, name: i % 2 ? hostile.slice(0, 40) : i ? long : p.name }))
  const s = story({ thanks: hostile, gifts: group.map((p) => ({ id: p.id, got: hostile })), vote: 'p3', votes: { p3: 2 } }, group)
  for (const lang of ['en', 'el'] as const) {
    const page = drawn({ ...s, santa: 'p1', guess: 'p3', match: 'p1' }, lang) + drawn(s, lang)
    assert.ok(!page.includes('<b>bold'), 'no hostile tag')
    assert.ok(!page.includes('<img src=x'), 'no hostile image')
    assert.match(page, /&#60;b&#62;bold/)
    assert.ok(page.includes(long), 'long names are said whole in the words')
  }
})

test('the picture to share holds only your own numbers', () => {
  const share = one(plan(story()), 'share')!
  assert.deepEqual(share.stats, [{ kind: 'arrival', rank: 3 }, { kind: 'opening', seconds: 300 }, { kind: 'animal', animal: 'cat', count: 2 }])
  const said = share.stats.flatMap((stat) => [...statWords('en', stat), ...statWords('el', stat)]).join(' ')
  for (const p of people(8)) assert.ok(!said.includes(p.name))
  assert.deepEqual(one(plan(story({ opened: null, arrived: null })), 'share')!.stats.map((s) => s.kind), ['animal'])
})

const text = (page: string) => page.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')

test('a thank-you comes only with the friend who wrote it', () => {
  assert.ok(!kinds(plan(story({ match: null }))).includes('thanks'), 'the friend you bought for left, and their note is still there')
  assert.ok(!kinds(plan(story({ match: 'gone' }))).includes('thanks'), 'a match nobody here has')
  assert.equal(one(plan(story()), 'thanks')!.from.id, 'p1')
})

test('the title of the thank-you for two people who had each other, in both languages', () => {
  const each = story({ santa: 'p1', guess: 'p1' })
  assert.match(text(drawn(each, 'en')), /Friend 1 again!/)
  assert.match(text(drawn(each, 'el')), /Πάλι Friend 1!/)
  assert.doesNotMatch(text(drawn(story(), 'el')), /Πάλι/)
})

test('the arrival names at most the two who came just before you, and says when nobody was there', () => {
  const at = (arrived: string[]) => one(plan(story({ arrived })), 'arrival')!
  assert.deepEqual(at(['p1', 'p2', 'p3', 'p4', 'p0']).before.map((b) => [b.who.id, b.rank]), [['p3', 3], ['p4', 4]])
  assert.deepEqual(at(['p1', 'p0']).before.map((b) => [b.who.id, b.rank]), [['p1', 1]])
  assert.deepEqual(at(['p0']).before, [])
  assert.match(text(drawn(story({ arrived: ['p1', 'p2', 'p3', 'p4', 'p0'] }))), /Already there: 4 friends\./)
  assert.match(text(drawn(story({ arrived: ['p1', 'p2', 'p0'] }))), /Already there: Friend 1 and Friend 2\./)
  assert.match(text(drawn(story({ arrived: ['p1', 'p0'] }))), /Already there: Friend 1\./)
  assert.match(text(drawn(story({ arrived: ['p0'] }))), /1st to arrive in the snow ?Nobody was there yet\./)
  assert.match(text(drawn(story({ arrived: ['p0'] }), 'el')), /Κανένα άτομο δεν ήταν εκεί ακόμα\./)
})

test('Greek says "Κανένα άτομο", never the masculine "κανείς"', () => {
  const all = (value: unknown): string[] =>
    typeof value === 'string' ? [value] : typeof value === 'function' ? (() => { try { return [String(value(0, 0))] } catch { return [] } })() : value && typeof value === 'object' ? Object.values(value).flatMap(all) : []
  for (const line of all(words.el)) assert.doesNotMatch(line, /[Κκ]ανείς/, line)
  assert.equal(words.el.rightCount(0, 0), 'Κανένα άτομο δεν έκανε μαντεψιά.')
})
