(async () => {
  const VERSION = '0.4.0';
  const SITE_URL = '__SITE_URL__';
  /* Wrapped year: this year from July on, last year until then. AMC's history filter takes "1y" (past 12 months)
     or a past calendar year by number, so "1y" covers this year so far and a number covers last year in full. */
  const NOW = new Date();
  const WRAP_YEAR = NOW.getMonth() >= 6 ? NOW.getFullYear() : NOW.getFullYear() - 1;
  const RANGE = WRAP_YEAR === NOW.getFullYear() ? '1y' : String(WRAP_YEAR);
  const DELAY_MS = 800;
  const MAX_PAGES = 40;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- RSC extraction ---------- */
  function extractRsc(html) {
    let out = '';
    const re = /self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g;
    let m;
    while ((m = re.exec(html))) {
      try {
        const a = JSON.parse(m[1]);
        if (a[0] === 1 && typeof a[1] === 'string') out += a[1];
      } catch (e) { /* skip */ }
    }
    return out;
  }

  function parseRows(text) {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const b = enc.encode(text);
    const n = b.length;
    const rows = {};
    const isHex = (c) => (c >= 48 && c <= 57) || (c >= 97 && c <= 102);
    let i = 0;
    while (i < n) {
      let k = i;
      while (k < n && isHex(b[k])) k++;
      if (k === i || b[k] !== 58) {
        const j = b.indexOf(10, i);
        i = j < 0 ? n : j + 1;
        continue;
      }
      const key = dec.decode(b.subarray(i, k));
      i = k + 1;
      if (b[i] === 84) {
        let c = i + 1;
        while (c < n && b[c] !== 44) c++;
        const len = parseInt(dec.decode(b.subarray(i + 1, c)), 16);
        i = c + 1;
        rows[key] = dec.decode(b.subarray(i, i + len));
        i += len;
        continue;
      }
      let j = b.indexOf(10, i);
      if (j < 0) j = n;
      const line = dec.decode(b.subarray(i, j));
      i = j + 1;
      try { rows[key] = JSON.parse(line); } catch (e) { rows[key] = null; }
    }
    return rows;
  }

  const REF = /^\$[LQ@WK]?([0-9a-f]+)$/;

  function flatten(node, rows, out, seen) {
    if (typeof node === 'string') {
      if (node.startsWith('$$')) { out.push(node.slice(1)); return; }
      const m = REF.exec(node);
      if (m) {
        if (m[1] in rows && !seen.has(m[1])) {
          const s2 = new Set(seen); s2.add(m[1]);
          flatten(rows[m[1]], rows, out, s2);
        }
        return;
      }
      if (!node.startsWith('$')) out.push(node);
      return;
    }
    if (typeof node === 'number') { out.push(String(node)); return; }
    if (Array.isArray(node)) {
      if (node.length === 4 && node[0] === '$' && node[3] && typeof node[3] === 'object') {
        if (['svg', 'path', 'script', 'style', 'link', 'meta'].includes(node[1])) return;
        const p = node[3];
        for (const a of ['alt', 'aria-label', 'href']) {
          let v = p[a];
          if (typeof v === 'string' && REF.test(v)) v = rows[REF.exec(v)[1]];
          if (typeof v === 'string' && !v.startsWith('$')) out.push('[' + a + '] ' + v);
        }
        if ('children' in p) flatten(p.children, rows, out, seen);
        for (const [kk, v] of Object.entries(p)) {
          if (kk !== 'children' && kk !== 'className' && kk !== 'style' && v && typeof v === 'object') flatten(v, rows, out, seen);
        }
        return;
      }
      for (const x of node) flatten(x, rows, out, seen);
      return;
    }
    if (node && typeof node === 'object') {
      for (const v of Object.values(node)) flatten(v, rows, out, seen);
    }
  }

  function findPager(rows, afterKey) {
    let found = null;
    const walk = (v) => {
      if (found || !v || typeof v !== 'object') return;
      if (!Array.isArray(v) && v.searchParamKeys && v.searchParamKeys.after === afterKey) { found = v; return; }
      for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x);
    };
    for (const r of Object.values(rows)) walk(r);
    return found;
  }

  /* ---------- order parsing ---------- */
  const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
  const DATE_RE = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/;
  const MONEY_RE = /^-?\$[\d,]+\.\d{2}$/;
  const RUNTIME_RE = /^(\d+) HR (\d+) MIN$/;
  const money = (s) => (s && MONEY_RE.test(s) ? Number(s.replace(/[$,]/g, '')) : null);
  const scrub = (s) => s.replace(/\(\*+\d+\)/g, '(card)');

  function isoDate(s) {
    const m = DATE_RE.exec(s);
    return m[3] + '-' + String(MONTHS[m[1]]).padStart(2, '0') + '-' + m[2].padStart(2, '0');
  }
  function calTime(s) {
    return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) + 'T' + s.slice(9, 11) + ':' + s.slice(11, 13) + ':' + s.slice(13, 15) + 'Z';
  }

  function parseOrders(lines) {
    const L = lines.map((s) => s.trim()).filter((s) => s && s !== '[aria-label]' && s !== '[alt]');
    const starts = [];
    L.forEach((s, i) => { if (DATE_RE.test(s)) starts.push(i); });
    let end = L.findIndex((s) => s === 'history-before');
    if (end < 0) end = L.length;
    const bounds = starts.filter((i) => i < end).concat([end]);
    const orders = [];
    for (let s = 0; s < bounds.length - 1; s++) {
      const b = L.slice(bounds[s], bounds[s + 1]);
      const after = (key, n = 1) => { const i = b.indexOf(key); return i >= 0 && i + n < b.length ? b[i + n] : null; };
      const od = b.lastIndexOf('Order Details');
      const items = [];
      for (let i = od >= 0 ? od + 1 : 0; i < b.length - 1; i++) {
        if (MONEY_RE.test(b[i + 1]) && !MONEY_RE.test(b[i]) && !b[i].startsWith('[')) items.push({ label: scrub(b[i]), amount: money(b[i + 1]) });
      }
      const pd = b.indexOf('Payment Details');
      const pay = pd >= 0 && !MONEY_RE.test(b[pd + 1]) ? scrub(b[pd + 1]) : null;
      const rf = b.indexOf('Tickets Refund');
      const rfm = rf >= 0 ? /^(\d+) /.exec(b[rf + 1] || '') : null;
      const o = { purchased: isoDate(b[0]), items, paymentMethod: pay, refundedTickets: rfm ? Number(rfm[1]) : 0, refundAmount: rf >= 0 ? money(b[rf + 2]) : 0 };
      const rtIdx = b.findIndex((x) => RUNTIME_RE.test(x));
      if (b.includes('Ticket Confirmation #:') && rtIdx > 0) {
        const rt = RUNTIME_RE.exec(b[rtIdx]);
        o.kind = 'movie';
        o.movie = b[rtIdx - 1];
        o.runtimeMin = Number(rt[1]) * 60 + Number(rt[2]);
        const rating = b.find((x) => x.startsWith('[aria-label] MPAA Rating:'));
        o.rating = rating ? rating.split(': ')[1] : null;
        o.confirmation = after('Ticket Confirmation #:');
        o.tickets = after('Tickets');
        o.auditorium = b.includes('Auditorium') ? after('Auditorium') : null;
        o.seats = b.includes('Seats') ? after('Seats').split(/,\s*/) : [];
        o.theatre = after('Theatre');
        o.address = b.find((x) => /, [A-Za-z .]+ \d{5}$/.test(x) && !x.startsWith('[')) || null;
        const map = b.find((x) => x.includes('bing.com/maps'));
        const ll = map && /cp=([\d.-]+)~([\d.-]+)/.exec(map);
        o.lat = ll ? Number(ll[1]) : null;
        o.lon = ll ? Number(ll[2]) : null;
        const cal = b.find((x) => x.includes('calendar.google.com'));
        const dm = cal && /dates=(\d{8}T\d{6}Z)\/(\d{8}T\d{6}Z)/.exec(cal);
        o.start = dm ? calTime(dm[1]) : null;
        o.end = dm ? calTime(dm[2]) : null;
        o.showDateText = after('Date');
        o.showTimeText = after('Date', 2);
        const party = [];
        b.forEach((x, i) => { if (x === '(Organizer)' || x === '(Entourage)') party.push({ name: b[i - 1], role: x.slice(1, -1).toLowerCase() }); });
        o.party = party;
        const org = b.find((x) => x.startsWith('Organized by '));
        const orgP = party.find((p) => p.role === 'organizer');
        o.organizer = org ? org.slice(13) : (orgP ? orgP.name : null);
        o.entourageOrder = b.includes('A-List Entourage Order');
        o.total = money(after('Total'));
        o.refunded = b.some((x) => x.startsWith('REFUND '));
        const still = b.find((x) => /movies\/\d+\/\d+\//.test(x));
        o.movieId = still ? /movies\/\d+\/(\d+)\//.exec(still)[1] : null;
      } else if (b.includes('Food & Drinks Confirmation #:')) {
        o.kind = 'food';
        o.title = b[1];
        o.confirmation = after('Food & Drinks Confirmation #:');
        o.total = money(after('Total'));
      } else {
        o.kind = 'other';
        o.title = b[1];
        o.total = money(after('Total')) ?? (items[0] ? items[0].amount : null);
      }
      orders.push(o);
    }
    return orders;
  }

  function parsePage(html) {
    const rsc = extractRsc(html);
    const rows = parseRows(rsc);
    const lines = [];
    flatten(rows['0'], rows, lines, new Set());
    return { orders: parseOrders(lines), pager: findPager(rows, 'history-after') };
  }

  const api = { extractRsc, parseRows, flatten, parseOrders, parsePage, VERSION };
  if (globalThis.__AMCX_TEST) { globalThis.__AMCX = api; return; }

  /* ---------- UI ---------- */
  const old = document.getElementById('amcx-panel');
  if (old) old.remove();
  const panel = document.createElement('div');
  panel.id = 'amcx-panel';
  panel.style.cssText = 'position:fixed;top:16px;right:16px;left:auto;z-index:2147483647;width:min(360px,calc(100vw - 32px));box-sizing:border-box;padding:20px;border-radius:16px;background:#151922;color:#f4f1ea;font:15px/1.4 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5)';
  const title = document.createElement('div');
  title.style.cssText = 'font-weight:700;font-size:17px;margin-bottom:8px';
  title.textContent = 'AMC Wrapped exporter v' + VERSION;
  const status = document.createElement('div');
  const btns = document.createElement('div');
  btns.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:14px';
  panel.append(title, status, btns);
  document.body.append(panel);
  const say = (t) => { status.textContent = t; };
  const button = (label, fn, primary) => {
    const el = document.createElement('button');
    el.textContent = label;
    el.style.cssText = 'min-height:44px;padding:0 16px;border-radius:22px;border:0;font:600 15px system-ui,sans-serif;cursor:pointer;' + (primary ? 'background:#f2b84b;color:#141413' : 'background:#2a303c;color:#f4f1ea');
    el.onclick = fn;
    btns.append(el);
    return el;
  };
  button('Close', () => panel.remove());

  if (!/(^|\.)amctheatres\.com$/.test(location.hostname)) {
    say('Open amctheatres.com, sign in, then run this again.');
    return;
  }

  const all = [];
  const seen = new Set();
  let cursor = null;
  let pages = 0;
  try {
    while (pages < MAX_PAGES) {
      say('Reading order history, page ' + (pages + 1) + '…');
      let url = '/my-amc/history?history-range=' + RANGE;
      if (cursor) url += '&history-after=' + encodeURIComponent(cursor);
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error('AMC returned ' + res.status + ' on page ' + (pages + 1));
      if (/sign-?in|login/i.test(new URL(res.url).pathname)) throw new Error('Not signed in. Sign in to amctheatres.com and run this again.');
      const { orders, pager } = parsePage(await res.text());
      pages++;
      let fresh = 0;
      for (const o of orders) {
        const key = o.kind + '|' + (o.confirmation || '') + '|' + o.purchased + '|' + (o.movie || o.title) + '|' + (o.total ?? '');
        if (!seen.has(key)) { seen.add(key); all.push(o); fresh++; }
      }
      if (pages === 1 && !orders.length && !pager) throw new Error('No order history found. Are you signed in?');
      if (!pager || !pager.hasNextPage || !pager.endCursor || !fresh) break;
      cursor = pager.endCursor;
      await sleep(DELAY_MS);
    }
  } catch (e) {
    say('Stopped: ' + e.message + (all.length ? ' (' + all.length + ' orders read so far)' : ''));
    if (!all.length) return;
  }

  const movies = all.filter((o) => o.kind === 'movie');
  const dates = all.map((o) => o.purchased).sort();
  const data = { exporter: 'amc-wrapped', version: VERSION, exportedAt: new Date().toISOString(), year: WRAP_YEAR, range: RANGE, pages, orders: all };
  const json = JSON.stringify(data, null, 1);
  say('Done. Read ' + pages + ' page' + (pages === 1 ? '' : 's') + ': ' + all.length + ' orders, ' + movies.length + ' of them movie tickets, from ' + dates[0] + ' to ' + dates[dates.length - 1] + '.');
  if (/^https:\/\//.test(SITE_URL)) {
    button('Open my Wrapped', () => {
      const origin = new URL(SITE_URL).origin;
      const w = window.open(SITE_URL + '#from-amc', '_blank');
      if (!w) { say('Your browser blocked the new tab. Use Download JSON instead.'); return; }
      const onMsg = (e) => {
        if (e.origin !== origin || !e.data || e.data.type !== 'amcw-ready') return;
        w.postMessage({ type: 'amcw-data', payload: data }, origin);
        window.removeEventListener('message', onMsg);
        say('Sent to AMC Wrapped. Check the new tab.');
      };
      window.addEventListener('message', onMsg);
      say('Opening AMC Wrapped…');
    }, true);
  }
  button('Download JSON', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = 'amc-history-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.append(a);
    a.click();
    a.remove();
  }, !/^https:\/\//.test(SITE_URL));
  button('Copy JSON', async () => {
    try { await navigator.clipboard.writeText(json); say('Copied ' + all.length + ' orders to the clipboard.'); }
    catch (e) { say('Copy was blocked here. Use Download JSON instead.'); }
  });
})();
