// the Names and Octave fingering levels (Trix, 2026-12-12): Full fingerings plus each note's name under the staff, letters
// or solfège as Settings has it; Octave adds a small lowered octave number (D4). Fingerings pages only, not the MIDI player
const { open, tune, sleep } = require('./common');
(async () => {
  const shots = process.argv[3];
  const { b, p, errs } = await open(process.argv[2], 'tuner'); await sleep(500);
  const go = async v => { await p.evaluate(() => { if (document.getElementById('launch').hidden) document.getElementById('switchTool').click(); }); await sleep(400); await p.evaluate(v => document.querySelector('.launch-btn[data-view="' + v + '"]').click(), v); await sleep(1500); };
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const names = sel => p.evaluate(s => [...document.querySelectorAll(s + ' .mp-nm')].map(t => t.textContent), sel);
  await go('fingering'); await tune(p, 'Twinkle, Twinkle, Little Star');
  ok((await names('#fgPages')).length === 0, 'Full: no names');
  const fullFing = await p.evaluate(() => document.querySelectorAll('#fgPages .fing').length);
  ok(await p.evaluate(() => document.querySelectorAll('#fgLvMenu [data-lv]').length === 5 && document.querySelectorAll('#mpLvMenu [data-lv]').length === 3 && document.querySelectorAll('#segFgLv [data-lv]').length === 5), 'five levels on Fingerings and in Settings, three in the player');
  await p.click('#fgLvBtn'); await sleep(200); await p.click('#fgLvMenu [data-lv="names"]'); await sleep(2000);
  let n = await names('#fgPages');
  ok(n.slice(0, 7).join(' ') === 'D D A A B B A', 'Twinkle names: ' + n.slice(0, 8).join(' '));
  ok(await p.evaluate(() => document.querySelectorAll('#fgPages .fing').length) === fullFing, 'all fingerings still shown (' + fullFing + ')');
  ok(await p.evaluate(() => APP.fgLevel() === 'names' && localStorage.getItem('violin-fg-level') === 'names' && document.getElementById('fgLvGlyph').textContent === '1A'), 'level stored, glyph 1A');
  ok(await p.evaluate(() => { const t = document.querySelector('#fgPages .mp-nm'); return t && getComputedStyle(t).fill !== 'rgb(0, 0, 0)'; }), 'names in the string colour');
  if (shots) { await p.evaluate(() => document.querySelector('#fgPages svg.fg-page').scrollIntoView()); await sleep(300); await p.screenshot({ path: shots + '/names-pages.png' }); }
  await p.evaluate(() => I18N.setNames('solfege')); await sleep(2000);
  n = await names('#fgPages'); ok(n.slice(0, 7).join(' ') === 'Re Re La La Si Si La', 'solfège: ' + n.slice(0, 7).join(' '));
  // a piece with sharps: Canon in D has F♯ / Fa♯
  const canon = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /Canon/.test(t)));
  await tune(p, canon); n = await names('#fgPages');
  ok(n.some(x => x === 'Fa♯'), 'Canon has Fa♯: ' + n.slice(0, 10).join(' '));
  await p.evaluate(() => I18N.setNames('letter')); await sleep(2000);
  n = await names('#fgPages'); ok(n.some(x => x === 'F♯') && !n.some(x => /Fa/.test(x)), 'back to letters: ' + n.slice(0, 10).join(' '));
  // Octave: D4, the number smaller and lower
  await p.click('#fgLvBtn'); await sleep(200); await p.click('#fgLvMenu [data-lv="octave"]'); await sleep(2000);
  await tune(p, 'Twinkle, Twinkle, Little Star');
  n = await names('#fgPages'); ok(n.slice(0, 7).join(' ') === 'D4 D4 A4 A4 B4 B4 A4', 'octave: ' + n.slice(0, 7).join(' '));
  const o = await p.evaluate(() => { const t = document.querySelector('#fgPages .mp-nm'), s = t.querySelector('tspan'); return s && { big: parseFloat(getComputedStyle(t).fontSize), small: parseFloat(getComputedStyle(s).fontSize), dy: +s.getAttribute('dy') }; });
  ok(o && o.small < o.big && o.dy > 0, 'octave number smaller and lowered ' + JSON.stringify(o));
  if (shots) { await p.evaluate(() => document.querySelector('#fgPages svg.fg-page').scrollIntoView()); await sleep(300); await p.screenshot({ path: shots + '/octave-pages.png' }); }
  await p.evaluate(() => I18N.setNames('solfege')); await sleep(2000);
  n = await names('#fgPages'); ok(n[0] === 'Re4', 'solfège octave: ' + n[0]); await p.evaluate(() => I18N.setNames('letter')); await sleep(1500);
  // no name touches a word, dynamic or hairpin under the staff, in every tune that has them
  const tunes = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  let hit = [], checked = 0;
  for (const t of tunes) {
    await tune(p, t);
    const r = await p.evaluate(() => { const H = [], nm = [...document.querySelectorAll('#fgPages .mp-nm')].map(e => e.getBoundingClientRect()), w = [...document.querySelectorAll('#fgPages .mp-word, #fgPages .mp-dyn')].map(e => [e.textContent, e.getBoundingClientRect()]);
      w.forEach(([tx, b]) => { if (b.width && nm.some(n => n.width && n.left < b.right - 0.5 && n.right > b.left + 0.5 && n.top < b.bottom - 1 && n.bottom > b.top + 1)) H.push(tx); }); return { H, n: w.length }; });
    if (r.n) checked++; if (r.H.length) hit.push(t + ': ' + r.H.slice(0, 3).join(','));
  }
  ok(hit.length === 0, 'no name overlaps a word or dynamic (' + checked + ' tunes with them) ' + hit.slice(0, 5).join(' | '));
  // labels follow Settings: 唱名 / 音名, Re4 / D4
  await p.evaluate(() => { I18N.set('zh'); I18N.setNames('solfege'); }); await sleep(800);
  let lb = await p.evaluate(() => [...document.querySelectorAll('#fgLvMenu [data-lv="names"], #fgLvMenu [data-lv="octave"], #segFgLv [data-lv="names"], #segFgLv [data-lv="octave"]')].map(b => b.textContent).join(' / '));
  ok(lb === '全部指法＋唱名 / 全部指法＋唱名和八度（Re4） / 唱名 / Re4', 'zh solfège labels: ' + lb);
  await p.evaluate(() => I18N.setNames('letter')); await sleep(800);
  lb = await p.evaluate(() => [...document.querySelectorAll('#fgLvMenu [data-lv="names"], #segFgLv [data-lv="names"]')].map(b => b.textContent).join(' / '));
  ok(lb === '全部指法＋音名 / 音名', 'zh letter labels: ' + lb);
  await p.evaluate(() => I18N.set('en')); await sleep(800);
  lb = await p.evaluate(() => document.querySelector('#fgLvMenu [data-lv="octave"]').textContent);
  ok(lb === 'Full fingerings + note names with octave (D4)', 'en label: ' + lb);
  // the MIDI player: no names, strip as before, its menu shows Full
  await go('midi'); await sleep(1500);
  const st = await p.evaluate(() => ({ h: document.getElementById('mpScore').getBoundingClientRect().height, n: document.querySelectorAll('#mpScore .mp-nm').length, g: document.getElementById('mpLvGlyph').textContent, c: (document.querySelector('#mpLvMenu [aria-checked="true"]') || {}).dataset }));
  ok(st.h === 128 && st.n === 0 && st.g === '123' && st.c && st.c.lv === 'full', 'player: no names, 128 px, menu shows Full ' + JSON.stringify(st));
  ok(await p.evaluate(() => APP.fgLevel()) === 'octave', 'the setting is kept for the pages');
  ok(errs.length === 0, 'no errors ' + errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
