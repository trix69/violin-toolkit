// Pages turn one bar early (Trix): once the playhead is in a line's last bar the next line comes up, so it is fully on
// screen before its first note. Logs every window.scrollTo, the moment the playhead enters each line, the lead time
// (entry - the scroll that brought the line up) and whether the line was fully in view at entry.
// node tools/test/early-turn.js dist/standalone.html [fingering|playalong] [reduce]
const pw = require('playwright'), path = require('path'), fs = require('fs'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const MD = path.join(__dirname, '../../src/midi/');
const view = process.argv[3] || 'fingering', reduce = process.argv[4] === 'reduce';
const TUNES = process.env.ONLY ? [[new RegExp(process.env.ONLY), +(process.env.N || 3)]] : [[/^Winter \(L'inverno\), 1/, 3], [/^Serenade \(K525\)/, 3], [/^Sonata in G minor, 4/, 3]];   // [tune, early turns to watch]
(async () => {
  const b = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: +(process.env.VW || 402), height: +(process.env.VH || 874) }, reducedMotion: reduce ? 'reduce' : 'no-preference' }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await c.route(/https:\/\/trix69\.github\.io\/violin-toolkit(-test)?\/src\/midi\/[^?]+/, rt => { const f = decodeURIComponent(rt.request().url().split('/').pop().split('?')[0]); rt.fulfill({ status: 200, body: fs.readFileSync(MD + f) }); });
  await c.route(/version|workers\.dev/, rt => rt.abort());
  await p.addInitScript(lp => { if (lp) localStorage.setItem('violin-midi-loop', 'on'); localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31');
    window.__sc = []; const o = window.scrollTo.bind(window); window.scrollTo = function (a, y) { window.__sc.push({ t: performance.now(), top: a && a.top !== undefined ? Math.round(a.top) : y, beh: (a && a.behavior) || 'num' }); return o.apply(null, arguments); }; }, !!process.env.LOOP);
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.click('.launch-btn[data-view="' + view + '"]'); await sleep(2500);
  if (view === 'playalong') { await p.click('#paSeg [data-v="pages"]'); await sleep(1000); }
  let fail = 0;
  for (const [re, lines] of TUNES) {
    const name = await p.evaluate(src => { const re = new RegExp(src.slice(1, src.lastIndexOf('/'))); const s = document.getElementById('fgSong'); const i = [...s.options].findIndex(o => re.test(o.textContent)); if (i < 0) return null; s.selectedIndex = i; s.dispatchEvent(new Event('change')); return s.options[i].textContent; }, String(re));
    if (!name) { console.log('no tune for', String(re)); continue; }
    for (let i = 0; i < 60; i++) { await sleep(300); if (await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page .mp-n').length > 0)) break; }
    await sleep(800);
    const pages = await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page').length);
    await p.evaluate(() => { window.scrollTo(0, 0); window.__sc = []; window.__en = []; let last = null;
      (function f() { const L = [...document.querySelectorAll('#fgPages line.fg-head')].find(l => l.style.display === '');
        if (L) { const r = L.getBoundingClientRect(), key = [...document.querySelectorAll('#fgPages svg.fg-page')].indexOf(L.ownerSVGElement) * 1e4 + Math.round(+L.getAttribute('y1')); if (last !== null && Math.abs(key - last) > 5) window.__en.push({ t: performance.now(), top: Math.round(r.top), bot: Math.round(r.bottom), vh: innerHeight, pg: Math.floor(key / 1e4) !== Math.floor(last / 1e4), k: key, from: last }); last = key; }
        window.__raf = requestAnimationFrame(f); })(); });
    await p.evaluate(() => document.getElementById('mpPlay').click());
    for (let i = 0; i < 720; i++) { await sleep(250); if ((await p.evaluate(() => window.__sc.length)) >= lines + 1 || await p.evaluate(() => !document.getElementById('mpPlay').classList.contains('on') && window.__en.length > 3 && false)) break; }
    await sleep(200);
    await p.evaluate(() => document.getElementById('mpPlay').click());   // pause
    const n0 = await p.evaluate(() => window.__sc.length); await sleep(2500);
    const pausedScrolls = (await p.evaluate(() => window.__sc.length)) - n0;
    const { sc, en } = await p.evaluate(() => ({ sc: window.__sc, en: window.__en }));
    const G = 250;   // a scroll belongs to the first line entry at least G ms after it (a line of one bar turns as it starts)
    const rows = en.map((e, k) => { const prev = k ? en[k - 1].t - G : -1e9, s = sc.filter(x => x.t > prev && x.t <= e.t - G); const last = s[s.length - 1];
      return { pg: e.pg, lead: last ? ((e.t - last.t) / 1000).toFixed(2) : '-', scrolls: s.length, beh: s.map(x => x.beh).join(','), inView: e.top >= 0 && e.bot <= e.vh, e: e.from + '->' + e.k + ' ' + e.top + '/' + e.bot + '/' + e.vh + ' sc ' + s.map(x => x.top).join(',') }; });
    const bad = rows.filter(r => !r.inView || r.scrolls > 1).length + (pausedScrolls ? 1 : 0) + (reduce && sc.some(x => x.beh === 'smooth') ? 1 : 0);
    fail += bad;
    if (process.env.VERBOSE) console.log(rows.map(r => r.e + ' lead ' + r.lead).join('\n')); console.log((bad ? 'FAIL ' : 'ok   ') + name + ' | ' + pages + ' pages | per line: ' + rows.map(r => (r.pg ? 'NEW PAGE ' : '') + 'lead ' + r.lead + 's x' + r.scrolls + (r.beh ? ' ' + r.beh : '') + (r.inView ? '' : ' NOT IN VIEW ' + r.e)).join(' ; ') + ' | scrolls while paused ' + pausedScrolls);
    // rewind and play again: one early turn per line still, nothing repeated
    await p.evaluate(() => { window.__sc = []; window.__en = []; document.querySelector('[data-for="mpStart"]') ? document.querySelector('[data-for="mpStart"]').click() : document.getElementById('mpStart').click(); });
    await sleep(800); const afterRewind = await p.evaluate(() => window.__sc.map(x => x.beh + '@' + x.top).join(','));
    await p.evaluate(() => document.getElementById('mpPlay').click());
    for (let i = 0; i < 400; i++) { await sleep(250); if ((await p.evaluate(() => window.__en.length)) >= 2) break; }
    await p.evaluate(() => document.getElementById('mpPlay').click());
    const r2 = await p.evaluate(() => { const sc = window.__sc, en = window.__en; return en.map((e, k) => sc.filter(x => x.t > (k ? en[k - 1].t - 250 : -1e9) && x.t <= e.t - 250).length); });
    console.log('     rewind: scrolls on rewind [' + afterRewind + '] | replay scrolls per line ' + r2.join(','));
    await p.evaluate(() => cancelAnimationFrame(window.__raf));
  }
  // the last line: a tap on its first note while playing (the jump), then play to the end: no scroll after the last line
  {
    const k = await p.evaluate(() => { const ns = [...document.querySelectorAll('#fgPages .mp-n[data-k]:not(.mp-grace)')]; const svgs = [...document.querySelectorAll('#fgPages svg.fg-page')], last = svgs[svgs.length - 1];
      const mine = ns.filter(n => n.ownerSVGElement === last); const ymax = Math.max(...mine.map(n => n.getBoundingClientRect().top)); const row = mine.filter(n => n.getBoundingClientRect().top > ymax - 40);
      row.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left); row[0].scrollIntoView({ block: 'center' }); return +row[0].getAttribute('data-k'); });
    await sleep(400);
    const r = await p.evaluate(k => { const h = document.querySelector('#fgPages .mp-n[data-k="' + k + '"] .head').getBoundingClientRect(); return { x: (h.left + h.right) / 2, y: (h.top + h.bottom) / 2 }; }, k);
    await p.evaluate(() => { window.__sc = []; }); const y0 = await p.evaluate(() => scrollY);
    await p.mouse.click(r.x, r.y); await sleep(150);   // paused: the tap shows the note at once, where it is
    const tap = await p.evaluate(() => window.__sc.map(x => x.beh).join(',') || 'none'), y1 = await p.evaluate(() => scrollY);
    await p.keyboard.press('Escape'); await sleep(150);
    await p.evaluate(() => { window.__sc = []; document.getElementById('mpPlay').click(); });
    for (let i = 0; i < 240; i++) { await sleep(250); if (await p.evaluate(() => !document.getElementById('mpPlay').classList.contains('on'))) break; }
    await sleep(500);
    const after = await p.evaluate(() => window.__sc.map(x => x.beh + '@' + x.top).join(',') || '');
    const okLast = (after === '' || after.split(',').length === 1) && Math.abs(y1 - y0) < 2;   // starting on the last line moves it up once (Trix, 2026-12-05: every new line goes to a fifth of the way down), nothing after if (!okLast) fail++;
    console.log((okLast ? 'ok   ' : 'FAIL ') + 'last line: tap while playing scrolled [' + tap + '] (' + Math.round(y1 - y0) + ' px), scrolls from there to the end [' + after + ']');
  }
  console.log('errors ' + (errs.join('; ') || 'none'));
  await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
