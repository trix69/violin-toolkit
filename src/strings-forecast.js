(function (root) {
  /* String Tracker forecast (Trix, 2026-12-05): pure functions, no DOM and no storage, so node:test can run
     them (tools/unit/strings-forecast.test.js). Dates are local calendar days written 'YYYY-MM-DD'; day
     counts come from the calendar date, never from hours elapsed, so a daylight-saving change can't make a
     day 23 or 25 hours long here. Sessions carry startedAt (ms) and durationMinutes. */
  var STRINGS = ['G', 'D', 'A', 'E'];   /* left to right as on the violin (Trix) */
  function pad(n) { return ('0' + n).slice(-2); }
  function key(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }   /* a Date or ms -> its local day */
  function dayOf(t) { return key(new Date(t)); }
  function parse(k) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k || ''); return m ? [+m[1], +m[2] - 1, +m[3]] : null; }
  function serial(k) { var p = parse(k); return p ? Math.round(Date.UTC(p[0], p[1], p[2]) / 864e5) : NaN; }   /* whole days since 1970 for a calendar day */
  function fromSerial(n) { var d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(k, n) { return fromSerial(serial(k) + n); }
  function diffDays(a, b) { return serial(b) - serial(a); }   /* b - a in calendar days */
  function addMonths(k, n) {   /* 31 Aug + 6 months = 28 (or 29) Feb: the day is kept, or the month's last day */
    var p = parse(k), y = p[0], m = p[1] + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return y + '-' + pad(m + 1) + '-' + pad(Math.min(p[2], last));
  }
  /* Lifespan by string type (Trix, 1.59): the type sets the shortest and longest life, practice picks where in it:
     synthetic 3-6 months, steel 6-12, gut 1-3. Practice uses the 120-300 hour
     rule (hours of playing a set lasts: synthetic 150, steel 250, gut 60), so little practice reaches the longest
     time, a lot the shortest. The E string, thin steel in any set, wears about twice as fast: half of everything.
     A type not known counts as steel (Trix: the usual beginner / school strings). */
  var CORE = { synthetic: { min: 3, max: 6, hours: 150 }, steel: { min: 6, max: 12, hours: 250 }, gut: { min: 1, max: 3, hours: 60 } };
  var MONTH = 365.25 / 12;
  function profile(core, st) {
    var c = CORE[core] || CORE.steel, k = st === 'E' ? 0.5 : 1;
    return { core: CORE[core] ? core : 'steel', minDays: Math.round(c.min * k * MONTH), maxDays: Math.round(c.max * k * MONTH), hours: c.hours * k };
  }
  var DEF = { typicalMinutesPerDay: 20 };
  function clamp(v, lo, hi, d) { v = +v; return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
  function settings(s) { s = s || {}; return { typicalMinutesPerDay: clamp(s.typicalMinutesPerDay, 1, 600, DEF.typicalMinutesPerDay) }; }
  /* average practice minutes a day over the 28 days up to today; under 7 days of history (counted from the
     first session ever logged) the typical figure from Settings stands in */
  function avgPerDay(sessions, today, typical) {
    var first = null, sum = 0, from = addDays(today, -27);
    (sessions || []).forEach(function (s) {
      var d = dayOf(s.startedAt);
      if (d > today) return;
      if (first === null || d < first) first = d;
      if (d >= from) sum += +s.durationMinutes || 0;
    });
    var hist = first === null ? 0 : diffDays(first, today) + 1;
    return hist < 7 ? { minutes: typical, fromHistory: false } : { minutes: sum / 28, fromHistory: true };
  }
  /* the strings on now: for each of G D A E, the newest install holding it (by date, then by the order logged) */
  function current(installs, instrumentId) {
    var mine = (installs || []).filter(function (i) { return i.instrumentId === instrumentId; });
    var byString = {};
    STRINGS.forEach(function (st) {
      var best = null;
      mine.forEach(function (i, n) {
        if ((i.strings || STRINGS).indexOf(st) < 0) return;
        if (!best || i.installedAt > best.i.installedAt || (i.installedAt === best.i.installedAt && n > best.n)) best = { i: i, n: n };
      });
      if (best) byString[st] = best.i;
    });
    return byString;
  }
  /* one string: hours since its day (all of that day's practice counts for the new strings, Trix 2026-12-05), wear, due */
  function one(inst, sessions, avg, P, today) {
    var mins = 0;
    (sessions || []).forEach(function (s) { var d = dayOf(s.startedAt); if (d >= inst.installedAt && d <= today) mins += +s.durationMinutes || 0; });
    var hoursUsed = mins / 60, age = Math.max(0, diffDays(inst.installedAt, today));
    var dueByAge = addDays(inst.installedAt, P.maxDays), earliest = addDays(inst.installedAt, P.minDays);
    var left = P.hours - hoursUsed, dueByHours = null;
    if (left <= 0) dueByHours = today;
    else if (avg > 0) dueByHours = addDays(today, Math.ceil(left / (avg / 60)));
    /* the hours forecast, held between the shortest and the longest time (no practice: the longest) */
    var dueDate = dueByHours === null || dueByHours > dueByAge ? dueByAge : dueByHours < earliest ? earliest : dueByHours;
    var span = diffDays(inst.installedAt, dueDate), wear = span > 0 ? age / span : 1;   /* how far along the way to the due date */
    return { install: inst, core: P.core, hoursUsed: hoursUsed, daysOn: age, dueByHours: dueByHours, dueByAge: dueByAge, earliest: earliest, dueDate: dueDate, wear: wear, status: status(wear) };
  }
  function status(w) { return w >= 0.9 ? 'due' : w >= 0.5 ? 'wearing' : 'fresh'; }
  /* the instrument: each install still on it, and the one that is most worn decides the status;
     the earliest due date of any of them is the due date. null when no strings are logged. */
  /* the instrument, string by string (each has its own type and the E its own life); the most worn decides the
     status, the earliest due date is the due date. o.coreOf(install) -> 'synthetic' | 'steel' | 'gut' (else steel).
     null when no strings are logged. */
  function forecast(o) {
    var S = settings(o.settings), today = o.today || key(new Date(o.now == null ? Date.now() : o.now));
    var sess = (o.sessions || []).filter(function (s) { return s.instrumentId === o.instrumentId; });
    var a = avgPerDay(sess, today, S.typicalMinutesPerDay);
    var cur = current(o.installs, o.instrumentId), parts = [];
    STRINGS.forEach(function (st) { var i = cur[st]; if (!i) return; var p = one(i, sess, a.minutes, profile(o.coreOf ? o.coreOf(i) : null, st), today); p.strings = [st]; parts.push(p); });
    if (!parts.length) return null;
    var worst = parts.reduce(function (x, y) { return y.wear > x.wear ? y : x; });
    var due = parts.reduce(function (x, y) { return y.dueDate < x.dueDate ? y : x; });
    return { today: today, avgPerDay: a.minutes, avgFromHistory: a.fromHistory, parts: parts, worst: worst,
      hoursUsed: worst.hoursUsed, wear: worst.wear, status: worst.status, dueDate: due.dueDate, missing: STRINGS.filter(function (st) { return !cur[st]; }) };
  }
  /* totals for the practice panel: today, the 7 days up to today, average a day over 28 days */
  function totals(sessions, today) {
    var t = 0, w = 0, m = 0, from7 = addDays(today, -6), from28 = addDays(today, -27);
    (sessions || []).forEach(function (s) {
      var d = dayOf(s.startedAt), v = +s.durationMinutes || 0;
      if (d > today) return;
      if (d === today) t += v;
      if (d >= from7) w += v;
      if (d >= from28) m += v;
    });
    return { today: t, week: w, avg28: m / 28 };
  }
  /* sessions from the automatic logger: gaps under 5 minutes join two runs; a run under a minute is dropped */
  function merge(runs, gapMin, minMin) {
    gapMin = gapMin == null ? 5 : gapMin; minMin = minMin == null ? 1 : minMin;
    var out = [];
    runs.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (r) {
      var p = out[out.length - 1];
      if (p && r.start - p.end < gapMin * 60000) { p.end = Math.max(p.end, r.end); p.active += r.active; }
      else out.push({ start: r.start, end: r.end, active: r.active });
    });
    return out.filter(function (s) { return s.active >= minMin * 60000; });
  }
  /* retired: an install none of whose strings are on the instrument any more retires on the day its last
     string was replaced */
  function retiredAt(inst, installs) {
    var cur = current(installs, inst.instrumentId), on = (inst.strings || STRINGS).some(function (st) { return cur[st] === inst; });
    if (on) return null;
    var mine = installs.filter(function (i) { return i.instrumentId === inst.instrumentId; }), n = mine.indexOf(inst), last = null;
    (inst.strings || STRINGS).forEach(function (st) {   /* the first later install of each string replaced it */
      var by = null;
      mine.forEach(function (j, m) {
        if (j === inst || (j.strings || STRINGS).indexOf(st) < 0) return;
        if (j.installedAt > inst.installedAt || (j.installedAt === inst.installedAt && m > n)) { if (!by || j.installedAt < by.installedAt) by = j; }
      });
      if (by && (!last || by.installedAt > last)) last = by.installedAt;
    });
    return last;
  }
  var F = { STRINGS: STRINGS, DEFAULTS: DEF, CORE: CORE, profile: profile, settings: settings, dayKey: key, dayOf: dayOf, addDays: addDays, addMonths: addMonths, diffDays: diffDays,
    avgPerDay: avgPerDay, current: current, forecast: forecast, status: status, totals: totals, merge: merge, retiredAt: retiredAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = F; else root.STRF = F;
})(this);
