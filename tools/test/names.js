// the Names fingering level (Trix, 2026-12-12): Full fingerings plus each note's name under the staff, letters or
// solfège as Settings has it, in the MIDI player's strip and on the Fingerings pages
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
  ok(await p.evaluate(() => document.querySelectorAll('#fgLvMenu [data-lv]').length === 4 && document.querySelectorAll('#mpLvMenu [data-lv]').length === 4 && document.querySelectorAll('#segFgLv [data-lv]').length === 4), 'four levels in both menus and Settings');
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
  // the player's strip grows to hold the row
  await go('midi'); await sleep(1500);
  const st = await p.evaluate(() => ({ h: document.getElementById('mpScore').getBoundingClientRect().height, n: document.querySelectorAll('#mpScore .mp-nm').length, y: (() => { const t = document.querySelector('#mpScore .mp-nm'), s = document.getElementById('mpScore').getBoundingClientRect(); return t ? t.getBoundingClientRect().bottom - s.bottom : null; })() }));
  ok(st.h === 144 && st.n > 0 && st.y < 0, 'player strip 144 px, names inside it: ' + JSON.stringify(st));
  if (shots) { await p.evaluate(() => document.getElementById('mpScore').scrollIntoView({ block: 'center' })); await sleep(300); await p.screenshot({ path: shots + '/names-player.png' }); }
  await p.click('#mpLvBtn'); await sleep(200); await p.click('#mpLvMenu [data-lv="full"]'); await sleep(1200);
  ok(await p.evaluate(() => document.getElementById('mpScore').getBoundingClientRect().height === 128 && !document.querySelector('#mpScore .mp-nm')), 'Full: strip back to 128 px, no names');
  ok(errs.length === 0, 'no errors ' + errs.join(' | '));
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
