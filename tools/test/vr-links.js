// Violin Toolkit VR links use one Meta short link per source (Trix, 2026-12-31): website, iPhone app, Google Play app, TV
// (the APK's link; the APK itself needs its appassets host, not testable from a file).  node tools/test/vr-links.js dist/standalone.html
const pw = require('playwright'), path = require('path');
const file = process.argv[2] || 'dist/standalone.html';
const CASES = { web: ['', '2dtgiEHSKvxOCe9'], ios: ['window.VTiOSApp = true;', '2nttDIKxzaxUz0A'], play: ['window.VTPlay = true;', '29VALVUxRHstWIY'],
  tv: ['window.VTApp = { tv: function () { return true; } };', '1Y7z7oTvnQ0x2mv'] };
let bad = 0;
(async () => {
  const b = await pw.chromium.launch();
  for (const [k, [js, id]] of Object.entries(CASES)) {
    const c = await b.newContext(); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await c.route(/version|workers\.dev/, r => r.abort());
    await p.addInitScript(js + "localStorage.setItem('violin-pp', '9999-12-31');");
    await p.goto('file://' + path.resolve(file)); await p.waitForTimeout(1200);
    const h = await p.evaluate(() => ['launchVr', 'vrLink'].map(i => (document.getElementById(i) || {}).href));
    const good = h.every(x => x === 'https://vr.meta.me/s/' + id);
    console.log((good ? 'ok   ' : 'FAIL ') + k + ' ' + JSON.stringify(h) + (errs.length ? ' errors ' + errs : '')); if (!good || errs.length) bad++;
    await c.close();
  }
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
