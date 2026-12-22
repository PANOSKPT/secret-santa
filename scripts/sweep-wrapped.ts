// Checks by code that no animal, tree, sign or label covers a text or another label, and nothing leaves the screen, on every slide of the
// real story, from design/part-two/sweep.mjs. It walks the made-up stories of the try file (scripts/try-wrapped.ts) with motion turned off,
// and compares the drawn pixels, not the boxes around them. The window is the whole story here: there is no prototype bar.
// BROWSER=... node scripts/sweep-wrapped.ts <try.html> [cases, comma separated] [phone|pc|short|side|<widths>:<from-to-step>|<w>x<h>,...] [en,el]
// It ends with an error when it finds something.
import { mkdirSync, rmSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'

const [file, cases = 'normal,each,left,three,twelve,thirty,long,same', where = 'phone', languages = 'en,el'] = process.argv.slice(2)
if (!file) throw new Error('Say which try file: node scripts/sweep-wrapped.ts <try.html>')
// side is a phone held sideways, short the lowest PC windows.
const ranges: Record<string, string> = { phone: '320,360,390,412,430:560-900-20', pc: '1000,1120,1280,1366,1440,1920:600-900-50', short: '1000,1120,1280,1366,1440,1920:556-616-10', side: '568x320,667x375,844x390,932x430' }
const chosen = ranges[where] ?? where
const sizes = chosen.includes('x')
  ? chosen.split(',').map((size) => size.split('x').map(Number) as [number, number])
  : (() => {
      const [widths, range = ''] = chosen.split(':') as [string, string?]
      const [from, to, step] = range.split('-').map(Number) as [number, number, number]
      return widths.split(',').flatMap((w) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => [Number(w), from + i * step] as [number, number]))
    })()
if (!sizes.length || sizes.flat().some(Number.isNaN)) throw new Error('sizes are written like phone, pc, short, side, 320,390:560-900-20 or 844x390,667x375')

// One browser at a time on this computer.
const lock = '/tmp/santa-browser-lock'
for (;;) {
  try {
    mkdirSync(lock)
    break
  } catch {
    await sleep(500)
  }
}
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: 'shell', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--allow-file-access-from-files'] })
const page = await browser.newPage()
await page.setViewport({ width: 2000, height: 1000 })
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
// The frame's page is a file too, so the checks can read inside it.
await page.goto(pathToFileURL(dirname(resolve(file))).href)

type Found = [what: string, w: number, h: number, pixels: number, step: string]

/** Runs in a page that holds the try file in a frame, so one load is enough for every size of a story. */
async function check(url: string, sizes: [number, number][]) {
  document.body.innerHTML = ''
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;left:0;top:0;border:0;width:390px;height:844px'
  frame.src = url
  document.body.append(frame)
  await new Promise((done) => { frame.onload = done })
  const win = frame.contentWindow as Window & typeof globalThis
  const doc = frame.contentDocument!
  await doc.fonts.ready
  const paint = () => new Promise((done) => win.requestAnimationFrame(() => win.requestAnimationFrame(done)))
  for (let i = 0; i < 50 && !doc.querySelector('.w-story'); i++) await paint()
  const pictures: Record<string, { width: number; height: number; data: Uint8ClampedArray }> = ((window as any).pictures ??= {})
  /** Which pixels of a drawing are really drawn, in screen pixels from its own corner. */
  async function drawn(el: Element) {
    const css = win.getComputedStyle(el)
    const src = css.backgroundImage.match(/url\("(.+)"\)/)?.[1]
    const box = el.getBoundingClientRect()
    if (!src) return () => true
    if (!pictures[src]) {
      const image = new Image()
      image.src = src
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight })
      const pen = canvas.getContext('2d')!
      pen.drawImage(image, 0, 0)
      pictures[src] = { width: image.naturalWidth, height: image.naturalHeight, data: pen.getImageData(0, 0, image.naturalWidth, image.naturalHeight).data }
    }
    const { width, height, data } = pictures[src]!
    const wide = parseFloat(css.backgroundSize)
    const k = width / wide
    const [left, top] = [parseFloat(css.backgroundPositionX), parseFloat(css.backgroundPositionY)]
    if (Number.isNaN(wide) || (css.backgroundPositionX.includes('%') && left)) throw new Error(`cannot read ${el.className}: ${css.backgroundSize} ${css.backgroundPosition}`)
    return (x: number, y: number) => {
      const u = Math.floor((x - box.left - left) * k)
      const v = Math.floor((y - box.top - top) * k)
      return u >= 0 && v >= 0 && u < width && v < height && data[(v * width + u) * 4 + 3]! > 0
    }
  }
  const seen = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('.w-room, .w-most')
  type Box = { el: Element; what: string; left: number; right: number; top: number; bottom: number }
  const found: Found[] = []
  const placed = new Map<string, string>() // where the gift cards stood before the vote, at each size
  const walked: string[] = []
  // The story's own errors, not those of the folder page around it.
  win.addEventListener('error', (e) => found.push([`PAGE ERROR ${e.message}`, 0, 0, 0, 'load']))

  async function sweep(name: string) {
    walked.push(name)
    for (const [w, h] of sizes) {
      Object.assign(frame.style, { width: `${w}px`, height: `${h}px` })
      await paint()
      const storyBox = doc.querySelector('.w-story')!.getBoundingClientRect()
      if (Math.abs(storyBox.height - h) > 1) throw new Error(`the story is ${storyBox.height} high, not ${h}`)
      const slide = doc.querySelector('.w-story .w-looks .w-slide')!
      const texts: Box[] = []
      const walk = doc.createTreeWalker(slide, NodeFilter.SHOW_TEXT)
      while (walk.nextNode()) {
        const node = walk.currentNode as Text
        const holder = node.parentElement!
        if (!node.data.trim() || !seen(holder)) continue
        const range = doc.createRange()
        range.selectNodeContents(node)
        // The letters themselves: a line's box has air above and below.
        const roll = holder.closest('.w-roll')?.getBoundingClientRect() // the clock's other digits are rolled out of sight
        for (const r of range.getClientRects()) {
          if (roll && (r.bottom <= roll.top + 1 || r.top >= roll.bottom - 1)) continue
          texts.push({ el: holder, what: node.data.trim(), left: r.left, right: r.right, top: r.top + r.height * 0.2, bottom: r.bottom - r.height * 0.18 })
        }
      }
      const labels: Box[] = [...slide.querySelectorAll(':is(.w-tag, .w-sign > b, .w-from, .w-bubble, .w-card, .w-pickable em)')].filter(seen).map((el) => {
        const r = el.getBoundingClientRect()
        return { el, what: (el.querySelector('.w-roll') ? 'the clock' : el.textContent!.trim()).slice(0, 24), left: r.left, right: r.right, top: r.top, bottom: r.bottom }
      })
      const cross = (a: Omit<Box, 'el' | 'what'>, b: Omit<Box, 'el' | 'what'>) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
      const say = (what: string, pixels = 0) => found.push([what, w, h, pixels, name])
      for (const a of labels) {
        if (a.left < -0.5 || a.right > w + 0.5) say(`"${a.what}" leaves the screen`)
        for (const b of labels) if (a.el !== b.el && a.what <= b.what && !a.el.contains(b.el) && !b.el.contains(a.el) && !a.el.closest('.w-bank') && cross(a, b)) say(`label "${a.what}" on label "${b.what}"`)
        for (const t of texts) if (!a.el.contains(t.el) && !(a.el.matches('.w-card') && t.el.closest('em')) && cross(a, t)) say(`label "${a.what}" on text "${t.what.slice(0, 30)}"`)
      }
      // The gifts and a long note scroll, so only their sides count.
      for (const t of texts) if (t.left < -0.5 || t.right > w + 0.5 || (!t.el.closest('.w-bank, .w-bubble') && (t.top < -0.5 || t.bottom > h + 0.5))) say(`text "${t.what.slice(0, 30)}" leaves the screen`)
      // The buttons to go on, go back and close are whole on the screen, and no words of the slide sit under them.
      const steps: Box[] = []
      for (const button of doc.querySelectorAll('.w-story :is(.w-steps > button, .w-quit)')) {
        if (!seen(button)) continue
        const r = button.getBoundingClientRect()
        const what = button.getAttribute('aria-label') ?? button.textContent!.trim()
        if (r.left < -0.5 || r.right > w + 0.5 || r.top < -0.5 || r.bottom > h + 0.5) say(`button "${what}" leaves the screen`)
        for (const t of texts) if (!t.el.closest('.w-bank, .w-bubble') && cross(r, t)) say(`button "${what}" on text "${t.what.slice(0, 30)}"`)
        if (button.matches('.w-steps > button')) steps.push({ el: button, what, left: r.left, right: r.right, top: r.top, bottom: r.bottom })
      }
      // Back and Next stand in front of nothing of the scene: no label, sign or post, animal, gift or tree.
      for (const b of steps) for (const el of slide.querySelectorAll(':is(.w-tag, .w-sign, .w-from, .w-bubble, .w-card, .w-pickable em)')) {
        if (!seen(el)) continue
        // In the list that scrolls, only the part the list shows.
        const shown = el.closest('.w-bank')?.getBoundingClientRect()
        const all = el.getBoundingClientRect()
        const r = shown ? { left: all.left, right: all.right, top: Math.max(all.top, shown.top), bottom: Math.min(all.bottom, shown.bottom) } : all
        if (r.bottom <= r.top) continue
        if (cross(r, b)) say(`button "${b.what}" covers "${(el.textContent!.trim() || el.className).slice(0, 24)}"`)
      }
      // The gift cards: a name breaks only when it is wider than its whole card, its colon stays with it, it starts on the card's
      // first line, and the cards stand exactly where they stood before the vote.
      if (/gifts(-voted)?$/.test(name)) {
        const bank = slide.querySelector('.w-bank')!
        const at = bank.getBoundingClientRect()
        const cards = [...slide.querySelectorAll('.w-card')]
        const where = cards.map((card) => { const r = card.getBoundingClientRect(); return [r.left - at.left, r.top - at.top + bank.scrollTop, r.width, r.height].map((n) => Math.round(n)).join(',') }).join(' ')
        if (name.endsWith('gifts')) placed.set(`${w}x${h}`, where)
        else if (placed.get(`${w}x${h}`) !== where) say('the gift cards move or change size when the votes land')
        for (const card of cards) {
          const small = card.querySelector('small')!
          const css = win.getComputedStyle(card)
          const room = card.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
          const text = small.firstChild as Text
          for (const word of text.data.matchAll(/\S+/g)) {
            const range = doc.createRange()
            range.setStart(text, word.index)
            range.setEnd(text, word.index + word[0].length)
            const rects = [...range.getClientRects()]
            const wide = rects.reduce((sum, r) => sum + r.width, 0)
            if (new Set(rects.map((r) => Math.round(r.top))).size > 1 && wide <= room) say(`the name "${word[0]}" is split`)
          }
          const range = doc.createRange()
          range.selectNodeContents(text)
          const letters = [...range.getClientRects()]
          const whole = [...small.getClientRects()]
          const colon = win.getComputedStyle(small, '::after')
          // A colon that hangs (position: absolute) stands right after the last letter, and must still be inside the card's border.
          if (colon.content.includes(':') && colon.position === 'absolute') {
            if (letters.at(-1)!.right + 0.3 * parseFloat(colon.fontSize) > card.getBoundingClientRect().right - card.clientLeft) say(`the colon after "${text.data}" sticks out of its card`)
          } else if (colon.content.includes(':') && Math.abs(whole.at(-1)!.top - letters.at(-1)!.top) > 2) say(`the colon after "${text.data}" is alone on a line`)
          const before = win.getComputedStyle(card, '::before')
          const top = card.getBoundingClientRect().top + card.clientTop + parseFloat(css.paddingTop) + (before.content === 'none' ? 0 : parseFloat(before.height) || 0)
          if (letters[0]!.top - top > 0.6 * letters[0]!.height) say(`the name "${text.data}" starts under an empty line`)
        }
      }
      // A hill's snow line runs under the words or beside them, never through them.
      for (const hill of slide.querySelectorAll(':scope > .w-land > .w-hill')) {
        if (!seen(hill)) continue
        const line = hill.getBoundingClientRect().top - parseFloat(win.getComputedStyle(hill, '::before').height)
        // and it is one line from one side of the screen to the other, with no end standing in the sky.
        const white = Math.min(hill.getBoundingClientRect().top + 4, h - 1)
        if ([1, w - 2].some((x) => !doc.elementsFromPoint(x, white).includes(hill))) say('a hill of snow ends before the side of the screen')
        for (const t of texts) {
          if (t.el.closest('.w-land, .w-bubble') || t.bottom <= line) continue
          const y = Math.max(line, t.top) + 1
          if ([t.left + 2, (t.left + t.right) / 2, t.right - 2].some((x) => doc.elementsFromPoint(x, y).includes(hill))) say(`the snow line goes through the words "${t.what.slice(0, 30)}"`)
        }
      }
      // The picture to share and its two buttons stand clear of the snow.
      const floor = slide.querySelector(':scope > .w-floor')!
      const snow = floor.getBoundingClientRect().top + parseFloat(win.getComputedStyle(floor, '::before').top) // the top of its line
      const poster = slide.querySelector('.w-sharing .w-frame')
      if (poster && poster.getBoundingClientRect().height < 170) say('the picture to share is too small to see')
      for (const [what, el] of [['the picture to share', '.w-frame'], ['the share buttons', '.w-two']]) {
        const sunk = (slide.querySelector(`.w-sharing ${el}`)?.getBoundingClientRect().bottom ?? 0) - snow
        if (sunk > 1) say(`${what} in the snow`, Math.round(sunk))
      }
      for (const art of slide.querySelectorAll(':is(.sprite, .prop, .px)')) {
        if (!seen(art) || art.closest('.w-burst, .w-clap, .w-star, .w-finder, .w-flash, .w-peek')) continue
        const box = art.getBoundingClientRect()
        if (!box.width) continue
        const isDrawn = await drawn(art)
        // Sofia, small at the side of the opening, is whole on the screen: no drawn pixel past its right edge.
        if (art.closest('.w-fastest')) {
          let cut = 0
          for (let y = box.top + 0.5; y < box.bottom; y++) for (let x = Math.max(box.left, w) + 0.5; x < box.right; x++) if (isDrawn(x, y)) cut++
          if (cut) say('the fastest animal is cut by the side of the screen', cut)
        }
        const className = typeof art.className === 'string' ? art.className : (art.className as SVGAnimatedString).baseVal
        const who = className.split(' ').filter((c) => !['sprite', 'idle', 'still', 'late', 'later', 'w-cheer', 'px'].includes(c)).join('.') || art.parentElement!.className
        for (const b of steps) {
          if (!cross(box, b)) continue
          let pixels = 0
          for (let y = Math.max(box.top, b.top) + 0.5; y < Math.min(box.bottom, b.bottom); y++) for (let x = Math.max(box.left, b.left) + 0.5; x < Math.min(box.right, b.right); x++) if (isDrawn(x, y)) pixels++
          if (pixels >= 4) say(`${who} behind the button "${b.what}"`, pixels)
        }
        for (const it of [...labels, ...texts]) {
          if (it.el.contains(art) || !cross(box, it)) continue
          let pixels = 0
          let spot: [number, number] | undefined
          for (let y = Math.max(box.top, it.top) + 0.5; y < Math.min(box.bottom, it.bottom); y++) for (let x = Math.max(box.left, it.left) + 0.5; x < Math.min(box.right, it.right); x++) {
            if (isDrawn(x, y)) {
              pixels++
              spot ??= [x, y]
            }
          }
          if (pixels < 12) continue
          // A label may stand in front of an animal's own body. An animal in front of a label, or anything on the words above, is wrong.
          const layers = doc.elementsFromPoint(...spot!)
          const inFront = layers.findIndex((el) => el === it.el || it.el.contains(el))
          const artAt = layers.findIndex((el) => el === art || art.contains(el))
          const words = !it.el.closest('.w-tag, .w-sign, .w-from, .w-bubble, .w-card')
          const own = it.el.closest('.w-actor') && it.el.closest('.w-actor') === art.closest('.w-actor')
          const front = inFront >= 0 && (artAt < 0 || inFront < artAt)
          say(`${who} ${words ? 'touches the words' : front ? (own ? 'behind its own label' : 'behind the label') : 'COVERS the label'} "${it.what.slice(0, 30)}"`, pixels)
        }
      }
    }
  }

  // Every step of the story, and the gifts once more after a vote.
  for (let n = 0; n < 60; n++) {
    const looks = doc.querySelector('.w-story .w-looks')!
    const name = `${n}:${[...looks.classList].find((c) => c.startsWith('w-s-'))!.slice(4)}${looks.classList.contains('w-each') ? '-each' : ''}`
    await sweep(name)
    if (name.endsWith('gifts')) {
      doc.querySelector<HTMLElement>('[data-vote]')!.click()
      for (let i = 0; i < 50 && !doc.querySelector('.w-bank.w-voted'); i++) await paint()
      await sweep(`${name}-voted`)
    }
    if (name.endsWith('share')) break
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await paint()
  }
  return { found, walked }
}

let bad = 0
const url = pathToFileURL(resolve(file)).href
for (const which of cases.split(',')) for (const language of languages.split(',')) {
  const { found, walked } = (await page.evaluate(check, `${url}#${which}.${language}`, sizes)) as { found: Found[]; walked: string[] }
  console.log(`${which}.${language}: ${walked.join(' ')}`)
  for (const [what, all] of Map.groupBy(found, ([what, , , , step]) => `${step} ${what}`)) {
    bad++
    const at = Map.groupBy(all, ([, w]) => w)
    const most = Math.max(...all.map((f) => f[3]))
    console.log(`${which}.${language} ${what}${most ? ` (up to ${most} px)` : ''} | ${[...at].map(([w, list]) => {
      const hs = [...new Set(list.map(([, , h]) => h))]
      return `${w}: ${hs.length > 3 ? `${hs[0]}..${hs.at(-1)} (${hs.length})` : hs.join()}`
    }).join('; ')}`)
  }
}
await browser.close()
console.log(bad ? `${bad} problems` : `clean: ${cases} in ${languages} at ${sizes.length} sizes`)
process.exitCode = bad ? 1 : 0
