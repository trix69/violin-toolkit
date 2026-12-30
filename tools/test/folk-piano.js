// Greensleeves, The Holly and the Ivy, Soldier's Joy with our piano part (Trix, 2026-12-31): the player lists Piano as
// accompaniment, bar counts as before, no page errors.  node tools/test/folk-piano.js dist/standalone.html
const { open, tune } = require('./common');
const file = process.argv[2] || 'dist/standalone.html';
const T = { 'Greensleeves': 37, 'The Holly and the Ivy': 17, "Soldier's Joy": 19 };
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const { b, p, errs } = await open(file, 'fingerings');
  for (const [t, bars] of Object.entries(T)) {
    await tune(p, t);
    const s = await p.evaluate(() => { const g = APP.midiSong(); return { bars: g.bars.length, mel: g.notes.length, acc: g.accNames, accN: (g.acc || []).length }; });
    console.log('     ', t, JSON.stringify(s));
    ok(s.acc.join() === 'Piano' && s.accN > 20, t + ': piano accompaniment (' + s.accN + ' notes, violin ' + s.mel + ')');
    ok(s.bars >= bars - 1, t + ': ' + s.bars + ' bars');
  }
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
