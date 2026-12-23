# Design: snow stage

The look the owner chose. The real site in `../web` uses the sprites, the fonts, `base.css` and `a/style.css` from here, so a change to them changes both. Its screens are in `web/`, not in `a/views.js`.

Open `a/index.html` in a browser. The dashed bar at the top is for the prototype only and jumps to any screen.
The group password is `snowball`. Everything is fake data. The emails are in `../server/emails.ts`.

- Every screen is a small snowy scene: one flat sky colour, a full-body animal, and white snow that holds everything you tap.
- Headings are left-aligned. The main button is a black pill.
- The reveal slides the whole scene up like a curtain.

## Colour

Ink `#1b1726` on every bright colour is 5.1:1 or better. White on night is 12.4:1. Errors are always coral with a sad animal.

Sky `#7cc8ff`, coral `#ff8d7d`, lilac `#c3a6ff`, lime `#c5ec4b`, pink `#ff9bd2`, mint `#6fe0ae`, night `#2e2a72`, orange `#ff9f4a`, yellow `#ffd23f`

## Font

Bricolage Grotesque for Latin letters and Moderustic for Greek, both cut to what the site needs. Moderustic has the same heavy, narrow shapes with notched joins.
One 8 KB file holds all its weights, and browsers download it only when a page shows Greek. The licences are in `fonts/OFL-Bricolage.txt` and `fonts/OFL-Moderustic.txt`.
To cut a new version of a font the same way (fonttools): `pyftsubset in.woff2 --unicodes='*' --layout-features=kern,mark,mkmk,ccmp,locl,tnum --name-IDs='*' --flavor=woff2 --output-file=out.woff2`. Fractions, old-style digits and other extras the site never uses are left out.

## Languages

Never use CSS capitals, because Greek loses its accents. Greek runs longer, so check new screens in both languages.

## Sizes

- Phones held upright: the scene is one column, at most 560 px wide. Tablets get the same with bigger animals.
- Wide windows: words and buttons on the left, one big animal standing in the snow on the right.
- Admin pages: lists turn into columns from 700 px.
- Animals only use whole-number scales. Hover styles are only for devices that can hover.

## Sprites

Edit the text grids in `sprites/art.mjs`, then run `node design/sprites/build.mjs`. It has no dependencies.
Frames are 48 x 56. Rows are idle 8, excited 8, sleepy 6, sad 6. `sprites.css` plays them, and reduced motion holds the first frame.
The cast is a cat, reindeer, penguin, bear, fox, owl and bunny. Each wears its own hat and scarf colors. The bunny's ears go over its hat.
Each animal is 3.1 to 3.5 KB, and each GIF is 14 to 23 KB.

## Before real use

- Emails need full https addresses for the GIF, fonts and button. They show the reader's own animal, never their match's.

## Sharing an update

`share.html` is the layout of the pictures for one entry of `web/news.ts`, and `share.ts` saves them in both languages:

- the link preview, 1200 x 630, in `web/public/updates/<id>-<language>.png`, which the share link names as its picture
- an Instagram story, 1080 x 1920, with the title, the text, the animals cheering and the site's address. The top and bottom 250 px stay clear for Instagram's own bars

Run `BROWSER=/path/to/chrome node design/share.ts <id> <folder for the stories>`. Without an id it draws the newest entry.
