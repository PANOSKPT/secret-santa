import assert from 'node:assert/strict'
import { test } from 'node:test'
import { draw, repair, type Match, type Pair, type Rules } from './draw.ts'

const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const noRules: Rules = { forced: [], blocked: [] }
const int = (max: number) => Math.floor(Math.random() * max)
const has = (pairs: readonly Pair[], a: string, b: string) =>
  pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
const both = (a: string, b: string): Pair[] => [[a, b], [b, a]]
const receiverOf = (matches: Match[], giver: string) => matches.find((m) => m.giver === giver)?.receiver

function assertFair(people: string[], matches: Match[], rules: Rules) {
  const sorted = [...people].sort()
  assert.deepEqual(matches.map((m) => m.giver).sort(), sorted)
  assert.deepEqual(matches.map((m) => m.receiver).sort(), sorted)
  for (const { giver, receiver } of matches) {
    assert.notEqual(giver, receiver)
    assert.ok(!has(rules.blocked, giver, receiver), `${giver} drew blocked ${receiver}`)
  }
  for (const [giver, receiver] of rules.forced) {
    if (people.includes(giver)) assert.equal(receiverOf(matches, giver), receiver)
  }
}

function matchesOf(people: string[], rules: Rules): Match[] {
  const result = draw(people, rules)
  assert.ok('matches' in result, JSON.stringify(result))
  return result.matches
}

function applyRepair(matches: Match[], leaver: string, changes: Match[]) {
  const changed = new Map(changes.map((m) => [m.giver, m]))
  return matches.filter((m) => m.giver !== leaver).map((m) => changed.get(m.giver) ?? m)
}

/** Independent answer for small groups: tries every order of people. */
function loopExists(people: string[], blocked: Pair[]): boolean {
  const walk = (path: string[], left: string[]): boolean =>
    left.length === 0
      ? !has(blocked, path.at(-1)!, path[0]!)
      : left.some((p) => !has(blocked, path.at(-1)!, p) && walk([...path, p], left.filter((q) => q !== p)))
  return walk([people[0]!], people.slice(1))
}

test('10,000 random draws of 3 to 30 people obey every rule', () => {
  for (let i = 0; i < 10_000; i++) {
    const people = names(3 + int(28))
    const choices: Pair[][] = [[], [['p0', 'p1']], both('p0', 'p1'), [['p0', 'p1'], ['p1', 'p5']]]
    const forced = people.length >= 6 ? choices[int(4)]! : []
    const blocked: Pair[] = people.length >= 8 ? [[people[2]!, people[3]!], [people[0]!, people[4]!]] : []
    const rules = { forced, blocked }
    assertFair(people, matchesOf(people, rules), rules)
  }
})

test('outside forced pairs, nobody simply swaps with someone', () => {
  for (let i = 0; i < 1_000; i++) {
    const matches = matchesOf(names(6), noRules)
    for (const { giver, receiver } of matches) {
      assert.notEqual(matches.find((m) => m.giver === receiver)?.receiver, giver)
    }
  }
})

test('every possible match is about equally likely', () => {
  const counts = new Map<string, number>()
  const rounds = 20_000
  for (let i = 0; i < rounds; i++) {
    for (const m of matchesOf(names(5), noRules)) {
      const key = `${m.giver}>${m.receiver}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  assert.equal(counts.size, 20)
  for (const [key, count] of counts) {
    assert.ok(Math.abs(count / rounds - 0.25) < 0.025, `${key} came up ${count} of ${rounds}`)
  }
})

test('refuses blocked pairs only when no draw is possible', () => {
  let refused = 0
  for (let i = 0; i < 2_000; i++) {
    const people = names(3 + int(5))
    const blocked: Pair[] = people.flatMap((a, x) =>
      people.slice(x + 1).filter(() => Math.random() < 0.4).map((b): Pair => [a, b]))
    const result = draw(people, { forced: [], blocked })
    const possible = loopExists(people, blocked)
    assert.equal('matches' in result, possible, JSON.stringify({ people, blocked }))
    if ('matches' in result) assertFair(people, result.matches, { forced: [], blocked })
    else {
      assert.equal(result.problem, 'too-many-blocks')
      refused++
    }
  }
  assert.ok(refused > 100 && refused < 1_900)
})

test('refuses rules that contradict each other', () => {
  const cases: [string[], Rules, string][] = [
    [[], noRules, 'too-few-people'],
    [names(2), noRules, 'too-few-people'],
    [names(3), { forced: both('p0', 'p1'), blocked: [] }, 'too-few-people'],
    [names(4), { forced: both('p0', 'p1'), blocked: [] }, 'too-few-people'],
    [names(4), { forced: [['p0', 'p1'], ['p1', 'p2'], ['p2', 'p0']], blocked: [] }, 'too-few-people'],
    [names(6), { forced: [['p0', 'p1'], ['p0', 'p2']], blocked: [] }, 'forced-twice'],
    [names(6), { forced: [['p0', 'p2'], ['p1', 'p2']], blocked: [] }, 'forced-twice'],
    [names(6), { forced: [['p0', 'p1']], blocked: [['p1', 'p0']] }, 'forced-and-blocked'],
    [names(6), { forced: [['p0', 'absent']], blocked: [] }, 'forced-partner-missing'],
    [names(6), { forced: [['absent', 'p0']], blocked: [] }, 'forced-partner-missing'],
  ]
  for (const [people, rules, problem] of cases) assert.deepEqual(draw(people, rules), { problem })
})

test('a one-way rule makes its giver buy for its receiver, and never the other way', () => {
  const rules: Rules = { forced: [['p3', 'p1']], blocked: [] }
  for (let i = 0; i < 1_000; i++) {
    const matches = matchesOf(names(5), rules)
    assertFair(names(5), matches, rules)
    assert.notEqual(receiverOf(matches, 'p1'), 'p3')
  }
})

test('two one-way rules in opposite directions make a pair who buy for each other', () => {
  const rules: Rules = { forced: both('p4', 'p1'), blocked: [] }
  for (let i = 0; i < 100; i++) assertFair(names(5), matchesOf(names(5), rules), rules)
})

test('a chain of one-way rules stays in order inside the loop', () => {
  const rules: Rules = { forced: [['p0', 'p1'], ['p1', 'p2'], ['p2', 'p3']], blocked: [] }
  const after = new Set<string>()
  for (let i = 0; i < 1_000; i++) {
    const matches = matchesOf(names(6), rules)
    assertFair(names(6), matches, rules)
    after.add(receiverOf(matches, 'p3')!)
  }
  assert.deepEqual([...after].sort(), ['p4', 'p5'])
})

test('one-way rules that close a loop stand alone', () => {
  const rules: Rules = { forced: [['p0', 'p1'], ['p1', 'p2'], ['p2', 'p0']], blocked: [] }
  assertFair(names(3), matchesOf(names(3), rules), rules)
  for (let i = 0; i < 100; i++) {
    const matches = matchesOf(names(6), rules)
    assertFair(names(6), matches, rules)
    assert.ok(['p3', 'p4', 'p5'].every((p) => ['p3', 'p4', 'p5'].includes(receiverOf(matches, p)!)))
  }
})

test('nobody buys for two people or gets two people buying for them', () => {
  const chain: Rules = { forced: [['p0', 'p1'], ['p1', 'p2']], blocked: [] }
  assertFair(names(4), matchesOf(names(4), chain), chain)
  assert.deepEqual(draw(names(6), { forced: [['p0', 'p1'], ['p0', 'p2']], blocked: [] }), { problem: 'forced-twice' })
  assert.deepEqual(draw(names(6), { forced: [['p1', 'p0'], ['p2', 'p0']], blocked: [] }), { problem: 'forced-twice' })
})

test('the link out of a chain obeys the blocks', () => {
  const rules: Rules = { forced: [['p0', 'p1']], blocked: [['p1', 'p2']] }
  for (let i = 0; i < 200; i++) {
    const matches = matchesOf(names(4), rules)
    assertFair(names(4), matches, rules)
    assert.equal(receiverOf(matches, 'p1'), 'p3')
  }
  assert.deepEqual(draw(names(3), rules), { problem: 'too-many-blocks' })
})

test('finds the only loop the blocks leave, every time', () => {
  const people = names(12)
  const next = (p: string) => `p${(Number(p.slice(1)) + 1) % 12}`
  const blocked = people.flatMap((a, x) =>
    people.slice(x + 1).filter((b) => b !== next(a) && a !== next(b)).map((b): Pair => [a, b]))
  const rules: Rules = { forced: [['p3', 'p4'], ['p4', 'p5']], blocked }
  for (let i = 0; i < 200; i++) {
    const matches = matchesOf(people, rules)
    assertFair(people, matches, rules)
    for (const p of people) assert.equal(receiverOf(matches, p), next(p))
  }
})

test('a draw of 30 stays well under 10 ms, even with many blocks or none possible', () => {
  const people = names(30)
  const half: Pair[] = people.flatMap((a, x) => people.slice(x + 1).filter(() => Math.random() < 0.5).map((b): Pair => [a, b]))
  const allButOne: Pair[] = people.slice(2).map((b): Pair => ['p0', b])
  const twoGroups: Pair[] = people.slice(0, 15).flatMap((a) => people.slice(15).map((b): Pair => [a, b]))
  for (const blocked of [half, allButOne, twoGroups]) {
    const start = performance.now()
    for (let i = 0; i < 20; i++) draw(people, { forced: [['p5', 'p6'], ['p6', 'p7']], blocked })
    const each = (performance.now() - start) / 20
    assert.ok(each < 5, `${each} ms each`)
  }
})

test('rules about people who are not in this draw are ignored', () => {
  const rules: Rules = { forced: [['x', 'y']], blocked: [['x', 'p0']] }
  assertFair(names(5), matchesOf(names(5), rules), { forced: [], blocked: [] })
})

test('a group made only of forced pairs is allowed', () => {
  const rules: Rules = { forced: [...both('p0', 'p1'), ...both('p2', 'p3')], blocked: [] }
  assertFair(names(4), matchesOf(names(4), rules), rules)
})

test('someone leaving the loop changes only the match of the person buying for them', () => {
  const people = names(6)
  for (let i = 0; i < 1_000; i++) {
    const matches = matchesOf(people, noRules)
    const changes = repair(matches, 'p3', noRules)!
    assert.equal(changes.length, 1)
    assert.equal(changes[0]!.giver, matches.find((m) => m.receiver === 'p3')!.giver)
    assertFair(people.filter((p) => p !== 'p3'), applyRepair(matches, 'p3', changes), noRules)
  }
})

test('someone leaving a forced pair changes their partner and one other person', () => {
  const people = names(8)
  const rules: Rules = { forced: [...both('p0', 'p1'), ...both('p2', 'p3')], blocked: [['p1', 'p4']] }
  for (let i = 0; i < 1_000; i++) {
    const matches = matchesOf(people, rules)
    const changes = repair(matches, 'p0', rules)!
    assert.equal(changes.length, 2)
    assertFair(people.filter((p) => p !== 'p0'), applyRepair(matches, 'p0', changes), {
      forced: both('p2', 'p3'),
      blocked: rules.blocked,
    })
  }
})

test('asks for a redraw when no repair respects the rules', () => {
  const loop: Match[] = [
    { giver: 'a', receiver: 'x' }, { giver: 'x', receiver: 'b' },
    { giver: 'b', receiver: 'c' }, { giver: 'c', receiver: 'a' },
  ]
  assert.equal(repair(loop, 'x', { forced: [], blocked: [['a', 'b']] }), null)

  const pairs: Rules = { forced: [...both('p0', 'p1'), ...both('p2', 'p3')], blocked: [] }
  assert.equal(repair(matchesOf(names(4), pairs), 'p0', pairs), null)
})

test('still asks for a redraw when a second person leaves before it happens', () => {
  const afterFirstLeft: Match[] = [{ giver: 'c', receiver: 'd' }, { giver: 'd', receiver: 'a' }]
  assert.equal(repair(afterFirstLeft, 'c', noRules), null)
})

test('when someone leaves, a one-way rule only holds its own direction', () => {
  const matches: Match[] = [
    { giver: 'p1', receiver: 'p0' }, { giver: 'p0', receiver: 'p2' }, { giver: 'p2', receiver: 'p1' },
    { giver: 'p3', receiver: 'p4' }, { giver: 'p4', receiver: 'p3' },
  ]
  const rules: Rules = { forced: [['p0', 'p1'], ...both('p3', 'p4')], blocked: [['p2', 'p4']] }
  assert.deepEqual(repair(matches, 'p3', rules), [{ giver: 'p1', receiver: 'p4' }, { giver: 'p4', receiver: 'p0' }])
})

test('the partner left behind lands in a random place', () => {
  const rules: Rules = { forced: both('p0', 'p1'), blocked: [] }
  const matches = matchesOf(names(8), rules)
  const places = new Set(Array.from({ length: 100 }, () => repair(matches, 'p0', rules)![0]!.giver))
  assert.ok(places.size > 1)
})

test('someone who was not in the draw can leave without changing anything', () => {
  assert.deepEqual(repair(matchesOf(names(4), noRules), 'visitor', noRules), [])
})
