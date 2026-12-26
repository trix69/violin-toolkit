// a note held in another voice keeps its string: the moving notes go on a string next to it (Trix, 2026-12-26: Summer bars 51-54, the open D held under the quavers)
const { open, tune } = require('./common');
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'fingering');
  let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const nm = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /^Summer/.test(t)));
  await tune(p, nm);
  const r = await p.evaluate(() => { const N = APP.midiSong().notes, d = N.find(n => Math.abs(n.b - 150) < 1e-3 && n.m === 62); return { d: d && [d.si, d.fg], under: N.filter(n => n.b > 150.2 && n.b < 162).map(n => [n.b, n.m, n.si, n.fg]) }; });
  ok(r.d && r.d[0] === 1 && r.d[1] === 0, 'the held D: open D string ' + JSON.stringify(r.d));
  ok(r.under.length === 23 && r.under.every(n => n[2] === 0), 'bars 51-54: every moving note on the G string ' + JSON.stringify(r.under.filter(n => n[2] !== 0)));
  ok(r.under.filter(n => n[0] >= 155.5).every(n => n[3] === (n[1] === 61 ? 3 : 4)), 'bars 53-54: C# 3, D 4 (no slide on one finger)');
  ok(!errs.length, 'no page errors');
  await b.close(); console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
})();
