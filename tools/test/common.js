// shared page setup for the local tests: node tools/test/<x>.js dist/standalone.html  (NODE_PATH=~/tools/playwright/node_modules)
const pw = require('playwright'), fs = require('fs'), path = require('path');
const MD = path.join(__dirname, '../../src/midi/');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function open(file, hash, opt = {}) {
  const b = await pw[opt.engine || 'chromium'].launch(); const c = await b.newContext({ viewport: { width: 402, height: 874 } }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errs.push('console: ' + m.text()); });
  await c.route(/https:\/\/trix69\.github\.io\/violin-toolkit(-test)?\/src\/midi\/[^?]+/, rt => { const f = decodeURIComponent(rt.request().url().split('/').pop().split('?')[0]); rt.fulfill({ status: 200, body: fs.readFileSync(MD + f) }); });
  await c.route(/https:\/\/trix69\.github\.io\/violin-toolkit(-test)?\/src\/pv3d\/violin\.vtv/, rt => rt.fulfill({ status: 200, body: fs.readFileSync(path.join(__dirname, '../../src/pv3d/violin.vtv')) }));   // the player's view's 3D violin, local
  await c.route(/version|workers\.dev/, rt => rt.abort());
  await p.addInitScript(l => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); if (l) localStorage.setItem('violin-lang', l); }, opt.lang || '');
  if (opt.init) await p.addInitScript(() => { if (sessionStorage.getItem('vt-init')) return; sessionStorage.setItem('vt-init', '1'); const d = new Date(); d.setDate(d.getDate() - 40); const k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); localStorage.setItem('violin-usage', JSON.stringify({ [k]: 300 })); });   // an earlier practice day (String Tracker first use)
  await p.goto('file://' + path.resolve(file) + '#' + (hash || 'tuner')); await sleep(1500);
  return { b, p, errs };
}
async function tune(p, name) {   // choose a tune on the Fingerings page and wait for its pages
  await p.evaluate(nm => { const s = document.getElementById('fgSong'); s.selectedIndex = [...s.options].findIndex(o => o.textContent === nm); s.dispatchEvent(new Event('change')); }, name);
  for (let i = 0; i < 60; i++) { await sleep(300); if (await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page .mp-n').length > 0)) break; }
  await sleep(600);
}
async function card(p, k) {   // tap note k's head on the Fingerings page; the card's text, or null
  const r = await p.evaluate(k => { const e = document.querySelector('#fgPages .mp-n[data-k="' + k + '"]:not(.mp-grace) .head'); if (!e) return null; e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(); return { x: (q.left + q.right) / 2, y: (q.top + q.bottom) / 2 }; }, k);
  if (!r) return null;
  await p.mouse.click(r.x, r.y); await sleep(250);
  const t = await p.evaluate(() => { const c = document.getElementById('paCard'); if (!c || c.hidden || getComputedStyle(c).display === 'none') return null; return [paCardN.textContent, paCardT.textContent, paCardB.innerText.replace(/\s+/g, ' ')].join(' | '); });
  await p.keyboard.press('Escape'); await sleep(120);
  return t;
}
module.exports = { open, tune, card, sleep };
