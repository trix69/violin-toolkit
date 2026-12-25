// The iPhone app is fully offline (Trix, 2026-12-23, China mainland ICP exemption): the page as iOS/prepare_web.sh makes it
// (iOS/ViolinToolkit/web/index.html), with window.VTiOSApp and a stand-in for the app's message handler (the App Store
// lookup answers 1.99), must make no http/https request at all while every built-in tune opens, the 3D violin shows and
// the update check runs. A content pack kept by an older version is dropped.
// usage: node tools/test/ios-offline.js iOS/ViolinToolkit/web/index.html   (NODE_PATH=~/tools/playwright/node_modules)
const pw = require('playwright'), path = require('path');
const { tune, sleep } = require('./common');
(async () => {
  const file = path.resolve(process.argv[2] || 'iOS/ViolinToolkit/web/index.html');
  const b = await pw.chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: 402, height: 874 } }); const p = await c.newPage();
  const out = [], errs = [], logs = [], asked = [];
  c.on('request', r => { if (!/^(file|data|blob|about):/.test(r.url())) out.push(r.url()); });
  await c.route(/^(https?|wss?):/, rt => rt.abort());   // nothing may leave; anything tried is listed above
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => logs.push(m.text()));
  await p.exposeFunction('vtAsked', m => asked.push(m));
  await p.addInitScript(() => {
    window.VTiOSApp = true; window.VTOffline = true;
    window.webkit = { messageHandlers: { vt: { postMessage: m => { window.vtAsked(JSON.stringify(m)); if (m && m.storeVersion) setTimeout(() => window.VTStoreVersion && window.VTStoreVersion('1.99'), 50); } } } };
    if (!sessionStorage.getItem('vt-init')) {
      sessionStorage.setItem('vt-init', '1');
      localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31');
      localStorage.setItem('violin-content', JSON.stringify({ v: 999999999999, app: '1.0', tunes: [{ title: 'Kept from before', c: 'x', f: 'kept.mxl', h: '0123456789' }] }));
    }
  });
  await p.goto('file://' + file + '#fingering'); await sleep(2500);
  const r = {};
  r.ppSummary = await p.evaluate(() => /fully offline/.test(document.getElementById('ppText').textContent) && document.getElementById('ppText').getAttribute('data-vt') === 'vt.settings.ppiphoneoffline.para.text');
  r.packDropped = await p.evaluate(() => localStorage.getItem('violin-content') === null && localStorage.getItem('violin-content-next') === null);
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  r.keptTuneShown = names.includes('Kept from before');
  const bad = [];
  for (const n of names) { await tune(p, n); if (!(await p.evaluate(() => document.querySelectorAll('#fgPages .mp-n').length))) bad.push(n); }
  r.tunes = names.length; r.empty = bad;
  // the player's view: the 3D violin from inside the page
  await p.evaluate(() => { location.hash = 'midi'; }); await sleep(1500);
  r.autoAsk = await p.evaluate(() => !document.getElementById('upd').hidden);   // the automatic check found 1.99 at Apple
  await p.evaluate(() => { const l = document.getElementById('updLater'); if (l && !document.getElementById('upd').hidden) l.click(); }); await sleep(500);
  if (!(await p.evaluate(() => document.getElementById('mpPvBtn').getAttribute('aria-pressed') === 'true'))) await p.evaluate(() => { document.getElementById('mpVwMore').click(); document.getElementById('mpPvBtn').click(); });   // the player's view, unless already on
  await sleep(5000);
  r.pv3 = await p.evaluate(() => !!document.querySelector('canvas.mp-pv3'));
  r.pv3Log = logs.filter(t => /3D violin/.test(t));
  r.modelTaken = await p.evaluate(() => window.VTPV3 === null);
  // the update check: Apple's answer only
  await p.evaluate(() => { location.hash = 'settings'; }); await sleep(800);
  await p.evaluate(() => document.getElementById('verBtn').click()); await sleep(2500);
  r.verMsg = await p.evaluate(() => document.getElementById('verMsg').textContent);
  r.askedStore = asked.some(m => /storeVersion/.test(m));
  const ok = !out.length && !errs.length && r.packDropped && !r.keptTuneShown && !bad.length && r.tunes >= 70 && r.modelTaken && r.pv3 && r.autoAsk && r.askedStore && r.ppSummary;
  console.log(JSON.stringify(r, null, 1));
  console.log('requests leaving the device:', out.length ? out : 'none');
  console.log('page errors:', errs.length ? errs : 'none');
  console.log(ok ? 'all passed' : 'FAILED');
  await b.close(); process.exit(ok ? 0 : 1);
})();
