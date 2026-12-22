import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { news, today } from '../web/news.ts'
import { dated, problem } from './date-news.ts'

const words = { title: '', text: '', link: '' }
const entry = (id: string, date?: string) => ({ id, date, animals: [], en: words, el: words })
const file = `[\n  {\n    id: 'new-thing',\n    animals: [],\n  },\n  {\n    id: 'old-thing',\n    date: '2026-01-02',\n  },\n]\n`

test('only an update without a date gets one, and a second run changes nothing', () => {
  const after = dated(file, [entry('new-thing'), entry('old-thing', '2026-01-02')], '2026-03-04')
  assert.equal(after, file.replace(`id: 'new-thing',\n`, `id: 'new-thing',\n    date: '2026-03-04',\n`))
  assert.equal(dated(after, [entry('new-thing', '2026-03-04'), entry('old-thing', '2026-01-02')], '2026-05-06'), after)
  assert.throws(() => dated(file, [entry('elsewhere')], '2026-03-04'), /exactly one line/)
})

test('the real news file can be dated', () => {
  const real = readFileSync(new URL('../web/news.ts', import.meta.url), 'utf8')
  const after = dated(real, news, '2026-03-04')
  assert.equal(after.match(/^    date: '\d{4}-\d\d-\d\d',$/gm)?.length, news.length)
})

test('a deploy stops for an update without a date, or a date that is not committed', () => {
  assert.match(problem([entry('new-thing'), entry('old-thing', '2026-01-02')], true)!, /new-thing has no date/)
  assert.match(problem([entry('old-thing', '2026-01-02')], false)!, /commit/)
  assert.equal(problem([entry('old-thing', '2026-01-02')], true), undefined)
})

test('every deploy runs the check and builds the pages again', () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')
  assert.match(config, /"build": \{ "command": "node scripts\/date-news\.ts --check && npm run build" \}/)
})

test('today is the day in Greece', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T21:59:00Z') })
  assert.equal(today(), '2026-12-23')
  t.mock.timers.setTime(Date.parse('2026-12-23T22:00:00Z'))
  assert.equal(today(), '2026-12-24')
})

test('updates are newest first, each with its own name', () => {
  const dates = news.map((entry) => entry.date ?? today())
  assert.deepEqual(dates, dates.toSorted().reverse())
  assert.equal(new Set(news.map((entry) => entry.id)).size, news.length)
  for (const { id } of news) assert.match(id, /^[a-z0-9-]+$/)
})
