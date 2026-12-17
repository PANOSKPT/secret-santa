import assert from 'node:assert/strict'
import { test } from 'node:test'
import { draw, repair, type Match, type Pair, type Rules } from './draw.ts'

const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const noRules: Rules = { forced: [], blocked: [] }
const int = (max: number) => Math.floor(Math.random() * max)
const has = (pairs: readonly Pair[], a: string, b: string) =>
  pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a))

function assertFair(people: string[], matches: Match[], rules: Rules) {
  const sorted = [...people].sort()
  assert.deepEqual(matches.map((m) => m.giver).sort(), sorted)
  assert.deepEqual(matches.map((m) => m.receiver).sort(), sorted)
  for (const { giver, receiver } of matches) {
    assert.notEqual(giver, receiver)
    assert.ok(!has(rules.blocked, giver, receiver), `${giver} drew blocked ${receiver}`)
  }
  for (const [a, b] of rules.forced) {
    if (!people.includes(a)) continue
    assert.equal(matches.find((m) => m.giver === a)?.receiver, b)
    assert.equal(matches.find((m) => m.giver === b)?.receiver, a)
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
    const forced: Pair[] = people.length >= 5 && int(2) ? [[people[0]!, people[1]!]] : []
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
    [names(3), { forced: [['p0', 'p1']], blocked: [] }, 'too-few-people'],
    [names(4), { forced: [['p0', 'p1']], blocked: [] }, 'too-few-people'],
    [names(6), { forced: [['p0', 'p1'], ['p1', 'p2']], blocked: [] }, 'forced-twice'],
    [names(6), { forced: [['p0', 'p1']], blocked: [['p1', 'p0']] }, 'forced-and-blocked'],
    [names(6), { forced: [['p0', 'absent']], blocked: [] }, 'forced-partner-missing'],
  ]
  for (const [people, rules, problem] of cases) assert.deepEqual(draw(people, rules), { problem })
})

test('rules about people who are not in this draw are ignored', () => {
  const rules: Rules = { forced: [['x', 'y']], blocked: [['x', 'p0']] }
  assertFair(names(5), matchesOf(names(5), rules), { forced: [], blocked: [] })
})

test('a group made only of forced pairs is allowed', () => {
  const rules: Rules = { forced: [['p0', 'p1'], ['p2', 'p3']], blocked: [] }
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
  const rules: Rules = { forced: [['p0', 'p1'], ['p2', 'p3']], blocked: [['p1', 'p4']] }
  for (let i = 0; i < 1_000; i++) {
    const matches = matchesOf(people, rules)
    const changes = repair(matches, 'p0', rules)!
    assert.equal(changes.length, 2)
    assertFair(people.filter((p) => p !== 'p0'), applyRepair(matches, 'p0', changes), {
      forced: [['p2', 'p3']],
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

  const pairs: Rules = { forced: [['p0', 'p1'], ['p2', 'p3']], blocked: [] }
  assert.equal(repair(matchesOf(names(4), pairs), 'p0', pairs), null)
})

test('still asks for a redraw when a second person leaves before it happens', () => {
  const afterFirstLeft: Match[] = [{ giver: 'c', receiver: 'd' }, { giver: 'd', receiver: 'a' }]
  assert.equal(repair(afterFirstLeft, 'c', noRules), null)
})

test('the partner left behind lands in a random place', () => {
  const rules: Rules = { forced: [['p0', 'p1']], blocked: [] }
  const matches = matchesOf(names(8), rules)
  const places = new Set(Array.from({ length: 100 }, () => repair(matches, 'p0', rules)![0]!.giver))
  assert.ok(places.size > 1)
})

test('someone who was not in the draw can leave without changing anything', () => {
  assert.deepEqual(repair(matchesOf(names(4), noRules), 'visitor', noRules), [])
})
