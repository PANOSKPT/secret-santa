// Dates the updates in web/news.ts that have no date yet with today in Greece. Run it right before the deploy, then commit.
//
//   node scripts/date-news.ts           writes the dates
//   node scripts/date-news.ts --check   stops unless every update is dated and committed. `wrangler deploy` runs this first
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { news, today, type News } from '../web/news.ts'

/** The same file, with a date after the id of each entry that has none. A date that is there never changes. */
export function dated(file: string, entries: News[], date: string) {
  for (const { id } of entries.filter((entry) => !entry.date)) {
    const line = `    id: '${id}',\n`
    if (file.split(line).length !== 2) throw new Error(`web/news.ts needs exactly one line that reads: ${line.trim()}`)
    file = file.replace(line, `${line}    date: '${date}',\n`)
  }
  return file
}

/** Why the site cannot be deployed now, if it cannot. */
export function problem(entries: News[], isCommitted: boolean) {
  const waiting = entries.filter((entry) => !entry.date).map((entry) => entry.id)
  if (waiting.length) return `Not deployed: ${waiting.join(', ')} has no date in web/news.ts. Run: node scripts/date-news.ts, and commit it.`
  if (!isCommitted) return 'Not deployed: commit web/news.ts and web/public/updates first, so the dates never change.'
}

if (import.meta.main) {
  const path = new URL('../web/news.ts', import.meta.url).pathname
  const pictures = new URL('../web/public/updates', import.meta.url).pathname
  if (process.argv[2] === '--check') {
    const why = problem(news, !execFileSync('git', ['status', '--porcelain', '--', path, pictures], { encoding: 'utf8' }))
    if (why) {
      console.error(why)
      process.exitCode = 1
    }
  } else {
    const file = readFileSync(path, 'utf8')
    const after = dated(file, news, today())
    writeFileSync(path, after)
    console.log(after === file ? 'Every update already has a date.' : `Dated ${today()}. Now commit web/news.ts.`)
  }
}
