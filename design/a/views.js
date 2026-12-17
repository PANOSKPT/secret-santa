(() => {
  const P = Prototype;
  const { icon, esc, person } = P;
  const sky = { sky: '#7cc8ff', coral: '#ff8d7d', lilac: '#c3a6ff', lime: '#c5ec4b', pink: '#ff9bd2', mint: '#6fe0ae', night: '#2e2a72', orange: '#ff9f4a', yellow: '#ffd23f' };

  const sprite = (animal, mood, more = '') => `<i class="sprite ${animal} ${mood} ${more}"></i>`;
  const face = (animal) => `<span class="face ${animal}-tint">${sprite(animal, 'idle', 'still')}</span>`;
  const head = (title, text = '') => `<div class="sky"><h1 tabindex="-1">${title}</h1>${text ? `<p>${text}</p>` : ''}</div>`;
  const scene = (color, parts, cls = '') => `<div class="screen ${cls}" style="--sky:${sky[color]}">${parts}</div>`;
  const stage = (inner, cls = '') => `<div class="stage ${cls}" aria-hidden="true">${inner}</div>`;
  const note = (s) => (s.note ? `<p class="note" role="status">${esc(s.note)}</p>` : '');
  const home = (s) => (s.matches ? 'reveal' : 'waiting');

  const bar = (s, inAdmin) => `<div class="bar">
    ${s.role === 'admin' ? (inAdmin ? `<button class="chip" data-go="${home(s)}">My gift</button>` : '<button class="chip" data-go="people">Admin</button>') : '<span></span>'}
    <button class="round" data-go="settings" aria-label="Settings">${face(s.animal)}</button></div>`;

  const password = (s, bad) => `<form data-form="password">
      <label class="field ${bad ? 'bad' : ''}"><span>Group password</span>
      <input name="password" autocomplete="off" autocapitalize="none" spellcheck="false" required ${bad ? 'aria-invalid="true" aria-describedby="tries"' : ''}></label>
      <button class="btn">${bad ? 'Try again' : 'Let me in'}</button></form>`;

  const lineup = (s) => `<fieldset><legend class="sr">Pick your animal</legend><div class="animals">
    ${['cat', 'reindeer', 'penguin', 'bear', 'fox', 'owl', 'bunny'].map((a) => `<label><input type="radio" name="animal" value="${a}" ${a === s.animal ? 'checked' : ''}>
      ${sprite(a, a === s.animal ? 'excited' : 'idle still')}<span>${a[0].toUpperCase() + a.slice(1)}</span></label>`).join('')}</div></fieldset>`;
  const nameField = (s) => `<label class="field"><span>Your name</span><input name="name" value="${esc(s.name)}" maxlength="30" autocomplete="name" required></label>`;

  const tabs = (on) => `<nav class="tabs" aria-label="Admin">${[['people', 'People'], ['pairs', 'Pairs'], ['draw', 'Draw'], ['emergency', 'Reveal']]
    .map(([id, label]) => `<button data-go="${id === 'draw' && P.state.matches ? 'done' : id}" ${id === on ? 'aria-current="page"' : ''}>${label}</button>`).join('')}</nav>`;
  const admin = (s, tab, color, title, animal, mood, body) => scene(color, `${bar(s, true)}
    <div class="top"><h1 tabindex="-1">${title}</h1>${sprite(animal, mood)}</div>
    <div class="snow">${tabs(tab)}${note(s)}${body}</div>`, 'long');

  const matchScene = (s) => {
    const m = P.myMatch();
    const size = m.name.length > 8 ? 'font-size:clamp(40px,12vw,56px)' : 'font-size:clamp(72px,22vw,96px)';
    return scene('yellow', `${bar(s)}
      <div class="sky"><h1 tabindex="-1" style="${size}"><span class="lead">You’re buying for</span>${esc(m.name)}</h1></div>
      ${stage(sprite(m.animal, 'excited') + '<i class="prop"></i>')}
      <div class="snow"><button class="btn" data-go="reveal">Hide it</button></div>`);
  };

  const views = {
    password: (s) => scene('sky', head('What’s the secret word?') + stage(sprite('penguin', 'idle')) + `<div class="snow">${password(s)}</div>`),
    wrong: (s) => scene('coral', head('Nope, not that one', `<span id="tries" role="alert">${5 - s.tries} ${5 - s.tries === 1 ? 'try' : 'tries'} left.</span>`)
      + stage(sprite('penguin', 'sad')) + `<div class="snow">${password(s, true)}</div>`),
    locked: () => scene('lilac', `<div class="sky"><h1 tabindex="-1">Too many tries</h1><p>Take a break. You can try again in</p><p class="big" data-clock role="timer">15:00</p></div>`
      + stage(sprite('penguin', 'sleepy')) + '<div class="snow"><p>Not sure of the password? Ask whoever invited you.</p></div>'),
    google: () => scene('lime', head('That’s the one!', 'Now log in so we know it’s you.') + stage(sprite('penguin', 'excited')) + `<div class="snow">${P.googleButton}</div>`),
    profile: (s) => scene('orange', head('Who are you?', 'Pick an animal. Friends will see it next to your name.') + stage('', 'empty')
      + `<div class="snow"><form data-form="profile">${lineup(s)}${nameField(s)}<button class="btn">That’s me</button></form></div>`),
    approval: (s) => scene('mint', head('Knock, knock', 'The host will let you in soon. This page updates by itself.') + stage(sprite(s.animal, 'idle'))
      + '<div class="snow"><button class="link" data-do="logout">Wrong account? Log out</button></div>'),
    waiting: (s) => scene('night', `${bar(s)}<div class="sky night"><h1 tabindex="-1">Names are still in the hat</h1><p>You’ll get an email when it’s time.</p></div>`
      + stage(['reindeer', 'cat', 'penguin', 'bear'].map((a, i) => sprite(a, 'sleepy', ['', 'late', 'later', 'late'][i])).join(''), 'crowd')
      + '<div class="snow"><p>Nothing to do until then. Sleep well.</p></div>', 'dim'),
    match: matchScene,
    reveal: (s) => `<div class="screen" style="grid-area:1/1;display:grid" inert>${matchScene(s)}</div>
      <div class="curtain">${scene('pink', `${bar(s)}<div class="sky"><h1 tabindex="-1">Your match is ready</h1></div>${stage(sprite(s.animal, 'excited'))}
      <div class="snow"><p class="hint">${icon('up', 27)}Swipe up</p><button class="btn" data-open>Show me</button></div>`)}</div>`,

    settings: (s) => scene('lilac', `<div class="bar"><button class="round" data-go="${home(s)}" aria-label="Back">${icon('back')}</button></div>
      ${head('Settings')}${stage('', 'empty')}
      <div class="snow"><form data-form="settings">${lineup(s)}${nameField(s)}<button class="btn">Save</button></form>${note(s)}
      <button class="btn plain" data-do="logout">Log out</button>
      ${s.role === 'admin' ? '<p>You’re the only admin, so you can’t delete your account.</p>' : '<button class="link" data-do="ask" data-id="delete">Delete my account</button>'}</div>`),

    people: (s) => admin(s, 'people', 'sky', 'People', 'cat', 'idle', `
      ${s.pending.length ? `<section><h2>Waiting to get in</h2><ul class="rows">${s.pending.map((p) => `<li class="ask">${face(p.animal)}
        <p class="who">${esc(p.name)}<small>${esc(p.email)}</small></p>
        <div class="acts"><button class="small yes" data-do="approve" data-id="${p.id}" aria-label="Approve ${esc(p.name)}">Approve</button>
        <button class="small square" data-do="decline" data-id="${p.id}" aria-label="Decline ${esc(p.name)}">${icon('cross', 14)}</button></div></li>`).join('')}</ul></section>` : ''}
      <section><h2>${s.people.length} people in</h2><ul class="rows">${s.people.map((p) => `<li>${face(p.animal)}<p class="who">${esc(p.name)}${p.id === 'alex' ? '<small>You, admin</small>' : ''}</p>
        ${p.id === 'alex' ? '' : `<button class="small" data-do="ask" data-id="remove" data-target="${p.id}" aria-label="Remove ${esc(p.name)}">Remove</button>`}</li>`).join('')}</ul></section>
      <section><h2>Group password</h2><ul class="rows"><li><p class="who">${esc(s.groupPassword)}</p><button class="small" data-do="ask" data-id="password">Edit</button></li></ul></section>`),

    pairs: (s) => {
      const pick = (k, label) => `<label class="field"><span>${label}</span><select id="pick-${k}" data-bind="${k}"><option value="">Pick</option>${s.people.map((p) => `<option value="${p.id}" ${s.pick[k] === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`;
      const radio = (v, label) => `<label><input type="radio" name="type" data-bind="type" value="${v}" ${s.pick.type === v ? 'checked' : ''}><span>${label}</span></label>`;
      return admin(s, 'pairs', 'lime', 'Pairs', 'reindeer', 'idle', `
        <form data-form="rule"><div class="two">${pick('a', 'Person')}${pick('b', 'And')}</div>
        <div class="seg" role="radiogroup" aria-label="Rule">${radio('block', 'Keep apart')}${radio('force', 'Must match')}</div>
        ${s.error ? `<p class="problem" role="alert">${face('reindeer')}${esc(s.error)}</p>` : ''}<button class="btn">Add rule</button></form>
        <section><h2>Rules</h2>${s.rules.length ? `<ul class="rows">${s.rules.map((r, i) => `<li>${face(person(r.a).animal)}<span class="arrow">${icon(r.type === 'force' ? 'heart' : 'cross', 18)}</span>${face(person(r.b).animal)}
          <p class="who">${esc(person(r.a).name)} and ${esc(person(r.b).name)}<small>${r.type === 'force' ? 'Get each other' : 'Kept apart'}</small></p>
          <button class="small square" data-do="unrule" data-id="${i}" aria-label="Remove this rule">${icon('cross', 14)}</button></li>`).join('')}</ul>` : '<p>No rules. Anyone can draw anyone.</p>'}</section>`);
    },

    draw: (s) => {
      const problem = P.problem();
      const count = s.people.filter((p) => p.playing).length;
      return admin(s, 'draw', 'orange', 'Draw', 'bear', problem ? 'sad' : 'idle', `
        <section><h2>Who’s in?</h2><ul class="rows">${s.people.map((p) => `<li><button class="switch" id="in-${p.id}" role="switch" aria-checked="${p.playing}" data-do="toggle" data-id="${p.id}">
          ${face(p.animal)}<span class="who">${esc(p.name)}</span><i class="knob"></i></button></li>`).join('')}</ul></section>
        ${problem ? `<p class="problem" role="alert">${face('bear')}${esc(problem)}</p>` : ''}
        <button class="btn" data-do="ask" data-id="start" ${problem ? 'disabled' : ''}>Draw ${count} names</button>`);
    },

    done: (s) => {
      const status = (p) => (s.failed.includes(p.id) ? 'Email failed' : s.opened.includes(p.id) ? 'Opened' : 'Not opened yet');
      const inDraw = s.people.filter((p) => s.matches?.[p.id]);
      return admin(s, 'draw', 'orange', 'Draw done', 'bear', 'excited', `
        <section><h2>${s.opened.length} of ${inDraw.length} opened</h2><div class="meter" aria-hidden="true">${inDraw.map((_, i) => `<i class="${i < s.opened.length ? 'on' : ''}"></i>`).join('')}</div></section>
        <ul class="rows">${[...inDraw].sort((a, b) => s.failed.includes(b.id) - s.failed.includes(a.id)).map((p) => `<li>${face(p.animal)}<p class="who">${esc(p.name)}<small>${status(p)}</small></p>
          ${s.failed.includes(p.id) ? `<button class="small yes" data-do="resend" data-id="${p.id}" aria-label="Send the email to ${esc(p.name)} again">Send again</button>` : s.opened.includes(p.id) ? `<span class="arrow">${icon('check')}</span>` : ''}</li>`).join('')}</ul>
        <button class="btn plain" data-do="ask" data-id="redraw">Draw again</button>`);
    },

    emergency: (s) => admin(s, 'emergency', 'coral', 'Emergency reveal', 'penguin', 'idle', `
      <p>For when something goes wrong, like someone losing their login. It shows every match.</p>
      ${s.matches ? '<button class="btn" data-do="ask" data-id="emergency">Show all matches</button>' : '<p class="note">There is no draw yet.</p>'}`),
    matches: (s) => admin(s, 'emergency', 'coral', 'Every match', 'penguin', 'idle', `
      <ul class="rows">${Object.entries(s.matches ?? {}).map(([a, b]) => `<li>${face(person(a).animal)}<p class="who">${esc(person(a).name)}<small>buys for</small></p><span class="arrow" style="transform:rotate(90deg)">${icon('up')}</span>
        ${face(person(b).animal)}<p class="who">${esc(person(b).name)}</p></li>`).join('')}</ul>
      <button class="btn" data-go="emergency">Hide matches</button>`),
  };

  const dialog = (d) => `${sprite(d.animal, d.mood)}<form class="snow" data-form="confirm"><h2 id="dialog-title">${esc(d.title)}</h2><p>${esc(d.text)}</p>
    ${d.field !== undefined ? `<label class="field"><span class="sr">Group password</span><input name="value" value="${esc(d.field)}" autocomplete="off" autocapitalize="none" required></label>` : ''}
    <button class="btn">${d.yes}</button><button type="button" class="btn plain" data-close ${d.careful ? 'autofocus' : ''}>${d.no}</button></form>`;

  P.start({
    views, dialog,
    picked: (animal) => document.querySelectorAll('.animals .sprite').forEach((el) => {
      const on = el.classList.contains(animal);
      el.classList.toggle('excited', on);
      el.classList.toggle('idle', !on);
      el.classList.toggle('still', !on);
    }),
    after: (screen, app) => {
      if (screen !== 'reveal') return;
      const curtain = app.querySelector('.curtain');
      const height = curtain.offsetHeight;
      const open = P.swipeUp(curtain, {
        distance: height * 0.6,
        move: (p) => { curtain.style.transform = `translateY(${-p * height * 0.6}px)`; },
        open: () => {
          curtain.style.transform = 'translateY(-105%)';
          setTimeout(() => P.go('match'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380);
        },
      });
      curtain.querySelector('[data-open]').addEventListener('click', open);
    },
  });
})();
