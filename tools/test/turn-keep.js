// The line being played stays on screen until its last note, also across a page break on a phone (Trix, 2026-12-05).
// Every animation frame while playing: is the playhead's line fully in view? Reported per line; a line passes when it is
// fully in view from 0.6 s after it starts (time for its own turn) to its end.
// node tools/test/turn-keep.js dist/standalone.html [seconds]   env VW, VH, ONLY (tune regex), VIEW (fingering|playalong)
const pw = require('playwright'), path = require('path'), fs = require('fs'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const MD = path.join(__dirname, '../../src/midi/'), secs = +(process.argv[3] || 70), view = process.env.VIEW || 'fingering';
(async () => {
  const b = process.env.ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: +(process.env.VW || 402), height: +(process.env.VH || 874) } }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await c.route(/https:\/\/trix69\.github\.io\/violin-toolkit(-test)?\/src\/midi\/[^?]+/, rt => { const f = decodeURIComponent(rt.request().url().split('/').pop().split('?')[0]); rt.fulfill({ status: 200, body: fs.readFileSync(MD + f) }); });
  await c.route(/version|workers\.dev/, rt => rt.abort());
  await p.addInitScript(sz => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); if (sz) localStorage.setItem('violin-fg-size', sz); }, process.env.SIZE || '');
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.click('.launch-btn[data-view="' + view + '"]'); await sleep(2500);
  if (view === 'playalong') { await p.click('#paSeg [data-v="pages"]'); await sleep(1000); }
  const re = process.env.ONLY || "^Winter \\(L'inverno\\), 1";
  await p.evaluate(src => { const r = new RegExp(src), s = document.getElementById('fgSong'); s.selectedIndex = [...s.options].findIndex(o => r.test(o.textContent)); s.dispatchEvent(new Event('change')); }, re);
  for (let i = 0; i < 60; i++) { await sleep(300); if (await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page .mp-n').length > 0)) break; }
  await sleep(800);
  await p.evaluate(() => { window.scrollTo(0, 0); window.__f = [];
    (function f() { const L = [...document.querySelectorAll('#fgPages line.fg-head')].find(l => l.style.display === '');
      if (L) { const r = L.getBoundingClientRect(), pg = [...document.querySelectorAll('#fgPages svg.fg-page')].indexOf(L.ownerSVGElement);
        window.__f.push({ t: performance.now(), k: pg * 1e4 + Math.round(+L.getAttribute('y1')), pg, top: r.top, bot: r.bottom, vh: innerHeight }); }
      window.__raf = requestAnimationFrame(f); })(); });
  await p.evaluate(() => document.getElementById('mpPlay').click());
  await sleep(secs * 1000);
  await p.evaluate(() => { document.getElementById('mpPlay').click(); cancelAnimationFrame(window.__raf); });
  const fr = await p.evaluate(() => window.__f);
  const lines = []; fr.forEach(x => { const l = lines[lines.length - 1]; if (!l || l.k !== x.k) lines.push({ k: x.k, pg: x.pg, t0: x.t, fr: [x] }); else l.fr.push(x); });
  lines.pop();   // the line playing when the run stopped is unfinished
  let bad = 0, breaks = 0; const out = [];
  lines.forEach((l, i) => {
    const late = l.fr.filter(x => x.t - l.t0 >= 600), off = late.filter(x => x.top < 0 || x.bot > x.vh), brk = i + 1 < lines.length && lines[i + 1].pg !== l.pg;
    if (brk) breaks++;
    if (off.length) bad++;
    out.push((off.length ? 'OFF ' : 'ok  ') + 'page ' + (l.pg + 1) + ' y ' + (l.k % 1e4) + (brk ? ' (last on its page)' : '') + ': ' + (off.length ? off.length + ' of ' + late.length + ' frames out of view, worst top ' + Math.round(Math.min(...off.map(x => x.top))) + ' bottom ' + Math.round(Math.max(...off.map(x => x.bot))) : 'in view to its end'));
  });
  console.log(out.join('\n'));
  console.log((bad ? 'FAIL ' : 'ok   ') + lines.length + ' lines, ' + breaks + ' page breaks, ' + bad + ' line(s) out of view while played | errors ' + (errs.join('; ') || 'none'));
  await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
