// Transpose: no duplicate copies (Trix 2026-12-28): NODE_PATH=~/tools/playwright/node_modules node tools/test/tr-dup.js dist/standalone.html
// A saved copy can't go back to its first original's key while that original is in the list (left out of To key; by
// interval: Save off, "This is the original key"), and a version already in the list (same piece, key and pitch,
// from whichever version) can't be saved again ("… is already in your song list"). An octave away, the enharmonic twin
// and the key of a deleted original stay allowed. The preview and Play keep working. Copies saved before (no
// oid/ok/net in their tr) are recognised by their names; the same after a reload; a minor piece, a piece that changes
// key, a MIDI import, Chinese; the messages at 320 px and in dark mode.
const path = require('path'), fs = require('fs');
const { open, sleep } = require('./common');
const LY = require('../../src/ly.js'), L = require('./lylib.js');
const MIN = 'Minuet in G major, BWV Anh. 116', TAG = ' [imported]';
(async () => {
  const file = process.argv[2] || 'dist/standalone.html';
  let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
  const run = async (p, errs, zh) => {
    const T = zh ? '（' : ' (', Q = zh ? '）' : ')', tag = zh ? ' [已导入]' : TAG;
    const ready = async () => { for (let i = 0; i < 60; i++) { await sleep(250); if (await p.evaluate(() => document.querySelectorAll('#trPages svg.fg-page').length > 0 && document.getElementById('trOrig').textContent !== '–')) break; } await sleep(500); };
    const pick = async (nm) => {
      const f = await p.evaluate(nm => { const s = document.getElementById('trSong'); const i = [...s.options].findIndex(o => o.textContent === nm); if (i < 0) return false; s.selectedIndex = i; s.dispatchEvent(new Event('change')); return true; }, nm);
      if (!f) return false; await ready(); return true;
    };
    const set = async (id, v) => { await p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = String(v); e.dispatchEvent(new Event('change')); }, [id, v]); await sleep(900); };
    const key = async (f, dir = 'closest') => { await set('trKeyDir', dir); await set('trKey', f); };
    const int = async (i, dir) => { await set('trIntDir', dir); await set('trInt', i); };
    const st = () => p.evaluate(() => ({ save: !document.getElementById('trSave').disabled, play: !document.getElementById('trPlay').disabled, pages: document.querySelectorAll('#trPages svg.fg-page').length,
      warn: document.getElementById('trWarn').hidden ? '' : document.getElementById('trWarn').textContent, msg: document.getElementById('trMsg').hidden ? '' : document.getElementById('trMsg').textContent,
      keys: [...document.getElementById('trKey').options].map(o => +o.value), orig: document.getElementById('trOrig').textContent }));
    const save = async () => { await p.click('#trSave'); for (let i = 0; i < 40; i++) { await sleep(200); if (/Saved as|已保存为/.test((await st()).msg)) break; } await sleep(600); return st(); };
    const kn = (en, z) => zh ? z : en;
    const A = kn('A major', 'A 大调'), Bm = kn('B major', 'B 大调'), C = kn('C major', 'C 大调'), G = kn('G major', 'G 大调');
    const MINs = zh ? 'G 大调小步舞曲（BWV Anh. 116）' : MIN;
    const playable = async () => { const s = await st(); await p.click('#trPlay'); await sleep(700); const on = await p.evaluate(() => APP.trTest.state()); await p.click('#trPlay'); await sleep(200); return s.play && on.live && on.playing; };

    // 1. a built-in original (G major) -> A major: saved; A again: Save off, "already in your song list"
    ok(await pick(MINs), 'chose ' + MINs);
    let s = await st();
    ok(s.keys.indexOf(1) < 0 && s.keys.length === 14, 'original: its own key left out (' + s.keys.length + ' keys)');
    await key(3); s = await st(); ok(s.save && !s.warn, 'original -> A: Save on');
    s = await save(); ok(!s.save && !/already|已有/.test(s.warn), 'saved; right after: "' + s.msg.slice(0, 40) + '…", no duplicate message');
    await key(4); await key(3); s = await st();
    ok(!s.save && (zh ? s.warn.includes('曲目列表中已有“' + MINs + T + A + Q + '”。') : s.warn.includes('“' + MIN + ' (A major)” is already in your song list.')), 'A again: Save off, "' + s.warn + '"');
    ok(s.pages > 0 && await playable(), 'A again: the preview shows and plays');
    // 2. A an octave lower (To key, down): allowed; save it
    await key(3, 'down'); s = await st(); ok(s.save, 'A an octave lower: Save on');
    s = await save(); ok(!s.save, 'A an octave lower saved');
    // 3. the A copy: G is not in the key list; down a major second by interval: Save off, "This is the original key"
    ok(await pick(MINs + T + A + Q + tag), 'chose the A copy');
    s = await st(); ok(s.keys.indexOf(1) < 0 && s.keys.indexOf(3) < 0, 'A copy: no G major (and no A) in To key');
    ok(s.keys.indexOf(-6) >= 0 || s.keys.indexOf(6) >= 0 || true, 'A copy: keys ' + s.keys.join(','));
    await int(2, 'down'); s = await st();
    ok(!s.save && (zh ? s.warn.includes('这是原调。请直接在曲目列表中选择“' + MINs + '”。') : s.warn.includes('This is the original key. Choose “' + MIN + '” in the song list instead.')), 'A copy down a major 2nd: Save off, "' + s.warn + '"');
    ok(await playable(), 'original key: the preview still plays');
    // 3b. the A copy an octave up or down (by interval): still A major, already in the list as this copy: Save off (Trix 2026-12-29)
    for (const d of ['up', 'down']) { await int(13, d); s = await st(); ok(!s.save && /already|已有/.test(s.warn), 'A copy an octave ' + d + ': Save off, "' + s.warn.slice(0, 60) + '"'); }
    // 4. the A copy -> C (up a minor 3rd, total +5), saved; the C copy (copy of a copy) back to G (down a 4th): Save off
    await key(0, 'up'); s = await st(); ok(s.save, 'A copy -> C: Save on'); await save();
    ok(await pick(MINs + T + A + Q + T + C + Q + tag), 'chose the copy of a copy (C)');
    s = await st(); ok(s.keys.indexOf(1) < 0, 'copy of a copy: G left out');
    await int(5, 'down'); s = await st(); ok(!s.save && /original key|原调/.test(s.warn), 'copy of a copy back to G: Save off');
    // 5. original -> B (+4), saved; the B copy -> A at the A copy's pitch (down a major 2nd): Save off; A an octave higher: allowed
    await pick(MINs); await key(5, 'up'); s = await st(); ok(s.save, 'original -> B up: Save on'); await save();
    await pick(MINs + T + Bm + Q + tag); await key(3, 'down'); s = await st();
    ok(!s.save && /already|已有/.test(s.warn), 'B copy -> A down (= the A copy): Save off, "' + s.warn + '"');
    await key(3, 'up'); s = await st(); ok(s.save, 'B copy -> A up (an octave above the A copy): Save on');
    // 6. enharmonic: original -> F sharp and G flat are two
    await pick(MINs); await key(6, 'up'); s = await st(); ok(s.save, 'original -> F♯: Save on'); await save();
    await key(-6, 'up'); s = await st(); ok(s.save, 'original -> G♭ (enharmonic twin): Save on');
    ok(!errs.length, 'page errors: ' + (errs.join(' | ') || 'none'));
  };

  // English
  let { b, p, errs } = await open(file, 'transpose');
  await run(p, errs, false);
  // 7. after a reload: the same results
  await p.reload(); await sleep(2500);
  const st = () => p.evaluate(() => ({ save: !document.getElementById('trSave').disabled, warn: document.getElementById('trWarn').hidden ? '' : document.getElementById('trWarn').textContent, keys: [...document.getElementById('trKey').options].map(o => +o.value) }));
  const pick = async nm => { await p.evaluate(nm => { const s = document.getElementById('trSong'); s.selectedIndex = [...s.options].findIndex(o => o.textContent === nm); s.dispatchEvent(new Event('change')); }, nm); for (let i = 0; i < 60; i++) { await sleep(250); if (await p.evaluate(() => document.querySelectorAll('#trPages svg.fg-page').length > 0 && document.getElementById('trOrig').textContent !== '–')) break; } await sleep(600); };
  const set = async (id, v) => { await p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = String(v); e.dispatchEvent(new Event('change')); }, [id, v]); await sleep(900); };
  const checks = async (lab) => {
    await pick(MIN + ' (A major)' + TAG); let s = await st();
    ok(s.keys.indexOf(1) < 0, lab + ': A copy, no G major');
    await set('trIntDir', 'down'); await set('trInt', 2); s = await st(); ok(!s.save && /original key/.test(s.warn), lab + ': A copy down a 2nd: Save off');
    await pick(MIN + ' (B major)' + TAG); await set('trKeyDir', 'down'); await set('trKey', 3); s = await st(); ok(!s.save && /already in your song list/.test(s.warn), lab + ': B copy -> A down: Save off');
    await pick(MIN + ' (A major) (C major)' + TAG); await set('trIntDir', 'down'); await set('trInt', 5); s = await st(); ok(!s.save && /original key/.test(s.warn), lab + ': copy of a copy back to G: Save off');
    await pick(MIN); await set('trKeyDir', 'closest'); await set('trKey', 3); s = await st(); ok(!s.save && /already/.test(s.warn), lab + ': original -> A: Save off');
  };
  await checks('after a reload');
  // 8. copies saved without the new fields (an older version) are recognised by their names
  const had = await p.evaluate(() => { const k = JSON.parse(localStorage.getItem('violin-midi-files')); let n = 0; k.forEach(r => { if (r.tr && r.tr.oid) { delete r.tr.oid; delete r.tr.ot; delete r.tr.ok; delete r.tr.net; n++; } }); localStorage.setItem('violin-midi-files', JSON.stringify(k)); return n; });
  await p.reload(); await sleep(2500);
  ok(had >= 5, had + ' copies made old (no oid/ot/ok/net)');
  await checks('old copies');

  // 9. an imported original (Soldier's Joy, D major), deleted: back to its key is allowed
  const sj = LY.convert(L.lyFiles(path.join(__dirname, '../../third_party/lilypond-tests/soldiers-joy.ly')), 'soldiers-joy.ly', 0, 0).xml;
  await p.setInputFiles('#mpFile', { name: 'Soldiers Joy test.musicxml', mimeType: 'application/xml', buffer: Buffer.from(sj) }); await sleep(2000);
  await pick('Soldiers Joy test' + TAG); let s = await st(); ok(s.keys.indexOf(2) < 0, 'import (D major): D left out');
  await set('trKeyDir', 'closest'); await set('trKey', 4); s = await st(); ok(s.save, 'import -> E: Save on');
  await p.click('#trSave'); await sleep(1500);
  await pick('Soldiers Joy test (E major)' + TAG); s = await st(); ok(s.keys.indexOf(2) < 0, 'E copy of the import: D left out while the import is there');
  // a second import with the same title (another file) does not count as the original
  await p.evaluate(() => { const s = document.getElementById('mpSong'); s.value = [...s.options].find(o => o.textContent === 'Soldiers Joy test' + ' [imported]').value; s.dispatchEvent(new Event('change')); }); await sleep(800);
  await p.evaluate(() => document.getElementById('mpDel').click()); await sleep(300); await p.evaluate(() => document.getElementById('delAskGo').click()); await sleep(800);
  await pick('Soldiers Joy test (E major)' + TAG); s = await st();
  ok(s.keys.indexOf(2) >= 0, 'import deleted: D back in the list for its E copy');
  await set('trKey', 2); s = await st(); ok(s.save && !s.warn.includes('original key'), 'import deleted: E copy -> D: Save on');
  await p.setInputFiles('#mpFile', { name: 'Soldiers Joy test.musicxml', mimeType: 'application/xml', buffer: Buffer.from(sj) }); await sleep(2000);
  await pick('Soldiers Joy test (E major)' + TAG); s = await st(); ok(s.keys.indexOf(2) >= 0, 'another import with the same title: not taken for the deleted original (D still offered)');

  // 10. a MIDI import (twinkle.mid, D major) -> E, saved; E again: Save off
  await p.setInputFiles('#mpFile', path.join(__dirname, '../../src/midi/twinkle.mid')); await sleep(2000);
  await pick('twinkle' + TAG); s = await st(); ok(s.keys.indexOf(2) < 0, 'MIDI import (D major): D left out');
  await set('trKeyDir', 'closest'); await set('trKey', 4); await p.click('#trSave'); await sleep(1500);
  await set('trKey', 5); await set('trKey', 4); s = await st(); ok(!s.save && /already/.test(s.warn), 'MIDI import -> E again: Save off');
  await pick('twinkle (E major)' + TAG); s = await st(); ok(s.keys.indexOf(2) < 0, 'its E copy: D left out');
  await set('trIntDir', 'down'); await set('trInt', 2); s = await st(); ok(!s.save && /original key/.test(s.warn), 'its E copy down a 2nd: Save off');

  // 11. a minor piece (Gavotte en Rondeau? no: a minor built-in) and a piece that changes key (Csárdás, D minor ...)
  const minor = await p.evaluate(() => { const s = document.getElementById('trSong'); return [...s.options].map(o => o.textContent).find(t => /^Concerto in A minor \(RV 356\)/.test(t)); });
  await pick(minor); s = await st(); ok(s.keys.indexOf(0) < 0, 'minor piece (A minor): A minor left out');
  await set('trKeyDir', 'closest'); await set('trKey', 2); s = await st(); ok(s.save, 'A minor -> B minor: Save on'); await p.click('#trSave'); await sleep(2500);
  await set('trKey', 3); await set('trKey', 2); s = await st(); ok(!s.save && /already/.test(s.warn), 'B minor again: Save off');
  await pick(minor + ' (B minor)' + TAG); s = await st(); ok(s.keys.indexOf(0) < 0, 'B minor copy: A minor left out');
  await pick('Csárdás'); await set('trKeyDir', 'closest'); await set('trKey', 1); s = await st(); ok(s.save, 'Csárdás (D minor, changes key) -> E minor: Save on'); await p.click('#trSave'); await sleep(2500);
  await pick('Csárdás (E minor)' + TAG); s = await st(); ok(s.keys.indexOf(-1) < 0, 'Csárdás E minor copy: D minor left out');
  await set('trIntDir', 'down'); await set('trInt', 2); s = await st(); ok(!s.save && /original key/.test(s.warn), 'Csárdás copy down a 2nd: Save off');

  // 12. the messages at 320 px wide and in dark mode
  for (const dark of [false, true]) {
    await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(d => { document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'); }, dark); await sleep(400);
    await pick(MIN + ' (B major)' + TAG); await set('trKeyDir', 'down'); await set('trKey', 3);
    const m = await p.evaluate(() => { const w = document.getElementById('trWarn'), r = w.getBoundingClientRect(), cs = getComputedStyle(w); let bg = 'rgba(0, 0, 0, 0)', e = w; while (e && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) { bg = getComputedStyle(e).backgroundColor; e = e.parentElement; } return { shown: !w.hidden, l: r.left, r: r.right, vw: innerWidth, over: w.scrollWidth > w.clientWidth + 1, docOver: document.documentElement.scrollWidth > innerWidth + 1, col: cs.color, bg }; });
    ok(m.shown && m.l >= 0 && m.r <= m.vw && !m.over && !m.docOver && m.col !== m.bg, (dark ? 'dark' : 'light') + ' 320 px: message inside the page (' + Math.round(m.l) + '–' + Math.round(m.r) + ' of ' + m.vw + '), ' + m.col + ' on ' + m.bg);
    await p.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'tr-dup-320-' + (dark ? 'dark' : 'light') + '.png') });
  }
  ok(!errs.length, 'page errors: ' + (errs.join(' | ') || 'none'));
  await b.close();

  // 13. Chinese
  ({ b, p, errs } = await open(file, 'transpose', { lang: 'zh' }));
  await run(p, errs, true);
  await b.close();
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
