// Chat apps read a link's preview from its page and never run the script, so each share link gets its own copy of
// index.html with that update's title, text and picture. Cloudflare serves /updates/<id> from updates/<id>.html.
import { news, sharePath } from './news.ts'

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** The file name of each share page, and its html. */
export function sharePages(index: string) {
  const site = new URL(index.match(/property="og:url" content="([^"]+)"/)![1]!).origin
  return news.flatMap((entry) =>
    (['en', 'el'] as const).map((language) => {
      const { title, text } = entry[language]
      const path = sharePath(entry, language)
      const tags = { 'og:url': site + path, 'og:title': title, 'og:description': text, 'og:image': `${site}/updates/${entry.id}-${language}.png` }
      let page = index.replace('<html lang="en">', `<html lang="${language}">`).replace('<title>Secret Santa</title>', `<title>${escape(title)} · Secret Santa</title>`)
      for (const [tag, value] of Object.entries(tags)) {
        const before = page
        page = page.replace(new RegExp(`(property="${tag}" content=")[^"]*`), (_, start) => start + escape(value))
        if (page === before) throw new Error(`index.html has no ${tag}`)
      }
      return [`${path.slice(1)}.html`, page] as const
    }),
  )
}
