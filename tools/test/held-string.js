// a note held in another voice keeps its string: the moving notes go on a string next to it (Trix, 2026-12-26: Summer bars 51-54, the open D held under the quavers)
const { open, tune } = require('./common');
(async () => {
  const { b, p, errs } = await open(process.argv[2], 'fingering');
  let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  /* Summer bars 51-54: the held D is left out (Trix: not playable on one violin with the quavers), so the quavers keep the D string */
  await tune(p, names.find(t => /^Summer/.test(t)));
  const su = await p.evaluate(() => APP.midiSong().notes.filter(n => n.b >= 150 - 1e-3 && n.b < 162).map(n => [n.b, n.m, n.si, n.fg]));
  ok(su.length === 24 && !su.some(n => n[1] === 62 && Math.abs(n[0] - 150) < 1e-3), 'Summer 51-54: no held D, one line of quavers (' + su.length + ')');
  /* Winter 1st movement bars 51-53: the held E-string note in voice 2; the moving notes go on the A string beside it */
  await tune(p, names.find(t => /^Winter \(L'inverno\), 1/.test(t)));
  const wi = await p.evaluate(() => { const N = APP.midiSong().notes, h = N.find(n => Math.abs(n.b - 200) < 1e-3 && n.m === 85); return { h: h && [h.si, h.own], m: N.filter(n => n.b > 200.5 && n.b < 200 + h.own - 1e-3 && n.vo !== h.vo).map(n => [n.b, n.m, n.si]) }; });
  ok(wi.h && wi.h[0] === 3 && wi.m.length > 0 && wi.m.every(n => n[2] === 2), 'Winter: under the held E-string note, the moving notes on the A string ' + JSON.stringify(wi));
  ok(!errs.length, 'no page errors');
  await b.close(); console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
})();
