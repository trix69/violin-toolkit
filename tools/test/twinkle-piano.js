// Twinkle with our piano accompaniment (Trix, 2026-12-30): same violin melody as before (D major, 12 bars, 42 notes,
// crotchet 80), piano part as accompaniment, plays in the MIDI player without errors.  node tools/test/twinkle-piano.js dist/standalone.html
const { open, tune, sleep } = require('./common');
const file = process.argv[2] || 'dist/standalone.html', T = 'Twinkle, Twinkle, Little Star';
const MEL = '62 62 69 69 71 71 69 67 67 66 66 64 64 62 69 69 67 67 66 66 64 69 69 67 67 66 66 64 62 62 69 69 71 71 69 67 67 66 66 64 64 62';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  let { b, p, errs } = await open(file, 'fingerings');
  await tune(p, T);
  const s = await p.evaluate(() => { const g = APP.midiSong(); return { bars: g.bars.length, mel: g.notes.map(n => n.m).join(' '), sf: g.sf,
    acc: g.accNames, accN: (g.acc || []).length, bpm: g.bpm }; });
  console.log('     ', JSON.stringify(s).slice(0, 300));
  ok(s.bars === 12, s.bars + ' bars');
  ok(s.mel === MEL, 'violin melody unchanged');
  ok(s.sf === 2, 'key D major');
  ok(s.acc.join() === 'Piano' && s.accN > 60, 'piano accompaniment (' + s.accN + ' notes)');
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  // playing: Chromium only plays without a real tap with the autoplay flag (as early-turn.js)
  const pw = require('playwright'), path = require('path');
  b = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const c = await b.newContext({ viewport: { width: 402, height: 874 } }); p = await c.newPage(); errs = [];
  p.on('pageerror', e => errs.push(e.message)); await c.route(/version|workers\.dev/, r => r.abort());
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
  await p.goto('file://' + path.resolve(file) + '#midi'); await sleep(1500);
  ok(await p.evaluate(() => /Twinkle/.test(document.getElementById('mpSong').selectedOptions[0].textContent)), 'Twinkle is the first tune in the player');
  await p.evaluate(() => { window.__osc = 0; const o = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window.__osc++; return o.apply(this, arguments); }; });
  await p.click('#mpPlay'); await sleep(9000);
  const st = await p.evaluate(() => ({ t: document.getElementById('mpTime').textContent, parts: document.getElementById('mpPartsA').textContent, osc: window.__osc }));
  console.log('     ', JSON.stringify(st));
  ok(/Piano/.test(st.parts), 'player lists Piano as accompaniment'); ok(!/^0:00/.test(st.t) && st.osc > 20, 'playing (' + st.t + ', ' + st.osc + ' voices started)');
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
