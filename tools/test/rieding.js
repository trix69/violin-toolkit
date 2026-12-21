// Rieding Op. 35, all three movements as built-ins (2026-12-22): order in the tune list, bars, violin notes, key, accompaniment,
// bowing marks on the Fingerings pages, Chinese titles.  node tools/test/rieding.js dist/standalone.html
const { open, tune, sleep } = require('./common');
const file = process.argv[2] || 'dist/standalone.html';
// expected: the Mutopia source (bars, notes = onsets in the edition's MIDI, bowings counted in the .ly)
const MV = [
  { t: 'Concerto in B minor, Op. 35, 1st movement', zh: 'B 小调协奏曲（Op. 35）· 第一乐章', bars: 84, notes: 355, sf: 2, minor: true, bows: 1 },
  { t: 'Concerto in B minor, Op. 35, 2nd movement', zh: 'B 小调协奏曲（Op. 35）· 第二乐章', bars: 50, notes: 178, sf: 1, minor: false, bows: 4 },
  { t: 'Concerto in B minor, Op. 35, 3rd movement', zh: 'B 小调协奏曲（Op. 35）· 第三乐章', bars: 92, notes: 728, sf: 2, minor: true, bows: 7 },
];
const SUP = t => t.replace('1st', '1ˢᵗ').replace('2nd', '2ⁿᵈ').replace('3rd', '3ʳᵈ');   // the list shows ordinals raised
MV.forEach(m => { m.t = SUP(m.t); });
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  let { b, p, errs } = await open(file, 'fingerings');
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  const i0 = names.indexOf(MV[0].t); console.log('      list around it:', names.slice(Math.max(0, i0 - 1), i0 + 4).join(' / '));
  ok(i0 >= 0 && names[i0 + 1] === MV[1].t && names[i0 + 2] === MV[2].t, 'the three movements follow each other in the tune list');
  for (const m of MV) {
    await tune(p, m.t);
    const s = await p.evaluate(() => {
      const song = APP.midiSong();
      const tied = n => n.tieStop;   // tied continuations are not new notes
      return { bars: song.bars.length, notes: song.notes.filter(n => !n.grace && !tied(n)).length, all: song.notes.length, sf: song.sf, minor: !!song.minor, acc: song.accNames, accN: (song.acc || []).length,
        bows: song.notes.filter(n => (n.art || []).some(a => /^(up|down)-bow$/.test(a))).length, drawn: document.querySelectorAll('#fgPages path.art.bow').length };
    });
    console.log('     ', m.t, JSON.stringify(s));
    ok(s.bars === m.bars, m.t + ': ' + s.bars + ' bars (source ' + m.bars + ')');
    ok(s.all >= m.notes && s.all <= m.notes + 40, m.t + ': ' + s.all + ' violin notes incl. ties/graces (edition MIDI ' + m.notes + ' onsets)');
    ok(s.sf === m.sf && s.minor === m.minor, m.t + ': key ' + s.sf + (s.minor ? ' minor' : ' major'));
    ok(s.acc.join() === 'Piano' && s.accN > 100, m.t + ': piano accompaniment (' + s.accN + ' notes)');
    ok(s.bows === m.bows, m.t + ': ' + s.bows + ' bowing marks in the score (source ' + m.bows + ')');
  }
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  ({ b, p, errs } = await open(file, 'fingerings', { lang: 'zh' }));
  const zh = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  MV.forEach(m => ok(zh.includes(m.zh), 'zh title ' + m.zh));
  await b.close(); errs.forEach(e => console.log('page error:', e)); bad += errs.length;
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
