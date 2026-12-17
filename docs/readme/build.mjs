// Draws the README's banner and step pictures from the site's own sprites. No dependencies. Run: node docs/readme/build.mjs
// Everything is plain shapes, because GitHub blocks fonts and pictures inside an SVG.
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const INK = '#1b1726';
// "Secret" and "Santa" from design/fonts/bricolage-display.woff2, as outlines. 1000 units are one em.
const title = {
  secret: 'M308 14Q240 14 188-1 135-16 100-44 64-73 46-114 28-155 28-206L175-243Q177-199 196-170 214-142 246-128 278-115 317-115 350-115 375-123 399-132 413-146 427-160 427-179 427-202 409-217 390-232 358-243 326-254 285-265 240-277 196-291 152-306 116-328 80-350 58-385 36-420 36-473 36-536 68-581 100-626 159-650 217-674 295-674 375-674 436-648 497-622 530-573 563-524 559-454L412-425Q413-455 406-477 398-500 383-515 367-531 345-539 322-548 291-548 258-548 236-539 214-531 203-517 191-503 191-485 191-463 209-448 226-434 258-423 289-413 330-402 373-391 418-377 462-363 500-339 538-316 561-279 584-242 584-185 584-121 550-76 516-32 454-9 392 14 308 14ZM876 14Q803 14 752-6 701-27 669-63 636-100 621-148 606-197 606-253 606-312 622-364 637-417 669-456 701-496 750-519 799-542 865-542 932-542 981-519 1029-497 1059-455 1089-414 1099-358 1109-302 1100-236L708-230 708-317 986-322 954-274Q960-321 951-352 942-384 921-400 899-416 866-416 830-416 807-397 783-378 772-343 761-308 761-260 761-179 791-142 820-105 876-105 901-105 918-111 934-117 945-128 955-140 960-156 964-172 965-191L1111-176Q1110-142 1099-108 1087-75 1060-47 1033-20 988-3 942 14 876 14ZM1406 14Q1335 14 1284-7 1233-28 1200-65 1167-102 1151-151 1135-201 1135-258 1135-316 1151-367 1167-418 1200-457 1232-497 1283-519 1333-542 1403-542 1482-542 1533-513 1583-485 1606-438 1629-392 1626-336L1484-314Q1484-349 1474-372 1463-395 1444-406 1424-417 1398-417 1374-417 1355-407 1336-398 1324-379 1311-360 1305-332 1298-304 1298-265 1298-215 1310-179 1322-143 1347-124 1371-105 1408-105 1445-105 1465-122 1485-140 1492-166 1499-193 1497-219L1643-205Q1646-163 1635-123 1623-84 1594-53 1565-22 1519-4 1472 14 1406 14ZM1677 0L1677-275 1677-528 1814-528 1815-327 1827-327Q1833-407 1851-453 1869-500 1899-520 1928-540 1967-540 1982-540 1999-536 2016-533 2033-524L2025-347Q2005-358 1985-363 1965-369 1947-369 1913-369 1889-351 1865-334 1852-300 1839-267 1838-218L1838 0ZM2307 14Q2234 14 2183-6 2132-27 2100-63 2067-100 2052-148 2037-197 2037-253 2037-312 2053-364 2068-417 2100-456 2132-496 2181-519 2230-542 2296-542 2363-542 2412-519 2460-497 2490-455 2520-414 2530-358 2540-302 2531-236L2139-230 2139-317 2417-322 2385-274Q2391-321 2382-352 2373-384 2352-400 2330-416 2297-416 2261-416 2238-397 2214-378 2203-343 2192-308 2192-260 2192-179 2222-142 2251-105 2307-105 2332-105 2349-111 2365-117 2376-128 2386-140 2391-156 2395-172 2396-191L2542-176Q2541-142 2530-108 2518-75 2491-47 2464-20 2419-3 2373 14 2307 14ZM2792 12Q2699 12 2654-36 2609-84 2609-186L2609-402 2546-402 2547-511 2565-511Q2618-517 2641-543 2664-569 2670-625L2674-648 2767-648 2767-528 2890-528 2890-398 2767-398 2767-199Q2767-162 2785-146 2803-130 2833-130 2848-130 2864-134 2879-138 2892-145L2892-2Q2860 7 2836 10 2811 12 2792 12Z',
  santa: 'M308 14Q240 14 188-1 135-16 100-44 64-73 46-114 28-155 28-206L175-243Q177-199 196-170 214-142 246-128 278-115 317-115 350-115 375-123 399-132 413-146 427-160 427-179 427-202 409-217 390-232 358-243 326-254 285-265 240-277 196-291 152-306 116-328 80-350 58-385 36-420 36-473 36-536 68-581 100-626 159-650 217-674 295-674 375-674 436-648 497-622 530-573 563-524 559-454L412-425Q413-455 406-477 398-500 383-515 367-531 345-539 322-548 291-548 258-548 236-539 214-531 203-517 191-503 191-485 191-463 209-448 226-434 258-423 289-413 330-402 373-391 418-377 462-363 500-339 538-316 561-279 584-242 584-185 584-121 550-76 516-32 454-9 392 14 308 14ZM759 14Q718 14 683-1 647-16 625-48 603-80 603-132 603-180 622-210 641-240 673-258 705-276 746-286 787-297 830-304 876-313 900-318 924-324 934-332 943-341 943-356 943-384 923-400 902-416 866-416 842-416 820-407 798-399 784-379 769-359 767-324L624-343Q626-400 648-438 670-477 706-499 741-522 784-532 827-542 871-542 951-542 1002-513 1052-485 1077-430 1101-375 1101-295L1101-205Q1101-171 1102-136 1102-102 1103-68 1104-34 1105 0L964 0Q963-32 962-67 961-103 960-142L950-142Q943-99 918-63 892-28 852-7 811 14 759 14ZM828-103Q845-103 865-109 884-116 901-130 918-144 930-167 942-191 944-225L944-265 969-265Q958-253 938-245 918-237 895-233 872-229 849-224 826-220 807-212 787-205 775-192 763-180 763-158 763-132 782-117 801-103 828-103ZM1158 0L1158-304 1158-528 1292-528 1293-330 1305-330Q1313-402 1334-449 1355-496 1392-519 1429-542 1484-542 1572-542 1617-482 1662-423 1662-302L1662 0 1500 0 1500-282Q1500-344 1482-374 1463-404 1424-404 1392-404 1369-382 1345-361 1332-316 1319-272 1319-202L1319 0ZM1927 12Q1834 12 1789-36 1744-84 1744-186L1744-402 1681-402 1682-511 1700-511Q1753-517 1776-543 1799-569 1805-625L1809-648 1902-648 1902-528 2025-528 2025-398 1902-398 1902-199Q1902-162 1920-146 1938-130 1968-130 1983-130 1999-134 2014-138 2027-145L2027-2Q1995 7 1971 10 1946 12 1927 12ZM2204 14Q2163 14 2128-1 2092-16 2070-48 2048-80 2048-132 2048-180 2067-210 2086-240 2118-258 2150-276 2191-286 2232-297 2275-304 2321-313 2345-318 2369-324 2379-332 2388-341 2388-356 2388-384 2368-400 2347-416 2311-416 2287-416 2265-407 2243-399 2229-379 2214-359 2212-324L2069-343Q2071-400 2093-438 2115-477 2151-499 2186-522 2229-532 2272-542 2316-542 2396-542 2447-513 2497-485 2522-430 2546-375 2546-295L2546-205Q2546-171 2547-136 2547-102 2548-68 2549-34 2550 0L2409 0Q2408-32 2407-67 2406-103 2405-142L2395-142Q2388-99 2363-63 2337-28 2297-7 2256 14 2204 14ZM2273-103Q2290-103 2310-109 2329-116 2346-130 2363-144 2375-167 2387-191 2389-225L2389-265 2414-265Q2403-253 2383-245 2363-237 2340-233 2317-229 2294-224 2271-220 2252-212 2232-205 2220-192 2208-180 2208-158 2208-132 2227-117 2246-103 2273-103Z',
};

/* ---------- sprites to shapes ---------- */
function readPng(name) {
  const file = readFileSync(new URL(`../../design/sprites/${name}.png`, import.meta.url));
  const chunks = {};
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    chunks[file.toString('latin1', at + 4, at + 8)] = file.subarray(at + 8, at + 8 + file.readUInt32BE(at));
  }
  const width = chunks.IHDR.readUInt32BE(0), bits = chunks.IHDR[8];
  const data = inflateSync(chunks.IDAT), stride = 1 + Math.ceil(width * bits / 8);
  const colour = (i) => `#${chunks.PLTE.toString('hex', i * 3, i * 3 + 3)}`;
  return (x, y) => {
    const byte = data[y * stride + 1 + (bits === 8 ? x : x >> 1)];
    const i = bits === 8 ? byte : x % 2 ? byte & 15 : byte >> 4;
    return i ? colour(i) : null; // colour 0 is transparent
  };
}

/** One path per colour, made of the largest rectangles that fit. */
function shapes(pixel, width, height) {
  const left = new Map();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const colour = pixel(x, y);
    if (colour) left.set(colour, (left.get(colour) ?? new Set()).add(y * width + x));
  }
  return [...left].map(([colour, cells]) => {
    let path = '', penX = 0, penY = 0;
    for (const cell of cells) {
      const x = cell % width, y = (cell - x) / width;
      let w = 1, h = 1;
      while (x + w < width && cells.has(cell + w)) w++;
      const rowBelow = () => Array.from({ length: w }, (_, i) => cell + h * width + i);
      while (rowBelow().every((c) => cells.has(c))) h++;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cells.delete(cell + j * width + i);
      path += `m${x - penX} ${y - penY}h${w}v${h}h-${w}`.replace(' -', '-');
      [penX, penY] = [x, y + h];
    }
    return `<path fill="${colour}" d="${path}"/>`;
  }).join('');
}

// `apart` is the distance between frames in a strip. The gap stops a frame showing at the edge of the next one when scaled.
const FRAME = { w: 48, h: 56, feet: 54, apart: 52 };
// The moods of design/sprites/sprites.css. `frames` are the sheet's columns, in the order the strip holds them.
const moods = {
  idle: { row: 0, frames: [0, 2, 3, 4, 5, 6, 7], play: '6s step-end', steps: [[0, 0], [12, 2], [22, 5], [32, 0], [40, 3], [46, 4], [49, 3], [55, 0], [66, 6], [76, 7], [86, 0], [92, 2]] },
  excited: { row: 1, frames: [0, 1, 2, 3, 4, 5, 6, 7], play: '.85s steps(8)' },
  sleepy: { row: 2, frames: [0, 1, 2, 3, 4, 5], play: '3.6s steps(6)' },
};
function moodStyle(mood) {
  const { frames, play, steps } = moods[mood];
  const keys = steps
    ? steps.map(([at, frame]) => `${at}%{transform:translateX(${-FRAME.apart * frames.indexOf(frame)}px)}`).join('')
    : `to{transform:translateX(${-FRAME.apart * frames.length}px)}`;
  return `.${mood}{animation:${mood} ${play} infinite}@keyframes ${mood}{${keys}}`;
}
function animal(kind, mood, { x, feet, scale, delay = 0 }) {
  const { row, frames } = moods[mood], pixel = readPng(kind);
  const strip = shapes((i, y) => {
    const x = i % FRAME.apart;
    return x < FRAME.w ? pixel(frames[Math.floor(i / FRAME.apart)] * FRAME.w + x, row * FRAME.h + y) : null;
  }, frames.length * FRAME.apart, FRAME.h);
  return `<svg x="${x}" y="${feet - FRAME.feet * scale}" width="${FRAME.w * scale}" height="${FRAME.h * scale}" viewBox="0 0 ${FRAME.w} ${FRAME.h}">`
    + `<g class="${mood}"${delay ? ` style="animation-delay:-${delay}s"` : ''}>${strip}</g></svg>`;
}
const gift = ({ x, bottom, scale }) => {
  const pixel = readPng('props');
  return `<g transform="translate(${x} ${bottom - 24 * scale})scale(${scale})">${shapes(pixel, 24, 24)}</g>`;
};

/* ---------- scenes ---------- */
/** A rounded card with a flat sky, falling flakes and a snow line, like the site's screens. */
function scene({ name, width, height, sky, snow, radius, dim, art, front, animals, below = 0 }) {
  const used = Object.keys(moods).filter((mood) => animals.some((a) => a[1] === mood));
  const pixelSize = 4, tile = 64 * pixelSize, hill = 48 * pixelSize, edge = radius > 40 ? 6 : 5;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + below}" width="${width}" height="${height + below}">`
    + `<style>${used.map(moodStyle).join('')}.fall{animation:fall 14s steps(64) infinite}@keyframes fall{to{transform:translateY(${tile}px)}}`
    + `@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style>`
    + `<defs><clipPath id="card"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath>`
    + `<pattern id="flakes" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse"><g transform="scale(${pixelSize})">${shapes(readPng('flakes'), 64, 64)}</g></pattern>`
    + `<pattern id="hill" y="${snow}" width="${hill}" height="${6 * pixelSize}" patternUnits="userSpaceOnUse"><g transform="scale(${pixelSize})">${shapes(readPng('ground'), 48, 5)}</g></pattern></defs>`
    + `<g clip-path="url(#card)"><g shape-rendering="crispEdges"><path fill="${sky}" d="M0 0h${width}v${height}H0z"/>`
    + `<path class="fall" fill="url(#flakes)"${dim ? ' opacity=".35"' : ''} d="M0-${tile}h${width}v${snow + tile + 20}H0z"/>`
    + `<path fill="url(#hill)" d="M0 ${snow}h${width}v20H0z"/><path fill="#fff" d="M0 ${snow + 19}h${width}v${height}H0z"/></g>`
    + (art ?? '')
    + `<g shape-rendering="crispEdges">${animals.map((a) => animal(...a)).join('')}${front ?? ''}</g></g>`
    + `<rect x="${edge / 2}" y="${edge / 2}" width="${width - edge}" height="${height - edge}" rx="${radius - edge / 2}" fill="none" stroke="${INK}" stroke-width="${edge}"/></svg>\n`;
  writeFileSync(new URL(name, import.meta.url), svg);
  console.log(`${String(Buffer.byteLength(svg)).padStart(6)} B  ${name}`);
}

const words = (size, x, y, colour) => Object.values(title)
  .map((d, line) => `<path fill="${colour}" transform="translate(${x} ${y + line * size * 0.94})scale(${size / 1000})" d="${d}"/>`).join('');
// Back to front: every other one stands further up the snow, by `front` pixels.
const crowd = (mood, x, feet, gap, scale, front = 24) => [['reindeer', 0], ['penguin', 2], ['owl', 4], ['bear', 6], ['cat', 1], ['fox', 3], ['bunny', 5]]
  .map(([kind, place], i) => [kind, mood, { x: x + place * gap, feet: feet + (place % 2 ? front : 0), scale, delay: (i % 4) * 1.3 }]);

// Day for GitHub's light theme, and the site's sleeping night screen for its dark theme. Each has a tall one for phones.
for (const [time, sky, ink, mood] of [['day', '#7cc8ff', INK, 'idle'], ['night', '#2e2a72', '#fff', 'sleepy']]) {
  const look = { sky, dim: time === 'night', radius: 48 };
  scene({ ...look, name: `banner-${time}.svg`, width: 1280, height: 440, snow: 328, art: words(156, 62, 152, ink), animals: crowd(mood, 516, 384, 102, 3) });
  scene({ ...look, name: `banner-${time}-phone.svg`, width: 640, height: 640, snow: 526, art: words(172, 44, 160, ink), animals: crowd(mood, 18, 548, 76, 3, 72) });
}

// The clear space below keeps the pictures apart when GitHub stacks them.
const step = { width: 240, height: 240, below: 32, snow: 172, radius: 40 }, spot = { x: 24, feet: 216, scale: 4 };
scene({ ...step, name: 'step-1-join.svg', sky: '#7cc8ff', animals: [['penguin', 'idle', spot]] });
scene({ ...step, name: 'step-2-pick.svg', sky: '#ff9f4a', animals: [['cat', 'excited', spot]] });
scene({ ...step, name: 'step-3-wait.svg', sky: '#2e2a72', dim: true, animals: [['reindeer', 'sleepy', spot]] });
scene({ ...step, name: 'step-4-open.svg', sky: '#ffd23f', animals: [['bear', 'excited', { ...spot, x: 4 }]], front: gift({ x: 142, bottom: 226, scale: 3 }) });
