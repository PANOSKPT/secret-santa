// The pixel art. Edit the grids, then run: node build.mjs
// One character is one pixel. "." is empty, every other letter is a palette key.
// half`...` grids hold the left side only and are mirrored. full`...` grids are drawn as they are.

const rows = (s) => s.raw[0].split('\n').map((r) => r.trim()).filter(Boolean);
export const full = (s) => rows(s);
export const half = (s) => rows(s).map((r) => r + [...r].reverse().join(''));

const base = { K: '#1b1726', w: '#ffffff', r: '#8f1d3a', R: '#ff7d96', T: '#59c8ff', Y: '#ffd83d' };

export const palettes = {
  cat:      { ...base, a: '#ff9f43', b: '#e67a22', c: '#fff3df', d: '#d9631a', p: '#ff8fa3', n: '#e8506e',
              h: '#3f6bff', i: '#2746c7', j: '#ffffff', k: '#c9d4ff', s: '#3f6bff', t: '#2746c7', f: '#fff3df', g: '#e6cfae' },
  reindeer: { ...base, a: '#b5713f', b: '#8f5229', c: '#f3d3a8', d: '#6f3d1e', p: '#ff9a8a', n: '#ff3b4e', m: '#ffe0b0', M: '#d9a566',
              h: '#ffc928', i: '#e09a00', j: '#ffffff', k: '#ffe9a8', s: '#14b87f', t: '#0b8a5e', f: '#5b3220', g: '#43230f' },
  penguin:  { ...base, a: '#3c4a8c', b: '#2b3569', c: '#ffffff', d: '#dfe6ff', p: '#ffb0c4', n: '#ffa51f', o: '#e57f00',
              h: '#ff5fa8', i: '#d63a84', j: '#ffffff', k: '#ffc4de', s: '#ff5fa8', t: '#d63a84', f: '#ffa51f', g: '#e57f00' },
  bear:     { ...base, a: '#ffffff', b: '#cfdcf2', c: '#eef4ff', d: '#b4c6e6', p: '#ffb0c4', n: '#1b1726',
              h: '#f2415a', i: '#bd2340', j: '#ffffff', k: '#dbe5f5', s: '#8b5cf6', t: '#6536d6', f: '#ffffff', g: '#cfdcf2' },
};

/* ---------- heads, 32 x 23 ---------- */
export const heads = {
  cat: half`
    .......KKKKKKKKK
    ....KKKaaaaaaadd
    ...Kaaaaaaaaaadd
    ..Kaaaaaaaaaaadd
    .Kaaaaaaaadaaadd
    .Kaaaaaaaadaaadd
    Kaaaaaaaaadaaadd
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kddaaaaaaaaaaaac
    Kaaaaaaaaaaaaacc
    Kaaaaaaaaaaaaccc
    Kddaaaaaaaaacccc
    Kaaaaaaaaacccccc
    Kaaaaaaaaccccccc
    Kaaaaaaaaccccccc
    .Kaaaaaaaccccccc
    .Kbaaaaaaacccccc
    ..Kbbaaaaaaccccc
    ...KKbbbbbbbbbbb
    .....KKKKKKKKKKK`,
  reindeer: half`
    .........KKKKKKK
    ......KKKaaaaaaa
    ....KKaaaaaaaaaa
    ...Kaaaaaaaaaaaa
    ...Kaaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    ..Kaaaaaaaaaaccc
    ..Kaaaaaaaaccccc
    ..Kaaaaaaacccccc
    ..Kaaaaaaccccccc
    ..Kaaaaaaccccccc
    ..Kaaaaaaccccccc
    ...Kaaaaaccccccc
    ...Kbaaaaccccccc
    ....Kbbaaacccccc
    .....KKKbbcccccc
    ........KKKKKKKK`,
  penguin: half`
    ........KKKKKKKK
    .....KKKaaaaaaaa
    ...KKaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    .Kaaaaaaaaaaaaaa
    .Kaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaccccccaaaaa
    Kaaacccccccccaaa
    Kaacccccccccccaa
    Kaacccccccccccca
    Kaaccccccccccccc
    Kaaccccccccccccc
    Kaaccccccccccccc
    Kaaccccccccccccc
    Kaaccccccccccccc
    Kaaccccccccccccc
    Kaaacccccccccccc
    .Kaacccccccccccc
    .Kbaaccccccccccc
    ..Kbbaaccccccccc
    ...KKbbbbddddddd
    .....KKKKKKKKKKK`,
  bear: half`
    ........KKKKKKKK
    .....KKKaaaaaaaa
    ...KKaaaaaaaaaaa
    ..Kaaaaaaaaaaaaa
    .Kaaaaaaaaaaaaaa
    .Kaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaaaaa
    Kaaaaaaaaaaaabbb
    Kaaaaaaaaaabbccc
    Kaaaaaaaaabccccc
    Kaaaaaaaabcccccc
    Kaaaaaaaabcccccc
    Kaaaaaaaabcccccc
    .Kaaaaaaabcccccc
    .Kbaaaaaaabccccc
    ..Kbbaaaaaabbbbb
    ...KKbbbbbbbbbbb
    .....KKKKKKKKKKK`,
};

/* ---------- ears and antlers, drawn over the head so they join it ---------- */
export const ears = {
  cat: { up: { at: [1, -6], left: full`
      ..KK......
      .KaaK.....
      .KaaaK....
      .KapaaK...
      .KappaaK..
      KaapppaaK.
      KaappppaaK
      Kaapppaaaa
      KaaapaaaaK
      Kaaaaaaaa.` },
    down: { at: [-3, 0], left: full`
      ....KKKKK...
      .KKKaaaaaK..
      KaapppaaaaaK
      .KaapppaaaaK
      ..KKaaaaaaa.
      ....Kaaaaaa.` } },
  bear: { up: { at: [0, -3], left: full`
      ..KKKKK..
      .KaaaaaK.
      KaapppaaK
      KappppaaK
      KappppaaK
      KaapppaaK
      .Kaaaaaaa
      .Kaaaaaa.` },
    down: { at: [-1, 0], left: full`
      ..KKKKK..
      .KaaaaaK.
      KaapppaaK
      KappppaaK
      KaapppaaK
      .Kaaaaaa.
      ..Kaaaaa.` } },
  reindeer: { up: { at: [-4, 5], left: full`
      .KKK.....
      KaaaKKK..
      KapppaaK.
      .KapppaaK
      ..KKaaaaa
      ....KKaa.` },
    down: { at: [-3, 8], left: full`
      ....KKKK.
      ..KKaaaa.
      .KaapaaaK
      .KappaaK.
      KapppaK..
      KappaK...
      KaaaK....
      .KKK.....` } },
};
export const antler = { at: [1, -12], left: full`
      .KK.......
      KmmK..KK..
      KmmK.KmmK.
      KmMK.KmmK.
      KmmKKmmK..
      .KmmmmMK..
      KKKmmMK...
      KmmKmmK...
      KmmmmmK...
      .KKMmmmK..
      ...KMmmK..
      ....KMmmK.
      ....KMmmK.
      .....KKKK.` };

/* ---------- hats, positioned from the top left of the head ---------- */
export const hats = {
  cat: { at: [6, -9], art: full`
      .......KKKKKK.......
      ......KjjjjjjK......
      ......KjjjjkkK......
      ......KjjkkkkK......
      .....KKKKKKKKKK.....
      ...KKhhhhhhhhhhKK...
      ..KhhhhhhhhhhhhhiK..
      .KhhhhhhhhhhhhhhiiK.
      .KjjjjjjjjjjjjjjkkK.
      .KhhhhhhhhhhhhhhiiK.
      .KKKKKKKKKKKKKKKKKK.
      KhhihhihhihhihhihhiK
      KhhihhihhihhihhihhiK
      .KKKKKKKKKKKKKKKKKK.` },
  reindeer: { at: [8, -7], art: full`
      .....KKKKKK.....
      ....KjjjjkkK....
      ....KjjkkkkK....
      ...KKKKKKKKKK...
      ..KhhhhhhhhhiK..
      .KhhhhhhhhhhiiK.
      .KhhhhhhhhhhiiK.
      .KKKKKKKKKKKKKK.
      KjjkjjkjjkjjkjjK
      KjjkjjkjjkjjkjjK
      .KKKKKKKKKKKKKK.` },
  penguin: { at: [1, -10], art: full`
      ...........KKKKKKKK...........
      ..........KjjjjjjjjK..........
      .........KjjjjjjjjjkK.........
      .........KjjjjjjjjkkK.........
      ..........KjjkkkkkkK..........
      ........KKKKKKKKKKKKKK........
      ......KKhhhhhhhhhhhhhhKK......
      ....KKhhhhhhhhhhhhhhhhiiKK....
      ...KhhhhhhhhhhhhhhhhhhhhiiK...
      ..KjjhhhjjhhhjjhhhjjhhhjjiiK..
      .KjhhjjjhhjjjhhjjjhhjjjhhjkiK.
      .KhhhhjhhhhjhhhhjhhhhjhhhhiiK.
      KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK
      KhhihhihhihhihhihhihhihhihhihK
      KhhihhihhihhihhihhihhihhihhihK
      KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK` },
  bear: { at: [6, -8], art: full`
      .......KKKKKKK..........
      .....KKhhhhhhhKK........
      ....KhhhhhhhhhhhKK......
      ...KhhhhhhhhhhhhhhK.....
      ...KhhhhhhhhhhiihhhK....
      ..KhhhhhhhhhhiKKKihK....
      ..KhhhhhhhhhhhiK.KKKKK..
      ..KhhhhhhhhhhhhiKjjjjjK.
      .KKKKKKKKKKKKKKKKjjjjkK.
      KjjjjjjjjjjjjjjjKjjjkkK.
      KjjjjjjjjjjjjkkkKKjkkK..
      KjjjjjjjjjjkkkkkK.KKK...
      .KKKKKKKKKKKKKKK........` },
};

/* ---------- bodies, 22 x 13 ---------- */
const furBody = half`
    ..Kaaaaaccc
    ..Kaaaacccc
    .Kaaaaccccc
    .Kaaaaccccc
    .Kaaaaccccc
    .Kaaaaccccc
    .Kaaaaccccc
    .Kbaaaccccc
    .Kbbaaacccc
    .KKbbbaaaaa
    ..KKKbbbbbb
    ....KKKKKKK`;
export const bodies = {
  cat: furBody, reindeer: furBody, bear: furBody,
  penguin: half`
    ..Kaaaccccc
    ..Kaacccccc
    .Kaaccccccc
    .Kaaccccccc
    Kaacccccccc
    Kaacccccccc
    Kaacccccccc
    Kaacccccccc
    KKaaccccccc
    .KKaaaccccc
    ..KKKaadddd
    ....KKKKKKK`,
};

const paw = full`
    .KKKKK.
    KffffgK
    KfffggK
    .KKKKK.`;
export const feet = {
  cat: paw, reindeer: paw, bear: paw,
  penguin: full`
    ..KKKKK
    .KffffK
    KfffggK
    KKKKKKK`,
};

const armDown = full`
    ..KKK.
    .KaaaK
    KaaaaK
    KaaaK.
    KffgK.
    KfgK..
    .KK...`;
const armUp = full`
    .KKK....
    KfffK...
    KffgK...
    KaaaKK..
    .KaaaaK.
    ..KaaaaK
    ...KKaaK
    .....KK.`;
const armOut = full`
    .KKK.....
    KffaKKKK.
    KffaaaaaK
    .KKbaaaaK
    ...KKKKK.`;
export const arms = {
  cat: { down: armDown, up: armUp, out: armOut },
  reindeer: { down: armDown, up: armUp, out: armOut },
  bear: { down: armDown, up: armUp, out: armOut },
  penguin: { down: full`
    ..KKK.
    .KaaaK
    KaaaaK
    KaaaaK
    KaaabK
    KaabK.
    .KKK..`, up: full`
    .KK.....
    KaaK....
    KaaaK...
    KaaaaK..
    .KaaaaK.
    ..KaaaaK
    ...KKaaK
    .....KK.`, out: full`
    .KKKKK...
    KaaaaaKK.
    KaaaaaaaK
    .KKbaaaaK
    ...KKKKK.` },
};

export const tail = [full`
    ...KKK.
    ..KaaaK
    ..KaaaK
    ...KaaK
    ...KaaK
    ..KaaaK
    KKaaaK.
    daaaK..
    aaaK...
    KKK....`, full`
    ....KKK
    ...KaaaK
    ...KaaaK
    ...KaaK.
    ..KaaaK.
    ..KaaK..
    KKaaaK..
    daaaK...
    aaaK....
    KKK.....`];

/* ---------- scarf ---------- */
export const scarf = full`
    .KKKKKKKKKKKKKKKKKKKKKKKK.
    KssssssssssssssssssssssstK
    KsssssssssssssssssssssssttK
    KtssssssssssssssssssssstttK
    .KKtttttttttttttttttttttKK.
    ...KKKKKKKKKKKKKKKKKKKKKK..`;
export const scarfEnd = [full`
    KKKKKK
    KssstK
    KssstK
    KjjjkK
    KssstK
    KssstK
    KjKjkK
    .K.KK.`, full`
    KKKKKK.
    KssstK.
    KssstK.
    .KjjjkK
    .KssstK
    .KssstK
    .KjKjkK
    ..K.KK.`];

/* ---------- faces ---------- */
export const eyes = {
  open: full`
    .KKK.
    KwwKK
    KwwKK
    KKKKK
    KKKwK
    .KKK.`,
  left: full`
    .KKK.
    wwKKK
    wwKKK
    KKKKK
    KKwKK
    .KKK.`,
  right: full`
    .KKK.
    KKwwK
    KKwwK
    KKKKK
    KKKwK
    .KKK.`,
  half: full`
    .....
    .....
    KKKKK
    KKKKK
    KKKwK
    .KKK.`,
  shut: full`
    .....
    .....
    .....
    K...K
    KK.KK
    .KKK.`,
  happy: full`
    .....
    .KKK.
    KK.KK
    K...K
    .....
    .....`,
  sadLeft: full`
    ...KK
    .KK..
    .....
    .KKK.
    KwwKK
    KwwKK
    KKKKK
    KwKwK
    .KKK.`,
  sadRight: full`
    KK...
    ..KK.
    .....
    .KKK.
    KwwKK
    KwwKK
    KKKKK
    KwKwK
    .KKK.`,
};
export const blush = full`
    .pp.
    pppp`;

const furMouths = (nose) => ({
  calm: [...nose, '.K..KK..K.', '..KK..KK..'],
  open: [...nose, '.KKKKKKKK.', '.KrrrrrrK.', '..KrRRrK..', '...KKKK...'],
  small: [...nose, '....KK....', '....KK....'],
  sad: [...nose, '...KKKK...', '..K....K..'],
});
export const mouths = {
  cat: { at: [11, 14], ...furMouths(['...nnnn...', '....nn....']) },
  bear: { at: [11, 13], ...furMouths(['..KKKKKK..', '..KwKKKK..', '...KKKK...']) },
  reindeer: { at: [11, 13], ...furMouths(['..KKKKKK..', '.KnwwnnnK.', '.KnnnnnnK.', '.KnnnnnnK.', '..KKKKKK..']) },
  penguin: { at: [11, 13],
    calm: full`
      ..KKKKKK..
      .KnnnnnnK.
      ..KooooK..
      ...KKKK...`,
    small: full`
      ..........
      ..KKKKKK..
      ..KnnooK..
      ...KKKK...`,
    open: full`
      ..KKKKKK..
      .KnnnnnnK.
      .KrrrrrrK.
      .KrRRRRrK.
      ..KooooK..
      ...KKKK...`,
    sad: full`
      ...KKKK...
      ..KnnnnK..
      .KooooooK.
      ..KKKKKK..` },
};

/* ---------- small extras ---------- */
export const tear = full`
    .K.
    KTK
    KTTK
    KTTK
    .KK.`;
export const zed = [full`
    KKKKKK
    KwwwwK
    KKKwKK
    KKwKKK
    KwwwwK
    KKKKKK`, full`
    KKKKKKKK
    KwwwwwwK
    KKKKwwwK
    .KKwwwKK
    KKwwwKK.
    KwwwKKKK
    KwwwwwwK
    KKKKKKKK`];
export const spark = full`
    ..K..
    .KYK.
    KYYYK
    .KYK.
    ..K..`;

/* ---------- props, one sheet of 24 x 24 cells ---------- */
export const propPalette = { K: '#1b1726', w: '#ffffff', g: '#d7def0', y: '#ffd83d', o: '#f0a400', r: '#ff5a5f', R: '#cc2f42',
  v: '#19b97f', V: '#0c8a5d', u: '#8a5230', b: '#4f7bff', B: '#2f52cc', p: '#ff8fd0' };
export const props = {
  gift: full`
    ......KKK......KKK......
    .....KyyyK....KyyyK.....
    ....KyyoyyK..KyyoyyK....
    ....KyoKKyyKKyyKKoyK....
    ....KyyKKKyyyyKKKyyK....
    .....KyyyyyooyyyyyK.....
    ..KKKKKKKKKyyKKKKKKKKK..
    .KrrrrrrrrKyyKrrrrrrrrK.
    .KrrrrrrrrKyyKrrrrrrrRK.
    .KrrrrrrrrKyyKrrrrrrrRK.
    .KRRRRRRRRKooKRRRRRRRRK.
    .KKKKKKKKKKKKKKKKKKKKKK.
    ..KrrrrrrrKyyKrrrrrrrK..
    ..KrrrrrrrKyyKrrrrrrRK..
    ..KrrrrrrrKyyKrrrrrrRK..
    ..KrrrrrrrKyyKrrrrrrRK..
    ..KrrrrrrrKyyKrrrrrrRK..
    ..KrrrrrrrKyyKrrrrrrRK..
    ..KrrrrrrrKyyKrrrrrrRK..
    ..KrrrrrrrKyyKrrrrrrRK..
    ..KRRRRRRRKooKRRRRRRRK..
    ..KKKKKKKKKKKKKKKKKKKK..`,
  tree: half`
    ...........K
    ..........Ky
    .........Kyy
    ........KKyo
    ..........KK
    .........Kvv
    ........Kvvv
    .......Kvvvv
    ......Kvvvrv
    .....KVVvvvv
    .....KKKvvvv
    .......Kvvvv
    ......Kvvvvy
    .....Kvvvvvv
    ....Kvvvvvvv
    ...KVVVvvvvv
    ...KKKKvvvvv
    .....Kvvrvvv
    ....Kvvvvvvv
    ...Kvvvvvvyv
    ..KVVVVVVVVV
    ..KKKKKKKKKK
    .........Kuu
    .........KKK`,
  snowman: half`
    ........KKKK
    .......Kbbbb
    .......Kbbbb
    .......Krrrr
    .....KKKKKKK
    .......Kwwww
    ......Kwwwww
    ......KwwKww
    ......Kwwwwo
    ......Kwwwwo
    .......Kwwww
    .......KKyyy
    ......KKyyyy
    .....KwwKKKK
    ....Kwwwwwww
    ...Kwwwwwwww
    ...KwwwwwwwK
    ...Kwwwwwwww
    ...Kwwwwwwww
    ...KwwwwwwwK
    ...Kgwwwwwww
    ....Kggwwwww
    .....KKggggg
    .......KKKKK`,
};

/* ---------- snow: a ground edge that repeats sideways, and flakes as [x, y, size] in a 64 x 64 tile ---------- */
export const ground = full`
    .........KKKKKKKKKKK............................
    .....KKKKwwwwwwwwwwwKKKK.............KKKKKKK....
    ..KKKwwwwwwwwwwwwwwwwwwwKKKK....KKKKKwwwwwwwKKK.
    KKwwwwwwwwwwwwwwwwwwwwwwwwwwKKKKwwwwwwwwwwwwwwwK
    wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww`;
export const flakes = [[6, 5, 2], [27, 14, 1], [47, 3, 1], [56, 22, 2], [14, 31, 1], [37, 36, 2], [3, 50, 1], [24, 55, 1], [50, 48, 1]];
