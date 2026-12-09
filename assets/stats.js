/* AMC Wrapped: turns the exporter's JSON into stats. Pure functions, no DOM. */
(function (root) {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const count = (arr, f) => { const m = new Map(); for (const x of arr) { const k = f(x); if (k == null) continue; m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const qty = (o) => parseInt(o.tickets, 10) || 1;
  const hasSavings = (o) => (o.items || []).some((i) => /Savings/i.test(i.label));
  const titleCase = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

  function orderStatus(o) {
    if ((o.refundedTickets || 0) >= qty(o)) return 'refunded';
    if (!(o.seats || []).length && !hasSavings(o)) return 'noticket';
    return 'ok';
  }

  /* Showtime in the theatre's own clock, from the page's text ("Friday, November 20" / "at 6:30pm"). */
  function localShow(o) {
    const d = /(\w+), (\w+) (\d+)/.exec(o.showDateText || '');
    const t = /(\d+):(\d+)\s*(am|pm)/i.exec(o.showTimeText || '');
    const utc = new Date(o.start);
    if (!d || !t || isNaN(utc)) return null;
    const month = MONTHS.indexOf(d[2]);
    let year = utc.getUTCFullYear();
    if (month === 11 && utc.getUTCMonth() === 0) year -= 1;
    let hour = parseInt(t[1], 10) % 12;
    if (/pm/i.test(t[3])) hour += 12;
    return { year, month, day: +d[3], weekday: DAYS.indexOf(d[1]), hour, minute: +t[2], date: new Date(Date.UTC(year, month, +d[3])) };
  }

  function unitPrice(o) {
    const it = (o.items || []).find((i) => /Ticket/i.test(i.label) && i.amount > 0);
    if (!it) return null;
    const n = /\((\d+)\)/.exec(it.label);
    return Math.round((it.amount / (n ? +n[1] : 1)) * 100) / 100;
  }

  function findSelf(movies) {
    /* Only the account owner sees a full party list, so the owner is the organizer of multi-person parties. */
    const top = count(movies.filter((o) => (o.party || []).length > 1), (o) => o.organizer)[0];
    return top ? top[0] : null;
  }

  function nameMaker(names) {
    const firsts = count(names, (n) => titleCase(n).split(' ')[0]);
    const dup = new Set(firsts.filter(([, c]) => c > 1).map(([f]) => f));
    return (n) => {
      const parts = titleCase(n).split(' ');
      return dup.has(parts[0]) && parts[1] ? parts[0] + ' ' + parts[1][0] + '.' : parts[0];
    };
  }

  function years(data, now = new Date()) {
    const ys = new Set();
    for (const o of data.orders || []) if (o.kind === 'movie') { const l = localShow(o); if (l && new Date(o.start) < now) ys.add(l.year); }
    return [...ys].sort((a, b) => b - a);
  }

  function compute(data, year, now = new Date()) {
    const orders = data.orders || [];
    const movies = orders.filter((o) => o.kind === 'movie' && o.start);
    const self = findSelf(movies);

    /* Group orders into showings: same movie + same start time. */
    const byShow = new Map();
    for (const o of movies) {
      const k = o.movie + '|' + o.start;
      if (!byShow.has(k)) byShow.set(k, []);
      byShow.get(k).push(o);
    }
    const shows = [];
    const fellThrough = [];
    let cancelledOrders = 0, savings = 0, waivedFees = 0;
    for (const list of byShow.values()) {
      const local = localShow(list[0]);
      if (!local || local.year !== year || new Date(list[0].start) > now) continue;
      const live = list.filter((o) => orderStatus(o) === 'ok');
      cancelledOrders += list.length - live.length;
      const base = list[0];
      if (!live.length) { fellThrough.push({ movie: base.movie, local, theatre: base.theatre }); continue; }
      for (const o of live) for (const it of o.items || []) {
        if (/Savings/i.test(it.label)) savings += Math.abs(it.amount || 0);
        else if (/Waived/i.test(it.label)) waivedFees += Math.abs(it.amount || 0);
      }
      const organizers = live.map((o) => o.organizer).filter(Boolean);
      const bookedBy = organizers.includes(self) || !organizers.length ? self : organizers[0];
      const people = new Set();
      for (const o of live) { for (const p of o.party || []) people.add(p.name); if (o.organizer) people.add(o.organizer); }
      people.delete(self);
      const crew = Math.max(1, ...live.map((o) => (o.party || []).length), ...live.map((o) => qty(o) - (o.refundedTickets || 0)));
      const purchased = new Date(Math.min(...live.map((o) => Date.parse(o.purchased + 'T00:00:00Z'))));
      shows.push({
        movie: base.movie, runtime: base.runtimeMin || 0, rating: base.rating, theatre: base.theatre,
        auditorium: base.auditorium, lat: base.lat, lon: base.lon, local,
        seats: [...new Set(live.flatMap((o) => o.seats || []))],
        bookedBy, people: [...people], crew,
        price: live.map(unitPrice).find((p) => p != null),
        leadDays: Math.round((local.date - purchased) / 864e5),
        paid: live.reduce((s, o) => s + (o.total || 0), 0)
      });
    }
    shows.sort((a, b) => a.local.date - b.local.date || a.local.hour - b.local.hour);

    const nameOf = nameMaker([...new Set(shows.flatMap((s) => s.people.concat(s.bookedBy || [])))]);
    const minutes = shows.reduce((s, x) => s + x.runtime, 0);

    const theatres = count(shows, (s) => s.theatre).map(([name, n]) => {
      const ss = shows.filter((s) => s.theatre === name);
      return { name, n, minutes: ss.reduce((a, s) => a + s.runtime, 0), lat: ss[0].lat, lon: ss[0].lon, auds: count(ss, (s) => s.auditorium) };
    });
    const auds = count(shows, (s) => s.theatre + '|' + s.auditorium).map(([k, n]) => { const [t, a] = k.split('|'); return { theatre: t, aud: a, n }; });

    const seats = shows.flatMap((s) => s.seats).map((x) => /^([A-Z]+)(\d+)$/.exec(x)).filter(Boolean).map((m) => ({ row: m[1], num: +m[2] }));
    const rows = count(seats, (s) => s.row);
    const nums = count(seats, (s) => s.num);

    const weekday = DAYS.map((d, i) => ({ label: d.slice(0, 3), n: shows.filter((s) => s.local.weekday === i).length }));
    const hours = [];
    for (let h = 10; h <= 23; h++) hours.push({ h, n: shows.filter((s) => s.local.hour === h).length });
    const months = MONTHS.map((m, i) => ({ label: m.slice(0, 3), n: shows.filter((s) => s.local.month === i).length }));

    const leads = shows.map((s) => s.leadDays).filter((d) => d >= 0).sort((a, b) => a - b);
    const longest = shows.reduce((a, s) => (!a || s.leadDays > a.leadDays ? s : a), null);
    const shortest = shows.filter((s) => s.leadDays >= 0).reduce((a, s) => (!a || s.leadDays <= a.leadDays ? s : a), null);

    const youBooked = shows.filter((s) => s.bookedBy === self);
    const bookedForYou = count(shows.filter((s) => s.bookedBy && s.bookedBy !== self), (s) => nameOf(s.bookedBy));
    const coWatchers = count(shows.flatMap((s) => s.people.map(nameOf)), (n) => n);
    const biggest = shows.reduce((a, s) => (!a || s.crew > a.crew ? s : a), null);

    const repeats = count(shows, (s) => s.movie).filter(([, n]) => n > 1);
    const titles = [...new Set(shows.map((s) => s.movie))];

    const inYear = (o) => o.purchased && +o.purchased.slice(0, 4) === year;
    const alist = orders.filter((o) => o.kind === 'other' && /A-List/i.test(o.title || '') && inYear(o));
    const alistPaid = alist.reduce((s, o) => s + (o.total || 0), 0);
    const faceValue = shows.reduce((s, x) => s + (x.price || 0), 0);
    const premium = shows.filter((s) => (s.price || 0) >= 20).length;
    const food = orders.filter((o) => o.kind === 'food' && inYear(o));
    const priciest = shows.reduce((a, s) => (!a || (s.price || 0) > (a.price || 0) ? s : a), null);

    const fmtTitle = (t) => t.replace(/\s*\([A-Z0-9]+\)\s*$/, '');

    return {
      year, self: self ? nameOf(self) : null, selfFull: self,
      shows, count: shows.length, minutes, titles, repeats,
      longestMovie: shows.reduce((a, s) => (!a || s.runtime > a.runtime ? s : a), null),
      theatres, auds, rows, nums, seats,
      weekday, hours, months,
      topWeekday: weekday.reduce((a, d) => (d.n > a.n ? d : a)),
      topHour: hours.reduce((a, h) => (h.n > a.n ? h : a)),
      topMonth: months.reduce((a, m) => (m.n > a.n ? m : a)),
      lead: { median: leads.length ? leads[Math.floor(leads.length / 2)] : null, mean: leads.length ? leads.reduce((a, d) => a + d, 0) / leads.length : null, sameDay: leads.filter((d) => d === 0).length, longest, shortest },
      youBooked: youBooked.length, youBookedGroup: youBooked.filter((s) => s.crew > 1).length,
      bookedForYou, coWatchers, biggest, solo: shows.filter((s) => s.crew === 1 && !s.people.length).length,
      avgCrew: shows.length ? shows.reduce((a, s) => a + s.crew, 0) / shows.length : 0,
      money: { alistPaid, alistMonths: alist.length, faceValue, premium, food, foodTotal: food.reduce((s, o) => s + (o.total || 0), 0), priciest, savings, waivedFees, paidTickets: shows.reduce((a, s) => a + s.paid, 0) },
      fellThrough, cancelledOrders,
      claps: shows.reduce((a, s) => a + s.crew, 0),
      fmtTitle, nameOf
    };
  }

  const api = { compute, years, orderStatus, localShow };
  if (typeof module !== 'undefined') module.exports = api; else root.AMCW = api;
})(typeof window !== 'undefined' ? window : globalThis);
