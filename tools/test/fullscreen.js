// Full screen button in the header (Trix 2026-12-29): NODE_PATH=~/tools/playwright/node_modules node tools/test/fullscreen.js dist/standalone.html
// In full screen the page's column fills the width (Trix). Shown from 390 px wide on every page (en/zh) clear of the title, hidden below; toggles the browser's full screen and its label.
const { chromium } = require('playwright'); const innerW381 = w => w <= 389; const { open } = require('./common'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const url = 'file://' + path.resolve(process.argv[2]);
  const views = ['tuner', 'fingerboard', 'metronome', 'midi', 'fingering', 'transpose', 'strings', 'symbols', 'playalong'];
  for (const lang of ['en', 'zh']) for (const w of [320, 360, 389, 390, 412, 768, 1200]) {
    const p = await b.newPage({ viewport: { width: w, height: 800 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(url + '#' + views[0] + ',' + lang); await p.waitForTimeout(1200);
    const bad = [];
    for (const v of views) {
      await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(500);
      const r = await p.evaluate(() => {
        const fb = document.getElementById('fullScreen'), tabs = [...document.querySelectorAll('.appbar .tab')].filter(t => t.offsetParent);
        const h = [...document.querySelectorAll('.appbar h1')].find(h => h.offsetParent); const hr = h ? h.getBoundingClientRect() : null;
        const tl = Math.min(...tabs.map(t => t.getBoundingClientRect().left)), tr = Math.max(...tabs.map(t => t.getBoundingClientRect().right));
        const range = document.createRange(); if (h) range.selectNodeContents(h); const tx = h ? range.getBoundingClientRect().right : 0;
        return { vis: !!fb.offsetParent, n: tabs.length, gap: Math.round(tl - tx), over: tr > innerWidth, h1h: hr ? Math.round(hr.height) : 0, sw: document.documentElement.scrollWidth > innerWidth };
      });
      if (w <= 389) { if (r.vis) bad.push('SHOWN ' + v); continue; } if (!r.vis || r.gap < 4 || r.over || r.sw) bad.push(v + JSON.stringify(r));
      else if (w === 320) bad.push('ok ' + v + ' gap ' + r.gap + ' h1 ' + r.h1h + ' n ' + r.n);
    }
    console.log(lang, w, bad.join(' | ') || 'all fit', errs.join('|'));
    await p.close();
  }
  // toggle
  const { b: b2, p } = await open(process.argv[2], 'tuner');
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(400);
  await p.click('#fullScreen'); await p.waitForTimeout(500);
  console.log('on', await p.evaluate(() => [!!document.fullscreenElement, document.getElementById('fullScreen').getAttribute('aria-pressed'), document.getElementById('fullScreen').getAttribute('aria-label')]));
  console.log('wide', await p.evaluate(() => { const sh = document.querySelector('.shell').getBoundingClientRect().width, g = document.getElementById('openSettings').getBoundingClientRect().right; document.getElementById('switchTool').click(); return new Promise(r => setTimeout(() => { const l = document.querySelector('.tab.launch-set').getBoundingClientRect().right; r((sh > 1300 ? 'column fills ' : 'COLUMN NARROW ') + Math.round(sh) + (Math.abs(l - g) < 2 ? ', start-screen gear over the bar gear' : ', GEAR OFF ' + Math.round(l) + ' vs ' + Math.round(g))); }, 500)); }));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.click('#fullScreen'); await p.waitForTimeout(500);
  console.log('off', await p.evaluate(() => [!!document.fullscreenElement, document.getElementById('fullScreen').getAttribute('aria-pressed'), document.getElementById('fullScreen').getAttribute('aria-label')]));

  await b.close(); await b2.close();
})();
