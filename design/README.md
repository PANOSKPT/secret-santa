# Design: snow stage

The look the owner chose. Open `a/index.html` in a browser. The dashed bar at the top is for the prototype only and jumps to any screen.
The group password is `snowball`. Everything is fake data. The email is `a/email.html`.

- Every screen is a small snowy scene: one flat sky colour, a full-body animal, and white snow that holds everything you tap.
- Headings are left-aligned. The main button is a black pill.
- The reveal slides the whole scene up like a curtain.

## Colour

Ink `#1b1726` on every bright colour is 5.1:1 or better. White on night is 12.4:1. Errors are always coral with a sad animal.

Sky `#7cc8ff`, coral `#ff8d7d`, lilac `#c3a6ff`, lime `#c5ec4b`, pink `#ff9bd2`, mint `#6fe0ae`, night `#2e2a72`, orange `#ff9f4a`, yellow `#ffd23f`

## Font

Bricolage Grotesque, cut to Latin letters. Other alphabets, such as Greek, use the phone's own font. The licence is in `fonts/OFL.txt`.

## Sprites

Edit the text grids in `sprites/art.mjs`, then run `node design/sprites/build.mjs`. It has no dependencies.
Frames are 48 x 56. Rows are idle 8, excited 8, sleepy 6, sad 6. `sprites.css` plays them, and reduced motion holds the first frame.
Each animal is 3.1 to 3.5 KB, and each GIF is 14 to 23 KB.

## Before real use

- Emails need full https addresses for the GIF, fonts and button. They show the reader's own animal, never their match's.
- Swap the drawn Google button for Google's official one.
- The prototype keeps the match in the page behind the curtain. The real page must fetch it only when the curtain opens.
