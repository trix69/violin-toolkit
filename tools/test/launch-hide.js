// Nothing of the tools shows behind the start screen (Trix 2026-12-30): from the first frame of a load, and when it is reopened; a tool chosen shows again.
// NODE_PATH=~/tools/playwright/node_modules node tools/test/launch-hide.js dist/standalone.html
const { open } = require('./common');
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  // first load: start screen, shell hidden from the first frame
  const b0 = await chromium.launch(); const p0 = await b0.newPage({ viewport: { width: 402, height: 874 } });
  const seen = []; await p0.exposeFunction('rep', v => seen.push(v));
  await p0.addInitScript(() => { const t0 = Date.now(); const f = () => { const l = document.getElementById('launch'), sh = document.getElementById('shell'); if (sh) window.rep([Date.now() - t0, l ? !l.hidden : null, getComputedStyle(sh).visibility, document.getElementById('pp') && !document.getElementById('pp').hidden].join(' ')); if (Date.now() - t0 < 1500) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await p0.goto('file://' + path.resolve(process.argv[2])); await p0.waitForTimeout(1800);
  const vis = seen.filter(x => / visible /.test(x)); console.log('first load frames', seen.length, 'with the tool showing:', vis.length ? vis.slice(0, 3) : 'none', 'last', seen[seen.length-1]); await b0.close();

  const { b, p } = await open(process.argv[2], 'fingerboard', { lang: 'zh' }); await p.setViewportSize({ width: 402, height: 874 });
  console.log('tool open: shell', await p.evaluate(() => getComputedStyle(document.getElementById('shell')).visibility));
  await p.evaluate(() => APP.openLaunch()); await p.waitForTimeout(500);
  console.log('switch tool: shell', await p.evaluate(() => getComputedStyle(document.getElementById('shell')).visibility));

  await p.click('#launchSettings'); await p.waitForTimeout(400);
  console.log('settings over start screen visible', await p.evaluate(() => { const s = document.getElementById('sheet'); return !s.hidden && getComputedStyle(s).visibility; }));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  console.log('closed: shell', await p.evaluate(() => getComputedStyle(document.getElementById('shell')).visibility), 'launch hidden', await p.evaluate(() => document.getElementById('launch').hidden));
  await b.close();
})();
