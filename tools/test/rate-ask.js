// App Store rating (Trix 1.57): iOS app only; Apple's prompt asked after 10 days of use, then 20, 40, 80, 160 more; days opened, not calendar days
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
  let [a, s] = await run(true, null); ok(a === 0 && s.d === 0 + 0 + 1 - 1 + 1 - 0 && s.i === 0, 'first day: no ask, d=' + s.d);
  [a, s] = await run(true, { d: 9, last: 'x', i: 0, from: 0 }); ok(a === 1 && s.d === 10 && s.i === 1 && s.from === 10, '10th day of use: asked ' + JSON.stringify(s));
  [a, s] = await run(true, { d: 10, last: s.last, i: 1, from: 10 }); ok(a === 0 && s.d === 10, 'same day again: not counted, no ask');
  [a, s] = await run(true, { d: 28, last: 'x', i: 1, from: 10 }); ok(a === 0 && s.d === 29, '19 days after: no ask');
  [a, s] = await run(true, { d: 29, last: 'x', i: 1, from: 10 }); ok(a === 1 && s.i === 2 && s.from === 30, '20 days after: asked');
  [a, s] = await run(true, { d: 69, last: 'x', i: 2, from: 30 }); ok(a === 1 && s.i === 3, '+40: asked');
  [a, s] = await run(true, { d: 149, last: 'x', i: 3, from: 70 }); ok(a === 1 && s.i === 4, '+80: asked');
  [a, s] = await run(true, { d: 309, last: 'x', i: 4, from: 150 }); ok(a === 1 && s.i === 5, '+160: asked');
  [a, s] = await run(true, { d: 999, last: 'x', i: 5, from: 310 }); ok(a === 0, 'after the fifth ask: never again');
  [a, s] = await run(false, { d: 9, last: 'x', i: 0, from: 0 }); ok(a === 0, 'website: never');
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
