// App Store rating (Trix 1.57; 1.70 earlier): iOS app only; Apple's prompt asked after 3 days of use, then at 10, 30, 90 in all; days opened, not calendar days; also at a good play-along result (APP.rateMoment); Settings > Help > Rate (iOS only)
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.webkit.launch(); const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  async function run(ios, st, wait) {   // one app opening with the stored state st; returns [asks, state]
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.addInitScript(([ios, st]) => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31');
      if (st) localStorage.setItem('violin-rate', JSON.stringify(st));
      window.__asks = 0; if (ios) { window.VTiOSApp = true; window.webkit = { messageHandlers: { vt: { postMessage: m => { if (m.review) window.__asks++; } } } }; } }, [ios, st]);
    await p.goto('file://' + path.resolve(process.argv[2])); await sleep(wait || 6500);
    const r = [await p.evaluate(() => window.__asks), await p.evaluate(() => { try { return JSON.parse(localStorage.getItem('violin-rate')); } catch (e) { return null; } })];
    await ctx.close(); return r;
  }
  let [a, s] = await run(true, null); ok(a === 0 && s.d === 1 && s.i === 0, 'first day: no ask, d=' + s.d);
  [a, s] = await run(true, { d: 1, last: 'x', i: 0, from: 0 }); ok(a === 0 && s.d === 2, '2nd day: no ask');
  [a, s] = await run(true, { d: 2, last: 'x', i: 0, from: 0 }); ok(a === 1 && s.d === 3 && s.i === 1 && s.from === 3, '3rd day of use: asked ' + JSON.stringify(s));
  [a, s] = await run(true, { d: 3, last: s.last, i: 1, from: 3 }); ok(a === 0 && s.d === 3, 'same day again: not counted, no ask');
  [a, s] = await run(true, { d: 8, last: 'x', i: 1, from: 3 }); ok(a === 0 && s.d === 9, '9th day: no ask');
  [a, s] = await run(true, { d: 9, last: 'x', i: 1, from: 3 }); ok(a === 1 && s.i === 2 && s.from === 10, '10th day: asked');
  [a, s] = await run(true, { d: 29, last: 'x', i: 2, from: 10 }); ok(a === 1 && s.i === 3 && s.from === 30, '30th day: asked');
  [a, s] = await run(true, { d: 89, last: 'x', i: 3, from: 30 }); ok(a === 1 && s.i === 4 && s.from === 90, '90th day: asked');
  [a, s] = await run(true, { d: 999, last: 'x', i: 4, from: 90 }); ok(a === 0, 'after the fourth ask: never again');
  [a, s] = await run(true, { d: 15, last: 'x', i: 1, from: 10 }); ok(a === 0, 'old 1.57 state, 5 days after its ask: no ask');
  [a, s] = await run(false, { d: 9, last: 'x', i: 0, from: 0 }); ok(a === 0, 'website: never');
  // a good moment: due but the opening ask was missed (busy) -> rateMoment asks
  for (const ios of [true, false]) {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.addInitScript((ios) => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31');
      localStorage.setItem('violin-rate', JSON.stringify({ d: 1, last: 'x', i: 0, from: 0 }));
      window.__asks = 0; if (ios) { window.VTiOSApp = true; window.webkit = { messageHandlers: { vt: { postMessage: m => { if (m.review) window.__asks++; } } } }; } }, ios);
    await p.goto('file://' + path.resolve(process.argv[2])); await sleep(500);
    const vis = await p.evaluate(() => { const e = document.getElementById('rateLink'); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; });
    const href = await p.evaluate(() => document.getElementById('rateLink').getAttribute('href'));
    ok(vis === ios, (ios ? 'iPhone app' : 'website') + ': Rate button ' + (vis ? 'shown' : 'hidden'));
    if (ios) ok(/apps\.apple\.com\/app\/id6840964711\?action=write-review$/.test(href), 'Rate button goes to the write-a-review page');
    if (ios) { await sleep(6500); const n0 = await p.evaluate(() => window.__asks); await p.evaluate(() => { APP.rateMoment(); }); await sleep(6000);
      const n1 = await p.evaluate(() => window.__asks); ok(n0 === 0 && n1 === 0, 'not due (2 days): a good moment does not ask');
      await p.evaluate(() => { const s = APP.rateState(); s.d = 3; localStorage.setItem('violin-rate', JSON.stringify(s)); });
    }
    await ctx.close();
  }
  // the Google Play install: the button shows and opens the Play listing; no iOS prompt there
  for (const zh of [false, true]) {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.addInitScript((zh) => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); if (zh) localStorage.setItem('violin-lang', 'zh'); window.VTPlay = true; }, zh);
    await p.goto('file://' + path.resolve(process.argv[2])); await sleep(800);
    const r = await p.evaluate(() => { const e = document.getElementById('rateLink'); return { vis: !e.hidden && getComputedStyle(e).display !== 'none', href: e.getAttribute('href'), txt: e.textContent.trim() }; });
    ok(r.vis, 'Play app' + (zh ? ' (zh)' : '') + ': Rate button shown (' + r.txt + ')');
    ok(r.href === 'https://play.google.com/store/apps/details?id=io.github.trix69.violintoolkit&hl=' + (zh ? 'zh_CN' : 'en'), 'Play app' + (zh ? ' (zh)' : '') + ': goes to ' + r.href);
    await ctx.close();
  }
  // the Google Play app asks Play (VTApp.review) on the same days; the website APK (no VTPlay) never asks
  for (const play of [true, false]) {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.addInitScript((play) => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31');
      localStorage.setItem('violin-rate', JSON.stringify({ d: 2, last: 'x', i: 0, from: 0 }));
      window.__asks = 0; if (play) window.VTPlay = true; window.VTApp = { review: () => { window.__asks++; } }; }, play);
    await p.goto('file://' + path.resolve(process.argv[2])); await sleep(6500);
    const n = await p.evaluate(() => window.__asks), st = await p.evaluate(() => APP.rateState ? APP.rateState() : null);
    ok(play ? n === 1 && st && st.i === 1 : n === 0 && !st, (play ? 'Play app, 3rd day: Play asked once' : 'website APK: never asks') + ' (' + n + ')');
    await ctx.close();
  }
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
