/* Hermes F148: Transpose keeps every key of a piece that changes key within 7 sharps or flats (the 8 key-changing tunes: no target
   offered that would go past; a few targets each previewed: no NaN in a key signature, no console error), and the interval mode
   writes the same key spelled the other way past 7. Hermes F149: on a TV, Back closes the MIDI player's open views row first.
   node tools/test/f148-f149.js dist/standalone.html */
const { open, sleep } = require('./common');
(async () => {
  const file = process.argv[2] || 'dist/standalone.html';
  let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
  { const { b, p, errs } = await open(file, 'transpose');
    const names = await p.evaluate(() => [...document.getElementById('trSong').options].map(o => o.textContent));
    const pick = async i => { await p.evaluate(i => { const s = document.getElementById('trSong'); s.selectedIndex = i; s.dispatchEvent(new Event('change')); }, i);
      for (let j = 0; j < 40; j++) { await sleep(250); if (await p.evaluate(() => document.querySelectorAll('#trPages svg.fg-page').length > 0 && document.getElementById('trOrig').textContent !== '–')) break; } await sleep(300); };
    let changing = 0, over = 0, nan = 0, offered = 0, sharpSide = 0;
    for (let i = 0; i < names.length; i++) {
      await pick(i);
      const r = await p.evaluate(() => { const sg = APP.midiSong(), f0 = Math.max(-7, Math.min(7, sg.sf || 0)), ks = [f0]; (sg.bars || []).forEach(b => { if (b.ks !== null && b.ks !== undefined && ks.indexOf(b.ks) < 0) ks.push(b.ks); }); return { ks, f0, opts: [...trKey.options].map(o => +o.value) }; });
      if (r.ks.length < 2) continue; changing++;
      r.opts.forEach(f => { offered++; if (r.ks.some(k => Math.abs(k + f - r.f0) > 7)) over++; });
      for (const f of [Math.min(...r.opts), Math.max(...r.opts)]) {   /* the farthest keys still offered, each way */
        await p.selectOption('#trKey', String(f)); await sleep(1500);
        nan += await p.evaluate(() => [...document.querySelectorAll('#trPages path')].filter(e => /NaN/.test(e.getAttribute('d') || '')).length);
      }
      console.log('     ' + names[i] + ': keys ' + r.ks + ', ' + r.opts.length + ' targets offered');
    }
    ok(changing >= 8, changing + ' tunes change key');
    ok(over === 0, 'no target past 7 sharps or flats (' + over + ' of ' + offered + ')');
    ok(nan === 0, 'no NaN in the preview pages (' + nan + ')');
    const wrap = await p.evaluate(() => {   /* up a perfect 5th (+1 fifth) from 7 sharps, and down from 7 flats: written as 6 flats / 6 sharps */
      const x = f => '<score-partwise><part id="P1"><measure number="1"><attributes><key><fifths>' + f + '</fifths></key></attributes></measure></part></score-partwise>';
      const T = APP.trTest, up = T.plan({ mode: 'int', int: 8, dir: 'up' }), dn = T.plan({ mode: 'int', int: 8, dir: 'down' }), g = t => /<fifths>(-?\d+)<\/fifths>/.exec(t)[1];
      return [up.d, g(T.xml(x(7), up, true, false)), dn.d, g(T.xml(x(-7), dn, true, false))]; });
    ok(wrap[0] === 1 && wrap[1] === '-4' && wrap[2] === -1 && wrap[3] === '4', 'interval mode past 7: the same key the other way (7 sharps up a 5th -> ' + wrap[1] + ', 7 flats down a 5th -> ' + wrap[3] + ') ' + JSON.stringify(wrap));
    ok(errs.length === 0, 'no page or console errors ' + JSON.stringify(errs.slice(0, 3)));
    await b.close(); }
  { const { b, p, errs } = await open(file, 'midi');
    await p.evaluate(() => { window.VTApp = Object.assign(window.VTApp || {}, { tv: () => true }); }); await sleep(300);
    await p.click('#mpVwMore'); await sleep(200);
    const o1 = await p.evaluate(() => document.getElementById('mpTools').classList.contains('open'));
    const r = await p.evaluate(() => ({ back: APP.back(), open: document.getElementById('mpTools').classList.contains('open'), launch: !document.getElementById('launch').hidden, exp: document.getElementById('mpVwMore').getAttribute('aria-expanded') }));
    ok(o1 && r.back && !r.open && !r.launch && r.exp === 'false', 'TV Back with the views row open: the row closes, the start screen stays shut ' + JSON.stringify(r));
    const r2 = await p.evaluate(() => ({ back: APP.back(), launch: !document.getElementById('launch').hidden }));
    ok(r2.back && r2.launch, 'Back again: the start screen ' + JSON.stringify(r2));
    ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
    await b.close(); }
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
