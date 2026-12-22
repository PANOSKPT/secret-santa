// The story's own pixel art, drawn as inline SVG on the same grid, outline and palette as design/sprites/art.mjs.
// It lives in the script, so no file of it can be fetched. An element's --s is the size of one art pixel, like .sprite.
// Each drawing has the same class as the thing it stands in, as in the demo, so their sizes and motion are the same.
const K = '#1b1726'

type Paint = string | ((x: number, y: number) => string)

function canvas(w: number, h: number) {
  const px: string[][] = Array.from({ length: h }, () => Array<string>(w).fill(''))
  const api = {
    each(f: (x: number, y: number) => string | undefined) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = f(x, y)
        if (c !== undefined) px[y]![x] = c
      }
      return api
    },
    rect: (x0: number, y0: number, rw: number, rh: number, c: string) => api.each((x, y) => (x >= x0 && x < x0 + rw && y >= y0 && y < y0 + rh ? c : undefined)),
    /** Fills where test() is true, with an ink line around it. */
    shape(test: (x: number, y: number) => boolean, color: Paint) {
      const inside = (x: number, y: number) => test(x + 0.5, y + 0.5)
      return api.each((x, y) => (!inside(x, y) ? undefined
        : inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1) ? (typeof color === 'function' ? color(x, y) : color) : K))
    },
    svg(name = '') {
      const paths: Record<string, string[]> = {}
      px.forEach((row, y) => {
        for (let x = 0; x < w;) {
          const c = row[x]!
          let n = 1
          while (x + n < w && row[x + n] === c) n++
          if (c) (paths[c] ??= []).push(`M${x} ${y}h${n}v1h-${n}z`)
          x += n
        }
      })
      return `<svg class="px ${name}" style="--w:${w};--h:${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${Object.entries(paths).map(([c, d]) => `<path fill="${c}" d="${d.join('')}"/>`).join('')}</svg>`
    },
  }
  return api
}

function rows(text: string, palette: Record<string, string>) {
  const lines = text.trim().split(/\s+/)
  return canvas(lines[0]!.length, lines.length).each((x, y) => palette[lines[y]![x]!])
}

/** A gift box big enough for an animal, and its lid. */
export const box = () => canvas(46, 22)
  .shape((x, y) => x < 46 && y < 22 && (y < 6 || (x > 2 && x < 44)) && x > 0 && y > 0, (x, y) => (x > 19 && x < 26 ? (y > 18 ? '#f0a400' : '#ffd83d') : y > 18 || x > 40 ? '#cc2f42' : '#ff5a5f'))
  .rect(1, 6, 44, 1, K).rect(19, 1, 1, 20, K).rect(26, 1, 1, 20, K).svg('w-box')
export const lid = () => canvas(50, 17)
  .shape((x, y) => y > 0 && y < 9 && ((x > 13 && x < 25) || (x > 25 && x < 37)) && !(y < 2 && (x < 15 || x > 35 || (x > 22 && x < 28))), '#ffd83d')
  .rect(17, 3, 4, 3, K).rect(29, 3, 4, 3, K)
  .shape((x, y) => y > 7 && y < 17, (x, y) => (x > 21 && x < 28 ? '#ffd83d' : y > 14 ? '#cc2f42' : '#ff5a5f')).rect(21, 8, 1, 8, K).rect(28, 8, 1, 8, K).svg('w-lid')

export const spark = () => rows('...K... ..KyK.. .KyyyK. KyyyyyK .KyyyK. ..KyK.. ...K...', { K, y: '#ffd83d' }).svg('w-spark')
export const heart = () => rows('.KK.KK. KrrKrrK KrrrrrK .KrrrK. ..KrK.. ...K...', { K, r: '#ff5a5f' }).svg('w-heart')
/** A puzzled question mark, white with an ink line. */
export const huh = () => rows(`
  .KKKKKK.
  KwwwwwwK
  KwwKKwwK
  KKKKwwwK
  ..KwwwKK
  ..KwwKK.
  ..KKKK..
  ..KwwK..
  ..KKKK..`, { K, w: '#fff' }).svg('w-huh')

/** A small gift in someone's colors, with a bow on top. */
const gift = (m: string, b: string, d: string, y: string, o: string) => rows(`
  ...KK....KK...
  ..KyyK..KyyK..
  ..KyyyKKyyyK..
  ...KKKyyKKK...
  KKKKKKyyKKKKKK
  KmmmmmyymmmmmK
  KmmmmmyymmmmdK
  KKKKKKyyKKKKKK
  .KbbbbyybbbdK.
  .KbbbbyybbbdK.
  .KbbbbyybbbdK.
  .KbbbbyybbbdK.
  .KddddooddddK.
  .KKKKKKKKKKKK.`, { K, m, b, d, y, o }).svg('w-gift')
export const gifts = { blue: () => gift('#7d9bff', '#3f6bff', '#2746c7', '#ffd83d', '#f0a400'), green: () => gift('#6fe0ae', '#14b87f', '#0b8a5e', '#ff7d96', '#d94a6a') }

/** The night sky of the ending. */
export const star = () => rows('..K.. .KyK. KyyyK .KyK. ..K..', { K, y: '#fff6c2' }).svg('w-star')
export const moon = () => canvas(22, 22).shape((x, y) => (x - 11) ** 2 + (y - 11) ** 2 < 100 && (x - 15) ** 2 + (y - 8) ** 2 > 64, (x, y) => (x + y > 26 ? '#ffd83d' : '#fff3a6')).svg('w-moon')
