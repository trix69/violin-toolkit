// Transpose tool (Trix 2026-12-20): node tools/test/transpose.js dist/standalone.html
// pitch spelling, key-mode and interval-mode plans, the preview pages, the low-note warning, saving as an import
// (title, remark in the footer, no written fingerings), and the saved copy surviving a reload.
const { open, sleep } = require('./common');
(async () => {
  const file = process.argv[2] || 'dist/standalone.html';
  const { b, p, errs } = await open(file, 'transpose');
  let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
  // spelling: [letter, alter, octave] -> after the interval
  const sp = await p.evaluate(() => {
    const T = APP.trTest, N = (l, a, o, iv, s) => { const r = T.note('CDEFGAB'.indexOf(l), a, o, iv, s); return 'CDEFGAB'[r[0]] + (r[1] > 0 ? '#'.repeat(r[1]) : 'b'.repeat(-r[1])) + r[2]; };
    const G2A = T.plan({ mode: 'key', from: 1, to: 3, dir: 'closest' }), C2Eb = T.plan({ mode: 'key', from: 0, to: -3, dir: 'closest' }), C2E = T.plan({ mode: 'key', from: 0, to: 4, dir: 'down' });
    const p5d = T.plan({ mode: 'int', int: 8, dir: 'down' }), oct = T.plan({ mode: 'int', int: 13, dir: 'up' }), a1 = T.plan({ mode: 'int', int: 0, dir: 'up' });
    return { G2A, C2Eb, C2E, p5d, a1,
      a: N('F', 1, 4, G2A), b: N('B', 0, 4, C2Eb), c: N('C', 0, 5, C2E), d: N('D', 0, 5, p5d), e: N('G', 0, 3, oct), f: N('F', 1, 4, a1), g: N('F', 1, 4, a1, true), h: N('B', -1, 4, C2Eb) };
  });
  ok(sp.G2A.st === 1 && sp.G2A.se === 2 && sp.G2A.d === 2, 'G major -> A major closest = up a major 2nd, +2 fifths ' + JSON.stringify(sp.G2A));
  ok(sp.C2Eb.st === 2 && sp.C2Eb.se === 3 && sp.C2Eb.d === -3, 'C -> Eb closest = up a minor 3rd ' + JSON.stringify(sp.C2Eb));
  ok(sp.C2E.st === -5 && sp.C2E.se === -8, 'C -> E down = down a minor 6th ' + JSON.stringify(sp.C2E));
  ok(sp.p5d.d === -1, 'down a perfect 5th = one flat more ' + JSON.stringify(sp.p5d));
  ok(sp.a === 'G#4', 'F#4 G->A = G#4 (' + sp.a + ')');
  ok(sp.b === 'D5', 'B4 C->Eb = D5 (' + sp.b + ')');
  ok(sp.h === 'Db5', 'Bb4 C->Eb = Db5 (' + sp.h + ')');
  ok(sp.c === 'E4', 'C5 C->E down = E4 (' + sp.c + ')');
  ok(sp.d === 'G4', 'D5 down a 5th = G4 (' + sp.d + ')');
  ok(sp.e === 'G4', 'G3 up an octave = G4 (' + sp.e + ')');
  ok(sp.f === 'F##4' && sp.g === 'G4', 'F#4 up an augmented unison = F##4, single only G4 (' + sp.f + ', ' + sp.g + ')');
  // the tool: Ode to Joy (MIDI) and Minuet (MusicXML)
  const pick = async nm => { await p.evaluate(nm => { const s = document.getElementById('trSong'); const i = [...s.options].findIndex(o => o.textContent.startsWith(nm)); s.selectedIndex = i; s.dispatchEvent(new Event('change')); }, nm);
    for (let i = 0; i < 40; i++) { await sleep(250); if (await p.evaluate(() => document.querySelectorAll('#trPages svg.fg-page').length > 0 && document.getElementById('trOrig').textContent !== '–')) break; } await sleep(400); };
  const state = () => p.evaluate(() => ({ orig: trOrig.textContent, pages: document.querySelectorAll('#trPages svg.fg-page').length, title: (document.querySelector('#trPages .fg-title') || {}).textContent, foot: [...document.querySelectorAll('#trPages svg.fg-page')[0]?.querySelectorAll('.fg-run') || []].map(t => t.textContent), warn: trWarn.hidden ? '' : trWarn.textContent, save: !trSave.disabled, sub: (document.querySelectorAll('#trPages .fg-sub')[1] || document.querySelectorAll('#trPages .fg-sub')[0] || {}).textContent }));
  await pick('Minuet in G major, BWV Anh. 116');
  let s = await state();
  const ks = await p.evaluate(() => [...trKey.options].map(o => o.textContent)), kv = await p.evaluate(() => [trKey.value, trKey.options[trKey.selectedIndex].textContent]);
  ok(/G major/.test(s.orig) && s.pages > 0 && s.save && ks.length === 14 && ks.indexOf('G major') < 0 && kv[0] === '3', 'Minuet: original ' + s.orig + ', ' + s.pages + ' preview page(s); 14 keys offered, no G major; first shown ' + kv[1]);
  await p.selectOption('#trKey', '3'); await sleep(1200); s = await state();
  ok(/A major\)$/.test(s.title) && /A major/.test(s.sub) && s.save, 'to A major: title "' + s.title + '", key line "' + s.sub + '"');
  ok(s.foot.some(t => /Transposed by Violin Toolkit: G major → A major, up a major second/.test(t)), 'remark: ' + s.foot.join(' | '));
  await p.selectOption('#trKeyDir', 'down'); await sleep(1200); s = await state();
  ok(/down a minor seventh/.test(s.foot.join(' ')) && /below the violin/.test(s.warn), 'A major down: remark down a minor 7th, warning "' + s.warn + '"');
  await p.selectOption('#trKeyDir', 'up'); await sleep(1200);
  // the player bar plays the preview (Trix): A major's song in the player, the play line on the pages; leaving restores G
  ok(await p.evaluate(() => !document.getElementById('trKs') && !document.getElementById('trSingle') && !document.querySelector('#view-transpose input[type=checkbox]')), 'no checkboxes: key signatures always move, double sharps/flats kept');
  await p.click('#trPlay'); await sleep(4500);
  let st = await p.evaluate(() => APP.trTest.state());
  const line = await p.evaluate(() => [...document.querySelectorAll('#trPages line.fg-head')].some(l => l.style.display !== 'none' && +l.getAttribute('x1') > 0));
  const tt = await p.evaluate(() => trTime.textContent);
  ok(st.live && st.sf === 3 && st.playing && st.pos > 0.5 && line, 'playing the preview: ' + JSON.stringify(st) + ', line shown ' + line + ', "' + tt + '"');
  await p.click('#trFaster'); await sleep(200);
  ok(/105%/.test(await p.evaluate(() => trTime.textContent)), 'faster: ' + await p.evaluate(() => trTime.textContent));
  await p.click('#trSlower'); await p.click('#trPlay'); await sleep(300);
  st = await p.evaluate(() => APP.trTest.state());
  ok(!st.playing && st.live, 'paused, still on the preview');
  await p.evaluate(() => APP.show('midi')); await sleep(500);
  st = await p.evaluate(() => APP.trTest.state());
  ok(!st.live && st.sf === 1 && !st.playing, 'left Transpose: the player has the original back (G major) ' + JSON.stringify(st));
  await p.evaluate(() => APP.show('transpose')); await sleep(1500);
  // save it
  await p.click('#trSave'); await sleep(1500);
  const msg = await p.evaluate(() => trMsg.textContent);
  ok(/Saved as “Minuet in G major, BWV Anh. 116 \(A major\)”/.test(msg), 'saved: ' + msg);
  const list = await p.evaluate(() => [...document.getElementById('mpSong').options].map(o => o.textContent).filter(t => /imported/.test(t)));
  ok(list.length === 1 && /A major\) \[imported\]/.test(list[0]), 'in the player list: ' + list.join(', '));
  const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('violin-midi-files'))[0]);
  ok(rec && rec.tr && rec.tr.to === 3 && /\.musicxml$/.test(rec.fn), 'kept record: ' + (rec && rec.fn) + ' tr ' + JSON.stringify(rec && rec.tr));
  // Fingerings page for the saved copy: remark in the footer, key A major, no written fingers (xfg) left
  await p.reload(); await sleep(2000);
  await p.evaluate(() => APP.show ? APP.show('fingering') : document.querySelector('.tab[data-view="fingering"]').click());
  await p.evaluate(() => { const s = document.getElementById('fgSong'); const i = [...s.options].findIndex(o => /A major\)/.test(o.textContent)); s.selectedIndex = i; s.dispatchEvent(new Event('change')); });
  await sleep(2500);
  const fg = await p.evaluate(() => ({ foot: [...document.querySelectorAll('#fgPages svg.fg-page')[0].querySelectorAll('.fg-run')].map(t => t.textContent), sub: [...document.querySelectorAll('#fgPages .fg-sub')].map(t => t.textContent).join(' / ') }));
  ok(fg.foot.some(t => /G major → A major/.test(t)) && /A major/.test(fg.sub), 'after reload, Fingerings: ' + fg.sub + ' | ' + fg.foot.join(' | '));
  // a MusicXML with written fingerings: they are taken out
  const strip = await p.evaluate(() => {
    const x = '<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'
      + '<note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>whole</type><notations><technical><fingering>4</fingering><string>2</string></technical></notations></note></measure></part></score-partwise>';
    const t = APP.trTest.bytes(new TextEncoder().encode(x).buffer, { mode: 'key', from: 0, to: 2, dir: 'up', keys: true });
    return new TextDecoder().decode(t.buf);
  });
  ok(!/fingering|<string>/.test(strip) && /<step>F<\/step><alter>1<\/alter><octave>5/.test(strip) && /<fifths>2</.test(strip), 'written fingering and string number removed, E5 -> F#5, 2 sharps');
  // MIDI: Ode to Joy (a .mid built-in) to F major
  await p.evaluate(() => APP.show('transpose'));
  await pick('Ode to Joy');
  await p.selectOption('#trKey', '-1'); await sleep(1500); s = await state();
  ok(s.pages > 0 && /F major/.test(s.title || '') && s.save, 'MIDI Ode to Joy -> F major preview: "' + s.title + '"');
  // a piece that changes key: every key, with its bar (Trix); a key signature without a mode read as the parallel key
  for (const [nm, want] of [['Humoresque No. 7', 'G major → G minor (bar 25) → G major (bar 41)'], ['Der Lindenbaum', 'E major → E minor (bar 25) → E major (bar 37)'], ['Csárdás', 'D minor → D major (bar 54) → D minor (bar 86) → D major (bar 100)']]) {
    await pick(nm); await sleep(800);
    const o = await p.evaluate(() => [trOrigL.textContent, trOrig.textContent.replace(/\s+/g, ' ')]);
    ok(o[0] === 'Original keys' && o[1] === want, nm + ': ' + o.join(': '));
  }
  await pick('Ode to Joy'); await sleep(800);
  const one = await p.evaluate(() => [trOrigL.textContent, trOrig.textContent]);
  ok(one[0] === 'Original key' && !/→/.test(one[1]), 'one key: ' + one.join(': '));
  await p.selectOption('#trKey', '-1'); await sleep(1500);
  // 中文
  await p.evaluate(() => I18N.set('zh')); await sleep(800); s = await state();
  ok(/小提琴工具箱移调/.test(s.foot.join(' ')) && /F 大调）$/.test(s.title || ''), 'zh: ' + s.title + ' | ' + s.foot.join(' | '));
  ok(!errs.length, 'page errors: ' + (errs.join(' / ') || 'none'));
  await b.close();
  console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
