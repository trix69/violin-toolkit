// a take's marks (shadow notes .pa-sh, bar tints .pa-bt, wrong notes .pa-wrong) print from Play-along (Trix), never from Fingerings
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const p = await (await b.newContext({ viewport: { width: 402, height: 874 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); localStorage.setItem('violin-pa-view', 'pages'); });
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  const add = () => p.evaluate(() => { const g = document.querySelector('#fgPages svg.fg-page'), ns = 'http://www.w3.org/2000/svg';
    for (const c of ['pa-sh', 'pa-bt ok', 'pa-wrong']) { const e = document.createElementNS(ns, c === 'pa-sh' ? 'g' : 'rect'); e.setAttribute('class', c + ' tst'); e.setAttribute('width', 10); e.setAttribute('height', 10); if (c === 'pa-sh') { const d = document.createElementNS(ns, 'circle'); d.setAttribute('class', 'pa-sd red'); d.setAttribute('r', 3); e.appendChild(d); } g.appendChild(e); } });
  const shown = () => p.evaluate(() => Array.from(document.querySelectorAll('.tst')).map(e => e.getAttribute('class').split(' ')[0] + ':' + getComputedStyle(e).display).join(' '));
  const out = [];
  for (const view of ['playalong', 'fingering']) {
    await p.evaluate(() => { const s = document.getElementById('switchTool'); if (s && !document.getElementById('launch').hidden === false) s.click(); }); await sleep(400);
    if (await p.evaluate(() => document.getElementById('launch').hidden)) { await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(400); }
    await p.click('.launch-btn[data-view="' + view + '"]'); await sleep(2000);
    await p.evaluate(() => document.querySelectorAll('.tst').forEach(e => e.remove())); await add();
    await p.emulateMedia({ media: 'print' }); await p.evaluate(() => document.documentElement.classList.add('fg-printing'));
    out.push(view + ' print -> ' + (await shown()));
    await p.evaluate(() => document.documentElement.classList.remove('fg-printing')); await p.emulateMedia({ media: 'screen' });
  }
  // the copied-page PDF (iPhone home screen): hidden elements are left out, shown marks kept
  await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(400); await p.click('.launch-btn[data-view="playalong"]'); await sleep(2000);
  await p.evaluate(() => document.querySelectorAll('.tst').forEach(e => e.remove())); await add();
  await p.evaluate(() => { const r = document.querySelector('.tst.pa-bt'); r.style.display = 'none'; });
  await p.evaluate(() => { window.VT_FORCE_RASTER = true; });
  await p.click('#fgPdf'); for (let i = 0; i < 60 && !(await p.evaluate(() => !!window.__fgPdfBytes)); i++) await sleep(500);
  out.push('raster PDF made: ' + (await p.evaluate(() => window.__fgPdfBytes ? window.__fgPdfBytes.length : 0)) + ' bytes');
  console.log(out.join('\n') + '\nerrors ' + (errs.join('; ') || 'none')); await b.close();
})();
