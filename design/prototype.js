// Fake data, what the buttons do, moving between screens, the swipe.
// The look is in a/. Prototype.start({ views, dialog }).
const Prototype = (() => {
  const PASSWORD = 'snowball';
  const MAX_TRIES = 5;
  const WAIT_MS = 15 * 60 * 1000;

  const fresh = () => ({
    role: 'friend', name: 'Alex', animal: 'cat', tries: 0, lockedUntil: 0, error: '', dialog: null, note: '',
    groupPassword: PASSWORD, pick: { a: '', b: '', type: 'block' },
    people: [
      { id: 'alex', name: 'Alex', animal: 'cat', playing: true },
      { id: 'maya', name: 'Maya', animal: 'penguin', playing: true },
      { id: 'tom', name: 'Tom', animal: 'bear', playing: true },
      { id: 'giannis', name: 'Γιάννης', animal: 'cat', playing: true },
      { id: 'elena', name: 'Elena', animal: 'reindeer', playing: true },
      { id: 'sofia', name: 'Sofia', animal: 'bear', playing: true },
      { id: 'ben', name: 'Ben', animal: 'reindeer', playing: true },
      { id: 'lucy', name: 'Lucy', animal: 'penguin', playing: true },
    ],
    pending: [
      { id: 'oskar', name: 'Oskar', animal: 'bear', email: 'oskar@example.com' },
      { id: 'priya', name: 'Priya', animal: 'penguin', email: 'priya@example.com' },
    ],
    rules: [{ a: 'ben', b: 'lucy', type: 'force' }, { a: 'tom', b: 'elena', type: 'block' }],
    matches: null, opened: [], failed: [],
  });
  let state = fresh();
  let current = 'password';
  let ui, timer;

  const $ = (s, root = document) => root.querySelector(s);
  const person = (id) => state.people.find((p) => p.id === id) ?? { id, name: 'Someone', animal: 'cat' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const list = (names) => new Intl.ListFormat('en').format(names);

  /* ---------- the draw ---------- */
  const forced = () => state.rules.filter((r) => r.type === 'force' && person(r.a).playing && person(r.b).playing);
  const outside = () => state.people.filter((p) => p.playing && !forced().some((r) => r.a === p.id || r.b === p.id));
  function findLoop(people) {
    const apart = (a, b) => state.rules.some((r) => r.type === 'block' && [r.a, r.b].includes(a) && [r.a, r.b].includes(b));
    const grow = (path, left) => {
      const last = path.at(-1);
      if (!left.length) return apart(last, path[0]) ? null : path;
      for (const id of left) {
        if (apart(last, id)) continue;
        const done = grow([...path, id], left.filter((x) => x !== id));
        if (done) return done;
      }
      return null;
    };
    const ids = people.map((p) => p.id);
    return ids.length ? grow([ids[0]], ids.slice(1)) : [];
  }
  function problem() {
    const left = outside();
    if (!state.people.some((p) => p.playing)) return 'Pick at least 3 people.';
    if (left.length > 0 && left.length < 3) {
      const who = list(left.map((p) => p.name));
      const why = left.length === 1 ? `${who} has nobody to draw.` : `${who} would just get each other.`;
      return `${why} Add ${3 - left.length} more or remove a forced pair.`;
    }
    if (!findLoop(left)) return 'The blocked pairs leave no way to match everyone. Remove one.';
    return '';
  }
  function runDraw(shuffled) {
    const left = outside();
    if (shuffled) left.sort(() => Math.random() - 0.5);
    const loop = findLoop(left);
    state.matches = Object.fromEntries(loop.map((id, i) => [id, loop[(i + 1) % loop.length]]));
    for (const r of forced()) Object.assign(state.matches, { [r.a]: r.b, [r.b]: r.a });
    state.opened = [];
    state.failed = [];
  }
  const myMatch = () => person(state.matches?.alex ?? 'maya');

  /* ---------- confirmations ---------- */
  const dialogs = {
    delete: () => ({ careful: true, mood: 'sad', title: 'Delete your account?', text: 'Someone else will take over your gift. You can’t undo this.', yes: 'Delete my account', no: 'Keep it', run: () => go('password', fresh()) }),
    remove: () => ({ careful: true, mood: 'sad', animal: person(state.target).animal, title: `Remove ${person(state.target).name}?`, text: 'They lose access right away.', yes: 'Remove', no: 'Keep them', run: () => {
      state.people = state.people.filter((p) => p.id !== state.target);
      state.rules = state.rules.filter((r) => r.a !== state.target && r.b !== state.target);
    } }),
    password: () => ({ mood: 'idle', title: 'New group password', text: 'People who are already in stay in.', field: state.groupPassword, yes: 'Save', no: 'Cancel', run: (value) => { state.groupPassword = value.trim() || state.groupPassword; } }),
    start: () => ({ mood: 'excited', title: `Draw ${state.people.filter((p) => p.playing).length} names?`, text: 'Everyone gets an email right away.', yes: 'Start the draw', no: 'Not yet', run: () => {
      runDraw(false);
      go('done');
    } }),
    redraw: () => ({ careful: true, mood: 'sad', title: 'Draw again?', text: 'Everyone gets a new person and a new email.', yes: 'Draw again', no: 'Keep this draw', run: () => {
      runDraw(true);
      state.note = 'New draw done. Emails are on the way.';
    } }),
    emergency: () => ({ careful: true, mood: 'idle', title: 'Show every match?', text: 'You will see who everyone is buying for, including you.', yes: 'Show matches', no: 'Go back', run: () => go('matches') }),
  };

  /* ---------- screens you can jump to, with the data each one needs ---------- */
  const drawn = (extra) => { runDraw(false); Object.assign(state, { opened: ['maya', 'tom', 'elena', 'ben', 'lucy'], failed: ['giannis'] }, extra); };
  const admin = () => { state.role = 'admin'; };
  const jumps = {
    Joining: {
      password: ['Group password'],
      wrong: ['Wrong password', () => { state.tries = 2; }],
      locked: ['Too many tries', () => { state.lockedUntil = Date.now() + WAIT_MS - 1000; }],
      google: ['Continue with Google'],
      profile: ['Name and animal'],
      approval: ['Waiting for approval'],
    },
    'Your gift': {
      waiting: ['Waiting for the draw'],
      reveal: ['Swipe to reveal', () => drawn()],
      match: ['Match shown', () => drawn()],
      settings: ['Settings'],
      delete: ['Delete account', () => { state.dialog = 'delete'; }, 'settings'],
    },
    Admin: {
      people: ['People', admin],
      remove: ['People, remove', () => { admin(); state.target = 'tom'; state.dialog = 'remove'; }, 'people'],
      newpassword: ['People, edit password', () => { admin(); state.dialog = 'password'; }, 'people'],
      pairs: ['Pairs', admin],
      pairproblem: ['Pairs, problem', () => { admin(); state.pick = { a: 'ben', b: 'maya', type: 'force' }; addRule(); }, 'pairs'],
      draw: ['Draw', admin],
      drawproblem: ['Draw, rule problem', () => { admin(); state.people.forEach((p) => { p.playing = ['alex', 'maya', 'ben', 'lucy'].includes(p.id); }); }, 'draw'],
      start: ['Draw, confirm', () => { admin(); state.dialog = 'start'; }, 'draw'],
      done: ['Draw done', () => { admin(); drawn(); }],
      redraw: ['Redraw', () => { admin(); drawn({ dialog: 'redraw' }); }, 'done'],
      emergency: ['Emergency reveal', () => { admin(); drawn(); }],
      confirmreveal: ['Emergency, confirm', () => { admin(); drawn({ dialog: 'emergency' }); }, 'emergency'],
      matches: ['Emergency, shown', () => { admin(); drawn(); }],
    },
  };
  const allJumps = Object.assign({}, ...Object.values(jumps));
  function jump(id) {
    const key = allJumps[id] ? id : 'password';
    const [, prepare, screen = key] = allJumps[key];
    state = fresh();
    prepare?.();
    go(screen, state, key);
  }

  /* ---------- rendering ---------- */
  function go(screen, next = state, hash = screen) {
    const moved = screen !== current;
    state = next;
    if (moved) Object.assign(state, { error: screen === 'pairs' ? state.error : '', note: '' });
    current = screen;
    if (location.hash !== `#${hash}`) history.pushState(null, '', `#${hash}`);
    $('#jump').value = hash;
    render(true);
  }
  function render(top = false) {
    const focused = document.activeElement?.id;
    const app = $('#app');
    clearInterval(timer);
    app.dataset.screen = current;
    app.innerHTML = ui.views[current](state);
    if (top) { app.scrollTop = 0; scrollTo(0, 0); $('h1', app)?.focus({ preventScroll: true }); }
    else if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
    if (current === 'locked') { tick(); timer = setInterval(tick, 1000); }
    ui.after?.(current, app);

    const box = $('#dialog');
    if (box.open) box.close();
    if (state.dialog) {
      box.innerHTML = ui.dialog({ animal: state.animal, ...dialogs[state.dialog]() });
      box.showModal();
    }
  }
  function tick() {
    const left = Math.max(0, state.lockedUntil - Date.now());
    if (!left) { state.tries = 0; return go('password'); }
    const s = Math.ceil(left / 1000);
    $('[data-clock]').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /* ---------- what buttons and forms do ---------- */
  function addRule() {
    const { a, b, type } = state.pick;
    const has = (id, t) => state.rules.find((r) => r.type === t && (r.a === id || r.b === id));
    const same = state.rules.find((r) => [r.a, r.b].includes(a) && [r.a, r.b].includes(b));
    const taken = type === 'force' && [a, b].find((id) => has(id, 'force'));
    state.error = !a || !b ? 'Pick two people.'
      : a === b ? 'Pick two different people.'
      : same ? `${person(a).name} and ${person(b).name} already have a rule.`
      : taken ? `${person(taken).name} is already in a forced pair.` : '';
    if (state.error) return;
    state.rules.push({ a, b, type });
    state.pick = { a: '', b: '', type };
  }
  const actions = {
    approve: (id) => {
      const p = state.pending.find((x) => x.id === id);
      state.pending = state.pending.filter((x) => x !== p);
      state.people.push({ ...p, playing: true });
      state.note = `${p.name} is in.`;
    },
    decline: (id) => {
      state.note = `${state.pending.find((p) => p.id === id).name} was declined.`;
      state.pending = state.pending.filter((p) => p.id !== id);
    },
    ask: (name, el) => { state.dialog = name; state.target = el.dataset.target; },
    unrule: (i) => { state.rules.splice(Number(i), 1); state.error = ''; },
    toggle: (id) => { person(id).playing = !person(id).playing; },
    resend: (id) => { state.failed = state.failed.filter((x) => x !== id); state.note = `Email sent to ${person(id).name}.`; },
    logout: () => { go('password', fresh()); return false; },
  };
  const forms = {
    password: (data) => {
      if (data.get('password').trim().toLowerCase() === state.groupPassword) { state.tries = 0; return go('google'); }
      state.tries++;
      if (state.tries < MAX_TRIES) return go('wrong');
      state.lockedUntil = Date.now() + WAIT_MS;
      go('locked');
    },
    profile: (data) => { saveProfile(data); go('approval'); },
    settings: (data) => { saveProfile(data); state.note = 'Saved.'; render(); },
    rule: () => { addRule(); render(); },
    confirm: (data) => {
      const { run } = dialogs[state.dialog]();
      state.dialog = null;
      run(data.get('value') ?? '');
      render();
    },
  };
  function saveProfile(data) {
    state.name = data.get('name').trim() || state.name;
    state.animal = data.get('animal');
    Object.assign(person('alex'), { name: state.name, animal: state.animal });
  }

  /* ---------- swipe up: calls move(0 to 1) while dragging, then open() or move(0) ---------- */
  function swipeUp(el, { distance, move, open }) {
    let from = null;
    let done = false;
    const progress = (e) => Math.min(1, Math.max(0, (from - e.clientY) / distance));
    const finish = () => { if (!done) { done = true; el.classList.remove('dragging'); open(); } };
    el.addEventListener('pointerdown', (e) => {
      if (done || e.target.closest('button')) return;
      from = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
    });
    el.addEventListener('pointermove', (e) => { if (from !== null && !done) move(progress(e)); });
    for (const type of ['pointerup', 'pointercancel']) {
      el.addEventListener(type, (e) => {
        if (from === null || done) return;
        const far = type === 'pointerup' && progress(e) > 0.35;
        from = null;
        el.classList.remove('dragging');
        if (far) finish(); else move(0);
      });
    }
    return finish;
  }

  function start(version) {
    ui = version;
    const options = Object.entries(jumps).map(([group, items]) => `<optgroup label="${group}">${Object.entries(items).map(([id, [label]]) => `<option value="${id}">${label}</option>`).join('')}</optgroup>`).join('');
    $('#jump').innerHTML = options;
    $('#jump').addEventListener('change', (e) => jump(e.target.value));
    addEventListener('popstate', () => jump(location.hash.slice(1)));
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-go], [data-do], [data-close]');
      if (!el) return;
      if (el.dataset.go) return go(el.dataset.go);
      if (el.hasAttribute('data-close')) { state.dialog = null; $('#dialog').close(); return; }
      if (actions[el.dataset.do](el.dataset.id, el) !== false) render();
    });
    document.addEventListener('change', (e) => {
      if (e.target.dataset.bind) { state.pick[e.target.dataset.bind] = e.target.value; state.error = ''; }
      if (e.target.name === 'animal') ui.picked?.(e.target.value);
    });
    document.addEventListener('submit', (e) => {
      e.preventDefault();
      forms[e.target.dataset.form](new FormData(e.target));
    });
    $('#dialog').addEventListener('cancel', () => { state.dialog = null; });
    jump(location.hash.slice(1));
  }

  /* ---------- pixel icons ---------- */
  const art = {
    up: '....#....|...###...|..#####..|.##.#.##.|##..#..##|....#....|....#....|....#....|....#....',
    back: '....#....|...##....|..##.....|.##......|#########|.##......|..##.....|...##....|....#....',
    cross: '##.....##|###...###|.###.###.|..#####..|...###...|..#####..|.###.###.|###...###|##.....##',
    heart: '.##...##.|####.####|#########|#########|#########|.#######.|..#####..|...###...|....#....',
    check: '.........|........#|.......##|......##.|#....##..|##..##...|.####....|..##.....|.........',
    gift: '.##...##.|..##.##..|#########|####.####|#########|.###.###.|.###.###.|.###.###.|.###.###.',
    gear: '...###...|.#.###.#.|.#######.|####.####|###...###|####.####|.#######.|.#.###.#.|...###...',
    key: '..###....|.##.##...|.#...#...|.##.##...|..###....|...#.....|...###...|...#.....|...###...',
    mail: '.........|#########|##.....##|#.##.##.#|#...#...#|#.......#|#.......#|#########|.........',
  };
  const icon = (name, size = 18) => {
    const d = art[name].split('|').flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('');
    return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
  };
  // Google's own dark pill button: their colours, logo, wording and font.
  const googleButton = `<button type="button" class="google" data-go="profile">
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
    <span>Continue with Google</span></button>`;

  return { start, go, swipeUp, icon, esc, person, problem, myMatch, googleButton, get state() { return state; } };
})();
