{
  const S = window.AMCW;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '$' + (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const hourLabel = (h) => (h % 12 || 12) + (h < 12 ? 'am' : 'pm');
  const short = (t) => t.replace(/^AMC\s+/, '').replace(/\s+\d+$/, '');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDate = (l) => MONTHS[l.month] + ' ' + l.day;

  /* ---------- Disclaimer, shown first; remembered in this browser once accepted ---------- */
  {
    let seen = false;
    try { seen = localStorage.getItem('amcw-disclaimer') === '1'; } catch (e) { /* storage unavailable */ }
    if (!seen) {
      $('disclaimer').hidden = false;
      $('landing').inert = true;
      $('dis-ok').focus();
    }
    $('dis-ok').addEventListener('click', () => {
      try { localStorage.setItem('amcw-disclaimer', '1'); } catch (e) { /* storage unavailable */ }
      $('disclaimer').hidden = true;
      $('landing').inert = false;
    });
  }

  /* ---------- Landing: bookmarklet install ---------- */
  let code = '';
  fetch('bookmarklet.txt').then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => {
    code = t.trim();
    $('src').value = code;
    $('drag').setAttribute('href', code);
  }).catch(() => { $('copy-msg').textContent = 'Could not load the bookmark code. Reload the page to try again.'; });
  $('drag').addEventListener('click', (e) => { e.preventDefault(); $('copy-msg').textContent = 'Drag the button to your bookmarks bar instead of clicking it.'; });
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code); $('copy-msg').textContent = "Copied. Paste it as a bookmark's URL."; }
    catch (e) { $('src').closest('details').open = true; $('src').focus(); $('src').select(); $('copy-msg').textContent = 'Copy was blocked. The code is selected below: copy it from there.'; }
  });
  const tabs = [...document.querySelectorAll('.tab')];
  const showTab = (id) => { for (const t of tabs) { const on = t.id === id; t.setAttribute('aria-selected', on); $(t.getAttribute('aria-controls')).hidden = !on; } };
  tabs.forEach((t) => t.addEventListener('click', () => showTab(t.id)));
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) showTab('t-ios');
  else if (/Android/.test(navigator.userAgent)) showTab('t-android');

  /* ---------- Loading data ---------- */
  const loadMsg = (t) => { $('load-msg').textContent = t; };
  function accept(data) {
    if (!data || data.exporter !== 'amc-wrapped' || !Array.isArray(data.orders)) throw new Error("This doesn't look like a file from the AMC Export bookmark.");
    const ys = S.years(data);
    if (!ys.length) throw new Error('No past movie tickets found in this file.');
    /* One Wrapped per file: the exporter's year, else this year from July on and last year before that. */
    const now = new Date();
    const want = data.year || (now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1);
    open(data, [ys.includes(want) ? want : ys[0]]);
  }
  function fromText(t) {
    try { accept(JSON.parse(t)); loadMsg(''); }
    catch (e) { loadMsg(e instanceof SyntaxError ? "That isn't valid JSON. Copy it again from the bookmark panel." : e.message); }
  }
  $('file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) f.text().then(fromText); e.target.value = ''; });
  const drop = $('drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) f.text().then(fromText); });
  $('paste-go').addEventListener('click', () => fromText($('paste').value));
  if ($('demo')) $('demo').addEventListener('click', () => {
    fetch('sample.json').then((r) => (r.ok ? r.json() : Promise.reject())).then(accept)
      .catch(() => { location.hash = 'load'; loadMsg('The example file is missing.'); });
  });

  /* Handoff from the bookmark: it opens this page with #from-amc and sends the data by postMessage. */
  window.addEventListener('message', (e) => {
    if (!/^https:\/\/([a-z0-9-]+\.)*amctheatres\.com$/.test(e.origin)) return;
    if (e.data && e.data.type === 'amcw-data') { try { accept(e.data.payload); } catch (err) { loadMsg(err.message); } }
  });
  if (location.hash === '#from-amc' && window.opener) {
    try { window.opener.postMessage({ type: 'amcw-ready' }, 'https://www.amctheatres.com'); } catch (e) { /* opener gone */ }
    loadMsg('Waiting for your data from the AMC tab…');
  }

  /* ---------- App views ---------- */
  const state = { data: null, years: [], year: null, r: null, step: 0, theatre: null, day: 0, time: null, seat: null, crew: new Set() };
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const VIEWS = ['v-movies', 'v-step', 'v-story'];
  function go(id, dir) {
    for (const v of VIEWS) $(v).hidden = v !== id;
    const el = $(id);
    el.classList.remove('in-fwd', 'in-back');
    if (dir) { void el.offsetWidth; el.classList.add(dir === 'back' ? 'in-back' : 'in-fwd'); }
    if (id !== 'v-story') el.scrollTop = 0;
  }
  function open(data, ys) {
    state.data = data; state.years = ys;
    $('landing').hidden = true;
    $('app').hidden = false;
    pickYear(ys[0]);
    go('v-movies', 'fwd');
  }
  $('to-landing').addEventListener('click', () => { $('app').hidden = true; $('landing').hidden = false; window.scrollTo(0, 0); });
  $('story-back').addEventListener('click', () => go('v-movies', 'back'));

  const cardsEl = $('cards');
  function cardIndex() {
    const cards = [...cardsEl.children];
    const y = cardsEl.scrollTop + 4;
    let i = 0; cards.forEach((c, k) => { if (c.offsetTop <= y) i = k; });
    return i;
  }
  function updatePos() {
    const n = cardsEl.children.length;
    $('pos').textContent = n ? Math.min(cardIndex() + 1, n) + ' / ' + Math.max(n, story.parts.length) : '';
  }
  cardsEl.addEventListener('scroll', () => requestAnimationFrame(updatePos), { passive: true });
  cardsEl.addEventListener('keydown', (e) => {
    const dir = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const cards = [...cardsEl.children];
    const next = cards[Math.max(0, Math.min(cards.length - 1, cardIndex() + dir))];
    if (next) cardsEl.scrollTo({ top: next.offsetTop, behavior: reduced() ? 'auto' : 'smooth' });
  });

  /* Card reveal: numbers count up, bars grow, as each card scrolls in. */
  const NUM = /^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/;
  function countUp(el) {
    const m = NUM.exec(el.textContent.trim());
    if (!m || reduced()) return;
    const target = parseFloat(m[2].replace(/,/g, ''));
    const dec = (m[2].split('.')[1] || '').length;
    const comma = m[2].includes(',');
    const t0 = performance.now(), dur = 900;
    const fmt = (v) => { const s = v.toFixed(dec); return comma ? Number(s).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; };
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = m[1] + fmt(target * e) + m[3];
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting || en.target.classList.contains('in')) continue;
      en.target.classList.add('in');
      en.target.querySelectorAll('.num-big, .stat .v, .share .v:not(.s)').forEach(countUp);
    }
  }, { root: cardsEl, threshold: 0.45 });

  /* The story is revealed in batches: everything up to and including the next guessing game.
     Cards after an unanswered game aren't in the page yet, so scrolling can't spoil the answer. */
  const story = { parts: [], at: 0 };
  function revealMore() {
    let html = '';
    while (story.at < story.parts.length) {
      const h = story.parts[story.at++];
      html += h;
      if (h.startsWith('<section class="card quiz')) break;
    }
    if (!html) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    for (const n of [...tmp.children]) { cardsEl.appendChild(n); io.observe(n); loadPosters(n); }
    updatePos();
  }

  /* ---------- Guessing games ---------- */
  const QUIZ = new Map();
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const okSet = (opts, test) => new Set(opts.map((o, i) => (test(o) ? i : -1)).filter((i) => i >= 0));
  const tile = (title, year, i, r) => '<span class="ltile" data-t="' + esc(title) + '" data-y="' + year + '" style="--h:' + hue(title) + ';--i:' + i + '"><span>' + esc(r.fmtTitle(title)) + '</span></span>';
  const posterOpt = (i, title, year, label, r) => '<button class="qopt" type="button" data-o="' + i + '"><span class="qposter">' + tile(title, year, i, r) + '</span><b class="qt">' + esc(r.fmtTitle(title)) + '</b><em class="qv">' + esc(label) + '</em></button>';
  /* cfg: cols, ok (set of correct option indexes), answer (shown after any pick), miss(i) (extra line for a wrong pick), plain (no "Yes!/Not quite."), after(section, picked) */
  function quizCard(key, q, opts, cfg) {
    QUIZ.set(key, cfg);
    return '<section class="card quiz" data-key="' + key + '"><div class="face"><div class="tag">Guess</div><h2>' + q + '</h2>' +
      '<div class="qgrid" style="--n:' + cfg.cols + '">' + opts + '</div>' +
      '<p class="qres" aria-live="polite"></p>' +
      '<div class="qfoot"><button class="btn white qnext" type="button" hidden>Next</button></div>' +
      '<p class="fine">Unofficial · not affiliated with AMC</p></div></section>';
  }

  function quizMonth(r) {
    const max = Math.max(...r.months.map((m) => m.n));
    if (r.months.filter((m) => m.n).length < 2) return '';
    const ok = okSet(r.months, (m) => m.n === max);
    const tops = [...ok].map((i) => MONTH_NAMES[i]);
    const opts = r.months.map((m, i) => '<button class="qopt qm" type="button" data-o="' + i + '" style="--mh:' + Math.round((m.n / max) * 100) + '%;--d:' + i + '"><i></i><span>' + MONTHS[i] + '</span><em class="qv">' + m.n + '</em></button>').join('');
    return quizCard('q-year', 'Which month did you go to the movies most?', opts, {
      cols: 4, ok,
      answer: '<b>' + esc(tops.join(' and ')) + '</b>: ' + plural(max, 'movie') + (tops.length > 1 ? ' each.' : '.'),
      miss: (i) => MONTH_NAMES[i] + ' had ' + plural(r.months[i].n, 'movie') + '.'
    });
  }

  function quizPlanner(r) {
    const best = r.lead.longest;
    if (!best || best.leadDays < 1) return '';
    const max = best.leadDays;
    const byMovie = new Map();
    for (const s of r.shows) if (s.leadDays >= 0 && s.movie !== best.movie && s.leadDays < max && (!byMovie.has(s.movie) || s.leadDays > byMovie.get(s.movie).leadDays)) byMovie.set(s.movie, s);
    const decoys = shuffle([...byMovie.values()]).slice(0, 2);
    if (decoys.length < 2) return '';
    const opts = shuffle([best, ...decoys]);
    const days = (n) => (n === 0 ? 'Same day' : plural(n, 'day') + ' ahead');
    return quizCard('q-planner', 'Which one did you book furthest in advance?', opts.map((s, i) => posterOpt(i, s.movie, s.local.year, days(s.leadDays), r)).join(''), {
      cols: 3, ok: okSet(opts, (s) => s.leadDays === max),
      answer: '<b>' + esc(r.fmtTitle(best.movie)) + '</b>: you bought tickets ' + plural(max, 'day') + ' before the show.'
    });
  }

  function quizFell(r) {
    /* Only movies they never ended up seeing: no live order for that title anywhere in the export, including later dates. */
    const key = (t) => norm(cleanTitle(t));
    const live = new Set((state.data.orders || []).filter((o) => o.kind === 'movie' && S.orderStatus(o) === 'ok').map((o) => key(o.movie)));
    const cand = r.fellThrough.filter((f) => !live.has(key(f.movie)));
    if (!cand.length) return '';
    const miss = cand[Math.floor(Math.random() * cand.length)];
    const seen = new Map(); for (const s of r.shows) if (!seen.has(s.movie)) seen.set(s.movie, s);
    const decoys = shuffle([...seen.values()]).slice(0, 3);
    if (decoys.length < 2) return '';
    const opts = shuffle([{ movie: miss.movie, local: miss.local, miss: true }, ...decoys]);
    return quizCard('q-fell', 'One of these you never actually saw. Which one?', opts.map((o, i) => posterOpt(i, o.movie, o.local.year, o.miss ? 'Cancelled · ' + fmtDate(o.local) : 'Seen · ' + fmtDate(o.local), r)).join(''), {
      cols: opts.length, ok: okSet(opts, (o) => o.miss),
      answer: 'You booked <b>' + esc(r.fmtTitle(miss.movie)) + '</b> for ' + fmtDate(miss.local) + ', then never went.',
      miss: (i) => 'You did see ' + esc(r.fmtTitle(opts[i].movie)) + '.'
    });
  }

  function quizCrew(r) {
    const byMovie = new Map();
    for (const s of r.shows) if (!byMovie.has(s.movie) || s.crew > byMovie.get(s.movie).crew) byMovie.set(s.movie, s);
    const list = [...byMovie.values()];
    if (list.length < 3) return '';
    const max = Math.max(...list.map((s) => s.crew));
    const solo = max <= 1;
    let opts;
    if (solo) opts = shuffle(list).slice(0, 3);
    else {
      const best = r.shows.filter((s) => s.crew === max)[0];
      const decoys = shuffle(list.filter((s) => s.crew < max && s.crew > 1)).concat(shuffle(list.filter((s) => s.crew === 1))).slice(0, 2);
      if (decoys.length < 2) return '';
      opts = shuffle([best, ...decoys]);
    }
    const people = (n) => (n === 1 ? 'Just you' : n + ' people');
    const best = r.shows.filter((s) => s.crew === max)[0];
    const ties = r.shows.filter((s) => s.crew === max).length - 1;
    return quizCard('q-crew', 'Which outing had your biggest crew?', opts.map((s, i) => posterOpt(i, s.movie, s.local.year, people(s.crew), r)).join(''), {
      cols: 3, plain: solo,
      ok: solo ? new Set([0, 1, 2]) : okSet(opts, (s) => s.crew === max),
      answer: solo ? 'Trick question: every movie this year was a party of one. A true solo cinephile.' : '<b>' + max + ' of you</b> for ' + esc(r.fmtTitle(best.movie)) + '.' + (ties ? ' You had ' + plural(ties, 'other outing') + ' that big too.' : ''),
      after: (sec) => crewBubbles(sec, opts, r)
    });
  }

  /* People bubbles gather from the middle of the grid onto each poster: one per person in that group. */
  function crewBubbles(sec, opts, r) {
    const grid = sec.querySelector('.qgrid');
    const bubs = [];
    sec.querySelectorAll('.qopt').forEach((b, i) => {
      const s = opts[i];
      const names = [r.self || 'You', ...s.people.map((p) => r.nameOf(p))];
      while (names.length < s.crew) names.push('');
      names.length = Math.max(1, s.crew);
      const shown = names.slice(0, 12);
      const wrap = document.createElement('span');
      wrap.className = 'bubs';
      wrap.innerHTML = shown.map((n, k) => {
        const more = k === 11 && names.length > 12;
        const label = more ? '+' + (names.length - 11) : n ? n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() : '?';
        return '<i class="bub' + (k === 0 ? ' me' : '') + '" style="--bh:' + hue(n || String(k)) + '" title="' + esc(k === 0 ? 'You' : n || 'Guest') + '">' + esc(label) + '</i>';
      }).join('');
      b.querySelector('.qposter').appendChild(wrap);
      bubs.push(...wrap.children);
    });
    if (reduced()) return;
    const g = grid.getBoundingClientRect();
    const cx = g.left + g.width / 2, cy = g.top + g.height * 0.35;
    bubs.forEach((el, k) => {
      const b = el.getBoundingClientRect();
      el.style.transition = 'none';
      el.style.opacity = '0';
      el.style.transform = 'translate(' + (cx - b.left - b.width / 2 + (Math.random() - 0.5) * 60) + 'px,' + (cy - b.top - b.height / 2 + (Math.random() - 0.5) * 60) + 'px) scale(.4)';
      el.style.setProperty('--k', k);
    });
    void grid.offsetWidth;
    bubs.forEach((el) => { el.style.transition = ''; el.style.opacity = ''; el.style.transform = ''; });
  }

  function quizRewatch(r) {
    if (!r.repeats.length) return '';
    const counts = new Map(), first = new Map();
    for (const s of r.shows) { counts.set(s.movie, (counts.get(s.movie) || 0) + 1); if (!first.has(s.movie)) first.set(s.movie, s); }
    const max = r.repeats[0][1];
    const best = r.repeats[0][0];
    const ties = r.repeats.filter(([, n]) => n === max).length - 1;
    const others = [...counts.keys()].filter((t) => counts.get(t) < max);
    const decoys = shuffle(others.filter((t) => counts.get(t) > 1)).concat(shuffle(others.filter((t) => counts.get(t) === 1))).slice(0, 2);
    if (decoys.length < 2) return '';
    const opts = shuffle([best, ...decoys]);
    return quizCard('q-rewatch', 'Which movie did you see the most?', opts.map((t, i) => posterOpt(i, t, first.get(t).local.year, counts.get(t) === 1 ? 'Once' : 'Seen ' + counts.get(t) + '×', r)).join(''), {
      cols: 3, ok: okSet(opts, (t) => counts.get(t) === max),
      answer: 'You saw <b>' + esc(r.fmtTitle(best)) + '</b> ' + max + ' times.' + (ties ? ' ' + plural(ties, 'other movie') + ' tied it.' : '')
    });
  }

  cardsEl.addEventListener('click', (e) => {
    const b = e.target.closest('.qopt, .qnext');
    if (!b) return;
    const sec = b.closest('.quiz');
    if (b.classList.contains('qnext')) {
      const nx = sec.nextElementSibling;
      if (nx) cardsEl.scrollTo({ top: nx.offsetTop, behavior: reduced() ? 'auto' : 'smooth' });
      return;
    }
    if (sec.classList.contains('done')) return;
    const q = QUIZ.get(sec.dataset.key);
    const picked = +b.dataset.o;
    const good = q.ok.has(picked);
    sec.classList.add('done');
    for (const o of sec.querySelectorAll('.qopt')) {
      const i = +o.dataset.o;
      o.disabled = true;
      if (q.ok.has(i)) o.classList.add('right');
      if (i === picked) o.classList.add('picked', good ? 'yes' : 'wrong');
    }
    const lead = q.plain ? '' : good ? 'Yes! ' : 'Not quite. ';
    sec.querySelector('.qres').innerHTML = lead + (!good && q.miss ? q.miss(picked) + ' ' : '') + q.answer;
    if (q.after) q.after(sec, picked);
    revealMore();
    const nx = sec.querySelector('.qnext');
    nx.hidden = !sec.nextElementSibling;
  });

  const KEYS = { 'The movies': 'movies', 'Your theater': 'theatre', 'Your auditorium': 'aud', 'Where you sit': 'seats', 'When you go': 'when', 'Your year': 'year', 'Planner or spontaneous?': 'planner', 'Your entourage': 'entourage', 'The money': 'money', 'Plans that fell through': 'fell', 'Fun facts': 'fun', 'Share card': 'share', 'Biggest crews': 'crew', 'Rewatches': 'rewatch' };
  const card = (cls, tag, body, hint) => '<section class="card ' + cls + '" data-key="' + (KEYS[tag] || 'intro') + '"><div class="face"><div class="tag">' + esc(tag) + '</div>' + body + (hint ? '<div class="hint">' + esc(hint) + '</div>' : '') + '<p class="fine">Unofficial · not affiliated with AMC</p></div></section>';
  const bars = (items) => { const max = Math.max(1, ...items.map((x) => x.n)); return '<div class="bars">' + items.map((x) => '<div class="brow"><div class="lab"><span>' + esc(x.label) + '</span><span>' + esc(x.right) + '</span></div><div class="track"><div class="fill" style="--w:' + Math.round((x.n / max) * 100) + '%"></div></div></div>').join('') + '</div>'; };
  const vbars = (items, cls) => { const max = Math.max(1, ...items.map((x) => x.n)); return '<div class="vbars' + (cls ? ' ' + cls : '') + '" role="img" aria-label="' + esc(items.map((x) => x.label + ' ' + x.n).join(', ')) + '">' + items.map((x) => '<div><b>' + (x.n || '') + '</b><i class="' + (x.n === max ? 'top' : '') + '" style="--h:' + Math.round((x.n / max) * (cls === 'slant' ? 55 : 100)) + '%"></i><span>' + esc(x.label) + '</span></div>').join('') + '</div>'; };
  const stat = (v, k) => '<div class="stat"><div class="v">' + esc(v) + '</div><div class="k">' + esc(k) + '</div></div>';

  function mapSvg(theatres) {
    const pts = theatres.filter((t) => t.lat != null && t.lon != null);
    if (!pts.length) return '';
    const W = 380, H = 220, pad = 34;
    const lat0 = pts.reduce((a, t) => a + t.lat, 0) / pts.length;
    const kx = Math.cos((lat0 * Math.PI) / 180);
    const xs = pts.map((t) => t.lon * kx), ys = pts.map((t) => t.lat);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY, 0.02);
    const sc = Math.min((W - 2 * pad) / span, (H - 2 * pad) / span);
    const cx = (W - (maxX - minX) * sc) / 2, cy = (H - (maxY - minY) * sc) / 2;
    const maxN = Math.max(...pts.map((t) => t.n));
    let g = '';
    for (let i = 1; i < 6; i++) g += '<line x1="' + (i * W) / 6 + '" y1="0" x2="' + (i * W) / 6 + '" y2="' + H + '" stroke="#3b2448"/>';
    for (let i = 1; i < 4; i++) g += '<line x1="0" y1="' + (i * H) / 4 + '" x2="' + W + '" y2="' + (i * H) / 4 + '" stroke="#3b2448"/>';
    const dots = pts.map((t, i) => {
      const x = cx + (t.lon * kx - minX) * sc, y = H - (cy + (t.lat - minY) * sc);
      const r = 7 + 13 * Math.sqrt(t.n / maxN);
      return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + (i === 0 ? '#d8ad4f' : '#e21836') + '" fill-opacity=".85" stroke="#1a0826" stroke-width="2"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + (i === 0 ? '#3a2600' : '#fff') + '">' + (i + 1) + '</text>';
    }).join('');
    return '<svg class="map" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Map of the theaters you visited, numbered by visits">' + g + dots + '</svg>';
  }

  function seatGrid(seats) {
    if (!seats.length) return '';
    const rows = [...new Set(seats.map((s) => s.row))].sort((a, b) => a.length - b.length || a.localeCompare(b));
    const first = rows[0].charCodeAt(0), last = rows[rows.length - 1].charCodeAt(0);
    const letters = []; for (let c = Math.min(65, first); c <= last; c++) letters.push(String.fromCharCode(c));
    const maxNum = Math.max(...seats.map((s) => s.num));
    const cnt = new Map(); for (const s of seats) { const k = s.row + s.num; cnt.set(k, (cnt.get(k) || 0) + 1); }
    const rowCnt = new Map(); for (const s of seats) rowCnt.set(s.row, (rowCnt.get(s.row) || 0) + 1);
    const maxC = Math.max(...cnt.values());
    let h = '<div class="screen"></div><small>SCREEN</small><div class="seatgrid" style="grid-template-columns:16px repeat(' + maxNum + ',minmax(0,1fr))" role="img" aria-label="Seat map of every seat in your bookings">';
    for (const L of letters) {
      h += '<span class="r">' + L + '</span>';
      for (let n = maxNum; n >= 1; n--) {
        const c = cnt.get(L + n) || 0;
        const bg = c ? 'rgba(226,24,54,' + (0.45 + 0.55 * (c / maxC)).toFixed(2) + ')' : (rowCnt.get(L) ? '#3a1d44' : '#2b1236');
        h += '<i style="background:' + bg + ';--d:' + (letters.indexOf(L) * 45 + n * 6) + 'ms"></i>';
      }
    }
    return h + '</div>';
  }

  function renderStory(r, keys) {
    QUIZ.clear();
    const year = r.year;
    const out = [];
    const hrs = Math.floor(r.minutes / 60), mins = r.minutes % 60;
    const who = r.self ? r.self + "'s " : 'Your ';

    out.push(card('red', 'AMC Wrapped ' + year,
      '<h2>' + esc(who + year) + ' at the movies</h2><div class="num-big">' + r.count + '</div><p class="lead">' + (r.count === 1 ? 'movie' : 'movies') + ' on the big screen. That\'s <b>' + hrs + ' hours ' + mins + ' minutes</b> in the dark.</p>' +
      '<p class="mut">' + plural(r.titles.length, 'different film') + ' at ' + plural(r.theatres.length, 'theater') + '.</p>', 'Scroll for more'));

    const rep = r.repeats[0];
    out.push(card('', 'The movies',
      '<h2>' + (rep ? 'You saw ' + esc(r.fmtTitle(rep[0])) + ' ' + rep[1] + ' times' : plural(r.titles.length, 'film') + ', no repeats') + '</h2>' +
      (r.repeats.length > 1 ? '<p class="mut">Also seen more than once: ' + esc(r.repeats.slice(1).map(([t, n]) => r.fmtTitle(t) + ' (' + n + '×)').join(', ')) + '.</p>' : '') +
      '<div class="chips">' + r.titles.slice(0, 18).map((t) => '<span class="' + (r.repeats.some(([x]) => x === t) ? 'hot' : '') + '">' + esc(r.fmtTitle(t)) + '</span>').join('') + (r.titles.length > 18 ? '<span>+' + (r.titles.length - 18) + ' more</span>' : '') + '</div>' +
      (r.longestMovie ? '<p class="mut">Longest sit: ' + esc(r.fmtTitle(r.longestMovie.movie)) + ', ' + Math.floor(r.longestMovie.runtime / 60) + 'h ' + (r.longestMovie.runtime % 60) + 'm.</p>' : '')));

    const top = r.theatres[0];
    out.push(card('', 'Your theater',
      '<h2>' + esc(top.name) + '</h2><p class="lead">' + plural(top.n, 'visit') + ', ' + Math.round(top.minutes / 60) + ' hours. ' + (top.n / r.count >= 0.5 ? 'Basically your living room.' : 'Your home base.') + '</p>' +
      mapSvg(r.theatres) +
      bars(r.theatres.map((t, i) => ({ label: (i + 1) + '. ' + short(t.name), right: plural(t.n, 'visit') + ' · ' + (t.minutes / 60).toFixed(1) + ' h', n: t.n })))));

    const fa = r.auds[0];
    const perTheatre = r.theatres.map((t) => ({ name: short(t.name), aud: t.auds[0] }));
    out.push(card('', 'Your auditorium',
      '<h2>Auditorium ' + esc(fa.aud) + ' at ' + esc(short(fa.theatre)) + '</h2><p class="lead">' + plural(fa.n, 'movie') + ' in that one room.</p>' +
      '<ul class="list">' + perTheatre.map((t) => '<li><span>' + esc(t.name) + '</span><span>Aud ' + esc(t.aud[0]) + ' · ' + t.aud[1] + '×</span></li>').join('') + '</ul>' +
      '<p class="mut">Format isn\'t in AMC\'s data yet. ' + r.money.premium + ' of your tickets were $20+, which usually means IMAX, Dolby or another premium screen.</p>'));

    if (r.seats.length) {
      const fr = r.rows[0], fn = r.nums[0];
      const ties = r.nums.filter(([, n]) => n === fn[1]).map(([x]) => x).sort((a, b) => a - b);
      out.push(card('', 'Where you sit',
        '<h2>Row ' + esc(fr[0]) + ', ' + (fr[1] / r.seats.length >= 0.25 ? 'always row ' + esc(fr[0]) : 'more than any other') + '</h2>' +
        '<p class="mut">' + fr[1] + ' of the ' + r.seats.length + ' seats you booked were in row ' + esc(fr[0]) + '. Favorite seat number: ' + (ties.length > 1 ? 'a tie between ' + ties.join(', ') : fn[0]) + '.</p>' +
        seatGrid(r.seats) + '<p class="mut" style="font-size:13px">Every seat you booked, all theaters stacked on one grid. Brighter means more often.</p>'));
    }

    out.push(card('', 'When you go',
      '<h2>' + esc(({ Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' })[r.topWeekday.label]) + 's at ' + hourLabel(r.topHour.h) + '</h2>' +
      '<p class="mut">' + r.weekday.filter((d) => ['Mon', 'Tue', 'Wed', 'Thu'].includes(d.label)).reduce((a, d) => a + d.n, 0) + ' of ' + r.count + ' on a Monday to Thursday.</p>' +
      vbars(r.weekday.map((d) => ({ label: d.label[0] + d.label[1], n: d.n }))) +
      '<p class="sub">SHOWTIME</p>' +
      vbars(r.hours.slice(r.hours.findIndex((h) => h.n), r.hours.length - [...r.hours].reverse().findIndex((h) => h.n)).map((h) => ({ label: hourLabel(h.h).replace('m', ''), n: h.n })))));

    const qm = quizMonth(r); if (qm) out.push(qm);
    out.push(card('', 'Your year',
      '<h2>' + esc(({ Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', May: 'May', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December' })[r.topMonth.label]) + ' was your busiest month</h2>' +
      '<p class="lead">' + plural(r.topMonth.n, 'movie') + ' that month. ' + (r.months.filter((m) => m.n).length === 12 ? 'You went every single month.' : plural(r.months.filter((m) => m.n).length, 'month') + ' with at least one movie.') + '</p>' +
      vbars(r.months.map((m, i) => ({ label: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][i], n: m.n })), 'slant')));

    const qp = quizPlanner(r); if (qp) out.push(qp);
    const L = r.lead;
    const days = (n) => (n === 0 ? 'same day' : plural(n, 'day') + ' ahead');
    out.push(card('', 'Planner or spontaneous?',
      '<h2>' + (L.mean <= 1.5 ? 'Spontaneous.' : L.mean <= 7 ? 'A few days out.' : 'A planner.') + '</h2>' +
      '<div class="stats">' + stat(L.mean == null ? '-' : L.mean.toFixed(1) + ' days', 'average time between buying and showtime') + stat(r.money.premium, 'of ' + r.count + ' tickets at $20+, likely IMAX, Dolby or another premium screen') + '</div>' +
      '<ul class="list">' +
        (L.longest ? '<li><span>Longest wait: ' + esc(r.fmtTitle(L.longest.movie)) + '</span><span>' + days(L.longest.leadDays) + '</span></li>' : '') +
        (L.shortest ? '<li><span>Most last-minute: ' + esc(r.fmtTitle(L.shortest.movie)) + '</span><span>' + days(L.shortest.leadDays) + '</span></li>' : '') +
        '<li><span>Same-day tickets</span><span>' + L.sameDay + '</span></li>' +
      '</ul>'));

    const co = r.coWatchers;
    out.push(card('', 'Your entourage',
      '<h2>' + (r.youBooked >= r.count / 2 ? 'You\'re the organizer.' : 'Your friends book, you show up.') + '</h2>' +
      '<div class="stats">' + stat(r.youBookedGroup, 'times you booked for the group') + stat(r.bookedForYou.reduce((a, [, n]) => a + n, 0), 'times a friend booked for you') +
      stat(r.biggest ? r.biggest.crew : 0, 'biggest crew') + stat(r.avgCrew.toFixed(1), 'average crew size') + '</div>' +
      (co.length ? '<p class="sub">MOST MOVIES TOGETHER</p><ul class="list">' + co.slice(0, 4).map(([n, c]) => '<li><span>' + esc(n) + '</span><span>' + plural(c, 'movie') + '</span></li>').join('') + '</ul>' : '') +
      (r.biggest && r.biggest.crew > 2 ? '<p class="mut">Biggest outing: ' + esc(r.fmtTitle(r.biggest.movie)) + ', ' + r.biggest.crew + ' of you.</p>' : '') +
      (r.bookedForYou.length ? '<p class="mut">Got you in: ' + esc(r.bookedForYou.slice(0, 4).map(([n, c]) => n + ' ' + c + '×').join(', ')) + '.</p>' : '')));

    const M = r.money;
    const ratio = M.alistPaid ? M.faceValue / M.alistPaid : 0;
    out.push(card('gold', 'The money',
      (M.alistPaid ? '<h2>A-List paid for itself <em>' + ratio.toFixed(1) + '×</em></h2>' : '<h2>' + money(M.faceValue) + ' of movies</h2>') +
      '<div class="stats">' + stat(money(M.faceValue), 'face value of your seats') + (M.alistPaid ? stat(money(M.alistPaid), 'A-List, ' + plural(M.alistMonths, 'month')) : stat(r.count, 'tickets')) +
      stat(M.premium, 'of ' + r.count + ' tickets at $20+') + stat(M.priciest ? money(M.priciest.price) : '-', 'priciest seat' + (M.priciest ? ': ' + r.fmtTitle(M.priciest.movie) : '')) + '</div>' +
      (M.food.length ? '<p class="lead">Concessions: ' + plural(M.food.length, 'order') + ', ' + money(M.foodTotal) + '. ' + esc([...new Set(M.food.map((o) => o.title))].length === 1 ? 'All ' + M.food[0].title.toLowerCase() + '. Consistent.' : '') + '</p>' : '<p class="lead">No concessions ordered in the app. Disciplined.</p>')));

    const qf = quizFell(r); if (qf) out.push(qf);
    if (r.fellThrough.length || r.cancelledOrders) {
      out.push(card('', 'Plans that fell through',
        '<h2>' + plural(r.fellThrough.length, 'movie') + ' you almost saw</h2>' +
        '<ul class="list">' + r.fellThrough.map((f) => '<li><span>' + esc(r.fmtTitle(f.movie)) + '</span><span>' + fmtDate(f.local) + '</span></li>').join('') + '</ul>' +
        '<p class="mut">' + plural(r.cancelledOrders, 'order') + ' cancelled or refunded in ' + year + ' in total.</p>'));
    }

    const qc = quizCrew(r); if (qc) out.push(qc);
    const crews = r.shows.filter((s) => s.crew > 1).sort((a, b) => b.crew - a.crew || a.local.date - b.local.date).slice(0, 5);
    if (crews.length) {
      out.push(card('', 'Biggest crews',
        '<h2>Your biggest outings</h2>' +
        '<p class="lead">' + crews[0].crew + ' of you for ' + esc(r.fmtTitle(crews[0].movie)) + '. Average crew this year: ' + r.avgCrew.toFixed(1) + '.</p>' +
        '<ol class="rank">' + crews.map((s, i) => '<li><span class="rk">' + (i + 1) + '</span><span class="rt"><b>' + esc(r.fmtTitle(s.movie)) + '</b><small>' + fmtDate(s.local) + ' · ' + esc(short(s.theatre)) + '</small></span><span class="rv">' + s.crew + '<small>people</small></span></li>').join('') + '</ol>' +
        '<p class="mut" style="font-size:14px">Counts groups you booked, plus tickets you bought for friends.</p>'));
    }

    const qr = quizRewatch(r); if (qr) out.push(qr);
    if (r.repeats.length) {
      out.push(card('', 'Rewatches',
        '<h2>You went back for more</h2>' +
        '<p class="lead">' + plural(r.repeats.length, 'movie') + ' seen more than once, ' + plural(r.repeats.reduce((a, [, n]) => a + n - 1, 0), 'extra trip') + ' in total.</p>' +
        '<ol class="rank">' + r.repeats.map(([t, n], i) => '<li><span class="rk">' + (i + 1) + '</span><span class="rt"><b>' + esc(r.fmtTitle(t)) + '</b><small>' + r.shows.filter((s) => s.movie === t).map((s) => fmtDate(s.local)).join(' · ') + '</small></span><span class="rv">' + n + '×<small>seen</small></span></li>').join('') + '</ol>'));
    }

    out.push(card('red', 'Fun facts',
      '<h2>Things you sat through</h2><div class="stats">' +
      stat(r.count * 12 < 60 ? r.count * 12 + ' sec' : (r.count * 12 / 60).toFixed(1) + ' min', 'of Nicole Kidman (12 seconds a show)') + stat(Math.round((r.count * 25) / 60) + ' h', 'of trailers and ads (about 25 min a show)') +
      stat(r.count * 2, 'A-Lister claps heard (two per pre-roll)') + stat(Math.round(r.minutes / r.count || 0) + ' min', 'average runtime') + '</div>'));

    const topCo = co.slice(0, 2).map(([n]) => n).join(' & ');
    out.push(card('red member', 'Share card',
      '<h2>' + esc(who + year) + '</h2><div class="share">' +
      '<div><div class="k">MOVIES</div><div class="v">' + r.count + '</div></div>' +
      '<div><div class="k">HOURS</div><div class="v">' + (r.minutes / 60).toFixed(1) + '</div></div>' +
      '<div><div class="k">HOME BASE</div><div class="v s">' + esc(short(top.name)) + '</div></div>' +
      '<div><div class="k">ROW</div><div class="v s">' + esc(r.rows[0] ? r.rows[0][0] : '-') + '</div></div>' +
      '<div><div class="k">PEAK SHOWTIME</div><div class="v s">' + hourLabel(r.topHour.h) + ', ' + esc(r.topWeekday.label) + '</div></div>' +
      '<div><div class="k">CREW</div><div class="v s">' + esc(topCo || 'Solo') + '</div></div></div>' +
      '<div class="rule"><p>' + (rep ? 'Most rewatched: ' + esc(r.fmtTitle(rep[0])) : 'No rewatches') + '</p></div>' +
      ''));

    const keep = keys ? out.filter((h) => keys.includes(/data-key="([\w-]+)"/.exec(h)[1])) : out;
    story.parts = keep;
    story.at = 0;
    cardsEl.innerHTML = '';
    revealMore();
  }
  /* ---------- Linear ticket-buying flow ---------- */
  const DAYS3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYNAME = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
  const hm = (min) => Math.floor(min / 60) + ' HR ' + (min % 60) + ' MIN';
  const timeLabel = (h, m) => (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? 'am' : 'pm');
  const STEPS = ['Theater', 'Showtime', 'Seats', 'Entourage', 'Checkout'];
  const SUMMARY = ['intro', 'q-year', 'year', 'q-planner', 'planner', 'q-fell', 'fell', 'q-crew', 'crew', 'q-rewatch', 'rewatch', 'fun', 'share'];
  const backIcon = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

  function pickYear(y) {
    state.year = y;
    state.r = S.compute(state.data, y);
    const r = state.r;
    const top = r.theatres[0];
    state.theatre = top.name;
    state.day = DAYS3.indexOf(r.topWeekday.label);
    state.time = null;
    state.seat = null;
    state.crew = new Set(r.coWatchers.slice(0, 3).map(([n]) => n));
    renderFeature();
  }
  $('ytabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pickYear(+b.dataset.y); go('v-movies'); } });

  /* Step 0: the feature presentation, plus the lineup of everything they saw. */
  function renderFeature() {
    const r = state.r;
    $('ytabs').innerHTML = '<span class="tab" role="tab" aria-selected="true">Now playing</span>';
    const who = r.self ? r.self + "'s " : 'Your ';
    const co = r.coWatchers.map(([n]) => n);
    const billing = 'UNOFFICIAL   ·   A YEAR IN FILM';
    const counts = new Map(), yearOf = new Map();
    for (const s of r.shows) { counts.set(s.movie, (counts.get(s.movie) || 0) + 1); if (!yearOf.has(s.movie)) yearOf.set(s.movie, s.local.year); }
    const lineup = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    $('feature').innerHTML =
      '<div class="feat">' +
        '<div class="poster p-red featp"><div class="p-bill">' + esc(billing) + '</div><div class="p-art"><div class="a-big"><span>' + r.count + '</span><small>' + (r.count === 1 ? 'MOVIE' : 'MOVIES') + '</small></div></div></div>' +
        '<div class="featinfo">' +
          '<p class="kick">Now playing</p>' +
          '<h2>' + esc(who + r.year) + '</h2>' +
          '<p class="dmeta">' + esc(hm(r.minutes)) + '<span>|</span>PG-13<span>|</span>DOCUMENTARY</p>' +
          '<p class="mut">One moviegoer, ' + plural(r.count, 'movie') + ', ' + plural(r.titles.length, 'different film') + '. Buy a ticket to your year: every step of checkout is one of your stats.</p>' +
          '<button class="btn red big go" type="button" id="get-tix">Get Tickets</button>' +
        '</div>' +
      '</div>' +
      '<section class="lineup" aria-labelledby="lu-h">' +
        '<h3 id="lu-h">Your ' + r.year + ' lineup</h3>' +
        '<p class="mut">' + (r.repeats.length ? 'You saw <b>' + esc(r.fmtTitle(r.repeats[0][0])) + '</b> ' + r.repeats[0][1] + ' times. ' : '') + 'Longest sit: ' + esc(r.fmtTitle(r.longestMovie.movie)) + ', ' + Math.floor(r.longestMovie.runtime / 60) + 'h ' + (r.longestMovie.runtime % 60) + 'm.</p>' +
        '<div class="lgrid">' + lineup.map(([t, n], i) => '<div class="ltile" data-t="' + esc(t) + '" data-y="' + yearOf.get(t) + '" style="--h:' + hue(t) + ';--i:' + i + '"><span>' + esc(r.fmtTitle(t)) + '</span>' + (n > 1 ? '<b>' + n + '×</b>' : '') + '</div>').join('') + '</div>' +
        '<p class="tmdb">Posters from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>' +
      '</section>';
    $('get-tix').addEventListener('click', () => openStep(1, 'fwd'));
    loadPosters($('feature'));
  }

  /* ---------- Posters from TMDB: cache first, then network, colored tile if neither ---------- */
  const TMDB = (window.AMCW_CONFIG || {}).tmdbToken;
  const IMG = 'https://image.tmdb.org/t/p/w342';
  const MISS_TTL = 864e5;
  let tmdbDown = false;
  const cleanTitle = (t) => t
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s+[-–]\s+.*\b(series|event|fest|festival|anniversary|screening|presents|marathon)\b.*$/i, '')
    .trim();
  const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function cacheGet(k) {
    try {
      const v = JSON.parse(localStorage.getItem('amcw-poster:' + k));
      if (!v) return undefined;
      if (v.p === '' && Date.now() - v.t > MISS_TTL) return undefined;
      return v.p;
    } catch (e) { return undefined; }
  }
  function cacheSet(k, p) { try { localStorage.setItem('amcw-poster:' + k, JSON.stringify({ p, t: Date.now() })); } catch (e) { /* storage full or blocked */ } }
  async function tmdbSearch(q, year) {
    const u = new URL('https://api.themoviedb.org/3/search/movie');
    u.searchParams.set('query', q);
    u.searchParams.set('include_adult', 'false');
    u.searchParams.set('language', 'en-US');
    if (year) u.searchParams.set('year', year);
    const res = await fetch(u, { headers: { Authorization: 'Bearer ' + TMDB, accept: 'application/json' } });
    if (res.status === 429 || res.status === 401) { tmdbDown = true; throw new Error('tmdb ' + res.status); }
    if (!res.ok) throw new Error('tmdb ' + res.status);
    return (await res.json()).results || [];
  }
  /* Dated searches only take an exact title match; the undated last try may take TMDB's best guess. */
  const pickHit = (list, q, loose) => { const withPoster = list.filter((x) => x.poster_path); return withPoster.find((x) => norm(x.title) === norm(q) || norm(x.original_title) === norm(q)) || (loose ? withPoster[0] : undefined); };
  async function posterFor(title, year) {
    const q = cleanTitle(title);
    const key = norm(q) + '|' + year;
    const cached = cacheGet(key);
    if (cached !== undefined) return cached;
    if (tmdbDown) return '';
    let hit = pickHit(await tmdbSearch(q, year), q);
    if (!hit) hit = pickHit(await tmdbSearch(q, year - 1), q);
    if (!hit) hit = pickHit(await tmdbSearch(q), q, true);
    const p = hit ? hit.poster_path : '';
    cacheSet(key, p);
    return p;
  }
  function showPoster(el, p) {
    const img = new Image();
    img.className = 'lposter';
    img.alt = '';
    img.decoding = 'async';
    img.onload = () => el.classList.add('has-img');
    img.onerror = () => img.remove();
    img.src = IMG + p;
    el.prepend(img);
  }
  async function loadPosters(root) {
    if (!TMDB) return;
    const tiles = [...root.querySelectorAll('.ltile[data-t]')];
    let next = 0;
    const worker = async () => {
      while (next < tiles.length) {
        const el = tiles[next++];
        try { const p = await posterFor(el.dataset.t, +el.dataset.y); if (p && el.isConnected) showPoster(el, p); }
        catch (e) { if (e instanceof TypeError) tmdbDown = true; /* offline or blocked: keep the colored tile */ }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  /* Steps 1–5 share a shell: back, title, progress, body, sticky continue. */
  function shell(n, title, sub, body, cta, note) {
    return '<header class="stephead"><button class="icon" type="button" data-act="back" aria-label="Back">' + backIcon + '</button>' +
      '<div class="sh-text"><p class="sh-step">Step ' + n + ' of ' + STEPS.length + ' · ' + esc(STEPS[n - 1]) + '</p><h1>' + esc(title) + '</h1>' + (sub ? '<p class="sh-sub">' + sub + '</p>' : '') + '</div></header>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + STEPS.length + '" aria-valuenow="' + n + '" aria-label="Checkout progress"><i style="--p:' + (n / STEPS.length) * 100 + '%"></i></div>' +
      '<div class="stepbody">' + body + '</div>' +
      '<footer class="stepfoot' + (note ? ' split' : '') + '">' + (note ? '<span class="fnote" id="fnote">' + note + '</span>' : '') + '<button class="btn ' + (n === STEPS.length ? 'red' : 'white') + (note ? '' : ' wide') + '" type="button" data-act="next">' + esc(cta) + '</button></footer>';
  }
  const callout = (big, text) => '<div class="callout"><b>' + big + '</b><span>' + text + '</span></div>';
  function addressOf(name) { const o = state.data.orders.find((x) => x.theatre === name && x.address); return o ? o.address : ''; }
  const audAt = (name) => { const t = state.r.theatres.find((x) => x.name === name); return t && t.auds[0] ? t.auds[0] : ['1', 0]; };

  function stepTheatre() {
    const r = state.r, top = r.theatres[0];
    const share = top.n / r.count;
    return shell(1, 'Choose a theater', null,
      callout(plural(top.n, 'visit') + ' to ' + esc(short(top.name)), Math.round(share * 100) + '% of your movies, ' + Math.round(top.minutes / 60) + ' hours in the dark. ' + (share >= 0.5 ? 'Basically your living room.' : 'Your home base.')) +
      mapSvg(r.theatres) +
      '<div class="tlist" role="radiogroup" aria-label="Theaters you visited">' + r.theatres.map((t, i) =>
        '<button class="trow" type="button" role="radio" data-th="' + esc(t.name) + '" aria-checked="' + (t.name === state.theatre) + '">' +
          '<span class="tn">' + (i + 1) + '.</span>' +
          '<svg class="star" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z" fill="' + (i === 0 ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.5"/></svg>' +
          '<span class="tt"><b>' + esc(t.name) + '</b><small>' + esc(addressOf(t.name)) + '</small></span>' +
          '<span class="tv">' + plural(t.n, 'visit') + '<small>' + (t.minutes / 60).toFixed(1) + ' h</small></span>' +
        '</button>').join('') + '</div>',
      'Continue');
  }

  function stepShowtime() {
    const r = state.r;
    const counts = new Map();
    for (const s of r.shows) { const k = s.local.hour * 60 + s.local.minute; counts.set(k, (counts.get(k) || 0) + 1); }
    const times = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).sort((a, b) => a[0] - b[0]);
    if (state.time == null) state.time = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const weekdayN = r.weekday.filter((d) => ['Mon', 'Tue', 'Wed', 'Thu'].includes(d.label)).reduce((a, d) => a + d.n, 0);
    const span = r.hours.slice(r.hours.findIndex((h) => h.n), r.hours.length - [...r.hours].reverse().findIndex((h) => h.n));
    return shell(2, 'Pick a showtime', esc(state.theatre),
      callout(esc(DAYNAME[r.topWeekday.label]) + 's at ' + hourLabel(r.topHour.h), weekdayN + ' of your ' + r.count + ' movies were Monday to Thursday. ' + r.topHour.n + ' started at ' + hourLabel(r.topHour.h) + '.') +
      '<div class="days" role="radiogroup" aria-label="Day of the week">' + r.weekday.map((d, i) =>
        '<button type="button" role="radio" data-day="' + i + '" aria-checked="' + (i === state.day) + '"><span>' + d.label + '</span><b>' + d.n + '</b></button>').join('') + '</div>' +
      '<p class="sub">Your usual showtimes</p>' +
      '<div class="times" role="radiogroup" aria-label="Showtime">' + times.map(([k, n]) =>
        '<button class="time" type="button" role="radio" data-t="' + k + '" aria-checked="' + (k === state.time) + '">' + timeLabel(Math.floor(k / 60), k % 60) + '<small>' + n + '×</small></button>').join('') + '</div>' +
      '<p class="sub">When the lights went down</p>' + vbars(span.map((h) => ({ label: hourLabel(h.h).replace('m', ''), n: h.n }))),
      'Continue');
  }

  function stepSeats() {
    const r = state.r;
    const [aud, audN] = audAt(state.theatre);
    const fa = r.auds[0];
    const when = DAYNAME[DAYS3[state.day]] + ' | ' + timeLabel(Math.floor(state.time / 60), state.time % 60);
    if (!r.seats.length) return shell(3, 'Choose your seats', esc(short(state.theatre)) + ' | ' + when, callout('No seats on record', 'Your orders didn\'t include seat numbers this year. Sit anywhere.'), 'Continue');
    const plan = seatPlan(r);
    if (!state.seat) state.seat = plan.fav;
    let g = '<div class="seatmap" style="grid-template-columns:18px repeat(' + plan.maxNum + ',minmax(0,1fr))">';
    plan.letters.forEach((L, ri) => {
      g += '<span class="sr">' + L + '</span>';
      for (let n = plan.maxNum; n >= 1; n--) {
        const k = L + n, c = plan.cnt.get(k) || 0;
        g += c
          ? '<button class="seat av" type="button" data-s="' + k + '" aria-pressed="' + (k === state.seat) + '" aria-label="Row ' + L + ' seat ' + n + ', you sat here ' + plural(c, 'time') + '" style="--d:' + (ri * 35 + n * 4) + 'ms"></button>'
          : '<span class="seat oc" style="--d:' + (ri * 35 + n * 4) + 'ms"></span>';
      }
    });
    g += '</div>';
    const fr = r.rows[0];
    return shell(3, 'Choose your seats', esc(short(state.theatre)) + ' | ' + when + ' | Aud ' + esc(aud),
      '<div class="callouts">' +
        callout('Row ' + esc(fr[0]), fr[1] + ' of the ' + r.seats.length + ' seats you booked were in row ' + esc(fr[0]) + '.') +
        callout('Aud ' + esc(fa.aud), plural(fa.n, 'movie') + ' in auditorium ' + esc(fa.aud) + ' at ' + esc(short(fa.theatre)) + '.') +
      '</div>' +
      '<div class="smap"><svg class="arc" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true"><path d="M8 34 Q200 -6 392 34" fill="none" stroke="#fff" stroke-width="3"/></svg><p class="scr">SCREEN</p>' + g + '</div>' +
      '<p class="spick" id="spick"></p>' +
      '<div class="smovies" id="smovies"></div>' +
      '<div class="slegend"><span><i class="seat av"></i>Sat here before</span><span><i class="seat sel"></i>Selected</span><span><i class="seat oc"></i>Never</span></div>',
      'Continue');
  }

  const resLabel = () => (state.crew.size + 1) + ' A-LIST RESERVATION' + (state.crew.size ? 'S' : '');
  function stepCrew() {
    const r = state.r;
    const got = new Map(r.bookedForYou);
    const gotTotal = r.bookedForYou.reduce((a, [, n]) => a + n, 0);
    const box = '<span class="cbox" aria-hidden="true"></span>';
    const star = (on) => '<svg class="cstar' + (on ? ' on' : '') + '" viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z" fill="' + (on ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    return shell(4, 'Select A-List Entourage Members', null,
      callout(r.youBooked >= r.count / 2 ? 'You\'re the organizer' : 'Your friends book, you show up', 'You booked for the group ' + plural(r.youBookedGroup, 'time') + '. Friends got you in ' + plural(gotTotal, 'time') + '.') +
      '<div class="elist" role="group" aria-label="Entourage members">' +
        '<div class="erow me">' + '<span class="cbox on" aria-hidden="true"></span><span class="et"><b>' + esc(r.self || 'You') + ' (Me)</b><i>Make this one of my AMC Stubs A-List movie reservations. See your savings at checkout.</i></span></div>' +
        r.coWatchers.map(([n, c], i) =>
          '<button class="erow" type="button" role="checkbox" data-n="' + esc(n) + '" aria-checked="' + state.crew.has(n) + '">' + box + star(i < 3) +
            '<span class="et"><b>' + esc(n) + '</b><small>' + plural(c, 'movie') + ' together' + (got.get(n) ? ' · <em>got you in ' + got.get(n) + '×</em>' : '') + '</small></span>' +
          '</button>').join('') +
      '</div>' +
      '<p class="note">Stars mark your top three. Counts only include groups you booked and the friend who booked for you: AMC doesn\'t show who else was in a friend\'s group.</p>',
      'Continue', resLabel());
  }

  function stepCheckout() {
    const r = state.r, M = r.money;
    const ratio = M.alistPaid ? M.faceValue / M.alistPaid : 0;
    const total = M.alistPaid + M.paidTickets + M.foodTotal;
    const foodName = M.food.length ? [...new Set(M.food.map((o) => o.title))].join(', ') : '';
    const line = (l, v, cls) => '<li class="' + (cls || '') + '"><span>' + l + '</span><span>' + v + '</span></li>';
    const L = r.lead;
    return shell(5, 'Order summary', esc(short(state.theatre)) + ' | ' + esc(DAYNAME[DAYS3[state.day]]) + ' | ' + timeLabel(Math.floor(state.time / 60), state.time % 60) + (state.seat ? ' | Seat ' + esc(state.seat) : ''),
      (M.alistPaid ? callout('A-List paid for itself ' + ratio.toFixed(1) + '×', money(M.faceValue) + ' of tickets for ' + money(M.alistPaid) + ' of membership.') : callout(money(M.faceValue) + ' of movies', 'Face value of every seat you sat in.')) +
      '<ul class="order">' +
        line('Your tickets (' + r.count + ')', money(M.faceValue)) +
        (M.savings ? line('AMC Stubs A-List Savings', '-' + money(M.savings), 'save') : '') +
        (M.waivedFees ? line('Waived Convenience Fees', '<s>' + money(M.waivedFees) + '</s>', 'save') : '') +
        (M.alistPaid ? line('A-List membership, ' + plural(M.alistMonths, 'month'), money(M.alistPaid)) : '') +
        (M.paidTickets ? line('Tickets you paid for (friends, non-A-List)', money(M.paidTickets)) : '') +
        (M.food.length ? line('Food &amp; Drinks: ' + esc(foodName) + ' ×' + M.food.length, money(M.foodTotal)) : '') +
        line('Total paid in ' + r.year, money(total), 'total') +
      '</ul>' +
      '',
      'Complete purchase');
  }

  const STEP_FNS = [null, stepTheatre, stepShowtime, stepSeats, stepCrew, stepCheckout];
  function openStep(n, dir) {
    state.step = n;
    $('v-step').innerHTML = STEP_FNS[n]();
    if (n === 3) updatePick();
    go('v-step', dir);
  }
  $('v-step').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const n = state.step;
    if (b.dataset.act === 'back') { if (n === 1) go('v-movies', 'back'); else openStep(n - 1, 'back'); return; }
    if (b.dataset.act === 'next') { if (n < STEPS.length) openStep(n + 1, 'fwd'); else showTicket(); return; }
    if (b.dataset.th) { state.theatre = b.dataset.th; select(b, '.trow'); }
    else if (b.dataset.day) { state.day = +b.dataset.day; select(b, '.days button'); }
    else if (b.dataset.t) { state.time = +b.dataset.t; select(b, '.time'); }
    else if (b.dataset.s) { state.seat = b.dataset.s; updatePick(); }
    else if (b.dataset.n) {
      const name = b.dataset.n;
      if (state.crew.has(name)) state.crew.delete(name); else state.crew.add(name);
      b.setAttribute('aria-checked', state.crew.has(name));
      if ($('fnote')) $('fnote').textContent = resLabel();
    }
  });
  function select(b, sel) { for (const x of $('v-step').querySelectorAll(sel)) x.setAttribute('aria-checked', x === b); }

  function seatPlan(r) {
    const seats = r.seats;
    const cnt = new Map(); for (const s of seats) { const k = s.row + s.num; cnt.set(k, (cnt.get(k) || 0) + 1); }
    const rows = [...new Set(seats.map((s) => s.row))].filter((x) => x.length === 1).sort();
    const letters = []; for (let c = 65; c <= rows[rows.length - 1].charCodeAt(0); c++) letters.push(String.fromCharCode(c));
    const maxNum = Math.max(...seats.map((s) => s.num));
    const favRow = r.rows[0][0];
    let fav = null, best = 0;
    for (const [k, n] of cnt) if (n > best || (n === best && k[0] === favRow && fav && fav[0] !== favRow)) { fav = k; best = n; }
    return { cnt, letters, maxNum, fav };
  }
  function updatePick() {
    const s = state.seat, el = $('spick');
    if (!el) return;
    for (const b of $('v-step').querySelectorAll('.seat.av')) b.setAttribute('aria-pressed', b.dataset.s === s);
    const n = s ? state.r.seats.filter((x) => x.row + x.num === s).length : 0;
    el.textContent = s ? 'Row ' + s[0] + ', seat ' + s.slice(1) + ': you sat here ' + plural(n, 'time') + '. Tap any lit seat to change.' : '';
    const box = $('smovies');
    if (!box) return;
    const r = state.r;
    const shows = s ? r.shows.filter((x) => x.seats.includes(s)) : [];
    box.innerHTML = shows.length ? '<p class="sub">What you saw from here</p><div class="smrow">' + shows.map((x, i) =>
      '<div class="smv">' + tile(x.movie, x.local.year, i, r) + '<b>' + esc(r.fmtTitle(x.movie)) + '</b><small>' + fmtDate(x.local) + ' · ' + esc(short(x.theatre)) + '</small></div>').join('') + '</div>' : '';
    loadPosters(box);
  }

  function showTicket() {
    const r = state.r;
    const [aud] = audAt(state.theatre);
    const crew = [...state.crew];
    const L = $('ticket');
    const owner = r.selfFull ? r.selfFull.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()) : 'You';
    L.innerHTML =
      '<div class="tdim"></div>' +
      '<div class="tk" role="dialog" aria-modal="true" aria-label="Your ticket">' +
        '<div class="tk-main">' +
          '<p class="tk-admit">ADMIT ' + (crew.length + 1) + '</p>' +
          '<h2>' + esc((r.self ? r.self + "'s " : 'Your ') + r.year) + '</h2>' +
          '<dl><div><dt>Theater</dt><dd>' + esc(short(state.theatre)) + '</dd></div>' +
          '<div><dt>Aud</dt><dd>' + esc(aud) + '</dd></div><div><dt>Seat</dt><dd>' + esc(state.seat || 'Any') + '</dd></div>' +
          '<div><dt>' + esc(DAYS3[state.day]) + '</dt><dd>' + timeLabel(Math.floor(state.time / 60), state.time % 60) + '</dd></div></dl>' +
          '<p class="tk-gold">A-List Entourage Order<br>' + esc(owner) + (crew.length ? ' + ' + esc(crew.join(', ')) : '') + '</p>' +
        '</div>' +
        '<div class="tk-stub"><span>ADMIT ONE</span><i class="code"></i></div>' +
      '</div>' +
      '<p class="tk-msg">Purchase complete. Enjoy the show.</p>' +
      '<button class="btn white tk-go" type="button">Enter theater</button>';
    L.hidden = false;
    L.classList.remove('torn', 'dark');
    void L.offsetWidth;
    L.classList.add('show');
    const goBtn = L.querySelector('.tk-go');
    goBtn.focus({ preventScroll: true });
    goBtn.addEventListener('click', () => {
      if (reduced()) { L.hidden = true; startStory(); return; }
      L.classList.add('torn');
      setTimeout(() => L.classList.add('dark'), 450);
      setTimeout(startStory, 1100);
      setTimeout(() => { L.hidden = true; L.classList.remove('show', 'torn', 'dark'); }, 1500);
    }, { once: true });
  }

  function startStory() {
    $('story-title').textContent = 'Your recap';
    renderStory(state.r, SUMMARY);
    go('v-story', 'fwd');
    requestAnimationFrame(() => { cardsEl.scrollTop = 0; updatePos(); cardsEl.focus({ preventScroll: true }); });
  }
}
