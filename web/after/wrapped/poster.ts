// The picture people share: 1080 x 1920, drawn on a canvas from the demo's 540 x 960 poster at twice its size.
// Only your own animal and your own numbers, and never anyone's name. The art is drawn in whole pixels, with no smoothing.
import type { Animal } from '../../api.ts'
import type { Stat } from './story.ts'
import { statWords } from './slides.ts'
import { words, type Language } from './words.ts'

const SIZE = 2
const INK = '#1b1726'
const ADDRESS = 'santa.mphkamelathos.gr'
const DISPLAY = '"Bricolage Display", system-ui, sans-serif'
const TEXT = 'Bricolage, system-ui, sans-serif'

/** The address of a picture the site's own styles use, read from a short-lived element with those classes. */
function pictureOf(classes: string, pseudo?: string) {
  const probe = document.createElement('i')
  probe.className = classes
  probe.style.cssText = 'position:absolute;visibility:hidden'
  document.body.append(probe)
  const url = /url\("?(.*?)"?\)/.exec(getComputedStyle(probe, pseudo).backgroundImage)?.[1]
  probe.remove()
  if (!url) throw new Error(`no picture for ${classes}`)
  return url
}
async function load(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

export type Picture = { url: string; file: File }

/** Draws the picture. Ready before anyone taps Share, because iPhones refuse to share after a wait. */
export async function poster(lang: Language, animal: Animal | null, stats: Stat[]): Promise<Picture> {
  const w = words[lang]
  const [sprite, props, flakes, ground] = await Promise.all([
    animal ? load(pictureOf(`sprite ${animal}`)) : null,
    load(pictureOf('prop')),
    load(pictureOf('w-slide', '::before')),
    load(pictureOf('w-floor', '::before')),
  ])
  const texts = [w.poster, w.event, ...stats.flatMap((s) => statWords(lang, s)), ADDRESS].join('')
  await Promise.all([document.fonts.load(`800 30px ${DISPLAY}`, texts), document.fonts.load(`700 17px ${TEXT}`, texts)])

  const canvas = document.createElement('canvas')
  canvas.width = 540 * SIZE
  canvas.height = 960 * SIZE
  const c = canvas.getContext('2d')!
  c.scale(SIZE, SIZE)
  c.imageSmoothingEnabled = false

  /** Tiles a small picture, each of its pixels `scale` of ours, from a corner. */
  const tile = (image: HTMLImageElement, scale: number, x: number, y: number, width: number, height: number, shift = 0) => {
    c.save()
    c.beginPath()
    c.rect(x, y, width, height)
    c.clip()
    const tw = image.width * scale
    const th = image.height * scale
    for (let ty = y; ty < y + height; ty += th) for (let tx = x + (shift % tw) - (shift > 0 ? tw : 0); tx < x + width; tx += tw) c.drawImage(image, tx, ty, tw, th)
    c.restore()
  }
  /** One line of text in a CSS line box `height` high from `top`, as the browser would place it. */
  const line = (text: string, font: string, x: number, top: number, height: number, spacing = 0, align: CanvasTextAlign = 'left') => {
    c.font = font
    c.letterSpacing = `${spacing}px`
    c.textAlign = align
    const m = c.measureText(text)
    c.fillText(text, x, top + (height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent)
    return m.width
  }
  const width = (text: string, font: string, spacing = 0) => {
    c.font = font
    c.letterSpacing = `${spacing}px`
    return c.measureText(text).width
  }
  /** Breaks text into lines no wider than `room`, as a browser would. With `balance`, as evenly as it can, like text-wrap: balance. */
  const wrap = (text: string, font: string, room: number, spacing = 0, balance = false) => {
    const all = text.split(' ')
    const greedy = (limit: number) => {
      const lines: string[] = []
      for (const word of all) {
        const last = lines.at(-1)
        if (last !== undefined && width(`${last} ${word}`, font, spacing) <= limit) lines[lines.length - 1] = `${last} ${word}`
        else lines.push(word)
      }
      return lines
    }
    const lines = greedy(room)
    if (!balance) return lines
    let low = 0
    let high = room
    while (high - low > 1) {
      const mid = (low + high) / 2
      if (greedy(mid).length > lines.length) low = mid
      else high = mid
    }
    return greedy(high)
  }

  // The sky, with snow falling.
  c.fillStyle = '#ffd23f'
  c.fillRect(0, 0, 540, 960)
  tile(flakes, 4, 0, 0, 540, 960)

  // The words: whose Wrapped, which Christmas, and the numbers.
  const title = lang === 'el' ? 68 : 76
  const titleFont = `800 ${title}px ${DISPLAY}`
  const titleLines = wrap(w.event, titleFont, 468, -0.035 * title, true)
  const gap = 10
  const column = (468 - gap * (stats.length - 1)) / stats.length
  const labelFont = `700 17px ${TEXT}`
  const cells = stats.map((stat) => {
    const [big, small] = statWords(lang, stat)
    return { big, lines: wrap(small, labelFont, column - 28) }
  })
  const height = 4 + 12 + 31 + 5 + Math.max(0, ...cells.map((cell) => cell.lines.length)) * 17 * 1.2 + 13 + 4
  // The words stand high enough that the top of your animal's hat, at 442, stays 10 clear of the numbers.
  const lead = Math.max(48, Math.min(138, 432 - height - 24 - titleLines.length * title * 0.92 - 38))
  c.fillStyle = INK
  line(w.poster, `800 30px ${DISPLAY}`, 36, lead, 30)
  titleLines.forEach((text, i) => line(text, titleFont, 36, lead + 38 + i * title * 0.92, title * 0.92, -0.035 * title))
  const top = lead + 38 + titleLines.length * title * 0.92 + 24
  cells.forEach(({ big, lines }, i) => {
    const left = 36 + i * (column + gap)
    c.fillStyle = INK
    c.fillRect(left, top, column, height)
    c.fillStyle = '#fff'
    c.fillRect(left + 4, top + 4, column - 8, height - 8)
    c.fillStyle = INK
    // A long number gets smaller rather than run over its box.
    const size = Math.min(31, Math.floor((31 * (column - 28)) / width(big, `800 31px ${DISPLAY}`, -0.03 * 31)))
    line(big, `800 ${size}px ${DISPLAY}`, left + 14, top + 16, 31, -0.03 * size)
    lines.forEach((text, n) => line(text, labelFont, left + 14, top + 16 + 31 + 5 + n * 17 * 1.2, 17 * 1.2))
  })

  // The hill with two trees, then the snow in front, with you on it beside your gift.
  c.fillStyle = '#fff'
  c.fillRect(0, 630, 540, 330)
  tile(ground, 4, 0, 611, 540, 20, 90)
  const prop = (col: number, scale: number, x: number, y: number) => c.drawImage(props, col * 24, 0, 24, 24, x, y, 24 * scale, 24 * scale)
  prop(1, 6, 10, 494)
  prop(1, 6, 382, 494)
  c.fillStyle = '#fff'
  c.fillRect(0, 755, 540, 205)
  tile(ground, 4, 0, 736, 540, 20)
  // Your animal, cheering: the fifth drawing of its second row, 48 x 56 art pixels at 6 screen pixels each.
  if (sprite) c.drawImage(sprite, 4 * 48, 56, 48, 56, 126, 430, 288, 336)
  prop(0, 5, 360, 640)

  // The site's address on a dark label.
  const addressFont = `800 27px ${DISPLAY}`
  const label = width(ADDRESS, addressFont, -0.27) + 48 + 6
  c.fillStyle = INK
  c.beginPath()
  c.roundRect(270 - label / 2, 773, label, 27 + 28 + 6, 30)
  c.fill()
  c.fillStyle = '#fff'
  line(ADDRESS, addressFont, 270, 773 + 3 + 13, 27, -0.27, 'center')

  const blob = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/png'))
  return { url: canvas.toDataURL('image/png'), file: new File([blob], w.file, { type: 'image/png' }) }
}
