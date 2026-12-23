// Builds the pages in web/after, one script each, into built/pages.js. The Worker carries them and hands them out only to
// the people and at the moment they are for. They must not be in dist, because Cloudflare gives those files to anyone.
// The story is built twice: wrappedEach for two people who had each other, and wrapped for everyone else, which holds
// nothing of their slide: none.ts stands where each.ts is, and the styles of its classes are taken out.
import { mkdirSync, writeFileSync } from 'node:fs'
import { build, type Plugin, type Rolldown } from 'vite'
import { CLASSES, KEYFRAMES, words } from '../web/after/wrapped/each.ts'
import { words as ordinary } from '../web/after/wrapped/words.ts'

const after = new URL('../web/after/', import.meta.url).pathname
export const names = ['gifts', 'wrapped', 'wrappedEach', 'steps', 'try', 'activity'] as const
const entries: Record<(typeof names)[number], string> = { gifts: 'gifts', wrapped: 'wrapped', wrappedEach: 'wrapped', steps: 'steps', try: 'try', activity: 'activity' }
/** The oldest phones it must work on: iPhones from iOS 16.0. Newer looks are added with @supports where they need it. */
export const TARGET = ['es2022', 'safari16', 'ios16', 'chrome107', 'firefox104']

/** One page as a single script. Its styles and small pictures are inside it, so there is no other file to fetch. */
export async function buildPage(name: (typeof names)[number]) {
  const ordinary = name === 'wrapped'
  const { output } = (await build({
    configFile: false,
    logLevel: 'warn',
    plugins: ordinary ? [ordinaryStory] : [],
    resolve: ordinary ? { alias: [{ find: /^\.\/each\.ts$/, replacement: `${after}wrapped/none.ts` }] } : {},
    build: { write: false, modulePreload: false, target: TARGET, cssTarget: TARGET, rolldownOptions: { input: `${after}${entries[name]}.ts`, preserveEntrySignatures: 'strict' } },
  })) as Rolldown.RolldownOutput
  const [chunk] = output
  if (output.length !== 1) throw new Error(`${name} must be one file, but it makes ${output.map((file) => file.fileName)}`)
  // The page is handed the site's own code when it opens. A second copy would listen to every tap twice.
  const strangers = chunk.moduleIds.filter((id) => !id.startsWith(after))
  if (strangers.length) throw new Error(`${name} may only import types from outside web/after, but it holds ${strangers}`)
  if (ordinary) {
    const found = traces(chunk.code)
    if (found.length) throw new Error(`the ordinary story holds ${found.join(', ')}`)
  }
  return chunk.code
}

/** What the slide for two people who had each other leaves in a script: its words, its classes and its keyframes. */
export function traces(code: string) {
  const said = flat(ordinary).join('\n')
  // Its own words, but not the ones the ordinary story says as well, such as "You guessed".
  const texts = flat(words).flatMap((text) => text.split('\u0001')).map((text) => text.trim()).filter((text) => text.length >= 5 && !said.includes(text))
  const names = [...CLASSES, ...KEYFRAMES].filter((name) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(code))
  return [...new Set([...texts.filter((text) => code.includes(text)), ...names])]
}

/** Every text in a set of words. A sentence with a name in it has \u0001 for the name. */
function flat(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') {
    try {
      return [String((value as (...names: unknown[]) => string)('\u0001', '\u0001'))]
    } catch {
      return [] // one that wants a number or an animal, not a name
    }
  }
  return value && typeof value === 'object' ? Object.values(value).flatMap(flat) : []
}

/** Leaves out every style rule, selector and keyframes of that slide, and its two sizes. Nothing else moves, so every other style wins as before. */
export function withoutEach(css: string) {
  const mine = new RegExp(`\\.(${CLASSES.join('|')})(?![\\w-])`)
  const split = (list: string) => {
    const parts: string[] = []
    let depth = 0
    let start = 0
    for (let i = 0; i < list.length; i++) {
      if (list[i] === '(') depth++
      if (list[i] === ')') depth--
      if (list[i] === ',' && depth === 0) {
        parts.push(list.slice(start, i))
        start = i + 1
      }
    }
    return [...parts, list.slice(start)].map((part) => part.trim())
  }
  const rules = (text: string): string => {
    let out = ''
    let i = 0
    while (i < text.length) {
      const open = text.indexOf('{', i)
      if (open < 0) break
      let depth = 1
      let end = open + 1
      for (; depth; end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0
      const head = text.slice(i, open).trim()
      const body = text.slice(open + 1, end - 1)
      i = end
      if (head.startsWith('@keyframes')) {
        if (!KEYFRAMES.includes(head.split(/\s+/)[1]!)) out += `${head}{${body}}`
      } else if (head.startsWith('@')) {
        const inner = rules(body)
        if (inner.trim()) out += `${head}{${inner}}`
      } else {
        const kept = split(head).filter((selector) => !mine.test(selector))
        if (kept.length) out += `${kept.join(',')}{${body.replace(/(^|;)\s*--[Pg]\s*:[^;}]*/g, '$1')}}`
      }
    }
    return out
  }
  return rules(css.replace(/\/\*[\s\S]*?\*\//g, ''))
}

const ordinaryStory: Plugin = {
  name: 'ordinary-story',
  enforce: 'pre',
  transform(code, id) {
    if (/\/slides\.css(\?|$)/.test(id)) return withoutEach(code)
  },
}

if (import.meta.main) {
  const pages: Record<string, string> = {}
  for (const name of names) pages[name] = await buildPage(name)
  mkdirSync('built', { recursive: true })
  writeFileSync('built/pages.js', `export const pages = ${JSON.stringify(pages)}\n`)
}
