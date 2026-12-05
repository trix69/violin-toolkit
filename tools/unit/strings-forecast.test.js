/* String Tracker forecast unit tests: node --test 'tools/unit/*.test.js'  (unit tests only here; tools/test/ holds Playwright scripts that take a page path, Hermes 2026-12-06)
   Run also under another time zone, e.g. TZ=Australia/Sydney or TZ=America/New_York (daylight-saving edges). */
const test = require('node:test'), assert = require('node:assert/strict');
const F = require('../../src/strings-forecast.js');
const S = { typicalMinutesPerDay: 20 };   // the default; lifespans come from the string type (1.59)
const steel = i => 'steel', gut = i => 'gut', syn = i => 'synthetic';
const at = (day, hh = 18) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, hh).getTime(); };
const sess = (day, min, inst = 'v') => ({ id: day + min, instrumentId: inst, startedAt: at(day), durationMinutes: min, source: 'manual' });
const full = (day, extra) => Object.assign({ id: 'i' + day, instrumentId: 'v', strings: ['G', 'D', 'A', 'E'], installedAt: day, brand: 'X', name: 'Y' }, extra);

test('date helpers: months clamp to the month end, days are calendar days', () => {
  assert.equal(F.addMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(F.addMonths('2027-08-31', 6), '2028-02-29');
  assert.equal(F.addMonths('2026-11-15', 2), '2027-01-15');
  assert.equal(F.diffDays('2026-12-31', '2027-01-01'), 1);
  assert.equal(F.addDays('2026-02-28', 1), '2026-03-01');
});

test('daylight-saving edges count whole days (any TZ)', () => {
  // Sydney: clocks go forward 2026-10-04, back 2026-04-05; New York: 2026-03-08 and 2026-11-01
  for (const [a, b] of [['2026-10-03', '2026-10-05'], ['2026-04-04', '2026-04-06'], ['2026-03-07', '2026-03-09'], ['2026-10-31', '2026-11-02']]) {
    assert.equal(F.diffDays(a, b), 2);
    assert.equal(F.dayOf(at(a, 0) + 0), a);   // midnight belongs to its own day
    assert.equal(F.dayOf(at(a, 23)), a);
  }
  // a session at 00:30 on the change day counts on that day, not the one before
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-10-04')], sessions: [{ instrumentId: 'v', startedAt: new Date(2026, 9, 4, 0, 30).getTime(), durationMinutes: 60 }], settings: S, coreOf: syn, today: '2026-10-04' });
  assert.equal(f.hoursUsed, 1);
});

const daily = (today, n, min) => Array.from({ length: n }, (_, i) => sess(F.addDays(today, -i), min));
const G = f => f.parts.find(p => p.strings[0] === 'G'), Es = f => f.parts.find(p => p.strings[0] === 'E');
const M = n => Math.round(n * 365.25 / 12);   // months in days

test('profiles: synthetic 3-6 months, steel 6-12, gut 1-3; unknown = synthetic; the E string half (Trix, 1.59)', () => {
  assert.deepEqual(F.profile('synthetic', 'G'), { core: 'synthetic', minDays: M(3), maxDays: M(6), hours: 150 });
  assert.deepEqual(F.profile('steel', 'A'), { core: 'steel', minDays: M(6), maxDays: M(12), hours: 250 });
  assert.deepEqual(F.profile('gut', 'D'), { core: 'gut', minDays: M(1), maxDays: M(3), hours: 60 });
  assert.deepEqual(F.profile(null, 'G'), F.profile('steel', 'G'));   // not known: steel (Trix)
  assert.deepEqual(F.profile('synthetic', 'E'), { core: 'synthetic', minDays: M(1.5), maxDays: M(3), hours: 75 });
});

test('acceptance: installed 30 days ago, 10 h logged (20 min a day): synthetic G D A at 6 months, E at 3', () => {
  const today = '2026-12-05', inst = F.addDays(today, -30);
  const f = F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions: daily(today, 30, 20), settings: S, coreOf: syn, today });
  assert.equal(f.hoursUsed, 10);
  assert.equal(f.avgPerDay, 20);
  assert.equal(G(f).dueByHours, F.addDays(today, Math.ceil(140 / (20 / 60))));   // 420 days: past the longest
  assert.equal(G(f).dueDate, F.addDays(inst, M(6)));
  assert.equal(Es(f).dueDate, F.addDays(inst, M(3)));                            // 65 h left at 20 min = 195 days: past 3 months
  assert.equal(f.dueDate, Es(f).dueDate);                                       // the E comes first
  assert.equal(G(f).wear, 30 / M(6));
  assert.equal(Es(f).wear, 30 / M(3));
  assert.equal(f.status, 'fresh');
});

test('weekly practice picks the point in the range (synthetic G)', () => {
  const today = '2026-12-05', inst = F.addDays(today, -20), at = mpd => G(F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions: daily(today, 28, mpd), settings: S, coreOf: syn, today })).dueDate;
  assert.equal(at(15), F.addDays(inst, M(6)));                        // 1-2 h a week: the longest, 6 months
  const d = F.diffDays(inst, at(Math.round(8.5 * 60 / 7)));           // 7-10 h a week: about 4 months
  assert.ok(d > M(3.5) && d < M(4.6), 'about 4 months, was ' + d + ' days');
  assert.equal(at(Math.round(16 * 60 / 7)), F.addDays(inst, M(3)));   // 15+ h a week: the shortest, 3 months
});

test('type not known counts as steel: 12 months, E 6 (Trix)', () => {
  const today = '2026-12-05', inst = F.addDays(today, -20), f = F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions: daily(today, 28, 20), settings: S, today });
  assert.equal(G(f).core, 'steel');
  assert.equal(G(f).dueDate, F.addDays(inst, M(12)));
  assert.equal(Es(f).dueDate, F.addDays(inst, M(6)));
});

test('steel lasts 6-12 months, gut 1-3', () => {
  const today = '2026-12-05', inst = F.addDays(today, -20);
  const st = mpd => G(F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions: daily(today, 28, mpd), settings: S, coreOf: syn, today, coreOf: steel })).dueDate;
  assert.equal(st(20), F.addDays(inst, M(12)));
  assert.equal(st(180), F.addDays(inst, M(6)));
  const gu = mpd => F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions: daily(today, 28, mpd), settings: S, coreOf: syn, today, coreOf: gut });
  assert.equal(G(gu(10)).dueDate, F.addDays(inst, M(3)));
  assert.equal(G(gu(240)).dueDate, F.addDays(inst, M(1)));
  assert.equal(Es(gu(10)).dueDate, F.addDays(inst, M(1.5)));
  assert.equal(G(gu(10)).core, 'gut');
});

test('no history: the typical minutes stand in', () => {
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-12-01')], sessions: [], settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.avgFromHistory, false);
  assert.equal(f.avgPerDay, 20);
  assert.equal(f.hoursUsed, 0);
  assert.equal(G(f).dueByHours, F.addDays('2026-12-05', 450));
  assert.equal(G(f).dueDate, F.addDays('2026-12-01', M(6)));
});

test('little history (under 7 days) still uses the typical figure', () => {
  const sessions = [sess('2026-11-30', 120), sess('2026-12-05', 120)];   // 6 days of history
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-11-01')], sessions, settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.avgFromHistory, false);
  assert.equal(f.avgPerDay, 20);
  const g = F.forecast({ instrumentId: 'v', installs: [full('2026-11-01')], sessions: [sess('2026-11-29', 120), ...sessions], settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(g.avgFromHistory, true);   // 7 days
  assert.equal(g.avgPerDay, 360 / 28);
});

test('no practice in 28 days: due at the longest; past it: due', () => {
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-06-01')], sessions: [sess('2026-07-01', 30)], settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.avgPerDay, 0);
  assert.equal(G(f).dueByHours, null);
  assert.equal(G(f).dueDate, F.addDays('2026-06-01', M(6)));
  assert.equal(f.status, 'due');
  assert.ok(f.wear > 1);
});

test('install dated in the past: practice before it does not count', () => {
  const sessions = [sess('2026-09-30', 600), sess('2026-10-01', 60), sess('2026-11-01', 60)];
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-10-01')], sessions, settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.hoursUsed, 2);
});

test("the day strings go on: all of that day's practice counts for them (Trix)", () => {
  const sessions = [{ instrumentId: 'v', startedAt: new Date(2026, 11, 5, 9).getTime(), durationMinutes: 60 }, { instrumentId: 'v', startedAt: new Date(2026, 11, 5, 18).getTime(), durationMinutes: 30 }];
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-12-05', { createdAt: new Date(2026, 11, 5, 15).getTime() })], sessions, settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.hoursUsed, 1.5);
});

test('status thresholds', () => {
  assert.equal(F.status(0), 'fresh'); assert.equal(F.status(0.4999), 'fresh');
  assert.equal(F.status(0.5), 'wearing'); assert.equal(F.status(0.8999), 'wearing');
  assert.equal(F.status(0.9), 'due'); assert.equal(F.status(1.4), 'due');
});

test('single-string change: each string its own part; the new E is younger', () => {
  const installs = [full('2026-07-01'), { id: 'e', instrumentId: 'v', strings: ['E'], installedAt: '2026-11-20' }];
  const f = F.forecast({ instrumentId: 'v', installs, sessions: [], settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.parts.length, 4);
  assert.deepEqual(f.parts.map(p => p.strings[0]), ['G', 'D', 'A', 'E']);
  assert.equal(G(f).install.id, 'i2026-07-01');
  assert.equal(Es(f).install.id, 'e');
  assert.equal(G(f).dueDate, F.addDays('2026-07-01', M(6)));
  assert.equal(Es(f).dueDate, F.addDays('2026-11-20', M(3)));
  assert.equal(F.retiredAt(installs[0], installs), null);   // G D A still on
});

test('changing the whole set retires the old one and keeps it', () => {
  const installs = [full('2026-05-01'), { id: 'e', instrumentId: 'v', strings: ['E'], installedAt: '2026-08-01' }, full('2026-11-01')];
  assert.equal(F.retiredAt(installs[0], installs), '2026-11-01');
  assert.equal(F.retiredAt(installs[1], installs), '2026-11-01');
  assert.equal(F.retiredAt(installs[2], installs), null);
  const f = F.forecast({ instrumentId: 'v', installs, sessions: [], settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.parts.length, 4);
  assert.ok(f.parts.every(p => p.install.installedAt === '2026-11-01'));
});

test('same-day change: the one logged later wins', () => {
  const a = full('2026-11-01', { id: 'a' }), b = full('2026-11-01', { id: 'b' });
  assert.equal(F.current([a, b], 'v').E, b);
  assert.equal(F.retiredAt(a, [a, b]), '2026-11-01');
});

test('back-dated change does not retire a newer set', () => {
  const newer = full('2026-11-01', { id: 'n' }), older = full('2026-06-01', { id: 'o' });
  const list = [newer, older];   // logged in that order
  assert.equal(F.current(list, 'v').A, newer);
  assert.equal(F.retiredAt(older, list), '2026-11-01');
});

test('other instruments are separate', () => {
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-11-01'), full('2026-11-02', { instrumentId: 'w', id: 'w1' })], sessions: [sess('2026-11-10', 600, 'w')], settings: S, coreOf: syn, today: '2026-12-05' });
  assert.equal(f.hoursUsed, 0);
  assert.equal(F.forecast({ instrumentId: 'z', installs: [], sessions: [], settings: S, coreOf: syn, today: '2026-12-05' }), null);
});

test('settings: only the typical minutes, clamped', () => {
  assert.deepEqual(F.settings({ typicalMinutesPerDay: 'x' }), { typicalMinutesPerDay: 20 });
  assert.deepEqual(F.settings({ typicalMinutesPerDay: 5000 }), { typicalMinutesPerDay: 600 });
  assert.deepEqual(F.settings(null), { typicalMinutesPerDay: 20 });
});

test('totals: today, 7 days, 28-day average', () => {
  const t = F.totals([sess('2026-12-05', 30), sess('2026-11-29', 10), sess('2026-11-28', 100), sess('2026-11-01', 999), sess('2026-12-06', 50)], '2026-12-05');
  assert.deepEqual(t, { today: 30, week: 40, avg28: 140 / 28 });
});

test('merge: gaps under 5 min join, runs under 1 min drop', () => {
  const m = 60000;
  const out = F.merge([{ start: 0, end: 10 * m, active: 10 * m }, { start: 14 * m, end: 20 * m, active: 6 * m }, { start: 30 * m, end: 30.5 * m, active: 0.5 * m }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].active, 16 * m);
  assert.equal(out[0].end, 20 * m);
});
