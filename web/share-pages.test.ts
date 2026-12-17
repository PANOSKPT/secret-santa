import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { news } from './news.ts'
import { sharePages } from './share-pages.ts'

const index = readFileSync(new URL('index.html', import.meta.url), 'utf8')
const tag = (page: string, name: string) => page.match(new RegExp(`property="${name}" content="([^"]*)"`))?.[1]

test('each update has a page per language whose preview is that update', () => {
  const pages = new Map(sharePages(index))
  assert.equal(pages.size, news.length * 2)
  for (const entry of news) {
    for (const [language, file] of [['en', `updates/${entry.id}.html`], ['el', `el/updates/${entry.id}.html`]] as const) {
      const page = pages.get(file)
      assert.ok(page, `${file} exists`)
      const { title, text } = entry[language]
      assert.equal(tag(page, 'og:title'), title)
      assert.equal(tag(page, 'og:description'), text)
      assert.equal(tag(page, 'og:image'), `https://santa.mphkamelathos.gr/updates/${entry.id}-${language}.png`)
      assert.equal(tag(page, 'og:url'), `https://santa.mphkamelathos.gr/${file.replace('.html', '')}`)
      assert.match(page, new RegExp(`<html lang="${language}">`))
      assert.match(page, /<script type="module" src="main.ts">/, 'the page is the site itself')
    }
  }
})

test('every preview picture is drawn, at 1200 by 630', () => {
  for (const entry of news) {
    for (const language of ['en', 'el']) {
      const png = readFileSync(new URL(`public/updates/${entry.id}-${language}.png`, import.meta.url))
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], `${entry.id}-${language}.png`)
    }
  }
})
