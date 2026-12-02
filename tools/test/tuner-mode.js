// Tuner Violin / Chromatic (Trix): Chromatic lasts only while the tuner is open; another tool or a reload starts in Violin
const pw = require('playwright'), path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await pw.chromium.launch(); const c = await b.newContext({ permissions: [] }); const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('violin-tips-seen', '["*"]'); localStorage.setItem('violin-pp', '9999-12-31'); });
  const url = 'file://' + path.resolve(process.argv[2]) + '#tuner';
  const mode = () => p.evaluate(() => document.getElementById('m-chrom').getAttribute('aria-pressed') === 'true' ? 'chromatic' : 'violin');
  const out = [];
  await p.goto(url); await sleep(1200); out.push('load: ' + await mode());
  await p.click('#m-chrom'); out.push('tap Chromatic: ' + await mode());
  await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(300); await p.click('.launch-btn[data-view="metronome"]'); await sleep(500);
  await p.evaluate(() => document.getElementById('switchTool').click()); await sleep(300); await p.click('.launch-btn[data-view="tuner"]'); await sleep(500);
  out.push('another tool and back: ' + await mode());
  await p.click('#m-chrom'); await p.reload(); await sleep(1200); out.push('Chromatic then reload: ' + await mode());
  await p.evaluate(() => localStorage.setItem('vt-mode', 'chromatic')); await p.reload(); await sleep(1200);
  out.push('old saved Chromatic: ' + await mode() + ', key left: ' + await p.evaluate(() => localStorage.getItem('vt-mode')));
  const ok = out.every((l, i) => (i === 1 ? /chromatic$/ : /violin/).test(l));
  console.log(out.join('\n') + '\n' + (ok ? 'all ok' : 'FAILED') + ' | errors ' + (errs.join('; ') || 'none')); await b.close();
})();
