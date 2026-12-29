// The page under the start screen stays still (Trix 2026-12-30, iPhone): NODE_PATH=~/tools/playwright/node_modules node tools/test/launch-scroll.js dist/standalone.html
// Scrolling past the end of the start screen must not scroll the page behind; after closing it the page scrolls.
const { open } = require('./common');
(async () => {
  for (const eng of ['chromium']) {
    const { b, p } = await open(process.argv[2], 'fingerboard', { lang: 'zh', browser: eng }); await p.setViewportSize({ width: 402, height: 700 }); await p.waitForTimeout(500);
    await p.evaluate(() => APP.openLaunch()); await p.waitForTimeout(500);
    await p.mouse.move(200, 650); for (let i = 0; i < 15; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(60); }
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const l = document.getElementById('launch'); return { pageY: scrollY, launch: l.scrollTop, max: l.scrollHeight - l.clientHeight, top: document.elementFromPoint(200, 650).closest('#launch') ? 'launch' : 'other' }; });
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.mouse.wheel(0, 400); await p.waitForTimeout(500);
    const after = await p.evaluate(() => scrollY); const ok = r.pageY === 0 && r.launch === r.max && after > 0; console.log((ok ? 'ok   ' : 'FAIL ') + JSON.stringify(r) + ', closed: page scrolls to ' + after); if (!ok) process.exitCode = 1;
    await b.close();
  }
})();
