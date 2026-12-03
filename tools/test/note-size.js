// pages' note size (Trix 1.57): Small (the old 0.62) / Medium / Large in the fingerings menu; re-lays the pages, kept, Play-along's Pages too;
// a piece shorter than a page is drawn at the largest size that keeps it on one page (never smaller than the chosen one)
const { open, tune, sleep } = require('./common');
(async () => {
  const shots = process.argv[3];
  const { b, p, errs } = await open(process.argv[2], 'fingering'); await sleep(800);
  const info = () => p.evaluate(() => { const g = document.querySelector('#fgPages svg.fg-page > g[transform*="scale"]'); return { pages: document.querySelectorAll('#fgPages svg.fg-page').length, k: g && +g.getAttribute('transform').match(/scale\(([\d.]+)\)/)[1], sz: APP.fgSize(), drawn: APP.fgSize('drawn') }; });
  const ticked = m => p.evaluate(m => document.querySelector('#' + m + ' [data-sz][aria-checked="true"]').dataset.sz, m);
  const go = async v => { if (!(await p.evaluate(() => document.getElementById('launch').hidden === false))) await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(400); await p.click('.launch-btn[data-view="' + v + '"]'); await sleep(1500); };
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const pick = async (btn, sz) => { await p.click('#' + btn); await sleep(200); await p.click('#' + btn.replace('Btn', 'Menu') + ' [data-sz="' + sz + '"]'); await sleep(900); };
  await tune(p, 'Twinkle, Twinkle, Little Star');
  let s = await info(); ok(s.sz === 'auto' && s.k > 0.95 && s.k <= 1.24 && s.pages === 1, 'Twinkle, Auto (default): bigger than Large, one page ' + JSON.stringify(s));
  ok(await ticked('fgSzMenu') === 'auto', 'size menu ticks Auto'); ok(await p.evaluate(() => document.getElementById('fgSzGlyph').textContent) === 'A', 'button shows A');
  ok(await p.evaluate(() => !document.getElementById('fgZoomIn') && !document.getElementById('paZoomIn') && !document.querySelector('#fgLvMenu [data-sz], #mpLvMenu [data-sz]')), 'zoom buttons gone; 123 menus have no size items');
  await pick('fgSzBtn', 'small'); s = await info(); ok(s.k === 0.62 && s.drawn === 'small', 'Twinkle, Small chosen: Small ' + JSON.stringify(s));
  await pick('fgSzBtn', 'medium'); s = await info(); ok(s.k === 0.78, 'Twinkle, Medium chosen: Medium ' + JSON.stringify(s));
  await pick('fgSzBtn', 'auto'); s = await info(); ok(s.k > 0.95 && s.sz === 'auto', 'Twinkle, Auto again: big ' + JSON.stringify(s));
  await tune(p, await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /Canon/.test(t))));
  s = await info(); ok(s.pages === 3 && s.k >= 0.62, 'Canon Auto: still 3 pages, scale ' + JSON.stringify(s));
  await pick('fgSzBtn', 'medium'); let s1 = await info(); ok(s1.k >= 0.78 && s1.pages > s.pages, 'Canon Medium (filled): ' + JSON.stringify(s1));
  await pick('fgSzBtn', 'large'); let s2 = await info(); ok(s2.k >= 0.95 && s2.pages > s1.pages, 'Canon Large (filled): ' + JSON.stringify(s2));
  if (shots) await p.screenshot({ path: shots + '/fing-large.png' });
  await pick('fgSzBtn', 'auto');
  await go('playalong');
  await p.click('#paSzBtn'); await sleep(200);
  ok(await p.evaluate(() => document.querySelector('#paSzMenu [data-sz="small"]').offsetParent !== null), 'size menu opens in Play-along Pages');
  if (shots) await p.screenshot({ path: shots + '/pa-menu.png' });
  await p.click('#paSzMenu [data-sz="medium"]'); await sleep(900);
  s = await info(); ok(s.k >= 0.78 && s.sz === 'medium', 'Play-along Medium: ' + JSON.stringify(s));
  ok(await p.evaluate(() => localStorage.getItem('violin-fg-size')) === 'medium', 'stored');
  await p.reload(); await sleep(1500); await go('fingering'); await tune(p, await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /Canon/.test(t))));
  s = await info(); ok(s.k >= 0.78 && s.sz === 'medium', 'kept after reload: ' + JSON.stringify(s));
  await go('midi'); ok(await p.evaluate(() => document.getElementById('paSzBtn').offsetParent === null), 'no size button in the MIDI player');
  // Settings > Note size on pages: the same setting, both ways
  await go('fingering'); await tune(p, await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /Canon/.test(t))));
  await p.evaluate(() => document.getElementById('openSettings').click()); await sleep(500);
  ok(await p.evaluate(() => document.querySelector('#segFgSz [aria-checked="true"]').dataset.sz) === 'medium', 'Settings shows the menu choice (Medium)');
  if (shots) await p.screenshot({ path: shots + '/settings.png' });
  await p.click('#segFgSz [data-sz="large"]'); await sleep(900);
  ok(await p.evaluate(() => document.querySelector('#segFgSz [data-sz="large"]').getAttribute('aria-checked')) === 'true', 'Settings ticks Large');
  await p.keyboard.press('Escape'); await sleep(400);
  s = await info(); ok(s.k >= 0.95 && s.sz === 'large', 'Settings Large draws Large: ' + JSON.stringify(s));
  ok(await ticked('fgSzMenu') === 'large' && await p.evaluate(() => document.getElementById('fgSzBtn').dataset.sz) === 'large' && await p.evaluate(() => document.getElementById('fgSzGlyph').textContent) === '', 'size button follows Settings (large note, no letter)');
  // every built-in tune at Small: which are drawn bigger
  await p.evaluate(() => APP.fgSize('auto')); await go('fingering');
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent)), rows = [];
  for (const n of names) {
    await tune(p, n);
    const a = await info(); await p.evaluate(() => APP.fgSize('small')); await sleep(300); const sm = await info();
    const ms = await p.evaluate(() => { const t = performance.now(); APP.fgSize('auto'); return Math.round(performance.now() - t); }); await sleep(300);
    const fill = await p.evaluate(() => { const pg = [...document.querySelectorAll('#fgPages svg.fg-page')].pop(), gs = [...pg.querySelectorAll(':scope > g[transform*="scale"]')]; if (!gs.length) return 0; const r = gs.pop().getBBox(), m = gs.length + 1; const y = gs.concat([]).length; const last = pg.querySelectorAll(':scope > g[transform*="scale"]'); const L = last[last.length - 1], ty = +L.getAttribute('transform').match(/translate\([\d.]+ ([\d.]+)\)/)[1]; return Math.round(ty / 1123 * 100); });
    if (a.pages !== sm.pages) ok(false, n + ': Auto ' + a.pages + ' pages, Small ' + sm.pages);
    for (const z of ['medium', 'large']) {
      const plain = await p.evaluate(z => { const S = { medium: 0.78, large: 0.95 }; return S[z]; }, z);
      await p.evaluate(z => APP.fgSize(z), z); await sleep(200); const t = await info();
      if (t.pages === 1 && t.k !== plain) ok(false, n + ' ' + z + ': one page but not exactly ' + z + ' (' + t.k + ')');
      if (t.k < plain) ok(false, n + ' ' + z + ': smaller than ' + z);
    }
    await p.evaluate(() => APP.fgSize('auto')); await sleep(200);
    if (a.k < 0.62) ok(false, n + ': Auto smaller than Small');
    rows.push(n.slice(0, 28) + ' | ' + sm.pages + 'p | x' + (a.k / 0.62).toFixed(2) + ' | last system at ' + fill + '% | ' + ms + ' ms');
  }
  out.push(rows.join('\n'));
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none')); await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
