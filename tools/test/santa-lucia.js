// Santa Lucia (Cottrau; Trix, 2026-12-25): engraved by us from the 1872 Cottrau scan (IMSLP #318686). Bars, violin notes,
// key, 3/8, piano accompaniment, credits row, Chinese title.  node tools/test/santa-lucia.js dist/standalone.html
const { open, tune } = require('./common');
const file = process.argv[2] || 'dist/standalone.html';
const T = 'Santa Lucia', ZH = '桑塔露琪亚', BARS = 32, NOTES = 98;   // violin notes in tokens.txt, played twice
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  let { b, p, errs } = await open(file, 'fingerings');
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  ok(names.includes(T), 'in the tune list');
  await tune(p, T);
  const s = await p.evaluate(() => { const g = APP.midiSong(); return { bars: g.bars.length, notes: g.notes.length, sf: g.sf, minor: !!g.minor,
    acc: g.accNames, accN: (g.acc || []).length, lo: Math.min(...g.notes.map(n => n.midi || n.n || n.p || 0)), dur: g.dur || g.length || 0,
    pages: document.querySelectorAll('#fgPages svg').length, cr: [...document.querySelectorAll('ol.credits li')].filter(l => /Santa Lucia/.test(l.textContent)).map(l => l.textContent) }; });
  console.log('     ', JSON.stringify(s));
  ok(s.bars === BARS || s.bars === 2 * BARS, s.bars + ' bars');
  ok(s.notes === NOTES || s.notes === 2 * NOTES, s.notes + ' violin notes');
  ok(s.sf === -2 && !s.minor, 'key B-flat major');
  ok(s.acc.join() === 'Piano' && s.accN > 150, 'piano accompaniment (' + s.accN + ' notes)');
  ok(s.cr.length === 1 && /Cottrau/.test(s.cr[0]) && /CC0 1\.0/.test(s.cr[0]), 'credits row');
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  ({ b, p, errs } = await open(file, 'fingerings', { lang: 'zh' }));
  const zh = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  ok(zh.includes(ZH), 'zh title ' + ZH);
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
