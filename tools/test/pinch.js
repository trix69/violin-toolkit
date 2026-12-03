// two fingers zoom the pages (Trix 1.57: the zoom buttons became the note-size button); the note size is untouched
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const b = await pw.chromium.launch(); const c = await b.newContext({ viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.evaluate(() => { if (document.getElementById('launch').hidden) document.getElementById('switchTool').click(); }); await sleep(400);
  await p.evaluate(() => document.querySelector('.launch-btn[data-view="fingering"]').click()); await sleep(1800);
  const cdp = await c.newCDPSession(p);
  const pinch = async (d0, d1) => { const cx = 200, cy = 500, pts = d => [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) });
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + (d1 - d0) * i / 8) }); await sleep(30); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(400); };
  const z = () => p.evaluate(() => +getComputedStyle(document.getElementById('fgPages')).getPropertyValue('--fgz') || 1);
  const k0 = await p.evaluate(() => APP.fgSize());
  await pinch(100, 200); const z1 = await z(); ok(z1 > 1.8 && z1 < 2.2, 'spread 2x: zoom ' + z1);
  await pinch(200, 100); const z2 = await z(); ok(Math.abs(z2 - 1) < 0.1, 'pinch back: zoom ' + z2);
  ok(await p.evaluate(() => APP.fgSize()) === k0, 'note size unchanged by pinching');
  if (process.argv[3]) await p.screenshot({ path: process.argv[3] + '/fing-bar.png' });
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none')); await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
