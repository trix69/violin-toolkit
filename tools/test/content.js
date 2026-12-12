// Content updates (Trix, 2026-12-12; src/content.js): version.json "content" above this app's own content number makes the
// version check download content.json in the background, with no window, used from the next launch. Only with the automatic
// check on. Text replacements (en / zh, plain text) and the built-in tune list. Bad or unsuitable files are ignored.
// node tools/test/content.js dist/standalone.html
const pw = require('playwright'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const out = []; let fail = 0; const ok = (c, m) => { out.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
  const url = 'file://' + path.resolve(process.argv[2]) + '#midi';
  // this build's own content number and tune list
  const base = await (async () => { const c = await b.newContext(); const p = await c.newPage(); await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
    await p.goto(url); await sleep(2000);
    const r = await p.evaluate(() => ({ v: VTContent.v, tunes: [...document.getElementById('mpSong').options].map(o => o.textContent), credits: document.querySelectorAll('#credits ol.credits li').length }));
    await c.close(); return r; })();
  ok(base.v > 202600000000 && base.tunes.length > 5 && base.credits === base.tunes.length, 'built-in content ' + base.v + ', ' + base.tunes.length + ' tunes, ' + base.credits + ' credits');
  const V = base.v + 5;
  const tune = (title, f, h) => ({ title, c: 'Composer', s: 'Source', f, h, cr: [title, 'Composer', 'Source', 'CC0 1.0'] });
  const pack = (o = {}) => Object.assign({ v: V, app: '1.0', text: { en: { 'Play a tune and watch it on the fingerboard': 'Choose a piece', 'Import': '<b>Import</b>' }, zh: { 'Import': '导入乐谱' } },
    tunes: [tune('Twinkle, Twinkle, Little Star', 'twinkle.mxl', 'a6e7665f55'), tune('A New Piece', 'new_piece.mxl', '0123456789')] }, o);
  const ctx = async (vj, cj, opt = {}) => {
    const c = await b.newContext(); const n = { content: 0 };
    await c.route(/version\.json/, rt => rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(vj) }));
    await c.route(/content\.json/, rt => { n.content++; rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(cj) }); });
    await c.addInitScript(o => { window.VTiOSApp = true; if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1'); localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); if (o.off) localStorage.setItem('violin-autoupdate', 'off'); if (o.zh) localStorage.setItem('violin-lang', 'zh'); } }, opt);
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const st = () => p.evaluate(() => ({ v: VTContent.v, upd: !document.getElementById('upd').hidden, next: !!localStorage.getItem('violin-content-next'), cur: !!localStorage.getItem('violin-content'),
      tunes: [...document.getElementById('mpSong').options].map(o => o.textContent), credits: [...document.querySelectorAll('#credits ol.credits li b')].map(x => x.textContent),
      text: document.body.textContent, bold: [...document.querySelectorAll('b')].some(x => x.textContent === 'Import'), raw: [...document.querySelectorAll('[aria-label], [title]')].some(x => (x.getAttribute('aria-label') || x.getAttribute('title')) === '<b>Import</b>'), stored: (localStorage.getItem('violin-content-next') || localStorage.getItem('violin-content') || '').length }));
    return { c, p, n, st, errs };
  };
  const vj = { version: '9.99', build: 'x', appstore: '0.1', min: '1.0', content: V };   // no app update offered: only content
  // 1. newer content: downloaded once in the background, no window, nothing changes until the next launch
  let r = await ctx(vj, pack()); await r.p.goto(url); await sleep(3000); let s = await r.st();
  ok(r.n.content === 1 && s.next && !s.upd, 'downloaded once, no window (fetches ' + r.n.content + ', window ' + s.upd + ')');
  ok(s.v === base.v && s.tunes.length === base.tunes.length && !/Choose a piece/.test(s.text), 'not used before the next launch');
  ok(s.stored < 5000, 'QR drawings the app has are not stored (' + s.stored + ' characters)');
  // 2. next launch: the new text and tune list
  await r.p.reload(); await sleep(3000); s = await r.st();
  ok(s.v === V && !s.next && s.cur, 'next launch uses it (content ' + s.v + ')');
  ok(s.tunes.length === 2 && s.tunes[1] === 'A New Piece', 'tune list from the server: ' + s.tunes.join(' | '));
  ok(s.credits.join('|') === 'Twinkle, Twinkle, Little Star|A New Piece', 'credits follow: ' + s.credits.join(' | '));
  ok(/Choose a piece/.test(s.text), 'English text replaced');
  ok((/<b>Import<\/b>/.test(s.text) || s.raw) && !s.bold, 'a value with HTML shows as plain text, no element made');
  ok(r.n.content === 1, 'no second download for the same content (fetches ' + r.n.content + ')');
  // the new piece is downloaded from the website when chosen (its fingerprint is checked against the bytes)
  const tw = await r.p.evaluate(() => new Promise(ok => { const sel = document.getElementById('mpSong'); sel.selectedIndex = 0; sel.dispatchEvent(new Event('change')); setTimeout(() => ok(APP.midiSong && APP.midiSong() ? APP.midiSong().notes.length : 0), 2500); }));
  ok(tw > 10, 'Twinkle (same fingerprint) keeps its built-in bytes and opens offline: ' + tw + ' notes');
  ok(r.errs.length === 0, 'no errors ' + r.errs.join(' | ')); await r.c.close();
  // 3. Chinese replacement
  r = await ctx(vj, pack(), { zh: true }); await r.p.goto(url); await sleep(3000); await r.p.reload(); await sleep(3000); s = await r.st();
  ok(/导入乐谱/.test(s.text), 'Chinese text replaced'); await r.c.close();
  // 4. automatic check off: nothing downloaded
  r = await ctx(vj, pack(), { off: true }); await r.p.goto(url); await sleep(3000); s = await r.st();
  ok(r.n.content === 0 && !s.next, 'automatic check off: no download'); await r.c.close();
  // 5. not newer: nothing downloaded
  r = await ctx(Object.assign({}, vj, { content: base.v }), pack({ v: base.v })); await r.p.goto(url); await sleep(3000);
  ok(r.n.content === 0, 'same content number: no download'); await r.c.close();
  // 6. files that must be ignored
  const bad = [['for a newer app', pack({ app: '9.0' })], ['number differs from version.json', pack({ v: V + 1 })],
    ['bad file name', pack({ tunes: [tune('X', '../x.js', '0123456789')] })], ['text not a string', pack({ text: { en: { Import: 5 } } })], ['not JSON', 'oops']];
  for (const [what, cj] of bad) {
    r = await ctx(vj, cj); await r.p.goto(url); await sleep(3000); await r.p.reload(); await sleep(2500); s = await r.st();
    ok(s.v === base.v && !s.cur && s.tunes.length === base.tunes.length, 'ignored: ' + what); await r.c.close();
  }
  // 7. an app update with the same or newer content built in drops the kept content
  r = await ctx(vj, pack()); await r.p.goto(url); await sleep(3000); await r.p.reload(); await sleep(2000);
  await r.p.evaluate(b => { const p = JSON.parse(localStorage.getItem('violin-content')); p.v = b; localStorage.setItem('violin-content', JSON.stringify(p)); }, base.v);
  await r.c.unroute(/version\.json/); await r.c.route(/version\.json/, rt => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Object.assign({}, vj, { content: base.v })) }));
  await r.p.reload(); await sleep(2500); s = await r.st();
  ok(s.v === base.v && !s.cur && s.tunes.length === base.tunes.length, 'content not newer than the app\'s own: dropped'); await r.c.close();
  console.log(out.join('\n')); await b.close(); process.exit(fail ? 1 : 0);
})();
