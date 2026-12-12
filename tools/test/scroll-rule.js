// Fingerings / Play-along Pages scrolling (Trix, 2026-12-05): the bar being played never leaves the screen; at most one
// scroll per line change; the least scroll; the next line may come up early only if the playing bar stays whole.
// Logs every window.scrollTo and samples the playhead's line every frame.
// node tools/test/scroll-rule.js dist/standalone.html   env: VIEW fingering|playalong, ONLY tune regex, SIZE small|medium|large,
//   VW VH, SECS (play time), ENGINE chromium|webkit
// Per run it reports:
//   scrolls            scrollTo calls, and per line change (must be <= 1)
//   playing bar off    frames where the line being played was not fully inside the music area (below the floating bar,
//                      above the window's bottom), outside the 0.7 s after a line change that scrolled at the change
//   new line whole     line changes where the new line was fully on screen at its first frame (before its first note)
//   early / at change  scrolls made in a line's last bar vs at the line change; every early one is checked: the line
//                      being played still whole after it (measured 0.7 s later)
const pw = require('playwright'), path = require('path'), fs = require('fs'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const MD = path.join(__dirname, '../../src/midi/'), view = process.env.VIEW || 'playalong', secs = +(process.env.SECS || 60);
(async () => {
  const b = process.env.ENGINE === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: +(process.env.VW || 402), height: +(process.env.VH || 874) }, reducedMotion: process.env.REDUCE ? 'reduce' : 'no-preference' }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await c.route(/https:\/\/trix69\.github\.io\/violin-toolkit(-test)?\/src\/midi\/[^?]+/, rt => { const f = decodeURIComponent(rt.request().url().split('/').pop().split('?')[0]); rt.fulfill({ status: 200, body: fs.readFileSync(MD + f) }); });
  await c.route(/version|workers\.dev/, rt => rt.abort());
  await p.addInitScript(sz => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); if (sz) localStorage.setItem('violin-fg-size', sz);
    window.__sc = []; const o = window.scrollTo.bind(window);
    window.scrollTo = function (a) { window.__sc.push({ t: performance.now(), top: a && a.top !== undefined ? a.top : arguments[1], from: scrollY, beh: a && a.behavior }); return o.apply(null, arguments); }; }, process.env.SIZE || '');
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.click('.launch-btn[data-view="' + view + '"]'); await sleep(2500);
  if (view === 'playalong') { await p.click('#paSeg [data-v="pages"]'); await sleep(1000); }
  const re = process.env.ONLY || '^Serenade \\(K525\\)';
  const name = await p.evaluate(src => { const r = new RegExp(src), s = document.getElementById('fgSong'); const i = [...s.options].findIndex(o => r.test(o.textContent)); s.selectedIndex = i; s.dispatchEvent(new Event('change')); return s.options[i].textContent; }, re);
  for (let i = 0; i < 60; i++) { await sleep(300); if (await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page .mp-n').length > 0)) break; }
  await sleep(800);
  const pages = await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page').length);
  await p.evaluate(() => { window.scrollTo(0, 0); window.__sc = []; window.__f = []; window.__fgLog = [];
    const edge = () => { const fb = document.querySelector('#view-fingering .fg-fitbar'); return fb && fb.getClientRects().length ? (parseFloat(getComputedStyle(fb).top) || 0) + fb.getBoundingClientRect().height + 6 : 8; };   // as midi.js fgEdges: Play-along has no floating bar
    (function f() { const L = [...document.querySelectorAll('#fgPages line.fg-head')].find(l => l.style.display === '');
      if (L) { const r = L.getBoundingClientRect(), pg = [...document.querySelectorAll('#fgPages svg.fg-page')].indexOf(L.ownerSVGElement);
        // the names row under the line being played (Trix 2026-12-12: auto-scroll keeps it on screen): names in the same page
        // starting below the playhead, within a staff height of it
        const h = r.bottom - r.top; let nb = -1e9;
        L.ownerSVGElement.querySelectorAll('text.mp-nm').forEach(t => { const q = t.getBoundingClientRect(); if (q.top > r.bottom && q.top < r.bottom + h * 1.3) nb = Math.max(nb, q.bottom); });
        window.__f.push({ t: performance.now(), si: window.__fgSi, k: pg * 1e4 + Math.round(+L.getAttribute('y1')), top: r.top, bot: r.bottom, nb, e0: edge(), e1: innerHeight - 8, y: scrollY }); }
      window.__raf = requestAnimationFrame(f); })(); });
  await p.evaluate(() => document.getElementById('mpPlay').click());
  await sleep(secs * 1000);
  await p.evaluate(() => { document.getElementById('mpPlay').click(); cancelAnimationFrame(window.__raf); });
  const { sc, fr, lg } = await p.evaluate(() => ({ sc: window.__sc, fr: window.__f, lg: window.__fgLog }));
  // line changes
  const ch = []; fr.forEach((x, i) => { if (i && fr[i - 1].k !== x.k) ch.push({ i, t: x.t, k: x.k, from: fr[i - 1].k }); });
  // each scroll belongs to the first line change at or after it (an early one comes before its change; one at a change within 300 ms)
  // each scroll is logged by the app with the line it is for (window.__fgLog: si, kind early | change | place); a line change
  // to line si owns the scrolls for si since the change before it
  ch.forEach(c => { c.si = fr[c.i].si; });
  const per = ch.map(() => []), early = [], atCh = [];
  lg.forEach((g, n) => { const s = Object.assign({}, sc[n] || {}, g); const j = ch.findIndex((c, q) => c.si === g.si && c.t >= g.t - 300 && (q === 0 || ch[q - 1].t < g.t + 300 || true));
    if (j < 0) return; per[j].push(s); (g.kind === 'early' ? early : atCh).push({ s, j }); });
  if (lg.length !== sc.length) console.log('note: ' + sc.length + ' scrollTo calls, ' + lg.length + ' logged by the line logic');
  const multi = per.filter(x => x.length > 1).length;
  const inside = x => x.top >= x.e0 - 1 && x.bot <= x.e1 + 1;
  // frames where the playing line is not whole, except while a scroll made at that line change runs (0.7 s)
  const grace = atCh.map(a => [ch[a.j].t, ch[a.j].t + 700]);
  const off = fr.filter((x, i) => i > 0 && !inside(x) && !grace.some(g => x.t >= g[0] && x.t <= g[1]));
  const whole = ch.filter(c => inside(fr[c.i])).length;
  const namesOff = fr.filter((x, i) => i > 0 && x.nb > x.e1 + 1 && !grace.some(g => x.t >= g[0] && x.t <= g[1]));
  const namesN = fr.filter(x => x.nb > -1e9).length;
  const earlyOk = early.filter(e => { const s = e.s, after = fr.find(x => x.t >= s.t + 700); return after && inside(after); }).length;
  // Trix (later the same day): scrolling only when a new line starts; an early one fails. A scroll belongs to its line
  // change when it comes within 300 ms after the change.
  const before = lg.filter(g => { const c = ch.find(c => c.si === g.si && c.t >= g.t - 300); return c && c.t - g.t > 50; }).length;
  const bad = multi + off.length + namesOff.length + (errs.length ? 1 : 0) + (early.length - earlyOk) + before;
  console.log('scrolls made before their line started: ' + before);
  if (process.env.VERBOSE) lg.forEach(g => { const c = ch.find(c => c.si === g.si && c.t >= g.t - 300); if (c && c.t - g.t > 50) console.log('  before its line: ' + g.kind + ' for line ' + g.si + ' at ' + (g.t / 1000).toFixed(2) + 's, that line started at ' + (c.t / 1000).toFixed(2) + 's; playhead line then ' + (fr.filter(x => x.t <= g.t).slice(-1)[0] || {}).si); });
  const smooth = sc.filter(s => s.beh === 'smooth').length; if (process.env.REDUCE && smooth) console.log('FAIL reduced motion: ' + smooth + ' smooth scrolls');
  console.log((bad ? 'FAIL ' : 'ok   ') + name + ' | ' + view + ' ' + (process.env.SIZE || 'medium') + ' ' + (process.env.VW || 402) + 'x' + (process.env.VH || 874) + ' | ' + pages + ' pages | '
    + ch.length + ' line changes, ' + sc.length + ' scrolls (' + early.length + ' early, ' + atCh.length + ' at a change), more than one per change: ' + multi
    + ' | early scrolls with the playing line whole after: ' + earlyOk + '/' + early.length
    + ' | frames with the playing line not whole: ' + off.length + '/' + fr.length
    + ' | frames with its names row cut off: ' + namesOff.length + '/' + namesN
    + ' | new line whole at its first frame: ' + whole + '/' + ch.length + ' | behaviour ' + [...new Set(sc.map(s => s.beh))].join('/') + ' | errors ' + (errs.join('; ') || 'none'));
  if (process.env.VERBOSE && off.length) { const g = {}; off.forEach(x => { const k = x.k; g[k] = g[k] || { n: 0, t0: x.t, top: 1e9, bot: -1e9, e0: x.e0, e1: x.e1, y: x.y }; g[k].n++; g[k].top = Math.min(g[k].top, x.top); g[k].bot = Math.max(g[k].bot, x.bot); });
    Object.keys(g).forEach(k => console.log('  not whole: line ' + k + ' ' + g[k].n + ' frames from ' + (g[k].t0 / 1000).toFixed(2) + 's, top ' + Math.round(g[k].top) + ' bottom ' + Math.round(g[k].bot) + ' area ' + Math.round(g[k].e0) + '..' + Math.round(g[k].e1) + ' scrollY ' + Math.round(g[k].y))); }
  if (process.env.VERBOSE) ch.forEach((c, j) => console.log('  ' + c.from + ' -> ' + c.k + ' at ' + (c.t / 1000).toFixed(2) + 's: ' + per[j].map(s => s.kind + ' ' + Math.round(s.top - s.from) + 'px ' + s.beh).join(', ') + (inside(fr[c.i]) ? '' : ' | new line NOT whole at its first frame (' + Math.round(fr[c.i].top) + '..' + Math.round(fr[c.i].bot) + ' of ' + Math.round(fr[c.i].e0) + '..' + Math.round(fr[c.i].e1) + ')')));
  await b.close(); process.exit(bad ? 1 : 0);
})();
