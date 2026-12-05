/* String Tracker forecast unit tests: node --test tools/test/strings-forecast.test.js
   Run also under another time zone, e.g. TZ=Australia/Sydney or TZ=America/New_York (daylight-saving edges). */
const test = require('node:test'), assert = require('node:assert/strict');
const F = require('../../src/strings-forecast.js');
const S = { stringLifeHours: 150, maxAgeMonths: 6, minAgeMonths: 3, typicalMinutesPerDay: 20 };   // the defaults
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
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-10-04')], sessions: [{ instrumentId: 'v', startedAt: new Date(2026, 9, 4, 0, 30).getTime(), durationMinutes: 60 }], settings: S, today: '2026-10-04' });
  assert.equal(f.hoursUsed, 1);
});

test('acceptance: installed 30 days ago, 10 h logged (20 min a day: the full 6 months)', () => {
  const today = '2026-12-05', inst = F.addDays(today, -30), sessions = [];
  for (let i = 0; i < 30; i++) sessions.push(sess(F.addDays(today, -i), 20));   // 30 x 20 min = 10 h
  const f = F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions, settings: S, today });
  assert.equal(f.hoursUsed, 10);
  assert.equal(f.avgPerDay, 20);
  assert.equal(f.parts[0].dueByHours, F.addDays(today, Math.ceil(140 / (20 / 60))));   // 420 days on: later than 6 months
  assert.equal(f.dueDate, F.addMonths(inst, 6));
  assert.equal(f.wear, 30 / F.diffDays(inst, F.addMonths(inst, 6)));
  assert.equal(f.status, 'fresh');
});

const daily = (today, n, min) => Array.from({ length: n }, (_, i) => sess(F.addDays(today, -i), min));
test('more practice brings the date forward: 1 h a day = about 5 months', () => {
  const today = '2026-12-05', inst = F.addDays(today, -30);
  const f = F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions: daily(today, 30, 60), settings: S, today });
  assert.equal(f.hoursUsed, 30);
  assert.equal(f.dueDate, F.addDays(today, 120));   // 120 h left at 1 h a day; 150 days after the change
  assert.ok(f.dueDate > F.addMonths(inst, 3) && f.dueDate < F.addMonths(inst, 6));
  assert.equal(f.wear, 30 / 150);
});

test('never under 3 months, however much practice', () => {
  const today = '2026-12-05', inst = F.addDays(today, -20);
  const f = F.forecast({ instrumentId: 'v', installs: [full(inst)], sessions: daily(today, 20, 240), settings: S, today });   // 4 h a day
  assert.ok(f.parts[0].dueByHours < F.addMonths(inst, 3));
  assert.equal(f.dueDate, F.addMonths(inst, 3));
  const g = F.forecast({ instrumentId: 'v', installs: [full('2026-11-01')], sessions: daily(today, 28, 660), settings: S, today });   // hours used up
  assert.equal(g.parts[0].dueByHours, today);
  assert.equal(g.dueDate, '2027-02-01');
});

test('no history: the typical minutes stand in (20 min a day: 6 months)', () => {
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-12-01')], sessions: [], settings: S, today: '2026-12-05' });
  assert.equal(f.avgFromHistory, false);
  assert.equal(f.avgPerDay, 20);
  assert.equal(f.hoursUsed, 0);
  assert.equal(f.parts[0].dueByHours, F.addDays('2026-12-05', 450));
  assert.equal(f.dueDate, '2027-06-01');
});

test('little history (under 7 days) still uses the typical figure', () => {
  const sessions = [sess('2026-11-30', 120), sess('2026-12-05', 120)];   // 6 days of history
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-11-01')], sessions, settings: S, today: '2026-12-05' });
  assert.equal(f.avgFromHistory, false);
  assert.equal(f.avgPerDay, 20);
  const g = F.forecast({ instrumentId: 'v', installs: [full('2026-11-01')], sessions: [sess('2026-11-29', 120), ...sessions], settings: S, today: '2026-12-05' });
  assert.equal(g.avgFromHistory, true);   // 7 days
  assert.equal(g.avgPerDay, 360 / 28);
});

test('no practice in 28 days: due at 6 months; past it: due', () => {
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-06-01')], sessions: [sess('2026-07-01', 30)], settings: S, today: '2026-12-05' });
  assert.equal(f.avgPerDay, 0);
  assert.equal(f.parts[0].dueByHours, null);
  assert.equal(f.dueDate, '2026-12-01');
  assert.equal(f.status, 'due');
  assert.ok(f.wear > 1);
});

test('install dated in the past: practice before it does not count', () => {
  const sessions = [sess('2026-09-30', 600), sess('2026-10-01', 60), sess('2026-11-01', 60)];
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-10-01')], sessions, settings: S, today: '2026-12-05' });
  assert.equal(f.hoursUsed, 2);
});

test("the day strings go on: all of that day's practice counts for them (Trix)", () => {
  const sessions = [{ instrumentId: 'v', startedAt: new Date(2026, 11, 5, 9).getTime(), durationMinutes: 60 }, { instrumentId: 'v', startedAt: new Date(2026, 11, 5, 18).getTime(), durationMinutes: 30 }];
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-12-05', { createdAt: new Date(2026, 11, 5, 15).getTime() })], sessions, settings: S, today: '2026-12-05' });
  assert.equal(f.hoursUsed, 1.5);
});

test('status thresholds', () => {
  assert.equal(F.status(0), 'fresh'); assert.equal(F.status(0.4999), 'fresh');
  assert.equal(F.status(0.5), 'wearing'); assert.equal(F.status(0.8999), 'wearing');
  assert.equal(F.status(0.9), 'due'); assert.equal(F.status(1.4), 'due');
});

test('single-string change: the oldest string on decides, the new E is its own part', () => {
  const installs = [full('2026-07-01'), { id: 'e', instrumentId: 'v', strings: ['E'], installedAt: '2026-11-20' }];
  const f = F.forecast({ instrumentId: 'v', installs, sessions: [], settings: S, today: '2026-12-05' });
  assert.equal(f.parts.length, 2);
  const old = f.parts.find(p => p.install.id === 'i2026-07-01'), e = f.parts.find(p => p.install.id === 'e');
  assert.deepEqual(old.strings, ['G', 'D', 'A']);   // left to right, as on the violin
  assert.deepEqual(e.strings, ['E']);
  assert.equal(f.worst, old);
  assert.equal(f.dueDate, '2027-01-01');   // the G D A set: 6 months, no practice
  assert.equal(F.retiredAt(installs[0], installs), null);   // A D G still on
});

test('changing the whole set retires the old one and keeps it', () => {
  const installs = [full('2026-05-01'), { id: 'e', instrumentId: 'v', strings: ['E'], installedAt: '2026-08-01' }, full('2026-11-01')];
  assert.equal(F.retiredAt(installs[0], installs), '2026-11-01');
  assert.equal(F.retiredAt(installs[1], installs), '2026-11-01');
  assert.equal(F.retiredAt(installs[2], installs), null);
  const f = F.forecast({ instrumentId: 'v', installs, sessions: [], settings: S, today: '2026-12-05' });
  assert.equal(f.parts.length, 1);
  assert.equal(f.parts[0].install.installedAt, '2026-11-01');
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
  const f = F.forecast({ instrumentId: 'v', installs: [full('2026-11-01'), full('2026-11-02', { instrumentId: 'w', id: 'w1' })], sessions: [sess('2026-11-10', 600, 'w')], settings: S, today: '2026-12-05' });
  assert.equal(f.hoursUsed, 0);
  assert.equal(F.forecast({ instrumentId: 'z', installs: [], sessions: [], settings: S, today: '2026-12-05' }), null);
});

test('settings are clamped to their ranges', () => {
  assert.deepEqual(F.settings({ stringLifeHours: 10, maxAgeMonths: 20, minAgeMonths: 0, typicalMinutesPerDay: 'x' }), { stringLifeHours: 50, maxAgeMonths: 12, minAgeMonths: 1, typicalMinutesPerDay: 20 });
  assert.deepEqual(F.settings({ maxAgeMonths: 2, minAgeMonths: 5 }), { stringLifeHours: 150, maxAgeMonths: 2, minAgeMonths: 2, typicalMinutesPerDay: 20 });
  assert.deepEqual(F.settings(null), { stringLifeHours: 150, maxAgeMonths: 6, minAgeMonths: 3, typicalMinutesPerDay: 20 });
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
