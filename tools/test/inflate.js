// Old Android WebViews (Chrome < 103) have no DecompressionStream('deflate-raw'); with none at all, or one that knows only
// gzip/deflate, every built-in .mxl tune must still open on the Fingerings page (midi.js inflateRaw).
// node tools/test/inflate.js dist/standalone.html
const pw = require('playwright'), path = require('path'), fs = require('fs');
const MD = path.join(__dirname, '../../src/midi/'); const sleep = ms => new Promise(r => setTimeout(r, ms));
async function run(file, mode) {
  const b = await pw.chromium.launch(); const c = await b.newContext({ viewport: { width: 402, height: 874 } }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await c.route(/https:\/\/trix69\.github\.io\/violin-toolkit(-test)?\/src\/midi\/[^?]+/, rt => { const f = decodeURIComponent(rt.request().url().split('/').pop().split('?')[0]); rt.fulfill({ status: 200, body: fs.readFileSync(MD + f) }); });
  await c.route(/version|workers\.dev/, rt => rt.abort());
  await p.addInitScript(m => {
    localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31');
    if (m === 'none') { delete window.DecompressionStream; window.DecompressionStream = undefined; }
    else { const D = window.DecompressionStream; window.DecompressionStream = function (f) { if (f === 'deflate-raw') throw new TypeError("Failed to construct 'DecompressionStream': Unsupported compression format: 'deflate-raw'"); return new D(f); }; }
  }, mode);
  await p.goto('file://' + path.resolve(file) + '#fingering'); await sleep(1500);
  const names = await p.evaluate(() => [...document.getElementById('fgSong').options].map(o => o.textContent));
  const bad = [], t0 = Date.now(); let slow = ['', 0];
  for (const n of names) {
    const t = Date.now();
    await p.evaluate(nm => { const s = document.getElementById('fgSong'); s.selectedIndex = [...s.options].findIndex(o => o.textContent === nm); s.dispatchEvent(new Event('change')); }, n);
    let ok = false;
    for (let i = 0; i < 80 && !ok; i++) { await sleep(250); ok = await p.evaluate(() => document.querySelectorAll('#fgPages svg.fg-page .mp-n').length > 0); }
    if (!ok) bad.push(n + ' (' + await p.evaluate(() => (document.querySelector('#fgPages, #fgMsg') || {}).textContent.slice(0, 80)) + ')');
    if (Date.now() - t > slow[1]) slow = [n, Date.now() - t];
  }
  console.log(mode + ': tunes ' + names.length + (bad.length ? ' EMPTY: ' + bad.join(', ') : ' all drawn') + ' | slowest ' + slow[0] + ' ' + slow[1] + ' ms | errors ' + (errs.join('; ') || 'none'));
  await b.close(); return !bad.length && !errs.length;
}
(async () => { const a = await run(process.argv[2], 'no-deflate-raw'), b = await run(process.argv[2], 'none'); console.log(a && b ? 'all ok' : 'FAILED'); })();
