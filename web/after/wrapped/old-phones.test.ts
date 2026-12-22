// The story must work on iPhones from iOS 16.0. These look at the source for what those phones cannot do.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { TARGET } from '../../../scripts/build-pages.ts'

const here = new URL('./', import.meta.url)
const after = new URL('../', import.meta.url)
const scripts = [...readdirSync(here).map((name) => new URL(name, here)), ...readdirSync(after).map((name) => new URL(name, after))]
  .filter((url) => /(?<!\.test)\.ts$/.test(url.pathname))
const css = readFileSync(new URL('slides.css', here), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

test('no regular expression looks behind, which stops the whole script before iOS 16.4', () => {
  for (const url of scripts) assert.doesNotMatch(readFileSync(url, 'utf8'), /\(\?<[=!]/, url.pathname)
})

test('the pages are built for iOS 16', () => {
  assert.ok(TARGET.includes('safari16') && TARGET.includes('ios16'))
})

test('media queries use only what iOS 16.0 reads: no "not (...)" and no ranges', () => {
  for (const query of css.match(/@media[^{]*/g)!) assert.doesNotMatch(query, /\bnot\s*\(|[<>]=?/, query)
})

test('linear() easing is only inside @supports, with cubic-bezier for phones before iOS 17.2', () => {
  const top = css.replace(/@supports[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
  assert.doesNotMatch(top, /linear\(/)
  for (const name of ['--spring', '--glide']) assert.match(top, new RegExp(`${name}:\\s*cubic-bezier\\(`))
  assert.match(css, /@supports \(animation-timing-function: linear\(0, 1\)\)/)
})
