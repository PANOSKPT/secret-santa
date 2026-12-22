// Builds the pages in web/after, one script each, into built/pages.js. The Worker carries them and hands them out only to
// the people and at the moment they are for. They must not be in dist, because Cloudflare gives those files to anyone.
import { mkdirSync, writeFileSync } from 'node:fs'
import { build, type Rolldown } from 'vite'

const after = new URL('../web/after/', import.meta.url).pathname
export const names = ['gifts', 'wrapped', 'steps', 'try'] as const

/** One page as a single script. Its styles and small pictures are inside it, so there is no other file to fetch. */
export async function buildPage(name: string) {
  const { output } = (await build({
    configFile: false,
    logLevel: 'warn',
    build: { write: false, modulePreload: false, rolldownOptions: { input: `${after}${name}.ts`, preserveEntrySignatures: 'strict' } },
  })) as Rolldown.RolldownOutput
  const [chunk] = output
  if (output.length !== 1) throw new Error(`${name} must be one file, but it makes ${output.map((file) => file.fileName)}`)
  // The page is handed the site's own code when it opens. A second copy would listen to every tap twice.
  const strangers = chunk.moduleIds.filter((id) => !id.startsWith(after))
  if (strangers.length) throw new Error(`${name} may only import types from outside web/after, but it holds ${strangers}`)
  return chunk.code
}

if (import.meta.main) {
  const pages: Record<string, string> = {}
  for (const name of names) pages[name] = await buildPage(name)
  mkdirSync('built', { recursive: true })
  writeFileSync('built/pages.js', `export const pages = ${JSON.stringify(pages)}\n`)
}
