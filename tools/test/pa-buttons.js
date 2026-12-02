// Play-along: Import and Export (the Fingerings PDF) side by side in the tune row as 44 px icons; Export returns to the Fingerings bar with its word
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const c = await b.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2 }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await p.goto('file://' + path.resolve(process.argv[2])); await sleep(1500);
  await p.click('.launch-btn[data-view="playalong"]'); await sleep(2500);
  const info = () => p.evaluate(() => { const f = document.getElementById('fgPdf'), i = document.getElementById('fgImport'); const r = e => { const b = e.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height) + '@' + Math.round(b.left) + ',' + Math.round(b.top); };
    return { pdfIn: f.parentNode.className || f.parentNode.id, pdf: r(f), imp: r(i), pdfName: f.textContent.trim(), disabled: f.disabled }; });
  console.log('playalong', JSON.stringify(await info()));
  await p.screenshot({ path: require('os').tmpdir() + '/pa-top.png', clip: { x: 0, y: 0, width: 402, height: 330 } });
  await p.click('#paSeg [data-v="live"]'); await sleep(1500);
  console.log('live', JSON.stringify(await p.evaluate(() => { const f = document.getElementById('fgPdf'), i = document.getElementById('fgImport'); return { pdfShown: !!f.getClientRects().length, imp: Math.round(i.getBoundingClientRect().width) + 'px', impFont: getComputedStyle(i).fontSize }; })));
  await p.screenshot({ path: require('os').tmpdir() + '/pa-live.png', clip: { x: 0, y: 0, width: 402, height: 200 } });
  await p.click('#paSeg [data-v="pages"]'); await sleep(1500);
  console.log('pages again', JSON.stringify(await info()));
  await p.click('#fgPdf'); await sleep(800); console.log('export clicked, print called:', await p.evaluate(() => window.__printed || 0));
  await p.evaluate(() => APP.fgPrinted && APP.fgPrinted());
  await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(500); await p.click('.launch-btn[data-view="fingering"]'); await sleep(1500);
  console.log('fingering', JSON.stringify(await info()), 'font', await p.evaluate(() => getComputedStyle(document.getElementById('fgPdf')).fontSize));
  await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(500); await p.click('.launch-btn[data-view="playalong"]'); await sleep(1200);
  console.log('back to playalong', JSON.stringify(await info()));
  console.log('errors', errs.join('; ') || 'none'); await b.close();
})();
