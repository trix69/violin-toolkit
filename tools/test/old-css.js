// Android WebViews before Chrome 111 have no CSS color-mix(): every declaration using it reset, so staff/ledger lines vanished
// and backgrounds went see-through (RedNote user, 2026-12-11). This renames color-mix( in a copy of the page, so the browser
// treats it like an old WebView, and checks that the build.py fallback gives the score lines, cards, beat dots and notes colour.
// node tools/test/old-css.js dist/standalone.html
const fs = require('fs'), path = require('path'), os = require('os');
const { open, tune, sleep } = require('./common');
(async () => {
  const src = fs.readFileSync(process.argv[2], 'utf8'), tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vt-oldcss-')), 'old.html');
  fs.writeFileSync(tmp, src.split('color-mix(').join('colorx-mix('));
  let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
  for (const [file, label] of [[tmp, 'old WebView'], [process.argv[2], 'modern']]) {
    const { b, p, errs } = await open(file, 'fingering');
    const shim = await p.evaluate(() => typeof window.VT_mixFallback === 'function');
    ok(shim === (label === 'old WebView'), label + ': fallback ' + (shim ? 'ran' : 'did not run'));
    await tune(p, 'Grande Valse brillante (opening)');
    const s = await p.evaluate(() => { const st = sel => { const e = document.querySelector(sel); return e ? getComputedStyle(e) : null; };
      return { sl: st('#fgPages .sl').stroke, bl: st('#fgPages .bl').stroke, led: (st('#fgPages .ledger') || {}).stroke, fing: st('#fgPages .fing').fill, parts: (st('.mp-parts') || {}).backgroundColor }; });
    ok(s.sl !== 'none' && s.bl !== 'none' && s.led !== 'none', label + ': staff, bar and ledger lines drawn (' + [s.sl, s.bl, s.led].join(' / ') + ')');
    ok(s.fing !== 'rgb(0, 0, 0)', label + ': fingering numbers in the string colour (' + s.fing + ')');
    ok(s.parts && s.parts !== 'rgba(0, 0, 0, 0)', label + ': instruments card has a background (' + s.parts + ')');
    await p.evaluate(() => { location.hash = 'metronome'; }); await sleep(700);
    const beat = await p.evaluate(() => { const e = document.querySelector('#view-metronome .beat i'); return e ? getComputedStyle(e).backgroundColor : 'none'; });
    ok(beat !== 'rgba(0, 0, 0, 0)' && beat !== 'none', label + ': metronome beat dots visible (' + beat + ')');
    await p.evaluate(() => { location.hash = 'board'; }); await sleep(700);
    const note = await p.evaluate(() => { const e = document.querySelector('#view-board .note:not(.off)'); if (!e) return 'none'; const c = getComputedStyle(e); return c.backgroundImage !== 'none' ? 'gradient' : c.backgroundColor; });
    ok(note !== 'rgba(0, 0, 0, 0)' && note !== 'none', label + ': fingerboard notes coloured (' + note + ')');
    ok(!errs.length, label + ': errors ' + (errs.join('; ') || 'none'));
    await b.close();
  }
  console.log(bad ? bad + ' FAILED' : 'all ok');
})();
