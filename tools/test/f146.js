// F146 (Hermes): a chord's position (its `hand`, shown as "Double stop · 3rd position" and in the score's numerals) must go with
// the chord's own finger numbers. A stopped note k semitones above its open string, played with finger f in a position whose
// 1st finger sits at `base` (POS_S[hand], or 1 for half position; a position also has its semitone-low form, base - 1), needs f
// within half a step of (k - base) / 2 + 1 for every stopped note of the chord (a 4th finger may reach further: a stretch).
// node tools/test/f146.js dist/standalone.html   (NODE_PATH=~/tools/playwright/node_modules)
const { open, tune } = require('./common');
const OPEN = [55, 62, 69, 76], POS_S = [2, 4, 5, 7, 9, 10, 12, 14, 15];
(async () => {
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const r = await open(process.argv[2], 'fingering');
  // before the fix (dev bc42bb5): 216 of the built-in tunes' 1164 chords, 82 of them in Caprice 24 (Hermes counted 81 of 249)
  const names = await r.p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  let allChords = 0, allBad = 0; const broken = [];
  for (const name of names) {
    await tune(r.p, name);
    const notes = await r.p.evaluate(() => APP.mpNotes().map(n => ({ b: n.b, m: n.m, si: n.si, fg: n.fg, hand: n.hand, half: !!n.half, harm: !!n.harm })));
    const by = new Map(); notes.forEach(n => { const k = n.b.toFixed(6); if (!by.has(k)) by.set(k, []); by.get(k).push(n); });
    let chords = 0, bad = 0; const eg = [];
    for (const [b, un] of by) {
      if (un.length < 2) continue;
      chords++;
      const st = un.filter(n => n.si >= 0 && n.m > OPEN[n.si] && n.fg > 0 && !n.harm);
      if (!st.length || un[0].hand < 0) continue;
      const base = un[0].half ? 1 : POS_S[un[0].hand];
      const want = (n, b0) => (n.m - OPEN[n.si] - b0) / 2 + 1;   // a 4th finger above its place is a stretch (tenths: 1 and 4), not wrong
      // Hermes F147: a stretch only up to a tenth (k - base <= 9, want <= 5.5); a chord whose stopped notes span more than a tenth
      // is played broken (its upper note fingered in its own position) and is counted apart
      const ks = st.map(n => n.m - OPEN[n.si]);
      if (Math.max(...ks) - Math.min(...ks) > 9) { broken.push(name + ' beat ' + (+b) + ' ' + st.map(n => n.m + '/' + n.fg).join(' ')); continue; }
      const fits = b0 => st.every(n => Math.abs(n.fg - want(n, b0)) <= 0.5 || (n.fg === 4 && want(n, b0) > 4 && want(n, b0) <= 5.5));
      if (!fits(base) && !fits(base - 1)) { bad++; if (eg.length < 3) eg.push('beat ' + (+b) + ' pos ' + (un[0].half ? 'half' : un[0].hand + 1) + ' fingers ' + st.map(n => n.m + '/' + n.fg).join(' ')); }
    }
    allChords += chords; allBad += bad;
    if (!notes.length) ok(false, name + ': no notes');
    if (bad) ok(false, name + ': ' + bad + ' of ' + chords + ' chords: position contradicts the fingers (' + eg.join('; ') + ')');
    if (/^Caprice No. 24/.test(name)) ok(chords > 200, name + ': ' + chords + ' chords checked');
  }
  ok(broken.length <= 1, 'chords past a tenth (played broken): ' + broken.length + (broken.length ? ' - ' + broken.join('; ') : '') + ' (Caprice 24 beat 219.5 only)');
  ok(names.length >= 71 && allBad === 0, names.length + ' tunes, ' + allChords + ' chords, ' + allBad + ' whose position contradicts their fingers');
  console.log(out.join('\n') + '\nerrors ' + (r.errs.join('; ') || 'none')); await r.b.close(); process.exit(fail || r.errs.length ? 1 : 0);
})();
