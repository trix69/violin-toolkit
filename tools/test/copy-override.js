// Copy overrides (Trix, 2026-12-12; src/content.js): content.json "copy" {en: {key: text}, zh: {key: text}} changes a keyed
// string's wording from the next launch; a key this app does not have is ignored and counted, never created. With the
// automatic check off, or no content.json, every string is the app's own copy.
// node tools/test/copy-override.js dist/standalone.html [ls-out.json]
//   ls-out.json: the promoted localStorage item, for VT_LS=ls-out.json node tools/test/keys.js (the whole page, compared
//   with a dump without it: only the six overridden strings may differ)
const pw = require('playwright'), path = require('path'), fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const T = 'vt.tuner.chromatic.button.text', A = 'vt.board.choosekey.aria', P = 'vt.symbols.search.ph';
const EN = { [T]: 'Chromatic mode', [A]: 'Pick the key', [P]: 'Find a sign', 'vt.tuner.nosuchthing.text': 'Never shown' };
const ZH = { [T]: '半音模式', [A]: '挑选调', [P]: '查找记号' };
(async () => {
  const b = await pw.chromium.launch(); const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const file = 'file://' + path.resolve(process.argv[2]);
  const read = p => p.evaluate(([T, A, P]) => {
    const q = (s, a) => { const e = document.querySelector(s); return e ? (a ? e.getAttribute(a) : e.textContent.trim()) : null; };
    return { t: q('[data-vt="' + T + '"]'), a: q('[data-vt-aria="' + A + '"]', 'aria-label'), p: q('[data-vt-ph="' + P + '"]', 'placeholder'),
      v: VTContent.v, ign: VTCopy.ignored, made: !!document.querySelector('[data-vt="vt.tuner.nosuchthing.text"]') || /Never shown/.test(document.body.innerHTML) };
  }, [T, A, P]);
  const base = await (async () => { const c = await b.newContext(); const p = await c.newPage(); await c.route(/version|workers\.dev|github\.io/, rt => rt.abort());
    await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
    await p.goto(file + '#tuner'); await sleep(1500); const r = await read(p); await c.close(); return r; })();
  ok(base.t === 'Chromatic' && base.a && base.p, 'own copy: ' + [base.t, base.a, base.p].join(' | '));
  const V = base.v + 5;
  const vj = { version: '9.99', build: 'x', appstore: '0.1', min: '1.0', content: V };
  const run = async (lang, opt = {}) => {
    const c = await b.newContext(); const n = { content: 0 }; const errs = [];
    await c.route(/version\.json/, rt => rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(vj) }));
    await c.route(/content\.json/, rt => { n.content++; if (opt.missing) return rt.fulfill({ status: 404, body: 'not found' });
      rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ v: V, app: '1.0', copy: { en: EN, zh: ZH } }) }); });
    await c.addInitScript(o => { window.VTiOSApp = true; if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1');
      localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-lang', o.lang);
      if (o.off) localStorage.setItem('violin-autoupdate', 'off'); } }, { lang, off: !!opt.off });
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(file + '#midi'); await sleep(3000); const first = await read(p);
    await p.reload(); await sleep(3000); const next = await read(p);
    const ls = await p.evaluate(() => localStorage.getItem('violin-content'));
    await c.close(); return { first, next, n, errs, ls };
  };
  // the own copy in Chinese, for comparison
  const zb = await (async () => { const c = await b.newContext(); const p = await c.newPage(); await c.route(/version|workers\.dev|github\.io/, rt => rt.abort());
    await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-lang', 'zh'); });
    await p.goto(file + '#tuner'); await sleep(1500); const r = await read(p); await c.close(); return r; })();
  for (const lang of ['en', 'zh']) {
    const W = lang === 'en' ? EN : ZH, own = lang === 'en' ? base : zb, r = await run(lang);
    ok(r.n.content === 1 && r.first.t === own.t && r.first.a === own.a && r.first.p === own.p, lang + ': downloaded, nothing changes before the next launch');
    ok(r.next.t === W[T] && r.next.a === W[A] && r.next.p === W[P], lang + ': next launch: ' + [r.next.t, r.next.a, r.next.p].join(' | '));
    ok(r.next.ign === 1 && !r.next.made, lang + ': unknown key ignored (' + r.next.ign + ' counted), nothing created');
    ok(r.errs.length === 0, lang + ': no errors ' + r.errs.join(' | '));
    if (lang === 'en' && process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify({ 'violin-content': r.ls }));
  }
  for (const [name, opt] of [['automatic check off', { off: true }], ['content.json missing', { missing: true }]]) for (const lang of ['en', 'zh']) {
    const own = lang === 'en' ? base : zb, r = await run(lang, opt);
    ok(r.next.t === own.t && r.next.a === own.a && r.next.p === own.p && r.next.v === base.v, name + ', ' + lang + ': own copy (' + [r.next.t, r.next.a, r.next.p].join(' | ') + ')');
  }
  await b.close(); console.log(out.join('\n')); console.log(fail ? fail + ' failed' : 'all ok'); process.exit(fail ? 1 : 0);
})();
