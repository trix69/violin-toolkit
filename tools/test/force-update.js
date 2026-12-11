// forced update (Trix, 2026-12-12): version.json "min" above this copy's version, a newer one to install and the automatic
// check on: the update window has no Later and cannot be closed. Off: never. No newer release: never (nothing to install)
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const run = async (body, opt = {}) => {
    const c = await b.newContext(); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await c.route(/version\.json/, rt => rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) }));
    await p.addInitScript(o => { window.VTiOSApp = true; localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); if (o.off) localStorage.setItem('violin-autoupdate', 'off'); if (o.zh) localStorage.setItem('violin-lang', 'zh'); }, opt);
    await p.goto('file://' + path.resolve(process.argv[2]) + '#tuner'); await sleep(2500);
    const st = () => p.evaluate(() => { const u = document.getElementById('upd'); return { shown: !u.hidden, title: document.getElementById('updTitle').textContent, msg: document.getElementById('updMsg').textContent, later: !document.getElementById('updLater').hidden && document.getElementById('updLater').offsetParent !== null }; });
    return { c, p, st, errs };
  };
  const mine = await (async () => { const c = await b.newContext(); const p = await c.newPage(); await p.goto('file://' + path.resolve(process.argv[2]) + '#tuner'); const v = await p.evaluate(() => document.getElementById('verBtn').dataset.version); await c.close(); return v; })();
  // 1. forced
  let r = await run({ version: '9.99', build: 'x', appstore: '9.98', min: '9.90' }), s = await r.st();
  ok(s.shown && s.title === 'Update required' && !s.later, 'forced: shown, no Later ' + JSON.stringify(s));
  ok(s.msg === 'You are using version ' + mine + ', which is no longer supported. Please update to version 9.98 before using this app.', 'message: ' + s.msg);
  await r.p.keyboard.press('Escape'); await sleep(300); ok((await r.st()).shown, 'Escape does not close it');
  await r.p.mouse.click(5, 5); await sleep(300); ok((await r.st()).shown, 'a tap outside does not close it');
  const cov = await r.p.evaluate(() => { const u = document.getElementById('upd').getBoundingClientRect(), e = document.elementFromPoint(10, innerHeight - 10); return [u.width, u.height, innerWidth, innerHeight, e && e.id]; });
  ok(cov[2] - cov[0] < 20 && cov[3] - cov[1] < 2 && cov[4] === 'upd', 'covers the whole app ' + cov.join());
  ok(r.errs.length === 0, 'no errors ' + r.errs.join(' | ')); await r.c.close();
  // 2. automatic check off: never
  r = await run({ version: '9.99', build: 'x', appstore: '9.98', min: '9.90' }, { off: true }); s = await r.st();
  ok(!s.shown, 'automatic check off: no window'); await r.c.close();
  // 3. min not above this version: the usual window, with Later
  r = await run({ version: '9.99', build: 'x', appstore: '9.98', min: '1.0' }); s = await r.st();
  ok(s.shown && s.title === 'New version' && s.later, 'min met: the usual window with Later ' + JSON.stringify(s));
  await r.p.click('#updLater'); await sleep(300); ok(!(await r.st()).shown, 'Later closes it'); await r.c.close();
  // 4. min above, but nothing newer to install (the store has not got it yet): no block
  r = await run({ version: '9.99', build: 'x', appstore: mine, min: '9.90' }); s = await r.st();
  ok(!s.shown, 'nothing newer in the store: no window'); await r.c.close();
  // 5. Chinese
  r = await run({ version: '9.99', build: 'x', appstore: '9.98', min: '9.90' }, { zh: true }); s = await r.st();
  ok(s.title === '需要更新' && s.msg === '你正在使用的版本 ' + mine + ' 已不再受支持。请先更新到版本 9.98，再使用本应用。', 'zh: ' + s.title + ' / ' + s.msg); await r.c.close();
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
