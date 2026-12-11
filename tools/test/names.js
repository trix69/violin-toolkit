// the names levels (Trix, 2026-12-12): Full fingerings plus each note's name under the staff, as pitch (D) or solfège
// (Re), with or without the octave (D4, the 4 small and lowered); pitch + octave is the default. Fingerings pages only,
// not the MIDI player; the row drops under a word, dynamic or hairpin in its way
const { open, tune, sleep } = require('./common');
(async () => {
  const shots = process.argv[3];
  const { b, p, errs } = await open(process.argv[2], 'tuner'); await sleep(500);
  const go = async v => { await p.evaluate(() => { if (document.getElementById('launch').hidden) document.getElementById('switchTool').click(); }); await sleep(400); await p.evaluate(v => document.querySelector('.launch-btn[data-view="' + v + '"]').click(), v); await sleep(1500); };
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const names = () => p.evaluate(() => [...document.querySelectorAll('#fgPages .mp-nm')].map(t => t.textContent));
  const pick = async lv => { await p.click('#fgLvBtn'); await sleep(200); await p.click('#fgLvMenu [data-lv="' + lv + '"]'); await sleep(1800); };
  await go('fingering'); await tune(p, 'Twinkle, Twinkle, Little Star');
  const menu = await p.evaluate(() => [...document.querySelectorAll('#fgLvMenu [data-lv]')].map(b => b.textContent).join(' | '));
  ok(menu === 'Full fingerings + pitch + octave | Full fingerings + solfège + octave | Full fingerings + pitch | Full fingerings + solfège | Full fingerings | Medium fingerings | Minimum fingerings', 'menu: ' + menu);
  ok(await p.evaluate(() => APP.fgLevel() === 'pitch-oct' && document.getElementById('fgLvGlyph').textContent === 'A4' && document.querySelector('#fgLvMenu [aria-checked="true"]').dataset.lv === 'pitch-oct'), 'default: pitch + octave, glyph A4');
  let n = await names(); ok(n.slice(0, 7).join(' ') === 'D4 D4 A4 A4 B4 B4 A4', 'pitch + octave: ' + n.slice(0, 7).join(' '));
  const o = await p.evaluate(() => { const t = document.querySelector('#fgPages .mp-nm'), s = t.querySelector('tspan'); return s && { big: parseFloat(getComputedStyle(t).fontSize), small: parseFloat(getComputedStyle(s).fontSize), dy: +s.getAttribute('dy') }; });
  ok(o && o.small < o.big && o.dy > 0, 'octave number smaller and lowered ' + JSON.stringify(o));
  ok(await p.evaluate(() => { const t = document.querySelector('#fgPages .mp-nm'); return getComputedStyle(t).fill !== 'rgb(0, 0, 0)'; }), 'names in the string colour');
  if (shots) { await p.evaluate(() => document.querySelector('#fgPages svg.fg-page').scrollIntoView()); await sleep(300); await p.screenshot({ path: shots + '/names-pages.png' }); }
  await pick('sol-oct'); n = await names(); ok(n.slice(0, 7).join(' ') === 'Re4 Re4 La4 La4 Si4 Si4 La4', 'solfège + octave: ' + n.slice(0, 7).join(' '));
  await pick('pitch'); n = await names(); ok(n.slice(0, 7).join(' ') === 'D D A A B B A', 'pitch: ' + n.slice(0, 7).join(' '));
  await pick('sol'); n = await names(); ok(n.slice(0, 7).join(' ') === 'Re Re La La Si Si La', 'solfège: ' + n.slice(0, 7).join(' '));
  await p.evaluate(() => I18N.setNames('letter')); await sleep(1200);
  ok((await names())[0] === 'Re', 'Settings → Note names does not change the level');
  await pick('full'); const fullFing = await p.evaluate(() => document.querySelectorAll('#fgPages .fing').length);
  ok((await names()).length === 0, 'Full: no names');
  await pick('pitch'); ok(await p.evaluate(() => document.querySelectorAll('#fgPages .fing').length) === fullFing, 'all fingerings shown with names (' + fullFing + ')');
  const canon = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /Canon/.test(t)));
  await tune(p, canon); n = await names(); ok(n.includes('F♯') && n.includes('C♯'), 'Canon sharps: ' + n.slice(0, 6).join(' '));
  // a chord: every note's name, the top one first, a line each (Trix: Serenade's opening chord)
  const ser = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /K525/.test(t)));
  await pick('pitch-oct'); await tune(p, ser);
  const ch = await p.evaluate(() => { const t = [...document.querySelector('#fgPages svg.fg-page').querySelectorAll('.mp-nm')], x0 = t[0].getAttribute('x'); return t.filter(e => e.getAttribute('x') === x0).map(e => e.textContent + '@' + e.getAttribute('y')); });
  const ys = ch.map(c => +c.split('@')[1]);
  ok(ch.length >= 3 && ys.every((y, i) => !i || y - ys[i - 1] === 12) && ch[0].split('@')[0] === 'G5', 'Serenade chord names stacked: ' + ch.join(' '));
  // no name touches a word, dynamic or hairpin under the staff, in every tune that has them
  await pick('pitch-oct');
  const tunes = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  let hit = [], checked = 0;
  for (const t of tunes) {
    await tune(p, t);
    const r = await p.evaluate(() => { const H = [], nm = [...document.querySelectorAll('#fgPages .mp-nm')].map(e => e.getBoundingClientRect()), w = [...document.querySelectorAll('#fgPages .mp-word, #fgPages .mp-dyn')].map(e => [e.textContent, e.getBoundingClientRect()]);
      w.forEach(([tx, b]) => { if (b.width && nm.some(n => n.width && n.left < b.right - 0.5 && n.right > b.left + 0.5 && n.top < b.bottom - 1 && n.bottom > b.top + 1)) H.push(tx); }); return { H, n: w.length }; });
    if (r.n) checked++; if (r.H.length) hit.push(t + ': ' + r.H.slice(0, 3).join(','));
  }
  ok(hit.length === 0 && checked > 30, 'no name overlaps a word or dynamic (' + checked + ' tunes with them) ' + hit.slice(0, 5).join(' | '));
  // Settings: seven levels, the same choice; zh labels
  // Settings: D4, Full, Medium, Minimum and More (like A4); More lists all seven
  await p.evaluate(() => document.getElementById('openSettings').click()); await sleep(600);
  const row = await p.evaluate(() => [...document.querySelectorAll('#segFgLv button')].map(b => b.textContent + (b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' ') + ' / ' + document.getElementById('fgLvName').textContent);
  ok(/^Full \+ A4\* Medium Minimum More \/ Full fingerings \+ pitch \+ octave$/.test(row), 'Settings row: ' + row);
  await p.click('#fgLvMore'); await sleep(400);
  const list = await p.evaluate(() => [...document.querySelectorAll('#fgLvList button')].map(b => b.querySelector('b').textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join(' '));
  ok(list === 'A4* La4 A La 123 1·3 1', 'More list: ' + list);
  await p.click('#fgLvList [data-lv="sol"]'); await sleep(1500);
  ok(await p.evaluate(() => APP.fgLevel() === 'sol' && document.querySelector('#fgLvList [data-lv="sol"]').getAttribute('aria-checked') === 'true'), 'More list sets solfège');
  await p.click('#fgLvDone'); await sleep(300);
  const more = await p.evaluate(() => [document.getElementById('fgLvMore').textContent, document.getElementById('fgLvMore').getAttribute('aria-pressed'), document.getElementById('fgLvPop').hidden, !document.querySelector('#segFgLv [aria-checked="true"]'), document.getElementById('fgLvName').textContent].join(' | '));
  ok(/^La… \| true \| true \| true \| Full fingerings \+ solfège$/.test(more), 'More shows the level from its list: ' + more);
  await p.click('#segFgLv [data-lv="pitch-oct"]'); await sleep(1500);
  ok(await p.evaluate(() => APP.fgLevel() === 'pitch-oct' && document.getElementById('fgLvMore').textContent === 'More'), 'row button back to Full + A4');
  await p.click('#sheetDone'); await sleep(400);
  await p.evaluate(() => I18N.set('zh')); await sleep(800);
  const zm = await p.evaluate(() => [...document.querySelectorAll('#fgLvMenu [data-lv]')].slice(0, 4).map(b => b.textContent).join(' | '));
  ok(zm === '全部指法＋音名＋八度 | 全部指法＋唱名＋八度 | 全部指法＋音名 | 全部指法＋唱名', 'zh: ' + zm);
  ok(await p.evaluate(() => /音名＋八度/.test(document.getElementById('fgLvBtn').getAttribute('aria-label'))), 'zh button label');
  await p.evaluate(() => I18N.set('en')); await sleep(800);
  // an old test-build id carries over
  await p.evaluate(() => localStorage.setItem('violin-fg-level', 'octave')); await p.reload(); await sleep(1500);
  ok(await p.evaluate(() => APP.fgLevel()) === 'pitch-oct', "old 'octave' opens as pitch + octave");
  // the MIDI player: no names, strip as before, its menu shows Full
  await go('midi'); await sleep(1500);
  const st = await p.evaluate(() => ({ h: document.getElementById('mpScore').getBoundingClientRect().height, n: document.querySelectorAll('#mpScore .mp-nm').length, g: document.getElementById('mpLvGlyph').textContent, c: (document.querySelector('#mpLvMenu [aria-checked="true"]') || {}).dataset, items: document.querySelectorAll('#mpLvMenu [data-lv]').length }));
  ok(st.h === 128 && st.n === 0 && st.g === '123' && st.c && st.c.lv === 'full' && st.items === 3, 'player: three levels, no names, menu shows Full ' + JSON.stringify(st));
  ok(errs.length === 0, 'no errors ' + errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
