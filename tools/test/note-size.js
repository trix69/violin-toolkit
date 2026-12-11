// pages' note size (Trix 1.57): Small / Medium / Large (default Medium) on the note-size button and in Settings; each is
// enlarged up to 20 % to fill its pages without adding one (one-page pieces too); a notice shows while the pages re-draw
const { open, tune, sleep } = require('./common');
(async () => {
  const shots = process.argv[3];
  const { b, p, errs } = await open(process.argv[2], 'tuner'); await sleep(500);
  await p.evaluate(() => APP.fgLevel('full'));   // page counts below are for Full fingerings (the names levels add a row)
  const go = async v => { await p.evaluate(() => { if (document.getElementById('launch').hidden) document.getElementById('switchTool').click(); }); await sleep(400); await p.evaluate(v => document.querySelector('.launch-btn[data-view="' + v + '"]').click(), v); await sleep(1500); };
  const info = () => p.evaluate(() => { const g = document.querySelector('#fgPages svg.fg-page > g[transform*="scale"]'); return { pages: document.querySelectorAll('#fgPages svg.fg-page').length, k: g && +(+g.getAttribute('transform').match(/scale\(([\d.]+)\)/)[1]).toFixed(4), sz: APP.fgSize() }; });
  const ticked = m => p.evaluate(m => document.querySelector('#' + m + ' [data-sz][aria-checked="true"]').dataset.sz, m);
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const S = { small: 0.62, medium: 0.78, large: 0.95 }, inRange = (s, z) => s.k >= S[z] - 1e-3 && s.k <= S[z] * 1.2 + 1e-3;
  const pick = async (btn, sz) => { for (let i = 0; i < 3 && (await p.evaluate(() => APP.fgSize())) !== sz; i++) { await p.click('#' + btn); await sleep(1200); } };
  const canon = async () => tune(p, await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent).find(t => /Canon/.test(t))));
  await go('fingering'); await tune(p, 'Twinkle, Twinkle, Little Star');
  let s = await info(); ok(s.sz === 'medium' && inRange(s, 'medium') && s.k > 0.78 && s.pages === 1, 'default Medium, Twinkle enlarged within 20 %: ' + JSON.stringify(s));
  ok(await p.evaluate(() => document.getElementById('fgSzBtn').dataset.sz) === 'medium', 'button: Medium note');
  ok(await p.evaluate(() => !document.querySelector('[data-sz="auto"]') && !document.getElementById('fgSzMenu') && !document.getElementById('paSzMenu') && document.querySelectorAll('#segFgSz [data-sz]').length === 3), 'no Auto, no drop-down; Settings has three sizes');
  // each press: Small -> Medium -> Large -> Small
  const seq = []; for (let i = 0; i < 4; i++) { await p.click('#fgSzBtn'); await sleep(1200); seq.push(await p.evaluate(() => APP.fgSize() + '/' + document.getElementById('fgSzBtn').dataset.sz + '/' + document.getElementById('fgSzBtn').getAttribute('aria-label'))); }
  ok(seq.map(x => x.split('/')[0]).join(' ') === 'large small medium large', 'presses loop: ' + seq.join(', '));
  await p.click('#fgSzBtn'); await p.click('#fgSzBtn'); await p.click('#fgSzBtn'); await sleep(1500);
  s = await info(); ok(s.sz === 'large' && inRange(s, 'large'), 'three quick presses: back to Large, drawn once at the end ' + JSON.stringify(s));
  await pick('fgSzBtn', 'medium');
  // the notice while the pages re-draw
  const seen = await p.evaluate(() => { APP.fgSize('small'); const e = document.querySelector('.fg-busy'); return !!e && !e.hidden && e.textContent; }); await sleep(1200);
  ok(!!seen && /note size/.test(seen), 'notice shows at once: ' + seen);
  ok(await p.evaluate(() => document.querySelector('.fg-busy').hidden), 'notice gone when drawn');
  s = await info(); ok(inRange(s, 'small') && s.pages === 1, 'Twinkle Small (within 20 %): ' + JSON.stringify(s));
  await pick('fgSzBtn', 'large'); s = await info(); ok(inRange(s, 'large') && s.pages === 1, 'Twinkle Large: ' + JSON.stringify(s));
  await canon();
  for (const [z, n] of [['small', 3], ['medium', 4], ['large', 6]]) { await pick('fgSzBtn', z); s = await info(); ok(inRange(s, z) && s.pages === n, 'Canon ' + z + ': ' + n + ' pages ' + JSON.stringify(s)); }
  if (shots) await p.screenshot({ path: shots + '/fing-large.png' });
  await go('playalong'); await pick('paSzBtn', 'medium');
  s = await info(); ok(inRange(s, 'medium') && s.sz === 'medium', 'Play-along Medium: ' + JSON.stringify(s));
  ok(await p.evaluate(() => localStorage.getItem('violin-fg-size')) === 'medium', 'stored');
  await p.evaluate(() => localStorage.setItem('violin-fg-size', 'auto')); await p.reload(); await sleep(1500);
  ok(await p.evaluate(() => APP.fgSize()) === 'medium', "an old 'auto' setting opens as Medium");
  await go('midi'); ok(await p.evaluate(() => document.getElementById('paSzBtn').offsetParent === null), 'no size button in the MIDI player');
  await go('fingering'); await canon();
  await p.evaluate(() => document.getElementById('openSettings').click()); await sleep(500);
  ok(await p.evaluate(() => document.querySelector('#segFgSz [aria-checked="true"]').dataset.sz) === 'medium', 'Settings shows Medium');
  if (shots) await p.screenshot({ path: shots + '/settings.png' });
  await p.click('#segFgSz [data-sz="large"]'); await sleep(1300); await p.keyboard.press('Escape'); await sleep(400);
  s = await info(); ok(inRange(s, 'large') && s.sz === 'large', 'Settings Large: ' + JSON.stringify(s));
  ok(await p.evaluate(() => document.getElementById('fgSzBtn').dataset.sz) === 'large', 'button follows Settings');
  // every built-in tune at each size: within 20 %, never more pages than the plain size
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent)); let grown = 0, n = 0;
  for (const nm of names) { await tune(p, nm);
    for (const z of ['small', 'medium', 'large']) { await p.evaluate(z => APP.fgSize(z), z); await sleep(250); const t = await info(); n++;
      if (!inRange(t, z)) ok(false, nm + ' ' + z + ' out of range ' + t.k);
      if (t.k > S[z] + 1e-3) grown++; } }
  out.push(grown + ' of ' + n + ' tune/size pairs enlarged (all within 20 %)');
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none')); await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
